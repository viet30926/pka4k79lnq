import { useEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { CalendarPlus, CalendarRange, Lock, Pencil, Play, Plus, Trash2, CheckCheck, BookOpen, ImagePlus } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import type { Period, Subject } from '@/lib/types';
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Field, Input, Modal, Notice, PageHeader, PeriodBadge, Skeleton, Textarea, useBlobUrl, useToast } from '@/components/ui';
import { DEFAULT_PERIOD_NAMES, type PeriodStatus } from '../../shared/constants';
import { formatVnDateTime, formatVnd, isoToVnLocal, vnLocalToIso } from '../../shared/time';

interface FormValues {
  name: string; academicYear: string; description: string; startsAt: string; registrationDeadline: string; subjectIds: string[];
  feeAmount: string; paymentInstructions: string; bankName: string; accountHolder: string; accountNumber: string; transferDescription: string;
}

function defaultYear() {
  const d = new Date(); const y = d.getFullYear(); const start = d.getMonth() >= 7 ? y : y - 1;
  return `${start}-${start + 1}`;
}

function PeriodForm({ period, subjects, open, onClose, onSaved }: { period: Period | null; subjects: Subject[]; open: boolean; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [qrFile, setQrFile] = useState<File | null>(null);
  const [removeQr, setRemoveQr] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const existingQr = useBlobUrl(open && period?.hasQr && !removeQr ? `/api/periods/${period.id}/qr` : null);
  const { register, handleSubmit, control, reset, formState: { isSubmitting, errors } } = useForm<FormValues>();
  useEffect(() => {
    if (!open) return;
    setError(''); setFieldErrors({}); setQrFile(null); setRemoveQr(false);
    reset(period ? {
      name: period.name, academicYear: period.academicYear, description: period.description, startsAt: isoToVnLocal(period.startsAt), registrationDeadline: isoToVnLocal(period.registrationDeadline),
      subjectIds: period.subjects.map((s) => s.id), feeAmount: String(period.feeAmount), paymentInstructions: period.paymentInstructions, bankName: period.bankName,
      accountHolder: period.accountHolder, accountNumber: period.accountNumber, transferDescription: period.transferDescription,
    } : { name: '', academicYear: defaultYear(), description: '', startsAt: '', registrationDeadline: '', subjectIds: subjects.filter((s) => s.isActive).map((s) => s.id), feeAmount: '0', paymentInstructions: '', bankName: '', accountHolder: '', accountNumber: '', transferDescription: '' });
  }, [open, period, subjects, reset]);

  const submit = handleSubmit(async (v) => {
    setError(''); setFieldErrors({});
    const deadline = vnLocalToIso(v.registrationDeadline);
    if (!deadline) { setFieldErrors({ registrationDeadline: 'Vui lòng chọn hạn đăng ký.' }); return; }
    const fee = Number.parseInt(v.feeAmount || '0', 10);
    const body = { ...v, registrationDeadline: deadline, startsAt: v.startsAt ? vnLocalToIso(v.startsAt) : null, feeAmount: Number.isFinite(fee) ? fee : 0 };
    try {
      const res = period ? await api.put(`/periods/${period.id}`, body) : await api.post<{ id: string }>('/periods', body);
      const id = period?.id ?? (res as { id: string }).id;
      if (qrFile) { const fd = new FormData(); fd.set('file', qrFile); await api.post(`/periods/${id}/qr`, fd); }
      else if (removeQr && period?.hasQr) await api.del(`/periods/${id}/qr`);
      toast.success(period ? 'Đã cập nhật đợt phúc khảo.' : 'Đã tạo đợt phúc khảo (bản nháp).');
      onSaved(); onClose();
    } catch (e) {
      if (e instanceof ApiError) { setError(e.message); setFieldErrors(e.fields ?? {}); } else setError('Không thể lưu.');
    }
  });
  const err = (k: string) => fieldErrors[k] ?? (errors as Record<string, { message?: string }>)[k]?.message;
  return (
    <Modal open={open} onClose={onClose} wide title={period ? 'Chỉnh sửa đợt phúc khảo' : 'Tạo đợt phúc khảo'}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={isSubmitting} onClick={submit}>Lưu</Button></>}>
      <form className="space-y-5" noValidate onSubmit={submit}>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tên đợt" required error={err('name')}>{(id, inv) => <><Input id={id} aria-invalid={inv} list="period-names" {...register('name', { required: 'Vui lòng nhập tên đợt.' })} /><datalist id="period-names">{DEFAULT_PERIOD_NAMES.map((n) => <option key={n} value={n} />)}</datalist></>}</Field>
          <Field label="Năm học" required hint="Ví dụ: 2026-2027" error={err('academicYear')}>{(id, inv) => <Input id={id} aria-invalid={inv} {...register('academicYear')} />}</Field>
          <Field label="Thời gian bắt đầu" error={err('startsAt')}>{(id) => <Input id={id} type="datetime-local" {...register('startsAt')} />}</Field>
          <Field label="Hạn đăng ký (giờ Việt Nam)" required error={err('registrationDeadline')}>{(id, inv) => <Input id={id} aria-invalid={inv} type="datetime-local" {...register('registrationDeadline')} />}</Field>
        </div>
        <Field label="Mô tả" error={err('description')}>{(id) => <Textarea id={id} className="min-h-20" {...register('description')} />}</Field>
        <Field label="Các môn được phúc khảo" required error={err('subjectIds')}>{() => (
          <Controller control={control} name="subjectIds" render={({ field }) => (
            <div className="grid gap-2 sm:grid-cols-2">{subjects.filter((s) => s.isActive || field.value?.includes(s.id)).map((s) => {
              const on = field.value?.includes(s.id);
              return <label key={s.id} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 text-sm ${on ? 'border-brand-500 bg-brand-50' : 'border-line'}`}>
                <input type="checkbox" className="size-4 accent-[var(--color-brand-600)]" checked={!!on} onChange={() => field.onChange(on ? field.value.filter((x) => x !== s.id) : [...(field.value ?? []), s.id])} />{s.name}</label>;
            })}</div>)} />)}</Field>
        <fieldset className="space-y-4 rounded-xl border border-line p-4">
          <legend className="px-2 text-sm font-semibold text-navy-900">Lệ phí và thanh toán</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Lệ phí mỗi môn (đồng)" error={err('feeAmount')}>{(id) => <Input id={id} inputMode="numeric" {...register('feeAmount')} />}</Field>
            <Field label="Ngân hàng" error={err('bankName')}>{(id) => <Input id={id} {...register('bankName')} />}</Field>
            <Field label="Chủ tài khoản" error={err('accountHolder')}>{(id) => <Input id={id} {...register('accountHolder')} />}</Field>
            <Field label="Số tài khoản" error={err('accountNumber')}>{(id) => <Input id={id} inputMode="numeric" {...register('accountNumber')} />}</Field>
          </div>
          <Field label="Nội dung chuyển khoản" error={err('transferDescription')}>{(id) => <Input id={id} placeholder="VD: SBD HOTEN PHUCKHAO" {...register('transferDescription')} />}</Field>
          <Field label="Hướng dẫn thanh toán" error={err('paymentInstructions')}>{(id) => <Textarea id={id} className="min-h-20" {...register('paymentInstructions')} />}</Field>
          <div>
            <p className="mb-2 text-sm font-medium text-navy-900">Ảnh mã QR thanh toán (tùy chọn)</p>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Chọn ảnh QR" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setQrFile(f); setRemoveQr(false); } e.target.value = ''; }} />
            <div className="flex flex-wrap items-center gap-3">
              {(qrFile || existingQr.src) && <img src={qrFile ? URL.createObjectURL(qrFile) : existingQr.src!} alt="Mã QR" className="size-24 rounded-xl border border-line object-contain" />}
              <Button variant="secondary" size="sm" icon={ImagePlus} onClick={() => fileRef.current?.click()}>{qrFile || existingQr.src ? 'Thay ảnh QR' : 'Tải ảnh QR'}</Button>
              {(qrFile || existingQr.src) && <Button variant="ghost" size="sm" icon={Trash2} onClick={() => { setQrFile(null); setRemoveQr(true); }}>Gỡ</Button>}
            </div>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}

export function PeriodsPage() {
  const toast = useToast();
  const list = useAsync(() => api.get<{ items: Period[] }>('/periods'), []);
  const subjects = useAsync(() => api.get<{ items: Subject[] }>('/subjects'), []);
  const [editing, setEditing] = useState<Period | null | 'new'>(null);
  const [confirm, setConfirm] = useState<{ period: Period; status?: PeriodStatus; del?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const changeStatus = async (p: Period, status: PeriodStatus) => {
    try { await api.post(`/periods/${p.id}/status`, { status }); toast.success('Đã cập nhật trạng thái đợt.'); list.reload(); }
    catch (e) { toast.error(e instanceof ApiError ? e.message : 'Không thể cập nhật.'); }
  };
  const runConfirm = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      if (confirm.del) { await api.del(`/periods/${confirm.period.id}`); toast.success('Đã xóa đợt.'); list.reload(); }
      else if (confirm.status) await changeStatus(confirm.period, confirm.status);
      setConfirm(null);
    } catch (e) { toast.error(e instanceof ApiError ? e.message : 'Không thể thực hiện.'); } finally { setBusy(false); }
  };
  const items = list.data?.items ?? [];
  return (
    <>
      <PageHeader title="Đợt phúc khảo" description="Tạo đợt, cấu hình lệ phí, môn thi và mở/đóng đăng ký." actions={<Button icon={CalendarPlus} onClick={() => setEditing('new')}>Tạo đợt mới</Button>} />
      {list.loading ? <div className="grid gap-4 md:grid-cols-2"><Skeleton className="h-48" /><Skeleton className="h-48" /></div> : list.error ? <Card><ErrorState message={list.error} onRetry={list.reload} /></Card>
        : !items.length ? <Card><EmptyState icon={CalendarRange} title="Chưa có đợt phúc khảo" description="Tạo đợt đầu tiên để học sinh bắt đầu đăng ký." action={<Button icon={Plus} onClick={() => setEditing('new')}>Tạo đợt mới</Button>} /></Card>
        : <div className="grid gap-4 lg:grid-cols-2">{items.map((p) => (
          <Card key={p.id} className="flex flex-col p-5">
            <div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-semibold text-navy-900">{p.name}</h2><p className="text-sm text-muted">Năm học {p.academicYear}</p></div><div className="flex items-center gap-1.5">{p.isDemo && <Badge className="bg-amber-50 text-amber-800 ring-amber-200">DEMO</Badge>}<PeriodBadge status={p.status} /></div></div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-muted">Hạn đăng ký</dt><dd className="font-medium text-navy-900">{formatVnDateTime(p.registrationDeadline)}</dd></div>
              <div><dt className="text-muted">Lệ phí / môn</dt><dd className="font-medium text-navy-900">{p.feeAmount ? formatVnd(p.feeAmount) : 'Miễn phí'}</dd></div>
              <div><dt className="text-muted">Số đăng ký</dt><dd className="font-medium text-navy-900">{p.requestCount ?? 0}</dd></div>
              <div><dt className="text-muted">Môn</dt><dd className="font-medium text-navy-900">{p.subjects.length} môn</dd></div>
            </dl>
            <div className="mt-3 flex flex-wrap gap-1.5">{p.subjects.slice(0, 8).map((s) => <Badge key={s.id} className="bg-slate-50 text-slate-700 ring-slate-200">{s.name}</Badge>)}{p.subjects.length > 8 && <Badge className="bg-slate-50 text-slate-700 ring-slate-200">+{p.subjects.length - 8}</Badge>}</div>
            <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
              {p.status !== 'OPEN' && p.status !== 'COMPLETED' && <Button size="sm" variant="success" icon={Play} onClick={() => changeStatus(p, 'OPEN')}>Mở đăng ký</Button>}
              {p.status === 'OPEN' && <Button size="sm" variant="secondary" icon={Lock} onClick={() => setConfirm({ period: p, status: 'CLOSED' })}>Đóng đăng ký</Button>}
              {p.status === 'CLOSED' && <Button size="sm" variant="secondary" icon={CheckCheck} onClick={() => changeStatus(p, 'COMPLETED')}>Hoàn tất</Button>}
              <Button size="sm" variant="secondary" icon={Pencil} onClick={() => setEditing(p)}>Sửa</Button>
              {(p.requestCount ?? 0) === 0 && <Button size="sm" variant="ghost" icon={Trash2} aria-label="Xóa đợt" onClick={() => setConfirm({ period: p, del: true })} />}
            </div>
          </Card>))}</div>}
      <PeriodForm open={editing !== null} period={editing === 'new' ? null : editing} subjects={subjects.data?.items ?? []} onClose={() => setEditing(null)} onSaved={list.reload} />
      <ConfirmDialog open={!!confirm} loading={busy} danger={!!confirm?.del} title={confirm?.del ? 'Xóa đợt phúc khảo?' : 'Đóng đăng ký?'} confirmLabel={confirm?.del ? 'Xóa đợt' : 'Đóng đăng ký'}
        message={confirm?.del ? `Đợt “${confirm.period.name}” sẽ bị xóa vĩnh viễn.` : 'Học sinh sẽ không thể gửi đăng ký mới cho đợt này.'} onConfirm={runConfirm} onClose={() => setConfirm(null)} />
    </>
  );
}

export function SubjectsPage() {
  const toast = useToast();
  const list = useAsync(() => api.get<{ items: Subject[] }>('/subjects'), []);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try { await api.post('/subjects', { name }); setName(''); toast.success('Đã thêm môn học.'); list.reload(); }
    catch (e) { toast.error(e instanceof ApiError ? e.message : 'Không thể thêm.'); } finally { setBusy(false); }
  };
  const toggle = async (s: Subject) => {
    try { await api.patch(`/subjects/${s.id}`, { isActive: !s.isActive }); list.reload(); } catch (e) { toast.error(e instanceof ApiError ? e.message : 'Không thể cập nhật.'); }
  };
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Môn học" description="Danh sách môn dùng để chọn trong từng đợt phúc khảo." />
      <Card className="mb-4 p-4"><form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void add(); }}><Input aria-label="Tên môn mới" placeholder="Tên môn mới" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /><Button type="submit" icon={Plus} loading={busy}>Thêm</Button></form></Card>
      <Card>{list.loading ? <div className="space-y-3 p-4"><Skeleton className="h-10" /><Skeleton className="h-10" /></div> : list.error ? <ErrorState message={list.error} onRetry={list.reload} />
        : !list.data?.items.length ? <EmptyState icon={BookOpen} title="Chưa có môn học" />
        : <ul className="divide-y divide-line">{list.data.items.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-3"><span className={s.isActive ? 'font-medium text-navy-900' : 'text-muted line-through'}>{s.name}</span>
            <Button size="sm" variant="secondary" onClick={() => toggle(s)}>{s.isActive ? 'Tạm ẩn' : 'Hiện lại'}</Button></li>))}</ul>}</Card>
    </div>
  );
}

