import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { Role } from '../shared/constants';
import type { AppEnv, SessionUser } from './env';
import { sha256Hex, timingSafeEqual } from './lib/crypto';
import { ApiError, nowIso } from './lib/http';

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export const SESSION_TTL_SECONDS: Record<Role, number> = {
  STUDENT: 7 * 24 * 3600,
  TEACHER: 12 * 3600,
  ADMIN: 12 * 3600,
};

function isSecure(c: Context<AppEnv>): boolean {
  return new URL(c.req.url).protocol === 'https:';
}

export function sessionCookieName(c: Context<AppEnv>): string {
  return isSecure(c) ? '__Host-sid' : 'sid';
}

export function setSessionCookie(c: Context<AppEnv>, token: string, maxAge: number): void {
  setCookie(c, sessionCookieName(c), token, {
    httpOnly: true,
    secure: isSecure(c),
    sameSite: 'Strict',
    path: '/',
    maxAge,
  });
}

export function clearSessionCookie(c: Context<AppEnv>): void {
  deleteCookie(c, sessionCookieName(c), { path: '/', secure: isSecure(c) });
}

export const securityHeaders: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'same-origin');
  c.header('Cross-Origin-Resource-Policy', 'same-origin');
  c.header('Cache-Control', 'no-store');
  c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
};

/** Rejects cross-origin state-changing requests (defence in depth on top of SameSite and CSRF tokens). */
export const originCheck: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (UNSAFE.has(c.req.method)) {
    const origin = c.req.header('Origin');
    if (origin && origin !== new URL(c.req.url).origin) {
      throw new ApiError(403, 'Yêu cầu bị từ chối (nguồn gốc không hợp lệ).', 'BAD_ORIGIN');
    }
  }
  await next();
};

const PASSWORD_CHANGE_ALLOWED = new Set(['/api/auth/me', '/api/auth/logout', '/api/auth/change-password']);

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = getCookie(c, sessionCookieName(c));
  if (!token) throw new ApiError(401, 'Vui lòng đăng nhập để tiếp tục.', 'UNAUTHENTICATED');
  const sessionId = await sha256Hex(token);
  const row = await c.env.DB.prepare(
    `SELECT s.csrf_token AS csrf, u.id, u.username, u.full_name AS fullName, u.role, u.must_change_password AS mustChange, u.is_demo AS isDemo
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.id = ? AND s.expires_at > ? AND u.status = 'ACTIVE'`,
  )
    .bind(sessionId, nowIso())
    .first<{ csrf: string; id: string; username: string; fullName: string; role: Role; mustChange: number; isDemo: number }>();
  if (!row) {
    clearSessionCookie(c);
    throw new ApiError(401, 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', 'UNAUTHENTICATED');
  }
  if (UNSAFE.has(c.req.method)) {
    const sent = c.req.header('X-CSRF-Token') ?? '';
    if (!timingSafeEqual(sent, row.csrf)) throw new ApiError(403, 'Mã bảo mật không hợp lệ. Hãy tải lại trang.', 'BAD_CSRF');
  }
  const user: SessionUser = {
    id: row.id,
    username: row.username,
    fullName: row.fullName,
    role: row.role,
    mustChangePassword: row.mustChange === 1,
    isDemo: row.isDemo === 1,
  };
  if (user.mustChangePassword && !PASSWORD_CHANGE_ALLOWED.has(new URL(c.req.url).pathname)) {
    throw new ApiError(403, 'Bạn cần đổi mật khẩu trước khi tiếp tục.', 'PASSWORD_CHANGE_REQUIRED');
  }
  c.set('user', user);
  c.set('sessionId', sessionId);
  c.set('csrfToken', row.csrf);
  await next();
};

export function requireRole(...roles: Role[]): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (!roles.includes(c.get('user').role)) {
      throw new ApiError(403, 'Bạn không có quyền thực hiện thao tác này.', 'FORBIDDEN');
    }
    await next();
  };
}

export const staffOnly = requireRole('TEACHER', 'ADMIN');
export const adminOnly = requireRole('ADMIN');
export const studentOnly = requireRole('STUDENT');
