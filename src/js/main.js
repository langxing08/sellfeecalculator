/* SellFee Calculator — site runtime (all pages)
 * - nav toggle, waitlist modal triggers, fee-alert entry points
 * - IME-safe money inputs (type=text + inputmode=decimal; never touch value during composition)
 * - fees data injected at build time as window.__FEES__ (single source: fees JSON)
 */
(function () {
  'use strict';
  const FEES = (typeof window !== 'undefined' && window.__FEES__) || null;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));

  /* ---------- nav ---------- */
  const toggle = $('[data-nav-toggle]');
  if (toggle) toggle.addEventListener('click', function () {
    document.body.classList.toggle('nav-open');
    this.setAttribute('aria-expanded', document.body.classList.contains('nav-open'));
  });

  /* ---------- toast ---------- */
  let toastEl = null, toastTimer = null;
  window.sfcToast = function (msg) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl); }
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2600);
  };

  /* ---------- IME-safe money input ---------- */
  // Formatting only on compositionend / blur / change — never during composition.
  window.sfcMoney = function (input, onChange) {
    let composing = false;
    input.addEventListener('compositionstart', function () { composing = true; });
    input.addEventListener('compositionend', function () {
      composing = false;
      input.value = sanitize(input.value);
      fire();
    });
    input.addEventListener('input', function () { if (!composing) fire(); });
    input.addEventListener('blur', function () {
      input.value = sanitize(input.value);
    });
    function sanitize(v) {
      let s = String(v).replace(/[^0-9.]/g, '');
      const i = s.indexOf('.');
      if (i !== -1) s = s.slice(0, i + 1) + s.slice(i + 1).replace(/\./g, '');
      const parts = s.split('.');
      if (parts[1] && parts[1].length > 2) s = parts[0] + '.' + parts[1].slice(0, 2);
      return s;
    }
    function fire() { if (typeof onChange === 'function') onChange(input.value); }
    return {
      get value() { const n = parseFloat(sanitize(input.value)); return Number.isFinite(n) ? n : 0; },
      set value(v) { input.value = sanitize(String(v)); },
    };
  };

  /* ---------- source line rendering ---------- */
  window.sfcSourceLine = function (l) {
    if (!l) return '';
    const s = l.source;
    const srcHtml = s && s.url
      ? ' — <a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.label || 'official source') + ' ↗</a>' +
        '<span class="chip-verify">Verified ' + esc(s.verifiedAt || '') + ' ↗</span>'
      : '';
    const note = l.note ? ' <span class="note">' + esc(l.note) + '</span>' : '';
    return srcHtml + note;
  };
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  window.sfcEsc = esc;

  /* ---------- fee-lines table rendering (v2: red bold amounts + FEES TOTAL) ---------- */
  window.sfcRenderFeeLines = function (tbody, result, sym) {
    const fc = sym ? function (c) { return sym + (c / 100).toFixed(2); } : fmtCents;
    let html = '';
    for (const l of result.lines) {
      html += '<tr><td class="c-name">' + esc(l.label) + '<span class="srcline">' + window.sfcSourceLine(l) + '</span></td>' +
        '<td class="c-amt ' + (l.amount !== 0 ? 'fee-amt' : '') + '">' + (l.amount !== 0 ? '-' + fc(Math.abs(l.amount)) : fc(0)) + '</td></tr>';
    }
    html += '<tr class="fee-total"><td class="c-name fee-total-lbl">Fees total</td><td class="c-amt fee-total-amt">-' + fc(result.feesTotal) + '</td></tr>';
    tbody.innerHTML = html;
  };
  function fmtCents(c) { return '$' + (c / 100).toFixed(2); }
  window.sfcFmtCents = fmtCents;

  /* ---------- generic checkbox toggles ([data-toggle] -> [data-toggle-target]) ---------- */
  $$('[data-toggle]').forEach(function (el) {
    const target = $('[data-toggle-target="' + el.getAttribute('data-toggle') + '"]');
    if (!target) return;
    el.addEventListener('change', function () {
      target.style.display = el.checked ? '' : 'none';
      if (el.checked && target.getAttribute('data-buyer-lines') !== null && window.sfcToast) {
        // reveal populated buyer-side lines
      }
    });
  });

  /* ---------- anchor preselect (#sports-cards → trading cards category) ---------- */
  if (FEES) {
    const preselect = { 'sports-cards': 'collectible_cards', 'trading-cards': 'collectible_cards', 'digital-products': 'digital' };
    const applyHash = function () {
      const h = (location.hash || '').replace('#', '');
      if (preselect[h]) {
        const sel = $('[data-calculator="ebay"] [data-in="category"], [data-calculator="etsy"] [data-in="category"]');
        if (sel) { sel.value = preselect[h]; sel.dispatchEvent(new Event('change', { bubbles: true })); }
      }
    };
    window.addEventListener('hashchange', applyHash);
    applyHash();
  }

  /* ---------- history + waitlist are page-modular; load lazily via script tags in build ---------- */
})();
