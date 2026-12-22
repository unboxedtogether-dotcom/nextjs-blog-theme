import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import { CAMPAIGN, campaignPhase, countdownLabel } from '../utils/barcode-challenge/campaign.mjs';
import { CAMPAIGN_BANNER_KEY, PROMO_SLOT_KEY, firstPaintScript } from '../utils/first-paint.mjs';

function run(now, { session = {}, local = {}, cookie = '', blocked = false } = {}) {
  const attributes = {};
  const styles = {};
  const storage = (values) => ({ getItem: (key) => { if (blocked) throw new Error('blocked'); return values[key] ?? null; } });
  class FakeDate extends Date { constructor(...args) { super(...(args.length ? args : [now])); } }
  vm.runInNewContext(firstPaintScript, {
    Date: FakeDate, Intl, JSON, Math,
    document: { cookie, documentElement: { setAttribute: (key, value) => { attributes[key] = value; }, style: { setProperty: (key, value) => { styles[key] = value; } } } },
    sessionStorage: storage(session), localStorage: storage(local),
  });
  return { attributes, count: JSON.parse(styles['--campaign-count']) };
}

test('the first-paint banner agrees with the campaign rules every day, either side of UK midnight', () => {
  for (let day = Date.parse('2026-12-01T00:00:00Z'); day < Date.parse('2027-02-10T00:00:00Z'); day += 86400000) {
    for (const now of [new Date(day), new Date(day + 86399000)]) {
      const { attributes, count } = run(now);
      assert.equal(attributes['data-campaign'], campaignPhase(now), now.toISOString());
      assert.equal(count, countdownLabel(now), now.toISOString());
    }
  }
  assert.equal(CAMPAIGN.launchDate, '2027-01-04');
});

test('a closed banner, a stored session and the last promotion slot are remembered', () => {
  const now = new Date('2026-12-22T12:00:00Z');
  assert.equal(run(now, { session: { [CAMPAIGN_BANNER_KEY]: 'closed' } }).attributes['data-campaign'], 'closed');
  assert.equal(run(now).attributes['data-visitor'], undefined);
  assert.equal(run(now, { cookie: 'a=1; nf_jwt=x' }).attributes['data-visitor'], 'member');
  assert.equal(run(now, { local: { 'gotrue.user': '{}' } }).attributes['data-visitor'], 'member');
  assert.equal(run(now, { local: { [PROMO_SLOT_KEY]: 'none' } }).attributes['data-promo'], 'none');
  assert.equal(run(now, { blocked: true }).attributes['data-campaign'], 'upcoming');
});
