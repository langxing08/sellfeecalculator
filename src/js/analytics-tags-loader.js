/* SellFee Calculator — analytics tag loader (inlined into <head> at build time)
 * The production gate is decided by the BUILD (scripts/build.mjs): this file is only
 * ever inlined into a page when the build env is NEXT_PUBLIC_BUILD_ENV=production, so
 * preview builds ship nothing and this code never runs on a preview.
 * Values come from site.config.json → analyticsTags, rendered at build time into
 * window.__SFC_ANALYTICS_TAGS__ — no id is hardcoded here, so an id change is a config
 * edit, never a code edit. This file names NO address other than the five vendor
 * endpoints below; Plausible's src is read from the config, never written.
 * Every tag loads only when its key exists; vendor bootstrap is ordinary JS
 * (document.createElement), never assembled script text. */
(function () {
  'use strict';
  if (window.__SFC_ANALYTICS_TAGS_LOADER__) return;
  window.__SFC_ANALYTICS_TAGS_LOADER__ = true;
  var tags = window.__SFC_ANALYTICS_TAGS__ || {};

  function addScript(src, attrs) {
    var s = document.createElement('script');
    s.src = src;
    s.async = true;
    if (attrs) {
      for (var k in attrs) {
        if (attrs[k] != null) s.setAttribute(k, attrs[k]);
      }
    }
    document.head.appendChild(s);
  }

  /* GA4 — gtag.js */
  if (tags.ga4) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', tags.ga4);
    addScript('https://www.googletagmanager.com/gtag/js?id=' + tags.ga4);
  }

  /* Microsoft Clarity */
  if (tags.clarity) {
    window.clarity = window.clarity || function () {
      (window.clarity.q = window.clarity.q || []).push(arguments);
    };
    addScript('https://www.clarity.ms/tag/' + tags.clarity);
  }

  /* Google Tag Manager */
  if (tags.gtm) {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
    addScript('https://www.googletagmanager.com/gtm.js?id=' + tags.gtm);
  }

  /* Cloudflare Web Analytics */
  if (tags.cloudflare) {
    addScript('https://static.cloudflareinsights.com/beacon.min.js',
      { 'data-cf-beacon': JSON.stringify({ token: tags.cloudflare }) });
  }

  /* Plausible — src + data-domain both read from the config */
  if (tags.plausible && tags.plausible.src) {
    addScript(tags.plausible.src, { 'data-domain': tags.plausible.domain });
  }
})();
