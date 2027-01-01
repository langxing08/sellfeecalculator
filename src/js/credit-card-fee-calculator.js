/* SellFee Calculator — credit card fee calculator (network × processor, percentage + fixed fee)
 * · /credit-card-fee-calculator/
 *
 * Dedicated bootstrap, same pattern as the Square/payment-processing modules: card
 * acceptance is not a feerates platform in engine.js, so this module carries its own
 * US seller-side rate card (what the MERCHANT pays, never cardholder APR):
 *   typical (by network): Visa 2.9%+$0.30 · Mastercard 2.9%+$0.30 · Discover 3.0%+$0.30 · AmEx 3.5%+$0.30
 *   PayPal:  standard card 2.99%+$0.49 · checkout/Venmo 3.49%+$0.49  (official, verified 2026-10-18)
 *   Square:  in-person 2.6%+$0.15 · online 3.3%+$0.30                (official, verified 2026-12-26)
 *   Stripe:  online card 2.9%+$0.30                                  (published standard rate)
 *   international card add-on +1.50pp (PayPal cross-border +1.50% official; Stripe intl cards +1.5%)
 * The AmEx/Discover network premium on processor presets (+0.50pp / +0.10pp) is a
 * DISCLOSED typical-industry estimate — flat-rate processors may price all networks
 * alike. Custom mode ignores presets and the premium; the intl toggle applies in
 * every mode.
 * Math follows the engine contract (integer cents, half-up PER FEE LINE, lines summed):
 *   fee = amount × base rate (half-up) + intl add-on (half-up) + fixed · net = amount − fee
 *   e.g. $100 Visa online via Stripe = $2.90 + $0.30 = $3.20 fee, $96.80 net.
 * Markup contract (page task mirrors square-fee-calculator.html): root
 *   [data-calculator="credit-card"] with inputs
 *     [data-in="amount"] text · [data-in="network"] select visa|mastercard|amex|discover ·
 *     [data-in="processor"] select typical|paypal_card|paypal_checkout|square_inperson|square_online|stripe_online|custom ·
 *     [data-in="rate"] / [data-in="fixed"] text (custom mode) · [data-in="intl"] checkbox
 *   and outputs
 *     [data-out="head|rate|fee-pct|surcharge-row|surcharge|surcharge-src|fixed-label|fee-fixed|fee|net|net-base|source|premium-note|custom-fields"].
 * Pure math is exported for tests; DOM wiring is idempotent and runs only when the tool
 * markup exists, so a page script include and a build-injected copy can never double-bind.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SfcCreditCardFee = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const toCents = (d) => Math.round(Number(d) * 100 + Number.EPSILON);
  const hu = (c) => Math.floor(c + 0.5);
  const fmt = (cents) => (cents < 0 ? '-$' : '$') + (Math.abs(cents) / 100).toFixed(2);
  const fmtPct = (p) => {
    const v = Number(p);
    return (isFinite(v) ? v : 0).toFixed(2) + '%';
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });

  /* card networks — premium in percentage POINTS added on top of processor preset
   * rates (estimate layer, disclosed next to the results, never shown as official) */
  const NETWORKS = {
    visa:       { label: 'Visa',       premiumPp: 0 },
    mastercard: { label: 'Mastercard', premiumPp: 0 },
    amex:       { label: 'AmEx',       premiumPp: 0.5 },
    discover:   { label: 'Discover',   premiumPp: 0.1 },
  };

  /* typical US card acceptance rates by network — the 2.9%–3.5% range the page copy
   * quotes; estimate cross-checked against the verified PayPal/Square/Stripe rate
   * cards below (see PROCESSORS), not an official network rate card */
  const TYPICAL = {
    visa:       { rate: 2.9, fixedCents: 30 },
    mastercard: { rate: 2.9, fixedCents: 30 },
    amex:       { rate: 3.5, fixedCents: 30 },
    discover:   { rate: 3.0, fixedCents: 30 },
  };
  const TYPICAL_SRC = {
    label: 'Typical US card acceptance rate (estimate)',
    url: '',
    verifiedAt: '2026-12-26',
    note: 'typical 2.9%–3.5% range incl. network differences — cross-checked against the verified PayPal/Square/Stripe published rates; confirm with your processor',
  };

  /* processor presets — published US card rates (rate %, fixed fee in cents) */
  const PAYPAL_SRC = { label: 'PayPal: merchant fees (official)', url: 'https://www.paypal.com/us/business/paypal-business-fees', verifiedAt: '2026-10-18' };
  const SQUARE_SRC = { label: 'Square: pricing (official)', url: 'https://squareup.com/us/en/pricing', verifiedAt: '2026-12-26' };
  const PROCESSORS = {
    typical:         { label: 'Typical rate (by network)' },
    paypal_card:     { label: 'PayPal — standard card payments', rate: 2.99, fixedCents: 49, source: PAYPAL_SRC },
    paypal_checkout: { label: 'PayPal — checkout / Venmo',       rate: 3.49, fixedCents: 49, source: PAYPAL_SRC },
    square_inperson: { label: 'Square — in-person card',         rate: 2.6,  fixedCents: 15, source: SQUARE_SRC },
    square_online:   { label: 'Square — online card',            rate: 3.3,  fixedCents: 30, source: SQUARE_SRC },
    stripe_online:   { label: 'Stripe — online card',            rate: 2.9,  fixedCents: 30, source: { label: 'Stripe: pricing (published standard card rate)', url: 'https://stripe.com/pricing', verifiedAt: '2026-12-26' } },
    custom:          { label: 'Custom — your own rate', manual: true },
  };

  /* international / cross-border card add-on (percentage points) */
  const INTL_SURCHARGE_PP = 1.5;
  const INTL_SOURCE = { label: 'PayPal: cross-border surcharge +1.50% (official)', url: 'https://www.paypal.com/us/business/paypal-business-fees', verifiedAt: '2026-10-18' };
  const INTL_NOTE = 'card issued outside the US — Stripe publishes +1.5% for international cards, PayPal cross-border is +1.50%';

  /* pure math, cents in / cents out — engine contract: half-up per fee line, lines summed.
   * intlRatePercent 0 → intlCents 0. Unknown/NaN inputs clamp to 0. */
  function calc(amountCents, ratePercent, fixedCents, intlRatePercent) {
    const amount = Math.max(0, Math.round(Number(amountCents) || 0));
    const rate = Math.max(0, Number(ratePercent) || 0);
    const fixed = Math.max(0, Math.round(Number(fixedCents) || 0));
    const intlRate = Math.max(0, Number(intlRatePercent) || 0);
    const pctFeeCents = hu(amount * (rate / 100));
    const intlCents = intlRate > 0 ? hu(amount * (intlRate / 100)) : 0;
    const feesTotalCents = pctFeeCents + intlCents + fixed;
    return {
      amountCents: amount,
      ratePercent: rate,
      intlRatePercent: intlRate,
      fixedCents: fixed,
      pctFeeCents: pctFeeCents,
      intlCents: intlCents,
      feesTotalCents: feesTotalCents,
      netCents: amount - feesTotalCents,
    };
  }

  /* UI state → rate legs. baseRatePercent EXCLUDES the intl add-on (rendered as its
   * own fee line); the network premium applies to processor presets only — never to
   * typical (per-network rates already) or custom (user figures are authoritative). */
  function resolveRate(processorId, networkId, manualRate, manualFixedCents, intlOn) {
    const network = NETWORKS[networkId] ? networkId : 'visa';
    const N = NETWORKS[network];
    const processor = PROCESSORS[processorId] ? processorId : 'typical';
    const P = PROCESSORS[processor];
    let baseRatePercent, fixedCents, premiumPp = 0, mode;
    if (P.manual) {
      baseRatePercent = Math.max(0, Number(manualRate) || 0);
      fixedCents = Math.max(0, Math.round(Number(manualFixedCents) || 0));
      mode = 'custom';
    } else if (processor === 'typical') {
      baseRatePercent = TYPICAL[network].rate;
      fixedCents = TYPICAL[network].fixedCents;
      mode = 'typical';
    } else {
      premiumPp = N.premiumPp;
      baseRatePercent = Math.round((P.rate + premiumPp) * 100) / 100;
      fixedCents = P.fixedCents;
      mode = 'processor';
    }
    const intlPp = intlOn ? INTL_SURCHARGE_PP : 0;
    return {
      processor: processor,
      network: network,
      networkLabel: N.label,
      processorLabel: P.label,
      mode: mode,
      baseRatePercent: baseRatePercent,
      fixedCents: fixedCents,
      premiumPp: premiumPp,
      intlPp: intlPp,
      effectiveRatePercent: Math.round((baseRatePercent + intlPp) * 100) / 100,
    };
  }

  function sourceFor(rr) {
    if (rr.mode === 'custom') return { label: 'Your entered rate', url: '', verifiedAt: '', note: 'manual mode — figures come from your processor statement, no published rate card' };
    if (rr.mode === 'typical') return TYPICAL_SRC;
    return PROCESSORS[rr.processor].source;
  }

  /* same srcline vocabulary as main.js sfcSourceLine, but renders the Verified chip
   * even without a URL (typical/custom modes have no official page to link) */
  function sourceHtml(l) {
    if (!l) return '';
    const s = l.source || {};
    let html = s.url
      ? ' — <a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.label) + ' ↗</a>' +
        '<span class="chip-verify">Verified ' + esc(s.verifiedAt || '') + ' ↗</span>'
      : ' — ' + esc(s.label || 'rate source') + (s.verifiedAt ? '<span class="chip-verify">Verified ' + esc(s.verifiedAt) + '</span>' : '');
    if (l.note) html += ' <span class="note">' + esc(l.note) + '</span>';
    return html;
  }

  function wire(doc) {
    const d = doc || (typeof document !== 'undefined' ? document : null);
    if (!d) return;
    const rootEl = d.querySelector('[data-calculator="credit-card"]');
    if (!rootEl || rootEl.dataset.sfcCcWired) return; // idempotent: never double-bind
    rootEl.dataset.sfcCcWired = '1';

    /* inputs: amount / network / processor / custom rate + fixed / intl toggle */
    const amountEl = rootEl.querySelector('[data-in="amount"]');
    const networkEl = rootEl.querySelector('[data-in="network"]');
    const procEl = rootEl.querySelector('[data-in="processor"]');
    const rateEl = rootEl.querySelector('[data-in="rate"]');
    const fixedEl = rootEl.querySelector('[data-in="fixed"]');
    const intlEl = rootEl.querySelector('[data-in="intl"]');

    const out = {
      head: rootEl.querySelector('[data-out="head"]'),
      rate: rootEl.querySelector('[data-out="rate"]'),
      pct: rootEl.querySelector('[data-out="fee-pct"]'),
      surchargeRow: rootEl.querySelector('[data-out="surcharge-row"]'),
      surcharge: rootEl.querySelector('[data-out="surcharge"]'),
      surchargeSrc: rootEl.querySelector('[data-out="surcharge-src"]'),
      fixedLabel: rootEl.querySelector('[data-out="fixed-label"]'),
      fixed: rootEl.querySelector('[data-out="fee-fixed"]'),
      total: rootEl.querySelector('[data-out="fee"]'),
      net: rootEl.querySelector('[data-out="net"]'),
      netBase: rootEl.querySelector('[data-out="net-base"]'),
      source: rootEl.querySelector('[data-out="source"]'),
      premiumNote: rootEl.querySelector('[data-out="premium-note"]'),
      customBox: rootEl.querySelector('[data-out="custom-fields"]'),
    };

    const getProcessor = function () { return procEl && PROCESSORS[procEl.value] ? procEl.value : 'typical'; };
    const getNetwork = function () { return networkEl && NETWORKS[networkEl.value] ? networkEl.value : 'visa'; };
    const getIntl = function () { return !!(intlEl && intlEl.checked); };

    /* money-ish inputs via sfcMoney (main.js) — IME-safe, wires its own input events;
     * the plain fallback keeps the tool working if main.js is absent */
    function moneyInput(el) {
      if (!el) return function () { return 0; };
      if (typeof window !== 'undefined' && window.sfcMoney) {
        const h = window.sfcMoney(el, recalc);
        return function () { return h.value; };
      }
      el.addEventListener('input', recalc);
      return function () { const n = parseFloat(el.value); return Number.isFinite(n) ? n : 0; };
    }
    const getAmount = moneyInput(amountEl);
    const getRate = moneyInput(rateEl);
    const getFixed = moneyInput(fixedEl);

    /* static intl-add-on source line (row itself toggles with the checkbox) */
    if (out.surchargeSrc) out.surchargeSrc.innerHTML = sourceHtml({ source: INTL_SOURCE, note: INTL_NOTE });

    let armed = false, completed = false, lastResultAt = 0;
    const KEY = 'credit_card_fee'; // same site-event shape calculator.js emits

    function recalc() {
      const processor = getProcessor();
      const manual = processor === 'custom';
      if (out.customBox) out.customBox.style.display = manual ? '' : 'none';
      const rr = resolveRate(processor, getNetwork(), getRate(), toCents(getFixed()), getIntl());
      const r = calc(toCents(getAmount()), rr.baseRatePercent, rr.fixedCents, rr.intlPp);

      if (out.head) out.head.textContent = 'Results — ' + fmt(r.amountCents) + ' · ' + rr.networkLabel + ' · ' + (manual ? 'your rate' : rr.processorLabel) + (rr.intlPp ? ' · international card' : '');
      if (out.rate) out.rate.textContent = fmtPct(rr.effectiveRatePercent);
      if (out.pct) out.pct.textContent = '\u2212' + fmt(r.pctFeeCents);
      if (out.surchargeRow) out.surchargeRow.style.display = rr.intlPp ? '' : 'none';
      if (out.surcharge) out.surcharge.textContent = '\u2212' + fmt(r.intlCents);
      if (out.fixedLabel) out.fixedLabel.textContent = fmt(r.fixedCents);
      if (out.fixed) out.fixed.textContent = '\u2212' + fmt(r.fixedCents);
      if (out.total) out.total.textContent = '\u2212' + fmt(r.feesTotalCents);
      if (out.net) out.net.textContent = fmt(r.netCents);
      if (out.netBase) out.netBase.textContent = 'of ' + fmt(r.amountCents);
      if (out.source) out.source.innerHTML = sourceHtml({ source: sourceFor(rr) });
      if (out.premiumNote) {
        const show = rr.premiumPp > 0;
        out.premiumNote.textContent = show ? 'includes +' + rr.premiumPp + 'pp typical ' + rr.networkLabel + ' premium (estimate — some processors charge one rate for all networks)' : '';
        out.premiumNote.style.display = show ? '' : 'none';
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

    [networkEl, procEl].forEach(function (el) {
      if (!el) return;
      el.addEventListener('change', recalc);
      el.addEventListener('input', recalc);
    });
    if (intlEl) intlEl.addEventListener('change', recalc);

    function armUse() {
      if (armed) return;
      armed = true;
      if (window.sfcTrack) window.sfcTrack('calculator_used', { calculator: KEY });
    }
    rootEl.addEventListener('input', armUse, { passive: true });
    rootEl.addEventListener('change', armUse);

    recalc(); // first render picks up the page's default inputs and updates live on any change
  }

  /* auto-wire on include: the page carries the script reference and the build may also
   * inject it at the end of <body> on the route — wire() is idempotent, so either way
   * the tool binds exactly once. Until the page lands, wire() is a silent no-op. */
  if (typeof document !== 'undefined') {
    const boot = function () { wire(document); };
    document.readyState === 'loading'
      ? document.addEventListener('DOMContentLoaded', boot)
      : boot();
  }

  return { NETWORKS, TYPICAL, PROCESSORS, INTL_SURCHARGE_PP, INTL_SOURCE, calc, resolveRate, sourceFor, sourceHtml, toCents, fmt, fmtPct, wire };
});
