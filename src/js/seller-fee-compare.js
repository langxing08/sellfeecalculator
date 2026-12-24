/* SellFee Calculator — same-order cross-platform compare module
 * Page: /seller-fee-calculator/ · growthRecord strat-2026-12-24-cd2b2fba
 *
 * NOTE: the page currently ships an identical inline copy of this logic, because
 * the build's JS asset list (scripts/build.mjs copyAsset) was outside that task's
 * writable claim. When build.mjs adds 'seller-fee-compare.js' to its copyAsset
 * list and injects the script tag on the /seller-fee-calculator/ route, delete
 * the inline <script> block from seller-fee-calculator.html — this file is
 * canonical from then on.
 *
 * Pattern follows src/js/compare.js ([data-*] root, money inputs via
 * window.sfcMoney with a parseFloat fallback, ranked .plat-row cards with
 * expandable breakdowns). Fee math is the canonical engine contract
 * (src/js/engine.js §3.2): integer cents, half-up PER FEE LINE, lines summed.
 * Platform rules and official sources mirror platforms.{ebay,etsy,poshmark,mercari}
 * of feerates v2026.11.5 and the page's own sourced tables.
 * cmp edges: edge1 = per-platform fee lines, edge2 = net payout strip.
 */
(function () {
  'use strict';
  function boot() {
    const root = document.querySelector('[data-seller-compare]');
    if (!root) return;
    const list = root.querySelector('[data-compare-list]');
    const SRC = {
      ebay: '<a href="https://www.ebay.com/help/selling/fees-credits-invoices/selling-fees?id=4822" target="_blank" rel="noopener">eBay: selling fees (official) ↗</a> <span class="chip-verify">Verified 2026-10-17 ↗</span>',
      etsy: '<a href="https://www.etsy.com/legal/fees/" target="_blank" rel="noopener">Etsy: fees (official) ↗</a> <span class="chip-verify">Verified 2026-10-17 ↗</span>',
      poshmark: '<a href="https://poshmark.com/fees" target="_blank" rel="noopener">Poshmark: fees (official) ↗</a> <span class="chip-verify">Verified 2026-10-17 ↗</span>',
      mercari: '<a href="https://www.mercari.com/us/help_center/article/169" target="_blank" rel="noopener">Mercari: help center (official) ↗</a> <span class="chip-verify">Verified 2026-11-19 ↗</span>'
    };
    const hu = function (c) { return Math.floor(c + 0.5); };
    const toCents = function (d) { return Math.round(Number(d) * 100 + Number.EPSILON); };
    const fm = function (c) { return (c < 0 ? '-$' : '$') + (Math.abs(c) / 100).toFixed(2); };

    function inputs() {
      const g = function (sel) {
        const el = root.querySelector('[data-in="' + sel + '"]');
        if (!el) return 0;
        return el.__money ? el.__money.value : (parseFloat(el.value) || 0);
      };
      return { price: g('price'), shipping: g('shipping') };
    }

    function compute(inp) {
      const price = toCents(inp.price), ship = toCents(inp.shipping);
      const rows = [];
      const ebBase = price + ship;
      rows.push({ key: 'ebay', name: 'eBay', sub: '13.6% most categories + $0.40 per order · shipping and buyer tax in the fee base', lines: [
        { label: 'Final value fee — most categories 13.6%', amount: hu(ebBase * 0.136) },
        { label: 'Per-order fee (order ' + (ebBase > 1000 ? '>' : '≤') + ' $10.00)', amount: ebBase > 1000 ? 40 : 30 },
      ] });
      const etBase = price + ship;
      rows.push({ key: 'etsy', name: 'Etsy', sub: '$0.20 listing + 6.5% + 3% + $0.25 · Offsite Ads not included', lines: [
        { label: 'Listing fee', amount: 20 },
        { label: 'Transaction fee 6.5%', amount: hu(etBase * 0.065), note: 'base: item + shipping' },
        { label: 'Payment processing 3% + $0.25', amount: hu(etBase * 0.03) + 25, note: 'base: order total' },
        { label: 'Offsite Ads', amount: 0, note: 'off here — 15%/12% with a $100 cap when a sale is ad-attributed' },
      ] });
      const pmLines = price < 1500
        ? [{ label: 'Commission — flat (sale < $15.00)', amount: 295 }]
        : [{ label: 'Commission 20% (sale ≥ $15.00)', amount: hu(price * 0.2) }];
      rows.push({ key: 'poshmark', name: 'Poshmark', sub: '$2.95 under $15 · 20% at $15 and up · shipping never enters the payout', lines: pmLines, shipInPayout: false });
      const mcBase = price + ship;
      rows.push({ key: 'mercari', name: 'Mercari', sub: 'flat 10% · buyer-side 3.6% protection fee not deducted from you', lines: [
        { label: 'Selling fee 10% (2025 structure)', amount: hu(mcBase * 0.1), note: 'base: price + buyer-paid shipping' },
      ] });
      rows.forEach(function (r) {
        r.fees = r.lines.reduce(function (a, l) { return a + l.amount; }, 0);
        r.net = (r.shipInPayout === false ? price : price + ship) - r.fees;
      });
      rows.sort(function (a, b) { return b.net - a.net; });
      return rows;
    }

    let renderT = null, armed = false, reported = false;
    function render() {
      clearTimeout(renderT);
      renderT = setTimeout(function () {
        const inp = inputs();
        if (!(inp.price > 0)) {
          list.innerHTML = '<p class="hist-empty">Enter a sale price to compare all four platforms.</p>';
          return;
        }
        list.innerHTML = compute(inp).map(function (r, i) {
          const lines = r.lines.map(function (l) {
            return '<div class="line-item"><span class="li-l">' + l.label +
              (l.note ? ' <span class="note">' + l.note + '</span>' : '') +
              '<span class="srcline">' + SRC[r.key] + '</span></span>' +
              '<span class="li-a">' + (l.amount !== 0 ? '-' + fm(l.amount) : '$0.00') + '</span></div>';
          }).join('');
          return '<div class="plat-row" id="cmp-' + r.key + '">' +
            '<div class="plat-main">' +
            '<div class="plat-rank' + (i === 0 ? ' top' : '') + '">' + (i + 1) + '</div>' +
            '<div><div class="plat-name">' + r.name +
            (i === 0 ? ' <span class="promo-tag" style="color:var(--keep-deep);background:var(--keep-bg);border-color:#c6dfd0">best payout</span>' : '') +
            '</div><div class="plat-sub">' + r.sub + '</div></div>' +
            '<div class="plat-nums" data-cmp="edge2"><div class="payout">' + fm(r.net) + '</div><div class="fees">fees −' + fm(r.fees) + '</div></div></div>' +
            '<details class="plat-detail"><summary><span class="chev">›</span> Fee breakdown</summary>' +
            '<div class="inner">' + lines +
            '<div class="line-item" style="border-top:1px solid var(--line);margin-top:4px;padding-top:8px"><span class="li-l" style="color:var(--ink);font-weight:600">You keep</span><span class="li-a" style="color:var(--keep-deep)">' + fm(r.net) + '</span></div>' +
            '</div></details></div>';
        }).join('');
        if (!reported) { reported = true; if (window.sfcTrack) window.sfcTrack('calc_completed', { calculator: 'seller-fee-compare' }); }
      }, 120);
    }

    Array.prototype.forEach.call(root.querySelectorAll('[data-in]'), function (el) {
      if (typeof window.sfcMoney === 'function') el.__money = window.sfcMoney(el, render);
      else el.addEventListener('input', render);
    });
    root.addEventListener('input', function () {
      if (!armed) { armed = true; if (window.sfcTrack) window.sfcTrack('calculator_used', { calculator: 'seller-fee-compare' }); }
    }, { passive: true });
    render();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
