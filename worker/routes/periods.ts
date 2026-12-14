import { Hono } from 'hono';
import { periodSchema, periodStatusSchema } from '../../shared/schemas';
import type { Env, AppEnv } from '../env';
import { audit } from '../lib/audit';
import { ApiError, nowIso, parseJson } from '../lib/http';
import { validateImageUpload } from '../lib/image';
import { staffOnly } from '../middleware';

export const periods = new Hono<AppEnv>();

interface PeriodRow {
  id: string;
  name: string;
  academicYear: string;
  description: string;
  startsAt: string | null;
  registrationDeadline: string;
  status: 'DRAFT' | 'OPEN' | 'CLOSED' | 'COMPLETED';
  feeAmount: number;
  paymentInstructions: string;
  bankName: string;
  accountHolder: string;
  accountNumber: string;
  transferDescription: string;
  qrObjectKey: string | null;
  createdAt: string;
  isDemo: number;
  requestCount?: number;
}

const SELECT = `SELECT p.id, p.name, p.academic_year AS academicYear, p.description, p.starts_at AS startsAt,
  p.registration_deadline AS registrationDeadline, p.status, p.fee_amount AS feeAmount,
  p.payment_instructions AS paymentInstructions, p.bank_name AS bankName, p.account_holder AS accountHolder,
  p.account_number AS accountNumber, p.transfer_description AS transferDescription,
  p.qr_object_key AS qrObjectKey, p.created_at AS createdAt, p.is_demo AS isDemo,
  (SELECT COUNT(*) FROM review_requests r WHERE r.period_id = p.id) AS requestCount
  FROM exam_periods p`;

/** Single source of truth for "can students register right now" — always uses server time. */
export function isAccepting(p: { status: string; registrationDeadline: string }, now = Date.now()): boolean {
  return p.status === 'OPEN' && now <= Date.parse(p.registrationDeadline);
}

async function loadSubjects(env: Env, periodIds: string[]) {
  const map = new Map<string, { id: string; name: string }[]>();
  if (!periodIds.length) return map;
  const { results } = await env.DB.prepare(
    `SELECT eps.period_id AS periodId, s.id, s.name FROM exam_period_subjects eps
     JOIN subjects s ON s.id = eps.subject_id WHERE eps.period_id IN (${periodIds.map(() => '?').join(',')})
     ORDER BY s.sort_order, s.name`,
  )
    .bind(...periodIds)
    .all<{ periodId: string; id: string; name: string }>();
  for (const r of results) {
    const list = map.get(r.periodId) ?? [];
    list.push({ id: r.id, name: r.name });
    map.set(r.periodId, list);
  }
  return map;
}

function toDto(p: PeriodRow, subjects: { id: string; name: string }[], staff: boolean) {
  const { qrObjectKey, requestCount, isDemo, ...rest } = p;
  return {
    ...rest,
    isDemo: isDemo === 1,
    hasQr: !!qrObjectKey,
    subjects,
    isAccepting: isAccepting(p),
    ...(staff ? { requestCount: requestCount ?? 0 } : {}),
  };
}

periods.get('/', async (c) => {
  const user = c.get('user');
  const staff = user.role !== 'STUDENT';
  // Students only see open periods of their own kind: real students never see sandbox periods and vice versa.
  const { results } = await (staff
    ? c.env.DB.prepare(`${SELECT} ORDER BY p.created_at DESC`)
    : c.env.DB.prepare(`${SELECT} WHERE p.status = 'OPEN' AND p.is_demo = ? ORDER BY p.created_at DESC`).bind(user.isDemo ? 1 : 0)
  ).all<PeriodRow>();
  const subs = await loadSubjects(c.env, results.map((r) => r.id));
  return c.json({ items: results.map((r) => toDto(r, subs.get(r.id) ?? [], staff)) });
});

async function findPeriod(c: { env: Env }, id: string): Promise<PeriodRow> {
  const row = await c.env.DB.prepare(`${SELECT} WHERE p.id = ?`).bind(id).first<PeriodRow>();
  if (!row) throw new ApiError(404, 'Không tìm thấy đợt phúc khảo.', 'NOT_FOUND');
  return row;
}

periods.get('/:id', async (c) => {
  const staff = c.get('user').role !== 'STUDENT';
  const row = await findPeriod(c, c.req.param('id'));
  if (!staff && (row.status !== 'OPEN' || (row.isDemo === 1) !== c.get('user').isDemo)) throw new ApiError(404, 'Không tìm thấy đợt phúc khảo.', 'NOT_FOUND');
  const subs = await loadSubjects(c.env, [row.id]);
  return c.json(toDto(row, subs.get(row.id) ?? [], staff));
});

async function assertSubjectsExist(env: Env, ids: string[]) {
  const unique = [...new Set(ids)];
  const { results } = await env.DB.prepare(
    `SELECT id FROM subjects WHERE id IN (${unique.map(() => '?').join(',')})`,
  )
    .bind(...unique)
    .all();
  if (results.length !== unique.length) throw new ApiError(400, 'Có môn học không hợp lệ.', 'BAD_SUBJECT');
  return unique;
}

periods.post('/', staffOnly, async (c) => {
  const body = await parseJson(c, periodSchema);
  const subjectIds = await assertSubjectsExist(c.env, body.subjectIds);
  const id = crypto.randomUUID();
  const now = nowIso();
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO exam_periods (id, name, academic_year, description, starts_at, registration_deadline, status, fee_amount,
        payment_instructions, bank_name, account_holder, account_number, transfer_description, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      id, body.name, body.academicYear, body.description, body.startsAt ? new Date(body.startsAt).toISOString() : null, new Date(body.registrationDeadline).toISOString(),
      body.feeAmount, body.paymentInstructions, body.bankName, body.accountHolder, body.accountNumber, body.transferDescription,
      c.get('user').id, now, now,
    ),
    ...subjectIds.map((sid) => c.env.DB.prepare('INSERT INTO exam_period_subjects (period_id, subject_id) VALUES (?, ?)').bind(id, sid)),
  ]);
  await audit(c.env, c.get('user').id, 'PERIOD_CREATED', 'period', id, { name: body.name });
  return c.json({ id }, 201);
});

periods.put('/:id', staffOnly, async (c) => {
  const id = c.req.param('id');
  await findPeriod(c, id);
  const body = await parseJson(c, periodSchema);
  const subjectIds = await assertSubjectsExist(c.env, body.subjectIds);
  // Subjects that already have registrations cannot be removed from the period.
  const { results: used } = await c.env.DB.prepare('SELECT DISTINCT subject_id AS sid FROM review_requests WHERE period_id = ?')
    .bind(id)
    .all<{ sid: string }>();
  for (const u of used) {
    if (!subjectIds.includes(u.sid)) subjectIds.push(u.sid);
  }
  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE exam_periods SET name = ?, academic_year = ?, description = ?, starts_at = ?, registration_deadline = ?, fee_amount = ?,
        payment_instructions = ?, bank_name = ?, account_holder = ?, account_number = ?, transfer_description = ?, updated_at = ? WHERE id = ?`,
    ).bind(
      body.name, body.academicYear, body.description, body.startsAt ? new Date(body.startsAt).toISOString() : null, new Date(body.registrationDeadline).toISOString(), body.feeAmount,
      body.paymentInstructions, body.bankName, body.accountHolder, body.accountNumber, body.transferDescription, nowIso(), id,
    ),
    c.env.DB.prepare('DELETE FROM exam_period_subjects WHERE period_id = ?').bind(id),
    ...subjectIds.map((sid) => c.env.DB.prepare('INSERT INTO exam_period_subjects (period_id, subject_id) VALUES (?, ?)').bind(id, sid)),
  ]);
  await audit(c.env, c.get('user').id, 'PERIOD_UPDATED', 'period', id);
  return c.json({ ok: true });
});

periods.post('/:id/status', staffOnly, async (c) => {
  const id = c.req.param('id');
  const period = await findPeriod(c, id);
  const { status } = await parseJson(c, periodStatusSchema);
  if (status === 'OPEN' && Date.parse(period.registrationDeadline) < Date.now()) {
    throw new ApiError(409, 'Hạn đăng ký đã qua. Hãy cập nhật hạn đăng ký trước khi mở đợt.', 'DEADLINE_PASSED');
  }
  await c.env.DB.prepare('UPDATE exam_periods SET status = ?, updated_at = ? WHERE id = ?').bind(status, nowIso(), id).run();
  await audit(c.env, c.get('user').id, 'PERIOD_STATUS', 'period', id, { from: period.status, to: status });
  return c.json({ ok: true });
});

periods.delete('/:id', staffOnly, async (c) => {
  const id = c.req.param('id');
  const period = await findPeriod(c, id);
  if ((period.requestCount ?? 0) > 0) {
    throw new ApiError(409, 'Không thể xóa đợt đã có đăng ký. Hãy đóng đợt thay vì xóa.', 'HAS_REQUESTS');
  }
  await c.env.DB.prepare('DELETE FROM exam_periods WHERE id = ?').bind(id).run();
  if (period.qrObjectKey) await c.env.UPLOADS.delete(period.qrObjectKey);
  await audit(c.env, c.get('user').id, 'PERIOD_DELETED', 'period', id, { name: period.name });
  return c.json({ ok: true });
});

periods.post('/:id/qr', staffOnly, async (c) => {
  const id = c.req.param('id');
  const period = await findPeriod(c, id);
  const form = await c.req.formData().catch(() => null);
  const { bytes, image } = await validateImageUpload(form?.get('file'));
  const key = `qr/${id}/${crypto.randomUUID()}.${image.ext}`;
  await c.env.UPLOADS.put(key, bytes, { httpMetadata: { contentType: image.contentType } });
  await c.env.DB.prepare('UPDATE exam_periods SET qr_object_key = ?, updated_at = ? WHERE id = ?').bind(key, nowIso(), id).run();
  if (period.qrObjectKey) await c.env.UPLOADS.delete(period.qrObjectKey);
  await audit(c.env, c.get('user').id, 'PERIOD_QR_SET', 'period', id);
  return c.json({ ok: true });
});

periods.delete('/:id/qr', staffOnly, async (c) => {
  const id = c.req.param('id');
  const period = await findPeriod(c, id);
  await c.env.DB.prepare('UPDATE exam_periods SET qr_object_key = NULL, updated_at = ? WHERE id = ?').bind(nowIso(), id).run();
  if (period.qrObjectKey) await c.env.UPLOADS.delete(period.qrObjectKey);
  return c.json({ ok: true });
});

periods.get('/:id/qr', async (c) => {
  const staff = c.get('user').role !== 'STUDENT';
  const period = await findPeriod(c, c.req.param('id'));
  if ((!staff && (period.status !== 'OPEN' || (period.isDemo === 1) !== c.get('user').isDemo)) || !period.qrObjectKey) throw new ApiError(404, 'Không có ảnh QR.', 'NOT_FOUND');
  const obj = await c.env.UPLOADS.get(period.qrObjectKey);
  if (!obj) throw new ApiError(404, 'Không có ảnh QR.', 'NOT_FOUND');
  return new Response(obj.body, {
    headers: {
      'Content-Type': obj.httpMetadata?.contentType ?? 'application/octet-stream',
      'Content-Disposition': 'inline',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
});
