import { useRef, useState } from 'react';
import { CheckCircle2, Copy, Download, FileUp, GraduationCap, KeyRound, Pencil, Plus, Search, UserCheck, UserX, XCircle } from 'lucide-react';
import { api, ApiError, qs } from '@/lib/api';
import { useAsync, useDebounced } from '@/lib/hooks';
import { downloadCredentials, parseStudentFile, type Credential, type ParsedRow } from '@/lib/spreadsheet';
import type { Page, StudentRow } from '@/lib/types';
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Field, Input, Modal, Notice, PageHeader, Pagination, Select, TableSkeleton, useToast } from '@/components/ui';
import { studentInputSchema } from '../../shared/schemas';
import { formatVnDateTime } from '../../shared/time';
import { compareVietnameseNames } from '../../shared/vietnamese';

function CredentialBox({ items, title }: { items: Credential[]; title: string }) {
  const toast = useToast();
  return (
    <div className="space-y-3">
      <Notice tone="warn"><strong>{title}</strong> Mật khẩu chỉ hiển thị một lần và không được lưu trên máy chủ. Hãy tải file hoặc sao chép ngay.</Notice>
      <div className="max-h-64 overflow-auto rounded-xl border border-line">
        <table className="w-full text-sm"><thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase text-muted"><tr><th className="px-3 py-2">Họ và tên</th><th className="px-3 py-2">Lớp</th><th className="px-3 py-2">Tên đăng nhập</th><th className="px-3 py-2">Mật khẩu</th></tr></thead>
          <tbody className="divide-y divide-line">{items.map((c) => <tr key={c.username}><td className="px-3 py-2">{c.fullName}</td><td className="px-3 py-2">{c.className}</td><td className="px-3 py-2 font-mono text-xs">{c.username}</td><td className="px-3 py-2 font-mono text-xs font-semibold">{c.password}</td></tr>)}</tbody></table>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button icon={Download} onClick={() => downloadCredentials(items)}>Tải file Excel tài khoản</Button>
        <Button variant="secondary" icon={Copy} onClick={() => navigator.clipboard?.writeText(items.map((c) => `${c.fullName}\t${c.className}\t${c.username}\t${c.password}`).join('\n')).then(() => toast.success('Đã sao chép.'))}>Sao chép</Button>
      </div>
    </div>
  );
}

interface PreviewRow extends ParsedRow { ok: boolean; error?: string }

function ImportModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const ref = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [creds, setCreds] = useState<Credential[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const reset = () => { setRows([]); setCreds(null); setError(''); };
  const close = () => { reset(); onClose(); };

  const load = async (file: File) => {
    setBusy(true); setError(''); setCreds(null);
    try {
      const parsed = await parseStudentFile(file);
      if (!parsed.length) throw new Error('Tệp không có dữ liệu.');
      if (parsed.length > 500) throw new Error('Tối đa 500 học sinh mỗi lần nhập.');
      // Local validation first, then server-side duplicate check against existing students.
      // Sorted alphabetically (given name first) so accounts are numbered hs1, hs2… in class-list order.
      const local: PreviewRow[] = parsed.map((r) => {
        const v = studentInputSchema.safeParse(r);
        return { ...r, ok: v.success, error: v.success ? undefined : v.error.issues[0]?.message };
      }).sort((x, y) => compareVietnameseNames(x.fullName, y.fullName));
      const seenNames = new Set<string>();
      for (const r of local) {
        const key = `${r.className.toLowerCase()}|${r.fullName.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]/g, '')}`;
        if (r.ok && seenNames.has(key)) { r.ok = false; r.error = 'Trùng họ tên trong danh sách.'; }
        seenNames.add(key);
      }
      const valid = local.filter((r) => r.ok);
      // Whole list goes in one request so duplicate names inside the file are detected too (max 100 per call).
      for (let i = 0; i < valid.length; i += 100) {
        const chunk = valid.slice(i, i + 100);
        const res = await api.post<{ rows: { index: number; ok: boolean; error?: string }[] }>('/students/preview', { students: chunk.map(({ fullName, className }) => ({ fullName, className })) });
        res.rows.forEach((c) => { if (!c.ok) { chunk[c.index]!.ok = false; chunk[c.index]!.error = c.error; } });
      }
      setRows(local);
    } catch (e) { setError(e instanceof Error ? e.message : 'Không thể đọc tệp.'); setRows([]); } finally { setBusy(false); }
  };

  const importNow = async () => {
    const valid = rows.filter((r) => r.ok);
    setBusy(true); setError('');
    const out: Credential[] = [];
    try {
      // Password hashing is CPU-heavy, so accounts are created in small batches.
      for (let i = 0; i < valid.length; i += 5) {
        const chunk = valid.slice(i, i + 5).map(({ fullName, className }) => ({ fullName, className }));
        const res = await api.post<{ results: { ok: boolean; username?: string; initialPassword?: string }[] }>('/students/bulk', { students: chunk });
        res.results.forEach((r, j) => { if (r.ok && r.username && r.initialPassword) out.push({ fullName: chunk[j]!.fullName, className: chunk[j]!.className, username: r.username, password: r.initialPassword }); });
      }
      setCreds(out); onDone(); toast.success(`Đã tạo ${out.length} tài khoản.`);
      if (out.length) void downloadCredentials(out);
    } catch (e) {
      setError(`${e instanceof ApiError ? e.message : 'Có lỗi xảy ra.'}${out.length ? ` Đã tạo ${out.length} tài khoản trước khi lỗi — hãy tải danh sách bên dưới.` : ''}`);
      if (out.length) { setCreds(out); onDone(); }
    } finally { setBusy(false); }
  };

  const okCount = rows.filter((r) => r.ok).length;
  return (
    <Modal open={open} onClose={close} wide title="Nhập danh sách học sinh" description="Tệp CSV hoặc XLSX có các cột: Họ và tên, Lớp (tùy chọn). Tài khoản được đánh số hs1, hs2… theo thứ tự bảng chữ cái của tên. Học sinh tự nhập SBD khi đăng ký phúc khảo."
      footer={creds ? <Button onClick={close}>Hoàn tất</Button> : <><Button variant="secondary" onClick={close}>Hủy</Button><Button disabled={!okCount} loading={busy && rows.length > 0} onClick={importNow}>Tạo {okCount} tài khoản</Button></>}>
      <input ref={ref} type="file" accept=".csv,.xlsx,text/csv" className="sr-only" aria-label="Chọn tệp danh sách học sinh" onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = ''; }} />
      {error && <div className="mb-3"><Notice tone="error">{error}</Notice></div>}
      {creds ? <CredentialBox items={creds} title="Tài khoản đã được tạo." /> : !rows.length ? (
        <button type="button" onClick={() => ref.current?.click()} disabled={busy} className="flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-line bg-slate-50/60 px-4 py-12 hover:border-brand-500 hover:bg-brand-50">
          <FileUp className="size-8 text-brand-600" /><span className="font-medium text-navy-900">{busy ? 'Đang đọc tệp…' : 'Chọn tệp CSV hoặc XLSX'}</span><span className="text-xs text-muted">Tối đa 2 MB · dữ liệu được kiểm tra trước khi lưu</span></button>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-muted"><strong className="text-emerald-700">{okCount}</strong> hợp lệ · <strong className="text-red-600">{rows.length - okCount}</strong> lỗi (sẽ bị bỏ qua). <button className="font-medium text-brand-600 hover:underline" onClick={reset}>Chọn tệp khác</button></p>
          <div className="max-h-80 overflow-auto rounded-xl border border-line">
            <table className="w-full text-sm"><thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase text-muted"><tr><th className="px-3 py-2">#</th><th className="px-3 py-2">Họ và tên</th><th className="px-3 py-2">Lớp</th><th className="px-3 py-2">Kiểm tra</th></tr></thead>
              <tbody className="divide-y divide-line">{rows.map((r, i) => (
                <tr key={i} className={r.ok ? '' : 'bg-red-50/50'}><td className="px-3 py-2 text-muted">{i + 1}</td><td className="px-3 py-2">{r.fullName}</td><td className="px-3 py-2">{r.className}</td>
                  <td className="px-3 py-2">{r.ok ? <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="size-4" />Hợp lệ</span> : <span className="inline-flex items-center gap-1 text-red-600"><XCircle className="size-4" />{r.error}</span>}</td></tr>))}</tbody></table>
          </div>
        </div>)}
    </Modal>
  );
}

function StudentForm({ student, open, onClose, onSaved }: { student: StudentRow | null; open: boolean; onClose: () => void; onSaved: (c?: Credential) => void }) {
  const toast = useToast();
  const [v, setV] = useState({ fullName: '', className: '12A4' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState<string | null>(null);
  if (seen !== (open ? (student?.id ?? 'new') : null)) {
    setSeen(open ? (student?.id ?? 'new') : null);
    if (open) { setV(student ? { fullName: student.fullName, className: student.className } : { fullName: '', className: '12A4' }); setErrors({}); }
  }
  const [dup, setDup] = useState(false);
  const save = async (allowDuplicateName = false) => {
    const parsed = studentInputSchema.safeParse(v);
    if (!parsed.success) { setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message]))); return; }
    setBusy(true);
    try {
      if (student) { await api.patch(`/students/${student.id}`, parsed.data); toast.success('Đã cập nhật học sinh.'); onSaved(); }
      else {
        const r = await api.post<{ username: string; initialPassword: string }>('/students', { ...parsed.data, allowDuplicateName });
        onSaved({ fullName: parsed.data.fullName, className: parsed.data.className, username: r.username, password: r.initialPassword });
      }
      onClose();
    } catch (e) { setDup(e instanceof ApiError && e.code === 'DUPLICATE_NAME'); if (e instanceof ApiError) setErrors(e.fields ?? { _: e.message }); else setErrors({ _: 'Không thể lưu.' }); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title={student ? 'Sửa thông tin học sinh' : 'Thêm học sinh'} footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={busy} onClick={() => void save(dup)}>{dup ? 'Vẫn tạo' : 'Lưu'}</Button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(dup); }}>
        {errors._ && <Notice tone="error">{errors._}</Notice>}
        <Field label="Họ và tên" required error={errors.fullName}>{(id, inv) => <Input id={id} aria-invalid={inv} value={v.fullName} onChange={(e) => setV({ ...v, fullName: e.target.value })} />}</Field>
        <Field label="Lớp" error={errors.className}>{(id) => <Input id={id} value={v.className} onChange={(e) => setV({ ...v, className: e.target.value })} />}</Field>
        {!student && <p className="text-xs text-muted">SBD do học sinh tự nhập khi đăng ký phúc khảo. Tên đăng nhập (hs + số thứ tự kế tiếp) và mật khẩu ban đầu được tạo tự động.</p>}
      </form>
    </Modal>
  );
}

export function StudentsPage() {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const list = useAsync(() => api.get<Page<StudentRow>>(`/students${qs({ q: dq, status, page, pageSize: 20 })}`), [dq, status, page]);
  const [form, setForm] = useState<StudentRow | null | 'new'>(null);
  const [importing, setImporting] = useState(false);
  const [creds, setCreds] = useState<{ items: Credential[]; title: string } | null>(null);
  const [toggle, setToggle] = useState<StudentRow | null>(null);
  const [reset, setReset] = useState<StudentRow | null>(null);
  const [busy, setBusy] = useState(false);
  const items = list.data?.items ?? [];
  const th = 'px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted whitespace-nowrap';
  const confirmToggle = async () => {
    if (!toggle) return; setBusy(true);
    try { await api.patch(`/students/${toggle.id}`, { status: toggle.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE' }); toast.success('Đã cập nhật tài khoản.'); setToggle(null); list.reload(); }
    catch (e) { toast.error(e instanceof ApiError ? e.message : 'Không thể cập nhật.'); } finally { setBusy(false); }
  };
  const confirmReset = async () => {
    if (!reset) return; setBusy(true);
    try { const r = await api.post<{ initialPassword: string }>(`/students/${reset.id}/reset-password`); setCreds({ title: 'Đã đặt lại mật khẩu.', items: [{ fullName: reset.fullName, className: reset.className, username: reset.username, password: r.initialPassword }] }); setReset(null); list.reload(); }
    catch (e) { toast.error(e instanceof ApiError ? e.message : 'Không thể đặt lại.'); } finally { setBusy(false); }
  };
  return (
    <>
      <PageHeader title="Học sinh" description="Quản lý hồ sơ và tài khoản đăng nhập của học sinh." actions={<><Button variant="secondary" icon={FileUp} onClick={() => setImporting(true)}>Nhập từ CSV/XLSX</Button><Button icon={Plus} onClick={() => setForm('new')}>Thêm học sinh</Button></>} />
      <Card>
        <div className="grid gap-3 border-b border-line p-4 sm:grid-cols-[1fr_200px]">
          <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input aria-label="Tìm học sinh" className="pl-9" placeholder="Tìm theo họ tên, lớp, tên đăng nhập" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
          <Select aria-label="Lọc trạng thái tài khoản" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">Mọi trạng thái</option><option value="ACTIVE">Đang hoạt động</option><option value="DISABLED">Đã vô hiệu hóa</option></Select>
        </div>
        {list.loading && !list.data ? <TableSkeleton /> : list.error ? <ErrorState message={list.error} onRetry={list.reload} />
          : !items.length ? <EmptyState icon={GraduationCap} title="Chưa có học sinh" description="Thêm thủ công hoặc nhập từ tệp CSV/XLSX." action={<Button icon={FileUp} onClick={() => setImporting(true)}>Nhập danh sách</Button>} />
          : <>
            <div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[800px] text-sm">
              <thead className="bg-slate-50"><tr><th className={th}>Họ và tên</th><th className={th}>Lớp</th><th className={th}>Tên đăng nhập</th><th className={th}>Trạng thái</th><th className={th}>Đăng nhập gần nhất</th><th className={th}>Thao tác</th></tr></thead>
              <tbody className="divide-y divide-line">{items.map((s) => (
                <tr key={s.id} className="hover:bg-brand-50/40"><td className="px-4 py-3 font-medium text-navy-900">{s.fullName}</td><td className="px-4 py-3">{s.className}</td><td className="px-4 py-3 font-mono text-xs">{s.username}</td>
                  <td className="px-4 py-3">{s.status === 'ACTIVE' ? <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-200">Hoạt động</Badge> : <Badge className="bg-slate-100 text-slate-600 ring-slate-200">Đã vô hiệu hóa</Badge>}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-muted">{s.lastLoginAt ? formatVnDateTime(s.lastLoginAt) : 'Chưa đăng nhập'}</td>
                  <td className="px-4 py-3"><div className="flex gap-1">
                    <Button size="sm" variant="ghost" icon={Pencil} aria-label={`Sửa ${s.fullName}`} onClick={() => setForm(s)} />
                    <Button size="sm" variant="ghost" icon={KeyRound} aria-label={`Đặt lại mật khẩu ${s.fullName}`} onClick={() => setReset(s)} />
                    <Button size="sm" variant="ghost" icon={s.status === 'ACTIVE' ? UserX : UserCheck} aria-label={s.status === 'ACTIVE' ? `Vô hiệu hóa ${s.fullName}` : `Kích hoạt ${s.fullName}`} onClick={() => setToggle(s)} /></div></td></tr>))}</tbody></table></div>
            <ul className="divide-y divide-line md:hidden">{items.map((s) => (
              <li key={s.id} className="space-y-2 p-4"><div className="flex items-start justify-between gap-2"><div><p className="font-medium text-navy-900">{s.fullName}</p><p className="text-sm text-muted">{s.className}</p><p className="font-mono text-xs text-muted">{s.username}</p></div>{s.status === 'ACTIVE' ? <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-200">Hoạt động</Badge> : <Badge className="bg-slate-100 text-slate-600 ring-slate-200">Vô hiệu</Badge>}</div>
                <div className="flex gap-2"><Button size="sm" variant="secondary" icon={Pencil} onClick={() => setForm(s)}>Sửa</Button><Button size="sm" variant="secondary" icon={KeyRound} onClick={() => setReset(s)}>Mật khẩu</Button><Button size="sm" variant="secondary" onClick={() => setToggle(s)}>{s.status === 'ACTIVE' ? 'Vô hiệu hóa' : 'Kích hoạt'}</Button></div></li>))}</ul>
            <Pagination page={page} pageSize={20} total={list.data?.total ?? 0} onPage={setPage} />
          </>}
      </Card>
      <StudentForm open={form !== null} student={form === 'new' ? null : form} onClose={() => setForm(null)} onSaved={(c) => { list.reload(); if (c) setCreds({ title: 'Đã tạo tài khoản.', items: [c] }); }} />
      <ImportModal open={importing} onClose={() => setImporting(false)} onDone={list.reload} />
      <Modal open={!!creds} onClose={() => setCreds(null)} wide title="Thông tin đăng nhập" footer={<Button onClick={() => setCreds(null)}>Đóng</Button>}>{creds && <CredentialBox {...creds} />}</Modal>
      <ConfirmDialog open={!!toggle} loading={busy} danger={toggle?.status === 'ACTIVE'} title={toggle?.status === 'ACTIVE' ? 'Vô hiệu hóa tài khoản?' : 'Kích hoạt lại tài khoản?'} confirmLabel={toggle?.status === 'ACTIVE' ? 'Vô hiệu hóa' : 'Kích hoạt'}
        message={toggle ? `${toggle.fullName} ${toggle.status === 'ACTIVE' ? 'sẽ bị đăng xuất và không thể đăng nhập.' : 'sẽ có thể đăng nhập lại.'}` : ''} onConfirm={confirmToggle} onClose={() => setToggle(null)} />
      <ConfirmDialog open={!!reset} loading={busy} title="Đặt lại mật khẩu?" confirmLabel="Đặt lại" message={reset ? `Mật khẩu mới ngẫu nhiên sẽ được tạo cho ${reset.fullName}. Học sinh phải đổi mật khẩu ở lần đăng nhập tiếp theo.` : ''} onConfirm={confirmReset} onClose={() => setReset(null)} />
    </>
  );
}
