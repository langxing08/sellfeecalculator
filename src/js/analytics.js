/* SellFee Calculator — analytics (GA4 + Plausible dual-send, hostname guard at load layer, A7)
 * Loads nothing and sends nothing unless location.hostname === PROD_HOST (build-injected).
 * Preview (workers.dev) stays clean: zero network requests to either analytics vendor.
 */
(function () {
  'use strict';
  const PROD_HOST = window.__SFC_PROD_HOST__ || '';
  const GA4_ID = window.__SFC_GA4__ || '';
  const PLAUSIBLE_DOMAIN = window.__SFC_PLAUSIBLE__ || '';
  const PLAUSIBLE_SRC = window.__SFC_PLAUSIBLE_SRC__ || 'https://plausible.io/js/script.js';
  const isProd = location.hostname === PROD_HOST && !!PROD_HOST;
  /* R18b geo split (decisions #15 ①): UK/EU + unknown visitors get cookieless
   * Plausible ONLY; GA4 loads just for known non-EU countries. Country comes from
   * the Worker (request.cf.country -> window.__SFC_GEO__); missing => UNKNOWN => GA4 off. */
  const GEO = window.__SFC_GEO__ || '';
  const geoRegion = typeof window.sfcGeoRegion === 'function' ? window.sfcGeoRegion(GEO) : 'UNKNOWN';
  const ga4Allowed = typeof window.sfcGeoGA4Allowed === 'function' ? window.sfcGeoGA4Allowed(GEO) : false;

  window.sfcTrack = function (event, params) {
    if (!isProd) return;
    const p = params || {};
    try {
      if (ga4Allowed && GA4_ID && typeof gtag === 'function') gtag('event', event, p);
      if (PLAUSIBLE_DOMAIN && typeof window.plausible === 'function') window.plausible(event, { props: p });
    } catch (e) { /* analytics must never break the page */ }
  };

  if (!isProd) return;

  // Load vendors only on the production host — GA4 additionally gated by geo
  if (GA4_ID && ga4Allowed) {
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA4_ID);
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    gtag('js', new Date());
    gtag('config', GA4_ID, { anonymize_ip: true });
  }
  if (PLAUSIBLE_DOMAIN) {
    const s = document.createElement('script');
    s.defer = true;
    s.setAttribute('data-domain', PLAUSIBLE_DOMAIN);
    s.src = PLAUSIBLE_SRC;
    document.head.appendChild(s);
  }
})();
