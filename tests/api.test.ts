import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, PNG_BYTES, createContext, proofForm, type TestContext } from './helpers';

let ctx: TestContext;
let admin: Client;
let teacher: Client;
const ADMIN_PW = 'Admin12345';
const TEACHER_PW = 'Teacher12345';
let periodId: string;
let toan: string;
let van: string;
let anh: string;
const accounts: { username: string; password: string }[] = [];
/** Each student types their own exam number (SBD) per registration. */
const sbd = (i: number) => `12${String(i + 1).padStart(4, '0')}`;

const studentClients = new Map<number, Client>();

/** Logs a student in (first login forces a password change); later calls reuse the session. */
async function loginStudent(i: number, newPassword = 'MatKhau12345'): Promise<Client> {
  const cached = studentClients.get(i);
  if (cached) return cached;
  const a = accounts[i]!;
  const c = new Client(ctx);
  const res = await c.login(a.username, a.password);
  expect(res.status).toBe(200);
  expect(res.data.user.mustChangePassword).toBe(true);
  const ch = await c.post('/api/auth/change-password', { currentPassword: a.password, newPassword, confirmPassword: newPassword });
  expect(ch.status).toBe(200);
  studentClients.set(i, c);
  return c;
}

beforeAll(async () => {
  ctx = await createContext();
  admin = new Client(ctx);
  teacher = new Client(ctx);
});
afterAll(async () => {
  await ctx.dispose();
});

describe('bootstrap and authentication', () => {
  it('requires setup until an administrator exists, then disables the flow', async () => {
    const anon = new Client(ctx);
    expect((await anon.get('/api/setup/status')).data.needsSetup).toBe(true);
    const bad = await anon.post('/api/setup', { setupToken: 'wrong', username: 'admin', fullName: 'Quản trị', password: ADMIN_PW });
    expect(bad.status).toBe(403);
    const ok = await anon.post('/api/setup', { setupToken: 'test-setup-token-123', username: 'admin', fullName: 'Quản trị', password: ADMIN_PW });
    expect(ok.status).toBe(201);
    expect((await anon.get('/api/setup/status')).data.needsSetup).toBe(false);
    const again = await anon.post('/api/setup', { setupToken: 'test-setup-token-123', username: 'admin2', fullName: 'X Y', password: ADMIN_PW });
    expect(again.status).toBe(403);
  });

  it('rejects unauthenticated access and missing CSRF tokens', async () => {
    const anon = new Client(ctx);
    expect((await anon.get('/api/students')).status).toBe(401);
    expect((await admin.login('admin', 'sai-mat-khau')).status).toBe(401);
    expect((await admin.login('admin', ADMIN_PW)).status).toBe(200);
    const noCsrf = await admin.call('POST', '/api/subjects', { name: 'Môn thử' }, { csrf: false });
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.data.code).toBe('BAD_CSRF');
    const crossOrigin = await admin.call('POST', '/api/subjects', { name: 'Môn thử' }, { headers: { Origin: 'https://evil.example' } });
    expect(crossOrigin.status).toBe(403);
  });

  it('sets a hardened session cookie and stores only a hashed token', async () => {
    const c = new Client(ctx);
    const res = await c.login('admin', ADMIN_PW);
    const cookie = res.headers.get('set-cookie')!;
    expect(cookie).toMatch(/^__Host-sid=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    const token = cookie.split(';')[0]!.split('=')[1]!;
    const hit = await ctx.db.prepare('SELECT 1 AS x FROM sessions WHERE id = ?').bind(token).first();
    expect(hit).toBeNull();
    expect(JSON.stringify(res.data)).not.toMatch(/password_hash|pbkdf2/);
  });

  it('forces a password change on first login and enforces roles', async () => {
    const created = await admin.post('/api/users', { username: 'gv.hai', fullName: 'Giáo viên Hải', role: 'TEACHER' });
    expect(created.status).toBe(201);
    const first = created.data.initialPassword as string;
    const login = await teacher.login('gv.hai', first);
    expect(login.data.user.mustChangePassword).toBe(true);
    const blocked = await teacher.get('/api/students');
    expect(blocked.status).toBe(403);
    expect(blocked.data.code).toBe('PASSWORD_CHANGE_REQUIRED');
    const weak = await teacher.post('/api/auth/change-password', { currentPassword: first, newPassword: 'abc', confirmPassword: 'abc' });
    expect(weak.status).toBe(400);
    const ok = await teacher.post('/api/auth/change-password', { currentPassword: first, newPassword: TEACHER_PW, confirmPassword: TEACHER_PW });
    expect(ok.status).toBe(200);
    expect((await teacher.get('/api/students')).status).toBe(200);
    expect((await teacher.get('/api/users')).status).toBe(403); // admin-only
    expect((await teacher.get('/api/audit-logs')).status).toBe(403);
  });

  it('rate limits repeated failed logins', async () => {
    const c = new Client(ctx);
    const codes: number[] = [];
    for (let i = 0; i < 7; i++) codes.push((await c.login('admin', 'nope-nope-1')).status);
    expect(codes.slice(0, 5).every((s) => s === 401)).toBe(true);
    expect(codes[6]).toBe(429);
    // Even the right password is blocked during the lockout window.
    expect((await c.login('admin', ADMIN_PW)).status).toBe(429);
  });

  it('logs out and invalidates the session', async () => {
    const c = new Client(ctx);
    await c.login('admin', ADMIN_PW);
    expect((await c.get('/api/auth/me')).status).toBe(200);
    const saved = c.cookie;
    await c.post('/api/auth/logout');
    c.cookie = saved;
    expect((await c.get('/api/auth/me')).status).toBe(401);
  });
});

describe('student accounts', () => {
  it('creates accounts in bulk with unique usernames and strong one-time passwords', async () => {
    const students = Array.from({ length: 12 }, (_, i) => ({ fullName: `Học sinh ${String.fromCharCode(65 + i)}`, className: '12A4' }));
    const preview = await teacher.post('/api/students/preview', { students });
    expect(preview.data.rows.every((r: any) => r.ok)).toBe(true);
    const res = await teacher.post('/api/students/bulk', { students });
    expect(res.status).toBe(200);
    expect(res.data.createdCount).toBe(12);
    for (const r of res.data.results) accounts.push({ username: r.username, password: r.initialPassword });
    expect(new Set(accounts.map((a) => a.username)).size).toBe(12);
    expect(new Set(accounts.map((a) => a.password)).size).toBe(12);
    expect(accounts.every((a) => a.password.length >= 10 && /[A-Za-z]/.test(a.password) && /\d/.test(a.password))).toBe(true);
    const hashes = await ctx.db.prepare('SELECT password_hash AS h FROM users WHERE role = ?').bind('STUDENT').all<{ h: string }>();
    for (const a of accounts) expect(hashes.results.some((h) => h.h.includes(a.password))).toBe(false);
    expect(hashes.results.every((h) => h.h.startsWith('pbkdf2-sha256$'))).toBe(true);
  });

  it('prevents duplicate names within a class (existing and within the same list)', async () => {
    const dup = await teacher.post('/api/students/bulk', {
      students: [
        { fullName: 'Học sinh A', className: '12A4' }, // exists
        { fullName: 'Nguyễn Văn Hợp Lệ', className: '12A4' },
        { fullName: 'nguyen van hop le', className: '12A4' }, // same name, no diacritics
        { fullName: 'Học sinh A', className: '12A5' }, // other class is fine
      ],
    });
    expect(dup.data.createdCount).toBe(2);
    expect(dup.data.results.map((r: any) => r.ok)).toEqual([false, true, false, true]);
    const same = await teacher.post('/api/students', { fullName: 'Học sinh B', className: '12A4' });
    expect(same.status).toBe(409);
    expect(same.data.code).toBe('DUPLICATE_NAME');
    expect((await teacher.post('/api/students', { fullName: 'Học sinh B', className: '12A4', allowDuplicateName: true })).status).toBe(201);
    expect((await teacher.post('/api/students', { fullName: '', className: '12A4' })).status).toBe(400);
  });

  it('numbers usernames hs1, hs2… in Vietnamese alphabetical order of the given name', async () => {
    // The 12 imported students (A…L) were created out of order in the request but numbered by name.
    expect(accounts.map((a) => a.username)).toEqual(Array.from({ length: 12 }, (_, i) => `hs${i + 1}`));
    const shuffled = await teacher.post('/api/students/bulk', {
      students: [
        { fullName: 'Trần Văn Dũng', className: '12B1' },
        { fullName: 'Lê Thị Bình', className: '12B1' },
        { fullName: 'Nguyễn Văn Bình', className: '12B1' }, // same given name: middle name decides (Thị < Văn)
        { fullName: 'Phạm Đức Anh', className: '12B1' },
        { fullName: 'Đỗ Minh Đăng', className: '12B1' },
      ],
    });
    const byName = Object.fromEntries(shuffled.data.results.map((r: any, i: number) => [['Dung', 'LeBinh', 'NguyenBinh', 'Anh', 'Dang'][i], r.username]));
    const order = ['Anh', 'LeBinh', 'NguyenBinh', 'Dung', 'Dang'].map((k) => Number(byName[k].slice(2)));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(Object.values(byName)).size).toBe(5);
    const all = await ctx.db.prepare("SELECT username FROM users WHERE role = 'STUDENT'").all<{ username: string }>();
    expect(all.results.every((r) => /^hs[1-9]\d*$/.test(r.username))).toBe(true);
  });

  it('keeps student accounts away from teacher routes', async () => {
    const s = await loginStudent(0);
    for (const path of ['/api/students', '/api/requests/export?periodId=x', '/api/users', '/api/audit-logs']) {
      expect((await s.get(path)).status).toBe(403);
    }
    expect((await s.post('/api/students', { fullName: 'Hack Er' })).status).toBe(403);
  });

  it('resets passwords and disables accounts', async () => {
    const list = await teacher.get('/api/students?q=Học%20sinh%20L');
    const id = list.data.items[0].id;
    const reset = await teacher.post(`/api/students/${id}/reset-password`);
    expect(reset.data.initialPassword).toBeTruthy();
    const c = new Client(ctx);
    expect((await c.login(accounts[11]!.username, accounts[11]!.password)).status).toBe(401); // old password dead
    expect((await c.login(accounts[11]!.username, reset.data.initialPassword)).status).toBe(200);
    const dis = await teacher.call('PATCH', `/api/students/${id}`, { status: 'DISABLED' });
    expect(dis.status).toBe(200);
    expect((await c.get('/api/auth/me')).status).toBe(401);
    expect((await new Client(ctx).login(accounts[11]!.username, reset.data.initialPassword)).status).toBe(403);
  });
});

describe('periods and registrations', () => {
  it('creates a period and enforces deadline-based opening', async () => {
    const subs = await teacher.get('/api/subjects');
    const byName = (n: string) => subs.data.items.find((s: any) => s.name === n).id as string;
    toan = byName('Toán');
    van = byName('Ngữ văn');
    anh = byName('Tiếng Anh');
    const body = {
      name: 'Cuối kì I',
      academicYear: '2026-2027',
      description: '',
      registrationDeadline: new Date(Date.now() + 86_400_000).toISOString(),
      subjectIds: [toan, van, anh],
      feeAmount: 30000,
      paymentInstructions: 'Chuyển khoản đúng nội dung',
      bankName: 'Vietcombank',
      accountHolder: 'NGUYEN VAN A',
      accountNumber: '0123456789',
      transferDescription: 'SBD HOTEN PHUCKHAO',
    };
    const res = await teacher.call('POST', '/api/periods', body);
    expect(res.status).toBe(201);
    periodId = res.data.id;
    const s = await loginStudent(1);
    expect((await s.get('/api/periods')).data.items).toHaveLength(0); // DRAFT hidden from students
    const stale = await teacher.call('POST', '/api/periods', { ...body, name: 'Cũ', registrationDeadline: new Date(Date.now() - 1000).toISOString() });
    expect((await teacher.post(`/api/periods/${stale.data.id}/status`, { status: 'OPEN' })).status).toBe(409);
    expect((await teacher.post(`/api/periods/${periodId}/status`, { status: 'OPEN' })).status).toBe(200);
    expect((await s.get('/api/periods')).data.items).toHaveLength(1);
  });

  it('validates decimal-comma scores, proof presence and image content', async () => {
    const s = await loginStudent(2);
    const item = (subjectId: string, publishedScore: string, component = 'BOTH') => ({ subjectId, publishedScore, component });
    const post = (payload: unknown, file?: Parameters<typeof proofForm>[1]) => s.call('POST', '/api/requests', proofForm(payload, file));
    const base = { periodId, examNumber: sbd(2), paymentMethod: 'BANK_TRANSFER' };

    expect((await post({ ...base, items: [item(toan, '10,5')] }, {})).status).toBe(400);
    expect((await post({ ...base, items: [item(toan, '7,255')] }, {})).status).toBe(400);
    expect((await post({ ...base, items: [item(toan, 'abc')] }, {})).status).toBe(400);
    const missing = await post({ ...base, items: [item(toan, '7,5')] });
    expect(missing.status).toBe(400);
    expect(missing.data.code).toBe('PROOF_REQUIRED');
    const fake = await post({ ...base, items: [item(toan, '7,5')] }, { bytes: new TextEncoder().encode('<script>alert(1)</script>'), type: 'image/png' });
    expect(fake.status).toBe(415);
    const wrongMime = await post({ ...base, items: [item(toan, '7,5')] }, { bytes: PNG_BYTES, type: 'image/gif' });
    expect(wrongMime.status).toBe(415);
    const big = await post({ ...base, items: [item(toan, '7,5')] }, { bytes: new Uint8Array(5 * 1024 * 1024 + 10).fill(1), type: 'image/png' });
    expect(big.status).toBe(413);
    const count = await ctx.db.prepare('SELECT COUNT(*) AS n FROM review_requests').first<{ n: number }>();
    expect(count?.n).toBe(0);
  });

  it('creates one request per subject, preserving the decimal comma, and blocks duplicates', async () => {
    const s = await loginStudent(2);
    const payload = {
      periodId,
      examNumber: sbd(2).toLowerCase(), // normalised to upper-case
      paymentMethod: 'BANK_TRANSFER',
      studentId: 'someone-else', // must be ignored
      items: [
        { subjectId: toan, publishedScore: '7,0', component: 'MULTIPLE_CHOICE' },
        { subjectId: van, publishedScore: '8.25', component: 'ESSAY' },
        { subjectId: anh, publishedScore: '9,8', component: 'BOTH' },
      ],
    };
    const res = await s.call('POST', '/api/requests', proofForm(payload, {}));
    expect(res.status).toBe(201);
    expect(res.data.ids).toHaveLength(3);
    const list = await s.get('/api/requests');
    expect(list.data.total).toBe(3);
    const scores = Object.fromEntries(list.data.items.map((r: any) => [r.subjectName, r.publishedScore]));
    expect(scores).toEqual({ Toán: '7,0', 'Ngữ văn': '8,25', 'Tiếng Anh': '9,8' });
    expect(list.data.items.every((r: any) => r.status === 'PENDING_VERIFICATION')).toBe(true);
    const dup = await s.call('POST', '/api/requests', proofForm({ periodId, examNumber: sbd(2), paymentMethod: 'BANK_TRANSFER', items: [{ subjectId: toan, publishedScore: '5', component: 'ESSAY' }] }, {}));
    expect(dup.status).toBe(409);
    const sum = await s.get('/api/requests/summary');
    expect(sum.data).toMatchObject({ total: 3, pending: 3, verified: 0 });
  });

  it('enforces exam-number rules (format, uniqueness across students, stable per student)', async () => {
    const s = await loginStudent(5);
    const pay = (examNumber: string, subjectId = toan) => s.call('POST', '/api/requests', proofForm({ periodId, examNumber, paymentMethod: 'CASH', items: [{ subjectId, publishedScore: '5', component: 'ESSAY' }] }));
    expect((await pay('')).status).toBe(400);
    expect((await pay('12 34')).status).toBe(400);
    expect((await pay('ab')).status).toBe(400);
    const taken = await pay(sbd(2)); // already used by student 2
    expect(taken.status).toBe(409);
    expect(taken.data.code).toBe('DUPLICATE_EXAM_NUMBER');
    expect((await pay(sbd(5), toan)).status).toBe(201);
    const changed = await pay('999999', van); // second registration must keep the same SBD
    expect(changed.status).toBe(409);
    expect(changed.data.code).toBe('EXAM_NUMBER_MISMATCH');
    expect((await pay(sbd(5).toLowerCase(), van)).status).toBe(201);
    const stored = await ctx.db.prepare('SELECT DISTINCT exam_number AS n FROM review_requests WHERE student_id = (SELECT id FROM students WHERE user_id = (SELECT id FROM users WHERE username = ?))').bind(accounts[5]!.username).all<{ n: string }>();
    expect(stored.results.map((r) => r.n)).toEqual([sbd(5)]);
    await ctx.db.prepare("DELETE FROM review_requests WHERE exam_number = ?").bind(sbd(5)).run();
  });

  it('accepts cash payments without an image', async () => {
    const s = await loginStudent(3);
    const res = await s.call('POST', '/api/requests', proofForm({ periodId, examNumber: sbd(3), paymentMethod: 'CASH', items: [{ subjectId: toan, publishedScore: '6,5', component: 'ESSAY' }] }));
    expect(res.status).toBe(201);
  });

  it('rejects registrations after the deadline using server time', async () => {
    const s = await loginStudent(4);
    await ctx.db.prepare('UPDATE exam_periods SET registration_deadline = ? WHERE id = ?').bind(new Date(Date.now() - 60_000).toISOString(), periodId).run();
    const late = await s.call('POST', '/api/requests', proofForm({ periodId, examNumber: sbd(4), paymentMethod: 'CASH', items: [{ subjectId: toan, publishedScore: '6,5', component: 'ESSAY' }] }));
    expect(late.status).toBe(403);
    expect(late.data.code).toBe('REGISTRATION_CLOSED');
    await ctx.db.prepare('UPDATE exam_periods SET registration_deadline = ? WHERE id = ?').bind(new Date(Date.now() + 86_400_000).toISOString(), periodId).run();
    // A manually closed period is also refused.
    await teacher.post(`/api/periods/${periodId}/status`, { status: 'CLOSED' });
    const closed = await s.call('POST', '/api/requests', proofForm({ periodId, examNumber: sbd(4), paymentMethod: 'CASH', items: [{ subjectId: van, publishedScore: '6,5', component: 'ESSAY' }] }));
    expect(closed.status).toBe(403);
    await teacher.post(`/api/periods/${periodId}/status`, { status: 'OPEN' });
  });

  it('prevents cross-student access to records and payment proofs', async () => {
    const owner = await loginStudent(2);
    const other = await loginStudent(3);
    const mine = (await owner.get('/api/requests')).data.items.find((r: any) => r.subjectName === 'Toán');
    expect((await owner.get(`/api/requests/${mine.id}/proof`)).status).toBe(200);
    expect((await other.get(`/api/requests/${mine.id}`)).status).toBe(404);
    expect((await other.get(`/api/requests/${mine.id}/proof`)).status).toBe(404);
    expect((await other.post(`/api/requests/${mine.id}/action`, { action: 'VERIFY' })).status).toBe(403);
    const list = await other.get('/api/requests');
    expect(list.data.items.every((r: any) => r.examNumber === sbd(3))).toBe(true);
    expect((await new Client(ctx).get(`/api/requests/${mine.id}/proof`)).status).toBe(401);
  });
});

describe('teacher verification and export data', () => {
  it('verifies, requests updates, rejects, and records history', async () => {
    const all = (await teacher.get(`/api/requests?periodId=${periodId}&pageSize=100&sort=examNumber&dir=asc`)).data;
    expect(all.total).toBe(4);
    const toanReq = all.items.find((r: any) => r.subjectName === 'Toán' && r.examNumber === sbd(2));
    const vanReq = all.items.find((r: any) => r.subjectName === 'Ngữ văn');
    const anhReq = all.items.find((r: any) => r.subjectName === 'Tiếng Anh');

    const img = await teacher.get(`/api/requests/${toanReq.id}/proof`);
    expect(img.status).toBe(200);
    expect(img.headers.get('content-type')).toBe('image/png');
    expect(img.headers.get('cache-control')).toMatch(/no-store/);

    expect((await teacher.post(`/api/requests/${vanReq.id}/action`, { action: 'REJECT', message: '' })).status).toBe(400);
    const v = await teacher.post(`/api/requests/${toanReq.id}/action`, { action: 'VERIFY', message: '', exportNote: 'Đã nộp lệ phí' });
    expect(v.status).toBe(200);
    expect((await teacher.post(`/api/requests/${toanReq.id}/action`, { action: 'VERIFY' })).status).toBe(409);
    expect((await teacher.post(`/api/requests/${vanReq.id}/action`, { action: 'REQUEST_UPDATE', message: 'Ảnh chuyển khoản bị mờ' })).status).toBe(200);
    expect((await teacher.post(`/api/requests/${anhReq.id}/action`, { action: 'REJECT', message: 'Sai điểm' })).status).toBe(200);

    const detail = (await teacher.get(`/api/requests/${toanReq.id}`)).data;
    expect(detail.status).toBe('VERIFIED');
    expect(detail.verifiedByName).toBe('Giáo viên Hải');
    expect(detail.verifiedAt).toBeTruthy();
    expect(detail.events.map((e: any) => e.action)).toEqual(['SUBMIT', 'VERIFY']);
    const log = await admin.get('/api/audit-logs');
    expect(log.data.items.some((l: any) => l.action === 'REQUEST_VERIFY' && l.entityId === toanReq.id)).toBe(true);

    // Student sees the new status on the next load, and can fix NEEDS_UPDATE items.
    const s = await loginStudent(2);
    const mine = (await s.get('/api/requests')).data.items;
    const byStatus = Object.fromEntries(mine.map((r: any) => [r.subjectName, r]));
    expect(byStatus['Toán'].status).toBe('VERIFIED');
    expect(byStatus['Ngữ văn'].status).toBe('NEEDS_UPDATE');
    expect(byStatus['Ngữ văn'].teacherMessage).toBe('Ảnh chuyển khoản bị mờ');
    expect(byStatus['Ngữ văn'].canResubmit).toBe(true);
    expect(byStatus['Tiếng Anh'].status).toBe('REJECTED');
    expect(byStatus['Tiếng Anh'].canResubmit).toBe(false);
    expect((await s.post(`/api/requests/${byStatus['Toán'].id}/resubmit`, undefined)).status).toBeGreaterThanOrEqual(400);

    const re = await s.call('POST', `/api/requests/${byStatus['Ngữ văn'].id}/resubmit`, proofForm({ examNumber: sbd(2), publishedScore: '8,5', component: 'ESSAY', paymentMethod: 'BANK_TRANSFER' }, {}));
    expect(re.status).toBe(200);
    const after = (await s.get(`/api/requests/${byStatus['Ngữ văn'].id}`)).data;
    expect(after.status).toBe('PENDING_VERIFICATION');
    expect(after.publishedScore).toBe('8,5');

    // Rejected items can be reopened explicitly by a teacher.
    expect((await teacher.post(`/api/requests/${anhReq.id}/action`, { action: 'REOPEN' })).status).toBe(200);
  });

  it('exports only VERIFIED requests', async () => {
    const res = await teacher.get(`/api/requests/export?periodId=${periodId}`);
    expect(res.status).toBe(200);
    expect(res.data.rows).toHaveLength(1);
    expect(res.data.rows[0]).toMatchObject({ studentNumber: sbd(2), subject: 'Toán', component: 'MULTIPLE_CHOICE', publishedScore: '7,0', note: 'Đã nộp lệ phí' });
    expect(res.data.period).toEqual({ name: 'Cuối kì I', academicYear: '2026-2027' });
    const s = await loginStudent(2);
    expect((await s.get(`/api/requests/export?periodId=${periodId}`)).status).toBe(403);
  });

  it('computes teacher summary statistics', async () => {
    const sum = (await teacher.get('/api/requests/summary')).data;
    expect(sum.totalStudents).toBeGreaterThan(10);
    expect(sum.total).toBe(4);
    expect(sum.verified).toBe(1);
    expect(sum).toMatchObject({ pending: 2, needsUpdate: 1, rejected: 0 }); // Văn resubmitted, Anh reopened
  });
});

describe('admin system test and demo sandbox', () => {
  let demoPassword = '';

  it('is restricted to administrators and reports health', async () => {
    expect((await teacher.get('/api/admin/diagnostics')).status).toBe(403);
    expect((await (await loginStudent(2)).get('/api/admin/demo')).status).toBe(403);
    const res = await admin.get('/api/admin/diagnostics');
    expect(res.status).toBe(200);
    const byId = Object.fromEntries(res.data.checks.map((c: any) => [c.id, c]));
    for (const id of ['db-read', 'db-write', 'migrations', 'r2', 'hash']) expect(byId[id].status).toBe('ok');
    expect(res.data.counts.students).toBeGreaterThan(10);
  });

  it('creates an isolated demo sandbox that never leaks into real data', async () => {
    const before = (await teacher.get('/api/requests/summary')).data;
    const created = await admin.post('/api/admin/demo');
    expect(created.status).toBe(201);
    demoPassword = created.data.password;
    expect(created.data.accounts).toHaveLength(6);
    expect(created.data.accounts[0].username).toBe('demo1');

    // Hidden from real aggregates and lists.
    expect((await teacher.get('/api/requests/summary')).data).toMatchObject({ total: before.total, totalStudents: before.totalStudents });
    expect((await teacher.get('/api/students?pageSize=100')).data.items.some((s: any) => s.username.startsWith('demo'))).toBe(false);
    expect((await teacher.get('/api/requests?pageSize=100')).data.total).toBe(before.total);
    const demoPeriod = (await teacher.get('/api/periods')).data.items.find((p: any) => p.isDemo);
    expect(demoPeriod.name).toContain('DEMO');
    // …but visible when the demo period is selected, so teachers can practise verifying it.
    expect((await teacher.get(`/api/requests?periodId=${demoPeriod.id}`)).data.total).toBe(5);

    // Demo students only see the demo period; real students never see it or register in it.
    const demo = new Client(ctx);
    expect((await demo.login('demo6', demoPassword)).data.user.mustChangePassword).toBe(false);
    const visible = (await demo.get('/api/periods')).data.items;
    expect(visible.map((p: any) => p.id)).toEqual([demoPeriod.id]);
    const real = await loginStudent(2);
    expect((await real.get('/api/periods')).data.items.every((p: any) => !p.isDemo)).toBe(true);
    expect((await real.get(`/api/periods/${demoPeriod.id}`)).status).toBe(404);
    const toanDemo = demoPeriod.subjects[0].id;
    const sneak = await real.call('POST', '/api/requests', proofForm({ periodId: demoPeriod.id, examNumber: '555555', paymentMethod: 'CASH', items: [{ subjectId: toanDemo, publishedScore: '5', component: 'ESSAY' }] }));
    expect(sneak.status).toBe(404);
    const own = await demo.call('POST', '/api/requests', proofForm({ periodId: demoPeriod.id, examNumber: '900066', paymentMethod: 'CASH', items: [{ subjectId: toanDemo, publishedScore: '6,5', component: 'ESSAY' }] }));
    expect(own.status).toBe(201);
    const realPeriodAsDemo = await demo.call('POST', '/api/requests', proofForm({ periodId, examNumber: '900066', paymentMethod: 'CASH', items: [{ subjectId: toan, publishedScore: '6,5', component: 'ESSAY' }] }));
    expect(realPeriodAsDemo.status).toBe(404);
  });

  it('resets demo passwords, re-creates cleanly and wipes everything', async () => {
    const reset = await admin.post('/api/admin/demo/reset-password');
    expect(reset.data.password).not.toBe(demoPassword);
    expect((await new Client(ctx).login('demo1', demoPassword)).status).toBe(401);
    expect((await new Client(ctx).login('demo1', reset.data.password)).status).toBe(200);
    expect((await admin.post('/api/admin/demo')).status).toBe(201); // recreate replaces the old sandbox
    expect((await ctx.db.prepare('SELECT COUNT(*) AS n FROM exam_periods WHERE is_demo = 1').first<{ n: number }>())?.n).toBe(1);
    expect((await admin.call('DELETE', '/api/admin/demo')).status).toBe(200);
    const left = await ctx.db.prepare('SELECT (SELECT COUNT(*) FROM users WHERE is_demo = 1) AS u, (SELECT COUNT(*) FROM exam_periods WHERE is_demo = 1) AS p, (SELECT COUNT(*) FROM review_requests WHERE exam_number LIKE ?) AS r').bind('9000%').first<any>();
    expect(left).toEqual({ u: 0, p: 0, r: 0 });
    expect((await admin.get('/api/admin/demo')).data.exists).toBe(false);
    expect((await teacher.get('/api/requests/summary')).data.total).toBe(4);
  });
});
