import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, ShieldCheck } from 'lucide-react';
import type { z } from 'zod';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Button, Card, Field, Input, Notice, PageHeader, useToast } from '@/components/ui';
import { changePasswordSchema, loginSchema, setupSchema } from '../../shared/schemas';

function PasswordInput({ id, invalid, ...rest }: { id: string; invalid: boolean } & React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input id={id} aria-invalid={invalid} type={show ? 'text' : 'password'} className="pr-12" {...rest} />
      <button type="button" aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} onClick={() => setShow((s) => !s)}
        className="absolute right-1 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-muted hover:bg-slate-100">
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-navy-700 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="absolute -right-24 -top-24 size-96 rounded-full bg-brand-500/20 blur-3xl" />
        <div aria-hidden className="absolute -bottom-32 -left-16 size-96 rounded-full bg-sky-400/10 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <div className="grid size-11 place-items-center rounded-xl bg-white/10 ring-1 ring-white/20"><ShieldCheck className="size-5 text-sky-200" /></div>
          <div className="leading-tight"><p className="font-semibold">Trường THPT Lương Ngọc Quyến</p><p className="text-sm text-sky-200/80">Lớp 12A4</p></div>
        </div>
        <div className="relative max-w-md">
          <h2 className="text-4xl font-semibold leading-tight tracking-tight">Đăng ký phúc khảo trực tuyến</h2>
          <p className="mt-4 text-sky-100/80">Nộp yêu cầu, tải minh chứng thanh toán và theo dõi trạng thái xác minh ngay trên một nền tảng duy nhất.</p>
        </div>
        <p className="relative text-xs text-sky-200/60">© Lớp 12A4 · THPT Lương Ngọc Quyến</p>
      </div>
      <div className="flex items-center justify-center bg-canvas px-4 py-10">
        <div className="w-full max-w-md">
          <div className="mb-6 lg:hidden flex items-center gap-2 text-navy-900"><ShieldCheck className="size-6 text-brand-600" /><span className="font-semibold">Phúc khảo 12A4</span></div>
          <h1 className="text-2xl font-semibold tracking-tight text-navy-900">{title}</h1>
          <p className="mt-1 text-sm text-muted">{subtitle}</p>
          <Card className="mt-6 p-6">{children}</Card>
        </div>
      </div>
    </div>
  );
}

type LoginForm = z.infer<typeof loginSchema>;
export function LoginPage() {
  const { user, login } = useAuth();
  const nav = useNavigate();
  const [error, setError] = useState('');
  const [needsSetup, setNeedsSetup] = useState(false);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginForm>({ resolver: zodResolver(loginSchema) });
  useEffect(() => { api.get<{ needsSetup: boolean }>('/setup/status').then((r) => setNeedsSetup(r.needsSetup)).catch(() => {}); }, []);
  if (user) return <Navigate to="/" replace />;
  return (
    <AuthLayout title="Đăng nhập" subtitle="Sử dụng tài khoản do giáo viên chủ nhiệm cấp.">
      <form className="space-y-4" noValidate onSubmit={handleSubmit(async (v) => {
        setError('');
        try { await login(v.username, v.password); nav('/', { replace: true }); }
        catch (e) { setError(e instanceof ApiError ? e.message : 'Đăng nhập thất bại.'); }
      })}>
        {error && <Notice tone="error">{error}</Notice>}
        <Field label="Tên đăng nhập" error={errors.username?.message}>{(id, inv) => <Input id={id} aria-invalid={inv} autoComplete="username" autoCapitalize="none" {...register('username')} />}</Field>
        <Field label="Mật khẩu" error={errors.password?.message}>{(id, inv) => <PasswordInput id={id} invalid={inv} autoComplete="current-password" {...register('password')} />}</Field>
        <Button type="submit" className="w-full" loading={isSubmitting}>Đăng nhập</Button>
      </form>
      {needsSetup && <p className="mt-5 text-center text-sm text-muted">Hệ thống chưa có quản trị viên. <Link className="font-medium text-brand-600 hover:underline" to="/setup">Thiết lập ngay</Link></p>}
    </AuthLayout>
  );
}

type SetupForm = z.infer<typeof setupSchema>;
export function SetupPage() {
  const nav = useNavigate();
  const toast = useToast();
  const [state, setState] = useState<'loading' | 'needed' | 'done'>('loading');
  const [error, setError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<SetupForm>({ resolver: zodResolver(setupSchema) });
  useEffect(() => { api.get<{ needsSetup: boolean }>('/setup/status').then((r) => setState(r.needsSetup ? 'needed' : 'done')).catch(() => setState('done')); }, []);
  if (state === 'done') return <Navigate to="/login" replace />;
  return (
    <AuthLayout title="Thiết lập quản trị viên" subtitle="Chỉ thực hiện một lần. Cần mã thiết lập (SETUP_TOKEN) do người triển khai cấu hình trên Cloudflare.">
      <form className="space-y-4" noValidate onSubmit={handleSubmit(async (v) => {
        setError('');
        try { await api.post('/setup', v); toast.success('Đã tạo quản trị viên. Hãy đăng nhập.'); nav('/login', { replace: true }); }
        catch (e) { setError(e instanceof ApiError ? e.message : 'Không thể thiết lập.'); }
      })}>
        {error && <Notice tone="error">{error}</Notice>}
        <Field label="Mã thiết lập" error={errors.setupToken?.message}>{(id, inv) => <PasswordInput id={id} invalid={inv} autoComplete="off" {...register('setupToken')} />}</Field>
        <Field label="Họ và tên" error={errors.fullName?.message}>{(id, inv) => <Input id={id} aria-invalid={inv} {...register('fullName')} />}</Field>
        <Field label="Tên đăng nhập" error={errors.username?.message}>{(id, inv) => <Input id={id} aria-invalid={inv} autoCapitalize="none" autoComplete="username" {...register('username')} />}</Field>
        <Field label="Mật khẩu" hint="Tối thiểu 8 ký tự, gồm chữ và số." error={errors.password?.message}>{(id, inv) => <PasswordInput id={id} invalid={inv} autoComplete="new-password" {...register('password')} />}</Field>
        <Button type="submit" className="w-full" loading={isSubmitting}>Tạo quản trị viên</Button>
      </form>
    </AuthLayout>
  );
}

type PwForm = z.infer<typeof changePasswordSchema>;
export function AccountPage() {
  const { user, refresh, logout } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [error, setError] = useState('');
  const { register, handleSubmit, reset, setError: setFieldError, formState: { errors, isSubmitting } } = useForm<PwForm>({ resolver: zodResolver(changePasswordSchema) });
  const forced = user!.mustChangePassword;
  return (
    <div className="mx-auto max-w-lg">
      <PageHeader title="Đổi mật khẩu" description={forced ? 'Đây là lần đăng nhập đầu tiên. Vui lòng đặt mật khẩu mới để tiếp tục.' : 'Sau khi đổi, các thiết bị khác sẽ bị đăng xuất.'} />
      <Card className="p-6">
        <form className="space-y-4" noValidate onSubmit={handleSubmit(async (v) => {
          setError('');
          try {
            await api.post('/auth/change-password', v);
            toast.success('Đã đổi mật khẩu.');
            reset();
            await refresh();
            nav('/', { replace: true });
          } catch (e) {
            if (e instanceof ApiError && e.fields?.currentPassword) setFieldError('currentPassword', { message: e.fields.currentPassword });
            else setError(e instanceof ApiError ? e.message : 'Không thể đổi mật khẩu.');
          }
        })}>
          {error && <Notice tone="error">{error}</Notice>}
          <Field label="Mật khẩu hiện tại" error={errors.currentPassword?.message}>{(id, inv) => <PasswordInput id={id} invalid={inv} autoComplete="current-password" {...register('currentPassword')} />}</Field>
          <Field label="Mật khẩu mới" hint="Tối thiểu 8 ký tự, gồm chữ và số." error={errors.newPassword?.message}>{(id, inv) => <PasswordInput id={id} invalid={inv} autoComplete="new-password" {...register('newPassword')} />}</Field>
          <Field label="Nhập lại mật khẩu mới" error={errors.confirmPassword?.message}>{(id, inv) => <PasswordInput id={id} invalid={inv} autoComplete="new-password" {...register('confirmPassword')} />}</Field>
          <div className="flex gap-2">
            <Button type="submit" loading={isSubmitting}>Lưu mật khẩu</Button>
            {forced && <Button variant="ghost" onClick={() => void logout()}>Đăng xuất</Button>}
          </div>
        </form>
      </Card>
    </div>
  );
}
