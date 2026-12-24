/* SellFee Calculator — seller-fee-compare.js (strat-2026-12-24-cd2b2fba)
 * /seller-fee-calculator/ — edge1/edge2 payout comparison for ONE order across
 * eBay, Etsy, Poshmark and Mercari. Follows the compare.js pattern (data-in
 * money fields via sfcMoney, platform selects, debounced FeeEngine render,
 * per-line source links) but scoped to the four resale platforms, with a
 * verdict line below the two edge panes (answer under the tool).
 * Pure client-side: no URL params, no storage. Analytics: the same
 * calculator_used / calc_completed events calculator.js arms, namespaced as
 * calculator "seller-fee-compare" — no new event names, no loader changes. */
(function () {
  'use strict';
  if (typeof window.FeeEngine === 'undefined') return;
  const root = document.querySelector('[data-seller-compare]');
  if (!root) return;
  const FEES = window.__FEES__;
  if (!FEES || !FEES.platforms) return;

  const EDGES = {
    ebay: {
      name: 'eBay',
      note: '13.6% most categories + $0.40 per order',
      inputs: function (p, s) { return { price: p, shipping: s, category: 'most' }; },
    },
    etsy: {
      name: 'Etsy',
      note: '$0.20 listing + 6.5% transaction + 3% + $0.25 processing',
      inputs: function (p, s) { return { price: p, shipping: s, offsiteAds: false }; },
    },
    poshmark: {
      name: 'Poshmark',
      note: 'flat $2.95 under $15 · 20% at $15+ — commission on the item price; buyer shipping never touches your payout',
      inputs: function (p) { return { price: p }; },
    },
    mercari: {
      name: 'Mercari',
      note: 'flat 10% on price + buyer-paid shipping',
      inputs: function (p, s) { return { price: p, shipping: s }; },
    },
  };

  const pane1 = root.querySelector('[data-edge="1"]');
  const pane2 = root.querySelector('[data-edge="2"]');
  const verdictEl = root.querySelector('[data-verdict]');
  const esc = function (s) { return typeof window.sfcEsc === 'function' ? window.sfcEsc(s) : s; };
  const srcLine = function (l) { return typeof window.sfcSourceLine === 'function' ? window.sfcSourceLine(l) : ''; };

  function g(sel) {
    const el = root.querySelector('[data-in="' + sel + '"]');
    return el ? (el.__money ? el.__money.value : parseFloat(el.value) || 0) : 0;
  }
  function gs(sel) {
    const el = root.querySelector('[data-in="' + sel + '"]');
    return el ? el.value : null;
  }

  let armed = false;
  function armUse() {
    if (armed) return;
    armed = true;
    if (window.sfcTrack) window.sfcTrack('calculator_used', { calculator: 'seller-fee-compare' });
  }
  function armAndRender() { armUse(); render(); }

  Array.from(root.querySelectorAll('[data-in]')).forEach(function (el) {
    if (el.tagName === 'SELECT') el.addEventListener('change', armAndRender);
    else el.__money = window.sfcMoney(el, armAndRender);
  });

  function renderEdge(pane, key, price, shipping) {
    const E = EDGES[key] || EDGES.ebay;
    let r;
    try { r = FeeEngine.calc(key, FEES, E.inputs(price, shipping)); }
    catch (e) {
      console.error('[seller-fee-compare]', e);
      pane.innerHTML = '<p class="hist-empty">Could not price this platform on this order.</p>';
      return null;
    }
    const lines = r.lines.map(function (l) {
      return '<div class="line-item"><span class="li-l">' + esc(l.label) + srcLine(l) + '</span><span class="li-a">' + (l.amount !== 0 ? '-' + FeeEngine.fmt(Math.abs(l.amount)) : '$0.00') + '</span></div>';
    }).join('');
    const buyer = (r.buyerLines || []).map(function (b) {
      return '<div class="line-item buyer-line"><span class="li-l">' + esc(b.label) + '</span><span class="li-a">+' + FeeEngine.fmt(b.amount) + '</span></div>';
    }).join('');
    pane.innerHTML =
      '<div class="plat-name">' + E.name + '</div>' +
      '<div class="plat-sub">' + esc(E.note) + '</div>' +
      lines + buyer +
      '<div class="line-item" style="border-top:1px solid var(--line);margin-top:4px;padding-top:8px"><span class="li-l" style="color:var(--ink);font-weight:600">You keep</span><span class="li-a" style="color:var(--keep-deep);font-weight:600">' + FeeEngine.fmt(r.netProceeds) + ' <small style="color:var(--ink-2);font-weight:400">of ' + FeeEngine.fmt(r.orderTotal) + '</small></span></div>';
    return r;
  }

  function verdictText(k1, r1, k2, r2) {
    const diff = r2.netProceeds - r1.netProceeds;
    if (diff === 0) return 'Dead even — ' + EDGES[k1].name + ' and ' + EDGES[k2].name + ' both leave you ' + FeeEngine.fmt(r1.netProceeds) + ' on this order.';
    const win = diff > 0 ? EDGES[k2] : EDGES[k1];
    const lose = diff > 0 ? EDGES[k1] : EDGES[k2];
    const best = Math.max(r1.netProceeds, r2.netProceeds);
    const worst = Math.min(r1.netProceeds, r2.netProceeds);
    return win.name + ' leaves you ' + FeeEngine.fmt(Math.abs(diff)) + ' more than ' + lose.name + ' on this order — ' + FeeEngine.fmt(best) + ' kept vs ' + FeeEngine.fmt(worst) + '.';
  }

  let renderT = null, firstResult = true;
  function render() {
    clearTimeout(renderT);
    renderT = setTimeout(function () {
      const price = g('price'), shipping = g('shipping');
      if (!(price > 0)) {
        pane1.innerHTML = '';
        pane2.innerHTML = '';
        if (verdictEl) verdictEl.textContent = 'Enter an item price to compare both platforms.';
        return;
      }
      const k1 = EDGES[gs('edge1')] ? gs('edge1') : 'ebay';
      const k2 = EDGES[gs('edge2')] ? gs('edge2') : 'etsy';
      const r1 = renderEdge(pane1, k1, price, shipping);
      const r2 = renderEdge(pane2, k2, price, shipping);
      if (verdictEl) verdictEl.textContent = (r1 && r2) ? verdictText(k1, r1, k2, r2) : '';
      if (r1 && r2 && firstResult) {
        firstResult = false;
        if (window.sfcTrack) window.sfcTrack('calc_completed', { calculator: 'seller-fee-compare' });
      }
    }, 120);
  }
  render();
})();
