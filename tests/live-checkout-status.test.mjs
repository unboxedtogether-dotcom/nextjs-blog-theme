import { test } from 'node:test';
import assert from 'node:assert/strict';
import { credentialKind, liveCheckoutStatus } from '../netlify/functions/_shared/education.mjs';

const withEnv = (env, run) => {
  const keys = ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'EDUCATION_LIVE_CHECKOUT'];
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  for (const key of keys) { if (env[key] === undefined) delete process.env[key]; else process.env[key] = env[key]; }
  try { return run(); } finally { for (const key of keys) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; } }
};

test('credential kinds are named by prefix only', () => {
  assert.equal(credentialKind(''), 'not set');
  assert.equal(credentialKind('sk_live_abc'), 'live secret key');
  assert.equal(credentialKind('pk_live_abc'), 'live publishable key');
  assert.equal(credentialKind('rk_live_abc'), 'live restricted key');
  assert.equal(credentialKind('mk_abc'), 'unrecognised value');
});

test('the live checklist explains each missing requirement without exposing values', () => {
  const secret = 'pk_live_SHOULD_NOT_APPEAR';
  const status = withEnv({ STRIPE_SECRET_KEY: secret, STRIPE_WEBHOOK_SECRET: 'whsec_x ', EDUCATION_LIVE_CHECKOUT: 'yes' }, () => liveCheckoutStatus('production'));
  assert.deepEqual(status.map((item) => item.ok), [true, false, false, false]);
  assert.equal(status[2].found, 'live publishable key');
  assert.equal(status[3].found, 'value has extra spaces');
  assert.ok(!JSON.stringify(status).includes('SHOULD_NOT_APPEAR'));
  const ready = withEnv({ STRIPE_SECRET_KEY: 'sk_live_x', STRIPE_WEBHOOK_SECRET: 'whsec_x', EDUCATION_LIVE_CHECKOUT: 'approved' }, () => liveCheckoutStatus('production'));
  assert.ok(ready.every((item) => item.ok));
});
