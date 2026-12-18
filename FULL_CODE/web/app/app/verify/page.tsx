"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Spinner,
  Stamp,
  useToast,
} from "@/components/ui";
import {
  createDataSource,
  getDataMode,
  postVerdict,
  undoVerdict,
  type ListItem,
  type StoreSummary,
} from "@/lib/data";
import {
  createIdempotencyKey,
  createIndexedDbQueueStore,
  enqueueVerdict,
  flushVerdictQueue,
  type QueuedVerdictPayload,
  type VerdictReasonCode,
} from "@/lib/offlineQueue";
import { formatReasonDisplay } from "@/lib/reasonDisplay";

const PHANTOM_CAUSES = [
  "receiving error",
  "wrong shelf or mix-up",
  "loss or damage",
  "system glitch",
  "other",
] as const;

interface HistoryEntry {
  skuId: string;
  skuName: string;
  code: VerdictReasonCode;
  verdictId: string | null;
}

function ProgressRing({ done, total }: { done: number; total: number }) {
  const pct = total > 0 ? Math.min(1, done / total) : 0;
  const r = 18;
  const circ = 2 * Math.PI * r;
  return (
    <div className="inline-flex items-center gap-2 font-mono text-xs font-bold text-[var(--ink)]">
      <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
        <circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke="var(--border-sand)"
          strokeWidth="4"
        />
        <circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke="var(--tomato)"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={circ * (1 - pct)}
          transform="rotate(-90 22 22)"
        />
      </svg>
      <span data-testid="verify-progress">
        {done}/{total}
      </span>
    </div>
  );
}

export default function VerifyModePage() {
  const ds = useMemo(() => createDataSource(), []);
  const queueStore = useMemo(() => createIndexedDbQueueStore(), []);
  const isSnapshot = getDataMode() === "snapshot";
  const { push } = useToast();

  const [stores, setStores] = useState<StoreSummary[]>([]);
  const [storeId, setStoreId] = useState("");
  const [date, setDate] = useState("");
  const [items, setItems] = useState<ListItem[]>([]);
  const [cursor, setCursor] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Phantom follow-up form
  const [phantomPromptOpen, setPhantomPromptOpen] = useState(false);
  const [phantomCause, setPhantomCause] = useState<string>(PHANTOM_CAUSES[0]);
  const [countedQty, setCountedQty] = useState<string>("0");

  // Offline queue & sync status
  const [isOnline, setIsOnline] = useState(true);
  const [queuedCount, setQueuedCount] = useState(0);
  const [pausedForAuth, setPausedForAuth] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const busyRef = useRef(false);
  const swipeStartXRef = useRef<number | null>(null);

  const syncQueue = useCallback(async () => {
    if (busyRef.current) return;
    setSyncing(true);
    try {
      const res = await flushVerdictQueue(queueStore, async (payload) => {
        await postVerdict(payload);
      });
      setQueuedCount(res.remaining);
      setPausedForAuth(res.pausedForAuth);
      if (res.sent > 0) {
        push(
          `Synced ${res.sent} queued verdict${res.sent === 1 ? "" : "s"}.`,
          "success",
        );
      }
    } finally {
      setSyncing(false);
    }
  }, [push, queueStore]);

  // Monitor online/offline status & resume syncing on Activity show.
  useEffect(() => {
    const syncNav = () => setIsOnline(navigator.onLine);
    syncNav();
    queueStore
      .list()
      .then((list) => setQueuedCount(list.length))
      .catch(() => {});

    const onOnline = () => {
      setIsOnline(true);
      void syncQueue();
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [queueStore, syncQueue]);

  useEffect(() => {
    let active = true;
    async function init() {
      setLoading(true);
      try {
        const sRes = await ds.getStores();
        if (!active) return;
        setStores(sRes.stores);
        const firstStore = sRes.stores[0]?.store_id ?? "";
        setStoreId(firstStore);
        if (firstStore) {
          const dRes = await ds.getDates(firstStore);
          const firstDate = dRes.dates[0] ?? "";
          if (!active) return;
          setDate(firstDate);
          if (firstDate) {
            const listRes = await ds.getList(firstStore, firstDate);
            if (!active) return;
            setItems(listRes.items.slice(0, 20));
          }
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load deck.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [ds]);

  const currentItem = items[cursor] ?? null;

  async function submitVerdict(
    code: VerdictReasonCode,
    extra?: { notes?: string; newOnHand?: number },
  ) {
    if (!currentItem || !storeId || !date || busyRef.current) return;
    busyRef.current = true;
    const payload: QueuedVerdictPayload = {
      store_id: storeId,
      sku_id: currentItem.sku_id,
      verdict_date: date,
      reason_code: code,
      previous_on_hand: 1,
      new_on_hand: extra?.newOnHand,
      notes: extra?.notes ?? null,
      idempotency_key: createIdempotencyKey(storeId, currentItem.sku_id, date),
    };

    try {
      let verdictId: string | null = null;
      if (!navigator.onLine) {
        const res = await enqueueVerdict(queueStore, payload);
        if (!res.enqueued) return;
        const list = await queueStore.list();
        setQueuedCount(list.length);
        push("Saved offline — will sync when online.", "warning");
      } else {
        try {
          const created = await postVerdict(payload);
          verdictId = created.verdict_id;
          push(
            isSnapshot
              ? `Saved "${code}" (demo, not saved)`
              : `Recorded "${code}" for ${currentItem.sku_id}`,
            "success",
          );
        } catch (err) {
          await enqueueVerdict(queueStore, payload);
          const list = await queueStore.list();
          setQueuedCount(list.length);
          const status =
            err && typeof err === "object" && "status" in err
              ? Number((err as { status: unknown }).status)
              : 0;
          if (status === 401 || status === 403) {
            setPausedForAuth(true);
            push("Session expired — verdict queued until sign-in.", "warning");
          } else {
            push("Network hiccup — verdict queued for retry.", "warning");
          }
        }
      }

      setHistory((prev) => [
        {
          skuId: currentItem.sku_id,
          skuName: currentItem.sku_name,
          code,
          verdictId,
        },
        ...prev,
      ]);
      setPhantomPromptOpen(false);
      setCountedQty("0");
      setCursor((prev) => prev + 1);
    } finally {
      busyRef.current = false;
    }
  }

  async function handleUndo() {
    const last = history[0];
    if (!last || busyRef.current) return;
    busyRef.current = true;
    try {
      if (last.verdictId && navigator.onLine) {
        await undoVerdict(storeId, last.verdictId);
      }
      setHistory((prev) => prev.slice(1));
      setCursor((prev) => Math.max(0, prev - 1));
      push(`Undid verdict for ${last.skuId}.`, "info");
    } catch (err) {
      push(err instanceof Error ? err.message : "Undo failed.", "error");
    } finally {
      busyRef.current = false;
    }
  }

  function handlePointerDown(e: React.PointerEvent) {
    swipeStartXRef.current = e.clientX;
  }

  function resetSwipe() {
    swipeStartXRef.current = null;
  }

  function handlePointerUp(e: React.PointerEvent) {
    if (swipeStartXRef.current === null || phantomPromptOpen) return;
    const dx = e.clientX - swipeStartXRef.current;
    swipeStartXRef.current = null;
    if (dx > 90) {
      setPhantomPromptOpen(true);
    } else if (dx < -90) {
      void submitVerdict("shelf_fine");
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold">Verify Mode</h1>
          <p className="font-mono text-xs text-[var(--ink-muted)]">
            {storeId || "Store"} · {date || "Date"}
            {stores.length > 0 ? ` (${stores[0]?.store_format})` : ""}
          </p>
        </div>
        <ProgressRing done={history.length} total={items.length} />
      </div>

      {/* Sync / mode badges */}
      <div className="flex flex-wrap items-center gap-2">
        <Stamp tone={isOnline ? "teal" : "tomato"}>
          {isOnline ? "Online" : "Offline — queuing locally"}
        </Stamp>
        {queuedCount > 0 ? (
          <Stamp tone="sunflower" data-testid="verify-queued-badge">
            {queuedCount} queued to sync
          </Stamp>
        ) : null}
        {isSnapshot ? <Stamp tone="sunflower">DEMO, NOT SAVED</Stamp> : null}
        {queuedCount > 0 && isOnline ? (
          <Button
            type="button"
            variant="secondary"
            disabled={syncing}
            onClick={() => void syncQueue()}
            className="min-h-[44px] px-3 text-xs"
          >
            {syncing ? "Syncing…" : "Sync now"}
          </Button>
        ) : null}
      </div>

      {pausedForAuth ? (
        <Banner tone="warning">
          Verdicts are paused until you sign in again. Queued items remain safe
          in local IndexedDB (payloads only — zero tokens stored).
        </Banner>
      ) : null}

      {loading ? (
        <Spinner label="Preparing morning verification deck…" />
      ) : null}
      {error ? <ErrorState message={error} /> : null}

      {!loading && !error && items.length === 0 ? (
        <EmptyState
          title="No shelves to verify"
          description="This store and date currently have no ranked alerts."
        />
      ) : null}

      {!loading && !error && items.length > 0 && !currentItem ? (
        <Card className="space-y-3 border-2 border-[var(--grass)] bg-[var(--grass-soft)] text-center">
          <h2 className="font-display text-2xl font-extrabold text-[var(--ink)]">
            All {items.length} shelves verified
          </h2>
          <p className="text-sm text-[var(--ink)]">
            {queuedCount > 0
              ? `${queuedCount} verdict(s) are queued for sync.`
              : "Every card in today's deck has a recorded verdict."}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {history.length > 0 ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => void handleUndo()}
              >
                Undo last
              </Button>
            ) : null}
            <Button type="button" onClick={() => setCursor(0)}>
              Review again
            </Button>
          </div>
        </Card>
      ) : null}

      {!loading && !error && currentItem ? (
        <Card
          data-testid="verify-card"
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerCancel={resetSwipe}
          onPointerLeave={resetSwipe}
          className="touch-pan-y space-y-4 border-2 border-[var(--ink)] p-5 select-none"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="font-mono text-xs font-bold text-[var(--tomato)]">
                #{currentItem.rank} of {items.length}
              </span>
              <h2 className="mt-0.5 font-display text-xl font-extrabold text-[var(--ink)]">
                {currentItem.sku_name}
              </h2>
              <p className="font-mono text-xs text-[var(--ink-muted)]">
                {currentItem.sku_id}
                {currentItem.category ? ` · ${currentItem.category}` : ""}
              </p>
            </div>
            <Badge kind={currentItem.predicted_type || "unclassified"} />
          </div>

          <div className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] p-3 text-sm text-[var(--ink)]">
            {formatReasonDisplay(currentItem.reason).mainText}
          </div>

          {!phantomPromptOpen ? (
            <div className="grid gap-2.5">
              <Button
                type="button"
                variant="primary"
                onClick={() => setPhantomPromptOpen(true)}
                className="min-h-[48px] w-full text-base"
              >
                Stock was wrong (phantom)
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => void submitVerdict("shelf_fine")}
                className="min-h-[48px] w-full"
              >
                Stock was fine
              </Button>
              <div className="grid grid-cols-3 gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void submitVerdict("misplaced")}
                  className="min-h-[44px] px-2 text-xs"
                >
                  Misplaced
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void submitVerdict("delisted")}
                  className="min-h-[44px] px-2 text-xs"
                >
                  Delisted
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => void submitVerdict("skipped")}
                  className="min-h-[44px] border border-[var(--border-sand)] px-2 text-xs"
                >
                  Couldn&apos;t check
                </Button>
              </div>
              <p className="text-center font-mono text-xs text-[var(--ink-muted)]">
                Swipe right = phantom · Swipe left = fine · buttons work too
              </p>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-[var(--tomato)] bg-[var(--tomato-soft)] p-4">
              <p className="font-display text-sm font-bold text-[var(--ink)]">
                Why was the shelf empty?
              </p>
              <div className="flex flex-wrap gap-2">
                {PHANTOM_CAUSES.map((cause) => (
                  <button
                    key={cause}
                    type="button"
                    aria-pressed={phantomCause === cause}
                    onClick={() => setPhantomCause(cause)}
                    className={`min-h-[44px] rounded-md border px-3 text-xs font-semibold ${
                      phantomCause === cause
                        ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--bg-paper)]"
                        : "border-[var(--border-sand)] bg-[var(--bg-surface)] text-[var(--ink)]"
                    }`}
                  >
                    {cause}
                  </button>
                ))}
              </div>
              <label className="block text-xs font-semibold text-[var(--ink)]">
                Counted shelf quantity (optional)
                <input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={countedQty}
                  onChange={(e) => setCountedQty(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 font-mono text-sm text-[var(--ink)]"
                />
              </label>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="primary"
                  className="flex-1"
                  onClick={() =>
                    void submitVerdict("found_phantom", {
                      notes: phantomCause,
                      newOnHand: Number(countedQty) || 0,
                    })
                  }
                >
                  Confirm phantom
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setPhantomPromptOpen(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </Card>
      ) : null}

      {history.length > 0 ? (
        <div className="flex items-center justify-between rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs">
          <span className="truncate font-mono text-[var(--ink-muted)]">
            Last: {history[0]?.skuId} ({history[0]?.code})
          </span>
          <button
            type="button"
            data-testid="verify-undo-btn"
            onClick={() => void handleUndo()}
            className="min-h-[44px] shrink-0 font-bold text-[var(--tomato)] underline underline-offset-4"
          >
            Undo
          </button>
        </div>
      ) : null}
    </div>
  );
}
