/* SellFee Calculator — Amazon FBA calculator page bootstrap (strat-2026-12-07-935870aa)
 * Dedicated flow for /amazon-fba-fee-calculator/. The generic calculator.js contract
 * can't carry the FBA engine's inputs (unit weight, storage volume, units/month, size
 * tier, storage season, inbound-placement waiver), so this module owns the wiring.
 * Everything else follows the site's standard contracts:
 *   - FeeEngine.calc('amazon_fba', window.__FEES__, inputs) — integer cents, half-up/line
 *   - sfcRenderFeeLines(tbody, result, null) for the itemized result table
 *   - data-lastResult + sfcHistory for save/export (the page mounts [data-fba-calculator],
 *     not [data-calculator], so calculator.js stays inert and there is no [data-history-ui]
 *     — history.js's own save wiring is skipped and this module renders the list itself)
 *   - debounced calc_completed analytics on the first real render
 *   - live eBay/Etsy comparison recomputed from the same price inputs
 */
(function () {
  'use strict';
  if (typeof window.FeeEngine === 'undefined') return;
  const root = document.querySelector('[data-fba-calculator="amazon_fba"]');
  if (!root) return;
  const FEES = window.__FEES__;
  if (!FEES || !FEES.platforms || !FEES.platforms.amazon_fba) return;
  const fmt = window.FeeEngine.fmt;

  const tbody = root.querySelector('[data-afba-lines]');
  const headLabel = root.querySelector('[data-afba-head]');
  const netVal = root.querySelector('[data-afba-net] .val');
  const cmpNote = root.querySelector('[data-cmp-note]');
  const cmpCells = {};
  Array.prototype.forEach.call(root.querySelectorAll('[data-cmp-fees]'), function (el) {
    cmpCells[el.getAttribute('data-cmp-fees')] = { fees: el, keep: null };
  });
  Array.prototype.forEach.call(root.querySelectorAll('[data-cmp-keep]'), function (el) {
    const k = el.getAttribute('data-cmp-keep');
    if (cmpCells[k]) cmpCells[k].keep = el;
  });

  const inputs = {};
  Array.prototype.forEach.call(root.querySelectorAll('[data-in]'), function (el) {
    const key = el.getAttribute('data-in');
    if (el.tagName === 'SELECT') {
      inputs[key] = { get: function () { return el.value; } };
      el.addEventListener('change', recalc);
    } else {
      const m = window.sfcMoney(el, recalc);
      inputs[key] = { get: function () { return m.value; } };
    }
  });
  const checks = {};
  Array.prototype.forEach.call(root.querySelectorAll('[data-check]'), function (el) {
    checks[el.getAttribute('data-check')] = el;
    el.addEventListener('change', recalc);
  });

  function num(k) { return inputs[k] ? Number(inputs[k].get()) || 0 : 0; }
  function sel(k) { return inputs[k] ? inputs[k].get() : null; }

  function engineInputs() {
    return {
      price: num('price'),
      shipping: num('shipping'),
      category: sel('category') || 'most',
      weightLb: num('weightLb'),
      sizeTier: sel('sizeTier') || undefined,
      volumeCuFt: num('volumeCuFt'),
      storageType: sel('storageType') || 'standard',
      unitsPerMonth: num('unitsPerMonth'),
      peakSeason: !!(checks['peak-season'] && checks['peak-season'].checked),
      inboundPlacement: !(checks['split-shipment'] && checks['split-shipment'].checked),
    };
  }

  let debounceT = null, firstRender = true, lastResult = null;
  function recalc() {
    clearTimeout(debounceT);
    debounceT = setTimeout(function () {
      const i = engineInputs();
      let result;
      try { result = FeeEngine.calc('amazon_fba', FEES, i); }
      catch (e) { console.error('[fba-calc]', e); return; }
      lastResult = result;
      if (tbody) window.sfcRenderFeeLines(tbody, result, null);
      if (headLabel) {
        const C = ((FEES.platforms.amazon_fba.referral_fee || {}).categories || {})[i.category] || {};
        headLabel.textContent = 'Results — ' + (C.label || 'Amazon FBA') + ', ' + fmt(result.orderTotal);
      }
      if (netVal) netVal.innerHTML = fmt(result.netProceeds) + ' <small>of ' + fmt(result.orderTotal) + '</small>';
      root.dataset.lastResult = JSON.stringify({ feesTotal: result.feesTotal, netProceeds: result.netProceeds, orderTotal: result.orderTotal });
      renderCompare(result, i);
      if (saveBtn) saveBtn.disabled = !(result.orderTotal > 0);
      if (firstRender && result.orderTotal > 0) {
        firstRender = false;
        if (window.sfcTrack) window.sfcTrack('calc_completed', { calculator: 'amazon_fba', category: String(i.category) });
      }
    }, 120);
  }

  function renderCompare(fba, i) {
    let ebay = null, etsy = null;
    try { ebay = FeeEngine.calc('ebay', FEES, { price: i.price, shipping: i.shipping, category: 'most' }); } catch (e) { /* rates unavailable */ }
    try { etsy = FeeEngine.calc('etsy', FEES, { price: i.price, shipping: i.shipping }); } catch (e) { /* rates unavailable */ }
    const rows = { amazon: fba, ebay: ebay, etsy: etsy };
    Object.keys(cmpCells).forEach(function (k) {
      const r = rows[k];
      if (!r) return;
      cmpCells[k].fees.textContent = '−' + fmt(r.feesTotal);
      if (cmpCells[k].keep) cmpCells[k].keep.textContent = fmt(r.netProceeds);
    });
    if (cmpNote && ebay) {
      const diff = fba.netProceeds - ebay.netProceeds;
      cmpNote.textContent = diff >= 0
        ? 'For this sale FBA keeps ' + fmt(diff) + ' more than eBay — and the FBA figure already pays fulfillment (pick, pack, ship), which an eBay order still needs on top as a shipping label.'
        : 'For this sale FBA keeps ' + fmt(-diff) + ' less than eBay — but the FBA figure already pays fulfillment (pick, pack, ship); an eBay order still buys a shipping label on top of these fees.';
    }
  }

  /* ---- save/export panel (sfcHistory, localStorage only — zero network) ---- */
  const saveBtn = root.querySelector('[data-afba-save]');
  const exportBtn = root.querySelector('[data-afba-export]');
  const clearBtn = root.querySelector('[data-afba-clear]');
  const listEl = root.querySelector('[data-afba-list]');
  const emptyEl = root.querySelector('[data-afba-empty]');

  function renderList() {
    if (!listEl) return;
    const rows = window.sfcHistory ? window.sfcHistory.list() : [];
    if (emptyEl) emptyEl.style.display = rows.length ? 'none' : '';
    listEl.innerHTML = rows.map(function (r) {
      const s = r.summary || {};
      return '<li data-id="' + r.id + '"><span class="h-name">' + window.sfcEsc(r.name) + '</span>' +
        '<span class="h-sum">' + window.sfcEsc(s.platform || '') + ' · keep ' + window.sfcFmtCents(s.netProceeds || 0) + ' · ' + window.sfcEsc(r.feeVersion || '') + '</span>' +
        '<span class="h-act"><button class="link-btn danger" data-afba-del type="button">Delete</button></span></li>';
    }).join('');
    Array.prototype.forEach.call(listEl.querySelectorAll('[data-afba-del]'), function (b) {
      b.addEventListener('click', function () {
        const li = b.closest('li');
        if (li && window.sfcHistory) window.sfcHistory.remove(li.getAttribute('data-id'));
        if (window.sfcToast) window.sfcToast('Deleted');
        renderList();
      });
    });
  }

  if (saveBtn) {
    saveBtn.addEventListener('click', function () {
      if (!lastResult || !(lastResult.orderTotal > 0) || !window.sfcHistory) return;
      const i = engineInputs();
      window.sfcHistory.save({
        name: 'FBA · $' + Number(i.price).toFixed(2),
        inputs: {
          price: Math.round(i.price * 100), shipping: Math.round(i.shipping * 100),
          category: i.category, weightLb: i.weightLb, volumeCuFt: i.volumeCuFt, unitsPerMonth: i.unitsPerMonth,
        },
        summary: { platform: 'amazon_fba', totalFees: lastResult.feesTotal, netProceeds: lastResult.netProceeds },
      });
      if (window.sfcToast) window.sfcToast('Saved ✓');
      renderList();
    });
    saveBtn.disabled = true;
  }
  if (exportBtn) exportBtn.addEventListener('click', function () { if (window.sfcHistory) window.sfcHistory.exportCsv(); });
  if (clearBtn) clearBtn.addEventListener('click', function () {
    if (!window.sfcHistory) return;
    if (clearBtn.dataset.confirm === '1') {
      window.sfcHistory.clear();
      delete clearBtn.dataset.confirm;
      clearBtn.textContent = 'Clear history';
      renderList();
      if (window.sfcToast) window.sfcToast('History cleared');
    } else {
      clearBtn.dataset.confirm = '1';
      clearBtn.textContent = 'Really clear all? Click again';
      setTimeout(function () { delete clearBtn.dataset.confirm; clearBtn.textContent = 'Clear history'; }, 4000);
    }
  });

  recalc();
  renderList();
})();
