/* SellFee Calculator — Vinted fee model (strat-2026-12-23-3ce6efc7 · /vinted-fee-calculator/)
 * Pure, integer-cents, zero DOM — same rounding contract as engine.js/feerates
 * (integer-cents half-up per fee line, lines then summed). The page
 * (src/pages/vinted-fee-calculator.html) owns the form wiring; this module owns
 * the numbers.
 *
 * Model — two seller-side regimes:
 *   • Zero-seller-fee markets (US, UK, rest of Europe): selling fee 0%, no listing
 *     fee, no processing deduction — net = item price + buyer-paid shipping.
 *   • Buyer-protection-funded market with the standing exception: Germany charges
 *     sellers a 5% selling fee on the item price, deducted at settlement.
 * Buyer side (display only — never deducted from the payout): the Buyer Protection
 * fee, a percentage + fixed amount per market, paid by the buyer at checkout.
 * US 5% + $0.70 and EUR 5% + €0.70 are point rates; the UK schedule is published
 * only as a band (≈3–8% + £0.30–£0.75 by price band), so calc() returns a LOW–HIGH
 * range for the UK instead of a fabricated point value.
 *
 * Rates: data/feerates.v2026.11.5.json has no vinted namespace yet, so markets()
 * reads FEES.platforms.vinted.markets first (where applicable) and falls back to
 * the verified INLINE_MARKETS below (Vinted official fee pages, verified Oct 18,
 * 2026 — the same rates the page copy carries). When a future feerate-db version
 * adds the namespace, the JSON wins with no code change here.
 * UMD: browser (window.sfcVinted) + node:test (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.sfcVinted = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function toCents(d) { return Math.round(Number(d) * 100 + Number.EPSILON); }
  function hu(c) { return Math.floor(c + 0.5); }
  function pct(x) { return (x * 100).toFixed(x * 100 % 1 ? 2 : 1).replace(/\.0$/, '').replace(/(\.\d)0$/, '$1') + '%'; }
  function money(cents, symbol) {
    return (cents < 0 ? '-' + symbol : symbol) + (Math.abs(cents) / 100).toFixed(2);
  }

  /* Verified schedule — Vinted official fee pages, verified Oct 18, 2026.
   * Shaped so a future data/feerates vinted namespace can drop in verbatim. */
  var INLINE_MARKETS = {
    us: {
      label: 'US', currency: 'USD', symbol: '$',
      sellingFee: { rate: 0, base: 'item price' },
      buyerProtection: { rate: 0.05, fixed: 0.70 }
    },
    uk: {
      label: 'UK', currency: 'GBP', symbol: '£',
      sellingFee: { rate: 0, base: 'item price' },
      buyerProtection: { rate: 0.03, rate_high: 0.08, fixed: 0.30, fixed_high: 0.75, approximate: true }
    },
    de: {
      label: 'Germany', currency: 'EUR', symbol: '€',
      sellingFee: { rate: 0.05, base: 'item price — deducted at settlement' },
      buyerProtection: { rate: 0.05, fixed: 0.70 }
    },
    eu: {
      label: 'Rest of Europe', currency: 'EUR', symbol: '€',
      sellingFee: { rate: 0, base: 'item price' },
      buyerProtection: { rate: 0.05, fixed: 0.70, typical: true }
    }
  };

  function markets(FEES) {
    var ns = FEES && FEES.platforms && FEES.platforms.vinted;
    return (ns && ns.markets) || INLINE_MARKETS;
  }

  /* calc(FEES, {price, shipping, market}) →
   *   lines        seller fee lines (the fee-total row sums these)
   *   feesTotal    seller-side fees only — Buyer Protection is the buyer's line
   *   orderTotal   item price + buyer-paid shipping (what the seller collects)
   *   netProceeds  orderTotal − feesTotal
   *   buyer        Buyer Protection display block (spec / amount / checkout
   *                total; LOW–HIGH range text where the official schedule is a
   *                band rather than a point rate) */
  function calc(FEES, inp) {
    var MARKETS = markets(FEES);
    var mk = MARKETS[inp && inp.market] || MARKETS.us;
    var sym = mk.symbol || '$';
    var f = function (c) { return money(c, sym); };
    var price = toCents(inp && inp.price || 0);
    var shipping = toCents(inp && inp.shipping || 0);

    var lines = [];
    var rate = (mk.sellingFee && mk.sellingFee.rate) || 0;
    if (rate > 0) {
      lines.push({
        label: 'Selling fee (' + mk.label + ') ' + pct(rate),
        amount: hu(price * rate),
        note: 'base: ' + ((mk.sellingFee && mk.sellingFee.base) || 'item price')
      });
    } else {
      lines.push({
        label: 'Selling fee (' + mk.label + ') 0%',
        amount: 0,
        note: 'no listing fee, no processing deduction'
      });
    }
    var feesTotal = lines.reduce(function (a, l) { return a + l.amount; }, 0);

    var bp = mk.buyerProtection || {};
    var approx = !!bp.approximate;
    var bpLow = hu(price * (bp.rate || 0)) + toCents(bp.fixed || 0);
    var bpHigh = approx ? hu(price * (bp.rate_high || 0)) + toCents(bp.fixed_high || 0) : bpLow;
    var spec = approx
      ? '≈' + pct(bp.rate) + '–' + pct(bp.rate_high) + ' + ' + f(toCents(bp.fixed)) + '–' + f(toCents(bp.fixed_high)) + ' by price band'
      : pct(bp.rate || 0) + ' + ' + f(toCents(bp.fixed || 0)) + (bp.typical ? ' — typical' : '');

    return {
      lines: lines,
      feesTotal: feesTotal,
      orderTotal: price + shipping,
      netProceeds: price + shipping - feesTotal,
      market: mk,
      currency: mk.currency || 'USD',
      symbol: sym,
      fmt: f,
      buyer: {
        spec: spec,
        approximate: approx,
        amountText: approx ? f(bpLow) + '–' + f(bpHigh) : f(bpLow),
        totalText: approx
          ? f(price + shipping + bpLow) + '–' + f(price + shipping + bpHigh)
          : f(price + shipping + bpLow)
      }
    };
  }

  return { calc: calc, markets: markets, pct: pct, toCents: toCents, INLINE_MARKETS: INLINE_MARKETS };
});
