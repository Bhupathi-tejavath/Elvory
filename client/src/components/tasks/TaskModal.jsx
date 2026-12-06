import { useEffect, useRef, useState } from 'react';
import {
  Plus,
  Trash2,
  Paperclip,
  CheckSquare,
  Square,
  Repeat,
  Loader2,
  Calendar,
  Tag,
  ChevronDown,
  Clock,
  X,
  FolderPlus,
} from 'lucide-react';
import api from '../../services/api';
import { Modal } from '../ui/Common';
import { useToast } from '../../context/ToastContext';

function pad2(n) {
  return String(n).padStart(2, '0');
}

function splitDateTime(val) {
  if (!val) return { date: '', time: '' };
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return { date: '', time: '' };
  return {
    date: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`,
    time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}`,
  };
}

function combineDateTimeToIso(dateStr, timeStr) {
  if (!dateStr) return null;
  const safeTime = timeStr && /^\d{2}:\d{2}$/.test(timeStr) ? timeStr : '18:00';
  const d = new Date(`${dateStr}T${safeTime}:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function toInputDateTime(val) {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(
    d.getMinutes()
  )}`;
}

function getQuickDateParts(preset) {
  const d = new Date();
  if (preset === 'tomorrow') d.setDate(d.getDate() + 1);
  if (preset === 'next_week') d.setDate(d.getDate() + 7);
  return {
    date: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`,
    time: '18:00',
  };
}

const PRIORITY_OPTIONS = [
  { key: 'low', label: 'Low', active: 'bg-subtle text-ink border-ink/30' },
  { key: 'medium', label: 'Medium', active: 'bg-primary-soft text-primary border-primary/40' },
  { key: 'high', label: 'High', active: 'bg-accent-soft text-accent border-accent/40' },
  { key: 'critical', label: 'Critical', active: 'bg-warning-soft text-warning border-warning/40' },
];

const STATUS_OPTIONS = [
  { key: 'todo', label: 'To Do' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'completed', label: 'Completed' },
];

export default function TaskModal({
  open,
  onClose,
  task = null,
  initialDraft = null,
  scope = 'personal',
  groupId = null,
  groupMembers = [],
  categories = [],
  onCategoryCreated,
  onSaved,
}) {
  const toast = useToast();
  const titleInputRef = useRef(null);
  const isEdit = Boolean(task?._id);

  const [form, setForm] = useState({
    title: '',
    description: '',
    priority: 'medium',
    status: 'todo',
    category: '',
    dueDatePart: '',
    dueTimePart: '',
    startDate: '',
    deadline: '',
    isRecurring: false,
    frequency: 'daily',
    interval: 1,
    assignedTo: [],
  });

  const [tags, setTags] = useState([]);
  const [tagInput, setTagInput] = useState('');
  const [subtasks, setSubtasks] = useState([]);
  const [newSubtask, setNewSubtask] = useState('');
  const [files, setFiles] = useState([]);
  const [saving, setSaving] = useState(false);

  // Progressive disclosure toggles
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [localCategories, setLocalCategories] = useState(categories);
  const [addingCat, setAddingCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [creatingCat, setCreatingCat] = useState(false);

  useEffect(() => {
    setLocalCategories(categories);
  }, [categories]);

  useEffect(() => {
    if (!open) return;
    if (task) {
      const due = splitDateTime(task.dueDate);
      setForm({
        title: task.title || '',
        description: task.description || '',
        priority: task.priority || 'medium',
        status: task.status || 'todo',
        category: task.category?._id || task.category || '',
        dueDatePart: due.date,
        dueTimePart: due.time,
        startDate: toInputDateTime(task.startDate),
        deadline: toInputDateTime(task.deadline),
        isRecurring: Boolean(task.isRecurring),
        frequency: task.recurrence?.frequency || 'daily',
        interval: task.recurrence?.interval || 1,
        assignedTo: (task.assignedTo || []).map((a) => a._id || a),
      });
      setTags(task.tags || []);
      setSubtasks(task.subtasks || []);
      const hasAdvanced = Boolean(
        task.subtasks?.length ||
          task.tags?.length ||
          task.isRecurring ||
          task.startDate ||
          task.deadline ||
          task.attachments?.length
      );
      setShowMoreOptions(hasAdvanced);
    } else {
      const due = splitDateTime(initialDraft?.dueDate);
      setForm({
        title: initialDraft?.title || '',
        description: '',
        priority: initialDraft?.priority || 'medium',
        status: 'todo',
        category: initialDraft?.category || '',
        dueDatePart: due.date,
        dueTimePart: due.time,
        startDate: '',
        deadline: '',
        isRecurring: false,
        frequency: 'daily',
        interval: 1,
        assignedTo: [],
      });
      setTags([]);
      setSubtasks([]);
      setShowMoreOptions(false);
    }
    setTagInput('');
    setNewSubtask('');
    setFiles([]);
    setAddingCat(false);
    setNewCatName('');
    setTimeout(() => titleInputRef.current?.focus(), 40);
  }, [task, initialDraft, open]);

  const handleCreateCategory = async () => {
    const trimmed = newCatName.trim();
    if (!trimmed || creatingCat) return;
    setCreatingCat(true);
    try {
      const { data } = await api.post('/categories', { name: trimmed, color: '#B85526' });
      const created = data.category;
      setLocalCategories((prev) => [...prev, created]);
      setForm((prev) => ({ ...prev, category: created._id }));
      setNewCatName('');
      setAddingCat(false);
      onCategoryCreated?.(created);
      toast.success(`Category "${created.name}" created`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not create category');
    } finally {
      setCreatingCat(false);
    }
  };

  const commitTag = (raw) => {
    const parts = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!parts.length) return;
    setTags((prev) => [...new Set([...prev, ...parts])].slice(0, 15));
    setTagInput('');
  };

  const handleAddSubtask = async () => {
    const title = newSubtask.trim();
    if (!title) return;
    if (isEdit) {
      try {
        const { data } = await api.post(`/tasks/${task._id}/subtasks`, { title });
        setSubtasks(data.subtasks);
        setNewSubtask('');
        onSaved?.();
      } catch (err) {
        toast.error(err.response?.data?.message || 'Could not add subtask');
      }
    } else {
      setSubtasks((prev) => [...prev, { title, isCompleted: false, tempId: Date.now() }]);
      setNewSubtask('');
    }
  };

  const handleToggleSubtask = async (st, index) => {
    if (isEdit && st._id) {
      try {
        const { data } = await api.patch(`/tasks/${task._id}/subtasks/${st._id}`, {
          isCompleted: !st.isCompleted,
        });
        setSubtasks(data.subtasks);
        onSaved?.();
      } catch (err) {
        toast.error(err.response?.data?.message || 'Failed to update subtask');
      }
    } else {
      setSubtasks((prev) =>
        prev.map((item, idx) => (idx === index ? { ...item, isCompleted: !item.isCompleted } : item))
      );
    }
  };

  const handleDeleteSubtask = async (st, index) => {
    if (isEdit && st._id) {
      try {
        const { data } = await api.delete(`/tasks/${task._id}/subtasks/${st._id}`);
        setSubtasks(data.subtasks);
        onSaved?.();
      } catch (err) {
        toast.error(err.response?.data?.message || 'Failed to remove subtask');
      }
    } else {
      setSubtasks((prev) => prev.filter((_, idx) => idx !== index));
    }
  };

  const toggleAssignee = (uid) => {
    setForm((prev) => ({
      ...prev,
      assignedTo: prev.assignedTo.includes(uid)
        ? prev.assignedTo.filter((id) => id !== uid)
        : [...prev.assignedTo, uid],
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) {
      titleInputRef.current?.focus();
      return;
    }
    setSaving(true);
    try {
      const pendingTags = tagInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const finalTags = [...new Set([...tags, ...pendingTags])].slice(0, 15);

      const payload = {
        title: form.title.trim(),
        description: form.description,
        priority: form.priority,
        status: form.status,
        scope,
        group: scope === 'group' ? groupId : null,
        category: scope === 'personal' ? form.category || null : null,
        tags: finalTags,
        startDate: form.startDate ? new Date(form.startDate).toISOString() : null,
        dueDate: combineDateTimeToIso(form.dueDatePart, form.dueTimePart),
        deadline: form.deadline ? new Date(form.deadline).toISOString() : null,
        isRecurring: form.isRecurring,
        recurrence: form.isRecurring
          ? { frequency: form.frequency, interval: Number(form.interval) || 1 }
          : null,
        assignedTo: scope === 'group' ? form.assignedTo : [],
      };

      if (!isEdit && subtasks.length) {
        payload.subtasks = subtasks.map((s) => ({ title: s.title, isCompleted: s.isCompleted }));
      }

      let savedTask;
      if (isEdit) {
        const { data } = await api.patch(`/tasks/${task._id}`, payload);
        savedTask = data.task;
      } else {
        const { data } = await api.post('/tasks', payload);
        savedTask = data.task;
      }

      if (files.length && savedTask?._id) {
        const fd = new FormData();
        for (const f of files) fd.append('files', f);
        await api.post(`/tasks/${savedTask._id}/attachments`, fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      }

      toast.success(isEdit ? 'Task updated' : 'Task created');
      onSaved?.();
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save task');
    } finally {
      setSaving(false);
    }
  };

  const todayParts = getQuickDateParts('today');
  const tomorrowParts = getQuickDateParts('tomorrow');
  const nextWeekParts = getQuickDateParts('next_week');

  const extraCount =
    subtasks.length +
    tags.length +
    files.length +
    (form.isRecurring ? 1 : 0) +
    (form.startDate || form.deadline ? 1 : 0);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit Task' : scope === 'group' ? 'New Shared Task' : 'New Task'}
      subtitle="Keep it simple—add more details only when you need them."
    >
      <form
        onSubmit={handleSubmit}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            handleSubmit(e);
          }
        }}
        className="space-y-4"
      >
        {/* Title & Notes */}
        <div className="space-y-2.5">
          <div>
            <label htmlFor="task-title" className="tf-label">
              What needs to be done? *
            </label>
            <input
              ref={titleInputRef}
              id="task-title"
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g., Review product sprint milestones"
              className="tf-input text-base font-medium py-3"
            />
          </div>

          <div>
            <textarea
              id="task-desc"
              rows={2}
              aria-label="Task notes"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Notes, links, or acceptance criteria (optional)..."
              className="tf-input text-sm resize-y"
            />
          </div>
        </div>

        {/* Priority & Status Pills */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <span className="tf-label">Priority</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {PRIORITY_OPTIONS.map((p) => {
                const selected = form.priority === p.key;
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => setForm({ ...form, priority: p.key })}
                    className={`py-1.5 px-2 rounded-xl text-xs font-semibold border transition-all ${
                      selected
                        ? `${p.active} shadow-sm`
                        : 'bg-elevated border-line text-muted hover:text-ink hover:bg-subtle'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="tf-label">Status</span>
            <div className="grid grid-cols-3 gap-1.5">
              {STATUS_OPTIONS.map((s) => {
                const selected = form.status === s.key;
                return (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setForm({ ...form, status: s.key })}
                    className={`py-1.5 px-2 rounded-xl text-xs font-semibold border transition-all ${
                      selected
                        ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                        : 'bg-elevated border-line text-muted hover:text-ink hover:bg-subtle'
                    }`}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Clean Due Date Picker + Quick Chips */}
        <div className="p-3.5 rounded-2xl bg-elevated border border-line space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
              <Calendar className="w-3.5 h-3.5 text-primary" /> Due Date
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { label: 'Today', parts: todayParts },
                { label: 'Tomorrow', parts: tomorrowParts },
                { label: 'Next week', parts: nextWeekParts },
              ].map((chip) => {
                const active = form.dueDatePart === chip.parts.date;
                return (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        dueDatePart: chip.parts.date,
                        dueTimePart: form.dueTimePart || chip.parts.time,
                      })
                    }
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                      active
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-card border-line text-muted hover:text-ink hover:bg-subtle'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
              {form.dueDatePart && (
                <button
                  type="button"
                  onClick={() => setForm({ ...form, dueDatePart: '', dueTimePart: '' })}
                  className="px-2 py-1 rounded-lg text-[11px] font-medium text-muted hover:text-warning hover:bg-warning-soft transition-colors"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              id="task-due-date"
              type="date"
              aria-label="Due date"
              value={form.dueDatePart}
              onChange={(e) =>
                setForm({
                  ...form,
                  dueDatePart: e.target.value,
                  dueTimePart: e.target.value ? form.dueTimePart || '18:00' : '',
                })
              }
              className="tf-input bg-card py-2 text-xs"
            />
            <div className="relative">
              <Clock className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="task-due-time"
                type="time"
                aria-label="Due time"
                disabled={!form.dueDatePart}
                value={form.dueTimePart}
                onChange={(e) => setForm({ ...form, dueTimePart: e.target.value })}
                className="tf-input bg-card py-2 pl-8 text-xs disabled:opacity-50"
              />
            </div>
          </div>
        </div>

        {/* Category (Personal) or Assignees (Group) */}
        {scope === 'personal' && (
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="task-category" className="tf-label mb-0">
                Category
              </label>
              <button
                type="button"
                onClick={() => setAddingCat((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
              >
                <FolderPlus className="w-3 h-3" /> {addingCat ? 'Cancel' : 'New category'}
              </button>
            </div>
            {addingCat ? (
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleCreateCategory();
                    }
                  }}
                  placeholder="Category name (e.g., Health, Deep Work)"
                  className="tf-input py-2 flex-1 min-w-0"
                />
                <button
                  type="button"
                  onClick={handleCreateCategory}
                  disabled={!newCatName.trim() || creatingCat}
                  className="tf-btn-primary px-3 py-2 text-xs shrink-0"
                >
                  {creatingCat ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Save'}
                </button>
              </div>
            ) : (
              <select
                id="task-category"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="tf-select w-full"
              >
                <option value="">General</option>
                {localCategories.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {scope === 'group' && groupMembers.length > 0 && (
          <div>
            <span className="tf-label">Assign Members</span>
            <div className="flex flex-wrap gap-2">
              {groupMembers.map((m) => {
                const u = m.user;
                if (!u) return null;
                const selected = form.assignedTo.includes(u._id);
                return (
                  <button
                    key={u._id}
                    type="button"
                    onClick={() => toggleAssignee(u._id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                      selected
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-elevated border-line text-ink hover:bg-subtle'
                    }`}
                  >
                    {u.name} (@{u.username})
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Progressive disclosure toggle for advanced options */}
        <div className="border-t border-line pt-3">
          <button
            type="button"
            onClick={() => setShowMoreOptions((v) => !v)}
            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-elevated hover:bg-subtle/80 border border-line text-xs font-semibold text-ink transition-colors"
          >
            <span className="flex items-center gap-2">
              <span>Checklist, Repeat, Tags &amp; Attachments</span>
              {extraCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-primary-soft text-primary text-[11px] font-semibold">
                  {extraCount} configured
                </span>
              )}
            </span>
            <ChevronDown
              className={`w-4 h-4 text-muted transition-transform duration-200 ${
                showMoreOptions ? 'rotate-180' : ''
              }`}
            />
          </button>

          {showMoreOptions && (
            <div className="mt-3 space-y-4 p-3.5 rounded-2xl bg-elevated/60 border border-line">
              {/* Subtasks Checklist */}
              <div>
                <span className="tf-label">
                  Subtasks / Checklist ({subtasks.filter((s) => s.isCompleted).length}/{subtasks.length})
                </span>
                <div className="flex flex-col sm:flex-row gap-2 mb-2">
                  <input
                    type="text"
                    value={newSubtask}
                    onChange={(e) => setNewSubtask(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddSubtask();
                      }
                    }}
                    placeholder="Add checklist item..."
                    className="tf-input bg-card flex-1 py-2 min-w-0"
                  />
                  <button
                    type="button"
                    onClick={handleAddSubtask}
                    className="tf-btn-secondary px-3 py-2 text-xs shrink-0"
                  >
                    <Plus className="w-4 h-4" /> Add
                  </button>
                </div>
                {subtasks.length > 0 && (
                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {subtasks.map((st, idx) => (
                      <div
                        key={st._id || st.tempId || idx}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-card border border-line text-sm"
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleSubtask(st, idx)}
                          className="flex items-center gap-2 text-left flex-1 min-w-0"
                        >
                          {st.isCompleted ? (
                            <CheckSquare className="w-4 h-4 text-primary shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 text-muted shrink-0" />
                          )}
                          <span className={`truncate ${st.isCompleted ? 'line-through text-muted' : 'text-ink'}`}>
                            {st.title}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSubtask(st, idx)}
                          aria-label="Remove subtask"
                          className="text-muted hover:text-warning p-1 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Tags */}
              <div>
                <label htmlFor="task-tags" className="tf-label">
                  Tags
                </label>
                {tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {tags.map((t) => (
                      <span
                        key={t}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary-soft text-primary text-xs font-medium"
                      >
                        <Tag className="w-3 h-3" />
                        {t}
                        <button
                          type="button"
                          onClick={() => setTags((prev) => prev.filter((item) => item !== t))}
                          aria-label={`Remove tag ${t}`}
                          className="hover:text-warning ml-0.5"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <input
                  id="task-tags"
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ',') {
                      e.preventDefault();
                      commitTag(tagInput);
                    }
                  }}
                  onBlur={() => {
                    if (tagInput.trim()) commitTag(tagInput);
                  }}
                  placeholder="Type tag and press Enter (e.g., design, deep-work)"
                  className="tf-input bg-card py-2 text-xs"
                />
              </div>

              {/* Recurring */}
              <div className="p-3 rounded-xl bg-card border border-line space-y-2.5">
                <label className="flex items-center gap-2.5 text-sm font-medium text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isRecurring}
                    onChange={(e) => setForm({ ...form, isRecurring: e.target.checked })}
                    className="rounded border-line accent-primary w-4 h-4"
                  />
                  <Repeat className="w-4 h-4 text-primary" />
                  Repeat this task automatically
                </label>
                {form.isRecurring && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <select
                      value={form.frequency}
                      onChange={(e) => setForm({ ...form, frequency: e.target.value })}
                      className="tf-select w-full"
                    >
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly</option>
                      <option value="monthly">Monthly</option>
                      <option value="custom">Custom (every N days)</option>
                    </select>
                    <div className="flex items-center gap-2 text-xs text-muted">
                      <span>Every</span>
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={form.interval}
                        onChange={(e) => setForm({ ...form, interval: e.target.value })}
                        className="tf-input w-20 py-1.5 px-2.5 text-sm"
                      />
                      <span>interval(s)</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Start Date & Hard Deadline */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label htmlFor="task-start" className="tf-label">
                    Start Date (optional)
                  </label>
                  <input
                    id="task-start"
                    type="datetime-local"
                    value={form.startDate}
                    onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                    className="tf-input bg-card text-xs px-3 py-2"
                  />
                </div>
                <div className="min-w-0">
                  <label htmlFor="task-deadline" className="tf-label">
                    Hard Deadline (optional)
                  </label>
                  <input
                    id="task-deadline"
                    type="datetime-local"
                    value={form.deadline}
                    onChange={(e) => setForm({ ...form, deadline: e.target.value })}
                    className="tf-input bg-card text-xs px-3 py-2"
                  />
                </div>
              </div>

              {/* Attachments */}
              <div>
                <span className="tf-label">Attachments</span>
                <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-dashed border-line bg-card text-xs font-medium text-muted hover:text-ink cursor-pointer hover:bg-subtle/60 transition-colors">
                  <Paperclip className="w-4 h-4" />
                  {files.length ? `${files.length} file(s) ready to upload` : 'Attach files (max 5MB each)'}
                  <input
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(e) => setFiles(Array.from(e.target.files || []))}
                  />
                </label>
                {task?.attachments?.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {task.attachments.map((att) => (
                      <a
                        key={att._id}
                        href={att.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs px-2.5 py-1 rounded-lg bg-primary-soft text-primary font-medium hover:underline"
                      >
                        {att.originalName}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t border-line">
          <span className="hidden sm:inline text-[11px] text-muted">
            Tip: Press <kbd className="px-1.5 py-0.5 rounded bg-subtle border border-line font-mono text-[10px]">Ctrl/⌘ + Enter</kbd> to save
          </span>
          <div className="flex flex-col-reverse sm:flex-row gap-2.5">
            <button type="button" onClick={onClose} className="tf-btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving || !form.title.trim()} className="tf-btn-primary">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {isEdit ? 'Save Changes' : 'Create Task'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
