import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  Flame,
  Trophy,
  Target,
  Plus,
  ArrowRight,
  Users,
  Activity,
  Bell,
  Circle,
  CalendarClock,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import api from '../services/api';
import {
  DashboardSkeleton,
  EmptyState,
  ErrorState,
  PriorityBadge,
} from '../components/ui/Common';
import ContributionHeatmap from '../components/heatmap/ContributionHeatmap';
import DayActivityPanel from '../components/heatmap/DayActivityPanel';
import QuickTaskBar from '../components/tasks/QuickTaskBar';
import TaskModal from '../components/tasks/TaskModal';
import { useToast } from '../context/ToastContext';
import { useTheme } from '../context/ThemeContext';

const MOTIVATIONAL_QUOTES = [
  'Small consistent wins compound into extraordinary momentum.',
  'Protect your streak today — finish one meaningful task before noon.',
  'Clarity precedes mastery. Break big work into crisp subtasks.',
];

function getGreeting() {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-card border border-line rounded-xl px-3 py-2 shadow-lift text-xs">
      <p className="font-semibold text-ink mb-1">{label}</p>
      {payload.map((entry) => (
        <p key={entry.dataKey} className="flex items-center justify-between gap-4 text-muted">
          <span className="flex items-center gap-1.5">
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: entry.color }}
              aria-hidden="true"
            />
            {entry.name}
          </span>
          <strong className="text-ink tabular-nums">{entry.value}</strong>
        </p>
      ))}
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useSelector((state) => state.auth);
  const { items: notifications, unreadCount } = useSelector((state) => state.notifications);
  const toast = useToast();
  const { theme } = useTheme();

  const [data, setData] = useState(null);
  const [heatmap, setHeatmap] = useState(null);
  const [selectedDay, setSelectedDay] = useState(null);
  const [dayDetail, setDayDetail] = useState(null);
  const [dayLoading, setDayLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [categories, setCategories] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [draftTask, setDraftTask] = useState(null);

  const loadDashboard = async () => {
    setError('');
    try {
      const [dashRes, heatRes, catRes] = await Promise.all([
        api.get('/analytics/dashboard'),
        api.get('/analytics/heatmap'),
        api.get('/categories'),
      ]);
      setData(dashRes.data);
      setHeatmap(heatRes.data);
      setCategories(catRes.data.categories || []);
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to load dashboard';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const handleToggleTask = async (taskId) => {
    try {
      await api.patch(`/tasks/${taskId}/toggle`);
      toast.success('Task updated');
      loadDashboard();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update task');
    }
  };

  const handleSelectDate = async (dateKey) => {
    setSelectedDay(dateKey);
    setDayLoading(true);
    try {
      const res = await api.get(`/analytics/day/${dateKey}`);
      setDayDetail(res.data);
    } catch {
      toast.error('Failed to load day activity');
    } finally {
      setDayLoading(false);
    }
  };

  if (loading) return <DashboardSkeleton />;
  if (error && !data) {
    return (
      <ErrorState
        title="Unable to load your workspace overview"
        description={error}
        onRetry={() => {
          setLoading(true);
          loadDashboard();
        }}
      />
    );
  }

  const stats = data?.stats || {};
  const goalTarget = Math.max(1, stats.dailyGoal || 5);
  const goalDone = stats.todayCompletedCount || 0;
  const goalProgress = Math.min(100, Math.round((goalDone / goalTarget) * 100));
  const quote = MOTIVATIONAL_QUOTES[new Date().getDate() % MOTIVATIONAL_QUOTES.length];

  const completedColor = theme === 'dark' ? '#D97D48' : '#B85526';
  const pendingColor = theme === 'dark' ? '#2E3037' : '#D6D8DD';
  const axisColor = theme === 'dark' ? '#9C9EA6' : '#5C6069';
  const gridColor = theme === 'dark' ? '#2E3037' : '#D6D8DD';

  return (
    <div className="space-y-6">
      {/* Editorial Welcome & Daily Productivity Summary */}
      <section className="tf-card p-5 sm:p-7 relative overflow-hidden">
        <div
          className="absolute inset-y-0 right-0 w-1/2 bg-gradient-to-l from-primary-soft/50 to-transparent pointer-events-none"
          aria-hidden="true"
        />
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
              <span>{getGreeting()}, {user?.name?.split(' ')[0] || 'there'}</span>
              <span className="text-muted">•</span>
              <span className="text-muted normal-case font-medium">
                {new Date().toLocaleDateString(undefined, {
                  weekday: 'long',
                  month: 'short',
                  day: 'numeric',
                })}
              </span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink leading-tight">
              Daily Productivity Overview
            </h1>
            <p className="text-sm text-muted leading-relaxed">{quote}</p>
            <div className="pt-1 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setDraftTask(null);
                  setModalOpen(true);
                }}
                className="tf-btn-primary text-xs px-4 py-2"
              >
                <Plus className="w-3.5 h-3.5" /> New Task
              </button>
              <Link to="/calendar" className="tf-btn-secondary text-xs px-4 py-2">
                View Schedule
              </Link>
            </div>
          </div>

          {/* Daily Goal Summary Card */}
          <div className="bg-elevated border border-line rounded-2xl p-4 sm:p-5 w-full lg:w-72 shrink-0">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="flex items-center gap-1.5 text-ink">
                <Target className="w-4 h-4 text-primary" /> Daily Focus Goal
              </span>
              <span className="tabular-nums text-muted">
                <strong className="text-ink">{goalDone}</strong> / {goalTarget} tasks
              </span>
            </div>
            <div className="w-full h-2.5 bg-subtle rounded-full mt-3 overflow-hidden">
              <div
                className="h-full bg-primary rounded-full transition-all duration-500"
                style={{ width: `${goalProgress}%` }}
              />
            </div>
            <div className="flex items-center justify-between mt-2.5 text-xs">
              <span className="font-semibold text-primary tabular-nums">{goalProgress}% achieved</span>
              <span className="text-muted tabular-nums">
                Rate today: {stats.dailyCompletionPercentage ?? 0}%
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Task Completion Statistics */}
      <section aria-label="Task completion statistics">
        <div className="grid grid-cols-1 min-[350px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3.5 sm:gap-4">
          {[
            { label: 'Total Tasks', value: stats.totalTasks ?? 0, icon: CheckCircle2, tone: 'bg-subtle text-ink' },
            { label: 'Completed', value: stats.completedTasks ?? 0, icon: CheckCircle2, tone: 'bg-primary-soft text-primary' },
            { label: 'Pending', value: stats.pendingTasks ?? 0, icon: Clock, tone: 'bg-secondary-soft text-primary' },
            { label: 'Overdue', value: stats.overdueTasksCount ?? 0, icon: AlertTriangle, tone: 'bg-warning-soft text-warning' },
            { label: 'Current Streak', value: `${stats.currentStreak ?? 0}d`, icon: Flame, tone: 'bg-accent-soft text-accent' },
            { label: 'Longest Streak', value: `${stats.longestStreak ?? 0}d`, icon: Trophy, tone: 'bg-primary-soft text-primary' },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.label} className="tf-card p-4 hover:border-primary/35 transition-colors">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-muted leading-tight">{card.label}</span>
                  <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${card.tone}`}>
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                </div>
                <p className="font-display text-2xl font-bold mt-2.5 text-ink tabular-nums">{card.value}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Contribution Heatmap + Weekly Analytics */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 tf-card p-5 sm:p-6 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="font-display font-bold text-base text-ink">Yearly Contribution Grid</h2>
              <p className="text-xs text-muted mt-0.5">
                Today&apos;s completion rate:{' '}
                <strong className="text-ink tabular-nums">{stats.dailyCompletionPercentage ?? 0}%</strong>
              </p>
            </div>
            <Link
              to="/contributions"
              className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1"
            >
              Full Analytics <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {heatmap && (
            <ContributionHeatmap
              days={heatmap.days}
              selectedDate={selectedDay}
              onSelectDate={handleSelectDate}
              compact
            />
          )}
        </div>

        <div className="tf-card p-5 sm:p-6 min-w-0 flex flex-col">
          <div className="mb-4">
            <h2 className="font-display font-bold text-base text-ink">Weekly Analytics</h2>
            <p className="text-xs text-muted mt-0.5">Last 7 days completed vs pending</p>
          </div>
          <div className="h-56 w-full flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.weeklyChart || []} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: axisColor }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: axisColor }} axisLine={false} tickLine={false} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(156,158,166,0.08)' }} />
                <Bar dataKey="completed" name="Completed" fill={completedColor} radius={[5, 5, 0, 0]} />
                <Bar dataKey="pending" name="Pending" fill={pendingColor} radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {selectedDay && (
        <DayActivityPanel
          detail={dayDetail}
          loading={dayLoading}
          onClose={() => {
            setSelectedDay(null);
            setDayDetail(null);
          }}
        />
      )}

      {/* Today's Tasks & Upcoming Deadlines */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Today's Tasks */}
        <div className="tf-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display font-bold text-base text-ink">
              Today&apos;s Tasks ({data?.todaysTasks?.length || 0})
            </h2>
            <Link to="/tasks" className="text-xs font-semibold text-primary hover:underline">
              View All
            </Link>
          </div>
          <QuickTaskBar
            scope="personal"
            categories={categories}
            defaultDatePreset="today"
            placeholder="Quick-add a task for today…"
            onCreated={loadDashboard}
            onOpenDetailed={(draft) => {
              setDraftTask(draft);
              setModalOpen(true);
            }}
          />
          {!data?.todaysTasks?.length ? (
            <EmptyState
              icon={CheckCircle2}
              title="Clear schedule today"
              description="No tasks are scheduled for today. Add one to keep your streak moving."
            />
          ) : (
            <div className="space-y-2.5">
              {data.todaysTasks.map((t) => (
                <div
                  key={t._id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-elevated border border-line hover:border-primary/35 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => handleToggleTask(t._id)}
                    className="flex items-center gap-2.5 text-left min-w-0 flex-1 group"
                  >
                    {t.status === 'completed' ? (
                      <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-muted group-hover:text-primary shrink-0 transition-colors" />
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

        {/* Upcoming Deadlines */}
        <div className="tf-card p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="font-display font-bold text-base text-ink flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-accent" /> Upcoming Deadlines
            </h2>
            <Link to="/calendar" className="text-xs font-semibold text-primary hover:underline">
              Calendar
            </Link>
          </div>
          {!data?.upcomingDeadlines?.length ? (
            <EmptyState
              icon={CalendarClock}
              title="No urgent deadlines"
              description="You have no upcoming deadlines due this week."
            />
          ) : (
            <div className="space-y-2.5">
              {data.upcomingDeadlines.map((t) => (
                <div
                  key={t._id}
                  className="p-3.5 rounded-xl bg-elevated border border-line"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-ink truncate">{t.title}</span>
                    <PriorityBadge priority={t.priority} />
                  </div>
                  <p className="text-xs text-muted mt-1">
                    Due {new Date(t.deadline || t.dueDate).toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Group Activity, Recent Activity & Recent Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Personal Activity */}
        <div className="tf-card p-5 sm:p-6">
          <h2 className="font-display font-bold text-base text-ink flex items-center gap-2 mb-4">
            <Activity className="w-4 h-4 text-primary" /> Recent Activity
          </h2>
          {!data?.recentActivity?.length ? (
            <p className="text-xs text-muted py-4">No recent activity logged yet.</p>
          ) : (
            <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
              {data.recentActivity.slice(0, 6).map((a) => (
                <div key={a._id} className="text-xs border-l-2 border-primary/40 pl-3 py-0.5">
                  <p className="text-ink leading-relaxed">{a.description}</p>
                  <span className="text-[11px] text-muted mt-0.5 block">
                    {new Date(a.occurredAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Group Activity */}
        <div className="tf-card p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display font-bold text-base text-ink flex items-center gap-2">
              <Users className="w-4 h-4 text-primary" /> Group Activity
            </h2>
            <Link to="/groups" className="text-xs font-semibold text-primary hover:underline">
              Workspaces
            </Link>
          </div>
          {!data?.groupActivitySummary?.length ? (
            <p className="text-xs text-muted py-4">No group workspace activity yet.</p>
          ) : (
            <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
              {data.groupActivitySummary.slice(0, 5).map((g) => (
                <div
                  key={g._id}
                  className="p-2.5 rounded-xl bg-elevated border border-line text-xs text-ink"
                >
                  <span className="inline-block px-2 py-0.5 rounded-md bg-primary-soft text-primary font-semibold mr-1.5">
                    {g.group?.name || 'Workspace'}
                  </span>
                  <span className="text-muted">{g.description}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Notifications */}
        <div className="tf-card p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display font-bold text-base text-ink flex items-center gap-2">
              <Bell className="w-4 h-4 text-accent" /> Notifications
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary-soft text-primary">
                  {unreadCount}
                </span>
              )}
            </h2>
            <Link to="/notifications" className="text-xs font-semibold text-primary hover:underline">
              All
            </Link>
          </div>
          {!notifications?.length ? (
            <p className="text-xs text-muted py-4">You&apos;re all caught up.</p>
          ) : (
            <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
              {notifications.slice(0, 4).map((n) => (
                <Link
                  key={n._id}
                  to={n.link || '/notifications'}
                  className={`block p-3 rounded-xl border text-xs transition-colors ${
                    n.isRead
                      ? 'bg-elevated border-line hover:bg-subtle/60'
                      : 'bg-primary-soft/45 border-primary/25 hover:bg-primary-soft/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-ink truncate">{n.title}</p>
                    {!n.isRead && <span className="w-2 h-2 rounded-full bg-primary shrink-0" />}
                  </div>
                  <p className="text-muted line-clamp-2 mt-1">{n.message}</p>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
      <TaskModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setDraftTask(null);
        }}
        initialDraft={draftTask}
        categories={categories}
        onCategoryCreated={loadDashboard}
        onSaved={loadDashboard}
      />
    </div>
  );
}
