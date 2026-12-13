import { useState } from 'react';
import { KeyRound, Plus, ScrollText, ShieldCheck, UserCog, UserX, UserCheck } from 'lucide-react';
import { api, ApiError, qs } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import type { Page } from '@/lib/types';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Modal, Notice, PageHeader, Pagination, Select, TableSkeleton, useToast } from '@/components/ui';
import { ROLE_LABELS, type Role } from '../../shared/constants';
import { formatVnDateTime } from '../../shared/time';

interface StaffUser { id: string; username: string; fullName: string; role: Role; status: 'ACTIVE' | 'DISABLED'; lastLoginAt: string | null }

export function UsersPage() {
  const { user: me } = useAuth();
  const toast = useToast();
  const list = useAsync(() => api.get<{ items: StaffUser[] }>('/users'), []);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ username: '', fullName: '', role: 'TEACHER' as 'TEACHER' | 'ADMIN' });
  const [error, setError] = useState('');
  const [secret, setSecret] = useState<{ username: string; password: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true); setError('');
    try { const r = await api.post<{ username: string; initialPassword: string }>('/users', form); setOpen(false); setSecret({ username: r.username, password: r.initialPassword }); setForm({ username: '', fullName: '', role: 'TEACHER' }); list.reload(); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Không thể tạo.'); } finally { setBusy(false); }
  };
  const toggle = async (u: StaffUser) => {
    try { await api.patch(`/users/${u.id}`, { status: u.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE' }); list.reload(); } catch (e) { toast.error(e instanceof ApiError ? e.message : 'Không thể cập nhật.'); }
  };
  const reset = async (u: StaffUser) => {
    try { const r = await api.post<{ initialPassword: string }>(`/users/${u.id}/reset-password`); setSecret({ username: u.username, password: r.initialPassword }); } catch (e) { toast.error(e instanceof ApiError ? e.message : 'Không thể đặt lại.'); }
  };
  return (
    <>
      <PageHeader title="Tài khoản nhân sự" description="Quản lý tài khoản giáo viên và quản trị viên." actions={<Button icon={Plus} onClick={() => setOpen(true)}>Thêm tài khoản</Button>} />
      <Card>{list.loading ? <TableSkeleton rows={4} /> : list.error ? <ErrorState message={list.error} onRetry={list.reload} /> : !list.data?.items.length ? <EmptyState icon={UserCog} title="Chưa có tài khoản" /> : (
        <ul className="divide-y divide-line">{list.data.items.map((u) => (
          <li key={u.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div><p className="flex flex-wrap items-center gap-2 font-medium text-navy-900">{u.fullName}<Badge className={u.role === 'ADMIN' ? 'bg-navy-900 text-white ring-navy-900' : 'bg-brand-50 text-brand-600 ring-brand-100'}>{ROLE_LABELS[u.role]}</Badge>{u.status === 'DISABLED' && <Badge className="bg-slate-100 text-slate-600 ring-slate-200">Đã vô hiệu hóa</Badge>}</p>
              <p className="text-sm text-muted"><span className="font-mono">{u.username}</span> · {u.lastLoginAt ? `Đăng nhập gần nhất ${formatVnDateTime(u.lastLoginAt)}` : 'Chưa đăng nhập'}</p></div>
            <div className="flex gap-2"><Button size="sm" variant="secondary" icon={KeyRound} onClick={() => reset(u)}>Đặt lại mật khẩu</Button>
              {u.id !== me!.id && <Button size="sm" variant="secondary" icon={u.status === 'ACTIVE' ? UserX : UserCheck} onClick={() => toggle(u)}>{u.status === 'ACTIVE' ? 'Vô hiệu hóa' : 'Kích hoạt'}</Button>}</div></li>))}</ul>)}</Card>
      <Modal open={open} onClose={() => setOpen(false)} title="Thêm tài khoản nhân sự" footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Hủy</Button><Button loading={busy} onClick={create}>Tạo tài khoản</Button></>}>
        <div className="space-y-4">{error && <Notice tone="error">{error}</Notice>}
          <Field label="Họ và tên" required>{(id) => <Input id={id} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />}</Field>
          <Field label="Tên đăng nhập" required hint="3–32 ký tự: chữ thường, số, dấu chấm, gạch dưới hoặc gạch ngang.">{(id) => <Input id={id} autoCapitalize="none" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />}</Field>
          <Field label="Vai trò">{(id) => <Select id={id} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as 'TEACHER' | 'ADMIN' })}><option value="TEACHER">Giáo viên</option><option value="ADMIN">Quản trị viên</option></Select>}</Field></div>
      </Modal>
      <Modal open={!!secret} onClose={() => setSecret(null)} title="Mật khẩu ban đầu" footer={<Button onClick={() => setSecret(null)}>Đã lưu lại</Button>}>
        {secret && <div className="space-y-3"><Notice tone="warn">Mật khẩu chỉ hiển thị một lần. Người dùng sẽ phải đổi mật khẩu khi đăng nhập lần đầu.</Notice>
          <dl className="space-y-2 rounded-xl bg-slate-50 p-4 text-sm"><div className="flex justify-between"><dt className="text-muted">Tên đăng nhập</dt><dd className="font-mono font-semibold">{secret.username}</dd></div><div className="flex justify-between"><dt className="text-muted">Mật khẩu</dt><dd className="font-mono font-semibold">{secret.password}</dd></div></dl></div>}
      </Modal>
    </>
  );
}

const AUDIT_LABELS: Record<string, string> = {
  SETUP_ADMIN: 'Thiết lập quản trị viên', PASSWORD_CHANGED: 'Đổi mật khẩu', PASSWORD_RESET: 'Đặt lại mật khẩu', USER_CREATED: 'Tạo tài khoản nhân sự', USER_UPDATED: 'Cập nhật tài khoản',
  STUDENT_CREATED: 'Tạo học sinh', STUDENT_UPDATED: 'Cập nhật học sinh', STUDENTS_BULK_CREATED: 'Nhập học sinh hàng loạt', SUBJECT_CREATED: 'Thêm môn học', SUBJECT_UPDATED: 'Cập nhật môn học',
  PERIOD_CREATED: 'Tạo đợt phúc khảo', PERIOD_UPDATED: 'Cập nhật đợt phúc khảo', PERIOD_STATUS: 'Đổi trạng thái đợt', PERIOD_DELETED: 'Xóa đợt', PERIOD_QR_SET: 'Cập nhật ảnh QR',
  REQUEST_VERIFY: 'Xác nhận thanh toán', REQUEST_REQUEST_UPDATE: 'Yêu cầu bổ sung', REQUEST_REJECT: 'Từ chối yêu cầu', REQUEST_REOPEN: 'Mở lại yêu cầu', PROOF_VIEWED: 'Xem ảnh minh chứng', PROOF_DOWNLOADED: 'Tải ảnh minh chứng',
};

export function AuditPage() {
  const [page, setPage] = useState(1);
  const list = useAsync(() => api.get<Page<{ id: string; action: string; entityType: string; createdAt: string; actorName: string | null; actorUsername: string | null }>>(`/audit-logs${qs({ page, pageSize: 25 })}`), [page]);
  return (
    <>
      <PageHeader title="Nhật ký hoạt động" description="Các thao tác quan trọng của giáo viên và quản trị viên." />
      <Card>{list.loading && !list.data ? <TableSkeleton /> : list.error ? <ErrorState message={list.error} onRetry={list.reload} /> : !list.data?.items.length ? <EmptyState icon={ScrollText} title="Chưa có hoạt động nào" /> : (<>
        <ul className="divide-y divide-line">{list.data.items.map((l) => (
          <li key={l.id} className="flex items-start gap-3 px-4 py-3"><div className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600"><ShieldCheck className="size-4" /></div>
            <div className="min-w-0"><p className="font-medium text-navy-900">{AUDIT_LABELS[l.action] ?? l.action}</p><p className="text-xs text-muted">{l.actorName ?? 'Hệ thống'} {l.actorUsername ? `(${l.actorUsername})` : ''} · {formatVnDateTime(l.createdAt)}</p></div></li>))}</ul>
        <Pagination page={page} pageSize={25} total={list.data.total} onPage={setPage} /></>)}</Card>
    </>
  );
}
