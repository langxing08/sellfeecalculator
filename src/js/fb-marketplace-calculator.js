/* SellFee Calculator — Facebook Marketplace fee calculator (standalone module)
 * Byte-equivalent logic to the inline script in
 * src/pages/facebook-marketplace-fee-calculator.html, kept as a claimed source file so
 * the build never fails on a missing asset if scripts/build.mjs lists this filename in
 * its copyAsset array. The page currently runs the INLINE copy; if this module is later
 * wired into the asset pipeline (copyAsset list + scripts() injection), the __SFC_FB_CALC__
 * guard makes whichever copy loads first win, so listeners and analytics never double-bind.
 * Rates (US, verified 2026-12-08, sources linked on the page):
 *   shipped checkout  5% of the checkout price (item + buyer shipping), $0.40 minimum
 *   local pickup      $0 (cash / Venmo / Zelle settle outside Meta)
 *   local + PayPal    2.99% Goods & Services, no fixed fee (same rate as /paypal-fee-calculator/)
 * Integer cents, half-up per fee line (same contract as the FeeEngine). */
(function () {
  'use strict';
  if (typeof window === 'undefined') return;
  if (window.__SFC_FB_CALC__) return;
  window.__SFC_FB_CALC__ = true;
  var root = document.querySelector('[data-fb-calc]');
  if (!root) return;
  var MIN = '\u2212';
  var FB_RATE = 0.05, FB_MIN = 40, PP_RATE = 0.0299;
  var SRC_FB = { url: 'https://www.facebook.com/business/marketplace', label: 'Facebook Marketplace for business (official)' };
  var SRC_PP = { url: 'https://www.paypal.com/us/business/paypal-business-fees', label: 'PayPal: US merchant fees (official)' };
  var CAT_LABEL = { most: 'most categories', vehicles: 'vehicles', property: 'rentals & property' };
  var METHOD_LABEL = { shipped: 'shipped checkout', local_cash: 'local pickup', local_paypal: 'local pickup (PayPal G&S)' };

  function money(c) { return (c < 0 ? MIN + '$' : '$') + (Math.abs(c) / 100).toFixed(2); }
  function hu(c) { return Math.floor(c + 0.5); }
  function toCents(v) {
    var n = parseFloat(String(v).replace(/[^0-9.]/g, ''));
    return isFinite(n) && n > 0 ? Math.round(n * 100 + Number.EPSILON) : 0;
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  var priceEl = root.querySelector('[data-fb="price"]');
  var shipEl = root.querySelector('[data-fb="shipping"]');
  var catEl = root.querySelector('[data-fb="category"]');
  var methodEl = root.querySelector('[data-fb="method"]');
  var tbody = root.querySelector('.fee-lines tbody');
  var headEl = root.querySelector('[data-fb-head]');
  var netEl = root.querySelector('[data-fb-net]');
  var effEl = root.querySelector('[data-fb-eff]');
  var cmpShipped = root.querySelector('[data-fb-cmp="shipped"]');
  var cmpCash = root.querySelector('[data-fb-cmp="cash"]');
  var cmpPaypal = root.querySelector('[data-fb-cmp="paypal"]');

  function calcLines(price, ship, cat, method) {
    var checkoutOK = cat === 'most';
    var forcedLocal = !checkoutOK && method === 'shipped';
    if (forcedLocal) method = 'local_cash';
    var base = price + ship; // checkout price: item + buyer-paid shipping
    var lines = [], feesTotal = 0, orderTotal = price, net = price, minApplied = false;
    if (method === 'shipped') {
      var raw = hu(base * FB_RATE);
      minApplied = raw < FB_MIN;
      feesTotal = raw < FB_MIN ? FB_MIN : raw;
      orderTotal = base;
      net = base - feesTotal;
      lines.push({
        label: 'Selling fee — shipped order 5% (min $0.40)',
        amount: feesTotal,
        note: minApplied ? 'minimum applies below an $8.00 checkout total' : 'base: checkout price = item + buyer-paid shipping',
        source: SRC_FB,
      });
    } else if (method === 'local_cash') {
      net = price;
      lines.push({
        label: 'Marketplace selling fee — local pickup',
        amount: 0,
        note: forcedLocal ? ('checkout not available for ' + CAT_LABEL[cat] + ' — sale closes locally') : 'no checkout, no fee',
        source: SRC_FB,
      });
    } else {
      feesTotal = hu(price * PP_RATE);
      net = price - feesTotal;
      lines.push({
        label: 'PayPal Goods & Services 2.99% — off-platform',
        amount: feesTotal,
        note: 'base: item price · no fixed fee · paid to PayPal, not Meta',
        source: SRC_PP,
      });
    }
    return { lines: lines, feesTotal: feesTotal, orderTotal: orderTotal, net: net, method: method, minApplied: minApplied };
  }

  function renderLine(l) {
    var amt = l.amount > 0 ? MIN + (l.amount / 100).toFixed(2) : (l.amount / 100).toFixed(2);
    var src = l.source
      ? '<span class="srcline">— <a href="' + l.source.url + '" target="_blank" rel="noopener">' + esc(l.source.label) + '</a><span class="chip-verify">Verified 2026-12-08 ↗</span></span>'
      : '';
    var note = l.note ? '<span class="note">' + esc(l.note) + '</span>' : '';
    return '<tr><td class="c-name">' + esc(l.label) + src + note + '</td><td class="c-amt' + (l.amount > 0 ? ' fee-amt' : '') + '">' + amt + '</td></tr>';
  }

  var first = true;
  function recalc() {
    var price = priceEl ? toCents(priceEl.value) : 0;
    var ship = shipEl ? toCents(shipEl.value) : 0;
    var cat = catEl ? catEl.value : 'most';
    var method = methodEl ? methodEl.value : 'shipped';
    var r = calcLines(price, ship, cat, method);
    if (tbody) {
      var total = r.feesTotal > 0 ? MIN + (r.feesTotal / 100).toFixed(2) : '$0.00';
      tbody.innerHTML = r.lines.map(renderLine).join('')
        + '<tr class="fee-total"><td class="c-name fee-total-lbl">Fees total</td><td class="c-amt fee-total-amt">' + total + '</td></tr>';
    }
    if (headEl) headEl.textContent = 'Results — Facebook Marketplace, ' + CAT_LABEL[cat] + ', ' + METHOD_LABEL[r.method] + ', ' + money(r.orderTotal);
    if (netEl) netEl.innerHTML = money(r.net) + ' <small>of ' + money(r.orderTotal) + '</small>';
    if (effEl) {
      if (r.method === 'shipped') {
        var eff = r.orderTotal > 0 ? ((r.feesTotal / r.orderTotal) * 100).toFixed(1) : '0.0';
        effEl.textContent = 'Effective rate: ' + eff + '%' + (r.minApplied
          ? ' — the $0.40 minimum governs below an $8.00 checkout total.'
          : ' — flat 5% of the checkout price.');
      } else if (r.method === 'local_cash') {
        effEl.textContent = cat === 'most'
          ? 'Effective rate: 0.0% — Marketplace charges nothing on local pickup.'
          : 'Effective rate: 0.0% — checkout is not available for this category; the sale closes locally.';
      } else {
        effEl.textContent = 'Effective rate: 2.99% — PayPal G&S on the item price, no fixed fee.';
      }
    }
    var baseAll = price + ship;
    var feeShipped = Math.max(hu(baseAll * FB_RATE), FB_MIN);
    if (cmpShipped) cmpShipped.textContent = money(baseAll - feeShipped);
    if (cmpCash) cmpCash.textContent = money(price);
    if (cmpPaypal) cmpPaypal.textContent = money(price - hu(price * PP_RATE));
    if (first && price > 0 && window.sfcTrack) {
      first = false;
      window.sfcTrack('calc_completed', { calculator: 'facebook_marketplace', category: cat });
    }
  }

  ['price', 'shipping'].forEach(function (k) {
    var el = root.querySelector('[data-fb="' + k + '"]');
    if (el) el.addEventListener('input', recalc);
  });
  ['category', 'method'].forEach(function (k) {
    var el = root.querySelector('[data-fb="' + k + '"]');
    if (el) el.addEventListener('change', recalc);
  });
  recalc();
})();
