import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useAuth } from '../components/auth/auth-context';
import Layout from '../components/Layout';
import SEO from '../components/SEO';
import { educationRequest, priceLabel, useEducation } from '../components/education/Publications';
import { joinHref, loginHref } from '../utils/membership-prompt';

import { rememberSubscription, trackItem } from '../utils/analytics.mjs';

const intervalLabel = (interval) => (interval === 'year' ? 'year' : 'month');

export default function Membership() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [accepted, setAccepted] = useState({});
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const { data, error } = useEducation(loading ? null : `/api/membership/plans?viewer=${user ? 'member' : 'guest'}`);
  const subscription = data?.subscription;
  const current = subscription && ['active', 'trialing', 'past_due', 'incomplete', 'unpaid', 'paused'].includes(subscription.status);
  const join = async (plan) => {
    setBusy(plan); setNotice('');
    try {
      const result = await educationRequest('/api/membership/subscribe', { plan, accept: accepted[plan] === true });
      rememberSubscription(result.subscription);
      if (result.url) {
        const selected = data.plans.find((item) => item.slug === plan);
        if (selected) trackItem('begin_checkout', selected, 'subscription:' + result.subscription, 'membership');
        window.location.assign(result.url);
      }
      else router.push('/members/profile#membership');
    } catch (failure) { setNotice(failure.message); } finally { setBusy(''); }
  };
  return <Layout><SEO title="Membership | Unboxed Together" description="Unboxed Together membership plans." path="/membership" />
    <section className="edu-hero"><div className="edu-shell edu-hero-inner"><div><h1>Membership<span>.</span></h1><p>Free membership stays free. Paid tiers support our work and add member publications to your library.</p></div></div></section>
    <section className="edu-shell edu-content" aria-labelledby="membership-plans">
      {!data?.live && data?.plans?.length > 0 && <p className="edu-promo" role="note"><strong>Test environment.</strong> Payments here use Stripe’s sandbox. No real card is charged.</p>}
      {router.query.subscription === 'cancelled' && <p role="status">Checkout was closed. Nothing was charged.</p>}
      <h2 id="membership-plans">Choose your membership</h2>
      {error ? <p role="alert">{error}</p> : !data ? <p role="status" className="edu-loading">Loading membership plans…</p> : !data.plans.length ? <div className="edu-empty"><p>Paid membership is not available yet. Your free membership includes the community, the Food Database and the free Barcode Challenge.</p><Link className="edu-button" href={user ? '/members' : '/signup'}>{user ? 'My Dashboard' : 'Join for free'}</Link></div> :
        <div className="edu-grid">{data.plans.map((plan) => <article className="edu-panel" key={plan.slug}>
          <p className="edu-eyebrow">{plan.tier_name}</p><h3>{plan.name}</h3><p className="edu-price">{priceLabel(plan.amount, plan.currency)} <small>per {intervalLabel(plan.billing_interval)}</small></p>
          <p>{plan.summary}</p><p>{plan.description}</p>
          {plan.includes.length > 0 && <><h4>Included while your membership is active</h4><ul>{plan.includes.map((item) => <li key={item.slug}><Link href={`/education/${item.slug}`}>{item.title}</Link></li>)}</ul></>}
          <p className="edu-preline edu-meta">{plan.terms}</p>
          {current ? <Link className="edu-button" href="/members/profile#membership">Manage in My Account</Link>
            : !plan.payment_configured || !data.checkout ? <p>Coming soon — not currently available to join.</p>
            : user ? <>
              <label className="edu-checkbox"><input type="checkbox" checked={accepted[plan.slug] === true} onChange={(event) => setAccepted((old) => ({ ...old, [plan.slug]: event.target.checked }))} /> I have read the membership terms and understand this is a recurring payment of {priceLabel(plan.amount, plan.currency)} per {intervalLabel(plan.billing_interval)} until I cancel.</label>
              <button type="button" className="edu-button" disabled={busy !== '' || accepted[plan.slug] !== true} onClick={() => join(plan.slug)}>{busy === plan.slug ? 'Please wait…' : `Join ${plan.name}`}</button>
            </> : <div className="edu-actions"><Link className="edu-button" href={loginHref('/membership')}>Log in to join</Link><Link href={joinHref('/membership')}>Create a free account</Link></div>}
        </article>)}</div>}
      {notice && <p role="alert">{notice}</p>}
      <p>Questions about billing? Contact <a href="mailto:support@unboxedtogether.com">support@unboxedtogether.com</a>. <Link href="/terms">Website terms</Link>.</p>
    </section>
  </Layout>;
}
