(() => {
  if (window.parent === window || !/^https:\/\/(www\.)?unboxedtogether\.com$/.test(location.origin)) return;
  const measurementId = 'G-NWQ20LHMYL';
  let loaded = false;
  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || event.origin !== location.origin) return;
    if (event.data === 'ut-analytics-init') {
      window.parent.postMessage('ut-analytics-ready', event.origin);
      return;
    }
    const { name, parameters } = event.data || {};
    if (!name || !parameters) return;
    if (!loaded) {
      loaded = true;
      window.dataLayer = [];
      function gtag() { window.dataLayer.push(arguments); }
      window.gtag = gtag;
      gtag('consent', 'default', {
        analytics_storage: 'granted',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
      });
      gtag('set', {
        send_page_view: false,
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
      });
      gtag('js', new Date());
      gtag('config', measurementId, {
        send_page_view: false,
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
        cookie_prefix: 'ut_analytics',
        cookie_update: false,
        cookie_expires: 0,
        client_id: parameters.client_id,
        session_id: parameters.session_id,
        page_location: 'https://unboxedtogether.com/',
        page_referrer: '',
        page_title: 'Unboxed Together',
      });
      const script = document.createElement('script');
      script.async = true;
      script.referrerPolicy = 'no-referrer';
      script.src = 'https://www.googletagmanager.com/gtag/js?id=' + measurementId;
      document.head.append(script);
    }
    window.gtag('event', name, { ...parameters, send_to: measurementId });
  });
})();
