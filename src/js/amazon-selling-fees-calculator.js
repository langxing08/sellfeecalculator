/* SellFee Calculator — Amazon selling fees page module (growth 2026-12-20: new_page amazon-selling-fees-calculator)
 * Dedicated bootstrap for /amazon-selling-fees-calculator/.
 *
 * Same contract as src/js/amazon-fba.js (this page's markup is the shared data-fba-calc /
 * data-fba-in shape): the engine takes FBA-specific inputs (units, unit weight lb, storage
 * cu ft, storage season) that calculator.js's fixed currentInputs() whitelist never
 * forwards, so this module owns the whole tool — instant debounced recalc, fee-line
 * rendering with per-line official sources, and the data-driven category picker /
 * referral / fulfillment / storage tables rendered from window.__FEES__.platforms.amazon_fba
 * (the static rows in the page HTML are the no-JS fallback seed). This page has no
 * eBay/Etsy compare table, so unlike amazon-fba.js there is no comparison block.
 *
 * Rates are never duplicated here: every number comes from FeeEngine.calc('amazon_fba', ...)
 * reading the versioned rate library the build injects as window.__FEES__ (v2026.11.5 in
 * production — referral category forks + $0.30/item minimum, fulfillment weight bands,
 * $0.29 inbound placement, monthly storage by season). Contract mirrors calculator.js:
 * FeeEngine.fmt for money, sfcTrack('calc_completed') on the first successful render.
 * Zero network calls — every number stays in the browser.
 */
(function () {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof window.FeeEngine === 'undefined') return;
  const FEES = window.__FEES__;
  const P = FEES && FEES.platforms && (FEES.platforms.amazon_fba || FEES.platforms['amazon-fba']);
  if (!P) return;

  const root = document.querySelector('[data-fba-calc]');
  if (!root || root.dataset.sellingFeesWired === '1') return; // guard: never wire this root twice
  root.dataset.sellingFeesWired = '1';

  const fmt = FeeEngine.fmt;
  const pct = FeeEngine.pct;
  const esc = typeof window.sfcEsc === 'function' ? window.sfcEsc : function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  const money = function (el) {
    if (!el) return 0;
    const v = parseFloat(String(el.value).replace(/[^0-9.]/g, ''));
    return isFinite(v) && v > 0 ? v : 0;
  };
  const numval = function (el) {
    if (!el) return 0;
    const v = parseFloat(String(el.value).replace(/[^0-9.]/g, ''));
    return isFinite(v) ? v : 0;
  };

  const tbody = root.querySelector('.fee-lines tbody');
  const headLabel = root.querySelector('[data-result-head]');
  const netVal = root.querySelector('.net-row .val');
  const errBox = root.querySelector('[data-calc-error]');
  const priceEl = root.querySelector('[data-fba-in="price"]');
  const shipEl = root.querySelector('[data-fba-in="shipping"]');
  const catEl = root.querySelector('[data-fba-in="category"]');
  const unitsEl = root.querySelector('[data-fba-in="units"]');
  const weightEl = root.querySelector('[data-fba-in="weight-lb"]');
  const storageEl = root.querySelector('[data-fba-in="storage-cuft"]');
  const seasonEl = root.querySelector('[data-fba-in="storage-season"]');

  /* ---- data-driven UI: category picker, referral + fulfillment tables, storage rates ---- */
  const cats = (P.referral_fee && P.referral_fee.categories) || {};
  if (catEl && Object.keys(cats).length) {
    catEl.innerHTML = Object.keys(cats).map(function (k) {
      return '<option value="' + esc(k) + '">' + esc(cats[k].label || k) + ' — ' + pct(cats[k].rate) + '</option>';
    }).join('');
    if (cats.most) catEl.value = 'most';
  }
  function catLabel() {
    const c = cats[catEl && catEl.value];
    return (c && c.label) || 'most categories';
  }

  const refRows = document.querySelector('[data-referral-rows]');
  if (refRows && Object.keys(cats).length) {
    refRows.innerHTML = Object.keys(cats).map(function (k) {
      const c = cats[k]; const s = c.source || {};
      return '<tr><td>' + esc(c.label || k) + '</td><td>' + pct(c.rate) + '</td><td><span class="chip-verify">' + esc(s.verified_date || '') + ' ↗</span></td></tr>';
    }).join('');
  }

  const fulfilRows = document.querySelector('[data-fulfillment-rows]');
  const T = (P.fulfillment_fee && P.fulfillment_fee.tiers) || [];
  if (fulfilRows && T.length) {
    fulfilRows.innerHTML = T.map(function (t) {
      let fee = fmt(Math.round(Number(t.fee) * 100));
      if (t.per_lb_fee !== undefined) fee += ' + ' + fmt(Math.round(t.per_lb_fee * 100)) + '/lb above ' + t.per_lb_above + ' lb';
      return '<tr><td>' + esc(t.label || '') + '</td><td>' + fee + '</td></tr>';
    }).join('');
  }

  const storeRates = (P.monthly_storage_fee && P.monthly_storage_fee.standard_size) || {};
  Array.prototype.forEach.call(document.querySelectorAll('[data-storage-rate]'), function (el) {
    const k = el.getAttribute('data-storage-rate') === 'oct' ? 'october_december' : 'january_september';
    if (storeRates[k] !== undefined) el.textContent = fmt(Math.round(storeRates[k] * 100)) + '/cu ft';
  });

  function lineHtml(l) {
    const s = l.source || {};
    const src = s.url
      ? '<span class="srcline">— <a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.label || 'official source') + '</a><span class="chip-verify">Verified ' + esc(s.verifiedAt || '') + ' ↗</span></span>'
      : '';
    return '<tr><td class="c-name">' + esc(l.label) + (l.note ? ' <span class="note">' + esc(l.note) + '</span>' : '') + src + '</td>'
      + '<td class="c-amt fee-amt">−' + fmt(l.amount) + '</td></tr>';
  }

  let debounceT = null, firstRender = true;
  function recalc() {
    clearTimeout(debounceT);
    debounceT = setTimeout(function () {
      const inputs = {
        price: money(priceEl),
        shipping: money(shipEl),
        category: (catEl && catEl.value) || 'most',
        units: Math.max(1, Math.round(numval(unitsEl) || 1)),
        weightLb: numval(weightEl),
        storageCuFt: numval(storageEl),
        storageSeason: (seasonEl && seasonEl.value) || 'jan',
      };
      let result;
      try {
        result = FeeEngine.calc('amazon_fba', FEES, inputs);
      } catch (e) {
        if (errBox) {
          errBox.hidden = false;
          errBox.textContent = /20 lb/.test(String(e && e.message))
            ? 'Over 20 lb per unit? This calculator prices US standard-size FBA only (up to 20 lb) — oversize fulfillment tiers are not modeled yet.'
            : 'This combination cannot be computed — check the inputs.';
        }
        return;
      }
      if (errBox) { errBox.hidden = true; errBox.textContent = ''; }
      if (tbody) {
        tbody.innerHTML = result.lines.map(lineHtml).join('')
          + '<tr class="fee-total"><td class="c-name fee-total-lbl">Fees total</td><td class="c-amt fee-total-amt">−' + fmt(result.feesTotal) + '</td></tr>';
      }
      if (headLabel) headLabel.textContent = 'Results — ' + catLabel() + ', ' + fmt(result.orderTotal);
      if (netVal) netVal.innerHTML = fmt(result.netProceeds) + ' <small>of ' + fmt(result.orderTotal) + '</small>';
      root.dataset.lastResult = JSON.stringify({ feesTotal: result.feesTotal, netProceeds: result.netProceeds, orderTotal: result.orderTotal });
      if (firstRender && result.orderTotal > 0) {
        firstRender = false;
        if (window.sfcTrack) window.sfcTrack('calc_completed', { calculator: document.body.dataset.calc || 'amazon_selling_fees', category: String(inputs.category) });
      }
    }, 120);
  }

  Array.prototype.forEach.call(root.querySelectorAll('[data-fba-in]'), function (el) {
    el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', recalc);
  });
  recalc();
})();
