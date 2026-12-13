import { Hono } from 'hono';
import { bulkStudentsSchema, studentInputSchema, studentUpdateSchema, type StudentInput } from '../../shared/schemas';
import type { AppEnv } from '../env';
import { audit } from '../lib/audit';
import { createStudentAccount, normalizeStudentNumber, studentNumberExists } from '../lib/accounts';
import { generatePassword, hashPassword } from '../lib/crypto';
import { ApiError, intParam, likePattern, nowIso, parseJson } from '../lib/http';
import { staffOnly } from '../middleware';

export const students = new Hono<AppEnv>();
students.use('*', staffOnly);

students.get('/', async (c) => {
  const q = (c.req.query('q') ?? '').trim();
  const status = c.req.query('status');
  const page = intParam(c.req.query('page'), 1, 1, 10_000);
  const pageSize = intParam(c.req.query('pageSize'), 20, 1, 100);
  const where: string[] = [];
  const params: unknown[] = [];
  if (q) {
    where.push(`(s.student_number LIKE ? ESCAPE '\\' OR s.full_name LIKE ? ESCAPE '\\' OR u.username LIKE ? ESCAPE '\\')`);
    const p = likePattern(q);
    params.push(p, p, p);
  }
  if (status === 'ACTIVE' || status === 'DISABLED') {
    where.push('u.status = ?');
    params.push(status);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total =
    (await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM students s JOIN users u ON u.id = s.user_id ${clause}`).bind(...params).first<{ n: number }>())?.n ?? 0;
  const { results } = await c.env.DB.prepare(
    `SELECT s.id, s.student_number AS studentNumber, s.full_name AS fullName, s.class_name AS className,
            u.username, u.status, u.must_change_password AS mustChangePassword, u.last_login_at AS lastLoginAt
     FROM students s JOIN users u ON u.id = s.user_id ${clause}
     ORDER BY s.student_number LIMIT ? OFFSET ?`,
  )
    .bind(...params, pageSize, (page - 1) * pageSize)
    .all();
  return c.json({
    items: results.map((r) => ({ ...r, mustChangePassword: r.mustChangePassword === 1 })),
    total,
    page,
    pageSize,
  });
});

students.post('/', async (c) => {
  const input = await parseJson(c, studentInputSchema);
  if (await studentNumberExists(c.env, input.studentNumber)) {
    throw new ApiError(409, 'SBD đã tồn tại.', 'DUPLICATE', { studentNumber: 'SBD đã tồn tại.' });
  }
  const created = await createStudentAccount(c.env, input);
  await audit(c.env, c.get('user').id, 'STUDENT_CREATED', 'student', created.studentId);
  return c.json({ id: created.studentId, username: created.username, initialPassword: created.password }, 201);
});

type RowCheck = { index: number; studentNumber: string; fullName: string; ok: boolean; error?: string };

async function checkRows(c: { env: AppEnv['Bindings'] }, rows: StudentInput[]): Promise<RowCheck[]> {
  const seen = new Set<string>();
  const out: RowCheck[] = [];
  for (const [index, row] of rows.entries()) {
    const sbd = normalizeStudentNumber(row.studentNumber);
    let error: string | undefined;
    if (seen.has(sbd)) error = 'SBD bị trùng trong danh sách.';
    else if (await studentNumberExists(c.env, sbd)) error = 'SBD đã tồn tại trong hệ thống.';
    seen.add(sbd);
    out.push({ index, studentNumber: sbd, fullName: row.fullName, ok: !error, error });
  }
  return out;
}

students.post('/preview', async (c) => {
  const body = await parseJson(c, bulkStudentsSchema);
  return c.json({ rows: await checkRows(c, body.students) });
});

students.post('/bulk', async (c) => {
  const body = await parseJson(c, bulkStudentsSchema);
  const checks = await checkRows(c, body.students);
  const results: Array<RowCheck & { username?: string; initialPassword?: string }> = [];
  for (const [i, row] of body.students.entries()) {
    const check = checks[i]!;
    if (!check.ok) {
      results.push(check);
      continue;
    }
    try {
      const created = await createStudentAccount(c.env, row);
      results.push({ ...check, username: created.username, initialPassword: created.password });
    } catch {
      results.push({ ...check, ok: false, error: 'Không thể tạo tài khoản (có thể bị trùng).' });
    }
  }
  const createdCount = results.filter((r) => r.ok).length;
  await audit(c.env, c.get('user').id, 'STUDENTS_BULK_CREATED', 'student', null, { created: createdCount, total: results.length });
  return c.json({ results, createdCount });
});

students.patch('/:id', async (c) => {
  const id = c.req.param('id');
  const body = await parseJson(c, studentUpdateSchema);
  const row = await c.env.DB.prepare('SELECT id, user_id AS userId FROM students WHERE id = ?').bind(id).first<{ id: string; userId: string }>();
  if (!row) throw new ApiError(404, 'Không tìm thấy học sinh.', 'NOT_FOUND');
  if (body.studentNumber && (await studentNumberExists(c.env, body.studentNumber, id))) {
    throw new ApiError(409, 'SBD đã tồn tại.', 'DUPLICATE', { studentNumber: 'SBD đã tồn tại.' });
  }
  const now = nowIso();
  const stmts = [
    c.env.DB.prepare(
      `UPDATE students SET student_number = COALESCE(?, student_number), full_name = COALESCE(?, full_name),
       class_name = COALESCE(?, class_name), updated_at = ? WHERE id = ?`,
    ).bind(body.studentNumber ? normalizeStudentNumber(body.studentNumber) : null, body.fullName ?? null, body.className ?? null, now, id),
    c.env.DB.prepare(`UPDATE users SET full_name = COALESCE(?, full_name), status = COALESCE(?, status), updated_at = ? WHERE id = ?`).bind(
      body.fullName ?? null,
      body.status ?? null,
      now,
      row.userId,
    ),
  ];
  if (body.status === 'DISABLED') stmts.push(c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(row.userId));
  await c.env.DB.batch(stmts);
  await audit(c.env, c.get('user').id, 'STUDENT_UPDATED', 'student', id, { ...body });
  return c.json({ ok: true });
});

students.post('/:id/reset-password', async (c) => {
  const id = c.req.param('id');
  const row = await c.env.DB.prepare('SELECT user_id AS userId FROM students WHERE id = ?').bind(id).first<{ userId: string }>();
  if (!row) throw new ApiError(404, 'Không tìm thấy học sinh.', 'NOT_FOUND');
  const password = generatePassword(10);
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE users SET password_hash = ?, must_change_password = 1, updated_at = ? WHERE id = ?').bind(
      await hashPassword(password),
      nowIso(),
      row.userId,
    ),
    c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(row.userId),
  ]);
  await audit(c.env, c.get('user').id, 'PASSWORD_RESET', 'student', id);
  return c.json({ initialPassword: password });
});
