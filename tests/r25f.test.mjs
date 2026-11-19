/* R25f test suite — four-page depth backfill (mob-depth2-content-v1) + feerates
 * v2026.11.5 going live (page version badge / changelog rendering).
 *
 * Scope (card t_89cc4731): etsy/poshmark/mercari/paypal anchor-by-anchor backfill;
 * Title/H1/hero-sub zero change; calc-card interaction zero change; zero NEW
 * internal links (poshmark P-1e reuses the page's existing
 * /ebay-vs-poshmark-vs-mercari/ href). ONE deliberate deviation from the anchor
 * doc, dictated by feerates v2026.11.5 (R25e, official Mercari articles 169/2517):
 * the fee restructure is dated January 6, 2025 — so the anchor's M-0 (2025->2026
 * copy rewrites) is dropped and M-1/M-4 carry the 2025 date.
 *
 * Word-count rule = moyin-depth2-outline-v1 §1.1 (same as simulate_r25d.py):
 * <main>, strip script/style/noscript/svg, strip tags, tokens [A-Za-z0-9$%'.]+.
 * Run: node --test tests/r25f.test.mjs (after `npm run build`). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const page = r => readFileSync(path.join(DIST, r, 'index.html'), 'utf8');
const mainOf = t => (t.match(/<main\b[^>]*>[\s\S]*?<\/main>/) || [''])[0];
const words = t => {
  const m = mainOf(t)
    .replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&');
  return (m.match(/[A-Za-z0-9$%'.]+/g) || []).length;
};
const links = t => {
  const m = mainOf(t);
  return [...new Set([...m.matchAll(/<a\s[^>]*href="(\/[^"#]*)"/g)].map(x => x[1]))];
};

const PAGES = {
  '/etsy-fee-calculator/':      { band: [1100, 1250], details: 9, nlinks: 10 },
  '/poshmark-fee-calculator/':  { band: [1100, 1250], details: 7, nlinks: 8 },
  '/mercari-fee-calculator/':   { band: [1200, 1350], details: 7, nlinks: 8 },
  '/paypal-fee-calculator/':    { band: [1350, 1470], details: 8, nlinks: 9 },
};

/* ---------- structure: new H2s, FAQ +2, word-count bands ---------- */

test('R25f G3: four new H2 anchors, each exactly once; existing H2 order intact', () => {
  const want = {
    '/etsy-fee-calculator/':     ['listing-renewal'],
    '/poshmark-fee-calculator/': ['fee-not-included'],
    '/mercari-fee-calculator/':  ['restructure-2025'],
    '/paypal-fee-calculator/':   ['micropayments'],
  };
  for (const [r, ids] of Object.entries(want)) {
    const m = mainOf(page(r));
    for (const id of ids) assert.equal((m.match(new RegExp(`<h2 id="${id}">`, 'g')) || []).length, 1, `${r}: #${id} once`);
  }
  // existing anchors unmoved: etsy keeps its pre-existing ids in the same order
  const etsyIds = [...mainOf(page('/etsy-fee-calculator/')).matchAll(/<h2 id="([^"]+)"/g)].map(x => x[1]);
  assert.deepEqual(etsyIds, ['listing-renewal', 'digital-products']);
});

test('R25f G4: FAQ details +2 per page (build picks them up into FAQPage JSON-LD)', () => {
  for (const [r, cfg] of Object.entries(PAGES)) {
    const m = mainOf(page(r));
    assert.equal((m.match(/<details/g) || []).length, cfg.details, `${r}: details count`);
    const fq = (page(r).match(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g) || [])
      .find(s => s.includes('FAQPage'));
    assert.ok(fq, `${r}: FAQPage JSON-LD present`);
    for (const q of {
      '/etsy-fee-calculator/': ['How much would I keep on a $500 Etsy sale?', 'How much does Etsy take with Offsite Ads?'],
      '/poshmark-fee-calculator/': ['How much do I keep on a $500 Poshmark sale?', 'Is it better to list at $14.99 or $15 on Poshmark?'],
      '/mercari-fee-calculator/': ['How much do I keep on a $50 sale with $7.99 shipping?', 'How much does Mercari take on a $20 sale?'],
      '/paypal-fee-calculator/': ['How much do I keep on a $500 PayPal payment?', 'How much do I keep on a $1,000 PayPal payment?'],
    }[r]) assert.ok(fq.includes(q), `${r}: FAQ JSON-LD picks up "${q}"`);
  }
});

test('R25f word counts (outline §1.1 rule) land in the acceptance bands', () => {
  for (const [r, cfg] of Object.entries(PAGES)) {
    const w = words(page(r));
    assert.ok(w >= cfg.band[0] && w <= cfg.band[1], `${r}: ${w} outside [${cfg.band}]`);
  }
});

/* ---------- red lines: Title/H1/hero-sub unchanged, zero new links ---------- */

test('R25f G1: Title/H1/hero-sub byte-identical to pre-R25f (card scope: zero change)', () => {
  const want = {
    '/etsy-fee-calculator/': {
      title: 'Etsy Fee Calculator – Listing, Transaction & Processing',
      h1: 'Etsy Fee Calculator',
      sub: 'Listing fee, transaction fee, payment processing and Offsite Ads — the full Etsy stack in one breakdown, each line linked to Etsy\'s official fee page.',
    },
    '/poshmark-fee-calculator/': {
      title: 'Poshmark Fee Calculator – $2.95 or 20%, See What You Keep',
      h1: 'Poshmark Fee Calculator',
      sub: 'One flat rule: $2.95 under $15, 20% at $15 and up. See your payout before you list — no surprises, no hidden processing fee.',
    },
    '/mercari-fee-calculator/': {
      title: 'Mercari Fee Calculator – Flat 10% Under New Fee Structure',
      h1: 'Mercari Fee Calculator',
      sub: "Mercari's 2025 structure is one flat 10% selling fee — the old 2.9% + $0.50 payment fee is gone. See what you actually keep, and what the buyer adds on their side.",
    },
    '/paypal-fee-calculator/': {
      title: 'PayPal Fee Calculator – Goods & Services, International',
      h1: 'PayPal Fee Calculator',
      sub: 'US goods &amp; services payments cost 2.99% with no fixed fee — not the old 3.49% + $0.49 most calculators still show. Cross-border adds 1.50%, and currency conversion adds a 3–4% spread you control by entering your own amounts.',
    },
  };
  for (const [r, w] of Object.entries(want)) {
    const t = page(r);
    assert.ok(t.includes(`<title>${w.title}</title>`), `${r}: title`);
    assert.ok(t.includes(`<h1>${w.h1}</h1>`), `${r}: H1`);
    assert.ok(t.includes(`<p class="hero-sub">${w.sub}</p>`), `${r}: hero-sub`);
  }
});

test('R25f G2: zero NEW internal links — distinct in-body href sets unchanged', () => {
  for (const [r, cfg] of Object.entries(PAGES)) {
    const set = links(page(r)).filter(h => h !== r && h !== r.replace(/\/$/, ''));
    assert.equal(set.length, cfg.nlinks, `${r}: distinct in-body links`);
  }
  // poshmark P-1e reuses the page's existing head-to-head href (no new destination)
  const pm = links(page('/poshmark-fee-calculator/'));
  assert.equal(pm.filter(h => h === '/ebay-vs-poshmark-vs-mercari/').length >= 1, true);
});

/* ---------- number spot checks (all engine-computed in mob-depth2-content-v1 §「数字口径」) ---------- */

test('R25f etsy: Offsite Ads three states 90.05/75.05/78.05 + $100 cap row 623.55', () => {
  const t = page('/etsy-fee-calculator/');
  for (const n of ['$90.05', '$75.05', '$78.05', '$24.95', '$21.95', '$623.55', '$176.45']) {
    assert.ok(t.includes(n), `etsy: expected ${n}`);
  }
});

test('R25f poshmark: $15 cliff ladder + $100 field table', () => {
  const t = page('/poshmark-fee-calculator/');
  for (const n of ['$2.05', '$7.05', '$11.80', '$12.04', '$12.00', '59.0%', '29.5%', '$96.25', '$86.00', '$80.00']) {
    assert.ok(t.includes(n), `poshmark: expected ${n}`);
  }
});

test('R25f mercari: restructure dated January 6, 2025 (feerates v2026.11.5) — no 2026 restructure date in page copy', () => {
  const t = page('/mercari-fee-calculator/');
  const m = mainOf(t); // page copy only — window.__FEES__ data blob is out of scope
  assert.ok(t.includes('January 6, 2025'), 'mercari: restructure date');
  assert.ok(t.includes('2025-01-06'), 'mercari: table row date');
  assert.ok(!m.includes('January 6, 2026'), 'mercari: no 2026 restructure prose date');
  assert.ok(!m.includes('2026-01-06'), 'mercari: no 2026-01-06');
  for (const n of ['$113.96', '$3.96', '$103.60', '$52.19', '$5.80', '$18.00', '$94.00']) {
    assert.ok(t.includes(n), `mercari: expected ${n}`);
  }
});

test('R25f paypal: six-channel table + micropayments $20.00 breakeven; 26.67 double-caliber only where sourced', () => {
  const t = page('/paypal-fee-calculator/');
  for (const n of ['$97.01', '$97.22', '$96.52', '$96.02', '$94.52', '$94.92', 'cross at exactly $20.00', '$95.51', '$485.05', '$970.10']) {
    assert.ok(t.includes(n), `paypal: expected ${n}`);
  }
  // the calculator page copy never misquotes ~$26.67 as the vs-standard-card
  // breakeven (the embedded feerates note keeps it, with explicit comparands)
  assert.ok(!mainOf(t).includes('26.67'), 'paypal: 26.67 must not appear in calculator page copy');
  // the double caliber lives in the feerates note + changelog, with explicit comparands
  const fees = JSON.parse(readFileSync(path.join(ROOT, 'data', 'feerates.v2026.11.5.json'), 'utf8'));
  const note = fees.platforms.paypal.fees.find(f => f.id === 'micropayments').note;
  assert.ok(note.includes('$20.00') && note.includes('~$26.67'));
  const cl = page('/changelog/');
  assert.ok(cl.includes('$20.00') && cl.includes('26.67') && cl.includes('PayPal Checkout'));
});

test('R25f lead-answers: new direct-answer sentences under H1 (feerates-derived)', () => {
  const spot = {
    '/etsy-fee-calculator/':     ['Etsy charges a', '$0.20 listing fee', '6.5% transaction fee', '$90.05 of a $100 sale'],
    '/poshmark-fee-calculator/': ['Poshmark takes a', 'flat $2.95 on sales under $15', '20% on sales of $15 or more', '$80.00 of a $100 sale'],
    '/mercari-fee-calculator/':  ['10% of the sale price plus buyer-paid shipping', '$90.00 of a $100 sale', 'January 6, 2025'],
    '/paypal-fee-calculator/':   ['2.99% with no fixed fee', '$97.01 of a $100 domestic payment', '3.49% + $0.49'],
  };
  for (const [r, needles] of Object.entries(spot)) {
    const la = (page(r).match(/<p class="lead-answer">[\s\S]*?<\/p>/) || [])[0] || '';
    assert.ok(la, `${r}: lead-answer present`);
    for (const n of needles) assert.ok(la.includes(n), `${r}: lead-answer missing "${n}"`);
    const after = mainOf(page(r)).slice(mainOf(page(r)).indexOf('</h1>') + 5).trimStart();
    assert.ok(after.startsWith('<p class="lead-answer"'), `${r}: directly under H1`);
  }
});

/* ---------- feerates v2026.11.5 goes live (version badge + changelog) ---------- */

test('R25f version anchor: all four pages render v2026.11.5 + verified 2026-11-19', () => {
  for (const r of Object.keys(PAGES)) {
    const t = page(r);
    assert.ok(t.includes(`Rates verified Nov 19, 2026 · v2026.11.5`), `${r}: page badge v2026.11.5`);
    assert.ok(!mainOf(t).includes('v2026.11.4'), `${r}: no stale version in page copy`);
  }
  const cl = page('/changelog/');
  assert.ok(cl.includes('v2026.11.5'), 'changelog row for v2026.11.5');
});

test('R25f: new copy dates re-render from the single verifiedAt source (no stale Oct 18 literals)', () => {
  for (const r of Object.keys(PAGES)) {
    const t = page(r);
    assert.ok(!t.includes('Oct 18, 2026'), `${r}: stale literal date leaked into dist`);
    assert.ok(!t.includes('Oct 17, 2026'), `${r}: stale literal date leaked into dist`);
  }
});
