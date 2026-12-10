/* events.js — the site's event record (Change 统计装到正式站 §2, owner-accounts.md "Events")
 * One helper, window.sfcTrack(name, props), POSTs every site event to
 * POST /api/_site/events (Worker → D1 shipsite_events) at the moment the event
 * happens — never as a batch on page load:
 *   page_view         — once per actual page view (the served page being viewed IS
 *                       that moment on a static site; this is how a visit is recorded)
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

  function track(name, props) {
    try {
      var payload = JSON.stringify({ name: name, path: window.location.pathname, props: props || null });
      var p = window.fetch('/api/_site/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
        credentials: 'omit'
      });
      if (p && p.catch) p.catch(function () {});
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

  /* page_view — the visit itself */
  track('page_view');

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
