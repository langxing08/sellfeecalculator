/* SellFee Calculator — calculator page bootstrap
 * Usage: <div data-calculator="ebay"> with inputs marked data-in="price|shipping|cost|category..."
 * Renders result card via FeeEngine; debounced calc_completed analytics on first render.
 */
(function () {
  'use strict';
  if (typeof window.FeeEngine === 'undefined') return;
  const root = document.querySelector('[data-calculator]');
  if (!root) return;
  const FEES = window.__FEES__;
  const platform = root.getAttribute('data-calculator');
  /* R18b: non-USD calculators (ebay_uk £ / ebay_au A$) render in the platform's
   * own currency — the default fmt path is USD-only. */
  const CUR_SYM = { GBP: '£', AUD: 'A$' };
  const platCur = FEES && FEES.platforms && FEES.platforms[platform] && FEES.platforms[platform].currency;
  const sym = platCur && CUR_SYM[platCur] ? CUR_SYM[platCur] : null;
  const fmtMoney = sym ? function (c) { return (c < 0 ? '-' : '') + sym + (Math.abs(c) / 100).toFixed(2); } : FeeEngine.fmt;
  const opts = {
    category: root.getAttribute('data-category') || 'most',
    method: root.getAttribute('data-method') || 'goods-services',
    market: root.getAttribute('data-market') || 'US',
    tier: root.getAttribute('data-tier') || 'standard',
    level: root.getAttribute('data-level') || 'L1',
    // R21e: pretty platform name for the results head (falls back to the raw key)
    platformName: root.getAttribute('data-platform-name') || '',
  };
  const tbody = root.querySelector('.fee-lines tbody');
  const headLabel = root.querySelector('[data-result-head]');
  const netVal = root.querySelector('.net-row .val');
  const netSub = netVal ? netVal.querySelector('small') : null;
  const buyerBox = root.querySelector('[data-buyer-lines]');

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
  // optional checkbox toggles (offsite ads, surcharges, flex, insertion beyond free…)
  const checks = {};
  Array.from(root.querySelectorAll('[data-check]')).forEach(function (el) {
    checks[el.getAttribute('data-check')] = el;
    el.addEventListener('change', recalc);
  });

  function currentInputs() {
    const v = {
      price: num('price'), shipping: num('shipping'), cost: num('cost'),
      category: sel('category') || opts.category,
      method: sel('method') || opts.method,
      market: sel('market') || opts.market,
      tier: sel('tier') || opts.tier,
      level: sel('level') || opts.level,
      plan: sel('plan') || 'basic',
      billing: sel('billing') || 'monthly',
      gateway: sel('gateway') || 'shopify_payments',
      ordersPerMonth: num('orders-per-month') || 30,
      surcharges: [],
    };
    if (checks['offsite-ads'] && checks['offsite-ads'].checked) {
      v.offsiteAds = true;
      v.offsiteAdsRate = root.querySelector('[data-offsite-rate]') ? root.querySelector('[data-offsite-rate]').value : '15';
    }
    if (checks['international'] && checks['international'].checked) v.international = true;
    if (checks['flex'] && checks['flex'].checked) v.flex = true;
    // R21e: TikTok Shop new-seller 3% promo toggle; Grailed Label toggle (base fork)
    if (checks['new-seller'] && checks['new-seller'].checked) v.newSellerPromo = true;
    if (checks['grailed-label']) v.grailedLabel = checks['grailed-label'].checked;
    if (checks['insertion'] && checks['insertion'].checked) v.insertionBeyondFree = true;
    // R20d ⑥: UK-calculator toggles — wire the checkboxes the engine already understands
    // (also fixes the dormant vat-on-fees check on the eBay UK page, live since R18b)
    if (checks['vat-on-fees'] && checks['vat-on-fees'].checked) v.vatOnFees = true;
    if (checks['currency-conversion'] && checks['currency-conversion'].checked) v.currencyConversion = true;
    for (const id of ['below-standard', 'very-high-inad', 'international-fee']) {
      const c = root.querySelector('[data-surcharge="' + id + '"]');
      if (c && c.checked) v.surcharges.push(id === 'international-fee' ? 'international' : id);
    }
    return v;
  }
  function num(k) { return inputs[k] ? inputs[k].get() : 0; }
  function sel(k) { return inputs[k] ? inputs[k].get() : null; }

  // strat-2026-12-11-fbf21bec: use/result site events for the home tool —
  // 'calculator_used' armed on the first real user input, 'calculator_result'
  // on the first result render (both via window.sfcTrack, throttled so
  // keystroke re-renders don't flood the event record).
  let armed = false;
  function armUse() {
    if (armed) return;
    armed = true;
    if (window.sfcTrack) window.sfcTrack('calculator_used', { calculator: document.body.dataset.calc || platform });
  }
  root.addEventListener('input', armUse, { passive: true });
  root.addEventListener('change', armUse);

  let debounceT = null, firstRender = true, lastResultAt = 0;
  function recalc() {
    clearTimeout(debounceT);
    debounceT = setTimeout(function () {
      let result;
      try { result = FeeEngine.calc(platform, FEES, currentInputs()); }
      catch (e) { console.error('[calc]', e); return; }
      window.sfcRenderFeeLines(tbody, result, sym);
      if (headLabel) {
        // R11.1: display-layer short name; feerates JSON labels stay verbatim
        const cats = FEES.platforms[platform] && FEES.platforms[platform].categories;
        const catLabel = cats && cats[v_cat()] && FeeEngine.ebayCatDisplay
          ? FeeEngine.ebayCatDisplay(v_cat(), cats[v_cat()]) : '';
        headLabel.textContent = 'Results — ' + (catLabel || opts.platformName || platform) + ', ' + fmtMoney(result.orderTotal);
      }
      if (netVal) {
        netVal.innerHTML = fmtMoney(result.netProceeds);
        const small = document.createElement('small');
        small.textContent = ' of ' + fmtMoney(result.orderTotal);
        if (root.dataset.profit === '1') {
          const cost = FeeEngine.toCents(num('cost'));
          small.textContent += ' · profit after item cost: ' + fmtMoney(result.netProceeds - cost);
        }
        netVal.appendChild(small);
      }
      if (buyerBox) {
        buyerBox.innerHTML = (result.buyerLines || []).map(function (b) {
          return '<div class="line-item buyer-line"><span class="li-l">' + window.sfcEsc(b.label) + '</span><span class="li-a">+' + window.sfcFmtCents(b.amount) + '</span></div>';
        }).join('');
      }
      root.dataset.lastResult = JSON.stringify({ feesTotal: result.feesTotal, netProceeds: result.netProceeds, orderTotal: result.orderTotal });
      if (firstRender && result.orderTotal > 0) {
        firstRender = false;
        if (window.sfcTrack) window.sfcTrack('calc_completed', { calculator: document.body.dataset.calc || platform, category: String(currentInputs().category) });
      }
      if (result.orderTotal > 0 && armed) {
        const now = Date.now();
        if (now - lastResultAt > 10000) {
          lastResultAt = now;
          if (window.sfcTrack) window.sfcTrack('calculator_result', { calculator: document.body.dataset.calc || platform, category: String(currentInputs().category) });
        }
      }
      // history save button state
      const saveBtn = root.querySelector('[data-save-history]');
      if (saveBtn) saveBtn.disabled = !(result.orderTotal > 0);
    }, 120);
  }
  function v_cat() { return sel('category') || opts.category; }
  recalc();
})();
