import { useMemo, useState } from 'react';
import { Calendar, Sparkles } from 'lucide-react';

const LEVEL_CLASSES = {
  0: 'bg-[#E5E6EA] dark:bg-[#1C1E24] border border-[#D4D6DC]/80 dark:border-[#2A2D35]',
  1: 'bg-[#F3D9C9] dark:bg-[#3A2418] border border-[#E6BEA6]/80 dark:border-[#543422]',
  2: 'bg-[#E5B08F] dark:bg-[#613821] border border-[#D89870]/80 dark:border-[#7E492B]',
  3: 'bg-[#CF7D4E] dark:bg-[#94512C] border border-[#B86435]/80 dark:border-[#B56538]',
  4: 'bg-[#B85526] dark:bg-[#CA713D] border border-[#96421B]/80 dark:border-[#E28B55]',
  5: 'bg-[#8B3A14] dark:bg-[#EB945C] border border-[#6E2C0D] dark:border-[#F7B688] shadow-[0_0_10px_-2px_rgba(217,125,72,0.5)]',
};

const LEVEL_TOOLTIPS = [
  '0% completed',
  '1–25% completed',
  '26–50% completed',
  '51–75% completed',
  '76–99% completed',
  '100% Perfect Day',
];

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAY_ROWS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function ContributionHeatmap({
  days = [],
  selectedDate,
  onSelectDate,
  month = null,
  compact = false,
}) {
  const [activeDay, setActiveDay] = useState(null);

  const weeks = useMemo(() => {
    if (!days.length) return [];
    const cols = [];
    const firstDate = new Date(`${days[0].date}T00:00:00Z`);
    const leadingEmpty = firstDate.getUTCDay();

    let currentCol = new Array(leadingEmpty).fill(null);
    for (const day of days) {
      currentCol.push(day);
      if (currentCol.length === 7) {
        cols.push(currentCol);
        currentCol = [];
      }
    }
    if (currentCol.length > 0) {
      while (currentCol.length < 7) currentCol.push(null);
      cols.push(currentCol);
    }
    return cols;
  }, [days]);

  const monthLabels = useMemo(() => {
    const labels = [];
    let lastMonth = -1;
    weeks.forEach((col, colIndex) => {
      const firstValid = col.find(Boolean);
      if (!firstValid) return;
      const m = Number(firstValid.date.slice(5, 7)) - 1;
      if (m !== lastMonth) {
        labels.push({ colIndex, label: MONTH_NAMES[m] });
        lastMonth = m;
      }
    });
    return labels;
  }, [weeks]);

  const inspectedDay = useMemo(() => {
    if (activeDay) return activeDay;
    if (selectedDate) return days.find((d) => d.date === selectedDate) || null;
    return null;
  }, [activeDay, selectedDate, days]);

  const isSingleMonth = Boolean(month);
  const colCount = Math.max(1, weeks.length);

  return (
    <div className="relative min-w-0 w-full">
      {/* Modern Live Inspection Bar */}
      <div
        role="status"
        aria-live="polite"
        className="mb-4 min-h-[42px] px-3.5 py-2 rounded-2xl bg-gradient-to-r from-elevated via-elevated to-primary-soft/30 border border-line flex flex-wrap items-center justify-between gap-2.5 text-xs"
      >
        {inspectedDay ? (
          <>
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="inline-flex items-center gap-1.5 font-semibold text-ink font-mono px-2 py-0.5 rounded-lg bg-card border border-line">
                <Calendar className="w-3 h-3 text-primary" />
                {inspectedDay.date}
              </span>
              {inspectedDay.isToday && (
                <span className="px-2 py-0.5 rounded-full bg-accent-soft text-accent font-semibold text-[10px]">
                  Today
                </span>
              )}
              {inspectedDay.isFuture ? (
                <span className="text-muted">Upcoming date</span>
              ) : (
                <span className="text-muted">
                  <strong className="text-ink tabular-nums">{inspectedDay.completedCount}</strong> of{' '}
                  <strong className="text-ink tabular-nums">{inspectedDay.totalCount}</strong> tasks completed
                </span>
              )}
            </div>
            {!inspectedDay.isFuture && (
              <div className="flex items-center gap-2">
                <div className="hidden sm:block w-20 h-1.5 rounded-full bg-subtle overflow-hidden">
                  <div
                    className="h-full bg-primary rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, inspectedDay.completionPercentage || 0)}%` }}
                  />
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary-soft text-primary font-semibold tabular-nums">
                  {inspectedDay.completionPercentage === 100 && <Sparkles className="w-3 h-3" />}
                  {inspectedDay.completionPercentage}%
                </span>
              </div>
            )}
          </>
        ) : (
          <span className="text-muted flex items-center gap-2">
            <Calendar className="w-3.5 h-3.5 text-primary shrink-0" />
            Hover, focus, or click any square to inspect daily task momentum.
          </span>
        )}
      </div>

      {/* Full-width Fluid Grid (horizontally scrollable only on ultra-narrow viewports) */}
      <div className="w-full overflow-x-auto pb-2">
        <div
          className={
            isSingleMonth
              ? 'w-full max-w-md mx-auto'
              : compact
              ? 'w-full min-w-[580px]'
              : 'w-full min-w-[680px]'
          }
        >
          {/* Month Labels aligned proportionally to week columns */}
          {!isSingleMonth && (
            <div className="flex items-center gap-2 mb-2">
              <div className="w-7 shrink-0" aria-hidden="true" />
              <div className="relative flex-1 h-4 text-[11px] text-muted">
                {monthLabels.map((ml) => (
                  <span
                    key={`${ml.label}-${ml.colIndex}`}
                    style={{ left: `${(ml.colIndex / colCount) * 100}%` }}
                    className="absolute top-0 font-semibold tracking-tight whitespace-nowrap"
                  >
                    {ml.label}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-stretch gap-2 w-full">
            {/* Weekday Labels */}
            <div className="grid grid-rows-7 gap-[3px] sm:gap-1 w-7 shrink-0 text-[10px] text-muted font-medium">
              {WEEKDAY_ROWS.map((dayName, idx) => (
                <div key={dayName} className="flex items-center justify-end pr-1 leading-none">
                  {idx % 2 === 0 || isSingleMonth ? dayName : ''}
                </div>
              ))}
            </div>

            {/* Week Columns filling 100% width */}
            <div
              role="grid"
              aria-label="Yearly productivity contribution grid"
              className="flex-1 grid gap-[3px] sm:gap-1"
              style={{
                gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))`,
              }}
            >
              {weeks.map((col, colIdx) => (
                <div
                  key={colIdx}
                  role="row"
                  className="grid grid-rows-7 gap-[3px] sm:gap-1"
                >
                  {col.map((day, rowIdx) => {
                    if (!day) {
                      return (
                        <div
                          key={`empty-${colIdx}-${rowIdx}`}
                          className="w-full aspect-square rounded-[4px]"
                          aria-hidden="true"
                        />
                      );
                    }

                    const isSelected = selectedDate === day.date;
                    const colorClass = day.isFuture
                      ? 'bg-subtle/35 border border-line/40 opacity-40 cursor-not-allowed'
                      : LEVEL_CLASSES[day.level] || LEVEL_CLASSES[0];

                    const label = day.isFuture
                      ? `${day.date}: Future date`
                      : `${day.date}: ${day.completedCount} of ${day.totalCount} tasks completed (${day.completionPercentage}%)`;

                    return (
                      <button
                        key={day.date}
                        type="button"
                        disabled={day.isFuture}
                        onMouseEnter={() => setActiveDay(day)}
                        onMouseLeave={() => setActiveDay(null)}
                        onFocus={() => setActiveDay(day)}
                        onBlur={() => setActiveDay(null)}
                        onClick={() => !day.isFuture && onSelectDate?.(day.date)}
                        title={label}
                        aria-label={label}
                        aria-pressed={isSelected}
                        className={`relative w-full aspect-square flex items-center justify-center ${
                          isSingleMonth ? 'rounded-lg text-[11px] font-semibold' : 'rounded-[4px]'
                        } transition-all duration-150 ${colorClass} ${
                          !day.isFuture
                            ? 'hover:scale-125 hover:z-10 hover:ring-2 hover:ring-primary/50 focus-visible:scale-125 focus-visible:z-10 cursor-pointer'
                            : ''
                        } ${day.isToday ? 'ring-2 ring-accent ring-offset-1 ring-offset-card z-[1]' : ''} ${
                          isSelected
                            ? 'ring-2 ring-primary ring-offset-1 ring-offset-card scale-125 z-10'
                            : ''
                        }`}
                      >
                        {isSingleMonth && (
                          <span className={day.level >= 4 ? 'text-white' : 'text-ink/80'}>
                            {Number(day.date.slice(8, 10))}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Modern Legend Footer */}
      <div className="mt-3 pt-3 border-t border-line/70 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>Select any past or active day to open the full daily audit</span>
        <div className="flex items-center gap-1.5">
          <span>Less</span>
          {[0, 1, 2, 3, 4, 5].map((lvl) => (
            <span
              key={lvl}
              title={LEVEL_TOOLTIPS[lvl]}
              aria-label={LEVEL_TOOLTIPS[lvl]}
              className={`w-3.5 h-3.5 rounded-[4px] inline-block ${LEVEL_CLASSES[lvl]}`}
            />
          ))}
          <span className="font-semibold text-primary">More</span>
        </div>
      </div>
    </div>
  );
}
