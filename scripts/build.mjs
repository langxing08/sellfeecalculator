/* SellFee Calculator — static site builder
 * - Version lock: fees JSON version must equal site.config.json version (mismatch => FAIL)  [task item 10]
 * - --strict: additionally FAIL if any pendingVerify entry exists (A8; production gate)
 * - FAQPage JSON-LD is EXTRACTED from the rendered FAQ markup, so schema and page can't drift (PRD acceptance #5)
 * - Canonical = https://sellfeecalculator.com (apex), www 301 handled by the worker (PRD §5.9)
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync, statSync }
  from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const STRICT = process.argv.includes('--strict');
const cfg = JSON.parse(readFileSync(path.join(ROOT, 'site.config.json'), 'utf8'));

/* ---------- fees data: version lock ---------- */
const dataDir = path.join(ROOT, 'data');
const candidates = readdirSync(dataDir).filter(f => /^feerates\..+\.json$/.test(f) && !f.includes('SCAFFOLD'));
const scaffold = readdirSync(dataDir).find(f => f.includes('SCAFFOLD') && f.endsWith('.json'));
const feesFile = candidates[0] || scaffold;
if (!feesFile) { console.error('BUILD FAIL: no fees JSON in data/'); process.exit(1); }
if (!candidates.length) console.warn('WARN: using SCAFFOLD fees JSON (' + feesFile + ') — replace with R7 deliverable');
const fees = JSON.parse(readFileSync(path.join(dataDir, feesFile), 'utf8'));

if (fees.schema_version !== cfg.version) {
  console.error(`BUILD FAIL: version lock — fees JSON schema_version "${fees.schema_version}" != site config "${cfg.version}"`);
  process.exit(1);
}
const SCAFFOLD_MODE = !candidates.length;
if (SCAFFOLD_MODE) {
  console.warn('WARN: SCAFFOLD fees in effect. Preview only. DONE requires R7 feerates.v' + cfg.version.replace('v', '') + '.json');
}

/* ---------- collect pendingVerify (strict gate) ---------- */
function findPending(obj, trail) {
  const out = [];
  if (!obj || typeof obj !== 'object') return out;
  for (const [k, v] of Object.entries(obj)) {
    if (k === 'pending_verify' && v === true) out.push(trail);
    else if (v && typeof v === 'object' && k !== 'source') out.push(...findPending(v, trail + '.' + k));
  }
  return out;
}
const pending = findPending(fees.platforms, 'platforms');
const pendingRegistry = fees.pending_verification || [];
if (STRICT && (pending.length || pendingRegistry.length)) {
  console.error(`BUILD FAIL (--strict): ${pending.length} pending_verify rules + ${pendingRegistry.length} pending_verification entries — production gate closed (contract §4)`);
  process.exit(1);
}

/* ---------- assets ---------- */
const DIST = path.join(ROOT, 'dist');
mkdirSync(path.join(DIST, 'assets'), { recursive: true });
mkdirSync(path.join(DIST, 'data'), { recursive: true });
const assets = {};
function hash(s) { return createHash('sha256').update(s).digest('hex').slice(0, 10); }
function copyAsset(kind, name) {
  const src = path.join(ROOT, path.extname(name) === '.css' ? 'src/css' : 'src/js', name);
  const content = readFileSync(src, 'utf8');
  const ext = path.extname(name);
  const h = hash(content);
  const out = `${name.replace(ext, '')}.${h}${ext}`;
  writeFileSync(path.join(DIST, 'assets', out), content);
  assets[name] = '/assets/' + out;
  return out;
}
['site.css', 'main.js', 'calculator.js', 'compare.js', 'history.js', 'waitlist.js', 'analytics.js', 'engine.js'].forEach(f => copyAsset('js', f));
try { copyFileSync(path.join(ROOT, 'public', 'favicon.svg'), path.join(DIST, 'favicon.svg')); assets['favicon.svg'] = '/favicon.svg'; } catch { }
try {
  copyFileSync(path.join(ROOT, 'public', 'og.png'), path.join(DIST, 'og.png')); assets['og.png'] = '/og.png';
} catch { /* og.png optional until generated */ }

/* fees data file (hash-named, immutable) + window.__FEES__ inline payload */
const feesStr = JSON.stringify(fees);
const feesHashed = `fees.${hash(feesStr)}.json`;
writeFileSync(path.join(DIST, 'data', feesHashed), feesStr);
assets['fees.json'] = '/data/' + feesHashed;

/* ---------- routes ---------- */
const verifiedAt = latestVerified(fees); // max verified_date across rules
function latestVerified(f) {
  let latest = '';
  JSON.stringify(f).replace(/"verified_date":"([\d-]+)"/g, (_, d) => { if (d > latest) latest = d; return ''; });
  return latest || '2026-10-17';
}

const routes = [
  { r: '/', body: 'home.html', title: 'eBay Fee Calculator 2026 – Category-Accurate, Source-Linked', desc: 'Calculate exact eBay seller fees by category and price tier — per-order fees, thresholds, and every rate linked to its official source. Verified Oct 2026.', nav: null, calc: true, wa: true },
  { r: '/ebay-fee-calculator/', body: 'ebay-fee-calculator.html', title: 'eBay Seller Fee Calculator – Exact FVF by Category & Price Tier', desc: 'Exact final value fee for your category and price tier — including the $0.30/$0.40 per-order fee and the $2,000 / $5,000 / $1,000 thresholds most calculators miss.', nav: 'ebay-fee-calculator', calc: true, wa: true, crumb: ['Tools', 'eBay Fee Calculator'] },
  { r: '/ebay-profit-calculator/', body: 'ebay-profit-calculator.html', title: 'eBay Profit Calculator – Net Payout After All Fees, Costs & Shipping', desc: 'See true profit after eBay fees, shipping, and item cost. Same sourced rates as our fee calculator, with margin and break-even math.', nav: null, calc: true, wa: true, crumb: ['Tools', 'eBay Profit Calculator'] },
  { r: '/etsy-fee-calculator/', body: 'etsy-fee-calculator.html', title: 'Etsy Fee Calculator – Listing, Transaction, Processing & Offsite Ads', desc: 'The full Etsy fee stack in one calculation: $0.20 listing, 6.5% transaction, 3% + $0.25 processing, and the Offsite Ads 15%/12% tiers with the $100 cap.', nav: null, calc: true, wa: true, crumb: ['Tools', 'Etsy Fee Calculator'] },
  { r: '/poshmark-fee-calculator/', body: 'poshmark-fee-calculator.html', title: 'Poshmark Fee Calculator – $2.95 or 20%, See What You Keep', desc: 'Poshmark charges a flat $2.95 under $15 and 20% at $15 and up. One input, exact payout, sourced from Poshmark\u2019s official fee page.', nav: null, calc: true, wa: true, crumb: ['Tools', 'Poshmark Fee Calculator'] },
  { r: '/mercari-fee-calculator/', body: 'mercari-fee-calculator.html', title: 'Mercari Fee Calculator – Flat 10% Under the New Fee Structure', desc: 'Mercari\u2019s 2025 fee structure is a flat 10% selling fee — no payment processing fee. See old vs new and the buyer-side 3.6% protection fee.', nav: null, calc: true, wa: true, crumb: ['Tools', 'Mercari Fee Calculator'] },
  { r: '/ebay-paypal-fee-calculator/', body: 'ebay-paypal-fee-calculator.html', title: 'eBay + PayPal Fee Calculator – Both Fee Stacks, Side by Side', desc: 'eBay orders pay one final value fee — but off-eBay PayPal Goods & Services charges 2.99% with no fixed fee. Calculate both stacks correctly.', nav: null, calc: true, wa: true, crumb: ['Tools', 'eBay + PayPal Fee Calculator'] },
  { r: '/ebay-1099-k/', body: 'ebay-1099-k.html', title: 'eBay 1099-K Thresholds 2026 – The $600 Rumor vs the Real Rules', desc: 'For 2025 and 2026 the federal 1099-K threshold is over $20,000 AND over 200 transactions. The $600 rule was repealed — but you still report income without a 1099-K.', nav: 'ebay-1099-k', crumb: ['Resources', 'eBay 1099-K'] },
  { r: '/compare/', body: 'compare.html', title: 'Marketplace Fee Comparison – 8 Marketplaces + Your Own Store, One Input', desc: 'Enter one price and compare true payout across eBay, Etsy, Poshmark, Mercari, PayPal, Whatnot, StockX, Depop — and your own Shopify store with its subscription amortized. Every fee line sourced and verified.', nav: 'compare', calc: true, wa: true, crumb: ['Compare', 'Marketplace Fee Comparison'] },
  { r: '/ebay-fees-vs-own-website/', body: 'ebay-fees-vs-own-website.html', title: 'eBay Fees vs Your Own Website: Real Costs Compared (2026)', desc: 'Line-by-line: eBay\'s 13.6% + $0.40 per order vs a Shopify store\'s $39/mo + 2.9% + 30¢. Break-even math, decision tree, all rates source-linked and verified Oct 2026.', nav: 'own-site', crumb: ['Resources', 'eBay Fees vs Your Own Website'] },
  { r: '/ebay-fees-vs-shopify/', body: 'ebay-fees-vs-shopify.html', title: 'eBay Fees vs Shopify Fees – Same Sale, Side by Side (2026)', desc: 'A $50 sale costs $7.20 in eBay fees and $1.75 in Shopify card fees — plus the plan. Five price points, break-even orders per plan, every rate source-linked and verified Oct 2026.', nav: null, crumb: ['Compare', 'eBay Fees vs Shopify'] },
  { r: '/etsy-fees-vs-shopify/', body: 'etsy-fees-vs-shopify.html', title: 'Etsy vs Shopify Fees: Which Is Cheaper Per Sale? (2026)', desc: 'Etsy takes $2.35 on a $20 sale; Shopify\'s card fee is $0.88 plus the plan. Full Etsy stack including Offsite Ads, head-to-head tables, and break-even order counts — rates verified Oct 2026.', nav: null, crumb: ['Compare', 'Etsy vs Shopify Fees'] },
  { r: '/shopify-fee-calculator/', body: 'shopify-fee-calculator.html', title: 'Shopify Fee Calculator – Card Fees + Plan Cost, Per Sale', desc: 'Shopify\'s real per-sale cost: card rate 2.9% + $0.30 (Basic, Shopify Payments) plus your plan amortized across orders. Three plans, monthly or yearly billing, third-party gateway scenario — from shopify.com/pricing, verified Oct 2026.', nav: null, calc: true, wa: true, crumb: ['Tools', 'Shopify Fee Calculator'] },
  { r: '/ebay-spreadsheet-template/', body: 'ebay-spreadsheet-template.html', title: 'Free eBay Spreadsheet Template – Fees, Profit & Inventory Tracker', desc: 'Free eBay fee and profit tracking spreadsheet — same sourced rates as our calculator, works in Excel and Google Sheets. Email for the download.', nav: 'ebay-spreadsheet-template', crumb: ['Resources', 'Spreadsheet Template'] },
  { r: '/methodology/', body: 'methodology.html', title: 'Fee Methodology – How We Calculate Every Rate', desc: 'Official sources only, category-level precision, versioned rate library with regression tests, and a clear list of what we don\u2019t model.', nav: 'methodology', crumb: ['Resources', 'Methodology'] },
  { r: '/changelog/', body: 'changelog.html', title: 'Fee Rate Changelog – Every Change, Versioned', desc: 'Every rate change is versioned, dated, and logged. Current library: v' + cfg.version.slice(1) + ', verified ' + verifiedAt + '.', nav: null, crumb: ['Resources', 'Fee Rate Changelog'] },
  { r: '/privacy/', body: 'privacy.html', title: 'Privacy Policy – What We Collect (Almost Nothing) and Why', desc: 'Calculations never leave your browser. Anonymous analytics plus an optional alert email — no accounts, no data selling, one email to delete. Effective Oct 18, 2026.', nav: null, crumb: ['About', 'Privacy Policy'] },
  { r: '/terms/', body: 'terms.html', title: 'Terms of Use – Estimates, Sources and Boundaries', desc: 'SellFee Calculator is an independent estimate tool: official fee pages govern, results are not tax advice, and every rate carries its source link. Effective Oct 18, 2026.', nav: null, crumb: ['About', 'Terms of Use'] },
];

/* ---------- shared chrome ---------- */
function head(r) {
  const canon = cfg.canonicalBase + (r.r === '/' ? '/' : r.r);
  const og = assets['og.png'] ? '<meta property="og:image" content="' + cfg.canonicalBase + assets['og.png'] + '">' : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${r.title}</title>
<meta name="description" content="${r.desc}">
<link rel="canonical" href="${canon}">
<meta name="robots" content="index,follow">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${cfg.siteName}">
<meta property="og:title" content="${r.title}">
<meta property="og:description" content="${r.desc}">
<meta property="og:url" content="${canon}">
${og}
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${assets['site.css']}">
</head>
<body data-page="${r.r === '/' ? 'home' : r.r.replace(/\//g, '').replace(/\/$/, '')}">`;
}

function header(activeNav) {
  const on = k => (activeNav === k ? ' class="on"' : '');
  return `
<header class="site-head">
  <div class="wrap head-row">
    <a class="wordmark" href="/"><span class="wm-strong">SellFee</span><span class="wm-light">Calculator</span><span class="wm-dot"></span></a>
    <nav class="main-nav" aria-label="Primary">
      <a${on('ebay-fee-calculator')} href="/ebay-fee-calculator/">eBay Fee Calculator</a>
      <a${on('compare')} href="/compare/">Compare Platforms</a>
      <a${on('own-site')} href="/ebay-fees-vs-own-website/">eBay vs Own Site</a>
      <a${on('ebay-1099-k')} href="/ebay-1099-k/">1099-K &amp; Taxes</a>
      <a${on('ebay-spreadsheet-template')} href="/ebay-spreadsheet-template/">Spreadsheet</a>
      <a${on('methodology')} href="/methodology/">Methodology</a>
    </nav>
    <button class="nav-toggle" data-nav-toggle aria-label="Menu" aria-expanded="false">☰</button>
  </div>
  <nav class="mobile-nav" aria-label="Mobile">
    <a href="/">Home</a>
    <a href="/ebay-fee-calculator/">eBay Fee Calculator</a>
    <a href="/ebay-profit-calculator/">eBay Profit Calculator</a>
    <a href="/etsy-fee-calculator/">Etsy Fee Calculator</a>
    <a href="/poshmark-fee-calculator/">Poshmark Fee Calculator</a>
    <a href="/mercari-fee-calculator/">Mercari Fee Calculator</a>
    <a href="/ebay-paypal-fee-calculator/">eBay + PayPal Fees</a>
    <a href="/compare/">Compare Platforms</a>
    <a href="/ebay-fees-vs-own-website/">eBay Fees vs Your Own Website</a>
    <a href="/ebay-fees-vs-shopify/">eBay Fees vs Shopify</a>
    <a href="/etsy-fees-vs-shopify/">Etsy vs Shopify Fees</a>
    <a href="/shopify-fee-calculator/">Shopify Fee Calculator</a>
    <a href="/ebay-1099-k/">1099-K &amp; Taxes</a>
    <a href="/ebay-spreadsheet-template/">Spreadsheet Template</a>
    <a href="/methodology/">Methodology</a>
    <a href="/changelog/">Fee Changes Log</a>
  </nav>
</header>`;
}

function footer() {
  return `
<footer class="site-foot">
  <div class="wrap">
    <div class="foot-grid">
      <div>
        <div class="wordmark" style="margin-bottom:6px"><span class="wm-strong">SellFee</span><span class="wm-light">Calculator</span><span class="wm-dot"></span></div>
        <p class="small" style="max-width:300px">An independent calculator project. Every rate sourced from official fee pages and dated. <span class="num" data-fee-version>${cfg.version}</span></p>
      </div>
      <div><h5>Tools</h5>
        <a href="/ebay-fee-calculator/">eBay Fee Calculator</a><a href="/ebay-profit-calculator/">eBay Profit</a><a href="/etsy-fee-calculator/">Etsy</a><a href="/poshmark-fee-calculator/">Poshmark</a><a href="/mercari-fee-calculator/">Mercari</a><a href="/ebay-paypal-fee-calculator/">eBay + PayPal</a><a href="/shopify-fee-calculator/">Shopify</a><a href="/compare/">Compare (8 marketplaces + your store)</a>
      </div>
      <div><h5>Resources</h5>
        <a href="/ebay-fees-vs-own-website/">eBay vs your own website</a><a href="/ebay-fees-vs-shopify/">eBay vs Shopify fees</a><a href="/etsy-fees-vs-shopify/">Etsy vs Shopify fees</a><a href="/ebay-1099-k/">eBay 1099-K</a><a href="/ebay-spreadsheet-template/">Spreadsheet template</a><a href="/methodology/">Methodology</a><a href="/changelog/">Fee changes log</a>
      </div>
      <div><h5>Legal &amp; Policies</h5>
        <a href="/privacy/">Privacy Policy</a><a href="/terms/">Terms of Use</a><a href="/affiliate-disclosure/">Affiliate Disclosure</a><a href="/methodology/">Methodology</a><a href="/changelog/">Changelog</a>
      </div>
      <div><h5>About</h5>
        <a href="/methodology/">How we verify</a><a href="/changelog/">Rate alerts</a><a href="/affiliate-disclosure/">Affiliate disclosure</a><a href="mailto:errors@sellfeecalculator.com">Report an error</a>
      </div>
    </div>
    <div class="foot-bottom">
      <span>© 2026 ${cfg.siteName} · sellfeecalculator.com · not affiliated with eBay, Etsy, Poshmark, Mercari, PayPal, Whatnot, StockX or Depop</span>
      <span class="num" data-fee-badge>Rates verified ${verifiedAt} · ${cfg.version}</span>
    </div>
  </div>
</footer>

<div class="modal-overlay" data-waitlist-modal role="dialog" aria-modal="true" aria-label="Email signup">
  <div class="modal">
    <div class="modal-head"><h3>Get rate change alerts</h3><button class="modal-x" aria-label="Close">×</button></div>
    <div class="modal-body">
      <p data-waitlist-desc style="font-size:13.5px;color:var(--ink-2)"></p>
      <form novalidate>
        <div class="field">
          <label for="wl-email">Email</label>
          <input class="inp" id="wl-email" type="email" data-waitlist-email autocomplete="email" maxlength="254">
        </div>
        <div class="field" style="position:absolute;left:-9999px" aria-hidden="true">
          <label for="wl-website">Website</label>
          <input class="inp" id="wl-website" type="text" data-waitlist-website tabindex="-1" autocomplete="off">
        </div>
        <button class="btn" type="submit">Submit</button>
        <div class="modal-state" role="status"></div>
      </form>
    </div>
  </div>
</div>`;
}

function scripts(r) {
  const feesInline = r.calc ? '<script>window.__FEES__=' + feesStr + ';</script>' : '';
  const engine = r.calc ? '<script src="' + assets['engine.js'] + '"></script>' : '';
  const calc = r.calc && r.r !== '/compare/' ? '<script src="' + assets['calculator.js'] + '"></script>' : '';
  const cmp = r.r === '/compare/' ? '<script src="' + assets['compare.js'] + '"></script>' : '';
  const hist = r.calc ? '<script src="' + assets['history.js'] + '"></script>' : '';
  return `
<script>window.__SFC_PROD_HOST__=${JSON.stringify(cfg.prodHost)};window.__SFC_GA4__=${JSON.stringify(cfg.ga4Id)};window.__SFC_PLAUSIBLE__=${JSON.stringify(cfg.plausibleDomain)};window.__SFC_PLAUSIBLE_SRC__=${JSON.stringify(cfg.plausibleScriptUrl||'')};window.__SFC_VERSION__=${JSON.stringify(cfg.version)};</script>
${feesInline}${engine}
<script src="${assets['main.js']}"></script>${calc}${cmp}${hist}
<script src="${assets['waitlist.js']}"></script>
<script src="${assets['analytics.js']}"></script>
</body>
</html>`;
}

/* ---------- JSON-LD ---------- */
function breadcrumbLd(r) {
  const els = [{ '@type': 'ListItem', position: 1, name: 'Home', item: cfg.canonicalBase + '/' }];
  if (r.crumb) {
    els.push({ '@type': 'ListItem', position: 2, name: r.crumb[0] });           // Tools/Resources/Compare (no standalone URL)
    els.push({ '@type': 'ListItem', position: 3, name: r.crumb[1], item: cfg.canonicalBase + r.r });
  }
  return { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: els };
}
function faqLd(body) {
  const faqs = [];
  const re = /<details[^>]*><summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/g;
  let m;
  const section = body.match(/<section class="faq">([\s\S]*?)<\/section>/);
  if (!section) return null;
  let mm;
  while ((mm = re.exec(section[1]))) {
    const q = mm[1].replace(/<[^>]+>/g, '').trim();
    const a = mm[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (q && a) faqs.push({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } });
  }
  if (!faqs.length) return null;
  return { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqs };
}
function webAppLd(r) {
  return {
    '@context': 'https://schema.org', '@type': 'WebApplication',
    applicationCategory: 'FinanceApplication', name: r.title.split('–')[0].trim(),
    url: cfg.canonicalBase + r.r, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  };
}
function orgLd() {
  return {
    '@context': 'https://schema.org', '@type': 'WebSite',
    name: cfg.siteName, url: cfg.canonicalBase + '/',
  };
}

/* ---------- build pages ---------- */
let built = 0;
for (const r of routes) {
  let body = readFileSync(path.join(ROOT, 'src/pages', r.body), 'utf8');
  // Normalize hardcoded literals in page bodies to build tokens FIRST (single
  // source of truth: site.config version + fees verifiedAt), then resolve them.
  // When R7 ships a new verifiedAt, every chip/badge/FAQ line follows it.
  // EXCEPTION: changelog.html is exempt — its table is an append-only history
  // and must never have old rows rewritten (R14a fix: v2026.10.1 row was being
  // bumped to the current version). Current-version markers there use explicit
  // {{VERSION}}/{{VERIFIED_PRETTY}} tokens instead.
  if (r.body !== 'changelog.html') {
    body = body
      // generic: ANY vYYYY.MM.N literal in a page body is a "current set" marker
      // (R14a: v2026.10.2 badges went stale after the bump to v2026.10.3 — the old
      // per-version literal chase missed every page updated at R10)
      .replace(/\bv\d{4}\.\d{2}\.\d+\b/g, '{{VERSION}}')
      .replace(/2026-10-17/g, '{{VERIFIED_AT}}')
      .replace(/Oct 17, 2026/g, '{{VERIFIED_PRETTY}}');
  }
  body = body
    .replace(/\{\{VERSION\}\}/g, cfg.version)
    .replace(/\{\{VERIFIED_AT\}\}/g, verifiedAt)
    .replace(/\{\{VERIFIED_PRETTY\}\}/g, prettyDate(verifiedAt));
  // R14c: site-wide result-area CTA copy (moyin-bridge-outline §5) — one replace,
  // takes effect on the 7 calculator pages (compare itself is worded in its own body)
  if (r.calc && r.r !== '/compare/') body = body.replace(/ 8 platforms/g, ' 8 marketplaces + your own store');
  const lds = [breadcrumbLd(r)];
  const fq = faqLd(body); if (fq) lds.push(fq);
  if (r.wa) lds.push(webAppLd(r));
  if (r.r === '/') lds.push(orgLd());
  const ld = '<script type="application/ld+json">' + lds.map(l => JSON.stringify(l)).join('\n</script>\n<script type="application/ld+json">') + '</script>';
  const out = head(r) + ld + header(r.nav) + '<main class="wrap">' + body + '</main>' + footer() + scripts(r);
  const file = r.r === '/' ? '/index.html' : r.r + 'index.html';
  mkdirSync(DIST + path.dirname(file), { recursive: true });
  writeFileSync(DIST + file, out);
  built++;
}

function prettyDate(iso) {
  const d = new Date(iso + 'T00:00:00Z');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

/* ---------- 404 ---------- */
{
  const body404 = readFileSync(path.join(ROOT, 'src/pages/404.html'), 'utf8');
  const out = head({ r: '/404/', title: 'Page not found – ' + cfg.siteName, desc: 'The page you were looking for does not exist.' })
    .replace('<meta name="robots" content="index,follow">', '<meta name="robots" content="noindex,follow">')
    + header(null) + '<main class="wrap">' + body404 + '</main>' + footer() + scripts({ calc: false, r: '/404/' });
  writeFileSync(DIST + '/404.html', out);
}

/* ---------- affiliate disclosure (legal-style page, real route) ---------- */
{
  const bodyAff = readFileSync(path.join(ROOT, 'src/pages/affiliate-disclosure.html'), 'utf8');
  const out = head({ r: '/affiliate-disclosure/', title: 'Affiliate Disclosure – ' + cfg.siteName, desc: 'How affiliate links work on ' + cfg.siteName + ': we may earn a commission at no extra cost to you.' })
    .replace('<meta name="robots" content="index,follow">', '<meta name="robots" content="index,follow">')
    + header(null) + '<main class="wrap">' + bodyAff + '</main>' + footer() + scripts({ calc: false, r: '/affiliate-disclosure/' });
  mkdirSync(DIST + '/affiliate-disclosure/', { recursive: true });
  writeFileSync(DIST + '/affiliate-disclosure/index.html', out);
}

/* ---------- sitemap + robots ---------- */
{
  const today = verifiedAt;
  const urls = routes.map(r => `  <url><loc>${cfg.canonicalBase}${r.r}</loc><lastmod>${today}</lastmod></url>`).join('\n');
  writeFileSync(DIST + '/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
  writeFileSync(DIST + '/robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${cfg.canonicalBase}/sitemap.xml\n`);
}

console.log(`BUILD OK — ${built} pages + 404 + affiliate-disclosure`);
console.log(`  fees: ${feesFile} → ${assets['fees.json']} (version ${fees.schema_version}${SCAFFOLD_MODE ? ' [SCAFFOLD]' : ''})`);
console.log(`  verifiedAt: ${verifiedAt} · pendingVerify entries: ${pending.length}${STRICT ? ' (strict)' : ''}`);
console.log(`  sitemap: ${routes.length} URLs · robots.txt written`);
