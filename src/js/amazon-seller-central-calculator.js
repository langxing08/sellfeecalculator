/* SellFee Calculator — Amazon Seller Central fee calculator page module
 * (strat-2026-12-14-e3cbad19 · /amazon-seller-central-fee-calculator/)
 *
 * Why a dedicated module: this page answers one question — after the Seller
 * Central deductions, what does ONE item actually pay the seller? The tool
 * prices a single item: referral fee on the total sales price, the
 * selling-plan subscription spread across a month of sales, and the plan's
 * flat per-item charge, then shows the take-home for the item.
 *
 * Math mirrors the engine.js canonical contract (moshu-contract-v1 §3.2):
 *   integer cents, half-up PER FEE LINE, lines then summed;
 *   net = item price + shipping charged to the buyer − seller fees
 *   (sales tax Amazon collects is buyer pass-through, never modelled).
 *
 * Rate sourcing — no money value is hard-coded in this file:
 *   - referral rates, the configured default tier and the per-item minimum
 *     render from window.__FEES__.platforms.amazon_fba.referral_fee
 *     (feerates v2026.11.5 — the only recorded Amazon namespace; it anchors
 *     the same official sell.amazon.com selling-fee schedule), each fee line
 *     carrying its source.official_url + verified_date chip.
 *   - feerates v2026.11.5 records NO selling-plan monthly fee and NO per-item
 *     fee rule. Hard-coding them would break the no-hardcoded-rates gate and
 *     could silently go stale, so — same design as amazon-calculator.js's
 *     volatile FBA costs — plan rent and the per-item fee are USER INPUTS
 *     (what Seller Central actually bills that seller).
 *   - unknown category keys (typed, deep-linked, or the "Other / not listed"
 *     option) fall back to the configured default tier and the page shows an
 *     explicit notice with the applied rate and its verified date.
 *
 * Mount contract (page container from the seller-central page-copy task):
 *   root [data-sc-calc] — also accepted: [data-seller-central-calc],
 *   [data-amazon-sc-calc], [data-seller-central-calculator]; a bare container
 *   gets the whole tool built inside it using existing site.css classes only
 *   (no CSS changes). Inputs are used as-is when the page provides them:
 *   [data-sc-in="price"|"shipping"|"category"|"monthly-fee"|"units-month"|"per-item-fee"];
 *   outputs: .fee-lines tbody, [data-result-head], .net-row .val,
 *   [data-sc-notice], optional [data-sc-rates-meta].
 * Page bootstrap contract mirrors amazon-fba.js: window.FeeEngine +
 * window.__FEES__ already on the page (calc:true route); sfcTrack
 * ('calc_completed') on the first successful render; zero network calls —
 * every number stays in the browser.
 * UMD: browser (window.SellerCentralCalc + auto-wire) + node:test.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SellerCentralCalc = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* engine.js-canonical money helpers (integer cents, half-up per fee line) */
  const toCents = (d) => Math.round(Number(d) * 100 + Number.EPSILON);
  const hu = (c) => Math.floor(c + 0.5);
  const fmt = (cents) => (cents < 0 ? '-$' : '$') + (Math.abs(cents) / 100).toFixed(2);
  const pct = (x) => (x * 100).toFixed(x * 100 % 1 ? 2 : 1).replace(/\.0$/, '').replace(/(\.\d)0$/, '$1') + '%';

  /* Quantity modeling default ONLY (items per month used to spread the plan
   * rent) — not a fee rate; mirrors the engine's Shopify ordersPerMonth || 30. */
  const DEFAULT_UNITS_MONTH = 30;

  function defaultCatKey(cats) {
    const keys = Object.keys(cats || {});
    for (let i = 0; i < keys.length; i++) {
      if (cats[keys[i]] && cats[keys[i]].default) return keys[i];
    }
    return keys.length ? keys[0] : null;
  }

  /* engine.js src() shape: {url,label,verifiedAt} for the fee-line source chip */
  function srcOf(s) {
    s = s || {};
    return {
      url: s.official_url || '',
      label: 'Amazon: selling on Amazon fee schedule (official)',
      verifiedAt: s.verified_date || '',
    };
  }

  /* pure per-item calculation — result shape mirrors engine.js calculators */
  function calcSellerCentral(FEES, inp) {
    inp = inp || {};
    const P = FEES && FEES.platforms && (FEES.platforms.amazon_fba || FEES.platforms['amazon-fba']);
    if (!P || !P.referral_fee) {
      throw new Error('seller_central: platforms.amazon_fba.referral_fee missing — the feerates data on this page does not carry the Amazon selling-fee schedule');
    }
    const RF = P.referral_fee;
    const cats = RF.categories || {};

    const price = toCents(inp.price || 0);
    const shipping = toCents(inp.shipping || 0);
    const base = price + shipping; // referral base: total sales price (Amazon-collected tax excluded)

    /* category resolution: unknown key → configured default tier (+ explicit notice flag) */
    const requested = inp.category === undefined || inp.category === null ? '' : String(inp.category);
    let catKey = requested && cats[requested] ? requested : null;
    const unknownCategory = !!requested && !catKey;
    if (!catKey) catKey = defaultCatKey(cats);
    const C = catKey ? cats[catKey] : null;
    const rate = C && typeof C.rate === 'number'
      ? C.rate
      : (typeof RF.default_rate === 'number' ? RF.default_rate : 0);
    const catLabel = C ? (C.label || catKey) : 'default tier';

    const units = Math.max(1, Math.round(Number(inp.units) || 1)); // items in this order; the page prices one
    const rawRef = rate > 0 ? hu(base * rate) : 0;
    const minEach = toCents(RF.minimum_fee || 0);
    const minTotal = minEach * units;
    const referral = base > 0 && rate > 0 ? Math.max(rawRef, minTotal) : 0;
    const minApplied = base > 0 && rate > 0 && rawRef < minTotal;

    /* plan rent: the seller's own monthly subscription, spread across a month of sales */
    const monthlyFee = toCents(inp.monthlyFee || 0);
    const unitsMonth = Math.max(1, Math.round(Number(inp.unitsMonth) || DEFAULT_UNITS_MONTH));
    const rentPerUnit = monthlyFee > 0 ? hu(monthlyFee / unitsMonth) : 0;

    /* per-item fee: the flat per-unit charge the selling plan bills (0 when none) */
    const perItem = toCents(inp.perItemFee || 0);
    const perItemTotal = perItem * units;

    const lines = [];
    if (base > 0 && rate > 0) {
      lines.push({
        key: 'referral',
        label: 'Referral fee — ' + catLabel + ' ' + pct(rate) + (minApplied ? ' — ' + fmt(minEach) + '/item minimum applied' : ''),
        amount: referral,
        note: 'base: item price + shipping you charge the buyer',
        source: srcOf(C && C.source ? C.source : RF.source),
      });
    }
    if (base > 0) {
      lines.push({
        key: 'plan_rent',
        label: monthlyFee > 0
          ? 'Plan rent — ' + fmt(monthlyFee) + '/month ÷ ' + unitsMonth + ' items'
          : 'Plan rent (per item)',
        amount: rentPerUnit,
        note: monthlyFee > 0
          ? 'your selling-plan subscription, spread across one month of sales'
          : 'no plan fee entered yet — add the amount Seller Central bills you to price it in',
      });
    }
    if (base > 0) {
      lines.push({
        key: 'per_item',
        label: 'Per-item fee' + (units > 1 ? ' × ' + units : ''),
        amount: perItemTotal,
        note: perItem > 0
          ? 'the flat per-unit charge your selling plan bills on each item sold'
          : 'no per-item fee entered yet — leave it out if your plan charges none',
      });
    }

    const feesTotal = lines.reduce((a, l) => a + l.amount, 0);
    return {
      lines, feesTotal, orderTotal: base, netProceeds: base - feesTotal,
      catKey, catLabel, rate, referral,
      minEach, minApplied, units, monthlyFee, unitsMonth, rentPerUnit, perItem, perItemTotal,
      unknownCategory, requestedCategory: requested,
      defaultSource: (C && C.source) || RF.source || null,
    };
  }

  /* ---------- DOM wiring (amazon-fba.js / amazon-calculator.js conventions:
   * debounced recalc, IME-safe text inputs, fee-lines table with per-line
   * official sources, analytics on first render. Mounts into the page
   * container; a bare container gets the whole tool built inside it from
   * existing site.css classes.) ---------- */
  function wire() {
    if (typeof window.FeeEngine === 'undefined') return; // no engine bootstrap — keep the static page
    const FEES = window.__FEES__;
    const P = FEES && FEES.platforms && (FEES.platforms.amazon_fba || FEES.platforms['amazon-fba']);
    if (!P || !P.referral_fee) return; // no recorded Amazon rate data — keep the static page

    const rootEl = document.querySelector(
      '[data-sc-calc],[data-seller-central-calc],[data-amazon-sc-calc],[data-seller-central-calculator]'
    );
    let scope = rootEl;
    if (!scope) {
      const stray = document.querySelector('[data-sc-in]');
      scope = stray ? (stray.closest('.calc-card,.card,section') || stray.parentElement) : null;
    }
    if (!scope) return;

    const esc = typeof window.sfcEsc === 'function' ? window.sfcEsc : function (s) {
      return String(s).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    };
    const money = function (el) {
      if (!el) return 0;
      const v = parseFloat(String(el.value).replace(/[^0-9.]/g, ''));
      return isFinite(v) && v > 0 ? v : 0;
    };
    const numval = function (el) {
      if (!el) return 0;
      const v = parseFloat(String(el.value).replace(/[^0-9.]/g, ''));
      return isFinite(v) ? v : 0;
    };

    const cats = (P.referral_fee && P.referral_fee.categories) || {};

    /* build the whole tool inside a bare container (no page-provided inputs) */
    const buildTool = function () {
      const dflt = defaultCatKey(cats);
      const opts = Object.keys(cats).map(function (k) {
        const c = cats[k];
        return '<option value="' + esc(k) + '"' + (k === dflt ? ' selected' : '') + '>'
          + esc(c.label || k) + ' — ' + pct(c.rate) + '</option>';
      });
      opts.push('<option value="__other">Other / not listed — priced at the default tier</option>');
      const wrap = document.createElement('div');
      wrap.className = 'calc-card';
      wrap.innerHTML =
        '<div class="calc-grid">'
        + '<div class="field"><label for="sc-price">Item price <span class="hint">USD</span></label>'
        + '<input class="inp" id="sc-price" type="text" inputmode="decimal" autocomplete="off" data-sc-in="price" placeholder="25.00"></div>'
        + '<div class="field"><label for="sc-shipping">Shipping you charge the buyer <span class="hint">optional</span></label>'
        + '<input class="inp" id="sc-shipping" type="text" inputmode="decimal" autocomplete="off" data-sc-in="shipping" placeholder="0.00"></div>'
        + '<div class="field span2"><label for="sc-category">Product category</label>'
        + '<select class="inp" id="sc-category" data-sc-in="category">' + opts.join('') + '</select></div>'
        + '<div class="field"><label for="sc-monthly">Your monthly plan fee <span class="hint">optional</span></label>'
        + '<input class="inp" id="sc-monthly" type="text" inputmode="decimal" autocomplete="off" data-sc-in="monthly-fee" placeholder="0.00"></div>'
        + '<div class="field"><label for="sc-upm">Items you sell per month</label>'
        + '<input class="inp" id="sc-upm" type="text" inputmode="numeric" autocomplete="off" data-sc-in="units-month" placeholder="30"></div>'
        + '<div class="field span2"><label for="sc-peritem">Per-item fee your plan charges <span class="hint">optional</span></label>'
        + '<input class="inp" id="sc-peritem" type="text" inputmode="decimal" autocomplete="off" data-sc-in="per-item-fee" placeholder="0.00"></div>'
        + '</div>'
        + '<div class="result-card">'
        + '<div class="result-head"><span data-result-head>Results</span><span class="chip-verify" data-sc-rates-meta></span></div>'
        + '<table class="fee-lines"><thead><tr><th>Fee line</th><th style="width:96px">Amount</th></tr></thead><tbody></tbody></table>'
        + '<div class="net-row"><span class="lbl">Take-home for the item</span><span class="val">$0.00</span></div>'
        + '</div>'
        + '<p class="errline" data-sc-notice hidden></p>';
      scope.appendChild(wrap);
    };

    if (!scope.querySelector('[data-sc-in="price"]')) buildTool();

    const priceEl = scope.querySelector('[data-sc-in="price"]');
    const shipEl = scope.querySelector('[data-sc-in="shipping"]');
    const catEl = scope.querySelector('[data-sc-in="category"]');
    const monthEl = scope.querySelector('[data-sc-in="monthly-fee"]');
    const upmEl = scope.querySelector('[data-sc-in="units-month"]');
    const perEl = scope.querySelector('[data-sc-in="per-item-fee"]');
    if (!priceEl) return; // container without a usable price field — do not half-mount

    const tbody = scope.querySelector('.fee-lines tbody');
    const headLabel = scope.querySelector('[data-result-head]');
    const netVal = scope.querySelector('.net-row .val');
    const metaEl = scope.querySelector('[data-sc-rates-meta]');
    if (metaEl) metaEl.textContent = 'fee data ' + String((FEES && FEES.schema_version) || '') + ' · verified ' + String(P.verified_date || '');
    let noticeEl = scope.querySelector('[data-sc-notice]');
    if (!noticeEl) {
      noticeEl = document.createElement('p');
      noticeEl.className = 'errline';
      noticeEl.setAttribute('data-sc-notice', '');
      noticeEl.hidden = true;
      scope.appendChild(noticeEl);
    }

    function lineHtml(l) {
      const s = l.source || {};
      const src = s.url
        ? '<span class="srcline">— <a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.label || 'official source') + '</a><span class="chip-verify">Verified ' + esc(s.verifiedAt || '') + ' ↗</span></span>'
        : '';
      return '<tr><td class="c-name">' + esc(l.label) + (l.note ? ' <span class="note">' + esc(l.note) + '</span>' : '') + src + '</td>'
        + '<td class="c-amt fee-amt">−' + fmt(l.amount) + '</td></tr>';
    }

    let debounceT = null, firstRender = true;
    function recalc() {
      let r;
      try {
        r = calcSellerCentral(FEES, {
          price: money(priceEl),
          shipping: money(shipEl),
          category: catEl ? String(catEl.value || '') : '',
          monthlyFee: money(monthEl),
          unitsMonth: numval(upmEl),
          perItemFee: money(perEl),
        });
      } catch (e) {
        if (noticeEl) { noticeEl.hidden = false; noticeEl.textContent = 'This cannot be computed right now — the fee data on this page is incomplete.'; }
        return;
      }
      if (noticeEl) {
        if (r.unknownCategory && r.orderTotal > 0) {
          const shown = r.requestedCategory === '__other' ? 'Other / not listed' : r.requestedCategory;
          const vdate = (r.defaultSource && r.defaultSource.verified_date) || String(P.verified_date || '');
          noticeEl.hidden = false;
          noticeEl.textContent = '"' + shown + '" is not in the recorded Amazon category schedule — priced at the configured default tier (' + r.catLabel + ', ' + pct(r.rate) + '), verified ' + vdate + '.';
        } else {
          noticeEl.hidden = true;
          noticeEl.textContent = '';
        }
      }
      if (tbody) {
        tbody.innerHTML = r.lines.length
          ? r.lines.map(lineHtml).join('')
            + '<tr class="fee-total"><td class="c-name fee-total-lbl">Fees total</td><td class="c-amt fee-total-amt">−' + fmt(r.feesTotal) + '</td></tr>'
          : '<tr><td class="c-name"><span class="note">Enter a sale price to see the per-item fee breakdown.</span></td><td class="c-amt"></td></tr>';
      }
      if (headLabel) headLabel.textContent = 'One item — ' + r.catLabel + ', sale ' + fmt(r.orderTotal);
      if (netVal) netVal.innerHTML = fmt(r.netProceeds) + ' <small>of ' + fmt(r.orderTotal) + '</small>';
      scope.dataset.lastResult = JSON.stringify({ feesTotal: r.feesTotal, netProceeds: r.netProceeds, orderTotal: r.orderTotal, category: r.catKey });
      if (firstRender && r.orderTotal > 0) {
        firstRender = false;
        if (window.sfcTrack) window.sfcTrack('calc_completed', { calculator: 'amazon_seller_central', category: String(r.catKey || 'default') });
      }
    }

    Array.prototype.forEach.call(scope.querySelectorAll('[data-sc-in]'), function (el) {
      el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', function () {
        if (el.tagName === 'SELECT') recalc();
        else {
          clearTimeout(debounceT);
          debounceT = setTimeout(recalc, 120);
        }
      });
    });
    recalc();
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
    else wire();
  }

  return { toCents, hu, fmt, pct, defaultCatKey, calcSellerCentral, DEFAULT_UNITS_MONTH };
});
