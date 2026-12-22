import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { dateLabel, educationRequest, priceLabel, useEducation } from '../education/Publications';

import { confirmCancellation, confirmSubscription, rememberCancellation } from '../../utils/analytics.mjs';

const subscriptionStates = { pending: 'Awaiting payment', incomplete: 'Payment incomplete', incomplete_expired: 'Checkout not completed', trialing: 'Trial', active: 'Active', past_due: 'Payment overdue — Stripe is retrying your card', unpaid: 'Unpaid', canceled: 'Cancelled', paused: 'Paused', expired: 'Checkout expired' };
const live = ['active', 'trialing', 'past_due'];
const per = (interval) => (interval === 'year' ? 'year' : 'month');

// The one place a member sees and manages their membership. Everything shown
// comes from the server, which reads the Stripe-backed subscription record;
// nothing here is decided in the browser.
export default function MembershipCard() {
  const router = useRouter();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const processing = router.query.subscription === 'processing';
  const { data, error } = useEducation(`/api/membership/status?revision=${revision}`);
  const { data: catalogue } = useEducation('/api/membership/plans?viewer=member');
  const subscription = data?.subscription;
  const active = Boolean(subscription && live.includes(subscription.status));
  const offer = catalogue?.checkout ? catalogue.plans?.find((plan) => plan.payment_configured) : null;

  // After Stripe Checkout, wait briefly for the webhook to confirm payment.
  useEffect(() => {
    if (!processing || active || revision >= 12) return undefined;
    const timer = setTimeout(() => setRevision((value) => value + 1), 3000);
    return () => clearTimeout(timer);
  }, [processing, active, revision]);

  useEffect(() => {
    if (!data?.live || !subscription) return;
    confirmSubscription(subscription);
    confirmCancellation(subscription);
  }, [data, subscription]);

  const run = async (action, confirmText) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(action); setNotice('');
    try {
      const result = await educationRequest(`/api/membership/${action}`, {});
      if (data.live && result.ok && action === 'cancel') rememberCancellation(subscription.id);
      if (data.live && result.ok && action === 'resume') rememberCancellation(null);
      if (result.url) { window.location.assign(result.url); return; }
      setNotice(action === 'cancel' ? 'Your membership will end at the end of the current billing period. You keep access until then.' : 'Your membership will continue.');
      setRevision((value) => value + 1);
    } catch (failure) { setNotice(failure.message); } finally { setBusy(''); }
  };

  return (
    <section className="profile-panel membership-card" aria-labelledby="settings-membership">
      <h2 id="settings-membership">Membership &amp; billing</h2>
      {data && !data.live && <p className="settings-note" role="note"><strong>Test environment.</strong> Stripe sandbox records only — no real card is charged.</p>}
      {processing && !active && <p role="status">Your payment is being confirmed. Membership benefits unlock as soon as Stripe confirms it.</p>}
      {error ? <p className="onboarding-error" role="alert">{error}</p> : !data ? <p role="status">Loading your membership…</p> : !subscription || ['expired', 'incomplete_expired', 'pending'].includes(subscription.status) ? (
        <>
          <p className="plan-badge">FREE MEMBER</p>
          {subscription?.status === 'pending' && !processing && <p className="settings-note">A membership checkout was started but not completed. Nothing has been charged.</p>}
          <p>Free membership includes the Barcode Challenge, the Food Database, free Library resources, your dashboard and weekly progress check-ins. Nothing is charged.</p>
          {offer ? (
            <div className="membership-card__offer">
              <p><strong>{offer.name}</strong> · {priceLabel(offer.amount, offer.currency)} per {per(offer.billing_interval)}. {offer.summary}</p>
              <Link className="member-button" href="/membership">View benefits and upgrade</Link>
            </div>
          ) : <p className="settings-note">Paid membership is not open yet. Your free membership stays free.</p>}
        </>
      ) : (
        <>
          <p className="plan-badge">{(subscription.name || 'Membership').toUpperCase()}</p>
          <dl className="subscription-facts">
            <div><dt>Status</dt><dd>{subscriptionStates[subscription.status] || subscription.status}</dd></div>
            <div><dt>Price</dt><dd>{priceLabel(subscription.amount, subscription.currency)} per {per(subscription.billing_interval)}</dd></div>
            {active && subscription.current_period_end && <div><dt>{subscription.cancel_at_period_end ? 'Access ends' : 'Next renewal'}</dt><dd>{dateLabel(subscription.current_period_end)}</dd></div>}
            {subscription.status === 'canceled' && <div><dt>Ended</dt><dd>{dateLabel(subscription.ended_at || subscription.canceled_at)}</dd></div>}
          </dl>
          {active && subscription.cancel_at_period_end && <p>Your membership is set to end on {dateLabel(subscription.current_period_end)}. You can keep it before then.</p>}
          {subscription.status === 'past_due' && <p>Your last payment did not go through. Update your payment details to keep your benefits.</p>}
          {data.included.length > 0 && <><h3>Included with your membership</h3><ul>{data.included.map((item) => <li key={item.slug}>{item.title} — <Link href={`/members/reader/${item.slug}`}>Read now</Link></li>)}</ul></>}
          <p className="settings-note">Publications you bought individually stay in My Library whether or not you keep a membership.</p>
          <div className="card-actions">
            {subscription.has_billing && data.checkout && <button type="button" className="member-button" disabled={busy !== ''} onClick={() => run('portal')}>{busy === 'portal' ? 'Opening…' : 'Manage payment details'}</button>}
            {active && subscription.cancel_at_period_end && <button type="button" className="member-button" disabled={busy !== ''} onClick={() => run('resume')}>{busy === 'resume' ? 'Please wait…' : 'Keep my membership'}</button>}
            {active && !subscription.cancel_at_period_end && <button type="button" className="member-button secondary" disabled={busy !== ''} onClick={() => run('cancel', 'Cancel at the end of the current billing period? You keep access until then, and you move back to free membership afterwards.')}>{busy === 'cancel' ? 'Cancelling…' : 'Cancel / move to free membership'}</button>}
            {!active && <Link className="member-button" href="/membership">View plans and rejoin</Link>}
            <Link className="member-button secondary" href="/membership">View membership benefits</Link>
          </div>
        </>
      )}
      {notice && <p role="status">{notice}</p>}
      <p className="settings-note"><Link href="/members/purchases">Payments, orders and receipts</Link> · Billing help: <a href="mailto:support@unboxedtogether.com">support@unboxedtogether.com</a></p>
    </section>
  );
}
