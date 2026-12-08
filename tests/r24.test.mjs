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

/* ---------- r24 Q-1…Q-4 (chg-ac95b06e86574f8a): dead-link purge + /about/ integrity ---------- */

const stripScripts = t => t.replace(/<script\b[\s\S]*?<\/script>/gi, ' ');
const deadLinks = t => (stripScripts(t).match(/href="#"/g) || []).length;

test('Q-1: every data-waitlist-open anchor site-wide carries a real href (mailto or in-site), never href="#"', () => {
  for (const p of pages) {
    const t = stripScripts(readFileSync(p, 'utf8'));
    for (const m of t.matchAll(/<a\s[^>]*data-waitlist-open=[^>]*>/g)) {
      const href = (m[0].match(/href="([^"]*)"/) || [])[1];
      assert.ok(href !== undefined, `${p}: waitlist anchor without href`);
      assert.notEqual(href, '#', `${p}: waitlist anchor is a dead href="#"`);
      assert.match(href, /^(mailto:|\/)/, `${p}: waitlist anchor href must be mailto: or in-site (/)`);
    }
  }
});

test('Q-2: zero dead href="#" in visible HTML on home + every route page — /ebay-1099-k/ sponsored placeholders (≤2) are the only documented exception', () => {
  for (const p of pages) {
    if (p.endsWith('404.html')) continue; // utility page, outside the change's scan scope
    const n = deadLinks(readFileSync(p, 'utf8'));
    if (p.includes('ebay-1099-k')) {
      assert.ok(n <= 2, `/ebay-1099-k/: ${n} href="#" — only the two documented sponsored placeholders may remain (qa-report chg-ac95b06e86574f8a)`);
    } else {
      assert.equal(n, 0, `${p}: ${n} dead href="#" in visible HTML`);
    }
  }
});

test('Q-3: /about/ — route artifact with canonical, meta description, robots index,follow, and all three nav entries', () => {
  const t = readFileSync(pageFor('/about/'), 'utf8');
  assert.ok(t.includes('<link rel="canonical" href="https://sellfeecalculator.com/about/">'), 'canonical');
  const desc = (t.match(/<meta name="description" content="([^"]*)">/) || [])[1];
  assert.ok(desc && desc.length >= 50, 'meta description present');
  assert.ok(t.includes('<meta name="robots" content="index,follow">'), 'robots index,follow');
  const mainNav = t.slice(t.indexOf('<nav class="main-nav"'), t.indexOf('</nav>'));
  const mobileNav = t.slice(t.indexOf('<nav class="mobile-nav"'));
  const footer = t.slice(t.indexOf('<footer'));
  assert.ok(mainNav.includes('href="/about/"'), 'main nav entry');
  assert.ok(mobileNav.includes('href="/about/"'), 'mobile nav entry');
  assert.ok(footer.includes('href="/about/"'), 'footer entry');
  assert.ok((t.match(/href="\/about\/"/g) || []).length >= 3, 'three nav entry points');
  assert.ok(t.includes('href="/methodology/"'), 'verification method link');
  assert.ok(t.includes('mailto:contact@sellfeecalculator.com'), 'contact email');
});

test('Q-4: sitemap 34 URLs including /about/; llms.txt 27 entries including /about/', () => {
  const sm = readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
  assert.equal(sm.match(/<url>/g).length, 34);
  assert.ok(sm.includes('<loc>https://sellfeecalculator.com/about/</loc>'), 'sitemap must include /about/');
  const llms = readFileSync(path.join(DIST, 'llms.txt'), 'utf8');
  assert.equal((llms.match(/^- \[/gm) || []).length, 27);
  assert.ok(llms.includes('(https://sellfeecalculator.com/about/):'), 'llms.txt must include /about/');
});
