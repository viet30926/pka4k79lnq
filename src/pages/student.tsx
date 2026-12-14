import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Banknote, CalendarClock, CheckCheck, CheckCircle2, Clock3, Copy, FilePlus2, ImagePlus, ListChecks, Plus, RefreshCw, Trash2, UploadCloud, Wallet } from 'lucide-react';
import type { z } from 'zod';
import { api, ApiError, qs } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAsync } from '@/lib/hooks';
import type { Page, Period, ReviewRequest, Summary } from '@/lib/types';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Modal, Notice, PageHeader, Select, Skeleton, StatCard, StatusBadge, useBlobUrl, useToast } from '@/components/ui';
import {
  ALLOWED_IMAGE_TYPES, COMPONENTS, COMPONENT_LABELS, MAX_UPLOAD_BYTES, PAYMENT_METHODS, PAYMENT_METHOD_LABELS, SUCCESS_MESSAGE,
} from '../../shared/constants';
import { formatVnDateTime, formatVnd } from '../../shared/time';
import { submitRequestsSchema } from '../../shared/schemas';

const fetchPeriods = () => api.get<{ items: Period[] }>('/periods');

export function StudentDashboard() {
  const { user, student } = useAuth();
  const summary = useAsync(() => api.get<Summary>('/requests/summary'), []);
  const periods = useAsync(fetchPeriods, []);
  const recent = useAsync(() => api.get<Page<ReviewRequest>>(`/requests${qs({ pageSize: 5 })}`), []);
  return (
    <>
      <Card className="mb-6 overflow-hidden">
        <div className="bg-gradient-to-br from-navy-900 via-navy-800 to-navy-700 p-6 text-white">
          <p className="text-sm text-sky-200">Xin chào,</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{user!.fullName}</h1>
          <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm">
            <div><dt className="text-sky-200/80">Lớp</dt><dd className="font-semibold">{student?.className ?? '12A4'}</dd></div>
          </dl>
        </div>
      </Card>

      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Tổng số đăng ký" value={summary.data?.total ?? '–'} icon={ListChecks} />
        <StatCard label="Chờ xác minh" value={summary.data?.pending ?? '–'} icon={Clock3} tone="amber" />
        <StatCard label="Đã xác minh" value={summary.data?.verified ?? '–'} icon={CheckCheck} tone="green" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="border-b border-line px-5 py-4"><h2 className="font-semibold text-navy-900">Đợt phúc khảo đang mở</h2></div>
          {periods.loading ? <div className="space-y-3 p-5"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
            : periods.error ? <ErrorState message={periods.error} onRetry={periods.reload} />
            : !periods.data?.items.length ? <EmptyState icon={CalendarClock} title="Chưa có đợt phúc khảo nào đang mở" description="Khi giáo viên mở đợt mới, bạn sẽ thấy ở đây." />
            : <ul className="divide-y divide-line">{periods.data.items.map((p) => (
              <li key={p.id} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium text-navy-900">{p.name} · {p.academicYear}</p>
                  <p className="mt-1 flex items-center gap-1.5 text-sm text-muted"><CalendarClock className="size-4" />Hạn đăng ký: {formatVnDateTime(p.registrationDeadline)}</p>
                </div>
                {p.isAccepting ? <Link to={`/register?period=${p.id}`}><Button icon={FilePlus2}>Đăng ký</Button></Link> : <Badge className="bg-red-50 text-red-700 ring-red-200">Đã hết hạn</Badge>}
              </li>))}</ul>}
        </Card>
        <Card>
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="font-semibold text-navy-900">Yêu cầu gần đây</h2>
            <Link to="/my-requests" className="text-sm font-medium text-brand-600 hover:underline">Xem tất cả</Link>
          </div>
          {recent.loading ? <div className="space-y-3 p-5"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>
            : recent.error ? <ErrorState message={recent.error} onRetry={recent.reload} />
            : !recent.data?.items.length ? <EmptyState icon={ListChecks} title="Bạn chưa đăng ký môn nào" />
            : <ul className="divide-y divide-line">{recent.data.items.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                <div className="min-w-0"><p className="truncate font-medium text-navy-900">{r.subjectName}</p><p className="truncate text-xs text-muted">{r.periodName} · {COMPONENT_LABELS[r.component]} · {r.publishedScore}</p></div>
                <StatusBadge status={r.status} />
              </li>))}</ul>}
        </Card>
      </div>
    </>
  );
}

/* ---------- shared: proof picker ---------- */
function ProofPicker({ file, onChange, error }: { file: File | null; onChange: (f: File | null) => void; error?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [localError, setLocalError] = useState('');
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(f.type)) return setLocalError('Chỉ chấp nhận ảnh JPG, JPEG, PNG hoặc WebP.');
    if (f.size > MAX_UPLOAD_BYTES) return setLocalError('Ảnh vượt quá dung lượng tối đa 5 MB.');
    setLocalError('');
    onChange(f);
  };
  return (
    <div>
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Chọn ảnh minh chứng" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
      {preview ? (
        <div className="rounded-xl border border-line p-3">
          <img src={preview} alt="Xem trước ảnh minh chứng" className="mx-auto max-h-64 rounded-lg object-contain" />
          <div className="mt-3 flex items-center justify-between gap-2 text-sm"><span className="truncate text-muted">{file!.name}</span>
            <span className="flex gap-2"><Button size="sm" variant="secondary" icon={RefreshCw} onClick={() => ref.current?.click()}>Thay ảnh</Button><Button size="sm" variant="ghost" icon={Trash2} onClick={() => onChange(null)} aria-label="Xóa ảnh" /></span></div>
        </div>
      ) : (
        <button type="button" onClick={() => ref.current?.click()} className="flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-line bg-slate-50/60 px-4 py-8 text-center transition-colors hover:border-brand-500 hover:bg-brand-50">
          <UploadCloud className="size-7 text-brand-600" aria-hidden /><span className="text-sm font-medium text-navy-900">Tải lên ảnh chuyển khoản</span><span className="text-xs text-muted">JPG, PNG hoặc WebP · tối đa 5 MB</span>
        </button>
      )}
      {(localError || error) && <p role="alert" className="mt-1.5 flex items-center gap-1 text-xs font-medium text-red-600"><AlertCircle className="size-3.5" />{localError || error}</p>}
    </div>
  );
}

function PaymentPanel({ period }: { period: Period }) {
  const toast = useToast();
  const qr = useBlobUrl(period.hasQr ? `/api/periods/${period.id}/qr` : null);
  const copy = (t: string) => navigator.clipboard?.writeText(t).then(() => toast.success('Đã sao chép.')).catch(() => toast.error('Không thể sao chép.'));
  const rows: [string, string][] = [['Ngân hàng', period.bankName], ['Chủ tài khoản', period.accountHolder], ['Số tài khoản', period.accountNumber], ['Nội dung chuyển khoản', period.transferDescription]];
  return (
    <div className="rounded-xl border border-brand-100 bg-brand-50/60 p-4">
      <div className="mb-3 flex items-center gap-2 font-medium text-navy-900"><Banknote className="size-4 text-brand-600" />Thông tin chuyển khoản{period.feeAmount > 0 && <Badge className="ml-auto bg-white text-navy-900 ring-line">Lệ phí: {formatVnd(period.feeAmount)}/môn</Badge>}</div>
      <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
        <dl className="space-y-2 text-sm">
          {rows.filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-3"><dt className="text-muted">{k}</dt>
              <dd className="flex items-center gap-1 text-right font-medium text-navy-900">{v}<button type="button" aria-label={`Sao chép ${k}`} onClick={() => copy(v)} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-white"><Copy className="size-3.5" /></button></dd></div>))}
          {!rows.some(([, v]) => v) && <p className="text-muted">Giáo viên chưa cấu hình thông tin ngân hàng.</p>}
        </dl>
        {qr.src && <img src={qr.src} alt="Mã QR thanh toán" className="mx-auto size-40 rounded-xl border border-line bg-white object-contain p-1" />}
      </div>
      {period.paymentInstructions && <p className="mt-3 whitespace-pre-line border-t border-brand-100 pt-3 text-sm text-slate-700">{period.paymentInstructions}</p>}
    </div>
  );
}

type RegForm = z.infer<typeof submitRequestsSchema>;

export function RegisterPage() {
  const { user, student } = useAuth();
  const toast = useToast();
  const params = new URLSearchParams(location.search);
  const periods = useAsync(fetchPeriods, []);
  const [periodId, setPeriodId] = useState(params.get('period') ?? '');
  const [proof, setProof] = useState<File | null>(null);
  const [proofError, setProofError] = useState('');
  const [done, setDone] = useState(false);
  const [serverError, setServerError] = useState('');
  const open = periods.data?.items.filter((p) => p.isAccepting) ?? [];
  const period = open.find((p) => p.id === periodId) ?? (open.length === 1 && !periodId ? open[0] : undefined);
  const mine = useAsync(() => (period ? api.get<Page<ReviewRequest>>(`/requests${qs({ periodId: period.id, pageSize: 100 })}`) : Promise.resolve(undefined)), [period?.id, done]);
  const taken = new Set(mine.data?.items.map((r) => r.subjectId));
  const available = period?.subjects.filter((s) => !taken.has(s.id)) ?? [];

  const { register, control, handleSubmit, watch, reset, setValue, formState: { errors, isSubmitting } } = useForm<RegForm>({
    resolver: zodResolver(submitRequestsSchema),
    defaultValues: { periodId: '', examNumber: '', paymentMethod: 'BANK_TRANSFER', items: [{ subjectId: '', publishedScore: '', component: 'ESSAY' }] },
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'items' });
  const method = watch('paymentMethod');
  const chosen = watch('items').map((i) => i.subjectId);

  useEffect(() => { if (period?.id) setValue('periodId', period.id); }, [period?.id, setValue]);
  // The SBD is fixed per exam: once a student has registered in this period it is prefilled and locked.
  const lockedSbd = mine.data?.items.find((r) => r.status !== 'REJECTED')?.examNumber ?? '';
  useEffect(() => { if (lockedSbd) setValue('examNumber', lockedSbd); }, [lockedSbd, setValue]);

  if (periods.loading) return <Skeleton className="h-96" />;
  if (periods.error) return <ErrorState message={periods.error} onRetry={periods.reload} />;

  if (done) {
    return (
      <Card className="mx-auto max-w-xl p-8 text-center">
        <div className="mx-auto mb-4 grid size-16 place-items-center rounded-full bg-emerald-50 text-emerald-600"><CheckCircle2 className="size-8" /></div>
        <h1 className="text-xl font-semibold text-navy-900">{SUCCESS_MESSAGE}</h1>
        <p className="mt-2 text-sm text-muted">Bạn có thể theo dõi trạng thái trong mục “Yêu cầu của tôi”.</p>
        <div className="mt-6 flex justify-center gap-2"><Link to="/my-requests"><Button>Xem yêu cầu của tôi</Button></Link>
          <Button variant="secondary" onClick={() => { setDone(false); setProof(null); reset(); }}>Đăng ký thêm môn</Button></div>
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Đăng ký phúc khảo" description="Chọn đợt, thêm các môn cần phúc khảo và hoàn tất thanh toán." />
      {!open.length ? <Card><EmptyState icon={CalendarClock} title="Hiện không có đợt phúc khảo nào đang nhận đăng ký" description="Vui lòng quay lại khi giáo viên mở đợt mới." /></Card> : (
        <form noValidate className="space-y-6" onSubmit={handleSubmit(async (v) => {
          setServerError(''); setProofError('');
          if (v.paymentMethod === 'BANK_TRANSFER' && !proof) { setProofError('Vui lòng tải lên ảnh minh chứng chuyển khoản.'); return; }
          const fd = new FormData();
          fd.set('payload', JSON.stringify({ ...v, periodId: period!.id }));
          if (v.paymentMethod === 'BANK_TRANSFER' && proof) fd.set('proof', proof);
          try { await api.post('/requests', fd); setDone(true); window.scrollTo({ top: 0 }); }
          catch (e) { const m = e instanceof ApiError ? e.message : 'Không thể gửi đăng ký.'; setServerError(m); toast.error(m); }
        })}>
          <Card className="p-5">
            <h2 className="mb-4 font-semibold text-navy-900">1. Thông tin học sinh</h2>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Họ và tên">{(id) => <Input id={id} value={user!.fullName} readOnly />}</Field>
              <Field label="Lớp">{(id) => <Input id={id} value={student?.className ?? '12A4'} readOnly />}</Field>
              <Field label="Số báo danh (SBD) kì này" required error={errors.examNumber?.message} hint={lockedSbd ? 'SBD đã dùng cho kì này, không thể thay đổi.' : 'Ghi trên phiếu báo dự thi của kì kiểm tra.'}>{(id, inv) => (
                <Input id={id} aria-invalid={inv} autoComplete="off" autoCapitalize="characters" inputMode="text" maxLength={20} readOnly={!!lockedSbd} placeholder="VD: 120345" {...register('examNumber')} />)}</Field>
            </div>
          </Card>

          <Card className="space-y-4 p-5">
            <h2 className="font-semibold text-navy-900">2. Đợt và môn phúc khảo</h2>
            <Field label="Đợt phúc khảo" required>{(id) => (
              <Select id={id} value={period?.id ?? ''} onChange={(e) => { setPeriodId(e.target.value); setValue('periodId', e.target.value); setValue('items', [{ subjectId: '', publishedScore: '', component: 'ESSAY' }]); }}>
                <option value="" disabled>Chọn đợt…</option>
                {open.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.academicYear}</option>)}
              </Select>)}</Field>
            {period && <p className="flex items-center gap-1.5 text-sm text-muted"><CalendarClock className="size-4" />Hạn đăng ký: <strong className="text-navy-900">{formatVnDateTime(period.registrationDeadline)}</strong></p>}
            {period && (available.length === 0 ? <Notice tone="warn">Bạn đã đăng ký tất cả các môn của đợt này.</Notice> : (
              <div className="space-y-3">
                {fields.map((f, i) => (
                  <div key={f.id} className="rounded-xl border border-line p-3.5">
                    <div className="grid gap-3 sm:grid-cols-[1.3fr_0.8fr_1fr_auto] sm:items-start">
                      <Field label="Môn thi" error={errors.items?.[i]?.subjectId?.message}>{(id, inv) => (
                        <Select id={id} aria-invalid={inv} {...register(`items.${i}.subjectId`)}>
                          <option value="">Chọn môn…</option>
                          {available.map((s) => <option key={s.id} value={s.id} disabled={chosen.includes(s.id) && chosen[i] !== s.id}>{s.name}</option>)}
                        </Select>)}</Field>
                      <Field label="Điểm đã công bố" error={errors.items?.[i]?.publishedScore?.message}>{(id, inv) => <Input id={id} aria-invalid={inv} inputMode="decimal" placeholder="VD: 7,5" autoComplete="off" {...register(`items.${i}.publishedScore`)} />}</Field>
                      <Field label="Phần thi phúc khảo" error={errors.items?.[i]?.component?.message}>{(id, inv) => (
                        <Select id={id} aria-invalid={inv} {...register(`items.${i}.component`)}>{COMPONENTS.map((c) => <option key={c} value={c}>{COMPONENT_LABELS[c]}</option>)}</Select>)}</Field>
                      <div className="sm:pt-7"><Button variant="ghost" icon={Trash2} aria-label="Xóa môn" disabled={fields.length === 1} onClick={() => remove(i)} /></div>
                    </div>
                  </div>))}
                {errors.items?.message && <p role="alert" className="text-xs font-medium text-red-600">{errors.items.message}</p>}
                <Button variant="secondary" icon={Plus} disabled={fields.length >= available.length} onClick={() => append({ subjectId: '', publishedScore: '', component: 'ESSAY' })}>Thêm môn</Button>
              </div>))}
          </Card>

          {period && available.length > 0 && (
            <Card className="space-y-4 p-5">
              <h2 className="font-semibold text-navy-900">3. Thanh toán</h2>
              <Controller control={control} name="paymentMethod" render={({ field }) => (
                <div role="radiogroup" aria-label="Hình thức thanh toán" className="grid grid-cols-2 gap-3">
                  {PAYMENT_METHODS.map((m) => (
                    <button key={m} type="button" role="radio" aria-checked={field.value === m} onClick={() => field.onChange(m)}
                      className={`flex min-h-14 items-center gap-3 rounded-xl border p-3 text-left text-sm font-medium transition-colors ${field.value === m ? 'border-brand-500 bg-brand-50 ring-4 ring-brand-100' : 'border-line hover:bg-slate-50'}`}>
                      {m === 'BANK_TRANSFER' ? <Banknote className="size-5 text-brand-600" /> : <Wallet className="size-5 text-brand-600" />}{PAYMENT_METHOD_LABELS[m]}</button>))}
                </div>)} />
              {method === 'BANK_TRANSFER' ? (<>
                <PaymentPanel period={period} />
                <div><p className="mb-2 flex items-center gap-1.5 text-sm font-medium text-navy-900"><ImagePlus className="size-4" />Ảnh minh chứng chuyển khoản <span className="text-red-600">*</span></p>
                  <ProofPicker file={proof} onChange={setProof} error={proofError} /></div>
              </>) : <Notice tone="info">Bạn cần nộp tiền mặt trực tiếp cho giáo viên. Không cần tải ảnh minh chứng.</Notice>}
            </Card>)}

          {serverError && <Notice tone="error">{serverError}</Notice>}
          {period && available.length > 0 && <Button type="submit" className="w-full sm:w-auto" loading={isSubmitting}>Gửi đăng ký phúc khảo</Button>}
        </form>)}
    </div>
  );
}

/* ---------- My requests ---------- */
type ResubForm = { examNumber: string; publishedScore: string; component: ReviewRequest['component']; paymentMethod: ReviewRequest['paymentMethod'] };

function ResubmitModal({ request, onClose, onDone }: { request: ReviewRequest | null; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [proof, setProof] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { register, handleSubmit, watch } = useForm<ResubForm>({ values: request ? { examNumber: request.examNumber, publishedScore: request.publishedScore, component: request.component, paymentMethod: request.paymentMethod } : undefined });
  const method = watch('paymentMethod');
  return (
    <Modal open={!!request} onClose={onClose} title="Cập nhật yêu cầu" description={request ? `${request.subjectName} · ${request.periodName}` : undefined}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={busy} onClick={handleSubmit(async (v) => {
        setError(''); setBusy(true);
        const fd = new FormData();
        fd.set('payload', JSON.stringify(v));
        if (proof && v.paymentMethod === 'BANK_TRANSFER') fd.set('proof', proof);
        try { await api.post(`/requests/${request!.id}/resubmit`, fd); toast.success('Đã gửi lại yêu cầu.'); setProof(null); onDone(); onClose(); }
        catch (e) { setError(e instanceof ApiError ? e.message : 'Không thể gửi lại.'); } finally { setBusy(false); }
      })}>Gửi lại</Button></>}>
      <div className="space-y-4">
        {request?.teacherMessage && <Notice tone="warn"><strong>Giáo viên yêu cầu:</strong> {request.teacherMessage}</Notice>}
        {error && <Notice tone="error">{error}</Notice>}
        <Field label="Số báo danh (SBD)">{(id) => <Input id={id} autoComplete="off" maxLength={20} {...register('examNumber')} />}</Field>
        <Field label="Điểm đã công bố">{(id) => <Input id={id} inputMode="decimal" {...register('publishedScore')} />}</Field>
        <Field label="Phần thi phúc khảo">{(id) => <Select id={id} {...register('component')}>{COMPONENTS.map((c) => <option key={c} value={c}>{COMPONENT_LABELS[c]}</option>)}</Select>}</Field>
        <Field label="Hình thức thanh toán">{(id) => <Select id={id} {...register('paymentMethod')}>{PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}</Select>}</Field>
        {method === 'BANK_TRANSFER' && <div><p className="mb-2 text-sm font-medium text-navy-900">Ảnh minh chứng mới (bỏ trống để giữ ảnh cũ)</p><ProofPicker file={proof} onChange={setProof} /></div>}
      </div>
    </Modal>
  );
}

export function MyRequestsPage() {
  const list = useAsync(() => api.get<Page<ReviewRequest>>(`/requests${qs({ pageSize: 100 })}`), []);
  const [edit, setEdit] = useState<ReviewRequest | null>(null);
  const items = list.data?.items ?? [];
  return (
    <>
      <PageHeader title="Yêu cầu của tôi" description="Trạng thái được cập nhật ngay khi giáo viên xử lý." actions={<Link to="/register"><Button icon={FilePlus2}>Đăng ký mới</Button></Link>} />
      <Card>
        {list.loading ? <div className="space-y-3 p-5"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></div>
          : list.error ? <ErrorState message={list.error} onRetry={list.reload} />
          : !items.length ? <EmptyState icon={ListChecks} title="Bạn chưa có yêu cầu nào" action={<Link to="/register"><Button>Đăng ký phúc khảo</Button></Link>} />
          : <ul className="divide-y divide-line">{items.map((r) => (
            <li key={r.id} className="flex flex-col gap-3 p-5 md:flex-row md:items-center md:justify-between">
              <div className="min-w-0">
                <p className="font-semibold text-navy-900">{r.subjectName} <span className="font-normal text-muted">· {r.periodName} {r.academicYear}</span></p>
                <p className="mt-1 text-sm text-muted">SBD {r.examNumber} · Điểm {r.publishedScore} · {COMPONENT_LABELS[r.component]} · {PAYMENT_METHOD_LABELS[r.paymentMethod]} · {formatVnDateTime(r.createdAt)}</p>
                {r.teacherMessage && (r.status === 'NEEDS_UPDATE' || r.status === 'REJECTED') && <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700"><strong>Ghi chú của giáo viên:</strong> {r.teacherMessage}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-3"><StatusBadge status={r.status} />{r.canResubmit && <Button size="sm" onClick={() => setEdit(r)}>Cập nhật</Button>}</div>
            </li>))}</ul>}
      </Card>
      <ResubmitModal request={edit} onClose={() => setEdit(null)} onDone={list.reload} />
    </>
  );
}
