import {
  Calendar,
  CheckCircle2,
  CheckSquare,
  Circle,
  Paperclip,
  Pencil,
  Repeat,
  Square,
  Tag,
  Trash2,
} from 'lucide-react';
import { Modal, PriorityBadge, StatusBadge } from '../ui/Common';

export default function TaskDetailModal({
  task,
  open,
  onClose,
  onEdit,
  onDelete,
  onToggleComplete,
  onToggleSubtask,
}) {
  if (!task) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={task.title}
      subtitle={task.category?.name || task.categoryName || 'Personal Task'}
    >
      <div className="space-y-5">
        {/* Status & Priority Badges */}
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={task.status} />
          <PriorityBadge priority={task.priority} />
          {task.isRecurring && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-accent-soft text-accent text-[11px] font-semibold border border-accent/30">
              <Repeat className="w-3 h-3" /> Repeats {task.recurrence?.frequency}
            </span>
          )}
        </div>

        {/* Description */}
        {task.description ? (
          <div className="p-4 rounded-xl bg-elevated border border-line text-sm text-ink leading-relaxed whitespace-pre-wrap">
            {task.description}
          </div>
        ) : (
          <p className="text-xs text-muted italic">No description provided.</p>
        )}

        {/* Dates */}
        {(task.startDate || task.dueDate || task.deadline) && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {task.startDate && (
              <div className="p-3 rounded-xl bg-elevated border border-line">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted flex items-center gap-1">
                  <Calendar className="w-3 h-3" /> Start
                </p>
                <p className="text-xs font-medium text-ink mt-1">
                  {new Date(task.startDate).toLocaleString()}
                </p>
              </div>
            )}
            {task.dueDate && (
              <div className="p-3 rounded-xl bg-elevated border border-line">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted flex items-center gap-1">
                  <Calendar className="w-3 h-3" /> Due
                </p>
                <p className="text-xs font-medium text-ink mt-1">
                  {new Date(task.dueDate).toLocaleString()}
                </p>
              </div>
            )}
            {task.deadline && (
              <div className="p-3 rounded-xl bg-warning-soft/50 border border-warning/25">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-warning flex items-center gap-1">
                  <Calendar className="w-3 h-3" /> Deadline
                </p>
                <p className="text-xs font-medium text-ink mt-1">
                  {new Date(task.deadline).toLocaleString()}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Subtasks */}
        {task.subtasks?.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-muted uppercase tracking-wider">
              <span>Checklist</span>
              <span className="tabular-nums text-primary">{task.completionPercentage || 0}%</span>
            </div>
            <div className="space-y-1.5">
              {task.subtasks.map((st) => (
                <button
                  key={st._id}
                  type="button"
                  onClick={() => onToggleSubtask?.(task, st)}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl bg-elevated border border-line hover:border-primary/40 text-left text-sm transition-colors"
                >
                  {st.isCompleted ? (
                    <CheckSquare className="w-4 h-4 text-primary shrink-0" />
                  ) : (
                    <Square className="w-4 h-4 text-muted shrink-0" />
                  )}
                  <span className={st.isCompleted ? 'line-through text-muted' : 'text-ink'}>
                    {st.title}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Tags */}
        {task.tags?.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {task.tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-subtle text-muted text-xs font-medium"
              >
                <Tag className="w-3 h-3 text-primary" /> {tag}
              </span>
            ))}
          </div>
        )}

        {/* Attachments */}
        {task.attachments?.length > 0 && (
          <div className="space-y-1.5">
            <p className="tf-label mb-1">Attachments</p>
            <div className="flex flex-wrap gap-2">
              {task.attachments.map((att) => (
                <a
                  key={att._id}
                  href={att.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-xl bg-primary-soft text-primary font-medium hover:underline"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  {att.originalName}
                </a>
              ))}
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-line">
          <button
            type="button"
            onClick={() => onToggleComplete?.(task._id)}
            className="tf-btn-secondary text-xs"
          >
            {task.status === 'completed' ? (
              <>
                <Circle className="w-4 h-4" /> Mark Incomplete
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4 text-primary" /> Mark Complete
              </>
            )}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onDelete?.(task._id)}
              className="tf-btn-ghost text-xs text-warning hover:bg-warning-soft"
            >
              <Trash2 className="w-4 h-4" /> Delete
            </button>
            <button
              type="button"
              onClick={() => onEdit?.(task)}
              className="tf-btn-primary text-xs"
            >
              <Pencil className="w-3.5 h-3.5" /> Edit Task
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
