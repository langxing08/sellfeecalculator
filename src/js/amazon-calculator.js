/* SellFee Calculator — Amazon seller fee calculator (page script, standalone)
 * Page: /amazon-fee-calculator/ · root [data-amazon-calc], inputs [data-in], toggle [data-check="refmin"].
 * Why standalone instead of window.FeeEngine: Amazon is not yet a namespace in the
 * versioned fee library (feerates v2026.11.5 carries no platforms.amazon), so this
 * page models Amazon's published fee STRUCTURE with rate-bearing numbers kept as
 * user-editable inputs (fulfillment and storage change annually by design).
 * Math contract identical to engine.js: integer cents, half-up PER FEE LINE, lines
 * summed; marginal tiers where Amazon specifies portions ("8% on the first $100"),
 * hard branch where it specifies the total price (beauty ≤ $10).
 * Monthly comparison: per-unit referral + FBA + storage × units/month, standard
 * season (Jan–Sep) vs Q4 peak (Oct–Dec) storage columns.
 */
(function () {
  'use strict';
  const root = document.querySelector('[data-amazon-calc]');
  if (!root) return;

  const toC = (d) => Math.round(Number(d) * 100 + Number.EPSILON);
  const hu = (c) => Math.floor(c + 0.5);
  const fmt = (cents) => (cents < 0 ? '-$' : '$')
    + (Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pct = (r) => (r * 100).toFixed(r * 100 % 1 ? 2 : 1).replace(/\.0$/, '').replace(/(\.\d)0$/, '$1') + '%';

  /* category referral structures — tiers [capDollars|null, rate]; kind:
   * marginal (portion-based, Amazon "portion" wording) | branch (total-price fork) | custom */
  const CATS = {
    most: { label: 'Most categories', kind: 'marginal', tiers: [[null, 0.15]] },
    apparel: { label: 'Clothing & accessories', kind: 'marginal', tiers: [[15, 0.05], [20, 0.1], [null, 0.17]], note: 'marginal: 5% to $15.00, 10% $15.01–$20.00, 17% above' },
    beauty: { label: 'Beauty & personal care', kind: 'branch', tiers: [[10, 0.08], [null, 0.15]], note: '8% when the total price is $10.00 or less, 15% above — hard branch, not marginal' },
    electronics: { label: 'Camera, cell phones & consumer electronics', kind: 'marginal', tiers: [[100, 0.08], [null, 0.15]], note: 'marginal: 8% on the first $100.00, 15% on the portion above' },
    jewelry: { label: 'Jewelry', kind: 'marginal', tiers: [[null, 0.2]] },
    custom: { label: 'Custom rate', kind: 'custom' },
  };

  function tierFee(cents, tiers) {
    let prev = 0, fee = 0;
    for (const t of tiers) {
      const capC = t[0] === null ? Infinity : toC(t[0]);
      const portion = Math.max(0, Math.min(cents, capC) - prev);
      fee += hu(portion * t[1]);
      prev = capC;
      if (cents <= capC) break;
    }
    return fee;
  }
  function tierRate(tiers, cents) {
    for (const t of tiers) { if (t[0] === null || cents <= toC(t[0])) return t[1]; }
    return tiers[tiers.length - 1][1];
  }
  function tierNote(tiers, cents) {
    const t = tiers.find((x) => x[0] !== null && cents <= toC(x[0]));
    return t ? ' (≤ ' + fmt(toC(t[0])) + ' tier)' : '';
  }
  function refFee(cat, cents, customRate) {
    if (cat.kind === 'custom') return hu(cents * customRate);
    if (cat.kind === 'branch') return hu(cents * (cents <= toC(cat.tiers[0][0]) ? cat.tiers[0][1] : cat.tiers[1][1]));
    return tierFee(cents, cat.tiers);
  }
  function refRate(cat, cents, customRate) {
    if (cat.kind === 'custom') return customRate;
    if (cat.kind === 'branch') return cents <= toC(cat.tiers[0][0]) ? cat.tiers[0][1] : cat.tiers[1][1];
    return tierRate(cat.tiers, cents);
  }

  /* IME-safe: plain text inputs, never rewrite el.value while typing */
  function numVal(key) {
    const el = root.querySelector('[data-in="' + key + '"]');
    if (!el) return 0;
    const v = parseFloat(String(el.value).replace(/[^0-9.]/g, ''));
    return isFinite(v) && v > 0 ? v : 0;
  }
  function checked(sel) {
    const el = root.querySelector(sel);
    return !!(el && el.checked);
  }

  const tbody = root.querySelector('[data-lines]');
  const netVal = root.querySelector('[data-net]');
  const headLabel = root.querySelector('[data-result-head]');
  const monthlyBody = root.querySelector('[data-monthly-body]');
  const monthlyUnits = root.querySelector('[data-monthly-units]');
  const SRC = '<span class="srcline">— <a href="https://sell.amazon.com/pricing" target="_blank" rel="noopener">Amazon: selling fees &amp; FBA fee schedule (official)</a><span class="chip-verify">checked 2026-12-08 ↗</span></span>';

  let debounceT = null, firstRender = true;

  function recalc() {
    clearTimeout(debounceT);
    debounceT = setTimeout(function () {
      const price = toC(numVal('price'));
      const catSel = root.querySelector('[data-in="category"]');
      const catKey = catSel && CATS[catSel.value] ? catSel.value : 'most';
      const cat = CATS[catKey];
      const customRate = Math.min(0.99, Math.max(0, numVal('refcustom') / 100));
      const rate = refRate(cat, price, customRate);
      const rateLabel = pct(rate)
        + (cat.kind === 'marginal' ? tierNote(cat.tiers, price) : '')
        + (cat.kind === 'custom' ? ' (custom)' : '');
      const lines = [{
        label: 'Referral fee — ' + cat.label + ' ' + rateLabel + (cat.note ? ' <span class="note">' + cat.note + '</span>' : ''),
        amount: refFee(cat, price, customRate),
      }];
      if (checked('[data-check="refmin"]') && price > 0 && lines[0].amount > 0 && lines[0].amount < 30) {
        lines.push({ label: 'Referral fee minimum top-up (to $0.30 per item)', amount: 30 - lines[0].amount });
      }
      const fba = toC(numVal('fba'));
      lines.push({ label: 'FBA fulfillment fee per unit (your size/weight tier — editable)', amount: fba });
      const feesTotal = lines.reduce((a, l) => a + l.amount, 0);
      const net = price - feesTotal;
      const cost = toC(numVal('cost'));
      const std = toC(numVal('storageStd'));
      const peak = toC(numVal('storagePeak'));
      const units = Math.max(0, Math.round(numVal('units')));

      if (tbody) {
        tbody.innerHTML = lines.map(function (l) {
          return '<tr><td class="c-name">' + l.label + SRC + '</td><td class="c-amt fee-amt">−' + fmt(l.amount) + '</td></tr>';
        }).join('')
          + '<tr class="fee-total"><td class="c-name fee-total-lbl">Fees total per unit</td><td class="c-amt fee-total-amt">−' + fmt(feesTotal) + '</td></tr>';
      }
      if (netVal) {
        netVal.innerHTML = fmt(net) + ' <small>of ' + fmt(price) + '</small>'
          + (cost > 0 ? '<small style="display:block">profit after item cost: ' + fmt(net - cost) + '/unit</small>' : '');
      }

      const mStd = feesTotal * units + std * units;   // integer cents × N — exact, no extra rounding
      const mPeak = feesTotal * units + peak * units;
      const rev = price * units;
      if (monthlyUnits) monthlyUnits.textContent = String(units);
      if (monthlyBody) {
        const row = (label, a, b) => '<tr><td>' + label + '</td><td class="num">' + fmt(a) + '</td><td class="num">' + fmt(b) + '</td></tr>';
        monthlyBody.innerHTML =
          row('Storage per unit', std, peak)
          + row('Amazon fees per unit (referral + FBA + storage)', feesTotal + std, feesTotal + peak)
          + row('Total Amazon fees / month (' + units + ' units)', mStd, mPeak)
          + row('Payout before item cost / month', rev - mStd, rev - mPeak)
          + row('Profit after item cost / month', rev - mStd - cost * units, rev - mPeak - cost * units);
      }
      if (headLabel) headLabel.textContent = 'Results — ' + cat.label + ', ' + fmt(price);
      root.dataset.lastResult = JSON.stringify({
        referral: lines[0].amount, fba: fba, feesPerUnit: feesTotal, netPerUnit: net,
        monthlyFeesStd: mStd, monthlyFeesPeak: mPeak, units: units,
      });
      if (firstRender && price > 0) {
        firstRender = false;
        if (typeof window.sfcTrack === 'function') window.sfcTrack('calc_completed', { calculator: 'amazon_fee' });
      }
    }, 120);
  }

  Array.prototype.forEach.call(root.querySelectorAll('[data-in]'), function (el) {
    el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', recalc);
  });
  Array.prototype.forEach.call(root.querySelectorAll('[data-check]'), function (el) {
    el.addEventListener('change', recalc);
  });
  recalc();
})();
