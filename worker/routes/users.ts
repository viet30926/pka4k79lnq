import { Hono } from 'hono';
import { userCreateSchema, userUpdateSchema } from '../../shared/schemas';
import type { AppEnv } from '../env';
import { audit } from '../lib/audit';
import { generatePassword, hashPassword } from '../lib/crypto';
import { ApiError, intParam, nowIso, parseJson } from '../lib/http';
import { adminOnly } from '../middleware';

export const users = new Hono<AppEnv>();
users.use('*', adminOnly);

const COLUMNS = `id, username, full_name AS fullName, role, status, must_change_password AS mustChangePassword, last_login_at AS lastLoginAt, created_at AS createdAt`;

users.get('/', async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT ${COLUMNS} FROM users WHERE role IN ('ADMIN','TEACHER') ORDER BY role, full_name`).all();
  return c.json({ items: results.map((r) => ({ ...r, mustChangePassword: r.mustChangePassword === 1 })) });
});

users.post('/', async (c) => {
  const body = await parseJson(c, userCreateSchema);
  const taken = await c.env.DB.prepare('SELECT 1 AS x FROM users WHERE username = ?').bind(body.username).first();
  if (taken) throw new ApiError(409, 'Tên đăng nhập đã tồn tại.', 'DUPLICATE', { username: 'Tên đăng nhập đã tồn tại.' });
  const id = crypto.randomUUID();
  const password = generatePassword(12);
  const now = nowIso();
  await c.env.DB.prepare(
    `INSERT INTO users (id, username, password_hash, role, full_name, status, must_change_password, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'ACTIVE', 1, ?, ?)`,
  )
    .bind(id, body.username, await hashPassword(password, c.env.PBKDF2_ITERATIONS), body.role, body.fullName, now, now)
    .run();
  await audit(c.env, c.get('user').id, 'USER_CREATED', 'user', id, { role: body.role });
  return c.json({ id, username: body.username, initialPassword: password }, 201);
});

users.patch('/:id', async (c) => {
  const id = c.req.param('id');
  const me = c.get('user');
  const body = await parseJson(c, userUpdateSchema);
  if (id === me.id && (body.status === 'DISABLED' || (body.role && body.role !== 'ADMIN'))) {
    throw new ApiError(400, 'Bạn không thể vô hiệu hóa hoặc hạ quyền chính mình.', 'SELF_CHANGE');
  }
  const target = await c.env.DB.prepare("SELECT id FROM users WHERE id = ? AND role IN ('ADMIN','TEACHER')").bind(id).first();
  if (!target) throw new ApiError(404, 'Không tìm thấy tài khoản.', 'NOT_FOUND');
  await c.env.DB.prepare(
    `UPDATE users SET full_name = COALESCE(?, full_name), status = COALESCE(?, status), role = COALESCE(?, role), updated_at = ? WHERE id = ?`,
  )
    .bind(body.fullName ?? null, body.status ?? null, body.role ?? null, nowIso(), id)
    .run();
  if (body.status === 'DISABLED') await c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id).run();
  await audit(c.env, me.id, 'USER_UPDATED', 'user', id, { ...body });
  return c.json({ ok: true });
});

users.post('/:id/reset-password', async (c) => {
  const id = c.req.param('id');
  const target = await c.env.DB.prepare("SELECT id FROM users WHERE id = ? AND role IN ('ADMIN','TEACHER')").bind(id).first();
  if (!target) throw new ApiError(404, 'Không tìm thấy tài khoản.', 'NOT_FOUND');
  const password = generatePassword(12);
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE users SET password_hash = ?, must_change_password = 1, updated_at = ? WHERE id = ?').bind(
      await hashPassword(password, c.env.PBKDF2_ITERATIONS),
      nowIso(),
      id,
    ),
    c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id),
  ]);
  await audit(c.env, c.get('user').id, 'PASSWORD_RESET', 'user', id);
  return c.json({ initialPassword: password });
});

export const auditLogs = new Hono<AppEnv>();
auditLogs.use('*', adminOnly);
auditLogs.get('/', async (c) => {
  const page = intParam(c.req.query('page'), 1, 1, 10_000);
  const pageSize = intParam(c.req.query('pageSize'), 25, 1, 100);
  const total = (await c.env.DB.prepare('SELECT COUNT(*) AS n FROM audit_logs').first<{ n: number }>())?.n ?? 0;
  const { results } = await c.env.DB.prepare(
    `SELECT a.id, a.action, a.entity_type AS entityType, a.entity_id AS entityId, a.details, a.created_at AS createdAt,
            u.full_name AS actorName, u.username AS actorUsername
     FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
     ORDER BY a.created_at DESC, a.id LIMIT ? OFFSET ?`,
  )
    .bind(pageSize, (page - 1) * pageSize)
    .all();
  return c.json({ items: results, total, page, pageSize });
});
