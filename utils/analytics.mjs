const preferenceKey = 'ut-analytics-consent-v1';
const visitorKey = 'ut-analytics-visitor';
const sessionKey = 'ut-analytics-session';
const checkoutKey = 'ut-analytics-checkout';
const subscriptionKey = 'ut-analytics-subscription';
const cancellationKey = 'ut-analytics-cancellation';
const purchaseHistoryKey = 'ut-analytics-purchases';
const cookieNames = ['_ga', '_ga_NWQ20LHMYL', 'ut_analytics_ga', 'ut_analytics_ga_NWQ20LHMYL'];
const canonical = 'https://unboxedtogether.com';
const publicPaths = new Set([
  '/', '/home', '/additives', '/book', '/brainz', '/community', '/education',
  '/join-us', '/local-food-network', '/meet-the-team', '/membership', '/privacy', '/socials',
  '/story', '/terms', '/barcode-challenge',
]);
const eventNames = new Set([
  'page_view', 'scroll', 'click', 'user_engagement', 'sign_up', 'login', 'email_verified',
  'membership_started', 'membership_upgraded', 'membership_cancelled', 'subscription_started',
  'barcode_page_view', 'barcode_signup_click', 'barcode_registration_complete', 'barcode_guide_download',
  'barcode_challenge_started', 'barcode_challenge_completed', 'library_view', 'guide_download',
  'view_item', 'begin_checkout', 'purchase', 'refund',
]);
const campaignFields = {
  utm_source: ['facebook', 'instagram', 'tiktok', 'linkedin', 'threads', 'youtube', 'google', 'bing', 'email', 'newsletter', 'metricool', 'referral', 'meta'],
  utm_medium: ['social', 'organic', 'organic_social', 'paid_social', 'paid', 'cpc', 'ppc', 'email', 'referral', 'display', 'video'],
  utm_campaign: ['barcode_challenge', 'barcode_challenge_2027', 'january_2027', 'unboxed_library', 'membership'],
  utm_id: ['barcode_2027', 'library', 'membership'],
  utm_content: ['bio', 'post', 'story', 'reel', 'video', 'newsletter', 'ad'],
  utm_term: ['barcode_challenge', 'food_labels', 'unboxed_together'],
};
const campaignParameters = {
  utm_source: 'campaign_source',
  utm_medium: 'campaign_medium',
  utm_campaign: 'campaign_name',
  utm_id: 'campaign_id',
  utm_content: 'campaign_content',
  utm_term: 'campaign_term',
};
const knownReferrers = new Set([
  'facebook.com', 'instagram.com', 'tiktok.com', 'linkedin.com', 'youtube.com',
  'google.com', 'google.co.uk', 'bing.com', 'metricool.com', 'ingramspark.com',
  'amazon.co.uk', 'amzn.eu', 'waterstones.com', 'blackwells.co.uk', 'brainzmagazine.com',
]);
let frame;
let ready = false;
let queue = [];
let landing;
let page;
let previousPublicPath;
const sent = new Set();

export function isAnalyticsProduction() {
  return typeof window !== 'undefined' && process.env.NODE_ENV === 'production' && process.env.NEXT_PUBLIC_ANALYTICS_PRODUCTION === '1'
    && /^https:\/\/(www\.)?unboxedtogether\.com$/.test(window.location.origin);
}

export function pagePath(pathname) {
  const path = pathname.replace(/\/$/, '') || '/';
  if (publicPaths.has(path)) return path;
  return /^\/(additives|ingredients|education|local-food-network)\/\[slug\]$/.test(path)
    ? path.replace('[slug]', 'detail') : null;
}

export function campaign(search) {
  const params = new URLSearchParams(search);
  return Object.fromEntries(Object.entries(campaignFields).flatMap(([key, allowed]) => {
    const value = params.get(key)?.toLowerCase().replace(/-/g, '_');
    return allowed.includes(value) ? [[key, value]] : [];
  }));
}

export function referrerOrigin(value) {
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.hostname.endsWith('.unboxedtogether.com') || url.hostname === 'unboxedtogether.com') return '';
    if (url.hostname === 'stripe.com' || url.hostname.endsWith('.stripe.com')) return '';
    const domain = [...knownReferrers].find((host) => url.hostname === host || url.hostname.endsWith('.' + host));
    return domain ? 'https://' + domain : 'https://external-referral.invalid/';
  } catch {
    return '';
  }
}

function read(storage, key) {
  try { return window[storage].getItem(key); } catch { return null; }
}
function write(storage, key, value) {
  try {
    if (value === null) window[storage].removeItem(key);
    else window[storage].setItem(key, value);
  } catch { /* Storage can be disabled by the browser. */ }
}

export function preference() {
  return read('localStorage', preferenceKey);
}
export function hasAnalyticsConsent() {
  return isAnalyticsProduction() && preference() === 'accepted';
}

function stop() {
  frame?.remove();
  frame = undefined;
  ready = false;
  queue = [];
  page = undefined;
  landing = undefined;
  previousPublicPath = undefined;
  sent.clear();
}
export function setPreference(value) {
  write('localStorage', preferenceKey, value);
  if (value !== 'accepted') {
    stop();
    write('localStorage', visitorKey, null);
    write('localStorage', sessionKey, null);
    write('sessionStorage', checkoutKey, null);
    write('sessionStorage', subscriptionKey, null);
    write('localStorage', cancellationKey, null);
    write('localStorage', purchaseHistoryKey, null);
    for (const name of cookieNames) {
      document.cookie = name + '=; Max-Age=0; Path=/; Secure';
      document.cookie = name + '=; Max-Age=0; Path=/; Domain=unboxedtogether.com; Secure';
    }
  }
  window.dispatchEvent(new Event('ut-analytics-preference'));
}
export function syncPreference() {
  if (!hasAnalyticsConsent()) stop();
}

function identifiers() {
  const now = Date.now();
  let visitor = read('localStorage', visitorKey);
  const issued = Number(visitor?.split('.')[1]);
  if (!/^\d+\.\d+$/.test(visitor || '') || now - issued * 1000 > 365 * 86400000) {
    visitor = crypto.getRandomValues(new Uint32Array(1))[0] + '.' + Math.floor(now / 1000);
    write('localStorage', visitorKey, visitor);
  }
  const [existing, last] = (read('localStorage', sessionKey) || '').split(':').map(Number);
  const session = existing && now - last < 30 * 60 * 1000 ? existing : Math.floor(now / 1000);
  write('localStorage', sessionKey, session + ':' + now);
  return { client_id: visitor, session_id: session };
}

function deliver(event) {
  if (!hasAnalyticsConsent()) return;
  frame.contentWindow.postMessage(event, window.location.origin);
}
function openFrame() {
  frame = document.createElement('iframe');
  frame.className = 'analytics-frame';
  frame.tabIndex = -1;
  frame.setAttribute('aria-hidden', 'true');
  frame.title = 'Analytics';
  frame.referrerPolicy = 'no-referrer';
  frame.src = '/analytics/frame.html';
  const opened = frame;
  opened.addEventListener('load', () => {
    if (frame === opened) opened.contentWindow.postMessage('ut-analytics-init', window.location.origin);
  }, { once: true });
  document.body.append(frame);
}
export function receiveAnalyticsReady(event) {
  if (!frame || event.source !== frame.contentWindow || event.origin !== window.location.origin || event.data !== 'ut-analytics-ready' || !hasAnalyticsConsent()) return;
  ready = true;
  queue.forEach(deliver);
  queue = [];
}
export function captureLanding(search, referrer) {
  if (!landing) landing = { ...campaign(search), referrer: referrerOrigin(referrer) };
}

function emit(name, parameters = {}) {
  if (!eventNames.has(name) || !hasAnalyticsConsent()) return false;
  const { referrer = '', ...utm } = landing || {};
  const currentPage = page?.key === (window.location.pathname.replace(/\/$/, '') || '/') ? page : undefined;
  const location = new URL(canonical + (currentPage?.path || '/'));
  const attribution = {};
  if (name === 'page_view' && !currentPage?.previous) {
    for (const [key, value] of Object.entries(utm)) {
      location.searchParams.set(key, value);
      attribution[campaignParameters[key]] = value;
    }
  }
  const event = {
    name,
    parameters: {
      ...identifiers(),
      ...attribution,
      page_location: location.href,
      page_title: currentPage?.path || 'Unboxed Together',
      page_referrer: currentPage?.previous ? canonical + currentPage.previous : referrer,
      ...parameters,
    },
  };
  if (!frame) openFrame();
  if (ready) deliver(event);
  else if (queue.length < 100) queue.push(event);
  else return false;
  return true;
}

export function track(name) {
  emit(name);
}
export function trackPublicPage(path, navigationKey) {
  if (!hasAnalyticsConsent()) return;
  if (!path) {
    page = undefined;
    return;
  }
  if (page?.key === navigationKey) return;
  page = { path, key: navigationKey, previous: previousPublicPath, scrolled: false };
  previousPublicPath = path;
  emit('page_view');
  if (path === '/barcode-challenge') emit('barcode_page_view');
  if (path === '/education') emit('library_view');
}
export function trackScroll() {
  if (!page || page.scrolled) return;
  page.scrolled = emit('scroll', { percent_scrolled: 90 });
}
export function trackEngagement(ms) {
  if (page && ms >= 1000) emit('user_engagement', { engagement_time_msec: Math.round(ms) });
}
export function trackOutbound(href) {
  const origin = referrerOrigin(href);
  if (page?.key === (window.location.pathname.replace(/\/$/, '') || '/') && origin) emit('click', { outbound: true, link_domain: new URL(origin).hostname === 'external-referral.invalid' ? 'external' : new URL(origin).hostname });
}
const itemIds = new Map([
  ['membership', 'membership'],
  ['30-day-barcode-challenge-complete-guide', '30-day-barcode-challenge-complete-guide'],
  ['barcode-free-information-guide', 'barcode-free-information-guide'],
]);
function itemId(product) {
  return itemIds.get(product) || 'digital_guide';
}
export function trackItem(name, product, key, kind = product.slug) {
  if (!['view_item', 'begin_checkout'].includes(name) || product.currency?.toLowerCase() !== 'gbp' || !Number.isSafeInteger(product.amount) || product.amount < 0) return;
  if (key && sent.has(key)) return false;
  const tracked = emit(name, {
    currency: 'GBP', value: product.amount / 100,
    items: [{ item_id: itemId(kind), quantity: 1, price: product.amount / 100 }],
  });
  if (tracked && key) sent.add(key);
  return tracked;
}
const opaqueOrder = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
export function rememberCheckout(order) {
  if (hasAnalyticsConsent() && opaqueOrder.test(order || '')) write('sessionStorage', checkoutKey, order);
}
export function pendingCheckout() {
  return hasAnalyticsConsent() ? read('sessionStorage', checkoutKey) : null;
}
export function trackPurchase(order) {
  if (!opaqueOrder.test(order?.id || '') || order.id !== pendingCheckout() || !order.livemode || !order.paid_at
    || !['paid', 'partially_refunded', 'refunded'].includes(order.state) || order.currency !== 'gbp'
    || !Number.isSafeInteger(order.amount) || order.amount <= 0) return false;
  const value = order.amount / 100;
  if (!emit('purchase', { transaction_id: order.id, currency: 'GBP', value, items: [{ item_id: itemId(order.product), quantity: 1, price: value }] })) return false;
  write('sessionStorage', checkoutKey, null);
  return true;
}

export async function downloadGuide(event, filename, barcode = false, showError) {
  if (!hasAnalyticsConsent() || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const href = event.currentTarget.href;
  event.preventDefault();
  try {
    const response = await fetch(href);
    if (!response.ok || !response.headers.get('Content-Type')?.startsWith('application/pdf')) throw new Error('Guide unavailable');
    const objectUrl = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    track('guide_download');
    if (barcode) track('barcode_guide_download');
  } catch {
    if (showError) showError('The guide could not be downloaded. Please try again.');
    else window.location.assign(href);
  }
}

export function rememberSubscription(id) {
  if (hasAnalyticsConsent() && opaqueOrder.test(id || '')) write('sessionStorage', subscriptionKey, id);
}
export function confirmSubscription(subscription) {
  if (!hasAnalyticsConsent() || subscription.id !== read('sessionStorage', subscriptionKey)
    || subscription.status !== 'active' || !subscription.started_at) return;
  write('sessionStorage', subscriptionKey, null);
  track('membership_upgraded');
  track('subscription_started');
}
export function rememberCancellation(id) {
  if (hasAnalyticsConsent()) write('localStorage', cancellationKey, opaqueOrder.test(id || '') ? id : null);
}
export function confirmCancellation(subscription) {
  if (!hasAnalyticsConsent() || subscription.id !== read('localStorage', cancellationKey)
    || subscription.status !== 'canceled') return;
  write('localStorage', cancellationKey, null);
  track('membership_cancelled');
}

function purchaseHistory() {
  try { return JSON.parse(read('localStorage', purchaseHistoryKey)) || {}; } catch { return {}; }
}
export function trackObservedOrders(orders) {
  if (!hasAnalyticsConsent()) return;
  const history = purchaseHistory();
  const now = Date.now();
  let changed = false;
  for (const [id, item] of Object.entries(history)) {
    if (now - item.at > 90 * 86400000) {
      delete history[id];
      changed = true;
    }
  }
  for (const order of orders) {
    if (!order.livemode || order.currency !== 'gbp' || !opaqueOrder.test(order.id)) continue;
    if (!history[order.id] && trackPurchase(order)) {
      history[order.id] = { at: now, refunded: 0 };
      changed = true;
    }
    const recorded = history[order.id];
    if (!recorded || !['refunded', 'partially_refunded'].includes(order.state) || !Number.isSafeInteger(order.refunded) || order.refunded <= recorded.refunded) continue;
    if (emit('refund', { transaction_id: order.id, currency: 'GBP', value: (order.refunded - recorded.refunded) / 100 })) {
      recorded.refunded = order.refunded;
      changed = true;
    }
  }
  if (changed) write('localStorage', purchaseHistoryKey, JSON.stringify(history));
}
