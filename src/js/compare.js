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

  const eBayCatMap = {
    'most': 'most', 'collectible-cards': 'collectible_cards', 'books-media': 'books_media',
    'womens-bags': 'womens_bags', 'jewelry': 'jewelry', 'watches-pa': 'watches_pa', 'athletic-shoes': 'athletic_shoes', 'coins': 'coins',
  };
  const whatnotCatFor = {
    'collectible-cards': 'tcg', 'coins': 'coins',
    'womens-bags': 'fashion', 'jewelry': 'fashion', 'athletic-shoes': 'fashion',
  };

  function inputs() {
    const g = function (sel) { const el = root.querySelector('[data-in="' + sel + '"]'); return el ? (el.__money ? el.__money.value : parseFloat(el.value) || 0) : 0; };
    const gs = function (sel) { const el = root.querySelector('[data-in="' + sel + '"]'); return el ? el.value : null; };
    return {
      price: g('price'), shipping: g('shipping'), cost: g('cost'),
      ebayCategory: gs('category') || 'most',
      whatnotCategory: whatnotCatFor[gs('category')] || 'sports',
      whatnotTier: gs('whatnot-tier') || 'standard',
      stockxLevel: gs('stockx-level') || 'L1',
      depopMarket: gs('depop-market') || 'US',
      paypalMethod: 'goods-services',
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
    const push = function (platform, sub, calc, extra) {
      let r;
      try { r = FeeEngine.calc(calc.platform, FEES, calc.inputs); } catch (e) { console.error(e); return; }
      rows.push({ platform: platform, sub: sub, result: r, extra: extra || {}, payout: r.netProceeds - FeeEngine.toCents(inp.cost || 0) });
    };
    push('eBay', 'category tier applies', { platform: 'ebay', inputs: { price: inp.price, shipping: inp.shipping, category: inp.ebayCategory } }, { link: '/ebay-fee-calculator/' });
    push('Etsy', 'category tier applies', { platform: 'etsy', inputs: { price: inp.price, shipping: inp.shipping, offsiteAds: false } }, { link: '/etsy-fee-calculator/' });
    push('Poshmark', 'flat structure', { platform: 'poshmark', inputs: { price: inp.price } }, { link: '/poshmark-fee-calculator/' });
    push('Mercari', 'flat 10% + buyer-side 3.6%', { platform: 'mercari', inputs: { price: inp.price, shipping: inp.shipping } }, { link: '/mercari-fee-calculator/' });
    push('PayPal', 'off-eBay G&S (self-shipped)', { platform: 'paypal', inputs: { price: inp.price + inp.shipping, method: 'goods-services' } }, { link: '/ebay-paypal-fee-calculator/' });
    push('Whatnot', 'commission on GMV', { platform: 'whatnot', inputs: { price: inp.price, shipping: inp.shipping, category: inp.whatnotCategory, tier: inp.whatnotTier } }, { link: '/compare/#whatnot', promoNote: promoNote(inp) });
    push('StockX', 'verified marketplace', { platform: 'stockx', inputs: { price: inp.price, level: inp.stockxLevel } }, { link: '/compare/#stockx' });
    push('Depop', 'US default', { platform: 'depop', inputs: { price: inp.price, shipping: inp.shipping, market: inp.depopMarket } }, { link: '/compare/#depop' });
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
      if (!(inp.price > 0)) { list.innerHTML = '<p class="hist-empty">Enter a sale price to compare 8 platforms.</p>'; return; }
      const rows = computeAll(inp);
      rows.sort(function (a, b) { return sortBy === 'payout' ? b.payout - a.payout : a.result.feesTotal - b.result.feesTotal; });
      list.innerHTML = rows.map(function (r, i) {
        const lines = r.result.lines.map(function (l) {
          return '<div class="line-item"><span class="li-l">' + window.sfcEsc(l.label) + window.sfcSourceLine(l) + '</span><span class="li-a">' + (l.amount !== 0 ? '-' + window.sfcFmtCents(Math.abs(l.amount)) : '$0.00') + '</span></div>';
        }).join('');
        const buyer = (r.result.buyerLines || []).map(function (b) {
          return '<div class="line-item buyer-line"><span class="li-l">' + window.sfcEsc(b.label) + '</span><span class="li-a">+' + window.sfcFmtCents(b.amount) + '</span></div>';
        }).join('');
        const promo = r.extra.promoNote ? '<div class="base-note">' + window.sfcEsc(r.extra.promoNote) + '</div>' : '';
        const note = r.result.baseNote ? '<div class="base-note">' + window.sfcEsc(r.result.baseNote) + '</div>' : '';
        return '<div class="plat-row" id="cmp-' + r.platform.toLowerCase() + '">' +
          '<div class="plat-main"><div class="plat-rank' + (i === 0 ? ' top' : '') + '">' + (i + 1) + '</div>' +
          '<div><div class="plat-name">' + r.platform + (i === 0 ? ' <span class="promo-tag" style="color:var(--keep-deep);background:var(--keep-bg);border-color:#c6dfd0">best payout</span>' : '') + '</div>' +
          '<div class="plat-sub">' + window.sfcEsc(r.sub) + ' · <a href="' + r.extra.link + '">details</a></div></div>' +
          '<div class="plat-nums"><div class="payout">' + window.sfcFmtCents(r.payout) + '</div><div class="fees">fees −' + window.sfcFmtCents(r.result.feesTotal) + '</div></div></div>' +
          '<details class="plat-detail" data-platform="' + r.platform.toLowerCase() + '"><summary><span class="chev">›</span> Fee breakdown</summary>' +
          '<div class="inner">' + note + promo + lines + buyer +
          '<div class="line-item" style="border-top:1px solid var(--line);margin-top:4px;padding-top:8px"><span class="li-l" style="color:var(--ink);font-weight:600">You keep</span><span class="li-a" style="color:var(--keep-deep)">' + window.sfcFmtCents(r.result.netProceeds) + '</span></div>' +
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
