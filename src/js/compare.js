/* SellFee Calculator — 8-platform compare tool (pure client-side, no URL params, A3) */
(function () {
  'use strict';
  if (typeof window.FeeEngine === 'undefined') return;
  const root = document.querySelector('[data-compare]');
  if (!root) return;
  const FEES = window.__FEES__;
  const list = root.querySelector('[data-compare-list]');
  const sortBtns = Array.from(root.querySelectorAll('.seg [data-sort]'));
  let sortBy = 'payout'; // payout desc (default) | fees asc

  /* R20d ①: platform preset for the vs-decision page (/ebay-vs-poshmark-vs-mercari/).
   * data-preset="resale4" keeps the same engine rows but renders only the four
   * resale platforms — component trim, no new engine dimension (outline §1.1). */
  const PRESET = root.getAttribute('data-preset');
  const PRESET_ROWS = PRESET === 'resale4' ? { 'eBay': 1, 'Poshmark': 1, 'Mercari': 1, 'Depop': 1 } : null;
  const EMPTY_MSG = PRESET === 'resale4'
    ? 'Enter a sale price to compare all four platforms.'
    : 'Enter a sale price to compare 8 marketplaces + your own store.';

  const whatnotCatFor = {
    'collectible_cards': 'tcg', 'coins': 'coins',
    'womens_bags': 'fashion', 'jewelry': 'fashion', 'athletic_shoes': 'fashion',
  };
  const SYM = { USD: '$', GBP: '\u00A3' };
  const fmtCur = function (cents, currency) { return (SYM[currency] || '$') + (cents / 100).toFixed(2); };

  function inputs() {
    const g = function (sel) { const el = root.querySelector('[data-in="' + sel + '"]'); return el ? (el.__money ? el.__money.value : parseFloat(el.value) || 0) : 0; };
    const gs = function (sel) { const el = root.querySelector('[data-in="' + sel + '"]'); return el ? el.value : null; };
    return {
      price: g('price'), shipping: g('shipping'), cost: g('cost'),
      costEbay: g('cost-ebay'), costPoshmark: g('cost-poshmark'),
      costMercari: g('cost-mercari'), costDepop: g('cost-depop'),
      ebayCategory: gs('category') || 'most',
      whatnotCategory: whatnotCatFor[gs('category')] || 'sports',
      whatnotTier: gs('whatnot-tier') || 'standard',
      stockxLevel: gs('stockx-level') || 'L1',
      depopMarket: gs('depop-market') || 'US',
      paypalMethod: 'goods_services',
      ownOrders: g('ownstore-orders') || 30,
      ownBilling: gs('ownstore-billing') || 'monthly',
    };
  }
  Array.from(root.querySelectorAll('[data-in]')).forEach(function (el) {
    if (el.tagName === 'SELECT') el.addEventListener('change', render);
    else el.__money = window.sfcMoney(el, render);
  });

  sortBtns.forEach(function (b) {
    b.addEventListener('click', function () {
      sortBy = b.getAttribute('data-sort');
      sortBtns.forEach(function (x) { x.classList.toggle('on', x === b); });
      render();
    });
  });

  function computeAll(inp) {
    const rows = [];
    // Item cost: the resale4 vs-page has one optional cost input per platform; the
    // full compare page keeps its single shared cost field. Blank / $0 ⇒ cost 0 ⇒
    // payout = net payout and every default (label, tag, ranking) is unchanged.
    const costCents = function (v) { const c = FeeEngine.toCents(v || 0); return c > 0 ? c : 0; };
    const perCost = PRESET_ROWS
      ? { 'eBay': costCents(inp.costEbay), 'Poshmark': costCents(inp.costPoshmark), 'Mercari': costCents(inp.costMercari), 'Depop': costCents(inp.costDepop) }
      : null;
    const rowCost = function (platform) { return perCost ? perCost[platform] : FeeEngine.toCents(inp.cost || 0); };
    const push = function (platform, sub, calc, extra) {
      if (PRESET_ROWS && !PRESET_ROWS[platform]) return; // preset: skip off-preset platforms
      let r;
      try { r = FeeEngine.calc(calc.platform, FEES, calc.inputs); } catch (e) { console.error(e); return; }
      const cost = rowCost(platform);
      rows.push({ platform: platform, sub: sub, result: r, extra: extra || {}, cost: cost, payout: r.netProceeds - cost });
    };
    push('eBay', 'category tier applies', { platform: 'ebay', inputs: { price: inp.price, shipping: inp.shipping, category: inp.ebayCategory } }, { link: '/ebay-fee-calculator/' });
    push('Etsy', 'category tier applies', { platform: 'etsy', inputs: { price: inp.price, shipping: inp.shipping, offsiteAds: false } }, { link: '/etsy-fee-calculator/' });
    push('Poshmark', 'flat structure', { platform: 'poshmark', inputs: { price: inp.price } }, { link: '/poshmark-fee-calculator/' });
    push('Mercari', 'flat 10% + buyer-side 3.6%', { platform: 'mercari', inputs: { price: inp.price, shipping: inp.shipping } }, { link: '/mercari-fee-calculator/' });
    push('PayPal', 'off-eBay G&S (self-shipped)', { platform: 'paypal', inputs: { price: inp.price + inp.shipping, method: 'goods-services' } }, { link: '/ebay-paypal-fee-calculator/' });
    push('Whatnot', 'commission on GMV', { platform: 'whatnot', inputs: { price: inp.price, shipping: inp.shipping, category: inp.whatnotCategory, tier: inp.whatnotTier } }, { link: '/compare/#whatnot', promoNote: promoNote(inp) });
    push('StockX', 'verified marketplace', { platform: 'stockx', inputs: { price: inp.price, level: inp.stockxLevel } }, { link: '/compare/#stockx' });
    push('Depop', 'US default', { platform: 'depop', inputs: { price: inp.price, shipping: inp.shipping, market: inp.depopMarket } }, { link: '/compare/#depop' });
    // R14c row 9 — Your own store (Shopify Basic); FeeEngine.ownStore (not FeeEngine.calc)
    if (FEES.platforms.shopify && !PRESET_ROWS) {
      try {
        const os = FeeEngine.ownStore(FEES, {
          price: inp.price, shipping: inp.shipping,
          orders: inp.ownOrders, billing: inp.ownBilling, ebayCategory: inp.ebayCategory,
        });
        rows.push({
          platform: 'Your own store', sub: 'Shopify Basic · subscription amortized', result: os,
          extra: { link: '/shopify-fee-calculator/', ownStore: true },
          cost: FeeEngine.toCents(inp.cost || 0),
          payout: os.netProceeds - FeeEngine.toCents(inp.cost || 0),
        });
      } catch (e) { console.error(e); }
    }
    return rows;
  }
  function promoNote(inp) {
    const hv = FEES.platforms.whatnot.high_value_promo;
    const eligible = { tcg: 1, coins: 1 };  // contract use cases: fashion NOT promo-eligible (WN-04)
    if (eligible[inp.whatnotCategory] && inp.price * 100 > FeeEngine.toCents(hv.threshold)) return 'High-value promo: 0% commission above $' + hv.threshold.toLocaleString('en-US') + ' — promotional terms, limited-time';
    return null;
  }

  let renderT = null;
  function render() {
    clearTimeout(renderT);
    renderT = setTimeout(function () {
      const inp = inputs();
      if (!(inp.price > 0)) { list.innerHTML = '<p class="hist-empty">' + EMPTY_MSG + '</p>'; return; }
      const rows = computeAll(inp);
      rows.sort(function (a, b) { return sortBy === 'payout' ? b.payout - a.payout : a.result.feesTotal - b.result.feesTotal; });
      // With any item cost entered, the payout sort IS the real-profit sort (net − cost);
      // say so on the button. With no cost anywhere, the default label stays as shipped.
      const costActive = rows.some(function (r) { return r.cost > 0; });
      if (sortBtns[0]) sortBtns[0].textContent = costActive ? 'Sort: Real profit ↓' : 'Sort: Net payout ↓';
      // R14c: own-store row below its break-even order count sinks to the bottom (outline §5)
      const osIdx = rows.findIndex(function (r) { return r.extra.ownStore && r.result.belowBreakeven; });
      if (osIdx !== -1) rows.push(rows.splice(osIdx, 1)[0]);
      list.innerHTML = rows.map(function (r, i) {
        const cur = r.result.currency || 'USD';
        const fm = function (cents) { return fmtCur(cents, cur); };
        const lines = r.result.lines.map(function (l) {
          return '<div class="line-item"><span class="li-l">' + window.sfcEsc(l.label) + window.sfcSourceLine(l) + '</span><span class="li-a">' + (l.amount !== 0 ? '-' + fm(Math.abs(l.amount)) : '$0.00') + '</span></div>';
        }).join('');
        const buyer = (r.result.buyerLines || []).map(function (b) {
          return '<div class="line-item buyer-line"><span class="li-l">' + window.sfcEsc(b.label) + '</span><span class="li-a">+' + fm(b.amount) + '</span></div>';
        }).join('');
        const promo = r.extra.promoNote ? '<div class="base-note">' + window.sfcEsc(r.extra.promoNote) + '</div>' : '';
        const note = r.result.baseNote ? '<div class="base-note">' + window.sfcEsc(r.result.baseNote) + '</div>' : '';
        const nameHtml = r.extra.ownStore
          ? '<a href="/ebay-fees-vs-own-website/">' + r.platform + '</a>'
          : r.platform;
        const subHtml = r.extra.ownStore
          ? 'Shopify Basic · rates as of Oct 18, 2026 · <a href="https://www.shopify.com/pricing" target="_blank" rel="noopener">source: shopify.com/pricing ↗</a> · <a href="/shopify-fee-calculator/">calculator</a>'
          : window.sfcEsc(r.sub) + ' · <a href="' + r.extra.link + '">details</a>';
        const hint = (r.extra.ownStore && r.result.belowBreakeven && r.result.breakevenOrders)
          ? '<div class="be-hint">You need ~' + r.result.breakevenOrders + ' orders/mo for this to beat marketplace fees · <a href="/ebay-fees-vs-own-website/">how we compute</a></div>'
          : '';
        return '<div class="plat-row' + (r.extra.ownStore && r.result.belowBreakeven ? ' dimmed' : '') + '" id="cmp-' + (r.extra.ownStore ? 'ownstore' : r.platform.toLowerCase()) + '">' +
          '<div class="plat-main"><div class="plat-rank' + (i === 0 ? ' top' : '') + '">' + (i + 1) + '</div>' +
          '<div><div class="plat-name">' + nameHtml + (i === 0 ? ' <span class="promo-tag" style="color:var(--keep-deep);background:var(--keep-bg);border-color:#c6dfd0">' + (costActive ? 'best profit' : 'best payout') + '</span>' : '') + '</div>' +
          '<div class="plat-sub">' + subHtml + '</div>' + hint + '</div>' +
          '<div class="plat-nums"><div class="payout">' + fm(r.payout) + '</div><div class="fees">fees −' + fm(r.result.feesTotal) + '</div>' + (r.cost > 0 ? '<div class="fees">item cost −' + fm(r.cost) + '</div>' : '') + '</div></div>' +
          '<details class="plat-detail" data-platform="' + (r.extra.ownStore ? 'ownstore' : r.platform.toLowerCase()) + '"><summary><span class="chev">›</span> Fee breakdown</summary>' +
          '<div class="inner">' + note + promo + lines + buyer +
          '<div class="line-item" style="border-top:1px solid var(--line);margin-top:4px;padding-top:8px"><span class="li-l" style="color:var(--ink);font-weight:600">You keep</span><span class="li-a" style="color:var(--keep-deep)">' + fm(r.result.netProceeds) + '</span></div>' +
          (r.cost > 0
            ? '<div class="line-item"><span class="li-l">Item cost (your input)</span><span class="li-a">-' + fm(r.cost) + '</span></div>' +
              '<div class="line-item" style="border-top:1px solid var(--line);margin-top:4px;padding-top:8px"><span class="li-l" style="color:var(--ink);font-weight:600">Real profit (You keep − item cost)</span><span class="li-a" style="color:var(--keep-deep)">' + fm(r.result.netProceeds - r.cost) + '</span></div>'
            : '') +
          '</div></details></div>';
      }).join('');
      Array.from(list.querySelectorAll('details.plat-detail')).forEach(function (d) {
        d.addEventListener('toggle', function () {
          if (d.open && window.sfcTrack) window.sfcTrack('compare_expanded', { platform: d.getAttribute('data-platform') });
        });
      });
    }, 120);
  }
  render();
})();
