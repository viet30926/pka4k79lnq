import { Hono } from 'hono';
import type { Context } from 'hono';
import { MAX_UPLOAD_BYTES, type RequestAction, type RequestStatus } from '../../shared/constants';
import { parseScore } from '../../shared/score';
import { requestActionSchema, resubmitRequestSchema, submitRequestsSchema } from '../../shared/schemas';
import type { AppEnv, Env } from '../env';
import { audit, auditStatement } from '../lib/audit';
import { ApiError, intParam, likePattern, nowIso, parseJson, parseWith } from '../lib/http';
import { validateImageUpload } from '../lib/image';
import { staffOnly, studentOnly } from '../middleware';
import { isAccepting } from './periods';

export const requests = new Hono<AppEnv>();

const BASE_SELECT = `SELECT r.id, r.student_id AS studentId, r.exam_number AS examNumber, st.full_name AS studentName,
  st.class_name AS className, r.period_id AS periodId, p.name AS periodName, p.academic_year AS academicYear,
  p.status AS periodStatus, p.registration_deadline AS registrationDeadline,
  r.subject_id AS subjectId, sb.name AS subjectName, r.published_score AS publishedScore, r.component,
  r.payment_method AS paymentMethod, (r.proof_object_key IS NOT NULL) AS hasProof, r.status,
  r.teacher_message AS teacherMessage, r.export_note AS exportNote, vu.full_name AS verifiedByName,
  r.verified_at AS verifiedAt, r.created_at AS createdAt, r.updated_at AS updatedAt
  FROM review_requests r
  JOIN students st ON st.id = r.student_id
  JOIN exam_periods p ON p.id = r.period_id
  JOIN subjects sb ON sb.id = r.subject_id
  LEFT JOIN users vu ON vu.id = r.verified_by`;

type Row = Record<string, unknown> & {
  id: string;
  hasProof: number;
  periodStatus: string;
  registrationDeadline: string;
  status: RequestStatus;
  studentId: string;
};

function toDto(row: Row) {
  const { periodStatus, registrationDeadline, ...rest } = row;
  return {
    ...rest,
    hasProof: row.hasProof === 1,
    canResubmit: row.status === 'NEEDS_UPDATE' && isAccepting({ status: periodStatus, registrationDeadline }),
  };
}

async function currentStudentId(env: Env, userId: string): Promise<string> {
  const row = await env.DB.prepare('SELECT id FROM students WHERE user_id = ?').bind(userId).first<{ id: string }>();
  if (!row) throw new ApiError(403, 'Tài khoản chưa gắn với hồ sơ học sinh.', 'NO_STUDENT');
  return row.id;
}

/** Loads a request the caller may see. Students only ever see their own; others get 404 (no enumeration). */
async function loadAuthorized(c: Context<AppEnv>, id: string): Promise<Row> {
  const user = c.get('user');
  const row = await c.env.DB.prepare(`${BASE_SELECT} WHERE r.id = ?`).bind(id).first<Row>();
  if (!row) throw new ApiError(404, 'Không tìm thấy yêu cầu.', 'NOT_FOUND');
  if (user.role === 'STUDENT') {
    const own = await c.env.DB.prepare('SELECT 1 AS x FROM students WHERE id = ? AND user_id = ?').bind(row.studentId, user.id).first();
    if (!own) throw new ApiError(404, 'Không tìm thấy yêu cầu.', 'NOT_FOUND');
  }
  return row;
}

const SORTS: Record<string, string> = {
  createdAt: 'r.created_at',
  examNumber: 'r.exam_number',
  studentName: 'st.full_name',
  subject: 'sb.name',
  score: 'r.score_hundredths',
  status: 'r.status',
};

requests.get('/', async (c) => {
  const user = c.get('user');
  const where: string[] = [];
  const params: unknown[] = [];
  if (user.role === 'STUDENT') {
    where.push('r.student_id = ?');
    params.push(await currentStudentId(c.env, user.id));
  }
  const q = c.req.query();
  for (const [param, col] of [['periodId', 'r.period_id'], ['subjectId', 'r.subject_id'], ['paymentMethod', 'r.payment_method'], ['status', 'r.status']] as const) {
    if (q[param]) {
      where.push(`${col} = ?`);
      params.push(q[param]);
    }
  }
  if (user.role !== 'STUDENT' && !q.periodId) where.push('p.is_demo = 0'); // sandbox data stays out of the combined view
  if (q.q?.trim() && user.role !== 'STUDENT') {
    where.push(`(r.exam_number LIKE ? ESCAPE '\\' OR st.full_name LIKE ? ESCAPE '\\')`);
    const p = likePattern(q.q.trim());
    params.push(p, p);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const page = intParam(q.page, 1, 1, 10_000);
  const pageSize = intParam(q.pageSize, 20, 1, 100);
  const sortCol = SORTS[q.sort ?? ''] ?? SORTS.createdAt!;
  const dir = q.dir === 'asc' ? 'ASC' : 'DESC';
  const total =
    (
      await c.env.DB.prepare(
        `SELECT COUNT(*) AS n FROM review_requests r JOIN students st ON st.id = r.student_id JOIN exam_periods p ON p.id = r.period_id JOIN subjects sb ON sb.id = r.subject_id ${clause}`,
      )
        .bind(...params)
        .first<{ n: number }>()
    )?.n ?? 0;
  const { results } = await c.env.DB.prepare(`${BASE_SELECT} ${clause} ORDER BY ${sortCol} ${dir}, r.id LIMIT ? OFFSET ?`)
    .bind(...params, pageSize, (page - 1) * pageSize)
    .all<Row>();
  return c.json({ items: results.map(toDto), total, page, pageSize });
});

requests.get('/summary', async (c) => {
  const user = c.get('user');
  const where: string[] = [];
  const params: unknown[] = [];
  if (user.role === 'STUDENT') {
    where.push('student_id = ?');
    params.push(await currentStudentId(c.env, user.id));
  }
  const periodId = c.req.query('periodId');
  if (periodId && user.role !== 'STUDENT') {
    where.push('period_id = ?');
    params.push(periodId);
  } else if (user.role !== 'STUDENT') {
    where.push('period_id NOT IN (SELECT id FROM exam_periods WHERE is_demo = 1)');
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const row = await c.env.DB.prepare(
    `SELECT COUNT(*) AS total,
       COALESCE(SUM(status = 'PENDING_VERIFICATION'), 0) AS pending,
       COALESCE(SUM(status = 'VERIFIED'), 0) AS verified,
       COALESCE(SUM(status = 'NEEDS_UPDATE'), 0) AS needsUpdate,
       COALESCE(SUM(status = 'REJECTED'), 0) AS rejected
     FROM review_requests ${clause}`,
  )
    .bind(...params)
    .first<Record<string, number>>();
  const totalStudents =
    user.role === 'STUDENT'
      ? undefined
      : (await c.env.DB.prepare("SELECT COUNT(*) AS n FROM students s JOIN users u ON u.id = s.user_id WHERE u.status = 'ACTIVE' AND u.is_demo = 0").first<{ n: number }>())?.n ?? 0;
  return c.json({ ...row, totalStudents });
});

requests.get('/export', staffOnly, async (c) => {
  const periodId = c.req.query('periodId');
  if (!periodId) throw new ApiError(400, 'Vui lòng chọn đợt phúc khảo.', 'VALIDATION');
  const period = await c.env.DB.prepare('SELECT name, academic_year AS academicYear FROM exam_periods WHERE id = ?')
    .bind(periodId)
    .first<{ name: string; academicYear: string }>();
  if (!period) throw new ApiError(404, 'Không tìm thấy đợt phúc khảo.', 'NOT_FOUND');
  const { results } = await c.env.DB.prepare(
    `SELECT r.exam_number AS studentNumber, st.full_name AS fullName, sb.name AS subject, r.component,
            r.published_score AS publishedScore, r.export_note AS note
     FROM review_requests r JOIN students st ON st.id = r.student_id JOIN subjects sb ON sb.id = r.subject_id
     WHERE r.period_id = ? AND r.status = 'VERIFIED'
     ORDER BY r.exam_number, sb.sort_order, sb.name`,
  )
    .bind(periodId)
    .all();
  return c.json({ period, rows: results });
});

async function readPayload(c: Context<AppEnv>): Promise<{ payload: unknown; file: unknown }> {
  const length = Number(c.req.header('Content-Length') ?? 0);
  if (length > MAX_UPLOAD_BYTES + 512 * 1024) throw new ApiError(413, 'Dữ liệu gửi lên quá lớn.', 'FILE_TOO_LARGE');
  const form = await c.req.formData().catch(() => null);
  if (!form) throw new ApiError(400, 'Dữ liệu gửi lên không hợp lệ.', 'BAD_FORM');
  const raw = form.get('payload');
  let payload: unknown;
  try {
    payload = JSON.parse(typeof raw === 'string' ? raw : '');
  } catch {
    throw new ApiError(400, 'Dữ liệu gửi lên không hợp lệ.', 'BAD_JSON');
  }
  return { payload, file: form.get('proof') };
}

async function fetchPeriodForStudent(env: Env, periodId: string, isDemo: boolean) {
  const period = await env.DB.prepare('SELECT id, name, status, registration_deadline AS registrationDeadline, is_demo AS isDemo FROM exam_periods WHERE id = ?')
    .bind(periodId)
    .first<{ id: string; name: string; status: string; registrationDeadline: string; isDemo: number }>();
  if (!period || period.status === 'DRAFT' || (period.isDemo === 1) !== isDemo) throw new ApiError(404, 'Không tìm thấy đợt phúc khảo.', 'NOT_FOUND');
  // Server-side deadline enforcement (server clock, absolute instants — timezone independent).
  if (!isAccepting(period)) {
    throw new ApiError(403, 'Đợt phúc khảo đã đóng hoặc đã hết hạn đăng ký.', 'REGISTRATION_CLOSED');
  }
  return period;
}

requests.post('/', studentOnly, async (c) => {
  const user = c.get('user');
  const studentId = await currentStudentId(c.env, user.id); // identity comes from the session, never the client
  const { payload, file } = await readPayload(c);
  const body = parseWith(submitRequestsSchema, payload);
  const period = await fetchPeriodForStudent(c.env, body.periodId, user.isDemo);

  const subjectIds = body.items.map((i) => i.subjectId);
  if (new Set(subjectIds).size !== subjectIds.length) throw new ApiError(400, 'Mỗi môn chỉ được đăng ký một lần.', 'DUPLICATE_IN_REQUEST');
  const { results: allowed } = await c.env.DB.prepare(
    `SELECT s.id, s.name FROM exam_period_subjects eps JOIN subjects s ON s.id = eps.subject_id
     WHERE eps.period_id = ? AND s.is_active = 1 AND s.id IN (${subjectIds.map(() => '?').join(',')})`,
  )
    .bind(period.id, ...subjectIds)
    .all<{ id: string; name: string }>();
  if (allowed.length !== subjectIds.length) throw new ApiError(400, 'Có môn không thuộc đợt phúc khảo này.', 'BAD_SUBJECT');

  const { results: existing } = await c.env.DB.prepare(
    `SELECT sb.name FROM review_requests r JOIN subjects sb ON sb.id = r.subject_id
     WHERE r.student_id = ? AND r.period_id = ? AND r.subject_id IN (${subjectIds.map(() => '?').join(',')})`,
  )
    .bind(studentId, period.id, ...subjectIds)
    .all<{ name: string }>();
  if (existing.length) {
    throw new ApiError(409, `Bạn đã đăng ký phúc khảo môn: ${existing.map((e) => e.name).join(', ')}.`, 'DUPLICATE');
  }

  const examNumber = body.examNumber.toUpperCase();
  await assertExamNumber(c.env, period.id, studentId, examNumber);

  let proofKey: string | null = null;
  let proofType: string | null = null;
  if (body.paymentMethod === 'BANK_TRANSFER') {
    const upload = await validateImageUpload(file);
    proofKey = `proofs/${period.id}/${studentId}/${crypto.randomUUID()}.${upload.image.ext}`;
    proofType = upload.image.contentType;
    await c.env.UPLOADS.put(proofKey, upload.bytes, { httpMetadata: { contentType: proofType } });
  }

  const now = nowIso();
  const stmts: D1PreparedStatement[] = [];
  const ids: string[] = [];
  for (const item of body.items) {
    const score = parseScore(item.publishedScore);
    if (!score.ok) throw new ApiError(400, score.error, 'VALIDATION');
    const id = crypto.randomUUID();
    ids.push(id);
    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO review_requests (id, student_id, period_id, subject_id, exam_number, published_score, score_hundredths, component, payment_method,
          proof_object_key, proof_content_type, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_VERIFICATION', ?, ?)`,
      ).bind(id, studentId, period.id, item.subjectId, examNumber, score.text, score.hundredths, item.component, body.paymentMethod, proofKey, proofType, now, now),
      c.env.DB.prepare(
        `INSERT INTO review_request_events (id, request_id, action, from_status, to_status, actor_user_id, message, created_at)
         VALUES (?, ?, 'SUBMIT', NULL, 'PENDING_VERIFICATION', ?, '', ?)`,
      ).bind(crypto.randomUUID(), id, user.id, now),
    );
  }
  try {
    await c.env.DB.batch(stmts);
  } catch {
    if (proofKey) await c.env.UPLOADS.delete(proofKey);
    throw new ApiError(409, 'Không thể lưu đăng ký (có thể bạn đã đăng ký môn này).', 'DUPLICATE');
  }
  return c.json({ ids }, 201);
});

/** SBD rules: stable per student within a period, and unique across students (rejected requests free it up). */
async function assertExamNumber(env: Env, periodId: string, studentId: string, examNumber: string, changing = false) {
  const clash = await env.DB.prepare(
    `SELECT 1 AS x FROM review_requests WHERE period_id = ? AND exam_number = ? AND student_id <> ? AND status <> 'REJECTED' LIMIT 1`,
  )
    .bind(periodId, examNumber, studentId)
    .first();
  if (clash) {
    throw new ApiError(409, 'SBD này đã được học sinh khác sử dụng trong kì thi này. Vui lòng kiểm tra lại SBD trên phiếu báo dự thi.', 'DUPLICATE_EXAM_NUMBER', {
      examNumber: 'SBD đã được học sinh khác sử dụng.',
    });
  }
  if (changing) return;
  const mine = await env.DB.prepare(`SELECT exam_number AS n FROM review_requests WHERE period_id = ? AND student_id = ? AND exam_number <> '' LIMIT 1`)
    .bind(periodId, studentId)
    .first<{ n: string }>();
  if (mine && mine.n !== examNumber) {
    throw new ApiError(409, `Bạn đã đăng ký kì này với SBD ${mine.n}. Mỗi học sinh chỉ có một SBD trong một kì thi.`, 'EXAM_NUMBER_MISMATCH', {
      examNumber: `Phải trùng SBD đã đăng ký trước đó (${mine.n}).`,
    });
  }
}

async function deleteProofIfUnused(env: Env, key: string | null) {
  if (!key) return;
  const used = await env.DB.prepare('SELECT 1 AS x FROM review_requests WHERE proof_object_key = ? LIMIT 1').bind(key).first();
  if (!used) await env.UPLOADS.delete(key);
}

requests.post('/:id/resubmit', studentOnly, async (c) => {
  const user = c.get('user');
  const row = await loadAuthorized(c, c.req.param('id'));
  const { payload, file } = await readPayload(c);
  const body = parseWith(resubmitRequestSchema, payload);
  if (row.status !== 'NEEDS_UPDATE') throw new ApiError(409, 'Yêu cầu này hiện không thể chỉnh sửa.', 'NOT_EDITABLE');
  await fetchPeriodForStudent(c.env, row.periodId as string, user.isDemo);

  const score = parseScore(body.publishedScore);
  if (!score.ok) throw new ApiError(400, score.error, 'VALIDATION');
  const examNumber = body.examNumber.toUpperCase();
  await assertExamNumber(c.env, row.periodId as string, row.studentId, examNumber, true);
  const prev = await c.env.DB.prepare('SELECT proof_object_key AS k, proof_content_type AS t FROM review_requests WHERE id = ?')
    .bind(row.id)
    .first<{ k: string | null; t: string | null }>();
  let key = prev?.k ?? null;
  let type = prev?.t ?? null;
  if (body.paymentMethod === 'CASH') {
    key = null;
    type = null;
  } else if (file instanceof File && file.size > 0) {
    const upload = await validateImageUpload(file);
    key = `proofs/${row.periodId}/${row.studentId}/${crypto.randomUUID()}.${upload.image.ext}`;
    type = upload.image.contentType;
    await c.env.UPLOADS.put(key, upload.bytes, { httpMetadata: { contentType: type } });
  } else if (!key) {
    throw new ApiError(400, 'Vui lòng tải lên ảnh minh chứng chuyển khoản.', 'PROOF_REQUIRED');
  }
  const now = nowIso();
  const res = await c.env.DB.prepare(
    `UPDATE review_requests SET exam_number = ?, published_score = ?, score_hundredths = ?, component = ?, payment_method = ?, proof_object_key = ?,
       proof_content_type = ?, status = 'PENDING_VERIFICATION', verified_by = NULL, verified_at = NULL, updated_at = ?
     WHERE id = ? AND status = 'NEEDS_UPDATE'`,
  )
    .bind(examNumber, score.text, score.hundredths, body.component, body.paymentMethod, key, type, now, row.id)
    .run();
  if (!res.meta.changes) throw new ApiError(409, 'Yêu cầu này hiện không thể chỉnh sửa.', 'NOT_EDITABLE');
  // A student has one SBD per exam: keep every registration of this period consistent when it is corrected.
  await c.env.DB.prepare('UPDATE review_requests SET exam_number = ? WHERE period_id = ? AND student_id = ? AND exam_number <> ?')
    .bind(examNumber, row.periodId, row.studentId, examNumber)
    .run();
  await c.env.DB.prepare(
    `INSERT INTO review_request_events (id, request_id, action, from_status, to_status, actor_user_id, message, created_at)
     VALUES (?, ?, 'RESUBMIT', 'NEEDS_UPDATE', 'PENDING_VERIFICATION', ?, '', ?)`,
  )
    .bind(crypto.randomUUID(), row.id, user.id, now)
    .run();
  if (prev?.k && prev.k !== key) await deleteProofIfUnused(c.env, prev.k);
  return c.json({ ok: true });
});

requests.get('/:id', async (c) => {
  const row = await loadAuthorized(c, c.req.param('id'));
  const { results } = await c.env.DB.prepare(
    `SELECT e.id, e.action, e.from_status AS fromStatus, e.to_status AS toStatus, e.message, e.created_at AS createdAt,
            u.full_name AS actorName, u.role AS actorRole
     FROM review_request_events e LEFT JOIN users u ON u.id = e.actor_user_id
     WHERE e.request_id = ? ORDER BY e.created_at, e.id`,
  )
    .bind(row.id)
    .all();
  return c.json({ ...toDto(row), events: results });
});

const TRANSITIONS: Record<RequestAction, { from: RequestStatus[]; to: RequestStatus }> = {
  VERIFY: { from: ['PENDING_VERIFICATION', 'NEEDS_UPDATE', 'REJECTED'], to: 'VERIFIED' },
  REQUEST_UPDATE: { from: ['PENDING_VERIFICATION', 'VERIFIED'], to: 'NEEDS_UPDATE' },
  REJECT: { from: ['PENDING_VERIFICATION', 'NEEDS_UPDATE', 'VERIFIED'], to: 'REJECTED' },
  REOPEN: { from: ['REJECTED', 'VERIFIED'], to: 'NEEDS_UPDATE' },
};

requests.post('/:id/action', staffOnly, async (c) => {
  const user = c.get('user');
  const row = await loadAuthorized(c, c.req.param('id'));
  const body = await parseJson(c, requestActionSchema);
  const rule = TRANSITIONS[body.action];
  if ((body.action === 'REJECT' || body.action === 'REQUEST_UPDATE') && !body.message) {
    throw new ApiError(400, body.action === 'REJECT' ? 'Vui lòng nhập lý do từ chối.' : 'Vui lòng nhập nội dung cần bổ sung.', 'VALIDATION', {
      message: 'Vui lòng nhập nội dung.',
    });
  }
  if (!rule.from.includes(row.status)) throw new ApiError(409, 'Trạng thái hiện tại không cho phép thao tác này.', 'BAD_TRANSITION');

  const now = nowIso();
  const verifying = rule.to === 'VERIFIED';
  const res = await c.env.DB.prepare(
    `UPDATE review_requests SET status = ?, teacher_message = ?, export_note = COALESCE(?, export_note),
       verified_by = ?, verified_at = ?, updated_at = ? WHERE id = ? AND status = ?`,
  )
    .bind(rule.to, body.message, body.exportNote ?? null, verifying ? user.id : null, verifying ? now : null, now, row.id, row.status)
    .run();
  if (!res.meta.changes) throw new ApiError(409, 'Yêu cầu vừa được cập nhật bởi người khác. Hãy tải lại.', 'CONFLICT');
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO review_request_events (id, request_id, action, from_status, to_status, actor_user_id, message, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(crypto.randomUUID(), row.id, body.action, row.status, rule.to, user.id, body.message, now),
    auditStatement(c.env, user.id, `REQUEST_${body.action}`, 'review_request', row.id, { from: row.status, to: rule.to }),
  ]);
  return c.json({ ok: true, status: rule.to });
});

requests.get('/:id/proof', async (c) => {
  const row = await loadAuthorized(c, c.req.param('id'));
  const meta = await c.env.DB.prepare('SELECT proof_object_key AS k FROM review_requests WHERE id = ?').bind(row.id).first<{ k: string | null }>();
  if (!meta?.k) throw new ApiError(404, 'Yêu cầu này không có ảnh minh chứng.', 'NOT_FOUND');
  const obj = await c.env.UPLOADS.get(meta.k);
  if (!obj) throw new ApiError(404, 'Không tìm thấy ảnh minh chứng.', 'NOT_FOUND');
  const type = obj.httpMetadata?.contentType ?? 'application/octet-stream';
  const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
  const download = c.req.query('download') === '1';
  if (c.get('user').role !== 'STUDENT') {
    await audit(c.env, c.get('user').id, download ? 'PROOF_DOWNLOADED' : 'PROOF_VIEWED', 'review_request', row.id);
  }
  return new Response(obj.body, {
    headers: {
      'Content-Type': type,
      'Content-Disposition': download ? `attachment; filename="minh-chung-${String(row.examNumber).replace(/[^A-Za-z0-9]/g, '')}.${ext}"` : 'inline',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
});
