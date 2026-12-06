import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, CheckCircle2, Circle, CalendarDays } from 'lucide-react';
import api from '../services/api';
import { EmptyState, ErrorState, LoadingSpinner, PriorityBadge } from '../components/ui/Common';
import { useToast } from '../context/ToastContext';

const TaskModal = lazy(() => import('../components/tasks/TaskModal'));

export default function CalendarPage() {
  const toast = useToast();
  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [tasks, setTasks] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selectedDay, setSelectedDay] = useState(() => new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const loadData = async () => {
    setError('');
    try {
      const [tasksRes, catRes] = await Promise.all([
        api.get('/tasks', { params: { scope: 'personal', limit: 200 } }),
        api.get('/categories'),
      ]);
      setTasks(tasksRes.data.tasks || []);
      setCategories(catRes.data.categories || []);
    } catch {
      setError('Failed to load calendar tasks');
      toast.error('Failed to load calendar tasks');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const tasksByDate = useMemo(() => {
    const map = {};
    for (const t of tasks) {
      const key = (t.dueDate || t.deadline || t.startDate || '').slice(0, 10);
      if (!key) continue;
      if (!map[key]) map[key] = [];
      map[key].push(t);
    }
    return map;
  }, [tasks]);

  const calendarCells = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells = [];
    for (let i = 0; i < firstWeekday; i += 1) cells.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) {
      const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, dateKey });
    }
    return cells;
  }, [currentMonth]);

  const selectedDayTasks = tasksByDate[selectedDay] || [];
  const todayKey = new Date().toISOString().slice(0, 10);

  const handleToggle = async (id) => {
    try {
      await api.patch(`/tasks/${id}/toggle`);
      loadData();
    } catch {
      toast.error('Failed to update task');
    }
  };

  if (loading) return <LoadingSpinner label="Loading calendar..." />;
  if (error) return <ErrorState title="Calendar unavailable" description={error} onRetry={loadData} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">Task Calendar</h1>
          <p className="text-sm text-muted mt-0.5">
            Schedule and inspect deadlines across the month.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 bg-card border border-line rounded-xl p-1">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() =>
                setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1))
              }
              className="p-2 rounded-lg text-muted hover:text-ink hover:bg-subtle transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 sm:px-3 py-1 text-xs sm:text-sm font-semibold text-ink min-w-[110px] sm:min-w-[155px] text-center">
              {currentMonth.toLocaleString('default', { month: 'long', year: 'numeric' })}
            </span>
            <button
              type="button"
              aria-label="Next month"
              onClick={() =>
                setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1))
              }
              className="p-2 rounded-lg text-muted hover:text-ink hover:bg-subtle transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="tf-btn-primary text-xs sm:text-sm"
          >
            <Plus className="w-4 h-4" /> Add Task
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 tf-card p-3 sm:p-5">
          <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center text-[11px] font-semibold text-muted mb-2.5">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="truncate">
                <span className="sm:hidden">{d.slice(0, 1)}</span>
                <span className="hidden sm:inline">{d}</span>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1 sm:gap-2">
            {calendarCells.map((cell, idx) => {
              if (!cell) {
                return (
                  <div
                    key={`empty-${idx}`}
                    className="h-12 sm:h-20 rounded-xl bg-elevated/50 border border-transparent"
                  />
                );
              }
              const items = tasksByDate[cell.dateKey] || [];
              const isSelected = selectedDay === cell.dateKey;
              const isToday = todayKey === cell.dateKey;
              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => setSelectedDay(cell.dateKey)}
                  aria-label={`${cell.dateKey}: ${items.length} task${items.length === 1 ? '' : 's'}`}
                  aria-pressed={isSelected}
                  className={`h-12 sm:h-20 p-1.5 sm:p-2 rounded-xl border text-left flex flex-col justify-between transition-all min-w-0 ${
                    isSelected
                      ? 'border-primary bg-primary-soft ring-1 ring-primary'
                      : 'border-line bg-elevated/40 hover:bg-subtle/70'
                  }`}
                >
                  <span
                    className={`text-xs font-semibold tabular-nums inline-flex items-center justify-center w-5 h-5 rounded-full ${
                      isToday ? 'bg-accent text-white' : 'text-ink'
                    }`}
                  >
                    {cell.day}
                  </span>
                  {items.length > 0 && (
                    <>
                      <div className="flex sm:hidden items-center gap-0.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                        {items.length > 1 && (
                          <span className="text-[9px] font-bold text-primary">{items.length}</span>
                        )}
                      </div>
                      <div className="hidden sm:block truncate">
                        <span className="inline-block px-1.5 py-0.5 rounded-md bg-primary-soft text-primary text-[10px] font-semibold tabular-nums">
                          {items.length} task{items.length > 1 ? 's' : ''}
                        </span>
                      </div>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="tf-card p-5">
          <div className="flex items-center justify-between gap-2 pb-3 mb-4 border-b border-line">
            <div>
              <h2 className="font-display font-bold text-base text-ink font-mono">{selectedDay}</h2>
              <p className="text-xs text-muted mt-0.5">{selectedDayTasks.length} scheduled item(s)</p>
            </div>
            <CalendarDays className="w-4 h-4 text-primary" />
          </div>

          {selectedDayTasks.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title="No tasks scheduled"
              description="Select another date or create a task with this due date."
            />
          ) : (
            <div className="space-y-2.5">
              {selectedDayTasks.map((t) => (
                <div
                  key={t._id}
                  className="p-3 rounded-xl bg-elevated border border-line flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() => handleToggle(t._id)}
                    className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                  >
                    {t.status === 'completed' ? (
                      <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-muted shrink-0" />
                    )}
                    <span
                      className={`text-sm font-medium truncate ${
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
          )}
        </div>
      </div>

      {modalOpen && (
        <Suspense fallback={null}>
          <TaskModal
            open={modalOpen}
            onClose={() => setModalOpen(false)}
            initialDraft={{ dueDate: selectedDay ? `${selectedDay}T18:00` : '' }}
            categories={categories}
            onCategoryCreated={loadData}
            onSaved={loadData}
          />
        </Suspense>
      )}
    </div>
  );
}
