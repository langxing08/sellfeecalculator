/* SellFee Calculator — Amazon fulfillment fees page module (strat-2026-12-16)
 * Dedicated bootstrap for /amazon-fulfillment-fees-calculator/.
 *
 * Why a dedicated script instead of the generic calculator.js bootstrap: the page
 * prices ONE line — the FBA pick/pack/ship fulfillment fee by size tier and weight —
 * with inputs (unit weight, units) that calculator.js's fixed currentInputs()
 * whitelist never forwards. This module owns the whole tool: instant debounced
 * recalc, band detection, per-line official-source rendering, and the tier table
 * re-rendered from window.__FEES__.platforms.amazon_fba (the static rows in the
 * page HTML are the no-JS fallback seed).
 *
 * Band edges (≤ 1 lb small standard, ≤ 2 lb large-standard flat, ≤ 20 lb per-lb
 * tail) are the documented structure of Amazon's standard-size envelope; the fee
 * VALUES always come from the library's fulfillment_fee.tiers, so a rate bump
 * re-prices the tool with no code change. Oversize (> 20 lb) is disclosed with a
 * pointer to the official rate card, never invented.
 * Contract mirrors amazon-fba.js: window.__FEES__ + FeeEngine already on the page
 * (calc:true route), FeeEngine.fmt for money, sfcTrack('calc_completed') on the
 * first successful render. Zero network calls — every number stays in the browser.
 */
(function () {
  'use strict';
  if (typeof window.FeeEngine === 'undefined') return;
  const FEES = window.__FEES__;
  const P = FEES && FEES.platforms && (FEES.platforms.amazon_fba || FEES.platforms['amazon-fba']);
  if (!P) return;

  const root = document.querySelector('[data-affcalc]');
  if (!root) return;

  const fmt = FeeEngine.fmt;
  const toC = typeof FeeEngine.toCents === 'function'
    ? FeeEngine.toCents
    : function (d) { return Math.round(Number(d) * 100 + Number.EPSILON); };
  const esc = typeof window.sfcEsc === 'function' ? window.sfcEsc : function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  const numval = function (el) {
    if (!el) return 0;
    const v = parseFloat(String(el.value).replace(/[^0-9.]/g, ''));
    return isFinite(v) ? v : 0;
  };

  /* ---- library tiers + documented band structure ---- */
  const T = (P.fulfillment_fee && P.fulfillment_fee.tiers) || [];
  const SMALL_MAX_LB = 1;     // small standard ceiling
  const FLAT_MAX_LB = 2;      // large-standard flat-band ceiling
  const STANDARD_MAX_LB = 20; // standard-size envelope ceiling
  const SRC = { url: 'https://sell.amazon.com/fulfillment-by-amazon', label: 'Amazon: FBA features and fees (official)' };
  const verifiedAt = (P.fulfillment_fee && P.fulfillment_fee.source && P.fulfillment_fee.source.verified_date)
    || (P.source && P.source.verified_date) || '';
  const SHORT_BANDS = ['Small standard (≤ 1 lb)', 'Large standard (1–2 lb)', 'Large standard (over 2 lb)'];

  function bandFor(w) {
    if (!(w > 0)) return null;            // invalid input
    if (w <= SMALL_MAX_LB) return 0;
    if (w <= FLAT_MAX_LB) return 1;
    if (w <= STANDARD_MAX_LB) return 2;
    return -1;                            // oversize — disclosed, not priced
  }
  function unitFeeCents(idx, w) {
    const t = T[idx];
    if (!t) return null;
    let cents = toC(t.fee);
    if (idx === 2 && t.per_lb_fee !== undefined && t.per_lb_above !== undefined) {
      cents += Math.round(Number(t.per_lb_fee) * (w - Number(t.per_lb_above)) * 100 + Number.EPSILON);
    }
    return cents;
  }

  /* ---- tier table from the library (static rows in the HTML are the seed) ---- */
  const tiersBody = document.querySelector('[data-affc-tiers]');
  if (tiersBody && T.length) {
    tiersBody.innerHTML = T.map(function (t) {
      let fee = fmt(toC(t.fee));
      if (t.per_lb_fee !== undefined && t.per_lb_above !== undefined) {
        fee += ' + ' + fmt(toC(t.per_lb_fee)) + '/lb above ' + esc(String(t.per_lb_above)) + ' lb';
      }
      return '<tr><td>' + esc(t.label || '') + '</td><td>' + fee + '</td></tr>';
    }).join('');
  }

  const tbody = root.querySelector('.fee-lines tbody');
  const headLabel = root.querySelector('[data-result-head]');
  const netVal = root.querySelector('.net-row .val');
  const errBox = root.querySelector('[data-affc-error]');
  const weightEl = root.querySelector('[data-affc-in="weight-lb"]');
  const unitsEl = root.querySelector('[data-affc-in="units"]');

  function showErr(msg) {
    if (errBox) { errBox.hidden = false; errBox.textContent = msg; }
    if (tbody) tbody.innerHTML = '';
    if (netVal) netVal.innerHTML = '—';
  }
  function hideErr() {
    if (errBox) { errBox.hidden = true; errBox.textContent = ''; }
  }
  function lineHtml(label, note, amountCents) {
    const src = '<span class="srcline">— <a href="' + SRC.url + '" target="_blank" rel="noopener">' + esc(SRC.label) + '</a>'
      + (verifiedAt ? '<span class="chip-verify">Verified ' + esc(verifiedAt) + ' ↗</span>' : '')
      + (note ? ' <span class="note">' + esc(note) + '</span>' : '') + '</span>';
    return '<tr><td class="c-name">' + esc(label) + src + '</td>'
      + '<td class="c-amt fee-amt">−' + fmt(amountCents) + '</td></tr>';
  }

  let debounceT = null, firstRender = true;
  function recalc() {
    clearTimeout(debounceT);
    debounceT = setTimeout(function () {
      const w = numval(weightEl);
      const units = Math.max(1, Math.round(numval(unitsEl) || 1));
      if (!(w > 0)) { showErr('Enter a unit weight above 0 lb — the size tiers are weight-driven.'); return; }
      const band = bandFor(w);
      if (band === -1) {
        showErr('Over ' + STANDARD_MAX_LB + ' lb per unit is oversize: the oversize fulfillment tiers are on Amazon\u2019s official rate card but not yet in the rate library, so this calculator prices standard size (up to ' + STANDARD_MAX_LB + ' lb) only — see the official FBA fee page linked below the tool.');
        return;
      }
      const perUnit = unitFeeCents(band, w);
      if (perUnit === null) { showErr('Fulfillment tiers unavailable in the rate library — the fee cannot be computed right now.'); return; }
      hideErr();
      const total = perUnit * units;
      let note = '';
      const t2 = T[2];
      if (band === 2 && t2 && t2.per_lb_fee !== undefined && t2.per_lb_above !== undefined) {
        const extraLb = Math.round((w - Number(t2.per_lb_above)) * 100) / 100;
        note = w + ' lb: ' + fmt(toC(t2.fee)) + ' base + ' + fmt(toC(t2.per_lb_fee)) + '/lb × ' + extraLb + ' lb above the first ' + t2.per_lb_above;
      }
      const unitWord = units === 1 ? 'unit' : 'units';
      if (tbody) {
        tbody.innerHTML = lineHtml('FBA fulfillment fee — ' + SHORT_BANDS[band] + ' × ' + units + ' ' + unitWord, note, perUnit)
          + '<tr class="fee-total"><td class="c-name fee-total-lbl">Fulfillment total</td><td class="c-amt fee-total-amt">−' + fmt(total) + '</td></tr>';
      }
      if (headLabel) headLabel.textContent = 'Results — ' + SHORT_BANDS[band] + ', ' + w + ' lb';
      if (netVal) netVal.innerHTML = fmt(total) + ' <small>for ' + units + ' ' + unitWord + ' at ' + w + ' lb</small>';
      if (firstRender && total > 0) {
        firstRender = false;
        if (window.sfcTrack) window.sfcTrack('calc_completed', { calculator: 'amazon_fulfillment', tier: SHORT_BANDS[band] });
      }
    }, 120);
  }

  Array.prototype.forEach.call(root.querySelectorAll('[data-affc-in]'), function (el) {
    el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', recalc);
  });
  recalc();
})();
