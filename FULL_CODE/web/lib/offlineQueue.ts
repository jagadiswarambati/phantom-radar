/**
 * Thin offline verdict queue backed by IndexedDB (stores verdict payloads ONLY —
 * never session tokens, cookies, or secrets). Includes a pure state-machine layer
 * unit-tested in node env using an in-memory store.
 */

export type VerdictReasonCode =
  "found_phantom" | "shelf_fine" | "misplaced" | "delisted" | "skipped";

export interface QueuedVerdictPayload {
  store_id: string;
  sku_id: string;
  verdict_date: string;
  reason_code: VerdictReasonCode;
  previous_on_hand: number;
  new_on_hand?: number | null;
  expected_daily_demand?: number | null;
  lead_time_days?: number | null;
  notes?: string | null;
  idempotency_key: string;
}

export type QueueItemStatus = "pending" | "syncing" | "failed" | "auth_paused";

export interface QueuedVerdictItem {
  id: string;
  payload: QueuedVerdictPayload;
  status: QueueItemStatus;
  attempts: number;
  nextAttemptAt: number;
  createdAt: number;
  lastError: string | null;
}

export interface QueueStoreAdapter {
  list(): Promise<QueuedVerdictItem[]>;
  put(item: QueuedVerdictItem): Promise<void>;
  delete(id: string): Promise<void>;
}

/** Generate a deterministic-safe unique idempotency key for a verdict action. */
export function createIdempotencyKey(
  storeId: string,
  skuId: string,
  date: string,
  nonce?: string,
): string {
  const rand =
    nonce ??
    (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
  return `v:${storeId}:${skuId}:${date}:${rand}`;
}

/** Exponential backoff in ms (capped at 60s). */
export function computeRetryBackoffMs(attempts: number): number {
  const safe = Math.max(1, attempts);
  return Math.min(60_000, 1000 * Math.pow(2, safe - 1));
}

/** Pure helper: prevent double-tap duplicate entries sharing store+sku+date+reason within 5s. */
export function isDuplicateQueuedVerdict(
  existing: ReadonlyArray<QueuedVerdictItem>,
  payload: QueuedVerdictPayload,
  now = Date.now(),
  windowMs = 5000,
): boolean {
  return existing.some(
    (item) =>
      item.payload.idempotency_key === payload.idempotency_key ||
      (item.payload.store_id === payload.store_id &&
        item.payload.sku_id === payload.sku_id &&
        item.payload.verdict_date === payload.verdict_date &&
        item.payload.reason_code === payload.reason_code &&
        now - item.createdAt <= windowMs),
  );
}

/** Enqueue a verdict payload safely (never stores credentials). */
export async function enqueueVerdict(
  store: QueueStoreAdapter,
  payload: QueuedVerdictPayload,
  now = Date.now(),
): Promise<{ enqueued: boolean; item?: QueuedVerdictItem }> {
  const existing = await store.list();
  if (isDuplicateQueuedVerdict(existing, payload, now)) {
    return { enqueued: false };
  }
  const item: QueuedVerdictItem = {
    id: payload.idempotency_key,
    payload,
    status: "pending",
    attempts: 0,
    nextAttemptAt: now,
    createdAt: now,
    lastError: null,
  };
  await store.put(item);
  return { enqueued: true, item };
}

export interface FlushResult {
  sent: number;
  remaining: number;
  pausedForAuth: boolean;
  failed: number;
}

/**
 * Flush due items using `sender`.
 * - HTTP 401/403 pauses queue with `auth_paused` so items survive session expiry
 *   and re-send automatically after login.
 * - Transient failures apply exponential backoff.
 */
export async function flushVerdictQueue(
  store: QueueStoreAdapter,
  sender: (payload: QueuedVerdictPayload) => Promise<void>,
  options: {
    now?: number;
    force?: boolean;
    isAuthError?: (err: unknown) => boolean;
  } = {},
): Promise<FlushResult> {
  const now = options.now ?? Date.now();
  const force = options.force ?? false;
  const isAuthError =
    options.isAuthError ??
    ((err: unknown) => {
      if (err && typeof err === "object" && "status" in err) {
        const status = Number((err as { status: unknown }).status);
        return status === 401 || status === 403;
      }
      return false;
    });

  const items = (await store.list()).sort((a, b) => a.createdAt - b.createdAt);
  let sent = 0;
  let failed = 0;
  let pausedForAuth = false;

  for (const item of items) {
    if (!force && item.status !== "auth_paused" && item.nextAttemptAt > now) {
      continue;
    }
    await store.put({ ...item, status: "syncing" });
    try {
      await sender(item.payload);
      await store.delete(item.id);
      sent += 1;
    } catch (err) {
      const attempts = item.attempts + 1;
      const message =
        err instanceof Error ? err.message : "Failed to sync verdict.";
      if (isAuthError(err)) {
        await store.put({
          ...item,
          status: "auth_paused",
          attempts,
          nextAttemptAt: now + computeRetryBackoffMs(attempts),
          lastError: "Sign in again to sync queued verdicts.",
        });
        pausedForAuth = true;
        break;
      }
      await store.put({
        ...item,
        status: "failed",
        attempts,
        nextAttemptAt: now + computeRetryBackoffMs(attempts),
        lastError: message,
      });
      failed += 1;
    }
  }

  const remaining = (await store.list()).length;
  return { sent, remaining, pausedForAuth, failed };
}

/** Pure in-memory adapter (useful for unit tests and SSR fallback). */
export function createMemoryQueueStore(): QueueStoreAdapter {
  const map = new Map<string, QueuedVerdictItem>();
  return {
    async list() {
      return Array.from(map.values()).map((i) => ({ ...i }));
    },
    async put(item) {
      map.set(item.id, { ...item });
    },
    async delete(id) {
      map.delete(id);
    },
  };
}

const DB_NAME = "phantom_radar_verdict_queue";
const STORE_NAME = "verdicts";
const DB_VERSION = 1;

function openQueueDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

/** Browser IndexedDB queue adapter (falls back to memory if unavailable). */
export function createIndexedDbQueueStore(): QueueStoreAdapter {
  if (typeof indexedDB === "undefined") {
    return createMemoryQueueStore();
  }
  return {
    async list() {
      const db = await openQueueDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () =>
          resolve((req.result as QueuedVerdictItem[]) ?? []);
        req.onerror = () => reject(req.error);
        tx.oncomplete = () => db.close();
      });
    },
    async put(item) {
      const db = await openQueueDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(item);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      });
    },
    async delete(id) {
      const db = await openQueueDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      });
    },
  };
}
