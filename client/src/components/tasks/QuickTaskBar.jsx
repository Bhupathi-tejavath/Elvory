import { useState } from 'react';
import { Plus, Calendar, Flag, SlidersHorizontal, Loader2, Folder } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';

const PRIORITIES = [
  { key: 'low', label: 'Low', dot: 'bg-muted', pill: 'text-muted bg-subtle border-line' },
  { key: 'medium', label: 'Medium', dot: 'bg-primary', pill: 'text-primary bg-primary-soft border-primary/25' },
  { key: 'high', label: 'High', dot: 'bg-accent', pill: 'text-accent bg-accent-soft border-accent/30' },
  { key: 'critical', label: 'Critical', dot: 'bg-warning', pill: 'text-warning bg-warning-soft border-warning/30' },
];

export function buildQuickDueIso(preset) {
  if (!preset) return '';
  const now = new Date();
  if (preset === 'today') {
    now.setHours(18, 0, 0, 0);
    return now.toISOString();
  }
  if (preset === 'tomorrow') {
    now.setDate(now.getDate() + 1);
    now.setHours(18, 0, 0, 0);
    return now.toISOString();
  }
  if (preset === 'next_week') {
    now.setDate(now.getDate() + 7);
    now.setHours(18, 0, 0, 0);
    return now.toISOString();
  }
  return '';
}

export default function QuickTaskBar({
  scope = 'personal',
  groupId = null,
  categories = [],
  defaultDatePreset = '',
  placeholder = 'Add a task quickly… press Enter to save',
  onCreated,
  onOpenDetailed,
}) {
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [datePreset, setDatePreset] = useState(defaultDatePreset);
  const [priority, setPriority] = useState('medium');
  const [category, setCategory] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const cyclePriority = () => {
    const idx = PRIORITIES.findIndex((p) => p.key === priority);
    setPriority(PRIORITIES[(idx + 1) % PRIORITIES.length].key);
  };

  const activePriority = PRIORITIES.find((p) => p.key === priority) || PRIORITIES[1];

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || submitting) return;

    setSubmitting(true);
    try {
      const dueIso = buildQuickDueIso(datePreset);
      await api.post('/tasks', {
        title: trimmed,
        priority,
        status: 'todo',
        scope,
        group: scope === 'group' ? groupId : null,
        category: scope === 'personal' && category ? category : null,
        dueDate: dueIso || null,
      });
      setTitle('');
      toast.success('Task added');
      onCreated?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not add task');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMore = () => {
    onOpenDetailed?.({
      title: title.trim(),
      priority,
      category,
      dueDate: buildQuickDueIso(datePreset),
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="tf-card p-3 sm:p-3.5 focus-within:border-primary/50 focus-within:ring-4 focus-within:ring-primary/10 transition-all"
    >
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="flex items-center gap-2.5 flex-1 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-primary-soft text-primary flex items-center justify-center shrink-0">
            <Plus className="w-4 h-4" />
          </span>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={placeholder}
            aria-label="Quick add task title"
            className="w-full min-w-0 bg-transparent text-sm sm:text-[15px] font-medium text-ink placeholder:text-muted/70 focus:outline-none py-1"
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
          {onOpenDetailed && (
            <button
              type="button"
              onClick={handleMore}
              title="Add with full options"
              className="tf-btn-ghost px-2.5 py-1.5 text-xs border border-line rounded-xl"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Details</span>
            </button>
          )}
          <button
            type="submit"
            disabled={!title.trim() || submitting}
            className="tf-btn-primary px-3.5 py-2 text-xs"
          >
            {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            <span>Add Task</span>
          </button>
        </div>
      </div>

      {/* Quick chips row */}
      <div className="flex flex-wrap items-center gap-1.5 mt-2.5 pt-2.5 border-t border-line/70">
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted mr-1">
          <Calendar className="w-3 h-3" /> When:
        </span>
        {[
          { key: '', label: 'Anytime' },
          { key: 'today', label: 'Today' },
          { key: 'tomorrow', label: 'Tomorrow' },
          { key: 'next_week', label: 'Next week' },
        ].map((opt) => (
          <button
            key={opt.key || 'any'}
            type="button"
            onClick={() => setDatePreset(opt.key)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
              datePreset === opt.key
                ? 'bg-primary text-primary-foreground border-primary'
                : 'bg-elevated border-line text-muted hover:text-ink hover:bg-subtle'
            }`}
          >
            {opt.label}
          </button>
        ))}

        <span className="h-3.5 w-px bg-line mx-1 hidden sm:inline-block" aria-hidden="true" />

        <button
          type="button"
          onClick={cyclePriority}
          title="Click to cycle priority"
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${activePriority.pill}`}
        >
          <Flag className="w-3 h-3" />
          <span>Priority: {activePriority.label}</span>
        </button>

        {scope === 'personal' && categories.length > 0 && (
          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-elevated border border-line text-[11px] text-muted">
            <Folder className="w-3 h-3 shrink-0" />
            <select
              aria-label="Quick category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="bg-transparent text-[11px] font-medium text-ink focus:outline-none pr-1 max-w-[140px] sm:max-w-[180px]"
            >
              <option value="">General</option>
              {categories.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </form>
  );
}
