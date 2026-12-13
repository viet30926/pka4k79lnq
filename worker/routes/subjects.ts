import { Hono } from 'hono';
import { subjectSchema } from '../../shared/schemas';
import type { AppEnv } from '../env';
import { audit } from '../lib/audit';
import { ApiError, nowIso, parseJson } from '../lib/http';
import { staffOnly } from '../middleware';

export const subjects = new Hono<AppEnv>();

subjects.get('/', async (c) => {
  const staff = c.get('user').role !== 'STUDENT';
  const { results } = await c.env.DB.prepare(
    `SELECT id, name, is_active AS isActive FROM subjects ${staff ? '' : 'WHERE is_active = 1'} ORDER BY sort_order, name`,
  ).all();
  return c.json({ items: results.map((r) => ({ ...r, isActive: r.isActive === 1 })) });
});

subjects.post('/', staffOnly, async (c) => {
  const body = await parseJson(c, subjectSchema);
  const dup = await c.env.DB.prepare('SELECT 1 AS x FROM subjects WHERE name = ?').bind(body.name).first();
  if (dup) throw new ApiError(409, 'Môn học đã tồn tại.', 'DUPLICATE', { name: 'Môn học đã tồn tại.' });
  const id = crypto.randomUUID();
  const max = (await c.env.DB.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM subjects').first<{ m: number }>())?.m ?? 0;
  await c.env.DB.prepare('INSERT INTO subjects (id, name, is_active, sort_order, created_at) VALUES (?, ?, 1, ?, ?)')
    .bind(id, body.name, max + 1, nowIso())
    .run();
  await audit(c.env, c.get('user').id, 'SUBJECT_CREATED', 'subject', id, { name: body.name });
  return c.json({ id }, 201);
});

subjects.patch('/:id', staffOnly, async (c) => {
  const id = c.req.param('id');
  const body = await parseJson(c, subjectSchema.partial());
  const res = await c.env.DB.prepare('UPDATE subjects SET name = COALESCE(?, name), is_active = COALESCE(?, is_active) WHERE id = ?')
    .bind(body.name ?? null, body.isActive === undefined ? null : body.isActive ? 1 : 0, id)
    .run();
  if (!res.meta.changes) throw new ApiError(404, 'Không tìm thấy môn học.', 'NOT_FOUND');
  await audit(c.env, c.get('user').id, 'SUBJECT_UPDATED', 'subject', id, { ...body });
  return c.json({ ok: true });
});
