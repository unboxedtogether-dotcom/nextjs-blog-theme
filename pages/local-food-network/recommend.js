import { useState } from 'react';
import Link from 'next/link';
import Layout from '../../components/Layout';
import SEO from '../../components/SEO';
import { useAuth } from '../../components/auth/AuthProvider';
import { supplierCategories } from '../../utils/food-network.mjs';

const empty = { businessName: '', location: '', categories: [], contact: '', reason: '', comments: '' };

export default function RecommendSupplier() {
  const { user, loading } = useAuth();
  const [form, setForm] = useState(empty);
  const [status, setStatus] = useState({ busy: false, error: '', done: false });
  const toggle = (key) => setForm((current) => ({ ...current, categories: current.categories.includes(key) ? current.categories.filter((item) => item !== key) : [...current.categories, key] }));

  const submit = async (event) => {
    event.preventDefault();
    if (!form.categories.length) return setStatus({ busy: false, error: 'Please choose at least one category.', done: false });
    setStatus({ busy: true, error: '', done: false });
    try {
      const response = await fetch('/api/food-network/recommend', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Your recommendation could not be sent.');
      setStatus({ busy: false, error: '', done: true });
      setForm(empty);
    } catch (error) {
      setStatus({ busy: false, error: error.message, done: false });
    }
  };

  return (
    <Layout>
      <SEO title="Recommend a local food supplier | Unboxed Together" description="Tell us about a local farm, shop or producer you think should be in the Unboxed Together Local Food Network." path="/local-food-network/recommend" />
      <div className="member-page bc-form-page">
        <header className="member-hero compact">
          <p className="member-kicker">The Unboxed Together Local Food Network</p>
          <h1>Recommend a local food supplier</h1>
          <p>Know a great farm shop, butcher, baker or grower? Tell us. We will review it and, if it fits our criteria, invite the business to join. Nothing appears publicly until approved.</p>
        </header>
        {loading ? <p role="status">Checking your account…</p> : !user ? (
          <section className="profile-panel">
            <h2>Please sign in to recommend a supplier</h2>
            <p>Recommendations come from Unboxed Together members, which keeps the directory trustworthy. Membership is free.</p>
            <div className="button-row">
              <Link className="member-button" href="/login?next=%2Flocal-food-network%2Frecommend">Sign in</Link>
              <Link className="member-button secondary" href="/signup?next=%2Flocal-food-network%2Frecommend">Join free</Link>
            </div>
          </section>
        ) : status.done ? (
          <section className="profile-panel" role="status">
            <h2>Thank you for your recommendation</h2>
            <p>The team has been notified and will review it.</p>
            <div className="button-row">
              <button className="member-button" type="button" onClick={() => setStatus({ busy: false, error: '', done: false })}>Recommend another</button>
              <Link className="member-button secondary" href="/local-food-network">Back to the Local Food Network</Link>
            </div>
          </section>
        ) : (
          <form className="profile-panel bc-form" onSubmit={submit}>
            <label htmlFor="businessName">Supplier name *</label><input id="businessName" required maxLength={120} value={form.businessName} onChange={(event) => setForm({ ...form, businessName: event.target.value })} />
            <label htmlFor="location">Location (town, village or postcode) *</label><input id="location" required maxLength={300} value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} />
            <fieldset><legend>Supplier category *</legend>
              <div className="bc-check-grid">{supplierCategories.map(([key, label]) => <label key={key} className="check-row"><input type="checkbox" checked={form.categories.includes(key)} onChange={() => toggle(key)} /><span>{label}</span></label>)}</div>
            </fieldset>
            <label htmlFor="contact">Website or contact information, if known</label><input id="contact" maxLength={300} value={form.contact} onChange={(event) => setForm({ ...form, contact: event.target.value })} />
            <label htmlFor="reason">Why do you recommend them? *</label><textarea id="reason" required rows={4} maxLength={2000} value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} />
            <label htmlFor="comments">Additional comments</label><textarea id="comments" rows={3} maxLength={2000} value={form.comments} onChange={(event) => setForm({ ...form, comments: event.target.value })} />
            <p className="privacy-short">Please only share business contact details that are publicly available. Your name is not shown with the recommendation.</p>
            {status.error && <p className="onboarding-error" role="alert">{status.error}</p>}
            <button className="member-button" type="submit" disabled={status.busy}>{status.busy ? 'Sending…' : 'Send recommendation'}</button>
          </form>
        )}
      </div>
    </Layout>
  );
}
