"use client";

interface CacheEntry<T> {
  data: T;
  updatedAt: number;
}

const store = new Map<string, CacheEntry<unknown>>();

export function getCache<T>(key: string): T | undefined {
  const entry = store.get(key);
  return entry ? (entry.data as T) : undefined;
}

export function setCache<T>(key: string, data: T): void {
  store.set(key, { data, updatedAt: Date.now() });
}

export function invalidateCache(keyOrPrefix?: string): void {
  if (!keyOrPrefix) {
    store.clear();
    return;
  }
  for (const key of Array.from(store.keys())) {
    if (key === keyOrPrefix || key.startsWith(keyOrPrefix)) {
      store.delete(key);
    }
  }
}

export function invalidateRelatedCaches(...keys: string[]): void {
  for (const k of keys) {
    invalidateCache(k);
  }
}
