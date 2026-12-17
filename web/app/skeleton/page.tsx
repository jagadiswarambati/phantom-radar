"use client";

import { useEffect, useState } from "react";

interface StoreSummary {
  store_id: string;
  name: string;
  store_format: string;
  region: string;
  source: string;
}

interface DailyCandidateItem {
  rank: number;
  sku_id: string;
  confidence: number;
  type: string;
  is_hypothesis?: boolean;
  reason: string;
  evidence?: Record<string, unknown>;
  source: string;
}

interface DailyListResponse {
  store_id: string;
  date: string | null;
  available_dates: string[];
  items: DailyCandidateItem[];
}

export default function SkeletonPage() {
  const [stores, setStores] = useState<StoreSummary[]>([]);
  const [storeId, setStoreId] = useState<string>("S001");
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [data, setData] = useState<DailyListResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  async function loadDailyList(targetStore: string, targetDate: string) {
    setLoading(true);
    setError(null);
    try {
      const qs = targetDate ? `?date=${encodeURIComponent(targetDate)}` : "";
      const res = await fetch(
        `/api/v1/stores/${encodeURIComponent(targetStore)}/daily-list${qs}`,
      );
      if (!res.ok) {
        throw new Error(`API returned HTTP ${res.status}`);
      }
      const payload = (await res.json()) as DailyListResponse;
      setData(payload);
      if (!targetDate && payload.date) {
        setSelectedDate(payload.date);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load daily list",
      );
      setData(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const res = await fetch("/api/v1/stores");
        if (!res.ok) {
          return;
        }
        const payload = (await res.json()) as { stores: StoreSummary[] };
        if (!active) {
          return;
        }
        setStores(payload.stores);
        const initialStore = payload.stores[0]?.store_id ?? "S001";
        setStoreId(initialStore);
        await loadDailyList(initialStore, "");
      } catch {
        if (active) {
          await loadDailyList("S001", "");
        }
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

  return (
    <main>
      <h1>Phantom Radar — Walking Skeleton (Prompt 4B)</h1>
      <p>
        Plain daily-list viewer via <code>/api</code> rewrite (STUB login;
        provisional schema).
      </p>

      <div>
        <label htmlFor="store-input">Store: </label>
        {stores.length > 0 ? (
          <select
            id="store-input"
            value={storeId}
            onChange={(e) => setStoreId(e.target.value)}
          >
            {stores.map((s) => (
              <option key={s.store_id} value={s.store_id}>
                {s.store_id} — {s.name} ({s.source})
              </option>
            ))}
          </select>
        ) : (
          <input
            id="store-input"
            type="text"
            value={storeId}
            onChange={(e) => setStoreId(e.target.value)}
          />
        )}

        <label htmlFor="date-input"> Date: </label>
        <input
          id="date-input"
          type="date"
          value={selectedDate}
          onChange={(e) => setSelectedDate(e.target.value)}
        />

        <button
          type="button"
          onClick={() => void loadDailyList(storeId, selectedDate)}
        >
          Load
        </button>
      </div>

      {loading && <p>Loading...</p>}
      {error && <p role="alert">Error: {error}</p>}

      {data && (
        <section>
          <p>
            Store: <strong>{data.store_id}</strong> | Date:{" "}
            <strong>{data.date ?? "none"}</strong> | Rows:{" "}
            <strong>{data.items.length}</strong> (max 20)
          </p>
          <table>
            <thead>
              <tr>
                <th>Rank</th>
                <th>SKU</th>
                <th>Confidence</th>
                <th>Type</th>
                <th>Reason</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => (
                <tr key={item.sku_id}>
                  <td>{item.rank}</td>
                  <td>{item.sku_id}</td>
                  <td>{item.confidence.toFixed(4)}</td>
                  <td>
                    {item.type}
                    {item.is_hypothesis ? " (hypothesis)" : ""}
                  </td>
                  <td>{item.reason}</td>
                  <td>{item.source}</td>
                </tr>
              ))}
              {data.items.length === 0 && (
                <tr>
                  <td colSpan={6}>No flagged SKUs for this store and date.</td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      )}
    </main>
  );
}
