'use strict';
// Tiny in-memory TTL cache with in-flight de-duplication. Errors are never cached.
// Caching is OFF by default (Manne, 2026-10-30): every load pulls live data. Set CACHE_TTL_SECONDS>0 to re-enable.
const TTL_MS = Math.max(0, Number(process.env.CACHE_TTL_SECONDS) || 0) * 1000;
const store = new Map();
const inflight = new Map();

async function cached(key, fresh, fn, ttlMs = TTL_MS) {
  if (ttlMs <= 0) return fn();
  const hit = store.get(key);
  if (!fresh && hit && hit.exp > Date.now()) return hit.value;
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    try {
      const value = await fn();
      store.set(key, { value, exp: Date.now() + ttlMs });
      return value;
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, p);
  return p;
}

module.exports = { cached, TTL_MS, clear: () => store.clear() };
