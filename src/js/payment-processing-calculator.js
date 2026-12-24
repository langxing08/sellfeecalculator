/* SellFee Calculator — generic payment processing fee calculator
 * (strat-2026-12-24-b7b69a10 · /payment-processing-fee-calculator/)
 *
 * Standalone percent + fixed fee engine for the feature page targeting
 * "payment processing fee calculator". The page publishes NO official rates —
 * both rate fields are user inputs (the defaults are clearly labeled editable
 * examples), and the math follows the site's canonical integer-cents convention
 * (contract §3.2, same as engine.js):
 *   fee_cents = round_half_up(amount_cents × rate) + fixed_cents
 *   net_cents = amount_cents − fee_cents
 * Inputs: payment amount, percentage rate (%), fixed fee per transaction.
 * Outputs: percent line, fixed line, processing fee total, net ("You keep").
 * The data-ppcalc root never passes calculator.js's data-calculator whitelist —
 * this dedicated module owns the wiring (same pattern as the Vinted / FBA pages).
 * UMD: browser (window.SfcProcessingCalc + DOM wiring) + node (pure math exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.SfcProcessingCalc = factory(root);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const toCents = (d) => Math.round(Number(d) * 100 + Number.EPSILON);
  // half-up rounding on a positive cents value (engine.js convention)
  const hu = (c) => Math.floor(c + 0.5);
  const fmt = (cents) => (cents < 0 ? '-$' : '$') + (Math.abs(cents) / 100).toFixed(2);
  const fmtPct = (rate) => (rate * 100).toLocaleString('en-US', { maximumFractionDigits: 3 }) + '%';

  // IME-safe: money inputs are type=text + inputmode=decimal; we only READ them
  // (the input value is never rewritten during composition)
  function parseNum(v) {
    const n = parseFloat(String(v == null ? '' : v).replace(/[$,\s]/g, ''));
    return Number.isFinite(n) ? n : 0;
  }

  /* pure math — integer cents, half-up per fee line:
   * percent line = round_half_up(amount_cents × rate); fixed line added as-is. */
  function calcCents(amountCents, rate, fixedCents) {
    const amount = Math.max(0, Math.round(Number(amountCents) || 0));
    const pct = Number(rate) > 0 ? Number(rate) : 0;
    const fixed = Number(fixedCents) > 0 ? Math.round(Number(fixedCents)) : 0;
    const percentCents = pct > 0 ? hu(amount * pct) : 0;
    const feeCents = percentCents + fixed;
    return { amountCents: amount, percentCents: percentCents, fixedCents: fixed, feeCents: feeCents, netCents: amount - feeCents };
  }
  /* convenience wrapper on raw field values (amount in dollars, rate in %, fixed in dollars) */
  function calc(amount, ratePct, fixed) {
    return calcCents(toCents(parseNum(amount)), parseNum(ratePct) / 100, toCents(parseNum(fixed)));
  }

  function wire(doc) {
    const d = doc || (typeof document !== 'undefined' ? document : null);
    if (!d) return;
    const rootEl = d.querySelector('[data-ppcalc]');
    if (!rootEl) return;
    const amtIn = rootEl.querySelector('[data-ppc-amount]');
    const rateIn = rootEl.querySelector('[data-ppc-rate]');
    const fixedIn = rootEl.querySelector('[data-ppc-fixed]');
    if (!amtIn || !rateIn || !fixedIn) return;
    const amtOuts = Array.prototype.slice.call(rootEl.querySelectorAll('[data-ppc-amt-out]'));
    const rateLbl = rootEl.querySelector('[data-ppc-rate-label]');
    const pctOut = rootEl.querySelector('[data-ppc-percent-out]');
    const fixedOut = rootEl.querySelector('[data-ppc-fixed-out]');
    const feeOuts = Array.prototype.slice.call(rootEl.querySelectorAll('[data-ppc-fee-out]'));
    const netOuts = Array.prototype.slice.call(rootEl.querySelectorAll('[data-ppc-net-out]'));
    const warn = rootEl.querySelector('[data-ppc-warn]');

    let armed = false, completed = false, debounceT = null, lastAt = 0;
    function track(ev) {
      const w = typeof window !== 'undefined' ? window : root || {};
      if (w.sfcTrack) w.sfcTrack(ev, { calculator: 'payment-processing' });
    }
    function armUse() {
      if (armed) return;
      armed = true;
      track('calculator_used');
    }
    rootEl.addEventListener('input', armUse, { passive: true });
    rootEl.addEventListener('change', armUse);

    function upd() {
      const r = calc(amtIn.value, rateIn.value, fixedIn.value);
      const amt = fmt(r.amountCents);
      amtOuts.forEach(function (el) { el.textContent = amt; });
      if (rateLbl) rateLbl.textContent = fmtPct(parseNum(rateIn.value) / 100);
      if (pctOut) pctOut.textContent = '−' + fmt(r.percentCents);
      if (fixedOut) fixedOut.textContent = '−' + fmt(r.fixedCents);
      feeOuts.forEach(function (el) { el.textContent = '−' + fmt(r.feeCents); });
      netOuts.forEach(function (el) { el.textContent = fmt(r.netCents); });
      if (warn) warn.style.display = r.netCents < 0 ? '' : 'none';
      if (!completed && r.amountCents > 0) {
        completed = true;
        track('calc_completed');
      }
      if (r.amountCents > 0 && armed) {
        const now = Date.now();
        if (now - lastAt > 10000) { lastAt = now; track('calculator_result'); }
      }
    }
    function debounced() {
      clearTimeout(debounceT);
      debounceT = setTimeout(upd, 120);
    }
    [amtIn, rateIn, fixedIn].forEach(function (el) {
      el.addEventListener('input', debounced);
      el.addEventListener('change', debounced);
    });
    upd();
  }

  // auto-wire: script loads at the end of <body> via build.mjs (this route only)
  if (typeof document !== 'undefined') {
    const boot = function () { wire(document); };
    document.readyState === 'loading'
      ? document.addEventListener('DOMContentLoaded', boot)
      : boot();
  }

  return { calc: calc, calcCents: calcCents, parseNum: parseNum, toCents: toCents, fmt: fmt, fmtPct: fmtPct, wire: wire };
});
