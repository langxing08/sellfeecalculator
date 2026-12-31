/* SellFee Calculator — Apple Pay instant transfer fee calculator (Apple Cash → debit card / bank)
 * · /apple-pay-instant-transfer-fee-calculator/
 *
 * Dedicated bootstrap, same pattern as the Square module: Apple Cash is not a feerates
 * platform in engine.js, so this module carries its own published rate card —
 *   instant transfer to eligible debit card: 1.5% (minimum $0.25, maximum $15)
 *   standard transfer to bank account: free (1–3 business days)
 * Source: support.apple.com/en-us/HT207881 (official), verified 2026-12-31.
 * Math follows the engine contract (integer cents, half-up per fee line):
 *   fee = min(max(amount × 1.5%, $0.25), $15)   ·   net = amount − fee
 *   e.g. $100 instant = $1.50 fee, $98.50 received · $10 instant = $0.25 (minimum).
 * Pure math is exported for tests; DOM wiring is idempotent and runs only when the
 * tool markup ([data-calculator="applepay"]) exists. The page ships an identical inline
 * copy of this module so the tool works without build-side asset wiring; if the build
 * later hashes + injects this file on the route, the dataset guard means the two copies
 * can never double-bind (remove the inline block at that point).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SfcApplePayInstant = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* published US Apple Cash transfer rates (fee bounds in cents) */
  const RATE = { rate: 0.015, minCents: 25, maxCents: 1500 };

  const toCents = (d) => Math.round(Number(d) * 100 + Number.EPSILON);
  const hu = (c) => Math.floor(c + 0.5);
  const fmt = (cents) => (cents < 0 ? '-$' : '$') + (Math.abs(cents) / 100).toFixed(2);
  const fmtPct = (p) => {
    const v = Number(p);
    return (isFinite(v) ? v : 0).toFixed(2) + '%';
  };

  /* pure math, cents in / cents out: fee = min(max(amount × 1.5%, 25¢), $15).
   * A 'standard' bank transfer is free; a zero amount transfers nothing, so no fee. */
  function calc(amountCents, method) {
    const amount = Math.max(0, Math.round(Number(amountCents) || 0));
    const instant = method !== 'standard';
    const pctFeeCents = hu(amount * RATE.rate);
    let feeCents = 0;
    let adjCents = 0;
    if (instant && amount > 0) {
      feeCents = Math.min(Math.max(pctFeeCents, RATE.minCents), RATE.maxCents);
      adjCents = feeCents - pctFeeCents;
    }
    return {
      amountCents: amount,
      method: instant ? 'instant' : 'standard',
      rate: RATE.rate,
      ratePercent: RATE.rate * 100,
      minCents: RATE.minCents,
      maxCents: RATE.maxCents,
      pctFeeCents: pctFeeCents,
      adjCents: adjCents,
      feeCents: feeCents,
      netCents: amount - feeCents,
    };
  }

  function wire(doc) {
    const d = doc || (typeof document !== 'undefined' ? document : null);
    if (!d) return;
    const rootEl = d.querySelector('[data-calculator="applepay"]');
    if (!rootEl || rootEl.dataset.sfcApWired) return; // idempotent: never double-bind
    rootEl.dataset.sfcApWired = '1';

    /* inputs: amount (#ap-amt) / transfer method (#ap-method).
     * amount uses sfcMoney (main.js) — IME-safe, wires its own input events;
     * the plain fallback keeps the tool working if main.js is absent. */
    const amountEl = rootEl.querySelector('[data-in="amount"]');
    const methodEl = rootEl.querySelector('[data-in="method"]');

    let getAmount = function () { return 0; };
    if (amountEl) {
      if (typeof window !== 'undefined' && window.sfcMoney) {
        const money = window.sfcMoney(amountEl, recalc);
        getAmount = function () { return money.value; };
      } else {
        getAmount = function () { const n = parseFloat(amountEl.value); return Number.isFinite(n) ? n : 0; };
        amountEl.addEventListener('input', recalc);
      }
    }
    const getMethod = function () { return methodEl && methodEl.value === 'standard' ? 'standard' : 'instant'; };
    if (methodEl) {
      methodEl.addEventListener('change', recalc);
      methodEl.addEventListener('input', recalc);
    }

    /* outputs: the fee-line data-outs defined in apple-pay-instant-transfer-fee-calculator.html */
    const out = {
      head: rootEl.querySelector('[data-out="head"]'),
      rate: rootEl.querySelector('[data-out="rate"]'),
      pct: rootEl.querySelector('[data-out="fee-pct"]'),
      adj: rootEl.querySelector('[data-out="adj"]'),
      total: rootEl.querySelector('[data-out="fee"]'),
      net: rootEl.querySelector('[data-out="net"]'),
      netBase: rootEl.querySelector('[data-out="net-base"]'),
    };

    let armed = false, completed = false, lastResultAt = 0;
    const KEY = 'apple_pay_instant'; // same site-event shape calculator.js emits

    function recalc() {
      const r = calc(toCents(getAmount()), getMethod());

      if (out.rate) out.rate.textContent = r.method === 'instant' ? fmtPct(r.ratePercent) : 'free';
      if (out.pct) out.pct.textContent = (r.method === 'instant' && r.amountCents > 0) ? '−' + fmt(r.pctFeeCents) : '$0.00';
      if (out.adj) out.adj.textContent = r.adjCents === 0 ? '—' : (r.adjCents > 0 ? '+' + fmt(r.adjCents) : '−' + fmt(-r.adjCents));
      if (out.total) out.total.textContent = r.feeCents === 0 ? '$0.00' : '−' + fmt(r.feeCents);
      if (out.net) out.net.textContent = fmt(r.netCents);
      if (out.netBase) out.netBase.textContent = fmt(r.amountCents);
      if (out.head) {
        out.head.textContent = 'Results — ' + fmt(r.amountCents) + ' ' + (r.method === 'instant' ? 'instant to debit card' : 'standard to bank account');
      }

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

    recalc(); // first render matches the page's static worked example ($100 instant)
  }

  /* auto-wire on include: the page carries an inline copy and the build may also inject
   * this file at the end of <body> once wired — the guard above binds the tool exactly once. */
  if (typeof document !== 'undefined') {
    const boot = function () { wire(document); };
    document.readyState === 'loading'
      ? document.addEventListener('DOMContentLoaded', boot)
      : boot();
  }

  return { RATE, calc, toCents, fmt, fmtPct, wire };
});
