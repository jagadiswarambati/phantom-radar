/**
 * Minimal client-side request helper: AbortController support, in-flight
 * de-duplication, and a short stale-while-revalidate memory cache.
 * Zero external libraries.
 */

interface CacheEntry<T> {
  value: T;
  fetchedAt: number;
  staleAfterMs: number;
}

export interface RequestCacheOptions {
  /** Fresh window in ms (default 15s). */
  ttlMs?: number;
  /** Optional external AbortSignal to cancel the caller wait. */
  signal?: AbortSignal;
  /** Bypass cache and force network call. */
  force?: boolean;
}

const cache = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();

export function clearRequestCache(prefix?: string): void {
  if (!prefix) {
    cache.clear();
    return;
  }
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) {
      cache.delete(key);
    }
  }
}

export function getCachedValue<T>(
  key: string,
  now = Date.now(),
): { value: T; isFresh: boolean } | null {
  const entry = cache.get(key) as CacheEntry<T> | undefined;
  if (!entry) {
    return null;
  }
  return {
    value: entry.value,
    isFresh: now - entry.fetchedAt <= entry.staleAfterMs,
  };
}

/**
 * Execute `fetcher` with in-flight deduplication and a short SWR cache.
 * Safe in node unit tests and across React Activity hide/show cycles.
 */
export async function cachedRequest<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: RequestCacheOptions = {},
): Promise<T> {
  const { ttlMs = 15_000, signal, force = false } = options;

  if (signal?.aborted) {
    throw new DOMException("Request aborted", "AbortError");
  }

  if (!force) {
    const hit = getCachedValue<T>(key);
    if (hit && hit.isFresh) {
      return hit.value;
    }
  }

  let promise = inFlight.get(key) as Promise<T> | undefined;
  if (!promise) {
    promise = fetcher()
      .then((value) => {
        cache.set(key, {
          value,
          fetchedAt: Date.now(),
          staleAfterMs: ttlMs,
        });
        return value;
      })
      .finally(() => {
        inFlight.delete(key);
      });
    inFlight.set(key, promise);
  }

  if (!signal) {
    return promise;
  }

  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(new DOMException("Request aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener("abort", onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}
