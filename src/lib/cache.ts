type Entry<T> = { value: T; storedAt: number; expiresAt: number; staleUntil: number };

export type CacheResult<T> = { value: T; ageMs: number; stale: boolean; cached: boolean };

/**
 * In-process SWR cache with single-flight and stale-on-error. Deliberately
 * dependency-free so the watchdog still serves evidence during an API outage.
 */
export class TtlCache {
  private store = new Map<string, Entry<unknown>>();
  private inflight = new Map<string, Promise<unknown>>();
  private maxEntries: number;

  constructor(maxEntries = 800) {
    this.maxEntries = maxEntries;
  }

  private touch(key: string, entry: Entry<unknown>) {
    this.store.delete(key);
    this.store.set(key, entry);
  }

  get<T>(key: string): T | undefined {
    const e = this.store.get(key) as Entry<T> | undefined;
    if (!e) return undefined;
    if (e.expiresAt > Date.now()) {
      this.touch(key, e);
      return e.value;
    }
    if (e.staleUntil <= Date.now()) this.store.delete(key);
    return undefined;
  }

  getStale<T>(key: string): { value: T; ageMs: number } | undefined {
    const e = this.store.get(key) as Entry<T> | undefined;
    if (!e) return undefined;
    if (e.staleUntil > Date.now()) {
      this.touch(key, e);
      return { value: e.value, ageMs: Date.now() - e.storedAt };
    }
    this.store.delete(key);
    return undefined;
  }

  set<T>(key: string, value: T, ttlMs: number, staleMs = ttlMs * 6): void {
    this.store.delete(key);
    if (this.store.size >= this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest !== undefined) this.store.delete(oldest);
    }
    const now = Date.now();
    this.store.set(key, {
      value,
      storedAt: now,
      expiresAt: now + ttlMs,
      staleUntil: now + ttlMs + staleMs,
    });
  }

  async wrap<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
    return (await this.wrapWithAge(key, ttlMs, fn)).value;
  }

  async wrapWithAge<T>(
    key: string,
    ttlMs: number,
    fn: () => Promise<T>,
  ): Promise<CacheResult<T>> {
    const hit = this.get<T>(key);
    if (hit !== undefined) {
      const ageMs = this.ageOf(key);
      return { value: hit, ageMs, stale: false, cached: true };
    }

    const pending = this.inflight.get(key) as Promise<CacheResult<T>> | undefined;
    if (pending) return pending;

    const p = (async (): Promise<CacheResult<T>> => {
      try {
        const value = await Promise.resolve().then(fn);
        this.set(key, value, ttlMs);
        return { value, ageMs: 0, stale: false, cached: false };
      } catch (err) {
        const stale = this.getStale<T>(key);
        if (stale !== undefined) {
          return { value: stale.value, ageMs: stale.ageMs, stale: true, cached: true };
        }
        throw err;
      }
    })();

    this.inflight.set(key, p as Promise<CacheResult<unknown>>);
    try {
      return await p;
    } finally {
      this.inflight.delete(key);
    }
  }

  private ageOf(key: string): number {
    const e = this.store.get(key) as Entry<unknown> | undefined;
    return e ? Date.now() - e.storedAt : 0;
  }

  clear(): void {
    this.store.clear();
    this.inflight.clear();
  }
}

export const cache = new TtlCache();
