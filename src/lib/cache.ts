/**
 * Tiny in-memory TTL cache with request de-duplication.
 * Lives per server instance (fine for a hackathon app on Vercel).
 */
type Entry = { expires: number; value: Promise<unknown> };

const store = new Map<string, Entry>();
const MAX_ENTRIES = 500;

export function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = store.get(key);
  if (hit && hit.expires > now) return hit.value as Promise<T>;

  const value = load().catch((err) => {
    store.delete(key); // never cache failures
    throw err;
  });
  if (store.size >= MAX_ENTRIES) {
    const oldest = store.keys().next().value;
    if (oldest !== undefined) store.delete(oldest);
  }
  store.set(key, { expires: now + ttlMs, value });
  return value;
}

export function clearCache() {
  store.clear();
}
