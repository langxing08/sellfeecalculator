/* SellFee Calculator — owner analytics tag loader + dual-send event helper.
 *
 * Change 统计装到正式站: every vendor tag is driven by the site config's analyticsTags,
 * which the build wires into each rendered page's <head> as window.__SFC_ANALYTICS_TAGS__
 * — PRODUCTION BUILD ONLY (NEXT_PUBLIC_BUILD_ENV=production). Preview builds inject no
 * config, so this loader loads nothing and sends nothing there. Ids are never hardcoded:
 * the only addresses named in this file are the five vendor endpoints. Vendor bootstraps
 * (dataLayer/gtag, clarity queue, gtm.start push) are ordinary code, never script text.
 * The prod-host guard stays as a second layer.
 */
(function () {
  'use strict';
  const PROD_HOST = window.__SFC_PROD_HOST__ || '';
  const TAGS = window.__SFC_ANALYTICS_TAGS__ || null;
  const isProd = !!PROD_HOST && location.hostname === PROD_HOST;
  /* R18b geo split (decisions #15 ①) — unchanged: UK/EU + unknown visitors get cookieless
   * Plausible ONLY; GA4 loads just for known non-EU countries. Country comes from
   * the Worker (request.cf.country -> window.__SFC_GEO__); missing => UNKNOWN => GA4 off. */
  const GEO = window.__SFC_GEO__ || '';
  const ga4Allowed = typeof window.sfcGeoGA4Allowed === 'function' ? window.sfcGeoGA4Allowed(GEO) : false;

  function appendScript(src, attrs, useDefer) {
    const s = document.createElement('script');
    if (useDefer) s.defer = true; else s.async = true;
    s.src = src;
    if (attrs) for (const k in attrs) s.setAttribute(k, attrs[k]);
    document.head.appendChild(s);
  }

  window.sfcTrack = function (event, params) {
    if (!isProd) return;
    const p = params || {};
    try {
      if (TAGS && TAGS.ga4 && ga4Allowed && typeof gtag === 'function') gtag('event', event, p);
      if (TAGS && TAGS.plausible && typeof window.plausible === 'function') window.plausible(event, { props: p });
    } catch (e) { /* analytics must never break the page */ }
  };

  /* Nothing loads and nothing sends unless this is a production build on the prod host. */
  if (!isProd || !TAGS) return;

  /* GA4 — gtag.js, id from analyticsTags.ga4 (geo gate above still applies) */
  if (TAGS.ga4 && ga4Allowed) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    gtag('js', new Date());
    gtag('config', TAGS.ga4, { anonymize_ip: true });
    appendScript('https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(TAGS.ga4));
  }
  /* Microsoft Clarity — queue bootstrap, id from analyticsTags.clarity */
  if (TAGS.clarity) {
    window.clarity = window.clarity || function () { (window.clarity.q = window.clarity.q || []).push(arguments); };
    appendScript('https://www.clarity.ms/tag/' + encodeURIComponent(TAGS.clarity));
  }
  /* Google Tag Manager — dataLayer gtm.start push, container from analyticsTags.gtm */
  if (TAGS.gtm) {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
    appendScript('https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(TAGS.gtm));
  }
  /* Cloudflare Web Analytics — token from analyticsTags.cloudflare */
  if (TAGS.cloudflare) {
    appendScript('https://static.cloudflareinsights.com/beacon.min.js',
      { 'data-cf-beacon': JSON.stringify({ token: TAGS.cloudflare }) }, true);
  }
  /* Plausible — src + domain read from analyticsTags.plausible (config only;
   * no default script URL is ever written here) */
  if (TAGS.plausible && TAGS.plausible.src && TAGS.plausible.domain) {
    appendScript(TAGS.plausible.src, { 'data-domain': TAGS.plausible.domain }, true);
  }
})();
