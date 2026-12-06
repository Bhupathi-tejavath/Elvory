import { lazy, Suspense, useEffect, useState } from 'react';
import { Flame, Trophy, CalendarCheck, CheckCircle2, Sparkles, Award } from 'lucide-react';
import api from '../services/api';
import { ErrorState, LoadingSpinner, Skeleton } from '../components/ui/Common';
import { useToast } from '../context/ToastContext';

const ContributionHeatmap = lazy(() => import('../components/heatmap/ContributionHeatmap'));
const DayActivityPanel = lazy(() => import('../components/heatmap/DayActivityPanel'));

const MONTHS = [
  { value: '', label: 'Full Year' },
  { value: '1', label: 'January' },
  { value: '2', label: 'February' },
  { value: '3', label: 'March' },
  { value: '4', label: 'April' },
  { value: '5', label: 'May' },
  { value: '6', label: 'June' },
  { value: '7', label: 'July' },
  { value: '8', label: 'August' },
  { value: '9', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
];

export default function ContributionsPage() {
  const toast = useToast();
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const [month, setMonth] = useState('');
  const [heatmap, setHeatmap] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedDay, setSelectedDay] = useState(null);
  const [dayDetail, setDayDetail] = useState(null);
  const [dayLoading, setDayLoading] = useState(false);

  const loadHeatmap = async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/analytics/heatmap', {
        params: { year, month: month || undefined },
      });
      setHeatmap(data);
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to load contribution heatmap';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHeatmap();
  }, [year, month]);

  const handleSelectDate = async (dateKey) => {
    setSelectedDay(dateKey);
    setDayLoading(true);
    try {
      const { data } = await api.get(`/analytics/day/${dateKey}`);
      setDayDetail(data);
    } catch {
      toast.error('Unable to load day details');
    } finally {
      setDayLoading(false);
    }
  };

  const metrics = heatmap?.metrics || {};
  const yearOptions = [currentYear - 2, currentYear - 1, currentYear];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">
            Contributions &amp; Streaks
          </h1>
          <p className="text-sm text-muted mt-1">
            Daily completion intensity across {heatmap?.totalDaysInYear || 365} days ({heatmap?.timezone || 'UTC'}).
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <select
            aria-label="Select year"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="tf-select font-medium bg-card"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          <select
            aria-label="Select month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="tf-select font-medium bg-card"
          >
            {MONTHS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Metrics cards */}
      <div className="grid grid-cols-1 min-[350px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3.5 sm:gap-4">
        {[
          { label: 'Current Streak', value: `${metrics.currentStreak ?? 0}d`, icon: Flame, tone: 'bg-accent-soft text-accent' },
          { label: 'Longest Streak', value: `${metrics.longestStreak ?? 0}d`, icon: Trophy, tone: 'bg-primary-soft text-primary' },
          { label: 'Active Days', value: metrics.totalActiveDays ?? 0, icon: CalendarCheck, tone: 'bg-secondary-soft text-primary' },
          { label: 'Completed Tasks', value: metrics.totalCompletedTasks ?? 0, icon: CheckCircle2, tone: 'bg-primary-soft text-primary' },
          { label: 'Perfect Days', value: metrics.perfectDays ?? 0, icon: Sparkles, tone: 'bg-accent-soft text-accent' },
          { label: 'Consistency', value: `${metrics.consistencyScore ?? 0}%`, icon: Award, tone: 'bg-secondary-soft text-primary' },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="tf-card p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted leading-tight">{item.label}</span>
                <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${item.tone}`}>
                  <Icon className="w-3.5 h-3.5" />
                </span>
              </div>
              <p className="font-display text-2xl font-bold mt-2.5 text-ink tabular-nums">{item.value}</p>
            </div>
          );
        })}
      </div>

      {/* Heatmap Card */}
      <div className="tf-card p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="font-display font-bold text-base text-ink">
            {year} {month ? `— ${MONTHS.find((m) => m.value === month)?.label}` : 'Yearly Activity Grid'}
          </h2>
          {heatmap?.todayKey && (
            <span className="text-xs text-muted px-2.5 py-1 rounded-full bg-elevated border border-line">
              Today: <strong className="text-ink font-mono">{heatmap.todayKey}</strong>
            </span>
          )}
        </div>

        {loading ? (
          <LoadingSpinner label="Calculating contribution grid..." />
        ) : error ? (
          <ErrorState title="Could not load heatmap" description={error} onRetry={loadHeatmap} />
        ) : (
          <Suspense fallback={<Skeleton className="h-44 w-full" />}>
            <ContributionHeatmap
              days={heatmap?.days || []}
              selectedDate={selectedDay}
              onSelectDate={handleSelectDate}
              month={month ? Number(month) : null}
            />
          </Suspense>
        )}
      </div>

      {selectedDay && (
        <Suspense fallback={<Skeleton className="h-32 w-full" />}>
          <DayActivityPanel
            detail={dayDetail}
            loading={dayLoading}
            onClose={() => {
              setSelectedDay(null);
              setDayDetail(null);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
