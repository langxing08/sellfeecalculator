/* SellFee Calculator — Amazon seller fee calculator (page-local engine)
 * 每日增长 2026-12-08: /amazon-fee-calculator/. Amazon US is NOT yet a namespace in the
 * versioned feerates library (v2026.11.5 covers 12 marketplace/store platforms; the
 * amazon capture is pending), so rate constants here are page-level with explicit check
 * dates (sell.amazon.com official pages, checked 2026-12-08), and the two volatile FBA
 * costs (fulfillment per unit, monthly storage) are user inputs by design — a stale
 * constant can never silently misprice an ASIN.
 * Math follows the engine.js canonical contract (moshu-contract-v1 §3.2):
 *   integer cents, half-up PER FEE LINE, lines then summed;
 *   net = price + buyer shipping − seller fees (buyer tax is pass-through, never modeled).
 * Amazon-specific semantics encoded here (official pricing pages):
 *   - referral base = total sales price = item price + shipping charged to the buyer
 *   - $0.30 minimum referral fee per item (floor applies when the % fee lands below it)
 *   - grocery ≤ $15.00 / beauty & health ≤ $10.00 carve-outs are CLIFFS on the total
 *     sales price (the whole item reprices) — NOT marginal tiers like eBay
 *   - FBA storage: $0.78/cu ft Jan–Sep, $2.40/cu ft Oct–Dec (US standard-size);
 *     the Q4 comparison column derives the user's storage input at the Q4 rate
 * Not modeled (disclosed on the page): aged-inventory surcharges, inbound placement,
 * low-inventory-level fee, returns processing, removal/disposal, PPC ads.
 * UMD: browser (window.AmazonCalc + auto-wire on [data-amazon-calculator]) + node:test.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AmazonCalc = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* engine.js-canonical money helpers (integer cents, half-up per fee line) */
  const toCents = (d) => Math.round(Number(d) * 100 + Number.EPSILON);
  const hu = (c) => Math.floor(c + 0.5);
  const fmt = (cents) => (cents < 0 ? '-$' : '$') + (Math.abs(cents) / 100).toFixed(2);
  const pct = (x) => (x * 100).toFixed(x * 100 % 1 ? 2 : 1).replace(/\.0$/, '').replace(/(\.\d)0$/, '$1') + '%';

  /* page-level rate constants — checked 2026-12-08 against the official pages */
  const SOURCES = {
    referral: { url: 'https://sell.amazon.com/pricing', label: 'Amazon: selling fees (official)', verifiedAt: '2026-12-08' },
    fba: { url: 'https://sell.amazon.com/fulfillment-by-amazon', label: 'Amazon: Fulfillment by Amazon (official)', verifiedAt: '2026-12-08' },
  };
  const MIN_REFERRAL_CENTS = 30; // $0.30 minimum referral fee, per item
  const STORAGE_JAN_SEP = 0.78;  // USD per cubic foot, January–September
  const STORAGE_OCT_DEC = 2.40;  // USD per cubic foot, October–December

  /* load-bearing rows of the official ~40-row referral table. `cliff` rows reprice the
   * WHOLE item at the threshold (Amazon semantics) — deliberately not marginal tiers. */
  const CATEGORIES = {
    most: { label: 'most categories', rate: 0.15 },
    electronics: { label: 'electronics', rate: 0.08 },
    grocery: { label: 'Grocery & Gourmet', cliff: 15, below: 0.08, atOrAbove: 0.15 },
    health_beauty: { label: 'Beauty / Health & Personal Care', cliff: 10, below: 0.08, atOrAbove: 0.15 },
  };

  function resolveRate(catKey, baseCents, customRate) {
    if (catKey === 'custom') return customRate > 0 && customRate < 100 ? customRate / 100 : 0;
    const C = CATEGORIES[catKey] || CATEGORIES.most;
    if (C.cliff !== undefined) return baseCents < toCents(C.cliff) ? C.below : C.atOrAbove;
    return C.rate;
  }

  /* monthly comparison: the same unit economics through a typical month (Jan–Sep
   * storage) and a Q4 month (Oct–Dec storage), plus the 12-month roll-up
   * (9 normal months + 3 Q4 months). Q4 storage derives from the user's own
   * Jan–Sep storage input at the published per-cu-ft rates — no second input. */
  function monthlyTable(o) {
    const q4Storage = o.storageMonthly > 0 ? Math.round(o.storageMonthly * STORAGE_OCT_DEC / STORAGE_JAN_SEP) : 0;
    const revenue = o.units * o.base;
    const feesM = o.units * o.referral + o.units * o.fba;
    const typical = { storage: o.storageMonthly, fees: feesM + o.storageMonthly, net: revenue - feesM - o.storageMonthly };
    const q4 = { storage: q4Storage, fees: feesM + q4Storage, net: revenue - feesM - q4Storage };
    const storageYear = 9 * o.storageMonthly + 3 * q4Storage;
    const feesYear = 12 * feesM + storageYear;
    const year = { storage: storageYear, fees: feesYear, net: 12 * revenue - feesYear };
    return { units: o.units, revenue: revenue, typical: typical, q4: q4, year: year };
  }

  /* pure per-order calculation — result shape mirrors engine.js calculators */
  function calcOrder(inp) {
    const price = toCents(inp.price || 0);
    const shipping = toCents(inp.shipping || 0);
    const base = price + shipping; // referral base = total sales price
    const catKey = (inp.category === 'custom' || CATEGORIES[inp.category]) ? inp.category : 'most';
    const catLabel = catKey === 'custom' ? 'custom rate' : (CATEGORIES[catKey] || CATEGORIES.most).label;
    const rate = resolveRate(catKey, base, Number(inp.customRate));
    const rawRef = rate > 0 ? hu(base * rate) : 0;
    const referral = base > 0 && rate > 0 ? Math.max(rawRef, MIN_REFERRAL_CENTS) : 0;
    const minApplied = base > 0 && rate > 0 && rawRef < MIN_REFERRAL_CENTS;
    const fba = toCents(inp.fba || 0);
    const units = Math.max(0, Math.round(Number(inp.units) || 0));
    const storageMonthly = toCents(inp.storage || 0);
    const storagePerUnit = units > 0 ? Math.round(storageMonthly / units) : 0;
    const lines = [];
    if (base > 0 && rate > 0) {
      lines.push({
        label: 'Referral fee — ' + pct(rate) + ' (' + catLabel + ')' + (minApplied ? ' — $0.30 minimum applied' : ''),
        amount: referral,
        note: 'base: total sales price (item price + buyer shipping)',
        source: SOURCES.referral,
      });
    }
    if (fba > 0) {
      lines.push({ label: 'FBA fulfillment fee (per unit)', amount: fba, note: 'size-tiered — set your exact fee from Seller Central Fee Preview', source: SOURCES.fba });
    }
    if (storageMonthly > 0) {
      lines.push({ label: 'FBA storage (' + fmt(storageMonthly) + '/mo ÷ ' + units + ' units)', amount: storagePerUnit, note: 'per unit-month at the Jan–Sep rate; Oct–Dec bills $2.40/cu ft', source: SOURCES.fba });
    }
    const feesTotal = lines.reduce((a, l) => a + l.amount, 0);
    return {
      lines: lines, feesTotal: feesTotal, orderTotal: base, netProceeds: base - feesTotal,
      catKey: catKey, catLabel: catLabel, rate: rate, referral: referral, fba: fba,
      units: units, storageMonthly: storageMonthly,
      monthly: monthlyTable({ base: base, referral: referral, fba: fba, units: units, storageMonthly: storageMonthly }),
    };
  }

  /* ---------- DOM wiring (mirrors src/js/calculator.js patterns: debounced
   * recalc, IME-safe text inputs, fee-lines table, analytics on first render) ---------- */
  function wire() {
    const el0 = document.querySelector('[data-amazon-calculator]');
    if (!el0) return;
    const q = (sel) => el0.querySelector(sel);
    const els = {
      price: q('[data-am="price"]'),
      shipping: q('[data-am="shipping"]'),
      cat: q('[data-am="category"]'),
      rate: q('[data-am="rate"]'),
      fba: q('[data-am="fba"]'),
      storage: q('[data-am="storage"]'),
      units: q('[data-am="units"]'),
    };
    if (!els.price) return;
    const tbody = q('.fee-lines tbody');
    const headLabel = q('[data-result-head]');
    const netVal = q('.net-row .val');
    const monthBody = q('[data-am-monthly] tbody');
    const esc = window.sfcEsc || function (s) {
      return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    };
    const numVal = (el) => {
      if (!el) return 0;
      const n = parseFloat(String(el.value).replace(/[^0-9.]/g, ''));
      return isNaN(n) ? 0 : n;
    };

    let debounceT = null, firstRender = true;

    function recalc() {
      const r = calcOrder({
        price: numVal(els.price),
        shipping: numVal(els.shipping),
        category: els.cat ? els.cat.value : 'most',
        customRate: numVal(els.rate),
        fba: numVal(els.fba),
        storage: numVal(els.storage),
        units: numVal(els.units),
      });
      if (tbody) {
        tbody.innerHTML = r.lines.map(function (l) {
          const src = l.source
            ? '<span class="srcline">— <a href="' + l.source.url + '" target="_blank" rel="noopener">' + esc(l.source.label) + '</a><span class="chip-verify">Checked ' + l.source.verifiedAt + ' ↗</span>'
              + (l.note ? ' <span class="note">' + esc(l.note) + '</span>' : '') + '</span>'
            : '';
          return '<tr><td class="c-name">' + esc(l.label) + src + '</td><td class="c-amt fee-amt">−' + fmt(l.amount) + '</td></tr>';
        }).join('')
          + '<tr class="fee-total"><td class="c-name fee-total-lbl">Fees total</td><td class="c-amt fee-total-amt">−' + fmt(r.feesTotal) + '</td></tr>';
      }
      if (headLabel) headLabel.textContent = 'Results — ' + r.catLabel + ', ' + fmt(r.orderTotal);
      if (netVal) {
        netVal.innerHTML = fmt(r.netProceeds);
        const small = document.createElement('small');
        small.textContent = ' of ' + fmt(r.orderTotal);
        netVal.appendChild(small);
      }
      if (monthBody) {
        const m = r.monthly;
        const row = (l, a, b, c) => '<tr><td>' + l + '</td><td>' + fmt(a) + '</td><td>' + fmt(b) + '</td><td>' + fmt(c) + '</td></tr>';
        monthBody.innerHTML =
          '<tr><td>Units sold</td><td>' + m.units + '</td><td>' + m.units + '</td><td>' + (m.units * 12) + '</td></tr>'
          + row('Referral fees', m.units * r.referral, m.units * r.referral, 12 * m.units * r.referral)
          + row('FBA fulfillment', m.units * r.fba, m.units * r.fba, 12 * m.units * r.fba)
          + row('FBA storage', m.typical.storage, m.q4.storage, m.year.storage)
          + '<tr><td><strong>Total fees</strong></td><td><strong>−' + fmt(m.typical.fees) + '</strong></td><td><strong>−' + fmt(m.q4.fees) + '</strong></td><td><strong>−' + fmt(m.year.fees) + '</strong></td></tr>'
          + '<tr><td><strong>Net payout</strong></td><td><strong>' + fmt(m.typical.net) + '</strong></td><td><strong>' + fmt(m.q4.net) + '</strong></td><td><strong>' + fmt(m.year.net) + '</strong></td></tr>';
      }
      el0.dataset.lastResult = JSON.stringify({ feesTotal: r.feesTotal, netProceeds: r.netProceeds, orderTotal: r.orderTotal });
      if (firstRender && r.orderTotal > 0) {
        firstRender = false;
        if (window.sfcTrack) window.sfcTrack('calc_completed', { calculator: 'amazon', category: r.catKey });
      }
    }

    if (els.cat) els.cat.addEventListener('change', function () {
      const C = CATEGORIES[els.cat.value];
      if (C && els.rate) {
        const pcVal = C.cliff !== undefined ? C.atOrAbove : C.rate;
        els.rate.value = String(Math.round(pcVal * 10000) / 100).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
      }
      recalc();
    });
    ['price', 'shipping', 'rate', 'fba', 'storage', 'units'].forEach(function (k) {
      if (els[k]) els[k].addEventListener('input', function () {
        clearTimeout(debounceT);
        debounceT = setTimeout(recalc, 120);
      });
    });
    recalc();
  }

  if (typeof document !== 'undefined') wire();

  return {
    toCents: toCents, hu: hu, fmt: fmt, pct: pct,
    SOURCES: SOURCES, MIN_REFERRAL_CENTS: MIN_REFERRAL_CENTS,
    STORAGE_JAN_SEP: STORAGE_JAN_SEP, STORAGE_OCT_DEC: STORAGE_OCT_DEC,
    CATEGORIES: CATEGORIES, resolveRate: resolveRate,
    calcOrder: calcOrder, monthlyTable: monthlyTable,
  };
});
