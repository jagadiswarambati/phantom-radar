import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  computeRetryBackoffMs,
  createIdempotencyKey,
  createMemoryQueueStore,
  enqueueVerdict,
  flushVerdictQueue,
  type QueuedVerdictPayload,
} from "../../lib/offlineQueue";
import { cachedRequest, clearRequestCache } from "../../lib/request";
import { ADMIN_ROLES, HQ_ROLES, canAccessRoles } from "../../lib/roles";
import { filterNavForRole } from "../../lib/nav";
import {
  AdminAuditListResponseSchema,
  BlindSpotMapResponseSchema,
  FixCardsResponseSchema,
  SystemicQueueResponseSchema,
} from "../../lib/data/f2Schemas";

function makePayload(
  overrides: Partial<QueuedVerdictPayload> = {},
): QueuedVerdictPayload {
  return {
    store_id: "S001",
    sku_id: "SKU0011",
    verdict_date: "2026-12-16",
    reason_code: "found_phantom",
    previous_on_hand: 5,
    new_on_hand: 0,
    idempotency_key: createIdempotencyKey(
      "S001",
      "SKU0011",
      "2026-12-16",
      "k1",
    ),
    ...overrides,
  };
}

describe("offlineQueue state machine (node env)", () => {
  it("prevents double-tap duplicates within window and never stores tokens", async () => {
    const store = createMemoryQueueStore();
    const p1 = makePayload();
    const first = await enqueueVerdict(store, p1, 1000);
    expect(first.enqueued).toBe(true);

    const dup = await enqueueVerdict(
      store,
      makePayload({ idempotency_key: "k2" }),
      2000,
    );
    expect(dup.enqueued).toBe(false);

    const list = await store.list();
    expect(list).toHaveLength(1);
    const serialized = JSON.stringify(list);
    expect(serialized).not.toContain("cookie");
    expect(serialized).not.toContain("token");
  });

  it("retries transient errors with capped backoff and pauses on 401/403", async () => {
    expect(computeRetryBackoffMs(1)).toBe(1000);
    expect(computeRetryBackoffMs(2)).toBe(2000);
    expect(computeRetryBackoffMs(20)).toBe(60_000);

    const store = createMemoryQueueStore();
    await enqueueVerdict(store, makePayload({ idempotency_key: "k-a" }), 1000);

    // Transient 500 failure
    const r1 = await flushVerdictQueue(
      store,
      async () => {
        throw new Error("503 unavailable");
      },
      { now: 1000 },
    );
    expect(r1.failed).toBe(1);
    expect(r1.remaining).toBe(1);

    // Before backoff expires -> skipped
    const rEarly = await flushVerdictQueue(store, async () => {}, {
      now: 1200,
    });
    expect(rEarly.sent).toBe(0);

    // Auth 401 -> auth_paused
    const rAuth = await flushVerdictQueue(
      store,
      async () => {
        throw Object.assign(new Error("Unauthorized"), { status: 401 });
      },
      { now: 5000, force: true },
    );
    expect(rAuth.pausedForAuth).toBe(true);
    expect((await store.list())[0]?.status).toBe("auth_paused");

    // After re-login -> flushes cleanly
    const rOk = await flushVerdictQueue(store, async () => {}, { now: 6000 });
    expect(rOk.sent).toBe(1);
    expect(rOk.remaining).toBe(0);
  });
});

describe("request helper (AbortController, dedup, SWR cache)", () => {
  beforeEach(() => {
    clearRequestCache();
  });

  it("deduplicates concurrent in-flight requests and caches fresh responses", async () => {
    const fetcher = vi.fn(async () => ({ ok: true }));
    const [a, b] = await Promise.all([
      cachedRequest("k1", fetcher, { ttlMs: 5000 }),
      cachedRequest("k1", fetcher, { ttlMs: 5000 }),
    ]);
    expect(a).toEqual({ ok: true });
    expect(b).toEqual({ ok: true });
    expect(fetcher).toHaveBeenCalledTimes(1);

    const c = await cachedRequest("k1", fetcher, { ttlMs: 5000 });
    expect(c).toEqual({ ok: true });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("rejects immediately when AbortSignal is aborted", async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    await expect(
      cachedRequest("k2", async () => 1, { signal: ctrl.signal }),
    ).rejects.toThrow();
  });
});

describe("role guard & nav visibility by role", () => {
  it("hides HQ and admin from store_manager, shows HQ to analysts, shows all to admin", () => {
    const mgrHrefs = filterNavForRole("store_manager").map((n) => n.href);
    expect(mgrHrefs).toContain("/app");
    expect(mgrHrefs).toContain("/app/floor");
    expect(mgrHrefs).toContain("/app/verify");
    expect(mgrHrefs).not.toContain("/app/hq");
    expect(mgrHrefs).not.toContain("/app/blind-spots");
    expect(mgrHrefs).not.toContain("/app/lab");
    expect(mgrHrefs).not.toContain("/app/admin");

    const analystHrefs = filterNavForRole("regional_analyst").map(
      (n) => n.href,
    );
    expect(analystHrefs).toContain("/app/hq");
    expect(analystHrefs).toContain("/app/lab");
    expect(analystHrefs).not.toContain("/app/admin");

    const adminHrefs = filterNavForRole("admin").map((n) => n.href);
    expect(adminHrefs).toContain("/app/admin");

    expect(canAccessRoles("store_manager", HQ_ROLES, false)).toBe(false);
    expect(canAccessRoles("hq_planner", HQ_ROLES, false)).toBe(true);
    expect(canAccessRoles("hq_planner", ADMIN_ROLES, false)).toBe(false);
    expect(canAccessRoles("admin", ADMIN_ROLES, false)).toBe(true);
    expect(canAccessRoles(null, ADMIN_ROLES, true)).toBe(true);
  });

  it("validates representative F2 API schemas derived from openapi.json", () => {
    expect(
      SystemicQueueResponseSchema.safeParse({
        items: [
          {
            issue_id: "i1",
            issue_date: "2026-12-16",
            sku_id: "SKU1",
            affected_store_count: 5,
            affected_store_ids: ["S001", "S002"],
            estimated_lost_units: 12.5,
            summary: "chain drop",
          },
        ],
        limit: 50,
        offset: 0,
      }).success,
    ).toBe(true);

    expect(
      BlindSpotMapResponseSchema.safeParse({
        blind_spot_count: 1,
        total_returned: 1,
        items: [
          {
            record_id: "r1",
            store_id: "S001",
            sku_id: "SKU1",
            expected_daily_demand: 0.3,
            days_to_detect: null,
            is_blind_spot: true,
            cycle_count_cadence_days: 14,
          },
        ],
        limit: 50,
        offset: 0,
      }).success,
    ).toBe(true);

    expect(
      FixCardsResponseSchema.safeParse({
        store_id: "S001",
        cards: [],
        recovery: { confirmed_fixes: 0, enough_data: false },
        limit: 50,
        offset: 0,
      }).success,
    ).toBe(true);

    expect(
      AdminAuditListResponseSchema.safeParse({
        chain_valid: true,
        entries_checked: 0,
        items: [],
        limit: 50,
        offset: 0,
      }).success,
    ).toBe(true);
  });
});
