import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  campaign, pagePath, receiveAnalyticsReady, referrerOrigin, rememberCheckout, setPreference,
  track, trackObservedOrders, trackPublicPage,
} from '../utils/analytics.mjs';

test('analytics uses public route templates and approved campaign/referrer values', () => {
  assert.equal(pagePath('/barcode-challenge'), '/barcode-challenge');
  assert.equal(pagePath('/education/[slug]'), '/education/detail');
  for (const path of ['/education/private-slug', '/members/profile', '/members/admin', '/join-us/questionnaire', '/auth/confirm', '/onboarding']) {
    assert.equal(pagePath(path), null);
  }
  assert.deepEqual(campaign('?utm_source=Instagram&utm_medium=paid-social&utm_campaign=barcode-challenge&utm_content=person@example.test&email=person@example.test'), {
    utm_source: 'instagram', utm_medium: 'paid_social', utm_campaign: 'barcode_challenge',
  });
  assert.equal(referrerOrigin('https://l.facebook.com/path?email=person@example.test'), 'https://facebook.com');
  assert.equal(referrerOrigin('https://person.private.test/token?email=person@example.test'), 'https://external-referral.invalid/');
  assert.equal(referrerOrigin('https://checkout.stripe.com/receipt'), '');
});

test('Metricool social campaign tags are accepted and anything else is dropped', () => {
  for (const source of ['metricool', 'threads']) {
    for (const content of ['post', 'reel']) {
      const tags = { utm_source: source, utm_medium: 'social', utm_campaign: 'barcode_challenge_2027', utm_content: content };
      assert.deepEqual(campaign(`?${new URLSearchParams(tags)}`), tags);
      assert.deepEqual(campaign(`?${new URLSearchParams({ ...tags, utm_term: 'x', email: 'person@example.test', gclid: 'x' })}`), tags);
    }
  }
  assert.deepEqual(campaign('?utm_source=threads.net&utm_medium=social-post&utm_campaign=barcode_challenge_2028&utm_content=person@example.test'), {});
});

function storage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

test('consent gates analytics and confirmed live orders and refunds are deduplicated', (t) => {
  const origin = 'https://unboxedtogether.com';
  const captured = [];
  const contentWindow = { postMessage: (event) => captured.push(event) };
  const frame = { setAttribute() {}, addEventListener() {}, remove() {}, contentWindow };
  const previousEnv = { NODE_ENV: process.env.NODE_ENV, NEXT_PUBLIC_ANALYTICS_PRODUCTION: process.env.NEXT_PUBLIC_ANALYTICS_PRODUCTION };
  process.env.NODE_ENV = 'production';
  process.env.NEXT_PUBLIC_ANALYTICS_PRODUCTION = '1';
  globalThis.window = {
    location: { origin, pathname: '/barcode-challenge' },
    localStorage: storage(), sessionStorage: storage(), dispatchEvent() {},
  };
  globalThis.document = { body: { append() {} }, createElement: () => frame };
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const path = '/barcode-challenge';
  const sendReady = () => receiveAnalyticsReady({ source: contentWindow, origin, data: 'ut-analytics-ready' });
  trackPublicPage(path, path);
  sendReady();
  assert.equal(captured.length, 0);

  setPreference('rejected');
  track('barcode_signup_click');
  assert.equal(captured.length, 0);
  setPreference('accepted');
  trackPublicPage(path, path);
  trackPublicPage(path, path);
  sendReady();
  assert.deepEqual(captured.map(({ name }) => name), ['page_view', 'barcode_page_view']);

  window.location.pathname = '/members/purchases';
  trackPublicPage(null, window.location.pathname);
  const id = '2e291b07-6797-4d05-8a87-93f3f62efa8d';
  const order = { id, amount: 499, currency: 'gbp', paid_at: '2026-12-22', state: 'paid', livemode: true, email: 'person@example.test' };
  rememberCheckout(id);
  trackObservedOrders([{ ...order, livemode: false }, { ...order, state: 'pending' }]);
  assert.equal(captured.length, 2);
  trackObservedOrders([order, order]);
  const refund = { ...order, state: 'partially_refunded', refunded: 125 };
  trackObservedOrders([refund, refund]);
  sendReady();
  assert.deepEqual(captured.map(({ name }) => name), ['page_view', 'barcode_page_view', 'purchase', 'refund']);
  assert.equal(captured[2].parameters.value, 4.99);
  assert.equal(captured[2].parameters.transaction_id, id);
  assert.equal(captured[3].parameters.value, 1.25);
  assert.doesNotMatch(JSON.stringify(captured), /person@example|members\/purchases/);

  setPreference('rejected');
  track('barcode_signup_click');
  assert.equal(captured.length, 4);
  assert.equal(window.localStorage.getItem('ut-analytics-visitor'), null);
  assert.equal(window.localStorage.getItem('ut-analytics-purchases'), null);
});
