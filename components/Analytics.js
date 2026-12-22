import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import {
  captureLanding, hasAnalyticsConsent, isAnalyticsProduction, pagePath, preference,
  pendingCheckout, trackObservedOrders, receiveAnalyticsReady, setPreference, syncPreference, trackEngagement, trackOutbound,
  trackPublicPage, trackScroll,
} from '../utils/analytics.mjs';

export default function Analytics() {
  const router = useRouter();
  const [choice, setChoice] = useState(undefined);
  const [managing, setManaging] = useState(false);

  useEffect(() => {
    if (!isAnalyticsProduction()) return undefined;
    const update = () => {
      syncPreference();
      setChoice(preference());
    };
    const manage = () => setManaging(true);
    update();
    window.addEventListener('message', receiveAnalyticsReady);
    window.addEventListener('storage', update);
    window.addEventListener('ut-analytics-preference', update);
    window.addEventListener('ut-cookie-settings', manage);
    return () => {
      window.removeEventListener('message', receiveAnalyticsReady);
      window.removeEventListener('storage', update);
      window.removeEventListener('ut-analytics-preference', update);
      window.removeEventListener('ut-cookie-settings', manage);
    };
  }, []);

  useEffect(() => {
    if (!router.isReady || choice !== 'accepted' || !hasAnalyticsConsent()) return undefined;
    const navigationKey = window.location.pathname.replace(/\/$/, '') || '/';
    const tokens = /[?#&](?:access_token|confirmation_token|email_change_token|invite_token|recovery_token|refresh_token|token)=/i;
    const privateInvitation = router.pathname === '/join-us' && (router.query.ref || router.query.preview);
    const eligible = !privateInvitation && !tokens.test(window.location.search + window.location.hash)
      ? pagePath(router.pathname) : null;
    if (eligible) captureLanding(window.location.search, document.referrer);
    trackPublicPage(eligible, navigationKey);
    if (!eligible) return undefined;

    let visibleSince = document.visibilityState === 'visible' ? performance.now() : null;
    const flush = () => {
      if (visibleSince !== null) trackEngagement(performance.now() - visibleSince);
      visibleSince = null;
    };
    const visibility = () => {
      if (document.visibilityState === 'hidden') flush();
      else if (visibleSince === null) visibleSince = performance.now();
    };
    const scroll = () => {
      const height = document.documentElement.scrollHeight;
      if (height > window.innerHeight && (window.scrollY + window.innerHeight) / height >= 0.9) trackScroll();
    };
    const click = (event) => {
      const link = event.target.closest?.('a[href]');
      if (link) trackOutbound(link.href);
    };
    window.addEventListener('scroll', scroll, { passive: true });
    document.addEventListener('click', click);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', flush);
    router.events.on('routeChangeStart', flush);
    router.events.on('routeChangeError', visibility);
    return () => {
      flush();
      window.removeEventListener('scroll', scroll);
      document.removeEventListener('click', click);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', flush);
      router.events.off('routeChangeStart', flush);
      router.events.off('routeChangeError', visibility);
    };
  }, [choice, router.isReady, router.pathname, router.asPath, router.events, router.query.ref, router.query.preview]);

  const paymentReturn = router.query.payment === 'processing'
    || ['/members/reader/[slug]', '/members/library', '/members/purchases'].includes(router.pathname);
  useEffect(() => {
    if (!paymentReturn || choice !== 'accepted' || !pendingCheckout()) return undefined;
    const controller = new AbortController();
    let timer;
    let attempts = 0;
    async function check() {
      if (controller.signal.aborted || !pendingCheckout()) return;
      try {
        const response = await fetch('/api/education/purchases', { signal: controller.signal });
        if (response.ok && !controller.signal.aborted) {
          const { orders } = await response.json();
          if (Array.isArray(orders)) trackObservedOrders(orders);
        }
      } catch { /* The next polling attempt can recover. */ }
      if (!controller.signal.aborted && pendingCheckout() && ++attempts < 12) timer = setTimeout(check, 3500);
    }
    check();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [choice, paymentReturn]);

  // Tells the stylesheet how tall the open panel is, so pages keep that much
  // room below their content and every button can be scrolled clear of it.
  const panel = useRef(null);
  const open = choice !== undefined && (!choice || managing);
  useEffect(() => {
    if (!open) return undefined;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => root.style.setProperty('--consent-height', `${panel.current?.offsetHeight || 0}px`));
    observer.observe(panel.current);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--consent-height');
    };
  }, [open]);

  function choose(value) {
    setPreference(value);
    setChoice(preference());
    setManaging(false);
  }

  if (!open) return null;
  return (
    <section ref={panel} className="analytics-consent" aria-label="Cookie preferences">
      <h2>{managing ? 'Manage cookie preferences' : 'Your cookie choices'}</h2>
      <p>Essential storage keeps the site working and remembers your choice. With your permission, Google Analytics helps us understand which public pages and campaigns people use. Advertising and personalisation are off.</p>
      {managing && <p>Analytics is currently {choice === 'accepted' ? 'on' : 'off'}. You can change this at any time. <Link href="/privacy#analytics">Read the Privacy Notice</Link>.</p>}
      <div className="analytics-consent__actions">
        <button className="ut-btn ut-btn--primary" type="button" onClick={() => choose('accepted')}>Accept analytics</button>
        <button className="ut-btn ut-btn--secondary" type="button" onClick={() => choose('rejected')}>Reject analytics</button>
        {managing
          ? <button className="analytics-preferences" type="button" onClick={() => setManaging(false)}>Close preferences</button>
          : <button className="analytics-preferences" type="button" onClick={() => setManaging(true)}>Manage preferences</button>}
      </div>
    </section>
  );
}
