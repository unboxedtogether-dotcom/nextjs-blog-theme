// Reporting periods for the team dashboard. Every period is worked out in
// Europe/London time, so "Today" and "This year" follow UK calendar days
// (including British Summer Time), and the rolling periods say exactly how
// many days they cover. Pure functions, unit tested directly.

export const REPORT_ZONE = 'Europe/London';
const DAY = 86400000;

export const reportingPeriods = {
  today: 'Today',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
  year: 'This year',
  all: 'All time',
  custom: 'Custom date range',
};

// The UK calendar date (YYYY-MM-DD) of an instant.
export function londonDate(instant = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: REPORT_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(instant));
  const get = (type) => parts.find((part) => part.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

// The instant UK midnight starts on a calendar date, as an ISO string.
export function londonMidnight(date) {
  const guess = Date.parse(`${date}T00:00:00Z`);
  // The offset is 0 (GMT) or 1 hour (BST); try both and keep the one that lands on that date at 00:00.
  for (const offset of [0, 3600000, -3600000]) {
    const instant = guess - offset;
    const hour = new Intl.DateTimeFormat('en-GB', { timeZone: REPORT_ZONE, hour: '2-digit', hourCycle: 'h23' }).format(new Date(instant));
    if (londonDate(instant) === date && Number(hour) === 0) return new Date(instant).toISOString();
  }
  return new Date(guess).toISOString();
}

export const addDays = (date, count) => new Date(Date.parse(`${date}T00:00:00Z`) + count * DAY).toISOString().slice(0, 10);
const validDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

/**
 * Start (inclusive) and end (exclusive) instants for a reporting period, the
 * chart bucket size and a plain-English description.
 * Rolling periods include today: "Last 7 days" is today and the 6 days before.
 */
export function periodRange(period = '30d', { from, to } = {}, now = Date.now()) {
  const today = londonDate(now);
  const tomorrow = addDays(today, 1);
  const end = londonMidnight(tomorrow);
  const rolling = (days) => ({ startDate: addDays(today, -(days - 1)), endDate: today });
  let range;
  if (period === 'today') range = { startDate: today, endDate: today };
  else if (period === '7d') range = rolling(7);
  else if (period === '90d') range = rolling(90);
  else if (period === 'year') range = { startDate: `${today.slice(0, 4)}-01-01`, endDate: today };
  else if (period === 'all') range = { startDate: null, endDate: today };
  else if (period === 'custom') {
    if (!validDate(from) || !validDate(to) || from > to) return { error: 'Choose a start date on or before the end date.' };
    range = { startDate: from, endDate: to > today ? today : to };
  } else range = rolling(30);
  const key = reportingPeriods[period] ? period : '30d';
  const start = range.startDate ? londonMidnight(range.startDate) : null;
  const finish = key === 'custom' ? londonMidnight(addDays(range.endDate, 1)) : end;
  const days = range.startDate ? Math.round((Date.parse(`${range.endDate}T00:00:00Z`) - Date.parse(`${range.startDate}T00:00:00Z`)) / DAY) + 1 : null;
  const bucket = days === null ? 'month' : days <= 1 ? 'hour' : days <= 62 ? 'day' : days <= 200 ? 'week' : 'month';
  return {
    period: key,
    label: key === 'custom' ? `${range.startDate} to ${range.endDate}` : reportingPeriods[key],
    start,
    end: finish,
    startDate: range.startDate,
    endDate: range.endDate,
    days,
    bucket,
  };
}
