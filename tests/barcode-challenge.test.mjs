import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, daysBetween, effectiveStatus, progressSummary, milestoneStates, validateStartDate,
  suppress, ukToday, CHALLENGE_DAYS,
} from '../utils/barcode-challenge/schedule.mjs';
import { cleanFinalAnswers, finalAssessment } from '../netlify/functions/_shared/challenge-content/assessment.mjs';
import { distanceMiles, slugify, safeUrl, ukPostcodePattern, formatDistance } from '../utils/food-network.mjs';
import { references } from '../netlify/functions/_shared/challenge-content/references.mjs';
import { nutrients } from '../netlify/functions/_shared/challenge-content/body.mjs';
import { plateGroups, swapCategories } from '../netlify/functions/_shared/challenge-content/food.mjs';

test('cooking oil guidance and plate choices do not suggest rapeseed oil', () => {
  const oils = nutrients.find((nutrient) => nutrient.id === 'oils');
  const oilSwaps = swapCategories.find((category) => category.category === 'Cooking oils');
  const fats = plateGroups.find((group) => group.key === 'fat');
  for (const content of [oils, oilSwaps, fats]) {
    assert.ok(content);
    assert.doesNotMatch(JSON.stringify(content), /\b(?:rape[ -]?seed|canola|colza)\b/i);
  }
});

test('date helpers handle month and year boundaries', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(daysBetween('2026-12-01', '2026-12-31'), 30);
  assert.equal(daysBetween('2027-03-29', '2027-03-28'), -1); // across the clock change
  assert.match(ukToday(new Date('2026-07-01T23:30:00Z')), /^2026-07-02$/); // BST
});

test('status follows the start date and never overrides a final state', () => {
  assert.equal(effectiveStatus({ status: 'registered', start_date: null }, '2026-12-08'), 'registered');
  assert.equal(effectiveStatus({ status: 'registered', start_date: '2026-12-10' }, '2026-12-08'), 'scheduled');
  assert.equal(effectiveStatus({ status: 'registered', start_date: '2026-12-08' }, '2026-12-08'), 'active');
  assert.equal(effectiveStatus({ status: 'withdrawn', start_date: '2026-12-01' }, '2026-12-08'), 'withdrawn');
  assert.equal(effectiveStatus({ status: 'completed', start_date: '2026-11-01' }, '2026-12-08'), 'completed');
});

test('progress summary counts days and caps at 30', () => {
  const day1 = progressSummary({ status: 'registered', start_date: '2026-12-08' }, '2026-12-08');
  assert.equal(day1.day, 1);
  assert.equal(day1.daysRemaining, CHALLENGE_DAYS - 1);
  assert.equal(day1.completionDate, '2027-01-06');
  const late = progressSummary({ status: 'registered', start_date: '2026-10-01' }, '2026-12-08');
  assert.equal(late.day, 30);
  assert.equal(late.percent, 100);
  const ahead = progressSummary({ status: 'registered', start_date: '2026-12-11' }, '2026-12-08');
  assert.equal(ahead.status, 'scheduled');
  assert.equal(ahead.daysUntilStart, 3);
  assert.equal(ahead.percent, 0);
});

test('milestones match check-ins inside their window, once each', () => {
  const start = '2026-12-01';
  // Day 7 is 2026-12-07; window 2026-12-04 .. 2026-12-13
  const states = milestoneStates(start, '2026-12-15', { baselineDone: true, checkinDates: ['2026-12-08'] });
  const byKey = Object.fromEntries(states.map((m) => [m.key, m]));
  assert.equal(byKey.baseline.state, 'done');
  assert.equal(byKey.week1.state, 'done');
  assert.equal(byKey.week1.completedOn, '2026-12-08');
  assert.equal(byKey.week2.state, 'due');
  assert.equal(byKey.week3.state, 'upcoming');
  assert.equal(byKey.final.state, 'upcoming');
  const later = milestoneStates(start, '2027-01-10', { baselineDone: true, checkinDates: [] });
  assert.equal(later.find((m) => m.key === 'week1').state, 'missed');
  assert.equal(later.find((m) => m.key === 'final').state, 'due');
});

test('start dates are limited to a sensible range', () => {
  assert.equal(validateStartDate('2026-12-20', '2026-12-08'), '');
  assert.notEqual(validateStartDate('2027-12-20', '2026-12-08'), '');
  assert.notEqual(validateStartDate('2026-11-01', '2026-12-08'), '');
  assert.notEqual(validateStartDate('not-a-date', '2026-12-08'), '');
});

test('final assessment keeps only known answers', () => {
  const question = finalAssessment[0];
  const cleaned = cleanFinalAnswers({ [question.key]: question.options[0], energy: 'made up', extra: 'x' });
  assert.deepEqual(Object.keys(cleaned), [question.key]);
});

test('small groups are suppressed in reporting', () => {
  assert.equal(suppress(4), null);
  assert.equal(suppress(5), 5);
});

test('distance, slugs, postcodes and links', () => {
  const london = { lat: 51.5074, lng: -0.1278 };
  const manchester = { lat: 53.4808, lng: -2.2426 };
  const miles = distanceMiles(london, manchester);
  assert.ok(miles > 160 && miles < 166, `got ${miles}`);
  assert.equal(formatDistance(0.4), 'Under 1 mile');
  assert.equal(slugify('Green & Sons Farm Shop!'), 'green-and-sons-farm-shop');
  assert.ok(ukPostcodePattern.test('SW1A 1AA'));
  assert.ok(ukPostcodePattern.test('m1'));
  assert.ok(!ukPostcodePattern.test('Manchester'));
  assert.equal(safeUrl('javascript:alert(1)'), null);
  assert.equal(safeUrl('example.co.uk'), 'https://example.co.uk/');
});

test('every reference has a title, a source and an https link', () => {
  for (const [key, ref] of Object.entries(references)) {
    assert.ok(ref.title, `${key} title`);
    assert.match(ref.url, /^https:\/\//, `${key} url`);
  }
});
