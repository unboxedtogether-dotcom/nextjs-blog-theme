import test from 'node:test';
import assert from 'node:assert/strict';
import { CAMPAIGN, campaignDay, campaignPhase, countdownLabel, daysUntilLaunch, suggestedStartDate } from '../utils/barcode-challenge/campaign.mjs';

test('campaign launches on Monday 4 January 2027 at midnight UK time', () => {
  assert.equal(CAMPAIGN.launchDate, '2027-01-04');
  assert.equal(new Date(CAMPAIGN.launchAt).getUTCDay(), 1);
  assert.equal(CAMPAIGN.endDate, '2027-02-02');
});

test('phase and countdown follow UK dates', () => {
  assert.equal(campaignPhase(new Date('2026-12-17T12:00:00Z')), 'upcoming');
  assert.equal(daysUntilLaunch(new Date('2026-12-17T12:00:00Z')), 18);
  assert.equal(countdownLabel(new Date('2026-12-17T12:00:00Z')), '18 days to go');
  assert.equal(countdownLabel(new Date('2027-01-03T12:00:00Z')), 'Starts tomorrow');
  // 23:30 UTC on 3 January is still 3 January in London (GMT).
  assert.equal(campaignPhase(new Date('2027-01-03T23:30:00Z')), 'upcoming');
  assert.equal(campaignPhase(new Date('2027-01-04T00:00:00Z')), 'live');
  assert.equal(campaignDay(new Date('2027-01-04T09:00:00Z')), 1);
  assert.equal(campaignDay(new Date('2027-02-02T09:00:00Z')), 30);
  assert.equal(campaignPhase(new Date('2027-02-03T09:00:00Z')), 'ended');
  assert.equal(countdownLabel(new Date('2027-02-03T09:00:00Z')), '');
});

test('members are offered the launch date until it arrives', () => {
  assert.equal(suggestedStartDate('2026-12-17'), '2027-01-04');
  assert.equal(suggestedStartDate('2027-01-10'), '2027-01-10');
});
