/* events.js — the site's event record (Change 统计装到正式站 §2, owner-accounts.md "Events")
 * One helper, window.sfcTrack(name, props), POSTs every site event to
 * POST /api/_site/events (Worker → D1 shipsite_events) at the moment the event
 * happens — never as a batch on page load. Payload is the kit's single shape
 * {name, path, props, sid}: sid stays '' in aggregate mode (no identifiers, no
 * browser storage) and first-party props carry the build-injected site version
 * as site_version_id.
 *   page_view         — once per actual view of the document (initial load,
 *                       reload, internal navigation) and once per back/forward
 *                       restore from the back/forward cache (pageshow persisted)
 *   fee_calculated    — a calculator rendered a fee result after real user input
 *                       (armed only after the first input/change/click, throttled to
 *                       one row per 10s so keystroke re-renders don't flood the table)
 *   fee_alert_signup  — the waitlist modal form is submitted (feature 'fee-alert')
 *   template_download — the waitlist modal form is submitted (template features)
 * Runs on the production host only (window.__SFC_PROD_HOST__), so workers.dev
 * previews and local dist servers never write rows.
 */
(function () {
  'use strict';
  var PROD_HOST = typeof window.__SFC_PROD_HOST__ === 'string' ? window.__SFC_PROD_HOST__ : '';
  if (!PROD_HOST || window.location.hostname !== PROD_HOST) return;

  /* Build-injected site version (scripts/build.mjs → window.__SFC_VERSION__),
   * passed through as props.site_version_id — never invented here; dropped when
   * absent or not a short plain token. */
  var SITE_VERSION = typeof window.__SFC_VERSION__ === 'string' &&
    /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(window.__SFC_VERSION__) ? window.__SFC_VERSION__ : '';

  /* UTM whitelist values are kept as short plain tokens only — never a raw URL,
   * query string or visitor identifier. */
  function shortToken(v) {
    v = String(v == null ? '' : v).trim();
    return /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(v) ? v : '';
  }

  function track(name, props) {
    try {
      var p = {};
      if (props && typeof props === 'object') {
        for (var k in props) if (Object.prototype.hasOwnProperty.call(props, k)) p[k] = props[k];
      }
      if (SITE_VERSION && !p.site_version_id) p.site_version_id = SITE_VERSION;
      var payload = JSON.stringify({ name: name, path: window.location.pathname, props: p, sid: '' });
      var req = window.fetch('/api/_site/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
        credentials: 'omit'
      });
      if (req && req.catch) req.catch(function () {});
      /* Mirror every recorded event to Clarity (Change 统计装到正式站 §2,
       * owner-accounts.md "Events"): the owner opens Clarity's recordings of one
       * step from Studio's data view. Calls stay literal so Shipsite finds them
       * in the live scripts; optional-call syntax is safe when the tag is absent
       * (cookieless Plausible routes, previews — track() runs on the production
       * host only), and a Clarity throw is swallowed by the catch below. */
      window.clarity?.("event", name);
      window.clarity?.("set", "funnel_step", name);
    } catch (e) { /* measurement must never break the page */ }
  }
  window.sfcTrack = track;

  /* page_view — once per actual view of the document (task_2870b0b8de254dd5a16e:
   * repair of the demonstrated loss of entrance). {entrance: true} only when the
   * view OPENS a visit — the referrer is empty or another host and the navigation
   * was not a reload — and the entrance names its source: the other site's
   * hostname (never the full address) plus short utm_source/utm_medium/
   * utm_campaign and the placement utm_content, each only when present.
   * Nothing about the visit is kept in the browser (aggregate mode). */
  function navigationType() {
    try {
      var nav = performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null;
      if (nav && nav.type) return nav.type;
      if (performance.navigation && performance.navigation.type === 1) return 'reload';
    } catch (e) { /* fall through */ }
    return 'navigate';
  }
  function referrerHost() {
    try {
      if (!document.referrer) return '';
      var h = new URL(document.referrer).hostname;
      return h === window.location.hostname ? '' : h;
    } catch (e) { return ''; }
  }
  function pageView(isEntrance) {
    var props = {};
    if (isEntrance) {
      props.entrance = true;
      var rh = referrerHost();
      if (rh) props.referrer = rh;
      try {
        var q = new URLSearchParams(window.location.search);
        ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'].forEach(function (k) {
          var v = shortToken(q.get(k));
          if (v) props[k] = v;
        });
      } catch (e) { /* utm parsing must never break the page */ }
    }
    track('page_view', props);
  }
  var entrance = navigationType() !== 'reload';
  if (entrance && document.referrer) {
    try { entrance = new URL(document.referrer).hostname !== window.location.hostname; }
    catch (e) { /* unparseable referrer counts as a direct landing */ }
  }
  pageView(entrance);

  /* Back/forward restores served from the back/forward cache do not re-run this
   * script — exactly one page_view per restored view, and never an entrance:
   * the visit already landed when this document first loaded. */
  window.addEventListener('pageshow', function (e) {
    if (e.persisted) pageView(false);
  });

  /* fee_calculated — a result table received its fee rows after the user acted */
  var userActed = false;
  var arm = function () { userActed = true; };
  document.addEventListener('input', arm, { capture: true, passive: true });
  document.addEventListener('change', arm, { capture: true, passive: true });
  document.addEventListener('click', arm, { capture: true, passive: true });

  var lastCalcAt = 0;
  if (typeof MutationObserver === 'function' && document.body) {
    new MutationObserver(function (muts) {
      if (!userActed) return;
      for (var i = 0; i < muts.length; i++) {
        var added = muts[i].addedNodes;
        for (var k = 0; k < added.length; k++) {
          var n = added[k];
          if (n.nodeType === 1 && (n.matches('tr.fee-total') || n.querySelector('tr.fee-total'))) {
            var now = Date.now();
            if (now - lastCalcAt > 10000) { lastCalcAt = now; track('fee_calculated'); }
            return;
          }
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  }

  /* waitlist key events — the form's submit is the moment the action happens
   * (the server answers identically for insert/duplicate by anti-enumeration design). */
  var wlFeature = null;
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-waitlist-open]') : null;
    if (t) wlFeature = t.getAttribute('data-waitlist-open');
  }, { capture: true, passive: true });
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || typeof form.closest !== 'function' || !form.closest('[data-waitlist-modal]')) return;
    var f = wlFeature || 'fee-alert';
    track(f === 'template-download' || f === 'etsy-pricing-template' ? 'template_download' : 'fee_alert_signup', { feature: f });
  }, true);
})();
