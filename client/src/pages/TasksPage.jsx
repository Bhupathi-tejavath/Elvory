import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Search,
  List,
  Columns3,
  CalendarDays,
  CheckCircle2,
  Circle,
  Pencil,
  Trash2,
  Repeat,
  Tag,
  CheckSquare,
} from 'lucide-react';
import api from '../services/api';
import {
  EmptyState,
  ErrorState,
  ListSkeleton,
  PriorityBadge,
  StatusBadge,
} from '../components/ui/Common';
import QuickTaskBar from '../components/tasks/QuickTaskBar';
import { useToast } from '../context/ToastContext';

const TaskModal = lazy(() => import('../components/tasks/TaskModal'));
const TaskDetailModal = lazy(() => import('../components/tasks/TaskDetailModal'));

const VIEWS = [
  { key: 'all', label: 'All' },
  { key: 'today', label: 'Today' },
  { key: 'pending', label: 'Pending' },
  { key: 'completed', label: 'Completed' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'upcoming', label: 'Upcoming' },
];

export default function TasksPage() {
  const toast = useToast();
  const [tasks, setTasks] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [displayMode, setDisplayMode] = useState('list');
  const [viewFilter, setViewFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [draftTask, setDraftTask] = useState(null);
  const [inspectTask, setInspectTask] = useState(null);

  const loadTasksAndCats = async () => {
    setError('');
    try {
      const [tasksRes, catRes] = await Promise.all([
        api.get('/tasks', {
          params: {
            scope: 'personal',
            view: viewFilter === 'all' ? undefined : viewFilter,
            priority: priorityFilter || undefined,
            category: categoryFilter || undefined,
            sortBy,
            sortOrder: sortBy === 'title' ? 'asc' : 'desc',
            search: search || undefined,
            limit: 150,
          },
        }),
        api.get('/categories'),
      ]);
      const loaded = tasksRes.data.tasks || [];
      setTasks(loaded);
      setCategories(catRes.data.categories || []);
      if (inspectTask) {
        const refreshed = loaded.find((item) => item._id === inspectTask._id);
        if (refreshed) setInspectTask(refreshed);
      }
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to load tasks';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTasksAndCats();
  }, [viewFilter, priorityFilter, categoryFilter, sortBy, search]);

  const handleToggle = async (taskId) => {
    try {
      await api.patch(`/tasks/${taskId}/toggle`);
      toast.success('Task completion updated');
      loadTasksAndCats();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to toggle task');
    }
  };

  const handleToggleSubtask = async (task, st) => {
    try {
      await api.patch(`/tasks/${task._id}/subtasks/${st._id}`, {
        isCompleted: !st.isCompleted,
      });
      loadTasksAndCats();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update subtask');
    }
  };

  const handleStatusChange = async (taskId, newStatus) => {
    try {
      await api.patch(`/tasks/${taskId}`, { status: newStatus });
      loadTasksAndCats();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to move task');
    }
  };

  const handleDelete = async (taskId) => {
    if (!window.confirm('Delete this task permanently?')) return;
    try {
      await api.delete(`/tasks/${taskId}`);
      toast.success('Task deleted');
      if (inspectTask?._id === taskId) setInspectTask(null);
      loadTasksAndCats();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Delete failed');
    }
  };

  const kanbanColumns = useMemo(() => {
    return {
      todo: tasks.filter((t) => t.status === 'todo'),
      in_progress: tasks.filter((t) => t.status === 'in_progress'),
      completed: tasks.filter((t) => t.status === 'completed'),
    };
  }, [tasks]);

  const calendarGroups = useMemo(() => {
    const groups = {};
    for (const t of tasks) {
      const dateStr = (t.dueDate || t.deadline || t.createdAt || '').slice(0, 10) || 'Unscheduled';
      if (!groups[dateStr]) groups[dateStr] = [];
      groups[dateStr].push(t);
    }
    return Object.entries(groups).sort(([a], [b]) => a.localeCompare(b));
  }, [tasks]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">Personal Tasks</h1>
          <p className="text-sm text-muted mt-0.5">
            Organize daily focus, recurring habits, and checklists.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="Task view mode"
            className="inline-flex p-1 rounded-xl bg-card border border-line"
          >
            {[
              { key: 'list', icon: List, label: 'List' },
              { key: 'kanban', icon: Columns3, label: 'Kanban' },
              { key: 'calendar', icon: CalendarDays, label: 'Schedule' },
            ].map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setDisplayMode(m.key)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    displayMode === m.key
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted hover:text-ink hover:bg-subtle/70'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingTask(null);
              setDraftTask(null);
              setModalOpen(true);
            }}
            className="tf-btn-primary text-xs sm:text-sm"
          >
            <Plus className="w-4 h-4" /> New Task
          </button>
        </div>
      </div>

      {/* Inline Quick Add */}
      <QuickTaskBar
        scope="personal"
        categories={categories}
        onCreated={loadTasksAndCats}
        onOpenDetailed={(draft) => {
          setEditingTask(null);
          setDraftTask(draft);
          setModalOpen(true);
        }}
      />

      {/* View tabs & Filters */}
      <div className="tf-card p-4 space-y-3.5">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {VIEWS.map((v) => (
            <button
              key={v.key}
              type="button"
              onClick={() => setViewFilter(v.key)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                viewFilter === v.key
                  ? 'bg-ink text-card'
                  : 'bg-elevated border border-line text-muted hover:text-ink hover:bg-subtle'
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Search tasks"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks or tags..."
              className="tf-input pl-9 py-2"
            />
          </div>

          <select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="tf-select w-full"
          >
            <option value="">All Priorities</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="critical">Critical</option>
          </select>

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="tf-select w-full"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c._id} value={c._id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort tasks"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="tf-select w-full"
          >
            <option value="createdAt">Sort: Newest</option>
            <option value="dueDate">Sort: Due Date</option>
            <option value="deadline">Sort: Deadline</option>
            <option value="priority">Sort: Priority</option>
            <option value="title">Sort: Title (A-Z)</option>
          </select>
        </div>
      </div>

      {/* Body */}
      {loading ? (
        <ListSkeleton rows={5} />
      ) : error && tasks.length === 0 ? (
        <ErrorState title="Could not load tasks" description={error} onRetry={loadTasksAndCats} />
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title="No tasks match this view"
          description="Create a new task or adjust your filters to see matching items."
          action={
            <button
              type="button"
              onClick={() => {
                setEditingTask(null);
                setModalOpen(true);
              }}
              className="tf-btn-primary text-xs"
            >
              <Plus className="w-4 h-4" /> Create First Task
            </button>
          }
        />
      ) : displayMode === 'list' ? (
        <div className="space-y-3">
          {tasks.map((t) => (
            <div
              key={t._id}
              className="tf-card p-4 hover:border-primary/40 transition-all"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => handleToggle(t._id)}
                    className="mt-0.5 text-muted hover:text-primary transition-colors shrink-0"
                    title="Toggle complete"
                    aria-label={`Mark ${t.title} as ${t.status === 'completed' ? 'incomplete' : 'complete'}`}
                  >
                    {t.status === 'completed' ? (
                      <CheckCircle2 className="w-5 h-5 text-primary" />
                    ) : (
                      <Circle className="w-5 h-5" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setInspectTask(t)}
                        className={`text-left font-semibold text-sm sm:text-base hover:text-primary transition-colors break-words ${
                          t.status === 'completed' ? 'line-through text-muted' : 'text-ink'
                        }`}
                      >
                        {t.title}
                      </button>
                      <PriorityBadge priority={t.priority} />
                      <StatusBadge status={t.status} />
                      {t.isRecurring && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-accent-soft text-accent text-[11px] font-medium">
                          <Repeat className="w-3 h-3" /> {t.recurrence?.frequency}
                        </span>
                      )}
                    </div>

                    {t.description && (
                      <p className="text-xs text-muted mt-1 line-clamp-2">{t.description}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-2.5 mt-2.5 text-xs text-muted">
                      {(t.category?.name || t.categoryName) && (
                        <span className="px-2 py-0.5 rounded-md bg-elevated border border-line text-ink">
                          {t.category?.name || t.categoryName}
                        </span>
                      )}
                      {(t.deadline || t.dueDate) && (
                        <span>Due: {new Date(t.deadline || t.dueDate).toLocaleDateString()}</span>
                      )}
                      {t.subtaskCount > 0 && (
                        <span className="tabular-nums">
                          Subtasks: {t.completedSubtaskCount}/{t.subtaskCount} ({t.completionPercentage}%)
                        </span>
                      )}
                      {t.tags?.map((tag) => (
                        <span key={tag} className="inline-flex items-center gap-1 text-primary font-medium">
                          <Tag className="w-3 h-3" /> {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 shrink-0">
                  <div className="w-20 hidden md:block">
                    <div className="h-1.5 bg-subtle rounded-full overflow-hidden">
                      <div
                        className="h-full bg-primary rounded-full transition-all"
                        style={{ width: `${t.completionPercentage || 0}%` }}
                      />
                    </div>
                    <p className="text-[10px] text-right text-muted mt-0.5 tabular-nums">
                      {t.completionPercentage || 0}%
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTask(t);
                      setModalOpen(true);
                    }}
                    className="p-2 rounded-xl text-muted hover:text-ink hover:bg-subtle transition-colors"
                    title="Edit task"
                    aria-label="Edit task"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(t._id)}
                    className="p-2 rounded-xl text-muted hover:text-warning hover:bg-warning-soft transition-colors"
                    title="Delete task"
                    aria-label="Delete task"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : displayMode === 'kanban' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {[
            { key: 'todo', title: 'To Do', accent: 'border-t-line' },
            { key: 'in_progress', title: 'In Progress', accent: 'border-t-accent' },
            { key: 'completed', title: 'Completed', accent: 'border-t-primary' },
          ].map((col) => (
            <div
              key={col.key}
              className={`tf-card border-t-4 ${col.accent} p-4 space-y-3 min-w-0`}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-sm text-ink">{col.title}</h3>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-subtle text-muted font-semibold tabular-nums">
                  {kanbanColumns[col.key].length}
                </span>
              </div>
              <div className="space-y-2.5">
                {kanbanColumns[col.key].length === 0 ? (
                  <p className="text-xs text-muted text-center py-6 border border-dashed border-line rounded-xl">
                    No tasks here
                  </p>
                ) : (
                  kanbanColumns[col.key].map((t) => (
                    <div
                      key={t._id}
                      className="p-3.5 rounded-xl bg-elevated border border-line hover:border-primary/40 space-y-2.5 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setInspectTask(t)}
                          className="text-sm font-semibold text-left text-ink hover:text-primary transition-colors break-words min-w-0"
                        >
                          {t.title}
                        </button>
                        <PriorityBadge priority={t.priority} />
                      </div>
                      {t.subtaskCount > 0 && (
                        <p className="text-xs text-muted tabular-nums">
                          Checklist: {t.completedSubtaskCount}/{t.subtaskCount}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-line/70">
                        <select
                          aria-label={`Change status for ${t.title}`}
                          value={t.status}
                          onChange={(e) => handleStatusChange(t._id, e.target.value)}
                          className="tf-select text-xs px-2 py-1"
                        >
                          <option value="todo">To Do</option>
                          <option value="in_progress">In Progress</option>
                          <option value="completed">Completed</option>
                        </select>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTask(t);
                              setModalOpen(true);
                            }}
                            aria-label="Edit task"
                            className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-subtle"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(t._id)}
                            aria-label="Delete task"
                            className="p-1.5 rounded-lg text-muted hover:text-warning hover:bg-warning-soft"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {calendarGroups.map(([dateStr, items]) => (
            <div key={dateStr} className="tf-card p-4 sm:p-5">
              <h3 className="font-display font-bold text-sm text-primary mb-3 font-mono">{dateStr}</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {items.map((t) => (
                  <div
                    key={t._id}
                    className="flex items-center justify-between gap-2 p-3 rounded-xl bg-elevated border border-line"
                  >
                    <button
                      type="button"
                      onClick={() => handleToggle(t._id)}
                      className="flex items-center gap-2 text-sm font-medium text-left min-w-0 flex-1"
                    >
                      {t.status === 'completed' ? (
                        <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
                      ) : (
                        <Circle className="w-4 h-4 text-muted shrink-0" />
                      )}
                      <span
                        className={`truncate ${
                          t.status === 'completed' ? 'line-through text-muted' : 'text-ink'
                        }`}
                      >
                        {t.title}
                      </span>
                    </button>
                    <PriorityBadge priority={t.priority} />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <Suspense fallback={null}>
          <TaskModal
            open={modalOpen}
            onClose={() => {
              setModalOpen(false);
              setDraftTask(null);
            }}
            task={editingTask}
            initialDraft={draftTask}
            categories={categories}
            onCategoryCreated={loadTasksAndCats}
            onSaved={loadTasksAndCats}
          />
        </Suspense>
      )}

      {Boolean(inspectTask) && (
        <Suspense fallback={null}>
          <TaskDetailModal
            task={inspectTask}
            open={Boolean(inspectTask)}
            onClose={() => setInspectTask(null)}
            onEdit={(t) => {
              setInspectTask(null);
              setEditingTask(t);
              setModalOpen(true);
            }}
            onDelete={handleDelete}
            onToggleComplete={handleToggle}
            onToggleSubtask={handleToggleSubtask}
          />
        </Suspense>
      )}
    </div>
  );
}
