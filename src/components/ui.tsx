import {
  createContext, forwardRef, useCallback, useContext, useEffect, useId, useRef, useState,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from 'react';
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, Info, Loader2, X, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { REQUEST_STATUS_LABELS, PERIOD_STATUS_LABELS, type PeriodStatus, type RequestStatus } from '../../shared/constants';

/* ---------- Button ---------- */
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
const variants: Record<Variant, string> = {
  primary: 'bg-gradient-to-b from-brand-500 to-brand-600 text-white shadow-sm hover:from-brand-600 hover:to-navy-700',
  secondary: 'bg-white text-navy-900 border border-line hover:bg-brand-50 hover:border-brand-100',
  ghost: 'text-navy-800 hover:bg-brand-50',
  danger: 'bg-red-600 text-white hover:bg-red-700',
  success: 'bg-emerald-600 text-white hover:bg-emerald-700',
};
interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant; size?: 'sm' | 'md'; loading?: boolean; icon?: LucideIcon;
}
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, icon: Icon, className, children, disabled, type = 'button', ...rest }, ref,
) {
  return (
    <button
      ref={ref} type={type} disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors duration-150 disabled:opacity-60',
        size === 'sm' ? 'min-h-9 px-3 text-sm' : 'min-h-11 px-4 text-sm', variants[variant], className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : Icon ? <Icon className="size-4" aria-hidden /> : null}
      {children}
    </button>
  );
});

/* ---------- Form controls ---------- */
const controlBase =
  'w-full min-h-11 rounded-xl border border-line bg-white px-3.5 text-[15px] text-ink placeholder:text-slate-400 transition-colors focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100 disabled:bg-slate-50 disabled:text-slate-500 aria-[invalid=true]:border-red-500';
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={cn(controlBase, className)} {...p} />;
});
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...p }, ref) {
  return <select ref={ref} className={cn(controlBase, 'pr-8', className)} {...p}>{children}</select>;
});
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...p }, ref) {
  return <textarea ref={ref} className={cn(controlBase, 'min-h-24 py-2.5', className)} {...p} />;
});

export function Field({ label, error, hint, children, required }: { label: string; error?: string; hint?: string; children: (id: string, invalid: boolean) => ReactNode; required?: boolean }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-navy-900">
        {label}{required && <span className="text-red-600"> *</span>}
      </label>
      {children(id, !!error)}
      {hint && !error && <p className="text-xs text-muted">{hint}</p>}
      {error && <p role="alert" className="flex items-center gap-1 text-xs font-medium text-red-600"><AlertCircle className="size-3.5" aria-hidden />{error}</p>}
    </div>
  );
}

/* ---------- Surfaces ---------- */
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cn('rounded-[var(--radius-card)] border border-line bg-white shadow-[var(--shadow-card)]', className)}>{children}</section>;
}
export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-navy-900">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
export function StatCard({ label, value, icon: Icon, tone = 'brand' }: { label: string; value: ReactNode; icon: LucideIcon; tone?: 'brand' | 'amber' | 'green' | 'red' | 'slate' }) {
  const tones = { brand: 'bg-brand-50 text-brand-600', amber: 'bg-amber-50 text-amber-600', green: 'bg-emerald-50 text-emerald-600', red: 'bg-red-50 text-red-600', slate: 'bg-slate-100 text-slate-600' };
  return (
    <Card className="flex items-center gap-4 p-4">
      <div className={cn('grid size-11 shrink-0 place-items-center rounded-xl', tones[tone])}><Icon className="size-5" aria-hidden /></div>
      <div className="min-w-0">
        <p className="truncate text-xs font-medium text-muted">{label}</p>
        <p className="text-2xl font-semibold tabular-nums text-navy-900">{value}</p>
      </div>
    </Card>
  );
}

/* ---------- Badges ---------- */
const statusTone: Record<RequestStatus, string> = {
  PENDING_VERIFICATION: 'bg-amber-50 text-amber-700 ring-amber-200',
  VERIFIED: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  NEEDS_UPDATE: 'bg-orange-50 text-orange-700 ring-orange-200',
  REJECTED: 'bg-red-50 text-red-700 ring-red-200',
};
export function Badge({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset', className)}>{children}</span>;
}
export function StatusBadge({ status }: { status: RequestStatus }) {
  return <Badge className={statusTone[status]}><span className="size-1.5 rounded-full bg-current" aria-hidden />{REQUEST_STATUS_LABELS[status]}</Badge>;
}
const periodTone: Record<PeriodStatus, string> = {
  DRAFT: 'bg-slate-100 text-slate-700 ring-slate-200',
  OPEN: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  CLOSED: 'bg-red-50 text-red-700 ring-red-200',
  COMPLETED: 'bg-brand-50 text-brand-600 ring-brand-100',
};
export function PeriodBadge({ status }: { status: PeriodStatus }) {
  return <Badge className={periodTone[status]}>{PERIOD_STATUS_LABELS[status]}</Badge>;
}

/* ---------- States ---------- */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('skeleton h-4 w-full', className)} />;
}
export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-3 p-4" role="status" aria-label="Đang tải">
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-10" />)}
    </div>
  );
}
export function EmptyState({ icon: Icon, title, description, action }: { icon: LucideIcon; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-brand-50 text-brand-600"><Icon className="size-6" aria-hidden /></div>
      <p className="font-medium text-navy-900">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center px-6 py-12 text-center">
      <div className="mb-3 grid size-12 place-items-center rounded-2xl bg-red-50 text-red-600"><AlertCircle className="size-6" aria-hidden /></div>
      <p className="font-medium text-navy-900">Không thể tải dữ liệu</p>
      <p className="mt-1 text-sm text-muted">{message}</p>
      {onRetry && <Button variant="secondary" size="sm" className="mt-4" onClick={onRetry}>Thử lại</Button>}
    </div>
  );
}
export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'success' | 'error'; children: ReactNode }) {
  const t = { info: 'bg-brand-50 text-navy-800 border-brand-100', warn: 'bg-amber-50 text-amber-900 border-amber-200', success: 'bg-emerald-50 text-emerald-900 border-emerald-200', error: 'bg-red-50 text-red-800 border-red-200' }[tone];
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'info' ? Info : AlertCircle;
  return <div role={tone === 'error' ? 'alert' : 'status'} className={cn('flex gap-3 rounded-xl border p-3.5 text-sm', t)}><Icon className="mt-0.5 size-4 shrink-0" aria-hidden /><div className="min-w-0">{children}</div></div>;
}

/* ---------- Modal (native <dialog>: focus trap, ESC, inert background) ---------- */
export function Modal({ open, onClose, title, description, children, footer, wide }: {
  open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      // 'close' also fires after a programmatic close(); only report user-initiated closes (ESC).
      onClose={() => { if (openRef.current) onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className={cn('m-auto max-h-[92dvh] w-[calc(100%-1.5rem)] overflow-hidden rounded-2xl bg-white p-0 text-ink shadow-2xl open:animate-fade-up', wide ? 'max-w-3xl' : 'max-w-lg')}
    >
      {open && (
        <div className="flex max-h-[92dvh] flex-col">
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div>
              <h2 className="text-lg font-semibold text-navy-900">{title}</h2>
              {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
            </div>
            <button type="button" onClick={onClose} aria-label="Đóng" className="grid size-9 place-items-center rounded-lg text-muted hover:bg-slate-100"><X className="size-5" aria-hidden /></button>
          </div>
          <div className="overflow-y-auto px-5 py-4">{children}</div>
          {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line bg-slate-50/60 px-5 py-3">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Xác nhận', danger, loading, onConfirm, onClose }: {
  open: boolean; title: string; message: ReactNode; confirmLabel?: string; danger?: boolean; loading?: boolean; onConfirm: () => void; onClose: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button variant={danger ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>{confirmLabel}</Button></>}>
      <p className="text-sm text-slate-700">{message}</p>
    </Modal>
  );
}

/* ---------- Pagination ---------- */
export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm text-muted sm:flex-row">
      <span>Hiển thị {from}–{to} / {total}</span>
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" icon={ChevronLeft} disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Trang trước" />
        <span className="min-w-20 text-center tabular-nums">Trang {page}/{pages}</span>
        <Button variant="secondary" size="sm" icon={ChevronRight} disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Trang sau" />
      </div>
    </div>
  );
}

/* ---------- Toasts ---------- */
interface Toast { id: number; tone: 'success' | 'error' | 'info'; text: string }
const ToastCtx = createContext<(tone: Toast['tone'], text: string) => void>(() => {});
export const useToast = () => {
  const push = useContext(ToastCtx);
  return { success: (t: string) => push('success', t), error: (t: string) => push('error', t), info: (t: string) => push('info', t) };
};
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((tone: Toast['tone'], text: string) => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s, { id, tone, text }]);
    setTimeout(() => setItems((s) => s.filter((t) => t.id !== id)), 5000);
  }, []);
  const box = useRef<HTMLDivElement>(null);
  // A manual popover lives in the top layer, so toasts stay visible above open <dialog> modals.
  useEffect(() => {
    const el = box.current;
    if (!el || typeof el.showPopover !== 'function') return;
    try {
      if (el.matches(':popover-open')) el.hidePopover();
      if (items.length) el.showPopover();
    } catch { /* unsupported browser: falls back to the fixed position */ }
  }, [items]);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div ref={box} popover="manual" aria-live="polite" className="pointer-events-none fixed inset-auto inset-x-3 bottom-3 z-[100] m-0 flex flex-col items-center gap-2 overflow-visible border-0 bg-transparent p-0 sm:left-auto sm:right-4 sm:items-end [&:not(:popover-open)]:hidden">
        {items.map((t) => (
          <div key={t.id} className={cn('pointer-events-auto flex max-w-sm animate-fade-up items-start gap-2.5 rounded-xl px-4 py-3 text-sm text-white shadow-xl', t.tone === 'success' ? 'bg-emerald-700' : t.tone === 'error' ? 'bg-red-700' : 'bg-navy-900')}>
            {t.tone === 'success' ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden /> : <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- Secure image (fetched with cookies, shown as blob) ---------- */
export function useBlobUrl(url: string | null) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!url) return;
    let revoked = false;
    let objectUrl: string | null = null;
    setSrc(null); setFailed(false);
    fetch(url, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error('x'))))
      .then((b) => { if (!revoked) { objectUrl = URL.createObjectURL(b); setSrc(objectUrl); } })
      .catch(() => { if (!revoked) setFailed(true); });
    return () => { revoked = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [url]);
  return { src, failed };
}
