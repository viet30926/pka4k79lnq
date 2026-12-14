import { Hono } from 'hono';
import type { AppEnv, Env } from '../env';
import { audit } from '../lib/audit';
import { generatePassword, hashPassword } from '../lib/crypto';
import { nowIso } from '../lib/http';
import { adminOnly } from '../middleware';
import { formatVnDateTime } from '../../shared/time';

export const admin = new Hono<AppEnv>();
admin.use('*', adminOnly);

type Check = { id: string; label: string; status: 'ok' | 'warn' | 'fail'; detail: string; ms?: number };

async function timed(id: string, label: string, fn: () => Promise<{ status?: Check['status']; detail: string }>): Promise<Check> {
  const t0 = Date.now();
  try {
    const r = await fn();
    return { id, label, status: r.status ?? 'ok', detail: r.detail, ms: Date.now() - t0 };
  } catch (e) {
    return { id, label, status: 'fail', detail: e instanceof Error ? e.message.slice(0, 200) : 'Lỗi không xác định.', ms: Date.now() - t0 };
  }
}

/** Read-only health checks plus tiny scratch writes that are cleaned up immediately. */
admin.get('/diagnostics', async (c) => {
  const env = c.env;
  const checks: Check[] = [];
  checks.push(
    await timed('db-read', 'Cơ sở dữ liệu D1 (đọc)', async () => {
      const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table'").first<{ n: number }>();
      return { detail: `Kết nối tốt, ${r?.n ?? 0} bảng.` };
    }),
    await timed('db-write', 'Cơ sở dữ liệu D1 (ghi)', async () => {
      const key = `diag:${crypto.randomUUID()}`;
      await env.DB.prepare('INSERT INTO rate_limits (key, count, window_start) VALUES (?, 1, ?)').bind(key, Math.floor(Date.now() / 1000)).run();
      await env.DB.prepare('DELETE FROM rate_limits WHERE key = ?').bind(key).run();
      return { detail: 'Ghi và xóa bản ghi thử thành công.' };
    }),
    await timed('migrations', 'Phiên bản cấu trúc dữ liệu', async () => {
      const cols = await env.DB.prepare("SELECT COUNT(*) AS n FROM pragma_table_info('review_requests') WHERE name = 'exam_number'").first<{ n: number }>();
      const demo = await env.DB.prepare("SELECT COUNT(*) AS n FROM pragma_table_info('users') WHERE name = 'is_demo'").first<{ n: number }>();
      const ok = cols?.n === 1 && demo?.n === 1;
      return { status: ok ? 'ok' : 'fail', detail: ok ? 'Cấu trúc dữ liệu mới nhất.' : 'Thiếu migration mới. Hãy deploy lại để áp dụng migration.' };
    }),
    await timed('r2', 'Kho ảnh R2', async () => {
      const key = `diagnostics/${crypto.randomUUID()}.txt`;
      await env.UPLOADS.put(key, 'ok');
      const obj = await env.UPLOADS.get(key);
      const text = obj ? await obj.text() : '';
      await env.UPLOADS.delete(key);
      return { status: text === 'ok' ? 'ok' : 'fail', detail: text === 'ok' ? 'Ghi, đọc và xóa tệp thử thành công.' : 'Đọc lại tệp thử không khớp.' };
    }),
    await timed('hash', 'Băm mật khẩu (PBKDF2)', async () => {
      const t0 = Date.now();
      const h = await hashPassword('kiem-tra-he-thong', env.PBKDF2_ITERATIONS);
      const iterations = h.split('$')[1];
      return { status: 'ok', detail: `${iterations} vòng lặp, ~${Date.now() - t0} ms (thời gian tham khảo, không phải thời gian CPU).` };
    }),
    await timed('setup-token', 'Mã thiết lập SETUP_TOKEN', async () => ({
      status: env.SETUP_TOKEN ? 'warn' : 'ok',
      detail: env.SETUP_TOKEN
        ? 'Vẫn còn trong cấu hình. Đã có quản trị viên nên không còn tác dụng; có thể xóa khỏi Cloudflare để gọn hơn.'
        : 'Đã gỡ khỏi cấu hình.',
    })),
    await timed('periods', 'Đợt phúc khảo đang mở', async () => {
      const rows = await env.DB.prepare("SELECT name, registration_deadline AS d FROM exam_periods WHERE status = 'OPEN' AND is_demo = 0 ORDER BY registration_deadline").all<{ name: string; d: string }>();
      const late = rows.results.filter((r) => Date.parse(r.d) < Date.now());
      if (late.length) return { status: 'warn', detail: `${late.map((r) => r.name).join(', ')} đã quá hạn nhưng chưa đóng (học sinh không thể đăng ký).` };
      return { detail: rows.results.length ? rows.results.map((r) => `${r.name} (hạn ${formatVnDateTime(r.d)})`).join('; ') : 'Hiện không có đợt nào đang mở.' };
    }),
    await timed('time', 'Giờ máy chủ', async () => ({ detail: `${formatVnDateTime(nowIso())} (giờ Việt Nam).` })),
  );
  const counts = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM users WHERE role = 'STUDENT' AND is_demo = 0) AS students,
            (SELECT COUNT(*) FROM users WHERE role IN ('TEACHER','ADMIN')) AS staff,
            (SELECT COUNT(*) FROM exam_periods WHERE is_demo = 0) AS periods,
            (SELECT COUNT(*) FROM review_requests r JOIN exam_periods p ON p.id = r.period_id WHERE p.is_demo = 0) AS requests`,
  ).first();
  return c.json({ checks, counts, generatedAt: nowIso() });
});

const DEMO_NAMES = ['Nguyễn Minh Anh', 'Trần Quốc Bảo', 'Lê Thị Cẩm Tú', 'Phạm Đức Dũng', 'Hoàng Thu Hà', 'Vũ Thành Long'];
const DEMO_SCENARIOS = [
  'Đã có 2 yêu cầu: Toán đã xác minh, Ngữ văn đang chờ xác minh.',
  'Có yêu cầu cần bổ sung: dùng để quay cảnh học sinh cập nhật và gửi lại.',
  'Có yêu cầu bị từ chối kèm lý do.',
  'Có 1 yêu cầu đang chờ: dùng để quay cảnh giáo viên xác minh.',
  'Chưa đăng ký gì: dùng để quay cảnh học sinh đăng ký mới (chuyển khoản + tải ảnh).',
  'Chưa đăng ký gì: dùng để quay cảnh đăng ký bằng tiền mặt.',
];

async function demoState(env: Env) {
  const period = await env.DB.prepare('SELECT id, name, registration_deadline AS deadline FROM exam_periods WHERE is_demo = 1 LIMIT 1').first<{ id: string; name: string; deadline: string }>();
  const { results } = await env.DB.prepare("SELECT username, full_name AS fullName FROM users WHERE is_demo = 1 ORDER BY CAST(SUBSTR(username, 5) AS INTEGER)").all<{ username: string; fullName: string }>();
  return {
    exists: !!period || results.length > 0,
    period: period ?? null,
    accounts: results.map((r, i) => ({ ...r, scenario: DEMO_SCENARIOS[i] ?? '' })),
  };
}

admin.get('/demo', async (c) => c.json(await demoState(c.env)));

async function wipeDemo(env: Env) {
  const periods = await env.DB.prepare('SELECT id FROM exam_periods WHERE is_demo = 1').all<{ id: string }>();
  for (const p of periods.results) {
    for (const prefix of [`proofs/${p.id}/`, `qr/${p.id}/`]) {
      let cursor: string | undefined;
      do {
        const list = await env.UPLOADS.list({ prefix, cursor, limit: 500 });
        if (list.objects.length) await env.UPLOADS.delete(list.objects.map((o) => o.key));
        cursor = list.truncated ? list.cursor : undefined;
      } while (cursor);
    }
  }
  await env.DB.batch([
    env.DB.prepare('DELETE FROM review_requests WHERE period_id IN (SELECT id FROM exam_periods WHERE is_demo = 1)'),
    env.DB.prepare('DELETE FROM exam_periods WHERE is_demo = 1'),
    env.DB.prepare('DELETE FROM users WHERE is_demo = 1'), // students and sessions cascade
  ]);
}

/** Creates (or recreates) a clearly separated sandbox: demo period, demo students and sample requests. */
admin.post('/demo', async (c) => {
  const env = c.env;
  await wipeDemo(env);
  const now = nowIso();
  const password = generatePassword(10);
  const hash = await hashPassword(password, env.PBKDF2_ITERATIONS); // one shared password keeps this request cheap
  const subjects = (await env.DB.prepare('SELECT id, name FROM subjects WHERE is_active = 1 ORDER BY sort_order, name LIMIT 6').all<{ id: string; name: string }>()).results;
  const sid = (name: string, fallback: number) => subjects.find((s) => s.name === name)?.id ?? subjects[fallback % Math.max(subjects.length, 1)]?.id;
  const periodId = crypto.randomUUID();
  const deadline = new Date(Date.now() + 7 * 86_400_000).toISOString();
  const year = new Date().getFullYear();
  const stmts: D1PreparedStatement[] = [
    env.DB.prepare(
      `INSERT INTO exam_periods (id, name, academic_year, description, registration_deadline, status, fee_amount, payment_instructions,
        bank_name, account_holder, account_number, transfer_description, created_by, created_at, updated_at, is_demo)
       VALUES (?, ?, ?, ?, ?, 'OPEN', 30000, ?, 'Ngân hàng mẫu', 'TEN CHU TAI KHOAN', '0000000000', 'SBD HOTEN PHUC KHAO', ?, ?, ?, 1)`,
    ).bind(periodId, 'Kiểm tra cuối kì (DEMO)', `${year}-${year + 1}`, 'Đợt thử nghiệm để quay video hướng dẫn. Dữ liệu này không ảnh hưởng đến dữ liệu thật.', deadline,
      'Đây là thông tin mẫu cho video hướng dẫn, không chuyển khoản thật.', c.get('user').id, now, now),
    ...subjects.map((s) => env.DB.prepare('INSERT INTO exam_period_subjects (period_id, subject_id) VALUES (?, ?)').bind(periodId, s.id)),
  ];
  const studentIds: string[] = [];
  DEMO_NAMES.forEach((name, i) => {
    const userId = crypto.randomUUID();
    const studentId = crypto.randomUUID();
    studentIds.push(studentId);
    stmts.push(
      env.DB.prepare(
        `INSERT INTO users (id, username, password_hash, role, full_name, status, must_change_password, created_at, updated_at, is_demo)
         VALUES (?, ?, ?, 'STUDENT', ?, 'ACTIVE', 0, ?, ?, 1)`,
      ).bind(userId, `demo${i + 1}`, hash, name, now, now),
      env.DB.prepare('INSERT INTO students (id, user_id, student_number, full_name, class_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(studentId, userId, studentId, name, '12A4', now, now),
    );
  });
  type Sample = { student: number; subject: string; score: string; hundredths: number; status: 'PENDING_VERIFICATION' | 'VERIFIED' | 'NEEDS_UPDATE' | 'REJECTED'; message?: string; component: 'ESSAY' | 'BOTH' | 'MULTIPLE_CHOICE' };
  const samples: Sample[] = [
    { student: 0, subject: 'Toán', score: '7,0', hundredths: 700, status: 'VERIFIED', component: 'ESSAY' },
    { student: 0, subject: 'Ngữ văn', score: '6,5', hundredths: 650, status: 'PENDING_VERIFICATION', component: 'BOTH' },
    { student: 1, subject: 'Toán', score: '5,75', hundredths: 575, status: 'NEEDS_UPDATE', message: 'Em ghi sai điểm đã công bố, vui lòng kiểm tra lại.', component: 'ESSAY' },
    { student: 2, subject: 'Tiếng Anh', score: '8,2', hundredths: 820, status: 'REJECTED', message: 'Chưa nộp lệ phí phúc khảo.', component: 'MULTIPLE_CHOICE' },
    { student: 3, subject: 'Vật lí', score: '6,0', hundredths: 600, status: 'PENDING_VERIFICATION', component: 'BOTH' },
  ];
  samples.forEach((sm, k) => {
    const subjectId = sid(sm.subject, k);
    if (!subjectId) return;
    const id = crypto.randomUUID();
    stmts.push(
      env.DB.prepare(
        `INSERT INTO review_requests (id, student_id, period_id, subject_id, exam_number, published_score, score_hundredths, component, payment_method,
          status, teacher_message, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'CASH', ?, ?, ?, ?)`,
      ).bind(id, studentIds[sm.student], periodId, subjectId, `9000${sm.student + 1}`, sm.score, sm.hundredths, sm.component, sm.status, sm.message ?? '', now, now),
      env.DB.prepare(
        `INSERT INTO review_request_events (id, request_id, action, from_status, to_status, actor_user_id, message, created_at)
         VALUES (?, ?, 'SUBMIT', NULL, 'PENDING_VERIFICATION', NULL, '', ?)`,
      ).bind(crypto.randomUUID(), id, now),
    );
  });
  await env.DB.batch(stmts);
  await audit(env, c.get('user').id, 'DEMO_CREATED', 'system', null);
  return c.json({ ...(await demoState(env)), password }, 201);
});

admin.post('/demo/reset-password', async (c) => {
  const password = generatePassword(10);
  const hash = await hashPassword(password, c.env.PBKDF2_ITERATIONS);
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE users SET password_hash = ?, must_change_password = 0, status = ?, updated_at = ? WHERE is_demo = 1').bind(hash, 'ACTIVE', nowIso()),
    c.env.DB.prepare('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE is_demo = 1)'),
  ]);
  return c.json({ password });
});

admin.delete('/demo', async (c) => {
  await wipeDemo(c.env);
  await audit(c.env, c.get('user').id, 'DEMO_DELETED', 'system', null);
  return c.json({ ok: true });
});
