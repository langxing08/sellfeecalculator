import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const fees = JSON.parse(readFileSync(path.join(ROOT, 'data', 'feerates.v2026.11.5.json'), 'utf8'));
// verifiedAt = max verified_date across all rules (same rule the build uses)
const vDates = [];
(function collect(o) {
  if (o && typeof o === 'object') {
    if (typeof o.verified_date === 'string') vDates.push(o.verified_date);
    for (const v of Object.values(o)) collect(v);
  }
})(fees);
const verifiedAt = vDates.sort().at(-1);
const verifiedPretty = new Date(verifiedAt + 'T00:00:00Z')
  .toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

const pages = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p); else if (e.name === 'index.html' || e.name === '404.html') pages.push(p);
  }
})(DIST);
const pageFor = r => (r === '/' ? path.join(DIST, 'index.html') : path.join(DIST, r, 'index.html'));

test('R24d G-1: every FAQ page has exactly one .lead-answer directly under the H1', () => {
  let faq = 0;
  for (const p of pages) {
    const t = readFileSync(p, 'utf8');
    const body = (t.match(/<main[^>]*>([\s\S]*)<\/main>/) || [])[1] || '';
    const n = (body.match(/<p class="lead-answer"/g) || []).length;
    if (body.includes('<section class="faq">')) {
      faq++;
      assert.equal(n, 1, `${p}: FAQ page must carry exactly one lead-answer (found ${n})`);
      const after = body.slice(body.indexOf('</h1>') + 5).trimStart();
      assert.ok(after.startsWith('<p class="lead-answer"'), `${p}: lead-answer must sit directly after H1`);
      assert.ok(body.indexOf('lead-answer') < body.indexOf('<p class="hero-sub"') || !body.includes('hero-sub'), `${p}: lead-answer before hero-sub`);
    } else {
      assert.equal(n, 0, `${p}: non-FAQ page must not carry a lead-answer`);
    }
  }
  assert.equal(faq, 29, `expected 29 FAQ pages, found ${faq}`);
});

test('R24d G-1: lead-answer numbers are derived from feerates (spot matrix)', () => {
  const eb = fees.platforms.ebay;
  const most = (eb.categories.most.fvf_tiers[0].rate * 100).toFixed(1).replace(/\.0$/, '') + '%';
  const poHi = '$' + eb.per_order_fee.tiers[1].fee.toFixed(2);
  const cards = (eb.categories.collectible_cards.fvf_tiers[0].rate * 100).toFixed(2).replace(/0$/, '') + '%';
  const spot = {
    '/ebay-profit-calculator/': [most + ' of the total amount of the sale', poHi + ' per order', '$86.00'],
    '/ebay-fee-calculator/trading-cards/': [cards + ' of the total amount of the sale'],
    '/whatnot-fee-calculator/': ['8% on sports cards', '2.9% + $0.30'],
    '/depop-fee-calculator/': ['3.3% + $0.45', '$47.90'],
    '/grailed-fee-calculator/': ['9% on sales of $120 or more'],
    '/ebay-store-fees/': ['$21.95/month on yearly billing', '12.7%'],
    '/etsy-fee-calculator/': ['$9.95'],
    '/ebay-fees-vs-shopify/': ['$7.20', '$1.75'],
    '/etsy-fees-vs-shopify/': ['$2.35', '$0.88'],
    '/paypal-fee-calculator/': ['2.99% with no fixed fee'],
    '/tiktok-shop-fee-calculator/': ['6% for most US categories'],
    '/shopify-fee-calculator/': ['2.9% + $0.30', '$39', '$29'],
  };
  for (const [r, needles] of Object.entries(spot)) {
    const t = readFileSync(pageFor(r), 'utf8');
    for (const n of needles) assert.ok(t.includes(n), `${r}: expected "${n}" in page`);
  }
});

test('R24d G-1: every injected lead-answer carries the current verified date', () => {
  // tax pages quote a statutory IRS rule, not a fee rate — no verified-date required
  const routes = ['/ebay-profit-calculator/', '/poshmark-fee-calculator/', '/mercari-fee-calculator/',
    '/compare/', '/stockx-fee-calculator/', '/ebay-fees-vs-shopify/', '/etsy-fees-vs-shopify/',
    '/tiktok-shop-fee-calculator/', '/grailed-fee-calculator/', '/whatnot-fee-calculator/',
    '/depop-fee-calculator/', '/ebay-store-fees/', '/shopify-fee-calculator/', '/paypal-fee-calculator/'];
  for (const r of routes) {
    const t = readFileSync(pageFor(r), 'utf8');
    const la = (t.match(/<p class="lead-answer"[\s\S]*?<\/p>/) || [])[0] || '';
    assert.ok(la.includes(`verified ${verifiedPretty}`), `${r}: lead-answer must say "verified ${verifiedPretty}"`);
  }
});

test('R24d ⑺: absolute og:image + twitter:image + dimensions on every page', () => {
  for (const p of pages) {
    const t = readFileSync(p, 'utf8');
    assert.ok(t.includes('property="og:image" content="https://sellfeecalculator.com/og-card.png"'), `${p}: og:image absolute URL`);
    assert.ok(t.includes('name="twitter:image" content="https://sellfeecalculator.com/og-card.png"'), `${p}: twitter:image`);
    assert.ok(t.includes('property="og:image:width" content="1200"') && t.includes('property="og:image:height" content="630"'), `${p}: og dims`);
  }
  assert.ok(existsSync(path.join(DIST, 'og-card.png')));
});

test('R24d ⑹: llms.txt ships at dist root, outside the sitemap', () => {
  assert.ok(existsSync(path.join(DIST, 'llms.txt')));
  const sm = readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
  assert.ok(!sm.includes('llms'), 'llms.txt must not be a sitemap URL');
  // QA (chg-ac95b06e86574f8a): /about/ joins the sitemap — 32 base + 2 UK/AU + 1 = 34 URLs
  assert.equal(sm.match(/<url>/g).length, 34);
});

test('R24d T-3: affiliate disclosure is a real route but noindex', () => {
  const t = readFileSync(path.join(DIST, 'affiliate-disclosure/index.html'), 'utf8');
  assert.ok(t.includes('<meta name="robots" content="noindex,follow">'));
});

test('R24d T-2: sitemap lastmod is content-hash coupled (two-build semantics)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'r24d-lastmod-'));
  const proj = path.join(tmp, 'site');
  fs.cpSync(ROOT, proj, { recursive: true, filter: s => !/(node_modules|dist|\.git|\.wrangler)$/.test(s) });
  try {
    const build = () => execFileSync('node', ['scripts/build.mjs'], { cwd: proj, encoding: 'utf8' });
    fs.rmSync(path.join(proj, 'scripts', '.lastmod.json'), { force: true });
    build();
    const sm1 = readFileSync(path.join(proj, 'dist', 'sitemap.xml'), 'utf8');
    const lm1 = JSON.parse(readFileSync(path.join(proj, 'scripts', '.lastmod.json'), 'utf8'));
    build(); // no edits — sitemap must be byte-identical
    const sm2 = readFileSync(path.join(proj, 'dist', 'sitemap.xml'), 'utf8');
    assert.equal(sm1, sm2, 'rebuild with no edits must not move any lastmod');
    // backdate every route, edit ONE page, rebuild: only that route bumps
    const lm = JSON.parse(readFileSync(path.join(proj, 'scripts', '.lastmod.json'), 'utf8'));
    for (const k in lm) lm[k].d = '2026-01-01';
    fs.writeFileSync(path.join(proj, 'scripts', '.lastmod.json'), JSON.stringify(lm));
    const g = path.join(proj, 'src', 'pages', 'grailed-fee-calculator.html');
    const orig = readFileSync(g, 'utf8');
    fs.writeFileSync(g, orig.replace('</h1>', '</h1><!-- t2-test -->'));
    build();
    const lm3 = JSON.parse(readFileSync(path.join(proj, 'scripts', '.lastmod.json'), 'utf8'));
    const bumped = Object.keys(lm3).filter(k => lm3[k].d !== '2026-01-01');
    assert.deepEqual(bumped, ['/grailed-fee-calculator/'], `only the edited route may bump (got ${bumped.join(' ')})`);
    fs.writeFileSync(g, orig); // revert — hash matches the 2026-01-01-era content? no: store now has today for grailed
    build();
    const sm4 = readFileSync(path.join(proj, 'dist', 'sitemap.xml'), 'utf8');
    assert.equal(sm4.match(/<lastmod>2026-01-01<\/lastmod>/g).length, 33, 'other 33 routes stay backdated');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('R24d interlink: changelog v2026.11.4 row backlinks the five R21 tool pages', () => {
  const t = readFileSync(pageFor('/changelog/'), 'utf8');
  for (const r of ['/tiktok-shop-fee-calculator/', '/grailed-fee-calculator/', '/whatnot-fee-calculator/', '/stockx-fee-calculator/', '/depop-fee-calculator/']) {
    assert.ok(t.includes(`href="${r}"`), `changelog must link ${r}`);
  }
});

test('R24d interlink #14/#16: etsy-pricing→shopify, spreadsheet→profit anchors', () => {
  const ep = readFileSync(pageFor('/etsy-pricing-template/'), 'utf8');
  assert.ok(ep.includes('<a href="/shopify-fee-calculator/">pricing for your own Shopify store</a>'));
  const sp = readFileSync(pageFor('/ebay-spreadsheet-template/'), 'utf8');
  assert.ok(sp.includes('<a href="/ebay-profit-calculator/">the calculator behind the spreadsheet</a>'));
});

test('R24d card: R24c depth numbers render on /ebay-fee-calculator/ (15.63 / 12.00 / 1,032.15)', () => {
  const t = readFileSync(pageFor('/ebay-fee-calculator/'), 'utf8');
  assert.ok(t.includes('$15.63'));
  assert.ok(t.includes('$1,032.15'));
  assert.ok(t.includes('$12.00'));
});

/* ---------- QA (task task_2a74985d81e34e80b693 · chg-ac95b06e86574f8a) ----------
 * Executable evidence for docs/shipsite/changes/chg-ac95b06e86574f8a-qa-report.md:
 *  Q-1 fee-alert triggers are working mailto/route entries — never a dead href="#"
 *  Q-2 home + all 20 calculator/comparison pages carry no href="#" anchor at all
 *  Q-3 href="#" elsewhere is only allowed as the labeled sponsored placeholders
 *      (affiliate freeze, decisions #12 — currently the two /ebay-1099-k/ slots)
 *  Q-4 /about/ built with canonical + meta description, indexable, in the sitemap,
 *      reachable from desktop nav + mobile drawer + footer chrome
 * Scans run on visible HTML only (script/style blocks stripped) so inline data
 * payloads and injected bundles can never false-positive the anchor checks. */
const htmlOnly = t => t.replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, ' ');
const QA_CALC_ROUTES = [
  '/', '/ebay-fee-calculator/', '/ebay-fee-calculator/uk/', '/ebay-fee-calculator/au/',
  '/ebay-profit-calculator/', '/ebay-fee-calculator/trading-cards/', '/etsy-fee-calculator/',
  '/etsy-fee-calculator/uk/', '/poshmark-fee-calculator/', '/mercari-fee-calculator/',
  '/ebay-paypal-fee-calculator/', '/paypal-fee-calculator/', '/compare/',
  '/ebay-vs-poshmark-vs-mercari/', '/shopify-fee-calculator/', '/tiktok-shop-fee-calculator/',
  '/grailed-fee-calculator/', '/whatnot-fee-calculator/', '/depop-fee-calculator/',
  '/stockx-fee-calculator/',
]; // every route with calc/cmp in scripts/build.mjs — the acceptance-① surface
const qaRouteOf = p => {
  const rel = path.relative(DIST, p).split(path.sep).join('/');
  if (rel === 'index.html') return '/';
  if (rel === '404.html') return '/404/';
  return '/' + rel.replace(/\/index\.html$/, '');
};

test('QA Q-1: every fee-alert anchor (data-waitlist-open) is a working mailto/route entry, never href="#"', () => {
  let feeAlertAnchors = 0;
  for (const p of pages) {
    for (const a of htmlOnly(readFileSync(p, 'utf8')).match(/<a\b[^>]*>/g) || []) {
      if (!a.includes('data-waitlist-open')) continue;
      feeAlertAnchors++;
      assert.ok(!/\bhref="#"/.test(a), `${p}: fee-alert anchor still dead-ends on "#": ${a}`);
      assert.ok(/\bhref="(mailto:|\/)/.test(a), `${p}: fee-alert anchor needs a mailto or in-site href: ${a}`);
    }
  }
  assert.ok(feeAlertAnchors >= 1, 'expected at least the site-wide footer "Get rate alerts" fee-alert anchor');
});

test('QA Q-2: home + every calculator/comparison page carries no href="#" dead anchor', () => {
  assert.equal(QA_CALC_ROUTES.length, 20);
  for (const r of QA_CALC_ROUTES) {
    const t = htmlOnly(readFileSync(pageFor(r), 'utf8'));
    assert.ok(!/<a\b[^>]*href="#"/.test(t), `${r}: href="#" dead link remains on a calculator page`);
  }
});

test('QA Q-3: any href="#" left outside calculator pages is a labeled sponsored placeholder', () => {
  const calc = new Set(QA_CALC_ROUTES);
  const placeholders = [];
  for (const p of pages) {
    const r = qaRouteOf(p);
    if (calc.has(r)) continue; // Q-2 already demands zero there
    for (const a of htmlOnly(readFileSync(p, 'utf8')).match(/<a\b[^>]*>/g) || []) {
      if (!/\bhref="#"/.test(a)) continue;
      assert.ok(/\brel="[^"]*\bsponsored\b[^"]*"/.test(a), `${r}: unlabeled href="#" dead anchor: ${a}`);
      placeholders.push(r);
    }
  }
  assert.ok(placeholders.length === 2 && placeholders.every(x => x === '/ebay-1099-k/'),
    `only the two documented /ebay-1099-k/ QuickBooks+FreshBooks sponsored placeholders may remain (found ${placeholders.length}: ${[...new Set(placeholders)].join(' ')})`);
});

test('QA Q-4: /about/ is complete — canonical + meta description, indexable, sitemap + nav + footer reachable', () => {
  const t = readFileSync(pageFor('/about/'), 'utf8');
  assert.ok(t.includes('<title>About & Contact – Who We Are and How We Verify Rates</title>'), 'title');
  assert.ok(t.includes('<link rel="canonical" href="https://sellfeecalculator.com/about/">'), 'canonical');
  assert.ok(t.includes('<meta name="description" content="Who maintains SellFee Calculator, how every rate is verified against official fee pages, and one contact address for corrections and questions.">'), 'meta description');
  assert.ok(t.includes('<meta name="robots" content="index,follow">'), 'indexable');
  assert.ok(t.includes('mailto:contact@sellfeecalculator.com'), 'contact email');
  assert.ok(t.includes('href="/methodology/"'), 'methodology verification link');
  assert.ok(readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8').includes('<loc>https://sellfeecalculator.com/about/</loc>'), 'sitemap entry');
  const navTexts = [...t.matchAll(/<a\b[^>]*href="\/about\/"[^>]*>([^<]*)</g)].map(m => m[1]);
  assert.ok(navTexts.includes('About'), 'desktop nav link');
  assert.equal(navTexts.filter(s => s === 'About &amp; Contact').length, 2, 'mobile drawer + footer links');
});
