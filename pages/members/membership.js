import { useEffect, useState } from 'react';
import Link from 'next/link';
import Head from 'next/head';
import { useRouter } from 'next/router';
import Layout from '../../components/Layout';
import { useAuth } from '../../components/auth/AuthProvider';
import { dateLabel, educationRequest, priceLabel, useEducation } from '../../components/education/Publications';
import { loginHref } from '../../utils/membership-prompt';

const subscriptionStates = { pending: 'Awaiting payment', incomplete: 'Payment incomplete', incomplete_expired: 'Checkout not completed', trialing: 'Trial', active: 'Active', past_due: 'Payment overdue — Stripe is retrying', unpaid: 'Unpaid', canceled: 'Cancelled', paused: 'Paused', expired: 'Checkout expired' };
const live = ['active', 'trialing', 'past_due'];

export default function MyMembership() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const processing = router.query.subscription === 'processing';
  const { data, error } = useEducation(!loading && user ? `/api/membership/status?revision=${revision}` : null);
  const subscription = data?.subscription;
  const active = subscription && live.includes(subscription.status);
  useEffect(() => {
    if (!loading && !user && router.isReady) router.replace(loginHref('/members/membership'));
  }, [loading, user, router]);
  useEffect(() => {
    if (!processing || active || revision >= 12) return undefined;
    const timer = setTimeout(() => setRevision((value) => value + 1), 3000);
    return () => clearTimeout(timer);
  }, [processing, active, revision]);
  const run = async (action, confirmText) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(action); setNotice('');
    try {
      const result = await educationRequest(`/api/membership/${action}`, {});
      if (result.url) { window.location.assign(result.url); return; }
      setNotice(action === 'cancel' ? 'Your membership will end at the end of the current billing period.' : 'Your membership will continue.');
      setRevision((value) => value + 1);
    } catch (failure) { setNotice(failure.message); } finally { setBusy(''); }
  };
  return <Layout><Head><title>My Membership | Unboxed Together</title><meta name="robots" content="noindex,nofollow" /></Head>
    <section className="edu-shell edu-content"><Link href="/members" className="edu-text-link">← My Dashboard</Link><p className="edu-eyebrow">Your account / Membership & billing</p><h1>My Membership</h1>
      {data && !data.live && <p className="edu-promo" role="note"><strong>Test environment.</strong> This page shows Stripe sandbox records only.</p>}
      {processing && !active && <p role="status">Your payment is being confirmed. Membership benefits unlock as soon as Stripe confirms it.</p>}
      {error ? <p role="alert">{error}</p> : !data ? <p role="status">Loading your membership…</p> : !subscription ? <div className="edu-empty"><p>You are a Free Member. Nothing is charged for free membership.</p><Link className="edu-button" href="/membership">View membership options</Link></div> :
        <article className="edu-panel">
          <p className="edu-eyebrow">{subscriptionStates[subscription.status] || subscription.status}</p><h2>{subscription.name}</h2>
          <p>{priceLabel(subscription.amount, subscription.currency)} per {subscription.billing_interval}</p>
          {active && subscription.current_period_end && <p>{subscription.cancel_at_period_end ? `Ends on ${dateLabel(subscription.current_period_end)}. You keep access until then.` : `Renews on ${dateLabel(subscription.current_period_end)}.`}</p>}
          {subscription.status === 'canceled' && <p>Ended {dateLabel(subscription.ended_at || subscription.canceled_at)}. <Link href="/membership">Join again</Link></p>}
          {data.included.length > 0 && <><h3>Included with your membership</h3><ul>{data.included.map((item) => <li key={item.slug}>{item.title} — <Link href={`/members/reader/${item.slug}`}>Read now</Link></li>)}</ul></>}
          <div className="edu-actions">
            {active && !subscription.cancel_at_period_end && <button type="button" disabled={busy !== ''} onClick={() => run('cancel', 'Cancel at the end of the current billing period? You keep access until then.')}>{busy === 'cancel' ? 'Cancelling…' : 'Cancel membership'}</button>}
            {active && subscription.cancel_at_period_end && <button type="button" disabled={busy !== ''} onClick={() => run('resume')}>{busy === 'resume' ? 'Please wait…' : 'Keep my membership'}</button>}
            {subscription.has_billing && data.checkout && <button type="button" className="edu-button" disabled={busy !== ''} onClick={() => run('portal')}>{busy === 'portal' ? 'Opening…' : 'Manage billing in Stripe'}</button>}
            <Link href="/members/library">Open My Library</Link>
          </div>
        </article>}
      {notice && <p role="status">{notice}</p>}
      {data?.invoices?.length > 0 && <section aria-labelledby="membership-invoices"><h2 id="membership-invoices">Membership payments</h2><div className="edu-order-list">{data.invoices.map((invoice) => <article className="edu-panel" key={invoice.id}>
        <p className="edu-eyebrow">{invoice.status === 'paid' ? 'Paid' : invoice.status} · {dateLabel(invoice.paid_at || invoice.created_at)}</p><h3>{invoice.name}</h3>
        <p>{priceLabel(invoice.amount_paid, invoice.currency)}{invoice.amount_refunded > 0 && ` · Refunded ${priceLabel(invoice.amount_refunded, invoice.currency)}`}{invoice.period_start && ` · ${dateLabel(invoice.period_start)} – ${dateLabel(invoice.period_end)}`}</p>
        <p className="edu-meta">Invoice {invoice.number || invoice.id}</p>{invoice.hosted_invoice_url && <a href={invoice.hosted_invoice_url} target="_blank" rel="noreferrer">View invoice and receipt (opens in a new tab)</a>}
      </article>)}</div></section>}
      <p>Need help with billing? <a href="mailto:support@unboxedtogether.com">Contact support</a>.</p>
    </section>
  </Layout>;
}
