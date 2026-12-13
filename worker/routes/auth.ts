import { Hono } from 'hono';
import { changePasswordSchema, loginSchema, setupSchema } from '../../shared/schemas';
import type { AppEnv } from '../env';
import { audit } from '../lib/audit';
import {
  dummyVerify,
  hashPassword,
  randomToken,
  sha256Hex,
  timingSafeEqual,
  verifyPassword,
} from '../lib/crypto';
import { ApiError, clientIp, nowIso, parseJson } from '../lib/http';
import { clearRateLimit, hitRateLimit, isRateLimited } from '../lib/rateLimit';
import {
  SESSION_TTL_SECONDS,
  clearSessionCookie,
  requireAuth,
  sessionCookieName,
  setSessionCookie,
} from '../middleware';
import { getCookie } from 'hono/cookie';

export const publicAuth = new Hono<AppEnv>();
export const privateAuth = new Hono<AppEnv>();

const WINDOW = 15 * 60;

publicAuth.get('/setup/status', async (c) => {
  const row = await c.env.DB.prepare("SELECT 1 AS x FROM users WHERE role = 'ADMIN' LIMIT 1").first();
  return c.json({ needsSetup: !row });
});

publicAuth.post('/setup', async (c) => {
  if (await hitRateLimit(c.env, `setup:${clientIp(c)}`, 10, WINDOW)) {
    throw new ApiError(429, 'Quá nhiều lần thử. Vui lòng thử lại sau.', 'RATE_LIMITED');
  }
  const exists = await c.env.DB.prepare("SELECT 1 AS x FROM users WHERE role = 'ADMIN' LIMIT 1").first();
  if (exists) throw new ApiError(403, 'Hệ thống đã được thiết lập.', 'SETUP_DISABLED');
  const secret = c.env.SETUP_TOKEN;
  if (!secret) throw new ApiError(503, 'Chưa cấu hình mã thiết lập (SETUP_TOKEN) trên máy chủ.', 'SETUP_NOT_CONFIGURED');
  const body = await parseJson(c, setupSchema);
  if (!timingSafeEqual(body.setupToken, secret)) throw new ApiError(403, 'Mã thiết lập không đúng.', 'BAD_SETUP_TOKEN');

  const id = crypto.randomUUID();
  const now = nowIso();
  const hash = await hashPassword(body.password, c.env.PBKDF2_ITERATIONS);
  // Atomic: insert only if no administrator exists yet (guards against concurrent setup).
  const res = await c.env.DB.prepare(
    `INSERT INTO users (id, username, password_hash, role, full_name, status, must_change_password, created_at, updated_at)
     SELECT ?1, ?2, ?3, 'ADMIN', ?4, 'ACTIVE', 0, ?5, ?5
     WHERE NOT EXISTS (SELECT 1 FROM users WHERE role = 'ADMIN')`,
  )
    .bind(id, body.username, hash, body.fullName, now)
    .run();
  if (!res.meta.changes) throw new ApiError(403, 'Hệ thống đã được thiết lập.', 'SETUP_DISABLED');
  await audit(c.env, id, 'SETUP_ADMIN', 'user', id);
  return c.json({ ok: true }, 201);
});

publicAuth.post('/auth/login', async (c) => {
  const body = await parseJson(c, loginSchema);
  const username = body.username.toLowerCase();
  const ip = clientIp(c);
  const userKey = `login:u:${username}:${ip}`;
  // Only FAILED attempts count, so a whole class logging in from one school IP is never locked out by successes.
  const ipKey = `login:ip:${ip}`;
  const nameKey = `login:user:${username}`;
  const blocked =
    (await isRateLimited(c.env, ipKey, 60, WINDOW)) ||
    (await isRateLimited(c.env, userKey, 5, WINDOW)) ||
    (await isRateLimited(c.env, nameKey, 20, WINDOW));
  if (blocked) {
    throw new ApiError(429, 'Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau 15 phút.', 'RATE_LIMITED');
  }

  const user = await c.env.DB.prepare(
    'SELECT id, username, password_hash AS hash, role, full_name AS fullName, status, must_change_password AS mustChange FROM users WHERE username = ?',
  )
    .bind(username)
    .first<{ id: string; username: string; hash: string; role: 'ADMIN' | 'TEACHER' | 'STUDENT'; fullName: string; status: string; mustChange: number }>();

  const valid = user ? await verifyPassword(body.password, user.hash) : await dummyVerify(body.password, c.env.PBKDF2_ITERATIONS);
  if (!user || !valid) {
    await Promise.all([hitRateLimit(c.env, ipKey, 60, WINDOW), hitRateLimit(c.env, userKey, 5, WINDOW), hitRateLimit(c.env, nameKey, 20, WINDOW)]);
    throw new ApiError(401, 'Tên đăng nhập hoặc mật khẩu không đúng.', 'BAD_CREDENTIALS');
  }
  if (user.status !== 'ACTIVE') throw new ApiError(403, 'Tài khoản đã bị vô hiệu hóa. Vui lòng liên hệ giáo viên.', 'DISABLED');

  const token = randomToken(32);
  const csrf = randomToken(24);
  const ttl = SESSION_TTL_SECONDS[user.role];
  const now = new Date();
  await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO sessions (id, user_id, csrf_token, created_at, expires_at) VALUES (?, ?, ?, ?, ?)').bind(
      await sha256Hex(token),
      user.id,
      csrf,
      now.toISOString(),
      new Date(now.getTime() + ttl * 1000).toISOString(),
    ),
    c.env.DB.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').bind(now.toISOString(), user.id),
    c.env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now.toISOString()),
    // Housekeeping: drop rate-limit counters whose window ended long ago.
    c.env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?').bind(Math.floor(now.getTime() / 1000) - 24 * 3600),
  ]);
  await clearRateLimit(c.env, userKey);
  setSessionCookie(c, token, ttl);
  return c.json({
    user: { id: user.id, username: user.username, fullName: user.fullName, role: user.role, mustChangePassword: user.mustChange === 1 },
    csrfToken: csrf,
  });
});

privateAuth.use('/auth/*', requireAuth);

privateAuth.get('/auth/me', async (c) => {
  const user = c.get('user');
  const student =
    user.role === 'STUDENT'
      ? await c.env.DB.prepare('SELECT class_name AS className FROM students WHERE user_id = ?').bind(user.id).first()
      : null;
  return c.json({ user, student, csrfToken: c.get('csrfToken') });
});

privateAuth.post('/auth/logout', async (c) => {
  const token = getCookie(c, sessionCookieName(c));
  if (token) await c.env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(await sha256Hex(token)).run();
  clearSessionCookie(c);
  return c.json({ ok: true });
});

privateAuth.post('/auth/change-password', async (c) => {
  const user = c.get('user');
  const body = await parseJson(c, changePasswordSchema);
  if (await hitRateLimit(c.env, `chpw:${user.id}`, 10, WINDOW)) {
    throw new ApiError(429, 'Quá nhiều lần thử. Vui lòng thử lại sau.', 'RATE_LIMITED');
  }
  const row = await c.env.DB.prepare('SELECT password_hash AS hash FROM users WHERE id = ?').bind(user.id).first<{ hash: string }>();
  if (!row || !(await verifyPassword(body.currentPassword, row.hash))) {
    throw new ApiError(400, 'Mật khẩu hiện tại không đúng.', 'BAD_CURRENT_PASSWORD', { currentPassword: 'Mật khẩu hiện tại không đúng.' });
  }
  const hash = await hashPassword(body.newPassword, c.env.PBKDF2_ITERATIONS);
  const now = nowIso();
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?').bind(hash, now, user.id),
    // Sign out every other device after a password change.
    c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND id <> ?').bind(user.id, c.get('sessionId')),
  ]);
  await audit(c.env, user.id, 'PASSWORD_CHANGED', 'user', user.id);
  return c.json({ ok: true });
});
