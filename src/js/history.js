/* SellFee Calculator — localStorage history (contract §6)
 * key efc.history.v1 = { v:1, updated:<epoch ms>, rows:[newest first] }
 * row = { id:"h_<ts>_<rand4>", ts:<epoch ms>, name, inputs(cents), summary, feeVersion }
 * 50 rows FIFO, <1KB each. Privacy red line: this module itself makes zero network
 * calls and never uploads stored rows — its analytics go through the shared
 * window.sfcEvent helper (event name + row id only, production-host guarded).
 */
(function () {
  'use strict';
  const KEY = 'efc.history.v1';
  const CORRUPT_KEY = 'efc.history.corrupt';
  const MAX = 50;

  function read() {
    let raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { return empty(); }
    if (!raw) return empty();
    try {
      const d = JSON.parse(raw);
      if (d && d.v === 1 && Array.isArray(d.rows)) return d;
      throw new Error('bad shape');
    } catch (e) {
      // corrupt payload: back it up, reset to empty — never crash the page (§9.1)
      try { localStorage.setItem(CORRUPT_KEY, raw); localStorage.removeItem(KEY); } catch (e2) { /* ignore */ }
      return empty();
    }
  }
  function empty() { return { v: 1, updated: 0, rows: [] }; }
  function write(store) {
    store.v = 1; store.updated = Date.now();
    store.rows = store.rows.slice(0, MAX); // newest first → drop oldest beyond 50
    try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* private mode */ }
  }
  function feeVersion() { return window.__SFC_VERSION__ || (window.__FEES__ && window.__FEES__.schema_version) || ''; }

  window.sfcHistory = {
    save: function (row) {
      const store = read();
      const ts = Date.now();
      const rec = {
        id: 'h_' + Math.floor(ts / 1000) + '_' + Math.random().toString(36).slice(2, 6),
        ts: ts,
        name: row.name || defaultName(row),
        inputs: row.inputs || {},
        summary: row.summary || {},
        feeVersion: feeVersion(),
      };
      store.rows.unshift(rec);
      write(store);
      if (window.sfcEvent) window.sfcEvent('history_save', { id: rec.id });
      return rec;
    },
    list: function () { return read().rows; },
    rename: function (id, name) {
      const store = read();
      const r = store.rows.find(function (x) { return x.id === id; });
      if (r) { r.name = String(name).slice(0, 80); write(store); }
    },
    remove: function (id) {
      const store = read();
      const idx = store.rows.findIndex(function (x) { return x.id === id; });
      if (idx === -1) return null;
      const removed = store.rows.splice(idx, 1)[0];
      write(store);
      return removed;
    },
    restore: function (rec) {
      const store = read();
      store.rows.unshift(rec);
      write(store);
    },
    clear: function () {
      write(empty());
      if (window.sfcEvent) window.sfcEvent('history_clear');
    },
    exportCsv: function () {
      const rows = read().rows;
      const head = 'name,ts_iso,platform,category,price,shipping,cost,total_fees,net_proceeds,fee_version';
      const money = (c) => (typeof c === 'number' ? (c / 100).toFixed(2) : '');
      const body = rows.map(function (r) {
        const i = r.inputs || {}, s = r.summary || {};
        return [r.name, new Date(r.ts || 0).toISOString(), s.platform || '', i.category || '',
          money(i.price), money(i.shipping), money(i.cost),
          money(s.totalFees), money(s.netProceeds), r.feeVersion]
          .map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(',');
      }).join('\n');
      const blob = new Blob([head + '\n' + body + '\n'], { type: 'text/csv' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'sellfee-history.csv';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      if (window.sfcEvent) window.sfcEvent('history_export_csv');
    },
  };

  function defaultName(row) {
    const i = row.inputs || {};
    return ((row.summary && row.summary.platform) || 'calc') + ' · $' + Number((i.price || 0) / 100).toFixed(2);
  }

  /* ---- UI wiring (calculator pages with [data-history-ui]) ---- */
  document.addEventListener('DOMContentLoaded', function () {
    const ui = document.querySelector('[data-history-ui]');
    if (!ui) return;
    const listEl = ui.querySelector('.hist-list');
    const headEl = ui.querySelector('.hist-head');
    renderList();
    const saveBtn = ui.querySelector('[data-save-history]');
    if (saveBtn) saveBtn.addEventListener('click', function () {
      const calcRoot = document.querySelector('[data-calculator],[data-compare]');
      if (!calcRoot || !calcRoot.dataset.lastResult) return;
      let parsed; try { parsed = JSON.parse(calcRoot.dataset.lastResult); } catch (e) { return; }
      const inputs = collectInputs(calcRoot);
      window.sfcHistory.save({
        inputs: inputs,
        summary: {
          platform: calcRoot.getAttribute('data-calculator') || document.body.dataset.page || 'compare',
          totalFees: parsed.feesTotal, netProceeds: parsed.netProceeds,
        },
      });
      window.sfcToast('Saved ✓');
      renderList();
    });
    const expBtn = ui.querySelector('[data-export-history]');
    if (expBtn) expBtn.addEventListener('click', function () { window.sfcHistory.exportCsv(); });
    const clrBtn = ui.querySelector('[data-clear-history]');
    if (clrBtn) clrBtn.addEventListener('click', function () {
      // two-step confirm, not undoable
      if (clrBtn.dataset.confirm === '1') {
        window.sfcHistory.clear();
        delete clrBtn.dataset.confirm;
        clrBtn.textContent = 'Clear all history';
        renderList();
        window.sfcToast('History cleared');
      } else {
        clrBtn.dataset.confirm = '1';
        clrBtn.textContent = 'Really clear all? Click again';
        setTimeout(function () { delete clrBtn.dataset.confirm; clrBtn.textContent = 'Clear all history'; }, 4000);
      }
    });

    function collectInputs(root) {
      const o = {};
      Array.from(root.querySelectorAll('[data-in]')).forEach(function (el) {
        const k = el.getAttribute('data-in');
        if (el.tagName === 'SELECT') { if (el.value) o[k] = el.value; }
        else {
          const v = el.__money ? el.__money.value : (parseFloat(el.value) || 0);
          if (v) o[k] = Math.round(v * 100); // cents (contract §6)
        }
      });
      return o;
    }
    function renderList() {
      const rows = window.sfcHistory.list();
      const empty = ui.querySelector('.hist-empty');
      if (headEl) headEl.style.display = rows.length ? '' : 'none';
      if (!rows.length) { if (empty) empty.style.display = ''; if (listEl) listEl.innerHTML = ''; return; }
      if (empty) empty.style.display = 'none';
      if (!listEl) return;
      listEl.innerHTML = rows.map(function (r) {
        const s = r.summary || {};
        return '<li data-id="' + r.id + '"><span class="h-name" data-name>' + window.sfcEsc(r.name) + '</span>' +
          '<span class="h-sum">' + window.sfcEsc(s.platform || '') + ' · keep ' + window.sfcFmtCents(s.netProceeds || 0) + ' · ' + window.sfcEsc(r.feeVersion) + '</span>' +
          '<span class="h-act"><button class="link-btn" data-act="rename">Rename</button> <button class="link-btn danger" data-act="del">Delete</button></span></li>';
      }).join('');
      Array.from(listEl.querySelectorAll('button')).forEach(function (b) {
        b.addEventListener('click', function () {
          const li = b.closest('li');
          const id = li.getAttribute('data-id');
          if (b.getAttribute('data-act') === 'del') {
            const removed = window.sfcHistory.remove(id);
            renderList();
            window.sfcToast('Deleted');
            const t = document.querySelector('.toast.show');
            if (t && removed) {
              const ub = document.createElement('button');
              ub.className = 'link-btn'; ub.textContent = 'Undo'; ub.style.color = '#fff';
              t.appendChild(document.createTextNode(' ')); t.appendChild(ub);
              ub.addEventListener('click', function () {
                window.sfcHistory.restore(removed); renderList(); window.sfcToast('Restored');
              });
              setTimeout(function () { if (ub.parentNode) ub.remove(); }, 5000); // 5s undo window
            }
          } else {
            const span = li.querySelector('[data-name]');
            const input = document.createElement('input');
            input.value = span.textContent;
            input.className = 'inp';
            span.replaceWith(input);
            input.focus(); input.select();
            const commit = function () { window.sfcHistory.rename(id, input.value || 'Untitled'); renderList(); };
            input.addEventListener('blur', commit);
            input.addEventListener('keydown', function (e) { if (e.key === 'Enter') commit(); });
          }
        });
      });
    }
  });
})();
