import { Hono } from 'hono';
import { bulkStudentsSchema, studentCreateSchema, studentUpdateSchema, type StudentInput } from '../../shared/schemas';
import type { AppEnv } from '../env';
import { audit } from '../lib/audit';
import { createStudentAccount, loadStudentKeys, nameKey } from '../lib/accounts';
import { generatePassword, hashPassword } from '../lib/crypto';
import { sortedIndices } from '../../shared/vietnamese';
import { ApiError, intParam, likePattern, nowIso, parseJson } from '../lib/http';
import { staffOnly } from '../middleware';

export const students = new Hono<AppEnv>();
students.use('*', staffOnly);

students.get('/', async (c) => {
  const q = (c.req.query('q') ?? '').trim();
  const status = c.req.query('status');
  const page = intParam(c.req.query('page'), 1, 1, 10_000);
  const pageSize = intParam(c.req.query('pageSize'), 20, 1, 100);
  const where: string[] = ['u.is_demo = 0'];
  const params: unknown[] = [];
  if (q) {
    where.push(`(s.class_name LIKE ? ESCAPE '\\' OR s.full_name LIKE ? ESCAPE '\\' OR u.username LIKE ? ESCAPE '\\')`);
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
    `SELECT s.id, s.full_name AS fullName, s.class_name AS className,
            u.username, u.status, u.must_change_password AS mustChangePassword, u.last_login_at AS lastLoginAt
     FROM students s JOIN users u ON u.id = s.user_id ${clause}
     ORDER BY CASE WHEN u.username GLOB 'hs[0-9]*' THEN CAST(SUBSTR(u.username, 3) AS INTEGER) ELSE 2147483647 END, s.full_name, s.id LIMIT ? OFFSET ?`,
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
  const { allowDuplicateName, ...input } = await parseJson(c, studentCreateSchema);
  if (!allowDuplicateName && (await loadStudentKeys(c.env, input.className)).has(nameKey(input.fullName))) {
    throw new ApiError(409, 'Đã có học sinh cùng họ tên trong lớp này. Hãy kiểm tra lại để tránh tạo trùng.', 'DUPLICATE_NAME');
  }
  const created = await createStudentAccount(c.env, input);
  await audit(c.env, c.get('user').id, 'STUDENT_CREATED', 'student', created.studentId);
  return c.json({ id: created.studentId, username: created.username, initialPassword: created.password }, 201);
});

type RowCheck = { index: number; fullName: string; className: string; ok: boolean; error?: string };

async function checkRows(c: { env: AppEnv['Bindings'] }, rows: StudentInput[]): Promise<RowCheck[]> {
  const known = new Map<string, Set<string>>();
  const out: RowCheck[] = [];
  for (const [index, row] of rows.entries()) {
    let keys = known.get(row.className);
    if (!keys) {
      keys = await loadStudentKeys(c.env, row.className);
      known.set(row.className, keys);
    }
    const key = nameKey(row.fullName);
    const error = keys.has(key) ? 'Đã có học sinh cùng họ tên trong lớp (hoặc bị trùng trong danh sách).' : undefined;
    keys.add(key);
    out.push({ index, fullName: row.fullName, className: row.className, ok: !error, error });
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
  const results: Array<RowCheck & { username?: string; initialPassword?: string }> = checks.map((c) => ({ ...c }));
  // Accounts are numbered hs1, hs2… in Vietnamese alphabetical order (given name first), so create them in that order.
  for (const i of sortedIndices(body.students.map((r) => r.fullName))) {
    const check = checks[i]!;
    if (!check.ok) continue;
    try {
      const created = await createStudentAccount(c.env, body.students[i]!);
      results[i] = { ...check, username: created.username, initialPassword: created.password };
    } catch {
      results[i] = { ...check, ok: false, error: 'Không thể tạo tài khoản. Vui lòng thử lại.' };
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
  const now = nowIso();
  const stmts = [
    c.env.DB.prepare(
      `UPDATE students SET full_name = COALESCE(?, full_name), class_name = COALESCE(?, class_name), updated_at = ? WHERE id = ?`,
    ).bind(body.fullName ?? null, body.className ?? null, now, id),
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
      await hashPassword(password, c.env.PBKDF2_ITERATIONS),
      nowIso(),
      row.userId,
    ),
    c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(row.userId),
  ]);
  await audit(c.env, c.get('user').id, 'PASSWORD_RESET', 'student', id);
  return c.json({ initialPassword: password });
});
