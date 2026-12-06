import { CheckCircle2, Circle, Clock, Calendar, Activity, X } from 'lucide-react';
import { PriorityBadge } from '../ui/Common';

export default function DayActivityPanel({ detail, loading, onClose }) {
  if (!detail && !loading) return null;

  return (
    <div className="tf-card p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3 border-b border-line pb-3.5 mb-5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
            <Calendar className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display font-bold text-ink truncate">
              Day Activity — {detail?.date || 'Loading...'}
            </h3>
            {detail && (
              <p className="text-xs text-muted mt-0.5 tabular-nums">
                {detail.completedCount} completed / {detail.totalTasks} total (
                <span className="font-semibold text-primary">{detail.completionPercentage}%</span>)
              </p>
            )}
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close day activity panel"
            className="p-2 rounded-xl text-muted hover:text-ink hover:bg-subtle transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {loading ? (
        <p className="text-sm text-muted py-6 text-center">Loading day details...</p>
      ) : detail ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Completed Tasks */}
          <div>
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-primary mb-3 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" /> Completed ({detail.completedTasks.length})
            </h4>
            {detail.completedTasks.length === 0 ? (
              <p className="text-xs text-muted py-2">No tasks completed on this day.</p>
            ) : (
              <div className="space-y-2">
                {detail.completedTasks.map((t) => (
                  <div
                    key={t._id}
                    className="p-3 rounded-xl bg-primary-soft/60 border border-primary/20 text-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-ink line-through decoration-primary/60 min-w-0 truncate">
                        {t.title}
                      </span>
                      <PriorityBadge priority={t.priority} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Pending Tasks */}
          <div>
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-accent mb-3 flex items-center gap-1.5">
              <Circle className="w-4 h-4" /> Pending ({detail.pendingTasks.length})
            </h4>
            {detail.pendingTasks.length === 0 ? (
              <p className="text-xs text-muted py-2">No pending tasks scheduled for this day.</p>
            ) : (
              <div className="space-y-2">
                {detail.pendingTasks.map((t) => (
                  <div
                    key={t._id}
                    className="p-3 rounded-xl bg-elevated border border-line text-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-ink min-w-0 truncate">{t.title}</span>
                      <PriorityBadge priority={t.priority} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Activity Feed */}
          <div>
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted mb-3 flex items-center gap-1.5">
              <Activity className="w-4 h-4" /> Activities ({detail.activities.length})
            </h4>
            {detail.activities.length === 0 ? (
              <p className="text-xs text-muted py-2">No logged events for this day.</p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {detail.activities.map((a) => (
                  <div
                    key={a._id}
                    className="p-3 rounded-xl bg-elevated border border-line text-xs"
                  >
                    <p className="text-ink leading-relaxed">{a.description}</p>
                    <span className="inline-flex items-center gap-1 text-[11px] text-muted mt-1.5">
                      <Clock className="w-3 h-3" />
                      {new Date(a.occurredAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
