import { useEffect } from 'react';
import { AlertTriangle, Loader2, RefreshCw, X } from 'lucide-react';

export function BrandMark({ size = 'md' }) {
  const dims =
    size === 'sm'
      ? 'w-7 h-7 rounded-lg'
      : size === 'lg'
      ? 'w-10 h-10 rounded-xl'
      : 'w-8 h-8 rounded-xl';
  const iconDims =
    size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-6 h-6' : 'w-[18px] h-[18px]';
  return (
    <div
      className={`${dims} bg-gradient-to-br from-[#24262B] via-[#141518] to-[#0A0A0C] text-[#D97D48] flex items-center justify-center shadow-soft shrink-0 ring-1 ring-[#D97D48]/35`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" fill="none" className={iconDims}>
        <path
          d="M7 6.5H16.5M7 6.5V17.5M7 12H13.5M7 17.5H16.5"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="17" cy="12" r="1.8" fill="#F2A365" />
      </svg>
    </div>
  );
}

export function LoadingSpinner({ label = 'Loading...', fullScreen = false }) {
  const wrapper = fullScreen
    ? 'min-h-screen flex flex-col items-center justify-center bg-main px-4'
    : 'py-12 flex flex-col items-center justify-center px-4';
  return (
    <div className={wrapper} role="status" aria-live="polite">
      <div className="w-10 h-10 rounded-2xl bg-primary-soft flex items-center justify-center">
        <Loader2 className="w-5 h-5 animate-spin text-primary" />
      </div>
      {label && <p className="mt-3 text-sm text-muted font-medium text-center">{label}</p>}
    </div>
  );
}

export function Skeleton({ className = '' }) {
  return <div className={`animate-pulse rounded-xl bg-subtle/90 ${className}`} aria-hidden="true" />;
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard">
      <div className="tf-card p-6 sm:p-8 space-y-4">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-8 w-72 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="tf-card p-4 space-y-3">
            <Skeleton className="h-3.5 w-20" />
            <Skeleton className="h-7 w-14" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 tf-card p-6 space-y-4">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-36 w-full" />
        </div>
        <div className="tf-card p-6 space-y-4">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-36 w-full" />
        </div>
      </div>
    </div>
  );
}

export function ListSkeleton({ rows = 4 }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading list">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="tf-card p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <Skeleton className="w-5 h-5 rounded-full shrink-0" />
            <div className="space-y-2 flex-1 min-w-0">
              <Skeleton className="h-4 w-2/3 max-w-xs" />
              <Skeleton className="h-3 w-1/2 max-w-[180px]" />
            </div>
          </div>
          <Skeleton className="h-6 w-16 rounded-lg shrink-0" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-5 border border-dashed border-line rounded-2xl bg-elevated/70">
      {Icon && (
        <div className="w-12 h-12 rounded-2xl bg-primary-soft text-primary flex items-center justify-center mb-3.5">
          <Icon className="w-5 h-5" />
        </div>
      )}
      <h3 className="text-base font-semibold text-ink">{title}</h3>
      {description && <p className="mt-1.5 text-sm text-muted max-w-md leading-relaxed">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  description = 'We could not load this section right now. Please try again.',
  onRetry,
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center text-center py-10 px-5 border border-warning/30 rounded-2xl bg-warning-soft/40"
    >
      <div className="w-11 h-11 rounded-2xl bg-warning-soft text-warning flex items-center justify-center mb-3">
        <AlertTriangle className="w-5 h-5" />
      </div>
      <h3 className="text-base font-semibold text-ink">{title}</h3>
      <p className="mt-1 text-sm text-muted max-w-md">{description}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-4 tf-btn-secondary text-xs">
          <RefreshCw className="w-3.5 h-3.5" /> Try Again
        </button>
      )}
    </div>
  );
}

const PRIORITY_STYLES = {
  low: 'bg-subtle text-muted border-line',
  medium: 'bg-primary-soft text-primary border-primary/25',
  high: 'bg-accent-soft text-accent border-accent/30',
  critical: 'bg-warning-soft text-warning border-warning/30',
};

const PRIORITY_DOTS = {
  low: 'bg-muted',
  medium: 'bg-primary',
  high: 'bg-accent',
  critical: 'bg-warning',
};

export function PriorityBadge({ priority = 'medium' }) {
  const key = PRIORITY_STYLES[priority] ? priority : 'medium';
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold capitalize border shrink-0 ${PRIORITY_STYLES[key]}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${PRIORITY_DOTS[key]}`} aria-hidden="true" />
      {priority}
    </span>
  );
}

const STATUS_STYLES = {
  todo: 'bg-subtle text-muted border-line',
  in_progress: 'bg-primary-soft text-primary border-primary/25',
  completed: 'bg-secondary-soft text-secondary border-secondary/30',
};

const STATUS_LABELS = {
  todo: 'To Do',
  in_progress: 'In Progress',
  completed: 'Completed',
};

export function StatusBadge({ status = 'todo' }) {
  const key = STATUS_STYLES[status] ? status : 'todo';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${STATUS_STYLES[key]}`}
    >
      {STATUS_LABELS[status] || status}
    </span>
  );
}

export function Avatar({ name = 'User', size = 'md', color }) {
  const dims =
    size === 'xs'
      ? 'w-6 h-6 text-[10px]'
      : size === 'sm'
      ? 'w-7 h-7 text-xs'
      : size === 'lg'
      ? 'w-11 h-11 text-base'
      : 'w-9 h-9 text-sm';

  return (
    <div
      className={`${dims} rounded-full flex items-center justify-center font-semibold shrink-0 ring-2 ring-card ${
        color ? 'text-white' : 'bg-primary text-primary-foreground'
      }`}
      style={color ? { backgroundColor: color } : undefined}
      title={name}
    >
      {(name || 'U').charAt(0).toUpperCase()}
    </div>
  );
}

export function AvatarGroup({ users = [], max = 4 }) {
  const visible = users.slice(0, max);
  const extra = users.length - visible.length;
  if (!users.length) return null;
  return (
    <div className="flex items-center -space-x-2">
      {visible.map((u, idx) => (
        <Avatar key={u._id || idx} name={u.name || u.username || 'Member'} size="sm" />
      ))}
      {extra > 0 && (
        <span className="w-7 h-7 rounded-full bg-subtle border border-line text-[11px] font-semibold text-muted flex items-center justify-center ring-2 ring-card">
          +{extra}
        </span>
      )}
    </div>
  );
}

export function Modal({ open, onClose, title, subtitle, children, maxWidth = 'max-w-2xl' }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#090A0F]/65 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        className={`animate-modal-in relative z-10 w-full ${maxWidth} bg-card border border-line rounded-t-3xl sm:rounded-2xl shadow-lift max-h-[92vh] sm:max-h-[90vh] flex flex-col overflow-hidden`}
      >
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-line bg-elevated/60">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-ink truncate">{title}</h2>
            {subtitle && <p className="text-xs text-muted mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-2 rounded-xl text-muted hover:text-ink hover:bg-subtle transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 sm:p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
