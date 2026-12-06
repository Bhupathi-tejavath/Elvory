import { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (message, type = 'info', duration = 3500, action = null) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, message, type, action }]);
      if (duration > 0) {
        setTimeout(() => removeToast(id), duration);
      }
    },
    [removeToast]
  );

  const toast = {
    success: (msg, opts) => addToast(msg, 'success', opts?.duration ?? 3500, opts?.action || null),
    error: (msg, opts) => addToast(msg, 'error', opts?.duration ?? 4500, opts?.action || null),
    info: (msg, opts) => addToast(msg, 'info', opts?.duration ?? 3500, opts?.action || null),
  };

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-20 lg:bottom-5 right-3 sm:right-5 z-[60] flex flex-col gap-2 max-w-[calc(100vw-1.5rem)] sm:max-w-sm w-full pointer-events-none"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-2xl shadow-lift border text-sm font-medium transition-all duration-200 bg-card text-ink ${
              t.type === 'success'
                ? 'border-primary/40'
                : t.type === 'error'
                ? 'border-warning/50'
                : 'border-line'
            }`}
          >
            {t.type === 'success' && (
              <span className="w-7 h-7 rounded-xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </span>
            )}
            {t.type === 'error' && (
              <span className="w-7 h-7 rounded-xl bg-warning-soft text-warning flex items-center justify-center shrink-0">
                <AlertCircle className="w-4 h-4" />
              </span>
            )}
            {t.type === 'info' && (
              <span className="w-7 h-7 rounded-xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
                <Info className="w-4 h-4" />
              </span>
            )}
            <span className="flex-1 min-w-0 break-words text-[13px] leading-snug">{t.message}</span>
            {t.action && (
              <button
                type="button"
                onClick={() => {
                  t.action.onClick?.();
                  removeToast(t.id);
                }}
                className="px-2.5 py-1 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary-hover transition-colors shrink-0"
              >
                {t.action.label}
              </button>
            )}
            <button
              type="button"
              onClick={() => removeToast(t.id)}
              aria-label="Dismiss notification"
              className="p-1 rounded-lg text-muted hover:text-ink hover:bg-subtle transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
