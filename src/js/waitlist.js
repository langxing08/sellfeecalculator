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
    '/compare/', '/ebay-spreadsheet-template/', '/methodology/', '/changelog/',
    // R20d new routes (outline §0.1) — keep in lockstep with build.mjs routes + worker SOURCE_WHITELIST
    '/paypal-fee-calculator/', '/ebay-fee-calculator/uk/', '/ebay-fee-calculator/au/',
    '/ebay-vs-poshmark-vs-mercari/', '/ebay-fee-calculator/trading-cards/',
    '/etsy-1099-k/', '/poshmark-1099/', '/etsy-fee-calculator/uk/',
    '/etsy-pricing-template/', '/ebay-store-fees/',
    // chg-ac95b06e86574f8a: /about/ joins the C2 source_page enum (lockstep w/ routes)
    '/about/'];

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
    // R20d ⑦: three features — eBay template, Etsy pricing template, rate alerts
    const copy = {
      'template-download': ['Get the free spreadsheet template', 'Enter your email and we\u2019ll send the download link. No spam — one template, one email.'],
      'etsy-pricing-template': ['Get the free Etsy pricing template', 'Enter your email and we\u2019ll send the download link. No spam — one template, one email.'],
      'fee-alert': ['Get rate change alerts', 'Platforms change fees. We re-check the official pages and version every change — you get one email when rates that affect you change.'],
    }[feature] || ['Get rate change alerts', 'Platforms change fees. We re-check the official pages and version every change — you get one email when rates that affect you change.'];
    if (title) title.textContent = copy[0];
    if (desc) desc.textContent = copy[1];
    const email = overlay.querySelector('[data-waitlist-email]');
    if (email) setTimeout(function () { email.focus(); }, 60);
  }
  function closeModal() { if (overlay) overlay.classList.remove('open'); }

  function dlKey() { return currentFeature === 'etsy-pricing-template' ? 'sfc.etsytpl.dl' : 'efc.template.dl'; }

  Array.from(document.querySelectorAll('[data-waitlist-open]')).forEach(function (b) {
    b.addEventListener('click', function (e) {
      e.preventDefault();
      const f = b.getAttribute('data-waitlist-open');
      if ((f === 'template-download' || f === 'etsy-pricing-template') && sessionStorage.getItem(f === 'etsy-pricing-template' ? 'sfc.etsytpl.dl' : 'efc.template.dl')) {
        downloadTemplate(f); return;
      }
      openModal(f);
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
      if (state) { state.className = 'modal-state ok'; state.textContent = currentFeature === 'fee-alert' ? 'Success — you\u2019re on the list.' : 'Success — your download is starting.'; }
      if (window.sfcTrack) window.sfcTrack('waitlist_submit', { feature: currentFeature, source_page: payload.source_page });
      if (currentFeature === 'template-download' || currentFeature === 'etsy-pricing-template') {
        sessionStorage.setItem(dlKey(), '1');
        downloadTemplate(currentFeature);
      }
      setTimeout(closeModal, 900);
    } else {
      if (state) { state.className = 'modal-state fail'; state.textContent = failMsg; }
    }
  }

  /* ---------- template CSV (client-side Blob, A5) ---------- */
  function downloadTemplate(feature) {
    const version = window.__SFC_VERSION__ || (window.__FEES__ && window.__FEES__.schema_version) || '';
    if (feature === 'etsy-pricing-template') { downloadEtsyTemplate(version); return; }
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
    saveCsv(rows, 'sellfee-ebay-fee-template.csv');
    if (window.sfcTrack) window.sfcTrack('template_download', { template: 'ebay' });
  }

  /* R20d ⑦: Etsy pricing template — costs + target profit in, list price out.
   * Core formula (outline §7.2): list = (cost + profit + $0.45) / (1 − 0.095),
   * where 9.5% = 6.5% transaction + 3% processing; the 9.5% slice of the price
   * pays itself because the denominator shrinks the base. */
  function downloadEtsyTemplate(version) {
    const rows = [
      'SellFee Calculator — Etsy pricing template',
      'Fee data version,' + version + ',Formulas mirror sellfeecalculator.com (same sourced rates)',
      '',
      'STEP 1 — COSTS (fill in)',
      'Materials cost,22.00,Example: blank + thread + label',
      'Labour (hours x rate),18.00,Example: 0.75h x $24/h',
      'Other per-item costs,0.00,Packaging, card, thank-you note',
      '',
      'STEP 2 — TARGET PROFIT (fill in)',
      'Target profit per item,10.00,What you keep before fees',
      '',
      'STEP 3 — LIST PRICE (formula)',
      'List price,=(B4+B5+B6+B9+0.45)/(1-0.095),$0.20 listing + $0.25 processing = $0.45 fixed; 9.5% = transaction + processing',
      'Etsy fees on that price,=0.2+B11*0.065+B11*0.03+0.25,listing + transaction + processing + fixed',
      'You keep,=B11-B12,Equals materials + labour + other + target profit',
      '',
      'CHECK — what each fee does to your price',
      'Listing fee,$0.20,per listing, 4 months',
      'Transaction fee,6.5%,of item + shipping',
      'Payment processing,3% + $0.25,of item + shipping',
      'Offsite Ads (if applicable),15%,capped at $100 — only on ads-attributed sales',
      '',
      'WORKED EXAMPLE (from sellfeecalculator.com)',
      '$22 materials + $18 labour,$10 target profit',
      'List price,$55.75,=(22+18+0+10+0.45)/0.905',
      'Fees,$5.74,0.20 + 6.5% + 3% + 0.25 of 55.75',
      'You keep,$50.01,costs + target profit (per-line rounding; 55.74 keeps exactly 50.00)',
    ];
    saveCsv(rows, 'sellfee-etsy-pricing-template.csv');
    if (window.sfcTrack) window.sfcTrack('template_download', { template: 'etsy' });
  }

  function saveCsv(rows, filename) {
    const blob = new Blob([rows.join('\n') + '\n'], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }
})();
