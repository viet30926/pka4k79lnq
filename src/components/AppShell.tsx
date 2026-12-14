import { Suspense, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  BookOpen, CalendarRange, ClipboardCheck, FileSpreadsheet, FlaskConical, GraduationCap, KeyRound, LayoutDashboard, LogOut, Menu, ScrollText,
  ShieldCheck, UserCog, X, FilePlus2, ListChecks, type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { ROLE_LABELS, type Role } from '../../shared/constants';
import { Skeleton, useToast } from './ui';

interface NavItem { to: string; label: string; icon: LucideIcon; end?: boolean }
const NAV: Record<Role, { title?: string; items: NavItem[] }[]> = {
  STUDENT: [{ items: [
    { to: '/', label: 'Tổng quan', icon: LayoutDashboard, end: true },
    { to: '/register', label: 'Đăng ký phúc khảo', icon: FilePlus2 },
    { to: '/my-requests', label: 'Yêu cầu của tôi', icon: ListChecks },
  ] }],
  TEACHER: [{ items: [
    { to: '/', label: 'Tổng quan', icon: LayoutDashboard, end: true },
    { to: '/requests', label: 'Xác minh đăng ký', icon: ClipboardCheck },
    { to: '/periods', label: 'Đợt phúc khảo', icon: CalendarRange },
    { to: '/students', label: 'Học sinh', icon: GraduationCap },
    { to: '/subjects', label: 'Môn học', icon: BookOpen },
    { to: '/export', label: 'Xuất Excel', icon: FileSpreadsheet },
  ] }],
  ADMIN: [],
};
NAV.ADMIN = [
  ...NAV.TEACHER,
  { title: 'Quản trị', items: [
    { to: '/users', label: 'Tài khoản nhân sự', icon: UserCog },
    { to: '/audit', label: 'Nhật ký hoạt động', icon: ScrollText },
    { to: '/system-test', label: 'Kiểm thử hệ thống', icon: FlaskConical },
  ] },
];

function Brand() {
  return (
    <div className="flex items-center gap-3">
      <div className="grid size-10 place-items-center rounded-xl bg-white/10 ring-1 ring-white/20"><ShieldCheck className="size-5 text-sky-200" aria-hidden /></div>
      <div className="leading-tight">
        <p className="text-[15px] font-semibold text-white">Phúc khảo 12A4</p>
        <p className="text-xs text-sky-200/80">THPT Lương Ngọc Quyến</p>
      </div>
    </div>
  );
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useAuth();
  const groups = NAV[user!.role];
  return (
    <nav aria-label="Điều hướng chính" className="space-y-6">
      {groups.map((g, i) => (
        <div key={i}>
          {g.title && <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-sky-200/60">{g.title}</p>}
          <ul className="space-y-1">
            {g.items.map((item) => (
              <li key={item.to}>
                <NavLink to={item.to} end={item.end} onClick={onNavigate}
                  className={({ isActive }) => cn('flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors',
                    isActive ? 'bg-white/12 text-white shadow-inner ring-1 ring-white/15' : 'text-sky-100/80 hover:bg-white/8 hover:text-white')}>
                  <item.icon className="size-[18px]" aria-hidden />{item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function AppShell() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const sidebar = 'bg-gradient-to-b from-navy-950 via-navy-900 to-navy-800';
  return (
    <div className="min-h-dvh lg:pl-64">
      <aside className={cn('fixed inset-y-0 left-0 z-30 hidden w-64 flex-col p-4 lg:flex', sidebar)}>
        <div className="px-2 py-3"><Brand /></div>
        <div className="mt-6 flex-1 overflow-y-auto"><NavList /></div>
        <p className="px-3 text-[11px] text-sky-200/50">Lớp 12A4 · Hệ thống nội bộ</p>
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button aria-label="Đóng menu" className="absolute inset-0 bg-navy-950/60" onClick={() => setOpen(false)} />
          <div className={cn('absolute inset-y-0 left-0 flex w-72 max-w-[85%] animate-fade-up flex-col p-4', sidebar)}>
            <div className="flex items-center justify-between px-2 py-3">
              <Brand />
              <button aria-label="Đóng" onClick={() => setOpen(false)} className="grid size-10 place-items-center rounded-lg text-white hover:bg-white/10"><X className="size-5" /></button>
            </div>
            <div className="mt-4 flex-1 overflow-y-auto"><NavList onNavigate={() => setOpen(false)} /></div>
          </div>
        </div>
      )}

      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-white/85 px-4 backdrop-blur lg:px-8">
        <button aria-label="Mở menu" onClick={() => setOpen(true)} className="grid size-11 place-items-center rounded-xl text-navy-900 hover:bg-brand-50 lg:hidden"><Menu className="size-5" /></button>
        <div className="min-w-0 flex-1" />
        <div className="hidden text-right leading-tight sm:block">
          <p className="max-w-52 truncate text-sm font-medium text-navy-900">{user!.fullName}</p>
          <p className="text-xs text-muted">{ROLE_LABELS[user!.role]}</p>
        </div>
        <NavLink to="/account" aria-label="Đổi mật khẩu" title="Đổi mật khẩu" className="grid size-11 place-items-center rounded-xl text-navy-800 hover:bg-brand-50"><KeyRound className="size-[18px]" /></NavLink>
        <button aria-label="Đăng xuất" title="Đăng xuất" onClick={async () => { await logout(); toast.info('Bạn đã đăng xuất.'); }}
          className="grid size-11 place-items-center rounded-xl text-navy-800 hover:bg-brand-50"><LogOut className="size-[18px]" /></button>
      </header>

      <main key={loc.pathname} className="mx-auto max-w-7xl animate-fade-up px-4 py-6 lg:px-8"><Suspense fallback={<div role="status" aria-label="Đang tải" className="space-y-4"><Skeleton className="h-10 w-64" /><Skeleton className="h-64" /></div>}><Outlet /></Suspense></main>
    </div>
  );
}
