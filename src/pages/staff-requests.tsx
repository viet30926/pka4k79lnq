import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, ArrowUpDown, Ban, CheckCircle2, ClipboardCheck, ClipboardList, Eye, FileSpreadsheet, History, Image as ImageIcon, MessageSquareWarning, RotateCcw, Search, ShieldAlert, Users, Clock3, CheckCheck, XCircle } from 'lucide-react';
import { api, ApiError, qs } from '@/lib/api';
import { useAsync, useDebounced } from '@/lib/hooks';
import { cn, downloadBlob, XLSX_MIME } from '@/lib/utils';
import type { Page, Period, ReviewRequest, Subject, Summary } from '@/lib/types';
import { Button, Card, EmptyState, ErrorState, Field, Input, Modal, Notice, PageHeader, Pagination, Select, Skeleton, StatCard, StatusBadge, TableSkeleton, Textarea, useToast } from '@/components/ui';
import { ProofImage } from '@/components/ProofImage';
import { ACTION_LABELS, COMPONENT_LABELS, PAYMENT_METHODS, PAYMENT_METHOD_LABELS, REQUEST_STATUSES, REQUEST_STATUS_LABELS, type RequestAction } from '../../shared/constants';
import { formatVnDateTime } from '../../shared/time';

const periodsLoader = () => api.get<{ items: Period[] }>('/periods');

export function StaffDashboard() {
  const [periodId, setPeriodId] = useState('');
  const periods = useAsync(periodsLoader, []);
  const summary = useAsync(() => api.get<Summary>(`/requests/summary${qs({ periodId })}`), [periodId]);
  const pending = useAsync(() => api.get<Page<ReviewRequest>>(`/requests${qs({ status: 'PENDING_VERIFICATION', periodId, pageSize: 6, sort: 'createdAt', dir: 'asc' })}`), [periodId]);
  const s = summary.data;
  return (
    <>
      <PageHeader title="Tổng quan" description="Theo dõi tiến độ xác minh đăng ký phúc khảo."
        actions={<Select aria-label="Lọc theo đợt" value={periodId} onChange={(e) => setPeriodId(e.target.value)} className="min-w-52"><option value="">Tất cả các đợt</option>{periods.data?.items.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.academicYear}</option>)}</Select>} />
      {summary.error ? <Card><ErrorState message={summary.error} onRetry={summary.reload} /></Card> : (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
          <StatCard label="Tổng học sinh" value={s?.totalStudents ?? '–'} icon={Users} />
          <StatCard label="Tổng đăng ký" value={s?.total ?? '–'} icon={ClipboardList} tone="slate" />
          <StatCard label="Chờ xác minh" value={s?.pending ?? '–'} icon={Clock3} tone="amber" />
          <StatCard label="Đã xác minh" value={s?.verified ?? '–'} icon={CheckCheck} tone="green" />
          <StatCard label="Cần bổ sung" value={s?.needsUpdate ?? '–'} icon={MessageSquareWarning} tone="amber" />
          <StatCard label="Bị từ chối" value={s?.rejected ?? '–'} icon={XCircle} tone="red" />
        </div>)}
      <Card>
        <div className="flex items-center justify-between border-b border-line px-5 py-4"><h2 className="font-semibold text-navy-900">Chờ xác minh lâu nhất</h2><Link to="/requests?status=PENDING_VERIFICATION" className="text-sm font-medium text-brand-600 hover:underline">Xem tất cả</Link></div>
        {pending.loading ? <TableSkeleton rows={4} /> : pending.error ? <ErrorState message={pending.error} onRetry={pending.reload} />
          : !pending.data?.items.length ? <EmptyState icon={CheckCircle2} title="Không có yêu cầu nào đang chờ" description="Tất cả yêu cầu đã được xử lý." />
          : <ul className="divide-y divide-line">{pending.data.items.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 px-5 py-3.5"><div className="min-w-0"><p className="truncate font-medium text-navy-900">{r.studentName} <span className="font-normal text-muted">· {r.studentNumber}</span></p><p className="truncate text-xs text-muted">{r.subjectName} · {r.periodName} · {formatVnDateTime(r.createdAt)}</p></div><StatusBadge status={r.status} /></li>))}</ul>}
      </Card>
    </>
  );
}

const ACTIONS: { action: RequestAction; label: string; icon: typeof Eye; variant: 'success' | 'secondary' | 'danger'; needsMessage: boolean; from: string[] }[] = [
  { action: 'VERIFY', label: 'Xác nhận thanh toán', icon: CheckCircle2, variant: 'success', needsMessage: false, from: ['PENDING_VERIFICATION', 'NEEDS_UPDATE', 'REJECTED'] },
  { action: 'REQUEST_UPDATE', label: 'Yêu cầu bổ sung', icon: MessageSquareWarning, variant: 'secondary', needsMessage: true, from: ['PENDING_VERIFICATION', 'VERIFIED'] },
  { action: 'REJECT', label: 'Từ chối', icon: Ban, variant: 'danger', needsMessage: true, from: ['PENDING_VERIFICATION', 'NEEDS_UPDATE', 'VERIFIED'] },
  { action: 'REOPEN', label: 'Mở lại để chỉnh sửa', icon: RotateCcw, variant: 'secondary', needsMessage: false, from: ['REJECTED', 'VERIFIED'] },
];

function DetailModal({ id, onClose, onChanged }: { id: string | null; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const detail = useAsync(() => (id ? api.get<ReviewRequest>(`/requests/${id}`) : Promise.resolve(undefined)), [id]);
  const [pending, setPending] = useState<RequestAction | null>(null);
  const [message, setMessage] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const r = detail.data;
  const act = ACTIONS.find((a) => a.action === pending);
  const close = () => { setPending(null); setMessage(''); setNote(''); setError(''); onClose(); };
  const run = async () => {
    if (!r || !act) return;
    if (act.needsMessage && !message.trim()) { setError(act.action === 'REJECT' ? 'Vui lòng nhập lý do từ chối.' : 'Vui lòng nhập nội dung cần bổ sung.'); return; }
    setBusy(true); setError('');
    try {
      await api.post(`/requests/${r.id}/action`, { action: act.action, message, exportNote: act.action === 'VERIFY' && note ? note : undefined });
      toast.success('Đã cập nhật yêu cầu.'); setPending(null); setMessage(''); setNote(''); detail.reload(); onChanged();
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Không thể thực hiện.'); } finally { setBusy(false); }
  };
  const info: [string, string][] = r ? [['SBD', r.studentNumber], ['Họ và tên', r.studentName], ['Lớp', r.className], ['Đợt', `${r.periodName} · ${r.academicYear}`], ['Môn thi', r.subjectName], ['Điểm đã công bố', r.publishedScore], ['Phần thi phúc khảo', COMPONENT_LABELS[r.component]], ['Hình thức thanh toán', PAYMENT_METHOD_LABELS[r.paymentMethod]], ['Thời gian đăng ký', formatVnDateTime(r.createdAt)]] : [];
  return (
    <Modal open={!!id} onClose={close} wide title="Chi tiết đăng ký" description={r ? `${r.studentName} · ${r.subjectName}` : undefined}
      footer={r && !pending ? <>{ACTIONS.filter((a) => a.from.includes(r.status)).map((a) => <Button key={a.action} variant={a.variant} icon={a.icon} onClick={() => setPending(a.action)}>{a.label}</Button>)}</> : undefined}>
      {detail.loading && !r ? <Skeleton className="h-72" /> : detail.error ? <ErrorState message={detail.error} onRetry={detail.reload} /> : r && (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-5">
            <div className="flex items-center justify-between"><h3 className="text-sm font-semibold text-navy-900">Thông tin</h3><StatusBadge status={r.status} /></div>
            <dl className="space-y-2 text-sm">{info.map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-muted">{k}</dt><dd className="text-right font-medium text-navy-900">{v}</dd></div>)}
              {r.verifiedAt && <div className="flex justify-between gap-4"><dt className="text-muted">Xác minh bởi</dt><dd className="text-right font-medium text-navy-900">{r.verifiedByName} · {formatVnDateTime(r.verifiedAt)}</dd></div>}</dl>
            {r.teacherMessage && <Notice tone="warn"><strong>Ghi chú:</strong> {r.teacherMessage}</Notice>}
            <div><h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy-900"><History className="size-4" />Lịch sử xử lý</h3>
              <ol className="space-y-3 border-l-2 border-line pl-4">{r.events?.map((e) => (
                <li key={e.id} className="relative text-sm"><span className="absolute -left-[22px] top-1.5 size-2.5 rounded-full bg-brand-500 ring-4 ring-white" />
                  <p className="font-medium text-navy-900">{ACTION_LABELS[e.action] ?? e.action}</p>
                  <p className="text-xs text-muted">{e.actorName ?? '—'} · {formatVnDateTime(e.createdAt)}</p>{e.message && <p className="mt-0.5 text-slate-700">“{e.message}”</p>}</li>))}</ol></div>
          </div>
          <div>
            <h3 className="mb-3 text-sm font-semibold text-navy-900">Hóa đơn / minh chứng</h3>
            {r.hasProof ? <ProofImage requestId={r.id} /> : <Notice tone="info">Thanh toán tiền mặt — học sinh nộp trực tiếp cho giáo viên.</Notice>}
          </div>
          {act && (
            <div className="md:col-span-2 space-y-3 rounded-xl border border-line bg-slate-50 p-4">
              <p className="font-medium text-navy-900">{act.label}</p>
              {error && <Notice tone="error">{error}</Notice>}
              {act.action === 'VERIFY' && <Field label="Ghi chú xuất Excel (tùy chọn)" hint="Hiển thị ở cột Ghi chú của file Excel.">{(i) => <Input id={i} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>}
              {(act.needsMessage || act.action === 'REOPEN') && <Field label={act.action === 'REJECT' ? 'Lý do từ chối' : act.action === 'REQUEST_UPDATE' ? 'Nội dung cần bổ sung' : 'Ghi chú (tùy chọn)'} required={act.needsMessage}>{(i) => <Textarea id={i} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} />}</Field>}
              <div className="flex gap-2"><Button variant={act.variant} loading={busy} onClick={run}>Xác nhận</Button><Button variant="secondary" onClick={() => { setPending(null); setError(''); }}>Hủy</Button></div>
            </div>)}
        </div>)}
    </Modal>
  );
}

export function RequestsPage() {
  const init = new URLSearchParams(location.search);
  const [f, setF] = useState({ periodId: '', subjectId: '', paymentMethod: '', status: init.get('status') ?? '', q: '' });
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState({ key: 'createdAt', dir: 'desc' as 'asc' | 'desc' });
  const [openId, setOpenId] = useState<string | null>(null);
  const q = useDebounced(f.q);
  const pageSize = 20;
  const periods = useAsync(periodsLoader, []);
  const subjects = useAsync(() => api.get<{ items: Subject[] }>('/subjects'), []);
  const list = useAsync(() => api.get<Page<ReviewRequest>>(`/requests${qs({ ...f, q, page, pageSize, sort: sort.key, dir: sort.dir })}`), [f.periodId, f.subjectId, f.paymentMethod, f.status, q, page, sort.key, sort.dir]);
  const set = (k: keyof typeof f, v: string) => { setF((s) => ({ ...s, [k]: v })); setPage(1); };
  const toggle = (key: string) => { setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' })); setPage(1); };
  const SortIcon = ({ k }: { k: string }) => sort.key !== k ? <ArrowUpDown className="size-3.5 opacity-40" /> : sort.dir === 'asc' ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />;
  const th = 'px-3 py-3 text-left align-bottom text-[11px] font-semibold uppercase leading-tight tracking-wide text-muted';
  const sortable = (k: string, label: string) => <th className={th} aria-sort={sort.key === k ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}><button type="button" onClick={() => toggle(k)} className="inline-flex items-center gap-1.5 uppercase hover:text-navy-900">{label}<SortIcon k={k} /></button></th>;
  const items = list.data?.items ?? [];
  return (
    <>
      <PageHeader title="Xác minh đăng ký" description="Kiểm tra minh chứng, xác nhận thanh toán và xử lý yêu cầu của học sinh." actions={<Link to="/export"><Button variant="secondary" icon={FileSpreadsheet}>Xuất Excel</Button></Link>} />
      <Card>
        <div className="grid gap-3 border-b border-line p-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-1"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input aria-label="Tìm theo SBD hoặc tên" className="pl-9" placeholder="Tìm SBD / họ tên" value={f.q} onChange={(e) => set('q', e.target.value)} /></div>
          <Select aria-label="Lọc theo đợt" value={f.periodId} onChange={(e) => set('periodId', e.target.value)}><option value="">Tất cả đợt</option>{periods.data?.items.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.academicYear}</option>)}</Select>
          <Select aria-label="Lọc theo môn" value={f.subjectId} onChange={(e) => set('subjectId', e.target.value)}><option value="">Tất cả môn</option>{subjects.data?.items.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
          <Select aria-label="Lọc theo hình thức thanh toán" value={f.paymentMethod} onChange={(e) => set('paymentMethod', e.target.value)}><option value="">Mọi hình thức</option>{PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}</Select>
          <Select aria-label="Lọc theo trạng thái" value={f.status} onChange={(e) => set('status', e.target.value)}><option value="">Mọi trạng thái</option>{REQUEST_STATUSES.map((s) => <option key={s} value={s}>{REQUEST_STATUS_LABELS[s]}</option>)}</Select>
        </div>
        {list.loading && !list.data ? <TableSkeleton /> : list.error ? <ErrorState message={list.error} onRetry={list.reload} />
          : !items.length ? <EmptyState icon={ClipboardCheck} title="Không có đăng ký phù hợp" description="Hãy thử thay đổi bộ lọc hoặc từ khóa tìm kiếm." />
          : <>
            <div className={cn('hidden overflow-x-auto md:block', list.loading && 'opacity-60')}>
              <table className="w-full min-w-[900px] text-sm">
                <thead className="bg-slate-50"><tr>
                  <th className={th}>STT</th>{sortable('studentNumber', 'SBD')}{sortable('studentName', 'Họ và tên')}{sortable('subject', 'Môn thi')}{sortable('score', 'Điểm đã công bố')}
                  <th className={th}>Phần thi phúc khảo</th><th className={th}>Hình thức thanh toán</th><th className={th}>Hóa đơn</th>{sortable('status', 'Trạng thái')}{sortable('createdAt', 'Thời gian đăng ký')}<th className={th}>Thao tác</th></tr></thead>
                <tbody className="divide-y divide-line">{items.map((r, i) => (
                  <tr key={r.id} className="hover:bg-brand-50/40">
                    <td className="px-3 py-3 tabular-nums text-muted">{(page - 1) * pageSize + i + 1}</td>
                    <td className="px-3 py-3 font-medium tabular-nums text-navy-900">{r.studentNumber}</td>
                    <td className="px-3 py-3">{r.studentName}</td><td className="px-3 py-3">{r.subjectName}</td>
                    <td className="px-3 py-3 tabular-nums">{r.publishedScore}</td><td className="px-3 py-3">{COMPONENT_LABELS[r.component]}</td><td className="px-3 py-3">{PAYMENT_METHOD_LABELS[r.paymentMethod]}</td>
                    <td className="px-3 py-3">{r.hasProof ? <button type="button" onClick={() => setOpenId(r.id)} className="inline-flex items-center gap-1.5 whitespace-nowrap font-medium text-brand-600 hover:underline"><ImageIcon className="size-4" />Xem ảnh</button> : <span className="text-muted">—</span>}</td>
                    <td className="px-3 py-3"><StatusBadge status={r.status} /></td><td className="whitespace-nowrap px-3 py-3 text-muted">{formatVnDateTime(r.createdAt)}</td>
                    <td className="px-3 py-3"><Button size="sm" variant="secondary" icon={Eye} onClick={() => setOpenId(r.id)}>Xem</Button></td></tr>))}</tbody>
              </table>
            </div>
            <ul className="divide-y divide-line md:hidden">{items.map((r) => (
              <li key={r.id}><button type="button" onClick={() => setOpenId(r.id)} className="block w-full space-y-1.5 p-4 text-left">
                <div className="flex items-start justify-between gap-2"><p className="font-medium text-navy-900">{r.studentName}</p><StatusBadge status={r.status} /></div>
                <p className="text-sm text-muted">SBD {r.studentNumber} · {r.subjectName} · {r.publishedScore}</p>
                <p className="text-xs text-muted">{COMPONENT_LABELS[r.component]} · {PAYMENT_METHOD_LABELS[r.paymentMethod]} · {formatVnDateTime(r.createdAt)}</p></button></li>))}</ul>
            <Pagination page={page} pageSize={pageSize} total={list.data?.total ?? 0} onPage={setPage} />
          </>}
      </Card>
      <DetailModal id={openId} onClose={() => setOpenId(null)} onChanged={list.reload} />
    </>
  );
}

export function ExportPage() {
  const toast = useToast();
  const periods = useAsync(periodsLoader, []);
  const [periodId, setPeriodId] = useState('');
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const counts = useAsync(() => (periodId ? api.get<Summary>(`/requests/summary${qs({ periodId })}`) : Promise.resolve(undefined)), [periodId]);
  const download = async () => {
    setBusy(true); setMissing(false);
    try {
      const data = await api.get<{ period: { name: string; academicYear: string }; rows: import('@/lib/exportWorkbook').ExportRow[] }>(`/requests/export?periodId=${periodId}`);
      if (!data.rows.length) { toast.error('Chưa có đăng ký nào được xác minh trong đợt này.'); return; }
      const res = await fetch('/templates/review-template.xlsx', { credentials: 'same-origin' });
      if (!res.ok || !(res.headers.get('content-type') ?? '').match(/spreadsheet|octet-stream/)) { setMissing(true); return; }
      const { buildWorkbook, exportFileName } = await import('@/lib/exportWorkbook');
      const buf = await buildWorkbook(await res.arrayBuffer(), data.period, data.rows);
      downloadBlob(buf, exportFileName(data.period), XLSX_MIME);
      toast.success(`Đã xuất ${data.rows.length} dòng.`);
    } catch (e) { toast.error(e instanceof ApiError ? e.message : 'Không thể tạo file Excel.'); } finally { setBusy(false); }
  };
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Xuất danh sách Excel" description="Xuất theo đúng mẫu của nhà trường. Chỉ gồm các đăng ký đã được xác minh." />
      <Card className="space-y-5 p-6">
        <Field label="Đợt phúc khảo">{(id) => <Select id={id} value={periodId} onChange={(e) => setPeriodId(e.target.value)}><option value="">Chọn đợt…</option>{periods.data?.items.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.academicYear}</option>)}</Select>}</Field>
        {periodId && <p className="text-sm text-muted">Số đăng ký đã xác minh: <strong className="text-navy-900">{counts.data?.verified ?? '…'}</strong> · mỗi môn là một dòng.</p>}
        {missing && <Notice tone="error"><strong>Thiếu file mẫu.</strong> Không tìm thấy <code>public/templates/review-template.xlsx</code> trên máy chủ.</Notice>}
        <Button icon={FileSpreadsheet} disabled={!periodId || (counts.data?.verified ?? 1) === 0} loading={busy} onClick={download}>Tải file Excel</Button>
        <p className="flex items-start gap-2 text-xs text-muted"><ShieldAlert className="mt-0.5 size-3.5 shrink-0" />File được tạo ngay trong trình duyệt của bạn từ mẫu gốc; dữ liệu không được gửi đi đâu khác.</p>
      </Card>
    </div>
  );
}
