import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Copy, FlaskConical, HeartPulse, Play, RefreshCw, Trash2, XCircle } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import { Badge, Button, Card, ConfirmDialog, ErrorState, Notice, PageHeader, Skeleton, useToast } from '@/components/ui';
import { formatVnDateTime } from '../../shared/time';

interface Check { id: string; label: string; status: 'ok' | 'warn' | 'fail'; detail: string; ms?: number }
interface Diagnostics { checks: Check[]; counts: { students: number; staff: number; periods: number; requests: number }; generatedAt: string }
interface DemoState { exists: boolean; period: { id: string; name: string; deadline: string } | null; accounts: { username: string; fullName: string; scenario: string }[] }

const STATUS_STYLE = {
  ok: { icon: CheckCircle2, cls: 'text-emerald-600', label: 'Tốt' },
  warn: { icon: AlertTriangle, cls: 'text-amber-600', label: 'Lưu ý' },
  fail: { icon: XCircle, cls: 'text-red-600', label: 'Lỗi' },
} as const;

function HealthSection() {
  const [data, setData] = useState<Diagnostics | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async () => {
    setBusy(true); setError('');
    try { setData(await api.get<Diagnostics>('/admin/diagnostics')); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Không thể chạy kiểm tra.'); } finally { setBusy(false); }
  };
  const worst = data?.checks.some((c) => c.status === 'fail') ? 'fail' : data?.checks.some((c) => c.status === 'warn') ? 'warn' : 'ok';
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="flex items-center gap-2 text-lg font-semibold text-navy-900"><HeartPulse className="size-5 text-brand-600" aria-hidden />1. Kiểm tra sức khỏe hệ thống</h2>
          <p className="mt-1 text-sm text-muted">Kiểm tra cơ sở dữ liệu, kho ảnh, cấu trúc dữ liệu và các đợt đang mở. Chỉ tạo và xóa vài bản ghi thử, không đụng đến dữ liệu thật.</p></div>
        <Button icon={Play} loading={busy} onClick={run}>{data ? 'Chạy lại' : 'Chạy kiểm tra'}</Button>
      </div>
      {error && <div className="mt-4"><Notice tone="error">{error}</Notice></div>}
      {data && (
        <div className="mt-4 space-y-3">
          <Notice tone={worst === 'ok' ? 'success' : worst === 'warn' ? 'warn' : 'error'}>
            {worst === 'ok' ? 'Mọi thứ hoạt động bình thường.' : worst === 'warn' ? 'Hệ thống hoạt động, có một số điểm cần lưu ý.' : 'Có mục bị lỗi, hãy xem chi tiết bên dưới.'} Kiểm tra lúc {formatVnDateTime(data.generatedAt)}.
          </Notice>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {data.checks.map((c) => { const s = STATUS_STYLE[c.status]; return (
              <li key={c.id} className="flex items-start gap-3 px-4 py-3">
                <s.icon className={`mt-0.5 size-5 shrink-0 ${s.cls}`} aria-label={s.label} />
                <div className="min-w-0 flex-1"><p className="font-medium text-navy-900">{c.label}</p><p className="text-sm text-muted">{c.detail}</p></div>
                {c.ms !== undefined && <span className="text-xs tabular-nums text-muted">{c.ms} ms</span>}
              </li>); })}
          </ul>
          <p className="text-sm text-muted">Dữ liệu thật hiện có: <strong className="text-navy-900">{data.counts.students}</strong> học sinh · <strong className="text-navy-900">{data.counts.staff}</strong> tài khoản nhân sự · <strong className="text-navy-900">{data.counts.periods}</strong> đợt · <strong className="text-navy-900">{data.counts.requests}</strong> đăng ký.</p>
        </div>)}
    </Card>
  );
}

function DemoSection() {
  const toast = useToast();
  const state = useAsync(() => api.get<DemoState>('/admin/demo'), []);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState('');
  const [confirm, setConfirm] = useState<'create' | 'delete' | null>(null);
  const act = async (name: string, fn: () => Promise<void>) => {
    setBusy(name);
    try { await fn(); state.reload(); } catch (e) { toast.error(e instanceof ApiError ? e.message : 'Không thể thực hiện.'); } finally { setBusy(''); setConfirm(null); }
  };
  const create = () => act('create', async () => { const r = await api.post<{ password: string }>('/admin/demo'); setPassword(r.password); toast.success('Đã tạo dữ liệu demo.'); });
  const reset = () => act('reset', async () => { const r = await api.post<{ password: string }>('/admin/demo/reset-password'); setPassword(r.password); toast.success('Đã đặt lại mật khẩu demo.'); });
  const wipe = () => act('delete', async () => { await api.del('/admin/demo'); setPassword(''); toast.success('Đã xóa toàn bộ dữ liệu demo.'); });
  const d = state.data;
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="flex items-center gap-2 text-lg font-semibold text-navy-900"><FlaskConical className="size-5 text-brand-600" aria-hidden />2. Dữ liệu demo (để thử và quay video)</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">Tạo sẵn một đợt “(DEMO)” cùng 6 học sinh mẫu <strong>demo1…demo6</strong> với các yêu cầu ở nhiều trạng thái. Dữ liệu demo tách biệt hoàn toàn: không hiện trong danh sách học sinh thật, thống kê hay file Excel, và học sinh thật không nhìn thấy đợt demo.</p></div>
        <div className="flex flex-wrap gap-2">
          <Button icon={RefreshCw} loading={busy === 'create'} onClick={() => (d?.exists ? setConfirm('create') : void create())}>{d?.exists ? 'Tạo lại dữ liệu demo' : 'Tạo dữ liệu demo'}</Button>
          {d?.exists && <Button variant="secondary" icon={Trash2} loading={busy === 'delete'} onClick={() => setConfirm('delete')}>Xóa dữ liệu demo</Button>}
        </div>
      </div>
      {state.loading && !d ? <Skeleton className="mt-4 h-32" /> : state.error ? <div className="mt-4"><ErrorState message={state.error} onRetry={state.reload} /></div> : d?.exists ? (
        <div className="mt-4 space-y-4">
          <div className="rounded-xl border border-brand-100 bg-brand-50/60 p-4 text-sm">
            <p className="font-medium text-navy-900">Mật khẩu chung của tài khoản demo</p>
            {password ? (
              <p className="mt-1 flex items-center gap-2"><code className="rounded bg-white px-2 py-1 font-mono text-base font-semibold text-navy-900 ring-1 ring-line">{password}</code>
                <Button size="sm" variant="secondary" icon={Copy} onClick={() => navigator.clipboard?.writeText(password).then(() => toast.success('Đã sao chép.'))}>Sao chép</Button></p>
            ) : <p className="mt-1 text-muted">Chỉ hiện một lần khi tạo. Nếu quên, bấm “Đặt lại mật khẩu demo”.</p>}
            <Button className="mt-3" size="sm" variant="secondary" loading={busy === 'reset'} onClick={reset}>Đặt lại mật khẩu demo</Button>
          </div>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {d.accounts.map((a) => (
              <li key={a.username} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div><p className="font-medium text-navy-900">{a.fullName} <Badge className="ml-1 bg-slate-100 font-mono text-slate-700 ring-slate-200">{a.username}</Badge></p><p className="text-sm text-muted">{a.scenario}</p></div>
              </li>))}
          </ul>
          <Notice tone="warn">Để đăng nhập thử, hãy mở <strong>cửa sổ ẩn danh</strong> (hoặc trình duyệt khác) để không bị đăng xuất tài khoản quản trị. Đợt demo hết hạn sau 7 ngày kể từ lúc tạo; bấm “Tạo lại” để làm mới.</Notice>
        </div>
      ) : <p className="mt-4 text-sm text-muted">Chưa có dữ liệu demo.</p>}
      <ConfirmDialog open={confirm === 'create'} loading={busy === 'create'} title="Tạo lại dữ liệu demo?" confirmLabel="Tạo lại" message="Dữ liệu demo hiện tại (kể cả những gì bạn đã thử) sẽ bị xóa và thay bằng bộ mới. Dữ liệu thật không bị ảnh hưởng." onConfirm={create} onClose={() => setConfirm(null)} />
      <ConfirmDialog open={confirm === 'delete'} loading={busy === 'delete'} danger title="Xóa toàn bộ dữ liệu demo?" confirmLabel="Xóa dữ liệu demo" message="Đợt demo, 6 tài khoản demo cùng mọi yêu cầu và ảnh minh chứng demo sẽ bị xóa vĩnh viễn. Dữ liệu thật không bị ảnh hưởng." onConfirm={wipe} onClose={() => setConfirm(null)} />
    </Card>
  );
}

const MECHANISM: { title: string; body: string }[] = [
  { title: 'Ba vai trò', body: 'Quản trị viên tạo tài khoản giáo viên và xem nhật ký. Giáo viên tạo đợt, tạo tài khoản học sinh, xác minh đăng ký và xuất Excel. Học sinh chỉ đăng ký và theo dõi yêu cầu của chính mình.' },
  { title: 'Tài khoản học sinh', body: 'Giáo viên nhập danh sách (họ tên, lớp). Hệ thống đánh số tên đăng nhập hs1, hs2… theo thứ tự bảng chữ cái của tên (xét tên trước, trùng tên mới xét tên đệm, rồi họ), kèm mật khẩu ngẫu nhiên chỉ hiện một lần. Lần đăng nhập đầu học sinh phải đổi mật khẩu.' },
  { title: 'Đợt phúc khảo', body: 'Mỗi đợt có hạn đăng ký, lệ phí, thông tin chuyển khoản/QR và danh sách môn. Đợt chỉ nhận đăng ký khi ở trạng thái “Đang mở” và chưa quá hạn theo giờ máy chủ.' },
  { title: 'Đăng ký của học sinh', body: 'Học sinh nhập SBD của kì thi đó (không trùng người khác, giữ nguyên trong cùng một đợt), chọn môn, điểm đã công bố (dùng dấu phẩy, ví dụ 7,5), phần thi phúc khảo và cách thanh toán. Chuyển khoản cần ảnh minh chứng; tiền mặt thì không.' },
  { title: 'Vòng đời yêu cầu', body: 'Chờ xác minh → giáo viên xác minh (Đã xác minh), yêu cầu bổ sung (học sinh sửa và gửi lại) hoặc từ chối (kèm lý do). Giáo viên có thể mở lại yêu cầu bị từ chối. Mọi thao tác đều được ghi lại.' },
  { title: 'Xuất Excel', body: 'Chỉ các yêu cầu “Đã xác minh” của đợt được chọn mới vào file, điền vào đúng mẫu Excel gốc (cột A–H), tạo ngay trên trình duyệt của giáo viên.' },
];

const SCRIPTS: { title: string; steps: string[] }[] = [
  { title: 'Video cho học sinh: đăng ký phúc khảo', steps: ['Mở cửa sổ ẩn danh, vào trang web và đăng nhập demo5 (mật khẩu demo).', 'Giới thiệu trang Tổng quan, bấm “Đăng ký phúc khảo”.', 'Nhập SBD, chọn môn, nhập điểm (dấu phẩy), chọn phần thi.', 'Chọn Chuyển khoản, xem thông tin ngân hàng/QR, tải ảnh minh chứng.', 'Gửi đăng ký, mở “Yêu cầu của tôi” để xem trạng thái.']},
  { title: 'Video cho học sinh: sửa yêu cầu bị trả về', steps: ['Đăng nhập demo2, mở “Yêu cầu của tôi”.', 'Đọc ghi chú của giáo viên, bấm “Cập nhật”.', 'Sửa điểm hoặc ảnh minh chứng rồi gửi lại.']},
  { title: 'Video cho giáo viên: xác minh và xuất Excel', steps: ['Đăng nhập tài khoản giáo viên, mở “Xác minh đăng ký” và chọn đợt (DEMO).', 'Mở một yêu cầu đang chờ, xem chi tiết và ảnh minh chứng.', 'Thử “Xác minh”, “Yêu cầu bổ sung” và “Từ chối”.', 'Mở “Xuất Excel”, chọn đợt demo và tải file.']},
  { title: 'Video cho giáo viên: tạo tài khoản học sinh', steps: ['Mở “Học sinh” → “Nhập từ CSV/XLSX” với file chỉ có Họ và tên, Lớp.', 'Xem trước danh sách đã sắp theo bảng chữ cái, tạo tài khoản.', 'Tải file tài khoản (hs1, hs2…) để phát cho học sinh.', 'Lưu ý: nên quay bằng danh sách mẫu rồi xóa các học sinh mẫu đó.']},
];

export function SystemTestPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Kiểm thử hệ thống" description="Công cụ dành cho quản trị viên: kiểm tra hệ thống, tạo dữ liệu demo và hiểu cách website vận hành." />
      <HealthSection />
      <DemoSection />
      <Card className="p-5">
        <h2 className="text-lg font-semibold text-navy-900">3. Cơ chế hoạt động</h2>
        <ol className="mt-3 grid gap-3 md:grid-cols-2">
          {MECHANISM.map((m, i) => (
            <li key={m.title} className="rounded-xl border border-line p-4"><p className="font-medium text-navy-900"><span className="mr-2 inline-grid size-6 place-items-center rounded-full bg-brand-50 text-xs font-semibold text-brand-600">{i + 1}</span>{m.title}</p><p className="mt-1.5 text-sm leading-relaxed text-slate-700">{m.body}</p></li>))}
        </ol>
      </Card>
      <Card className="p-5">
        <h2 className="text-lg font-semibold text-navy-900">4. Gợi ý kịch bản quay video</h2>
        <p className="mt-1 text-sm text-muted">Dùng dữ liệu demo ở mục 2. Sau khi quay xong có thể “Tạo lại” để quay lại từ đầu.</p>
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          {SCRIPTS.map((s) => (
            <div key={s.title} className="rounded-xl border border-line p-4"><p className="font-medium text-navy-900">{s.title}</p>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-700">{s.steps.map((t) => <li key={t}>{t}</li>)}</ol></div>))}
        </div>
      </Card>
    </div>
  );
}
