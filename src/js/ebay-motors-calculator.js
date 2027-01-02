/* SellFee Calculator — /how-much-does-ebay-charge-to-sell-car/ page module (车辆挂牌费计算器)
 * Tool module in the ebay-calculator.js pattern: it owns its bootstrap because the
 * Motors vehicle fee model is flat-fee based and doesn't map onto the shared
 * FeeEngine calculators (those are driven by data/feerates rate tables; these vehicle
 * rates are standalone constants here, carried with their own official source).
 * Single source for every rate below: the eBay Motors fees official page,
 * verified 2027-01-02. Official model:
 *   - all-inclusive vehicle listing fee: $34 (listing price ≤ $15,000) / $79 (> $15,000),
 *     and a completed vehicle sale charges NO final value fee — the "~$300 flat sale
 *     fee" still quoted by many articles is outdated, never a current rate
 *   - buyer deposit: 2.8% handling fee, deducted from the deposit payout, never
 *     stacked on top of it
 *   - legacy $19/$34/$79 package pricing applies only to auto-renew listings created
 *     before 2026-04-15 — never rendered as the current rate
 * Pure fee math is exported UMD-style (engine.js pattern: window.EbayMotorsCalculator
 * in the browser, module.exports under node:test) so tests assert the tiers and the
 * 2.8% deposit math without DOM.
 * DOM contract (same conventions as [data-calculator="ebay"]): root
 * [data-calculator="ebay-motors"], inputs [data-in="price"] (required) and
 * [data-in="deposit"] (optional), result table .fee-lines tbody, optional
 * [data-result-head] + .net-row .val. Lines render through window.sfcRenderFeeLines
 * so the official-source link and "Verified 2027-01-02" chip come from main.js
 * exactly like every other calculator on the site.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EbayMotorsCalculator = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const toCents = (d) => Math.round(Number(d) * 100 + Number.EPSILON);
  const fmt = (cents) => (cents < 0 ? '-$' : '$') + (Math.abs(cents) / 100).toFixed(2);
  // half-up rounding on a positive cents value (same per-line contract as engine.js §3.2)
  const hu = (c) => Math.floor(c + 0.5);

  /* Rates — eBay Motors fees official page, verified 2027-01-02 */
  const SOURCE = {
    url: 'https://www.ebay.com/help/selling/fees-credits-invoices/selling-fees-vehicles?id=4141',
    label: 'eBay Motors: selling fees for vehicles (official)',
    verifiedAt: '2027-01-02',
  };
  const RATES = {
    listingFeeLowCents: toCents(34),          // listing price ≤ $15,000
    listingFeeHighCents: toCents(79),         // listing price > $15,000
    listingFeeThresholdCents: toCents(15000), // tier boundary (inclusive)
    depositFeeRate: 0.028,                    // deducted from the buyer's deposit payout
    finalValueFee: null,                      // vehicles: no final value fee on sale
  };

  /* Vehicle listing fee tier: ≤ $15,000 → $34, above → $79; $0 until a price is set. */
  function listingFeeCents(priceDollars) {
    const p = toCents(priceDollars);
    if (!(p > 0)) return 0;
    return p <= RATES.listingFeeThresholdCents ? RATES.listingFeeLowCents : RATES.listingFeeHighCents;
  }

  /* Deposit handling fee: 2.8% of the buyer deposit, half-up to whole cents; $0 when
   * no deposit is entered. Deducted from the deposit payout — never added on top. */
  function depositFeeCents(depositDollars) {
    const c = toCents(depositDollars);
    return c > 0 ? hu(c * RATES.depositFeeRate) : 0;
  }

  /* Full result in the FeeEngine line shape: lines[] (label / amount / note / source,
   * integer cents), feesTotal = total seller cost (listing fee + deposit handling fee —
   * no final value fee exists), plus per-part cents for tests and e2e checks. */
  function calculate(inp) {
    inp = inp || {};
    const price = Number(inp.price) || 0;
    const deposit = Number(inp.deposit) || 0;
    const priceCents = toCents(price);
    const listingFee = listingFeeCents(price);
    const depositFee = depositFeeCents(deposit);
    const lines = [];

    if (priceCents > 0) {
      lines.push({
        label: 'Vehicle listing fee — all-inclusive (listing price ' + (priceCents <= RATES.listingFeeThresholdCents ? '≤' : 'over') + ' $15,000)',
        amount: listingFee,
        note: 'the only eBay charge to list and sell the vehicle — a completed sale adds no final value fee',
        source: SOURCE,
      });
    } else {
      lines.push({
        label: 'Vehicle listing fee',
        amount: 0,
        note: 'enter the vehicle listing price — $34 at ≤ $15,000, $79 above $15,000',
        source: SOURCE,
      });
    }

    lines.push({
      label: 'Final value fee — none on vehicle sales',
      amount: 0,
      note: 'the "~$300 flat sale fee" still quoted in older articles is outdated — vehicle sales charge no final value fee',
      source: SOURCE,
    });

    lines.push({
      label: 'Deposit handling fee 2.8%' + (deposit > 0 ? '' : ' (if the buyer pays a deposit)'),
      amount: depositFee,
      note: deposit > 0
        ? 'deducted from the buyer\'s ' + fmt(toCents(deposit)) + ' deposit payout — never added on top'
        : 'charged only when the buyer pays a deposit through eBay',
      source: SOURCE,
    });

    const feesTotal = lines.reduce((a, l) => a + l.amount, 0);
    return {
      lines: lines,
      feesTotal: feesTotal,
      totalCost: feesTotal, // listing fee + deposit handling fee; no final value fee
      listingFeeCents: listingFee,
      depositFeeCents: depositFee,
      orderTotal: priceCents,
      netProceeds: priceCents - feesTotal,
    };
  }

  /* ---------- result rendering ---------- */
  // Primary path: main.js's shared renderer (source link + Verified chip per line,
  // red amounts, Fees total row). Fallback keeps the table readable if main.js is
  // ever not loaded ahead of this module.
  function renderLines(tbodyEl, result) {
    if (typeof window !== 'undefined' && window.sfcRenderFeeLines) {
      window.sfcRenderFeeLines(tbodyEl, result, null);
      return;
    }
    let html = '';
    for (const l of result.lines) {
      const srcHtml = l.source && l.source.url
        ? '<span class="srcline"> — <a href="' + esc(l.source.url) + '" target="_blank" rel="noopener">' + esc(l.source.label) + ' ↗</a><span class="chip-verify">Verified ' + esc(l.source.verifiedAt || '') + '</span></span>'
        : '';
      html += '<tr><td class="c-name">' + esc(l.label) + srcHtml + (l.note ? ' <span class="note">' + esc(l.note) + '</span>' : '') + '</td>' +
        '<td class="c-amt ' + (l.amount !== 0 ? 'fee-amt' : '') + '">' + fmt(l.amount) + '</td></tr>';
    }
    html += '<tr class="fee-total"><td class="c-name fee-total-lbl">Fees total</td><td class="c-amt fee-total-amt">' + fmt(result.feesTotal) + '</td></tr>';
    tbodyEl.innerHTML = html;
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------- page bootstrap (real-time) ---------- */
  // Same live-update contract as ebay-calculator.js: IME-safe money inputs via
  // window.sfcMoney, 120ms debounce, one result card per page.
  function init() {
    if (typeof document === 'undefined') return null;
    const rootEl = document.querySelector('[data-calculator="ebay-motors"]');
    if (!rootEl) return null;
    const tbody = rootEl.querySelector('.fee-lines tbody');
    const headLabel = rootEl.querySelector('[data-result-head]');
    const netVal = rootEl.querySelector('.net-row .val');
    const inputs = {};

    Array.from(rootEl.querySelectorAll('[data-in]')).forEach(function (el) {
      const key = el.getAttribute('data-in');
      if (el.tagName === 'SELECT') {
        inputs[key] = { el: el, get: function () { return el.value; } };
        el.addEventListener('change', recalc);
      } else if (typeof window !== 'undefined' && window.sfcMoney) {
        const m = window.sfcMoney(el, recalc);
        inputs[key] = { el: el, get: function () { return m.value; } };
      } else {
        inputs[key] = { el: el, get: function () { const n = parseFloat(el.value); return Number.isFinite(n) ? n : 0; } };
        el.addEventListener('input', recalc);
      }
    });

    function num(k) { return inputs[k] ? inputs[k].get() : 0; }

    let debounceT = null, firstRender = true;
    function recalc() {
      clearTimeout(debounceT);
      debounceT = setTimeout(function () {
        const inp = { price: num('price'), deposit: num('deposit') };
        const result = calculate(inp);
        if (tbody) renderLines(tbody, result);
        if (headLabel) {
          headLabel.textContent = inp.price > 0
            ? 'Results — vehicle listing at ' + fmt(result.orderTotal) + (inp.deposit > 0 ? ', buyer deposit ' + fmt(toCents(inp.deposit)) : '')
            : 'Results — enter a vehicle listing price';
        }
        if (netVal) {
          netVal.textContent = fmt(result.netProceeds);
          const small = document.createElement('small');
          small.textContent = ' of ' + fmt(result.orderTotal);
          netVal.appendChild(small);
        }
        rootEl.dataset.lastResult = JSON.stringify({
          listingFee: result.listingFeeCents,
          depositFee: result.depositFeeCents,
          feesTotal: result.feesTotal,
          totalCost: result.totalCost,
        });
        if (firstRender && result.feesTotal > 0) {
          firstRender = false;
          if (typeof window !== 'undefined' && window.sfcTrack) {
            window.sfcTrack('calc_completed', { calculator: 'ebay-motors-calculator' });
          }
        }
      }, 120);
    }

    recalc();
    return { recalc: recalc, root: rootEl };
  }

  /* ---------- browser auto-init ---------- */
  // Page scripts load after the DOM is parsed (build injects at the end of <body>,
  // same contract as ebay-calculator.js); the DOMContentLoaded fallback keeps this
  // safe if the load point ever moves to <head>.
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }

  /* ---------- public API ---------- */
  return {
    calculate: calculate,
    listingFeeCents: listingFeeCents,
    depositFeeCents: depositFeeCents,
    RATES: RATES,
    SOURCE: SOURCE,
    toCents: toCents,
    fmt: fmt,
    init: init,
  };
});
