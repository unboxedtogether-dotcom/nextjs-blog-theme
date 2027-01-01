import { useEffect,useRef,useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/router';
import { useAuth } from '../../components/auth/auth-context';
import Layout from '../../components/Layout';
import SEO from '../../components/SEO';
import { Cover,educationRequest,freeGuide,priceLabel,useEducation } from '../../components/education/Publications';
import { challengeCta,isTakingPart } from '../../utils/barcode-challenge/cta.mjs';
import { rememberChallengeIntent } from '../../utils/barcode-challenge/intent';
import { joinHref,loginHref } from '../../utils/membership-prompt';

import { rememberCheckout, trackItem } from '../../utils/analytics.mjs';

export default function Publication() {
  const router=useRouter();
  const {user,loading,member}=useAuth();
  const challengeStatus=member?.challenge?.status;
  const guideCta=challengeCta({signedIn:Boolean(user),status:isTakingPart(challengeStatus)?null:challengeStatus});
  const slug=typeof router.query.slug==='string'?router.query.slug:'';
  const path=`/education/${slug}`;
  const lastViewed = useRef(null);
  const [checked,setChecked]=useState(false);
  const [immediate,setImmediate]=useState(false);
  const [cancellation,setCancellation]=useState(false);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [poll,setPoll]=useState(0);
  const payment=router.query.payment;
  const {data,error}=useEducation(slug && !loading?`/api/education/catalogue/${slug}?viewer=${user?'member':'guest'}&poll=${poll}`:null);
  const product=data?.products?.[0];
  const {data:membership}=useEducation(product?.price_type==='paid'?'/api/membership/plans':null);
  const plan=membership?.checkout && membership.plans?.find((item) => item.payment_configured && item.includes.some((included) => included.slug===slug));
  const owned=Boolean(product?.access?.length);
  const processing=payment==='processing';
  useEffect(() => {
    if (!processing || owned || poll>=10) return;
    const timer=setTimeout(() => setPoll((previous) => previous+1),3500);
    return () => clearTimeout(timer);
  },[processing,owned,poll]);
  useEffect(() => {
    if (processing && owned) router.replace(product.online?`/members/reader/${slug}`:'/members/library');
  },[processing,owned,product,router,slug]);
  useEffect(() => {
    const view = () => {
      if (!product || product.preview_only || lastViewed.current === slug) return;
      if (trackItem('view_item', product)) lastViewed.current = slug;
    };
    view();
    window.addEventListener('ut-analytics-preference', view);
    return () => window.removeEventListener('ut-analytics-preference', view);
  }, [product, slug]);
  const acquire=async () => {
    setBusy(true); setNotice('');
    try {
      const free=product.price_type==='free';
      const result=await educationRequest(free?`/api/education/claim/${slug}`:'/api/education-payments/checkout',free?{}:{slug,accept:checked,immediate,cancellation});
      if (!free && result.order) {
        rememberCheckout(result.order);
        if (result.url) trackItem('begin_checkout', product, 'checkout:' + result.order);
      }
      if (result.url) window.location.assign(result.url);
      else if (result.pending) router.replace(`${path}?payment=processing`);
      else router.push('/members/library');
    } catch (failure) {setNotice(failure.message);} finally {setBusy(false);}
  };
  return <Layout><SEO title={`${product?.title || 'Publication'} | Unboxed Together`} description={product?.summary || 'Guides and resources from the Unboxed Together Library.'} path={path} />
    <div className="edu-shell edu-content"><Link className="edu-text-link" href="/education">← Back to the Library</Link>
      {error?<p role="alert">{error}</p>:!data?<p role="status" className="edu-loading">Loading publication…</p>:!product?<div className="edu-empty"><h1>This publication isn’t available.</h1><p>Visit the catalogue to see current resources.</p></div>:
        <div className="edu-detail"><Cover product={product} /><div><p className="edu-eyebrow">{product.category_name} / {product.format} {product.edition && ` / ${product.edition}`}</p><h1>{product.title}</h1><p className="edu-meta">By {product.author}</p><p>{product.description}</p>
          {product.includes && <><h2>What’s included</h2><p className="edu-preline">{product.includes}</p></>}{product.audience && <><h2>Who it’s for</h2><p>{product.audience}</p></>}{product.author_bio && <><h2>About the authors</h2><p>{product.author_bio}</p></>}
          {product.has_sample && <details><summary>View sample page</summary><Image width={560} height={790} unoptimized src={`/api/education/catalogue/${slug}/sample`} alt="Sample publication page" /></details>}
          <section className="edu-buy" aria-label="Purchase and access"><p className="edu-price">{priceLabel(product.amount,product.currency)}</p><p>{product.price_type==='paid'?'One-off purchase. No subscription.':'Free resource.'} {product.online?'Read in Unboxed Reader. ':''}{product.downloadable?'PDF download available. ':'No PDF download. '}{product.printable?'Printing permitted.':'Reader printing controls are not provided.'}</p><p className="edu-preline">{product.terms}</p>
            {product.price_type==='paid' && <p>For help with payment, refunds or access, contact <a href="mailto:support@unboxedtogether.com">support@unboxedtogether.com</a>. <Link href="/terms">Website terms</Link>.</p>}
            {payment==='cancelled' && <p role="status">Checkout was closed. You can resume your purchase when ready.</p>}
            {processing && !owned && <p role="status">Your payment is being checked. Nothing unlocks until Stripe confirms it. <Link href="/members/purchases">Check your payments</Link>.</p>}
            {owned ? <Link className="edu-button" href={product.online?`/members/reader/${slug}`:'/members/library'}>{product.online?'Read guide':'Open in My Library'}</Link> : product.preview_only ? <p><strong>Preview only.</strong> Review the listing and reading terms here. Checkout is not available for this draft.</p> : slug===freeGuide ? <>{isTakingPart(challengeStatus) ? <button type="button" className="edu-button" onClick={acquire} disabled={busy}>{busy?'Please wait…':'Add to My Library'}</button> : <><p>This guide comes with the free 30-Day Barcode Challenge. Join the challenge to unlock it.</p><Link className="edu-button" href={guideCta.href} onClick={user?undefined:rememberChallengeIntent}>{guideCta.label}</Link></>}</> : !processing && (product.price_type==='free' || (product.payment_configured && data.checkout)) ? user ? <>
              {product.price_type==='paid' && <label className="edu-checkbox"><input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} /> I have reviewed the total and the publication’s access conditions.</label>}
              {product.price_type==='paid' && data.live && <><label className="edu-checkbox"><input type="checkbox" checked={immediate} onChange={(event) => setImmediate(event.target.checked)} /> I expressly request access to the digital content as soon as payment is confirmed.</label><label className="edu-checkbox"><input type="checkbox" checked={cancellation} onChange={(event) => setCancellation(event.target.checked)} /> I acknowledge that I lose my right to cancel once supply of the digital content begins. My statutory rights for faulty or misdescribed content are unaffected.</label></>}
              <button type="button" className="edu-button" onClick={acquire} disabled={busy || (product.price_type==='paid' && (!checked || (data.live && (!immediate || !cancellation))))}>{busy?'Please wait…':product.price_type==='free'?'Get free guide':'Buy now'}</button>
            </> : <div className="edu-actions"><Link className="edu-button" href={loginHref(path)}>Log in to continue</Link><Link href={joinHref(path)}>Join for free</Link></div> : !processing && <p>Coming soon — not currently available to purchase.</p>}
            {!owned && plan && <p>Or get it included with <Link href="/membership">{plan.name}</Link> for {priceLabel(plan.amount,plan.currency)} per {plan.billing_interval==='year'?'year':'month'}.</p>}
            {notice && <p role="alert">{notice}</p>}
          </section>
        </div></div>}
    </div>
  </Layout>;
}
