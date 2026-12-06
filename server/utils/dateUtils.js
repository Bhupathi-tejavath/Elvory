/**
 * Timezone-safe calendar helpers for streaks, heatmaps, and daily goals.
 */

function isValidTimezone(tz) {
  if (!tz || typeof tz !== 'string') return false;
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

function safeTimezone(tz) {
  return isValidTimezone(tz) ? tz : 'UTC';
}

/**
 * Formats a Date as YYYY-MM-DD in the given IANA timezone.
 */
function formatDateKey(dateInput, timeZone = 'UTC') {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return null;
  const tz = safeTimezone(timeZone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  return `${map.year}-${map.month}-${map.day}`;
}

/**
 * Formats HH:mm in the given IANA timezone.
 */
function formatTimeKey(dateInput, timeZone = 'UTC') {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const tz = safeTimezone(timeZone);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  return `${map.hour}:${map.minute}`;
}

function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function getDaysInYear(year) {
  return isLeapYear(year) ? 366 : 365;
}

/**
 * Generates all YYYY-MM-DD keys for a given year (365 or 366 days).
 */
function getYearDateKeys(year) {
  const keys = [];
  const totalDays = getDaysInYear(year);
  const start = Date.UTC(year, 0, 1);
  for (let i = 0; i < totalDays; i += 1) {
    const d = new Date(start + i * 86400000);
    keys.push(d.toISOString().slice(0, 10));
  }
  return keys;
}

/**
 * Steps a YYYY-MM-DD date string by deltaDays using UTC calendar arithmetic.
 */
function addDaysToDateKey(dateKey, deltaDays) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

/**
 * Returns the day of week (0=Sun..6=Sat) in the given timezone.
 */
function getDayOfWeekInTz(dateInput, timeZone = 'UTC') {
  const key = formatDateKey(dateInput, timeZone);
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/**
 * Formats a human-readable date & time string in the given IANA timezone.
 */
function formatDateTimeInTz(dateInput, timeZone = 'UTC') {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '';
  const tz = safeTimezone(timeZone);
  return `${formatDateKey(date, tz)} ${formatTimeKey(date, tz)} (${tz})`;
}

/**
 * Checks whether currentHm (HH:mm) is within [targetHm, targetHm + windowMinutes)
 * on the same local calendar day (handles HH:mm wraparound safely).
 */
function isWithinReminderWindow(currentHm, targetHm, windowMinutes = 15) {
  if (!currentHm || !targetHm) return false;
  const [ch, cm] = currentHm.split(':').map(Number);
  const [th, tm] = targetHm.split(':').map(Number);
  if ([ch, cm, th, tm].some((n) => Number.isNaN(n))) return false;
  const currentTotal = ch * 60 + cm;
  const targetTotal = th * 60 + tm;
  const diff = currentTotal - targetTotal;
  return diff >= 0 && diff < windowMinutes;
}

module.exports = {
  isValidTimezone,
  safeTimezone,
  formatDateKey,
  formatTimeKey,
  formatDateTimeInTz,
  isWithinReminderWindow,
  isLeapYear,
  getDaysInYear,
  getYearDateKeys,
  addDaysToDateKey,
  getDayOfWeekInTz,
};
