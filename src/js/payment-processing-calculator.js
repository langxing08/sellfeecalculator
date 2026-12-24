/* SellFee Calculator — payment processing fee calculator (percentage + fixed fee)
 * strat-2026-12-24-b7b69a10 · /payment-processing-fee-calculator/
 *
 * Dedicated bootstrap, same pattern as the FBA/Vinted modules: the page's data-ppcalc
 * markup never passes calculator.js's fixed whitelist (that engine is rate-TABLE
 * driven off feerates; this page is rate-INPUT driven — any processor, any negotiated
 * percentage + fixed fee). Math follows the engine contract (integer cents, half-up
 * per fee line) so results reconcile with the platform calculators to the cent.
 * Pure math is exported for tests; DOM wiring runs only when the tool markup exists.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SfcPaymentProcessing = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const toCents = (d) => Math.round(Number(d) * 100 + Number.EPSILON);
  const hu = (c) => Math.floor(c + 0.5);
  const fmt = (cents) => (cents < 0 ? '-$' : '$') + (Math.abs(cents) / 100).toFixed(2);
  const fmtPct = (p) => {
    const v = Number(p);
    return (isFinite(v) ? v : 0).toFixed(2) + '%';
  };

  /* pure math, cents in / cents out: fee = amount × rate% + fixed, net = amount − fee */
  function calc(amountCents, ratePercent, fixedCents) {
    const amount = Math.max(0, Math.round(Number(amountCents) || 0));
    const rate = Math.max(0, Number(ratePercent) || 0) / 100;
    const fixed = Math.max(0, Math.round(Number(fixedCents) || 0));
    const pctFeeCents = hu(amount * rate);
    const feesTotalCents = pctFeeCents + fixed;
    return { amountCents: amount, pctFeeCents: pctFeeCents, fixedCents: fixed, feesTotalCents: feesTotalCents, netCents: amount - feesTotalCents };
  }

  function wire(doc) {
    const d = doc || (typeof document !== 'undefined' ? document : null);
    if (!d) return;
    const rootEl = d.querySelector('[data-ppcalc]');
    if (!rootEl) return;

    /* inputs: amount / rate / fixed — sfcMoney (main.js) is IME-safe and wires its own
     * input events; the plain fallback keeps the tool working if it is absent */
    const ins = {};
    ['amount', 'rate', 'fixed'].forEach(function (k) {
      const el = rootEl.querySelector('[data-ppin="' + k + '"]');
      if (!el) return;
      if (typeof window !== 'undefined' && window.sfcMoney) {
        ins[k] = window.sfcMoney(el, recalc);
      } else {
        ins[k] = { get value() { const n = parseFloat(el.value); return Number.isFinite(n) ? n : 0; } };
        el.addEventListener('input', recalc);
      }
    });

    const out = {
      head: rootEl.querySelector('[data-ppout="head"]'),
      rate: rootEl.querySelector('[data-ppout="rate"]'),
      pct: rootEl.querySelector('[data-ppout="pct"]'),
      fixedLabel: rootEl.querySelector('[data-ppout="fixed-label"]'),
      fixed: rootEl.querySelector('[data-ppout="fixed"]'),
      total: rootEl.querySelector('[data-ppout="total"]'),
      net: rootEl.querySelector('[data-ppout="net"]'),
      netBase: rootEl.querySelector('[data-ppout="net-base"]'),
    };

    let armed = false, completed = false, lastResultAt = 0;
    const KEY = 'payment_processing'; // same site-event shape calculator.js emits

    function recalc() {
      const amountCents = toCents(ins.amount ? ins.amount.value : 0);
      const rateNum = Math.max(0, Number(ins.rate ? ins.rate.value : 0) || 0);
      const fixedCents = Math.max(0, toCents(ins.fixed ? ins.fixed.value : 0));
      const r = calc(amountCents, rateNum, fixedCents);

      if (out.rate) out.rate.textContent = fmtPct(rateNum);
      if (out.pct) out.pct.textContent = '\u2212' + fmt(r.pctFeeCents);
      if (out.fixedLabel) out.fixedLabel.textContent = fmt(r.fixedCents);
      if (out.fixed) out.fixed.textContent = '\u2212' + fmt(r.fixedCents);
      if (out.total) out.total.textContent = '\u2212' + fmt(r.feesTotalCents);
      if (out.net) out.net.textContent = fmt(r.netCents);
      if (out.netBase) out.netBase.textContent = 'of ' + fmt(r.amountCents);
      if (out.head) out.head.textContent = 'Results — ' + fmt(r.amountCents) + ' at ' + fmtPct(rateNum) + ' + ' + fmt(r.fixedCents);

      if (r.amountCents > 0) {
        const now = Date.now();
        if (!completed) {
          completed = true;
          if (window.sfcTrack) window.sfcTrack('calc_completed', { calculator: KEY });
        } else if (armed && now - lastResultAt > 10000) {
          lastResultAt = now;
          if (window.sfcTrack) window.sfcTrack('calculator_result', { calculator: KEY });
        }
      }
    }

    function armUse() {
      if (armed) return;
      armed = true;
      if (window.sfcTrack) window.sfcTrack('calculator_used', { calculator: KEY });
    }
    rootEl.addEventListener('input', armUse, { passive: true });
    rootEl.addEventListener('change', armUse);

    recalc(); // first render on the editable worked example
  }

  /* auto-wire: the build injects this script at the end of <body> on the route */
  if (typeof document !== 'undefined') {
    const boot = function () { wire(document); };
    document.readyState === 'loading'
      ? document.addEventListener('DOMContentLoaded', boot)
      : boot();
  }

  return { calc, toCents, fmt, fmtPct, wire };
});
