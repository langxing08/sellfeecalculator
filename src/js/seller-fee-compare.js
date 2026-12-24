/* SellFee Calculator — seller-fee-compare: same-order net payout, two marketplaces
 * head to head (cmp:edge1/edge2), page /seller-fee-calculator/.
 * growthRecord: strat-2026-12-24-cd2b2fba.
 * Pattern follows compare.js/calculator.js: pure client-side, FeeEngine + the
 * window.__FEES__ dataset (injected on calc routes), debounced render, IME-safe
 * decimal inputs via window.sfcMoney, source-linked fee lines via window.sfcSourceLine.
 * No URL params, no fetch, analytics only through the shared window.sfcTrack helper. */
(function () {
  'use strict';
  if (typeof window.FeeEngine === 'undefined') return;
  const root = document.querySelector('[data-seller-compare]');
  if (!root) return;
  const FEES = window.__FEES__;
  const PLATFORMS = { ebay: 'eBay', etsy: 'Etsy', poshmark: 'Poshmark', mercari: 'Mercari' };
  const LINKS = {
    ebay: '/ebay-fee-calculator/',
    etsy: '/etsy-fee-calculator/',
    poshmark: '/poshmark-fee-calculator/',
    mercari: '/mercari-fee-calculator/',
  };
  const SUBS = {
    ebay: 'most categories · final value fee + per-order fee',
    etsy: 'listing + transaction + payment processing',
    poshmark: 'flat $2.95 under $15 · 20% at $15 and up',
    mercari: 'flat 10% selling fee (2025 structure)',
  };
  const fm = function (cents) { return (cents < 0 ? '-$' : '$') + (Math.abs(cents) / 100).toFixed(2); };
  const esc = function (s) {
    return window.sfcEsc ? window.sfcEsc(s) : String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  const slots = {
    edge1: root.querySelector('[data-cmp-out="edge1"]'),
    edge2: root.querySelector('[data-cmp-out="edge2"]'),
  };
  const verdict = root.querySelector('[data-cmp-verdict]');
  const selEdge = function (edge) {
    const el = root.querySelector('select[data-cmp="' + edge + '"]');
    return el ? el.value : null;
  };

  function inputs() {
    const g = function (name) {
      const el = root.querySelector('[data-in="' + name + '"]');
      if (!el) return 0;
      return el.__money ? el.__money.value : (parseFloat(el.value) || 0);
    };
    return { price: g('price'), shipping: g('shipping') };
  }

  Array.from(root.querySelectorAll('[data-in]')).forEach(function (el) {
    if (el.tagName === 'SELECT') el.addEventListener('change', render);
    else el.__money = window.sfcMoney(el, render);
  });
  Array.from(root.querySelectorAll('select[data-cmp]')).forEach(function (el) {
    el.addEventListener('change', render);
  });

  function compute(platform, inp) {
    try {
      return FeeEngine.calc(platform, FEES, { price: inp.price, shipping: inp.shipping, offsiteAds: false });
    } catch (e) { console.error('[seller-fee-compare]', e); return null; }
  }

  function renderSlot(slot, platform, r) {
    if (!slot) return;
    if (!r || !PLATFORMS[platform]) {
      slot.innerHTML = '<p class="hist-empty">Enter a sale price to price this platform.</p>';
      return;
    }
    const lines = r.lines.map(function (l) {
      return '<div class="line-item"><span class="li-l">' + esc(l.label) +
        (window.sfcSourceLine ? window.sfcSourceLine(l) : '') +
        '</span><span class="li-a">' + (l.amount !== 0 ? '-' + fm(Math.abs(l.amount)) : '$0.00') + '</span></div>';
    }).join('');
    slot.innerHTML =
      '<div class="plat-row"><div class="plat-main">' +
      '<div><div class="plat-name"><a href="' + LINKS[platform] + '">' + esc(PLATFORMS[platform]) + '</a></div>' +
      '<div class="plat-sub">' + esc(SUBS[platform] || '') + '</div></div>' +
      '<div class="plat-nums"><div class="payout">' + fm(r.netProceeds) + '</div>' +
      '<div class="fees">fees -' + fm(r.feesTotal) + '</div></div></div>' +
      '<details class="plat-detail"><summary><span class="chev">›</span> Fee breakdown</summary><div class="inner">' +
      lines +
      '<div class="line-item" style="border-top:1px solid var(--line);margin-top:4px;padding-top:8px"><span class="li-l" style="color:var(--ink);font-weight:600">You keep</span><span class="li-a" style="color:var(--keep-deep)">' + fm(r.netProceeds) + '</span></div>' +
      '</div></details></div>';
  }

  function renderVerdict(a, b, ra, rb) {
    if (!verdict) return;
    if (!ra || !rb) { verdict.hidden = true; return; }
    const diff = ra.netProceeds - rb.netProceeds;
    verdict.hidden = false;
    if (diff === 0) {
      verdict.innerHTML = '<span class="k">Head to head</span> Dead heat: both keep ' + fm(ra.netProceeds) + ' on this order.';
      return;
    }
    const wPlat = diff > 0 ? a : b, lPlat = diff > 0 ? b : a;
    const wNet = diff > 0 ? ra.netProceeds : rb.netProceeds;
    const lNet = diff > 0 ? rb.netProceeds : ra.netProceeds;
    verdict.innerHTML = '<span class="k">Head to head</span> On this order <strong>' + esc(PLATFORMS[wPlat]) +
      '</strong> keeps <strong>' + fm(Math.abs(diff)) + ' more</strong> than ' + esc(PLATFORMS[lPlat]) +
      ' — ' + fm(wNet) + ' vs ' + fm(lNet) + '.';
  }

  let renderT = null, tracked = false;
  function render() {
    clearTimeout(renderT);
    renderT = setTimeout(function () {
      const inp = inputs();
      const a = selEdge('edge1'), b = selEdge('edge2');
      const ra = compute(a, inp), rb = compute(b, inp);
      renderSlot(slots.edge1, a, ra);
      renderSlot(slots.edge2, b, rb);
      renderVerdict(a, b, ra, rb);
      if (!tracked && inp.price > 0 && ra && rb && window.sfcTrack) {
        tracked = true;
        window.sfcTrack('seller_compare_result', { pair: a + '_vs_' + b });
      }
    }, 120);
  }
  render();
})();
