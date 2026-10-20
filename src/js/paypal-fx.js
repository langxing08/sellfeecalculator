/* SellFee Calculator — PayPal page FX spread helper (R18b, moyin-batch2-outline §1)
 * Static spread percentages come from feerates (paypal.currency_conversion:
 * rate_payments 4.00% payer-side G&S / rate_other 3.00%); the AMOUNT is user-entered
 * ("汇率用户自输" — decisions #15 ②). No live exchange rates are ever fetched.
 * Pure math is exported for tests; DOM wiring runs only when the FX box exists.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SfcPaypalFx = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const toCents = (d) => Math.round(Number(d) * 100 + Number.EPSILON);
  const hu = (c) => Math.floor(c + 0.5);

  // spread cost in cents of the converted currency: amount × static spread rate
  function spreadCents(amount, rate) {
    if (!(rate > 0) || !(amount >= 0)) return 0;
    return hu(toCents(amount) * rate);
  }
  // resolve which library rate applies: kind 'rate_payments' | 'rate_other'
  function rateFor(cc, kind) {
    if (!cc) return 0;
    return kind === 'rate_other' ? (cc.rate_other || 0) : (cc.rate_payments || 0);
  }
  function fmtPct(x) { return (x * 100).toFixed(2).replace(/0$/, '').replace(/\.$/, '') + '%'; }
  function fmtAmt(n) {
    const v = Number(n);
    if (!isFinite(v)) return '0.00';
    return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function wire(root, fees) {
    const doc = root && root.document ? root.document : document;
    const box = doc.querySelector('[data-fx-box]');
    const toggle = doc.getElementById('pp-fx');
    if (!box || !toggle) return;
    const fields = Array.from(doc.querySelectorAll('[data-fx-field]'));
    const amtIn = doc.querySelector('[data-fx-amount]');
    const kindSel = doc.querySelector('[data-fx-kind]');
    const cc = fees && fees.platforms && fees.platforms.paypal && fees.platforms.paypal.currency_conversion;
    // shared money helper registered once (re-calling it would stack listeners)
    const amtValue = amtIn && rootWin().sfcMoney
      ? rootWin().sfcMoney(amtIn, upd)
      : { get value() { const n = parseFloat(amtIn ? amtIn.value : '0'); return Number.isFinite(n) ? n : 0; } };
    function rootWin() { return typeof window !== 'undefined' ? window : (root || {}); }

    function upd() {
      fields.forEach(f => { f.style.display = toggle.checked ? '' : 'none'; });
      box.style.display = toggle.checked ? '' : 'none';
      if (!toggle.checked) return;
      const rate = rateFor(cc, kindSel ? kindSel.value : 'rate_payments');
      const amt = amtValue.value;
      const cost = spreadCents(amt, rate);
      const rEl = doc.querySelector('[data-fx-rate]'); if (rEl) rEl.textContent = fmtPct(rate);
      const aEl = doc.querySelector('[data-fx-amt]'); if (aEl) aEl.textContent = fmtAmt(amt);
      const cEl = doc.querySelector('[data-fx-cost]'); if (cEl) cEl.textContent = fmtAmt(cost / 100);
    }
    toggle.addEventListener('change', upd);
    if (kindSel) kindSel.addEventListener('change', upd);
    upd();
  }

  // auto-wire: script loads at end of <body> via build.mjs (r.fx pages only)
  if (typeof document !== 'undefined') {
    const boot = function () {
      const w = typeof window !== 'undefined' ? window : null;
      if (w && w.__FEES__ && w.document.querySelector('[data-fx-box]')) wire(w, w.__FEES__);
    };
    document.readyState === 'loading'
      ? document.addEventListener('DOMContentLoaded', boot)
      : boot();
  }

  return { spreadCents, rateFor, fmtPct, fmtAmt, wire };
});
