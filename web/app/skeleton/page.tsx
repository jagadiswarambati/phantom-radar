"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";

interface UserProfile {
  user_id: string;
  username: string;
  role: string;
  store_ids: string[];
}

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
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authChecked, setAuthChecked] = useState<boolean>(false);
  const [username, setUsername] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [authError, setAuthError] = useState<string | null>(null);

  const [stores, setStores] = useState<StoreSummary[]>([]);
  const [storeId, setStoreId] = useState<string>("S001");
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [data, setData] = useState<DailyListResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadDailyList = useCallback(
    async (targetStore: string, targetDate: string) => {
      setLoading(true);
      setError(null);
      try {
        const qs = targetDate ? `?date=${encodeURIComponent(targetDate)}` : "";
        const res = await fetch(
          `/api/v1/stores/${encodeURIComponent(targetStore)}/daily-list${qs}`,
          { credentials: "include" },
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
    },
    [],
  );

  const loadAuthorizedStores = useCallback(async () => {
    const res = await fetch("/api/v1/stores", { credentials: "include" });
    if (!res.ok) {
      setStores([]);
      return;
    }
    const payload = (await res.json()) as { stores: StoreSummary[] };
    setStores(payload.stores);
    const initialStore = payload.stores[0]?.store_id ?? "";
    if (initialStore) {
      setStoreId(initialStore);
      await loadDailyList(initialStore, "");
    }
  }, [loadDailyList]);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const res = await fetch("/api/v1/auth/me", { credentials: "include" });
        if (!active) {
          return;
        }
        if (res.ok) {
          const me = (await res.json()) as UserProfile;
          setProfile(me);
          await loadAuthorizedStores();
        } else {
          setProfile(null);
        }
      } catch {
        if (active) {
          setProfile(null);
        }
      } finally {
        if (active) {
          setAuthChecked(true);
        }
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [loadAuthorizedStores]);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError(null);
    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
        body: JSON.stringify({ username, password }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          detail?: string;
        } | null;
        throw new Error(body?.detail ?? `Login failed (HTTP ${res.status})`);
      }
      const me = (await res.json()) as UserProfile;
      setProfile(me);
      setPassword("");
      await loadAuthorizedStores();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Login failed");
    }
  }

  async function handleLogout() {
    await fetch("/api/v1/auth/logout", {
      method: "POST",
      credentials: "include",
      headers: {
        "X-Requested-With": "XMLHttpRequest",
      },
    });
    setProfile(null);
    setStores([]);
    setData(null);
    setError(null);
  }

  return (
    <main>
      <h1>Phantom Radar — Daily Candidate Skeleton</h1>
      <p>Plain daily-list viewer via Next.js /api rewrite with session auth.</p>

      {!authChecked && <p>Checking session...</p>}

      {authChecked && profile === null && (
        <form onSubmit={(e) => void handleLogin(e)}>
          <h2>Sign In</h2>
          <div>
            <label htmlFor="login-username">Username: </label>
            <input
              id="login-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </div>
          <div>
            <label htmlFor="login-password">Password: </label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          <button type="submit">Sign in</button>
          {authError && <p role="alert">{authError}</p>}
        </form>
      )}

      {profile !== null && (
        <>
          <p>
            Signed in as <strong>{profile.username}</strong> ({profile.role}){" "}
            <button type="button" onClick={() => void handleLogout()}>
              Log out
            </button>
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
                      <td colSpan={6}>
                        No flagged SKUs for this store and date.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
    </main>
  );
}
