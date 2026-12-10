/* SellFee Calculator — /ebay-calculator/ page bootstrap (每日增长 2026-12-10)
 * Tool module in the amazon-fba.js pattern: owns its calculator bootstrap because the
 * Store-subscription tier input never passes through calculator.js's fixed input
 * whitelist (scripts/build.mjs skips calculator.js on this route so the two never
 * double-drive the same result card).
 * Fee math stays on the shared engine — FeeEngine.calculators.ebay, integer-cents
 * half-up per fee line, rates read from window.__FEES__ (feerates JSON injected at
 * build time). Store fork: Starter buys cheaper listings, not FVF discounts
 * (feerates fvf_starter = non-store table, referenced not duplicated); Basic and
 * above swap the categories table to platforms.ebay.store_tiers.fvf_basic_plus,
 * carrying the per-category insertion-fee exceptions over (identical for all store
 * types). Managed payments: the final value fee already includes payment processing,
 * so the result carries an explicit $0.00 processing line and nothing is stacked;
 * the optional off-eBay PayPal G&S comparison renders OUTSIDE the fee total, with
 * its rate read from the same feerates JSON as /ebay-paypal-fee-calculator/. */
(function () {
  'use strict';
  if (typeof window.FeeEngine === 'undefined') return;
  const root = document.querySelector('[data-calculator="ebay"]');
  if (!root) return;
  const FEES = window.__FEES__;
  const P = FEES && FEES.platforms && FEES.platforms.ebay;
  if (!P) return;
  const STORE_TABLE = P.store_tiers && P.store_tiers.fvf_basic_plus;
  const TIERS = P.store_tiers && P.store_tiers.tiers;
  const fmt = FeeEngine.fmt;

  const tbody = root.querySelector('.fee-lines tbody');
  const headLabel = root.querySelector('[data-result-head]');
  const netVal = root.querySelector('.net-row .val');
  const ppNote = root.querySelector('[data-paypal-note]');

  const inputs = {};
  Array.from(root.querySelectorAll('[data-in]')).forEach(function (el) {
    const key = el.getAttribute('data-in');
    if (el.tagName === 'SELECT') {
      inputs[key] = { el: el, get: function () { return el.value; } };
      el.addEventListener('change', recalc);
    } else {
      const m = window.sfcMoney(el, recalc);
      inputs[key] = { el: el, get: function () { return m.value; } };
    }
  });
  Array.from(root.querySelectorAll('[data-check], [data-surcharge]')).forEach(function (el) {
    el.addEventListener('change', recalc);
  });

  function num(k) { return inputs[k] ? inputs[k].get() : 0; }
  function sel(k) { return inputs[k] ? inputs[k].get() : null; }

  function currentInputs() {
    const v = {
      price: num('price'), shipping: num('shipping'),
      category: sel('category') || 'most',
      surcharges: [],
    };
    const ins = root.querySelector('[data-check="insertion"]');
    if (ins && ins.checked) v.insertionBeyondFree = true;
    const intl = root.querySelector('[data-surcharge="international-fee"]');
    if (intl && intl.checked) v.surcharges.push('international');
    return v;
  }

  /* Store-subscription fork. Starter: same table as non-Store (official: Starter buys
   * listing price, not FVF discount). Basic/Premium/Anchor/Enterprise: the shared
   * fvf_basic_plus table; insertion-fee exceptions are per listing × category and
   * identical for all store types (guitars free, heavy equipment $20), so they carry
   * over from the standard category entry. Works on shallow copies — the injected
   * feerates object is never mutated. */
  function platformFor(tier, cat) {
    if (!STORE_TABLE || !tier || tier === 'none' || tier === 'starter' || !STORE_TABLE[cat]) return P;
    const cats = Object.assign({}, STORE_TABLE);
    const st = Object.assign({}, cats[cat]);
    const std = P.categories[cat] || {};
    if (std.insertion_fee_free) st.insertion_fee_free = true;
    if (std.insertion_fee_per_listing !== undefined) st.insertion_fee_per_listing = std.insertion_fee_per_listing;
    cats[cat] = st;
    return Object.assign({}, P, { categories: cats });
  }

  function tierLabel(tier) {
    return tier && tier !== 'none' && TIERS && TIERS[tier] ? TIERS[tier].label : '';
  }

  let debounceT = null, firstRender = true;
  function recalc() {
    clearTimeout(debounceT);
    debounceT = setTimeout(function () {
      const inp = currentInputs();
      const tier = sel('store') || 'none';
      let result;
      try { result = FeeEngine.calculators.ebay(platformFor(tier, inp.category), inp); }
      catch (e) { console.error('[ebay-calculator]', e); return; }
      // managed payments: processing sits inside the FVF — explicit $0 line, never stacked
      result.lines.push({
        label: 'Payment processing — included in the final value fee (eBay managed payments)',
        amount: 0,
        note: 'no separate PayPal or card fee on an eBay order',
        source: { url: P.official_url, label: 'eBay: selling fees (official)', verifiedAt: P.verified_date },
      });
      window.sfcRenderFeeLines(tbody, result, null);
      if (headLabel) {
        const C = P.categories[inp.category];
        const catLabel = C && FeeEngine.ebayCatDisplay ? FeeEngine.ebayCatDisplay(inp.category, C) : '';
        const tl = tierLabel(tier);
        headLabel.textContent = 'Results — ' + (catLabel || 'eBay') + (tl ? ', ' + tl : '') + ', ' + fmt(result.orderTotal);
      }
      if (netVal) {
        netVal.innerHTML = fmt(result.netProceeds);
        const small = document.createElement('small');
        small.textContent = ' of ' + fmt(result.orderTotal);
        netVal.appendChild(small);
      }
      renderPayPalCompare(result.orderTotal);
      root.dataset.lastResult = JSON.stringify({ feesTotal: result.feesTotal, netProceeds: result.netProceeds, orderTotal: result.orderTotal });
      if (firstRender && result.orderTotal > 0) {
        firstRender = false;
        if (window.sfcTrack) window.sfcTrack('calc_completed', { calculator: 'ebay-calculator', category: String(inp.category) });
      }
    }, 120);
  }

  /* Off-eBay PayPal G&S comparison — informational only, never part of result.feesTotal
   * (stacking PayPal on top of an eBay order double-counts; the page copy says the same). */
  function renderPayPalCompare(orderTotal) {
    if (!ppNote) return;
    const on = root.querySelector('[data-check="paypal-compare"]');
    const PP = FEES.platforms.paypal;
    const f = PP && (PP.fees || []).find(function (x) { return x.id === 'goods_services'; });
    if (!on || !on.checked || !f) { ppNote.style.display = 'none'; ppNote.innerHTML = ''; return; }
    const feeCents = Math.floor(orderTotal * f.rate + 0.5) + FeeEngine.toCents(f.fixed || 0);
    ppNote.style.display = '';
    ppNote.innerHTML = 'Off-eBay comparison: PayPal goods &amp; services at ' + window.sfcEsc(FeeEngine.pct(f.rate)) + ' would take '
      + window.sfcEsc(fmt(feeCents)) + ' on this amount — informational, not added to the eBay total above.';
  }

  recalc();
})();
