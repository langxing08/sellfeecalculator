/* SellFee Calculator — payment-processing-fee-calculator page module
 * strat-2026-12-24-b7b69a10: the generic "payment processing fee calculator" tool —
 * percent + fixed fee math for ANY processor, fully client-side, zero feerates
 * dependency (the two presets copied into the editable inputs come from Shopify's
 * and PayPal's official fee pages; every value stays user-editable).
 * Engine conventions (contract §3.2): integer cents, half-up PER FEE LINE.
 * Its data-ppc-calc markup never passes calculator.js's fixed whitelist — this
 * module owns the wiring, same pattern as vinted-calculator.js (calculator.js
 * bails on the missing data-calculator root). Pure math is exported for node:test;
 * DOM wiring runs only when the tool exists on the page.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SfcPaymentProcessing = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const toCents = (d) => Math.round(Number(d) * 100 + Number.EPSILON);
  const hu = (c) => Math.floor(c + 0.5); // half-up on positive cents (engine convention)
  const fmt = (cents) => (cents < 0 ? '-$' : '$') + (Math.abs(cents) / 100).toFixed(2);
  const fmtPct = (r) => (!(r > 0) ? '0%' : (r * 100).toFixed(2).replace(/\.?0+$/, '') + '%');

  /* fee = amount × percent + fixed, cents, half-up per line (engine convention);
   * net = amount − fee. Non-positive rate/fixed/amount clamp to 0. */
  function calcCents(amountCents, rate, fixedCents) {
    const pctCents = amountCents > 0 && rate > 0 ? hu(amountCents * rate) : 0;
    const fixed = fixedCents > 0 ? fixedCents : 0;
    return { pctCents: pctCents, fixedCents: fixed, feeCents: pctCents + fixed };
  }
  function netCents(amountCents, fee) { return amountCents - fee; }

  /* free-text money input: "$1,234.50", "2.9", " 100 " → Number; NaN when unparseable */
  function parseNum(str) {
    const n = parseFloat(String(str).replace(/[$,\s]/g, ''));
    return Number.isFinite(n) ? n : NaN;
  }

  /* presets: published official rates only — this site never ships guessed numbers.
   * shopify: Shopify Payments Basic, US online card rate (shopify.com/pricing)
   * paypal:  PayPal US goods & services (paypal.com/us/webapps/mpp/paypal-fees) */
  const PRESETS = {
    shopify: { rate: 2.9, fixed: 0.3 },
    paypal: { rate: 2.99, fixed: 0 },
  };

  function wire(doc) {
    const d = doc || document;
    const rootEl = d.querySelector('[data-ppc-calc]');
    if (!rootEl) return;
    const amtIn = rootEl.querySelector('[data-ppc-in="amount"]');
    const rateIn = rootEl.querySelector('[data-ppc-in="rate"]');
    const fixedIn = rootEl.querySelector('[data-ppc-in="fixed"]');
    const presetSel = rootEl.querySelector('[data-ppc-preset]');
    const q = (sel) => rootEl.querySelector(sel);
    const out = {
      head: q('[data-ppc-head]'),
      rateLabel: q('[data-ppc-rate-label]'),
      amtLabel: q('[data-ppc-amt-label]'),
      pct: q('[data-ppc-out="pct"]'),
      fixed: q('[data-ppc-out="fixed"]'),
      fee: q('[data-ppc-out="fee"]'),
      net: q('[data-ppc-out="net"]'),
      total: q('[data-ppc-out="total"]'),
      effective: q('[data-ppc-out="effective"]'),
    };
    let armed = false, completed = false, lastResultAt = 0;
    function track(ev) {
      if (typeof window !== 'undefined' && typeof window.sfcTrack === 'function') {
        window.sfcTrack(ev, { calculator: 'payment-processing' });
      }
    }
    function recalc() {
      const amount = Math.max(0, parseNum(amtIn && amtIn.value) || 0);
      const ratePct = Math.max(0, parseNum(rateIn && rateIn.value) || 0);
      const fixedUsd = Math.max(0, parseNum(fixedIn && fixedIn.value) || 0);
      const amtC = toCents(amount);
      const r = calcCents(amtC, ratePct / 100, toCents(fixedUsd));
      const net = netCents(amtC, r.feeCents);
      if (out.amtLabel) out.amtLabel.textContent = fmt(amtC);
      if (out.rateLabel) out.rateLabel.textContent = fmtPct(ratePct / 100);
      if (out.pct) out.pct.textContent = fmt(r.pctCents);
      if (out.fixed) out.fixed.textContent = fmt(r.fixedCents);
      if (out.fee) out.fee.textContent = fmt(r.feeCents);
      if (out.net) out.net.textContent = fmt(net);
      if (out.total) out.total.textContent = fmt(amtC);
      if (out.effective) out.effective.textContent = amtC > 0 ? fmtPct(r.feeCents / amtC) : '—';
      if (out.head) out.head.textContent = 'Results — ' + fmt(amtC) + ' payment';
      if (!completed && amtC > 0) { completed = true; track('calc_completed'); }
      if (amtC > 0 && armed) {
        const now = Date.now();
        if (now - lastResultAt > 10000) { lastResultAt = now; track('calculator_result'); }
      }
    }
    function armUse() { if (!armed) { armed = true; track('calculator_used'); } }
    function applyPreset() {
      const p = PRESETS[presetSel && presetSel.value];
      if (!p) return; // custom: leave the user's own numbers in place
      if (rateIn) rateIn.value = p.rate.toFixed(2);
      if (fixedIn) fixedIn.value = p.fixed.toFixed(2);
      recalc();
    }
    [amtIn, rateIn, fixedIn].forEach((el) => {
      if (!el) return;
      // IME-safe: values are only read, never rewritten during typing
      el.addEventListener('input', function () { armUse(); recalc(); }, { passive: true });
    });
    if (presetSel) presetSel.addEventListener('change', function () { armUse(); applyPreset(); });
    recalc();
  }

  // auto-wire: script loads at end of <body> via build.mjs (this route only)
  if (typeof document !== 'undefined') {
    const boot = function () { wire(document); };
    document.readyState === 'loading'
      ? document.addEventListener('DOMContentLoaded', boot)
      : boot();
  }

  return { calcCents, netCents, parseNum, fmt, fmtPct, toCents, PRESETS, wire };
});
