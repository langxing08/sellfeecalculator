/* SellFee Calculator — Square fee calculator (plan × channel, percentage + fixed fee)
 * · /square-fee-calculator/
 *
 * Dedicated bootstrap, same pattern as the payment-processing module: Square is not a
 * feerates platform in engine.js, so this module carries its own published rate card —
 *   free:    in-person 2.6% + 15¢  · online 3.3% + 30¢
 *   plus:    in-person 2.5% + 15¢  · online 2.9% + 30¢
 *   premium: in-person 2.4% + 15¢  · online 2.9% + 30¢
 * Source: squareup.com/us/en/pricing (official), verified 2026-12-26.
 * Math follows the engine contract (integer cents, half-up per fee line):
 *   fee = amount × rate% + fixed   ·   net = amount − fee
 *   e.g. $100 in-person on Free = $2.60 + $0.15 = $2.75 fee, $97.25 net.
 * Pure math is exported for tests; DOM wiring is idempotent and runs only when the
 * tool markup ([data-calculator="square"]) exists, so the page's script include and a
 * build-injected copy can never double-bind.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SfcSquareFee = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const toCents = (d) => Math.round(Number(d) * 100 + Number.EPSILON);
  const hu = (c) => Math.floor(c + 0.5);
  const fmt = (cents) => (cents < 0 ? '-$' : '$') + (Math.abs(cents) / 100).toFixed(2);
  const fmtPct = (p) => {
    const v = Number(p);
    return (isFinite(v) ? v : 0).toFixed(2) + '%';
  };

  /* published US transaction rates, plan × channel (fixed fee in cents) */
  const RATES = {
    free:    { label: 'Free',    inPerson: { rate: 0.026, fixedCents: 15 }, online: { rate: 0.033, fixedCents: 30 } },
    plus:    { label: 'Plus',    inPerson: { rate: 0.025, fixedCents: 15 }, online: { rate: 0.029, fixedCents: 30 } },
    premium: { label: 'Premium', inPerson: { rate: 0.024, fixedCents: 15 }, online: { rate: 0.029, fixedCents: 30 } },
  };

  /* pure math, cents in / cents out: fee = amount × rate% + fixed, net = amount − fee.
   * Unknown plan falls back to Free; unknown scenario falls back to in-person. */
  function calc(amountCents, plan, scenario) {
    const amount = Math.max(0, Math.round(Number(amountCents) || 0));
    const P = RATES[plan] || RATES.free;
    const r = scenario === 'online' ? P.online : P.inPerson;
    const pctFeeCents = hu(amount * r.rate);
    const feesTotalCents = pctFeeCents + r.fixedCents;
    return {
      amountCents: amount,
      plan: RATES[plan] ? plan : 'free',
      scenario: scenario === 'online' ? 'online' : 'in_person',
      rate: r.rate,
      ratePercent: r.rate * 100,
      fixedCents: r.fixedCents,
      pctFeeCents: pctFeeCents,
      feesTotalCents: feesTotalCents,
      netCents: amount - feesTotalCents,
    };
  }

  function wire(doc) {
    const d = doc || (typeof document !== 'undefined' ? document : null);
    if (!d) return;
    const rootEl = d.querySelector('[data-calculator="square"]');
    if (!rootEl || rootEl.dataset.sfcSqWired) return; // idempotent: never double-bind
    rootEl.dataset.sfcSqWired = '1';

    /* inputs: amount (#sq-amt) / channel (#sq-method) / plan (#sq-plan).
     * amount uses sfcMoney (main.js) — IME-safe, wires its own input events;
     * the plain fallback keeps the tool working if main.js is absent. */
    const amountEl = rootEl.querySelector('[data-in="amount"]');
    const methodEl = rootEl.querySelector('[data-in="method"]');
    const planEl = rootEl.querySelector('[data-in="plan"]');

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
    const getScenario = function () { return methodEl && methodEl.value === 'online' ? 'online' : 'in_person'; };
    const getPlan = function () { return planEl && RATES[planEl.value] ? planEl.value : 'free'; };
    [methodEl, planEl].forEach(function (el) {
      if (!el) return;
      el.addEventListener('change', recalc);
      el.addEventListener('input', recalc);
    });

    /* outputs: the fee-lines ids defined in square-fee-calculator.html */
    const out = {
      head: rootEl.querySelector('[data-out="head"]'),
      rate: rootEl.querySelector('[data-out="rate"]'),
      pct: rootEl.querySelector('[data-out="fee-pct"]'),
      fixedLabel: rootEl.querySelector('[data-out="fixed"]'),
      fixed: rootEl.querySelector('[data-out="fee-fixed"]'),
      total: rootEl.querySelector('[data-out="fee"]'),
      net: rootEl.querySelector('[data-out="net"]'),
      netBase: rootEl.querySelector('[data-out="net-base"]'),
    };

    let armed = false, completed = false, lastResultAt = 0;
    const KEY = 'square_fee'; // same site-event shape calculator.js emits

    function recalc() {
      const plan = getPlan();
      const scenario = getScenario();
      const r = calc(toCents(getAmount()), plan, scenario);

      if (out.rate) out.rate.textContent = fmtPct(r.ratePercent);
      if (out.fixedLabel) out.fixedLabel.textContent = fmt(r.fixedCents);
      if (out.pct) out.pct.textContent = '\u2212' + fmt(r.pctFeeCents);
      if (out.fixed) out.fixed.textContent = '\u2212' + fmt(r.fixedCents);
      if (out.total) out.total.textContent = '\u2212' + fmt(r.feesTotalCents);
      if (out.net) out.net.textContent = fmt(r.netCents);
      if (out.netBase) out.netBase.textContent = fmt(r.amountCents);
      if (out.head) {
        out.head.textContent = 'Results — ' + fmt(r.amountCents) + ' ' + (r.scenario === 'online' ? 'online' : 'in-person') + (r.plan === 'free' ? '' : ' · ' + RATES[r.plan].label);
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

    recalc(); // first render matches the page's static worked example ($100 in-person, Free)
  }

  /* auto-wire on include: the page carries the script reference and the build may also
   * inject it at the end of <body> on the route — wire() is idempotent, so either way
   * the tool binds exactly once. */
  if (typeof document !== 'undefined') {
    const boot = function () { wire(document); };
    document.readyState === 'loading'
      ? document.addEventListener('DOMContentLoaded', boot)
      : boot();
  }

  return { RATES, calc, toCents, fmt, fmtPct, wire };
});
