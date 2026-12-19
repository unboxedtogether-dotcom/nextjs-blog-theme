import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDatabase } from '@netlify/database';
import { emailDeliveryConfigured } from './email.mjs';
import { liveCheckoutStatus, publications, readyForCheckout, liveCheckoutEnabled } from './education.mjs';
import { productReadiness } from './product-readiness.mjs';
import { stripeClient } from './education-payment.mjs';
import { loadIdentityAccounts } from './identity-accounts.mjs';

const db = getDatabase();
const HOUR = 3600000;
const DAY = 24 * HOUR;

// Status words shown to admins. A setting being present is never enough
// for "Working": each check needs evidence (a successful call, a recent
// successful send, a processed webhook, a stored file).
export const systemStatusLabels = {
  working: 'Working',
  attention: 'Needs attention',
  configuration: 'Configuration required',
  unable: 'Unable to verify',
};

const check = (key, title, status, summary, extra = {}) => ({ key, title, status, label: systemStatusLabels[status], summary, ...extra });
const ago = (at) => (at ? new Date(at).toISOString() : null);

async function migrationFiles() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  for (const dir of [path.join(process.cwd(), 'netlify/database/migrations'), path.join(here, '../../database/migrations'), path.join(here, '../../../netlify/database/migrations')]) {
    try {
      const names = (await readdir(dir)).filter((name) => /^\d+_.+\.sql$/.test(name)).map((name) => name.slice(0, -4));
      if (names.length) return names.sort();
    } catch { /* try the next location */ }
  }
  return null;
}

/**
 * Configuration and health checks for the System status page. `quick`
 * skips calls to outside services (used by the dashboard's attention count).
 * Never returns any key, token, secret or connection string.
 */
export async function systemChecks({ deployment, quick = false } = {}) {
  const results = [];
  const live = deployment === 'production';

  // Netlify Identity: the admin API must answer, not just be configured.
  if (!quick) {
    const started = Date.now();
    const accounts = await loadIdentityAccounts().catch(() => null);
    results.push(accounts
      ? check('identity', 'Netlify Identity', 'working', `The Identity admin API answered with ${accounts.size} registered ${accounts.size === 1 ? 'account' : 'accounts'}.`, { checkedAt: new Date().toISOString(), latencyMs: Date.now() - started })
      : check('identity', 'Netlify Identity', 'unable', 'Sign-in is working (you are signed in), but the Identity admin API could not be reached just now, so accounts that never opened the member area may be missing from member counts.', { checkedAt: new Date().toISOString() }));
  }

  // Database connectivity.
  try {
    const started = Date.now();
    await db.sql`SELECT 1`;
    results.push(check('database', 'Database connectivity', 'working', 'The database answered a test query.', { checkedAt: new Date().toISOString(), latencyMs: Date.now() - started }));
  } catch {
    results.push(check('database', 'Database connectivity', 'attention', 'The database did not answer a test query.'));
    return results;
  }

  // Migrations: every migration file shipped with this deploy should be recorded as applied.
  try {
    const applied = (await db.sql`SELECT name, applied_at FROM netlify.migrations ORDER BY name`).map((row) => row.name);
    const files = await migrationFiles();
    if (!files) {
      results.push(check('migrations', 'Database migrations', 'unable', `${applied.length} migrations are recorded as applied (latest ${applied.at(-1) || 'none'}), but the migration files were not available to compare against.`));
    } else {
      const outstanding = files.filter((name) => !applied.includes(name));
      results.push(outstanding.length
        ? check('migrations', 'Database migrations', 'attention', `${outstanding.length} ${outstanding.length === 1 ? 'migration has' : 'migrations have'} not been applied: ${outstanding.join(', ')}.`)
        : check('migrations', 'Database migrations', 'working', `All ${files.length} migrations are applied. Latest: ${files.at(-1)}.`));
    }
  } catch {
    results.push(check('migrations', 'Database migrations', 'unable', 'The migration record could not be read in this environment.'));
  }

  // Email service: evidence is a recent send the provider accepted.
  const [mail] = await db.sql`
    SELECT MAX(sent_at) AS last_sent,
      COUNT(*) FILTER (WHERE status IN ('failed') AND created_at > NOW() - INTERVAL '7 days')::int AS recent_failures,
      COUNT(*) FILTER (WHERE status IN ('queued', 'sending'))::int AS queued,
      COUNT(*) FILTER (WHERE status IN ('queued', 'sending') AND created_at < NOW() - INTERVAL '1 hour')::int AS stuck,
      MIN(created_at) FILTER (WHERE status IN ('queued', 'sending')) AS oldest_queued
    FROM email_outbox
  `;
  if (!emailDeliveryConfigured()) {
    results.push(check('email', 'Email service', 'configuration', 'No email provider key and sender address are set, so emails wait in the queue and expire after 7 days. Add the email provider settings (RESEND_API_KEY and EMAIL_FROM) in Netlify environment variables.'));
  } else if (mail.recent_failures > 0 && (!mail.last_sent || Date.now() - new Date(mail.last_sent) > DAY)) {
    results.push(check('email', 'Email service', 'attention', `${mail.recent_failures} ${mail.recent_failures === 1 ? 'email' : 'emails'} failed in the last 7 days and nothing has been accepted by the provider in the last day. Check the provider key and sender domain.`, { lastSuccessAt: ago(mail.last_sent) }));
  } else if (mail.last_sent) {
    results.push(check('email', 'Email service', 'working', `The provider last accepted an email ${new Date(mail.last_sent).toLocaleString('en-GB', { timeZone: 'Europe/London', dateStyle: 'medium', timeStyle: 'short' })} (UK time).`, { lastSuccessAt: ago(mail.last_sent) }));
  } else {
    results.push(check('email', 'Email service', 'unable', 'Provider settings are present, but no email has been accepted by the provider yet, so delivery cannot be confirmed.'));
  }

  // Delivery tracking: evidence is a webhook event from the provider.
  const [tracking] = await db.sql`SELECT MAX(received_at) AS last_event FROM email_events WHERE provider_event_id IS NOT NULL`;
  if (!process.env.RESEND_WEBHOOK_SECRET) {
    results.push(check('email_tracking', 'Email delivery tracking', 'configuration', 'No webhook signing secret is set, so delivery confirmations, bounces and complaints are not received. Emails can show “Accepted by provider” at most. Add RESEND_WEBHOOK_SECRET and point the provider webhook at /api/email/webhook.'));
  } else if (tracking?.last_event) {
    results.push(check('email_tracking', 'Email delivery tracking', 'working', 'Delivery events from the provider are being received.', { lastSuccessAt: ago(tracking.last_event) }));
  } else {
    results.push(check('email_tracking', 'Email delivery tracking', 'unable', 'The webhook secret is set, but no delivery event has been received yet.'));
  }

  // Outstanding queue.
  results.push(mail.stuck > 0
    ? check('email_queue', 'Outstanding email queue', 'attention', `${mail.stuck} ${mail.stuck === 1 ? 'email has' : 'emails have'} been waiting for more than an hour (${mail.queued} queued in total).`, { lastSuccessAt: ago(mail.last_sent) })
    : check('email_queue', 'Outstanding email queue', 'working', mail.queued ? `${mail.queued} ${mail.queued === 1 ? 'email is' : 'emails are'} queued, none for more than an hour.` : 'No emails are waiting to be sent.'));

  // Stripe checkout.
  const checkoutReady = live ? liveCheckoutEnabled(deployment) : readyForCheckout(deployment);
  if (!checkoutReady) {
    const failing = live ? (liveCheckoutStatus(deployment) || []).filter((item) => !item.ok).map((item) => item.check) : [];
    results.push(check('stripe', 'Stripe checkout', 'configuration', live
      ? `Live checkout is switched off. Still needed: ${failing.join('; ') || 'live Stripe keys and approval'}.`
      : 'Checkout is off in this test environment: a Stripe sandbox secret key and webhook secret are needed. Free resources and complimentary access still work.'));
  } else if (quick) {
    results.push(check('stripe', 'Stripe checkout', 'unable', 'Checkout settings are present. Open System status to test the connection to Stripe.'));
  } else {
    try {
      await stripeClient().balance.retrieve();
      results.push(check('stripe', 'Stripe checkout', 'working', `Stripe accepted a read-only test request with the ${live ? 'live' : 'sandbox'} key.`, { checkedAt: new Date().toISOString() }));
    } catch {
      results.push(check('stripe', 'Stripe checkout', 'attention', 'Stripe rejected a read-only test request. Check that the secret key is valid and has not been revoked.'));
    }
  }

  // Stripe webhooks: evidence is a recently processed event.
  const [hooks] = await db.sql`SELECT MAX(processed_at) AS last_event, COUNT(*)::int AS total FROM education_stripe_events`;
  if (!process.env.STRIPE_WEBHOOK_SECRET) {
    results.push(check('stripe_webhooks', 'Stripe webhook processing', 'configuration', 'No Stripe webhook signing secret is set, so payments and subscription changes cannot be confirmed automatically.'));
  } else if (hooks.last_event) {
    results.push(check('stripe_webhooks', 'Stripe webhook processing', 'working', `${hooks.total} Stripe ${hooks.total === 1 ? 'event has' : 'events have'} been processed.`, { lastSuccessAt: ago(hooks.last_event) }));
  } else {
    results.push(check('stripe_webhooks', 'Stripe webhook processing', 'unable', 'The webhook secret is set, but no Stripe event has been processed in this environment yet.'));
  }

  // Product readiness.
  const readiness = await productReadiness(deployment);
  const broken = readiness.filter((item) => item.needsAttention);
  results.push(broken.length
    ? check('products', 'Product publication readiness', 'attention', `${broken.map((item) => `${item.title} needs ${item.missing.join(', ')}`).join('. ')}.`)
    : check('products', 'Product publication readiness', 'working', `${readiness.filter((item) => ['published', 'scheduled'].includes(item.status)).length} published or scheduled products have everything they need. Drafts are not checked.`));

  // Private guide storage: each released edition's file must be in storage.
  if (quick) {
    results.push(check('storage', 'Private guide storage', 'unable', 'Open System status to check stored guide files.'));
  } else {
    try {
      const versions = await db.sql`
        SELECT DISTINCT ON (v.product) v.product, v.asset_key, p.title FROM education_versions v JOIN education_products p ON p.slug = v.product
        WHERE v.published_at IS NOT NULL AND v.asset_key <> 'builtin-free' AND p.status IN ('published', 'scheduled', 'hidden')
        ORDER BY v.product, v.published_at DESC
      `;
      const store = publications();
      const missing = [];
      for (const version of versions) if (!(await store.getMetadata(version.asset_key))) missing.push(version.title);
      results.push(missing.length
        ? check('storage', 'Private guide storage', 'attention', `The current edition file is missing for: ${missing.join(', ')}.`)
        : check('storage', 'Private guide storage', 'working', versions.length ? `All ${versions.length} current uploaded editions are in private storage.` : 'Private storage answered. No uploaded editions are currently published (the free guide is built in).', { checkedAt: new Date().toISOString() }));
    } catch {
      results.push(check('storage', 'Private guide storage', 'unable', 'Private guide storage could not be reached from this environment.'));
    }
  }

  // Scheduled tasks: evidence is their recent work.
  // The hourly task cancels queued or failed emails older than 14 days; any
  // still waiting after 15 days means it has not run.
  const [reminders] = await db.sql`SELECT MAX(created_at) AS last_at FROM email_outbox WHERE kind = 'challenge_reminder'`;
  const [maintenance] = await db.sql`SELECT COUNT(*)::int AS overdue FROM email_outbox WHERE status IN ('queued', 'failed') AND created_at < NOW() - INTERVAL '15 days'`;
  results.push(maintenance.overdue > 0
    ? check('scheduled', 'Scheduled background tasks', 'attention', `${maintenance.overdue} queued or failed ${maintenance.overdue === 1 ? 'email is' : 'emails are'} older than 15 days. The hourly clean-up should have cancelled them, so it may not be running.`)
    : check('scheduled', 'Scheduled background tasks', reminders.last_at ? 'working' : 'unable', reminders.last_at
      ? 'The hourly clean-up is up to date and the daily challenge reminder task has queued emails.'
      : 'The hourly clean-up is up to date. The daily challenge reminder task has not queued any email yet, so it cannot be confirmed.', { lastSuccessAt: ago(reminders.last_at) }));

  return results;
}
