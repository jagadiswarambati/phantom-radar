import { gotoAwake } from "./helpers";
import { expect, test, type Page } from "@playwright/test";
import {
  AdminAuditListResponseSchema,
  AdminConfigListResponseSchema,
  AdminDataHealthResponseSchema,
  AdminOperationalHealthResponseSchema,
  AdminUserListResponseSchema,
  InviteCreateResponseSchema,
  ModelLabSummaryResponseSchema,
  SystemicQueueResponseSchema,
  VerdictCreateResponseSchema,
} from "../../lib/data/f2Schemas";

async function mockApiRole(
  page: Page,
  role: "store_manager" | "regional_analyst" | "admin",
) {
  const verdictCalls: Array<{ idempotency_key: string; reason_code: string }> =
    [];

  await page.route("**/api/v1/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;

    if (pathname === "/api/v1/auth/me") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          user_id: "u1",
          username: `mock-${role}`,
          role,
          store_ids: role === "store_manager" ? ["S001"] : [],
        }),
      });
    }

    if (pathname === "/api/v1/stores") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          stores: [
            {
              store_id: "S001",
              name: "Mock Store S001",
              store_format: "Hyper",
              region: "South",
              label_split: "dev_labelled",
              source: "synthetic",
            },
          ],
        }),
      });
    }

    if (pathname === "/api/v1/dates") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          store_id: "S001",
          dates: ["2026-12-16"],
        }),
      });
    }

    if (pathname === "/api/v1/lists") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          store_id: "S001",
          date: "2026-12-16",
          label_split: "dev_labelled",
          items: Array.from({ length: 20 }, (_, i) => ({
            rank: i + 1,
            sku_id: `SKU${String(i + 1).padStart(4, "0")}`,
            sku_name: `Mock Product ${i + 1}`,
            category: "Staples",
            predicted_type: "phantom",
            confidence: 0.9 - i * 0.01,
            reason: `No sales for ${5 + i}d; 4 units on hand`,
            known_label: null,
          })),
        }),
      });
    }

    if (pathname === "/api/v1/series") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          store_id: "S001",
          sku_id: "SKU0001",
          end_date: "2026-12-16",
          usual_rate_28d: 2.5,
          silent_run_days: 5,
          rows: [
            {
              date: "2026-12-14",
              units_sold: 0,
              on_hand_eod: 4,
              on_promo: false,
            },
            {
              date: "2026-12-15",
              units_sold: 0,
              on_hand_eod: 4,
              on_promo: false,
            },
          ],
        }),
      });
    }

    if (
      pathname === "/api/v1/stores/S001/verdicts" &&
      req.method() === "POST"
    ) {
      const body = req.postDataJSON() as {
        sku_id: string;
        verdict_date: string;
        reason_code: string;
        idempotency_key: string;
      };
      verdictCalls.push({
        idempotency_key: body.idempotency_key,
        reason_code: body.reason_code,
      });
      const payload = VerdictCreateResponseSchema.parse({
        verdict_id: `v-${verdictCalls.length}`,
        store_id: "S001",
        sku_id: body.sku_id,
        verdict_date: body.verdict_date,
        reason_code: body.reason_code,
        idempotency_key: body.idempotency_key,
        idempotent_replay: false,
        superseded_by_conflict: false,
        state_reset_queued: true,
        created_at: "2026-12-16T07:00:00Z",
      });
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    }

    if (pathname === "/api/v1/insights/stores/S001/fix-cards") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          store_id: "S001",
          cards: [],
          recovery: {
            confirmed_fixes: 0,
            min_required_fixes: 5,
            enough_data: false,
          },
          limit: 50,
          offset: 0,
        }),
      });
    }

    if (pathname === "/api/v1/insights/systemic-queue") {
      const payload = SystemicQueueResponseSchema.parse({
        items: [
          {
            issue_id: "sys-1",
            issue_date: "2026-12-16",
            sku_id: "SKU0001",
            affected_store_count: 6,
            affected_store_ids: ["S001", "S002"],
            estimated_lost_units: 34.0,
            summary: "Chain-wide silence mocked",
          },
        ],
        limit: 50,
        offset: 0,
      });
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    }

    if (pathname === "/api/v1/model-lab/summary") {
      const payload = ModelLabSummaryResponseSchema.parse({
        dev_score: {
          dataset: "dev labels, synthetic pack",
          primary_score: 0.5872,
          ceiling_precision_at_20: 0.8656,
        },
        learned_validation: {
          rules_precision: 0.4327,
          learned_precision: 0.5064,
        },
        latest_backtest: { source: "synthetic" },
        asof_check: { passed: true },
      });
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    }

    if (pathname === "/api/v1/admin/data-health") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          AdminDataHealthResponseSchema.parse({
            artifacts_present: { dev_score: true },
            audit_chain_valid: true,
            latest_ingest: null,
            table_counts: { stores: 1 },
          }),
        ),
      });
    }

    if (pathname === "/api/v1/admin/health") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          AdminOperationalHealthResponseSchema.parse({
            requests: 12,
            failures: 0,
            auth_failures: 0,
            quarantine_rate: {
              ingest_runs_count: 1,
              total_rows_in: 100,
              total_rows_quarantined: 0,
              overall_rate: 0,
            },
            job_durations: {
              count: 1,
              avg_ms: 100,
              max_ms: 100,
              total_ms: 100,
            },
          }),
        ),
      });
    }

    if (pathname === "/api/v1/admin/users") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          AdminUserListResponseSchema.parse({
            items: [],
            limit: 50,
            offset: 0,
          }),
        ),
      });
    }

    if (pathname === "/api/v1/admin/invites") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ items: [], limit: 50, offset: 0 }),
      });
    }

    if (pathname === "/api/v1/auth/invites" && req.method() === "POST") {
      const payload = InviteCreateResponseSchema.parse({
        invite_id: "inv-1",
        invite_code: "SINGLE-USE-TEST-CODE",
        role: "store_manager",
        store_ids: ["S001"],
        expires_at: "2026-12-17T07:00:00Z",
      });
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    }

    if (pathname === "/api/v1/admin/access-requests") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ items: [], limit: 50, offset: 0 }),
      });
    }

    if (
      pathname === "/api/v1/admin/config-versions" &&
      req.method() === "GET"
    ) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          AdminConfigListResponseSchema.parse({
            items: [
              {
                config_id: "c1",
                version: 1,
                created_by: "admin",
                payload: { recheck_days: 7 },
                created_at: "2026-12-16T06:00:00Z",
              },
            ],
            limit: 50,
            offset: 0,
          }),
        ),
      });
    }

    if (pathname === "/api/v1/admin/audit") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          AdminAuditListResponseSchema.parse({
            chain_valid: true,
            entries_checked: 0,
            items: [],
            limit: 50,
            offset: 0,
          }),
        ),
      });
    }

    if (pathname === "/api/v1/admin/jobs") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ items: [], limit: 50, offset: 0 }),
      });
    }

    if (pathname === "/api/v1/datasets" && req.method() === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ items: [], limit: 50, offset: 0 }),
      });
    }

    if (pathname === "/api/v1/datasets" && req.method() === "POST") {
      return route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({
          detail: "Rejected: unsupported archive magic bytes.",
        }),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({}),
    });
  });

  return { verdictCalls };
}

test("store_manager journey: capped at 20 rows, no HQ/admin nav, RoleGuard denies /app/admin", async ({
  page,
}) => {
  await mockApiRole(page, "store_manager");
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoAwake(page, "/app", { waitUntil: "networkidle" });

  // Even though mocked API returned 22 rows, UI strictly caps at 20.
  await expect(page.locator("tbody tr")).toHaveCount(20);

  const sidebar = page.getByTestId("desktop-sidebar");
  await expect(sidebar.getByRole("link", { name: "HQ Queue" })).toHaveCount(0);
  await expect(
    sidebar.getByRole("link", { name: "Admin Console" }),
  ).toHaveCount(0);

  await gotoAwake(page, "/app/admin", { waitUntil: "networkidle" });
  await expect(
    page.getByRole("heading", { name: /Admin console restricted/i }),
  ).toBeVisible();
});

test("regional_analyst journey: sees HQ & Model Lab badge, denied on /app/admin", async ({
  page,
}) => {
  await mockApiRole(page, "regional_analyst");
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoAwake(page, "/app/hq", { waitUntil: "networkidle" });
  await expect(
    page.getByRole("heading", { name: /HQ Systemic Queue/i }),
  ).toBeVisible();

  await gotoAwake(page, "/app/lab", { waitUntil: "networkidle" });
  await expect(page.getByTestId("lab-provenance-badge")).toBeVisible();

  await gotoAwake(page, "/app/admin", { waitUntil: "networkidle" });
  await expect(
    page.getByRole("heading", { name: /Admin console restricted/i }),
  ).toBeVisible();
});

test("admin journey: creates single-use invite and surfaces hostile upload rejection", async ({
  page,
}) => {
  await mockApiRole(page, "admin");
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoAwake(page, "/app/admin", { waitUntil: "networkidle" });

  await page.getByRole("tab", { name: "Invites" }).click();
  await page.getByRole("button", { name: "Create invite" }).click();
  await expect(page.getByTestId("issued-invite-code")).toHaveText(
    "SINGLE-USE-TEST-CODE",
  );

  await page.getByRole("tab", { name: "Datasets" }).click();
  await page.getByTestId("dataset-obs-input").setInputFiles({
    name: "bad.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("PK\x03\x04fakezip"),
  });
  await page.getByRole("button", { name: /Upload & validate/i }).click();
  await expect(
    page.getByText(/Rejected: unsupported archive magic bytes/i),
  ).toBeVisible();
});
