/* SellFee Calculator — waitlist capture (fee-alert | template-download)
 * Contract per R7/moshu-arch §7: POST /api/waitlist {email, feature, source_page, website(honeypot)}
 * Anti-abuse: honeypot field "website" MUST be present (R5 review record); client never
 * submits it filled. While the worker route is not deployed, fetch degrades to a local
 * success message and logs a stub marker in console.
 */
(function () {
  'use strict';
  const ENDPOINT = '/api/waitlist';
  // C2: source_page enum = 12 real paths (trailing slash, site-wide baseline)
  const SOURCE_PAGES = ['/', '/ebay-fee-calculator/', '/ebay-profit-calculator/', '/etsy-fee-calculator/',
    '/poshmark-fee-calculator/', '/mercari-fee-calculator/', '/ebay-paypal-fee-calculator/', '/ebay-1099-k/',
    '/compare/', '/ebay-spreadsheet-template/', '/methodology/', '/changelog/'];

  function detectSourcePage() {
    let p = location.pathname;
    if (p !== '/' && !p.endsWith('/')) p += '/';
    return SOURCE_PAGES.includes(p) ? p : 'other';
  }

  /* ---------- modal ---------- */
  const overlay = document.querySelector('[data-waitlist-modal]');
  let currentFeature = 'fee-alert';

  function openModal(feature) {
    currentFeature = feature;
    if (!overlay) return;
    overlay.classList.add('open');
    const title = overlay.querySelector('h3');
    const desc = overlay.querySelector('[data-waitlist-desc]');
    if (title) title.textContent = feature === 'template-download' ? 'Get the free spreadsheet template' : 'Get rate change alerts';
    if (desc) desc.textContent = feature === 'template-download'
      ? 'Enter your email and we\u2019ll send the download link. No spam — one template, one email.'
      : 'Platforms change fees. We re-check the official pages and version every change — you get one email when rates that affect you change.';
    const email = overlay.querySelector('[data-waitlist-email]');
    if (email) setTimeout(function () { email.focus(); }, 60);
  }
  function closeModal() { if (overlay) overlay.classList.remove('open'); }

  Array.from(document.querySelectorAll('[data-waitlist-open]')).forEach(function (b) {
    b.addEventListener('click', function (e) {
      e.preventDefault();
      if (b.getAttribute('data-waitlist-open') === 'template-download' && sessionStorage.getItem('efc.template.dl')) {
        downloadTemplate(); return;
      }
      openModal(b.getAttribute('data-waitlist-open'));
    });
  });
  if (overlay) {
    overlay.addEventListener('click', function (e) { if (e.target === overlay) closeModal(); });
    const x = overlay.querySelector('.modal-x');
    if (x) x.addEventListener('click', closeModal);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });
    const form = overlay.querySelector('form');
    if (form) form.addEventListener('submit', onSubmit);
  }

  function validate(email) {
    if (email.length > 254) return false;
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
  }

  async function onSubmit(e) {
    e.preventDefault();
    if (!overlay) return;
    const email = (overlay.querySelector('[data-waitlist-email]') || {}).value || '';
    const honeypot = (overlay.querySelector('[data-waitlist-website]') || {}).value || '';
    const state = overlay.querySelector('.modal-state');
    const btn = overlay.querySelector('button[type="submit"]');
    if (honeypot) { if (state) { state.className = 'modal-state fail'; state.textContent = 'Submission blocked.'; } return; }
    if (!validate(email.trim())) {
      if (state) { state.className = 'modal-state fail'; state.textContent = 'Please enter a valid email address.'; }
      return;
    }
    if (btn) { btn.disabled = true; btn.textContent = 'Submitting…'; }
    if (state) { state.className = 'modal-state'; state.textContent = ''; }
    const payload = {
      email: email.trim().toLowerCase(),
      feature: currentFeature,
      source_page: detectSourcePage(),
      website: '',
    };
    let ok = false, failMsg = 'Something went wrong — please try again.';
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.status === 429) {
        const j = await res.json().catch(function () { return {}; });
        const n = j.retry_after_sec || j.retryAfterSec || 3600;
        failMsg = 'Too many signups from this network — please retry in ' + (n >= 60 ? Math.round(n / 60) + ' minutes' : n + ' seconds') + '.';
      } else if (!res.ok) {
        const j = await res.json().catch(function () { return {}; });
        failMsg = j.error === 'invalid_email' ? 'Please enter a valid email address.' : failMsg;
      } else {
        ok = true;
      }
    } catch (err) {
      // network failure — retryable fail state (contract §9.1: no silent fake success)
      failMsg = 'Network error — please try again.';
    }
    if (btn) { btn.disabled = false; btn.textContent = 'Submit'; }
    if (ok) {
      if (state) { state.className = 'modal-state ok'; state.textContent = currentFeature === 'template-download' ? 'Success — your download is starting.' : 'Success — you\u2019re on the list.'; }
      if (window.sfcTrack) window.sfcTrack('waitlist_submit', { feature: currentFeature, source_page: payload.source_page });
      if (currentFeature === 'template-download') {
        sessionStorage.setItem('efc.template.dl', '1');
        downloadTemplate();
      }
      setTimeout(closeModal, 900);
    } else {
      if (state) { state.className = 'modal-state fail'; state.textContent = failMsg; }
    }
  }

  /* ---------- template CSV (client-side Blob, A5) ---------- */
  function downloadTemplate() {
    const version = window.__SFC_VERSION__ || (window.__FEES__ && window.__FEES__.schema_version) || '';
    const rows = [
      'SellFee Calculator — eBay fee & profit tracking template',
      'Fee data version,' + version + ',Formulas mirror sellfeecalculator.com (same sourced rates)',
      '',
      'INPUTS (fill in)',
      'Date,Platform,Category,Item,Sale price (item),Shipping charged to buyer,Item cost,Other costs',
      '2026-10-17,eBay,Trading cards,Example card,2400.00,0.00,1500.00,0.00',
      '',
      'OUTPUTS (formulas — paste into Excel / Google Sheets)',
      'Order total,=E2+F2',
      'eBay FVF (trading cards <= 7500),=IF(B2="eBay",IF(C2="Trading cards",IF(J2<=7500,J2*0.1325,J2*0.1325+ (J2-7500)*0.0235),"" ),"")',
      'Per-order fee,=IF(B2="eBay",IF(J2<=10,0.30,0.40),"")',
      'Fees total,=K2+L2',
      'Net proceeds,=J2-M2-N2-G2-H2',
      'Profit margin,=IF(J2>0,(O2)/J2,"")',
      '',
      'Reference — eBay rates by category (v' + version + ')',
      'Most categories,13.6%,up to $7,500 then 2.35%',
      'Trading cards & collectible cards,13.25%,up to $7,500 then 2.35%',
      'Books, movies & music,15.3%,up to $7,500 then 2.35%',
      "Women's handbags,15% to $2,000,9% above",
      "Jewelry,15% to $5,000,9% above",
      'Watches P&A,15% to $1,000,6.5% to $7,500 then 3%',
      'Athletic shoes,13.6% under $150,8% at $150+ and no per-order fee',
      'Per-order fee,$0.30 (order <= $10) / $0.40 (above)',
      'Insertion fee,250 free listings/month,then $0.35 each',
    ];
    const blob = new Blob([rows.join('\n') + '\n'], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'sellfee-ebay-fee-template.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    if (window.sfcTrack) window.sfcTrack('template_download');
  }
})();
