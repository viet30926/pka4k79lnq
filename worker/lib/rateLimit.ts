import type { Env } from '../env';

/** Fixed-window counter stored in D1. Returns true when the limit is exceeded. */
export async function hitRateLimit(env: Env, key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare(
    `INSERT INTO rate_limits (key, count, window_start) VALUES (?1, 1, ?2)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN window_start <= ?2 - ?3 THEN 1 ELSE count + 1 END,
       window_start = CASE WHEN window_start <= ?2 - ?3 THEN ?2 ELSE window_start END
     RETURNING count`,
  )
    .bind(key, now, windowSeconds)
    .first<{ count: number }>();
  return (row?.count ?? 1) > limit;
}

/** Read-only check: true when the counter for `key` is already above `limit` in the current window. */
export async function isRateLimited(env: Env, key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare('SELECT count, window_start AS ws FROM rate_limits WHERE key = ?').bind(key).first<{ count: number; ws: number }>();
  return !!row && row.ws > now - windowSeconds && row.count >= limit;
}

export async function clearRateLimit(env: Env, key: string): Promise<void> {
  await env.DB.prepare('DELETE FROM rate_limits WHERE key = ?').bind(key).run();
}
