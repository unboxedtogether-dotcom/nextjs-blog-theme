// The January 2027 Barcode Challenge campaign. This is the only place the
// launch date is set: the banner, landing page, member pages, Library,
// emails and social metadata all read it from here.
//
// The campaign starts at midnight UK time on the launch date. In January
// the UK is on GMT, so that is 00:00 UTC (7pm the evening before on US
// Eastern time). Members can still choose a different start date.

import { addDays, daysBetween, ukToday } from './schedule.mjs';

export const CAMPAIGN = {
  id: 'january-2027',
  name: 'The 30-Day Barcode Challenge',
  launchDate: '2027-01-04',
  launchAt: '2027-01-04T00:00:00Z',
  // Written out in full so UK and US visitors read the same date.
  launchLabel: 'Monday 4 January 2027',
  launchShort: '4 January 2027',
  timeNote: 'Starts at midnight UK time (GMT).',
  // Last day of the shared 30 days.
  endDate: addDays('2027-01-04', 29),
  path: '/barcode-challenge',
};

export const campaignEndLabel = new Date(`${CAMPAIGN.endDate}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

// 'upcoming' before launch, 'live' during the shared 30 days, then 'ended'.
export function campaignPhase(now = new Date()) {
  const today = ukToday(now);
  if (today < CAMPAIGN.launchDate) return 'upcoming';
  if (today <= CAMPAIGN.endDate) return 'live';
  return 'ended';
}

export function daysUntilLaunch(now = new Date()) {
  return Math.max(0, daysBetween(ukToday(now), CAMPAIGN.launchDate));
}

// Day of the shared campaign (1-30) while it is live.
export function campaignDay(now = new Date()) {
  return campaignPhase(now) === 'live' ? daysBetween(CAMPAIGN.launchDate, ukToday(now)) + 1 : 0;
}

// Short countdown wording, e.g. "18 days to go", "Starts tomorrow".
export function countdownLabel(now = new Date()) {
  const phase = campaignPhase(now);
  if (phase === 'live') return `Day ${campaignDay(now)} of 30 — it is not too late to join`;
  if (phase === 'ended') return '';
  const days = daysUntilLaunch(now);
  if (days === 0) return 'Starts today';
  if (days === 1) return 'Starts tomorrow';
  return `${days} days to go`;
}

// The start date a member is offered by default: the campaign launch while
// it is still ahead, otherwise today.
export function suggestedStartDate(today) {
  return today < CAMPAIGN.launchDate ? CAMPAIGN.launchDate : today;
}
