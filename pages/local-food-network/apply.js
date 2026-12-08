import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Layout from '../../components/Layout';
import SEO from '../../components/SEO';
import { productOptions, supplierCategories } from '../../utils/food-network.mjs';

export default function ApplySupplier() {
  const [status, setStatus] = useState({ busy: false, error: '', done: false });
  const [criteria, setCriteria] = useState([]);
  const started = useRef(Date.now());
  useEffect(() => {
    fetch('/api/food-network/criteria').then((response) => (response.ok ? response.json() : null)).then((data) => setCriteria(data?.criteria || [])).catch(() => {});
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set('started_at', String(started.current));
    const photos = form.getAll('photos').filter((file) => file && file.size);
    if (photos.length > 4) return setStatus({ busy: false, error: 'Please attach up to 4 photos.', done: false });
    if (photos.some((file) => file.size > 4 * 1024 * 1024)) return setStatus({ busy: false, error: 'Each photo must be under 4 MB.', done: false });
    setStatus({ busy: true, error: '', done: false });
    try {
      const response = await fetch('/api/food-network/apply', { method: 'POST', body: form });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Your application could not be sent. Please try again.');
      setStatus({ busy: false, error: '', done: true });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      setStatus({ busy: false, error: error.message, done: false });
    }
  };

  return (
    <Layout>
      <SEO title="Become an Unboxed Together food supplier | Local Food Network" description="Independent farmers and food producers can apply for a free listing in the Unboxed Together Local Food Network." path="/local-food-network/apply" />
      <div className="member-page bc-form-page">
        <header className="member-hero compact">
          <p className="member-kicker">The Unboxed Together Local Food Network</p>
          <h1>Become an Unboxed Together food supplier</h1>
          <p>Free listings for approved independent farms, growers and food producers. Nothing is published until we have reviewed your application and agreed the details with you.</p>
        </header>
        {status.done ? (
          <section className="profile-panel" role="status">
            <h2>Thank you — your application has been received</h2>
            <p>We have emailed you a receipt. Lee or Trisha will review it against our criteria and may contact you with questions. If you do not hear from us within a couple of weeks, email support@unboxedtogether.com.</p>
            <Link className="member-button" href="/local-food-network">Back to the Local Food Network</Link>
          </section>
        ) : (
          <form className="profile-panel bc-form" onSubmit={submit} encType="multipart/form-data">
            {criteria.length > 0 && <details className="bc-legend" open><summary>Our acceptance criteria</summary><ol>{criteria.map((item) => <li key={item}>{item}</li>)}</ol></details>}
            <fieldset><legend>Your business</legend>
              <label htmlFor="businessName">Business name *</label><input id="businessName" name="businessName" required maxLength={120} autoComplete="organization" />
              <label htmlFor="contactName">Contact name *</label><input id="contactName" name="contactName" required maxLength={120} autoComplete="name" />
              <label htmlFor="contactEmail">Email address *</label><input id="contactEmail" name="contactEmail" type="email" required maxLength={254} autoComplete="email" />
              <label htmlFor="phone">Telephone</label><input id="phone" name="phone" type="tel" maxLength={40} autoComplete="tel" />
              <label htmlFor="address">Business address *</label><textarea id="address" name="address" required rows={2} maxLength={400} autoComplete="street-address" />
              <label htmlFor="postcode">Postcode</label><input id="postcode" name="postcode" maxLength={12} autoComplete="postal-code" />
              <label htmlFor="website">Website</label><input id="website" name="website" maxLength={300} inputMode="url" />
              <label htmlFor="socialMedia">Social media</label><input id="socialMedia" name="socialMedia" maxLength={400} placeholder="e.g. instagram.com/yourfarm" />
            </fieldset>
            <fieldset><legend>Supplier category * <span className="bc-small">(choose all that apply)</span></legend>
              <div className="bc-check-grid">{supplierCategories.map(([key, label]) => <label key={key} className="check-row"><input type="checkbox" name="categories" value={key} /><span>{label}</span></label>)}</div>
            </fieldset>
            <fieldset><legend>Products available</legend>
              <div className="bc-check-grid">{productOptions.map((product) => <label key={product} className="check-row"><input type="checkbox" name="products" value={product} /><span>{product}</span></label>)}</div>
              <label htmlFor="otherProducts">Other products</label><input id="otherProducts" name="otherProducts" maxLength={400} />
            </fieldset>
            <fieldset><legend>How you produce your food</legend>
              <label htmlFor="productionMethods">Farming or production methods</label><textarea id="productionMethods" name="productionMethods" rows={4} maxLength={3000} />
              <label htmlFor="animalFeed">Animal feed (if relevant)</label><textarea id="animalFeed" name="animalFeed" rows={3} maxLength={2000} />
              <label htmlFor="soilManagement">Soil management (if relevant)</label><textarea id="soilManagement" name="soilManagement" rows={3} maxLength={2000} />
              <label htmlFor="sourcing">Sourcing — where your ingredients or stock come from</label><textarea id="sourcing" name="sourcing" rows={3} maxLength={2000} />
              <label htmlFor="accreditations">Relevant accreditations (e.g. organic certification body and number)</label><textarea id="accreditations" name="accreditations" rows={2} maxLength={1000} />
              <p className="field-help">We label anything we have not checked as “supplier declared”.</p>
            </fieldset>
            <fieldset><legend>Photographs and reasons</legend>
              <label htmlFor="photos">Photos of your farm, shop or products (up to 4, JPG/PNG/WebP, max 4 MB each)</label><input id="photos" name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple />
              <p className="field-help">Only send photos you own or have permission to share.</p>
              <label htmlFor="reasons">Why would you like to join the network?</label><textarea id="reasons" name="reasons" rows={3} maxLength={2000} />
            </fieldset>
            <div className="bc-honeypot" aria-hidden="true"><label htmlFor="website_confirm">Leave this empty</label><input id="website_confirm" name="website_confirm" tabIndex={-1} autoComplete="off" /></div>
            <label className="check-row"><input type="checkbox" name="publishPermission" value="yes" required /><span>I give permission for Unboxed Together to publish the business information we agree together, once the application is approved. *</span></label>
            <p className="privacy-short">We use your contact details to review your application and talk to you about your listing. They are never published unless you agree. See our <Link href="/privacy">Privacy Policy</Link>.</p>
            {status.error && <p className="onboarding-error" role="alert">{status.error}</p>}
            <button className="member-button" type="submit" disabled={status.busy}>{status.busy ? 'Sending…' : 'Send my application'}</button>
          </form>
        )}
      </div>
    </Layout>
  );
}
