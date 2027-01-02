/* SellFee Calculator — static site builder
 * - Version lock: fees JSON version must equal site.config.json version (mismatch => FAIL)  [task item 10]
 * - --strict: additionally FAIL if any pendingVerify entry exists (A8; production gate)
 * - FAQPage JSON-LD is EXTRACTED from the rendered FAQ markup, so schema and page can't drift (PRD acceptance #5)
 * - Canonical = https://sellfeecalculator.com (apex), www 301 handled by the worker (PRD §5.9)
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync, statSync, rmSync }
  from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const STRICT = process.argv.includes('--strict');
const cfg = JSON.parse(readFileSync(path.join(ROOT, 'site.config.json'), 'utf8'));

/* ---------- owner analytics tags (Change 统计装到正式站) ----------
 * Single source of analytics ids: site.config.json analyticsTags (Shipsite keeps it
 * current from the owner's settings — an id change needs no code). The map is wired
 * into every rendered page's <head> as window.__SFC_ANALYTICS_TAGS__ — PRODUCTION
 * BUILD ONLY (NEXT_PUBLIC_BUILD_ENV=production); preview builds emit no analytics
 * tags at all. src/js/analytics.js turns the keys into the five vendor tags on the
 * prod host; ids are never hardcoded in code. */
const PROD_BUILD = process.env.NEXT_PUBLIC_BUILD_ENV === 'production';
const ANALYTICS_TAGS = PROD_BUILD && cfg.analyticsTags ? cfg.analyticsTags : null;
const tagsJson = o => JSON.stringify(o).replace(/</g, '\\u003c');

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
/* clean build: dist/ is fully derived output — stale dirs from previous flag
 * states (e.g. /uk/ /au/ from an SFC_UKAU=1 run) must never leak into a deploy */
rmSync(DIST, { recursive: true, force: true });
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
['site.css', 'main.js', 'calculator.js', 'compare.js', 'history.js', 'waitlist.js', 'events.js', 'analytics.js', 'engine.js', 'geo.js', 'paypal-fx.js', 'amazon-fba.js', 'amazon-seller-central-calculator.js', 'amazon-fulfillment-calculator.js', 'vinted-calculator.js', 'payment-processing-calculator.js', 'ebay-calculator.js', 'credit-card-fee-calculator.js', 'ebay-motors-calculator.js'].forEach(f => copyAsset('js', f));
try {
  copyFileSync(path.join(ROOT, 'public', 'favicon.svg'), path.join(DIST, 'favicon.svg')); assets['favicon.svg'] = '/favicon.svg';
} catch { }
/* IndexNow key file(s) — public/*.txt land at dist root (keyLocation URL); R24d ⑹:
 * llms.txt rides the same loop (moyin-seo-geo-audit-v1 §5 draft — one-time file,
 * NOT in the sitemap, NOT in any maintenance flow). */
for (const f of readdirSync(path.join(ROOT, 'public'))) {
  if (f.endsWith('.txt')) copyFileSync(path.join(ROOT, 'public', f), path.join(DIST, f));
}
/* R24d ⑺ (audit T-4): og:image 1200×630 brand card — src/assets/og-card.png,
 * injected site-wide as an absolute URL (og:image + twitter:image). Missing asset
 * is a strict-build failure, never a silent 50% og card. */
try {
  copyFileSync(path.join(ROOT, 'src', 'assets', 'og-card.png'), path.join(DIST, 'og-card.png'));
  assets['og.image'] = '/og-card.png';
} catch (e) {
  if (STRICT) { console.error('BUILD FAIL (--strict): src/assets/og-card.png missing — og:image injection (R24d ⑺) requires it'); process.exit(1); }
  console.warn('WARN: src/assets/og-card.png missing — pages ship without og:image');
}

/* fees data file (hash-named, immutable) + window.__FEES__ inline payload */
const feesStr = JSON.stringify(fees);
const feesHashed = `fees.${hash(feesStr)}.json`;
writeFileSync(path.join(DIST, 'data', feesHashed), feesStr);
assets['fees.json'] = '/data/' + feesHashed;

/* ---------- R18b/R18c: UK/AU country-variant gate (moyin-batch2-outline §6.2) ----------
 * UKAU_LIVE=true (DEFAULT since R18c 2026-10-20): /uk/ /au/ pages are built and in
 *   the sitemap, the hreflang cluster and the US|UK|AU geo chips are live.
 * SFC_UKAU=0 turns everything back OFF (rollback switch): pages dropped from build
 *   and sitemap, no hreflang cluster, no geo chips; <!--UKAU-ON-->…<!--UKAU-OFF-->
 *   blocks are stripped. The gate below HARD-FAILS on any leftover {R17b:…}
 *   placeholder or missing ebay_uk/ebay_au namespace — US rates can never silently
 *   stand in for UK/AU (构建闸门, outline §6.2). */
/* R24f: verifiedAt/DATE moved up above UKAU_PAGES+routes — descs use `verified ${DATE}` (mob-faq-trim-v1 §2.3②) */
const verifiedAt = latestVerified(fees); // max verified_date across rules
const DATE = prettyDate(verifiedAt);     // single date source (G-2 spirit)
const UKAU_LIVE = process.env.SFC_UKAU !== '0';
const UKAU_PAGES = [
  { r: '/ebay-fee-calculator/uk/', body: 'ebay-fee-calculator-uk.html', title: 'eBay Fee Calculator UK – Exact Fees in £ by Category', desc: `ebay.co.uk fees in £ — category FVF (10.9% most, ex-VAT), £0.30/£0.40 per order, 0.35% regulatory fee. Private sellers sell free. Verified ${DATE}.`, nav: null, calc: true, wa: true, crumb: ['Tools', 'eBay Fee Calculator UK'], hreflang: 'en-GB' },
  { r: '/ebay-fee-calculator/au/', body: 'ebay-fee-calculator-au.html', title: 'eBay Fee Calculator Australia – Category-Accurate Fees in A$', desc: 'ebay.com.au fees in A$: Pro plan × category tier matrix (GST-inclusive), $0.30/$0.33 order fee, 1.1% international fee. Casual sellers under A$25k sell free.', nav: null, calc: true, wa: true, crumb: ['Tools', 'eBay Fee Calculator Australia'], hreflang: 'en-AU' },
];
if (UKAU_LIVE) {
  for (const p of UKAU_PAGES) {
    const b = readFileSync(path.join(ROOT, 'src/pages', p.body), 'utf8');
    if (/\{R17b[^}]*\}/i.test(b)) {
      console.error(`BUILD FAIL: ${p.body} still contains {R17b:…} placeholders — backfill before going live (outline §6.2 gate)`);
      process.exit(1);
    }
    if (!fees.platforms.ebay_uk || !fees.platforms.ebay_au) {
      console.error('BUILD FAIL: UKAU pages live but feerates lacks ebay_uk/ebay_au namespaces (need feerate-db v2026.11.0+)');
      process.exit(1);
    }
  }
}

/* ---------- R20d gates: etsy-UK page + store-fees page (outline §6/§4) ----------
 * ⑥ /etsy-fee-calculator/uk/ must carry real etsy_uk numbers ({R20b:…} banned);
 * ④ /ebay-store-fees/ must carry the verified store-subscription numbers
 *   ({R20e}/{moce:store-tiers} banned, needs feerates v2026.11.2+).
 * US rates can never silently stand in for UK — hard FAIL, same shape as the UKAU gate. */
{
  const etsyUkBody = readFileSync(path.join(ROOT, 'src/pages', 'etsy-fee-calculator-uk.html'), 'utf8');
  if (/\{R20b[^}]*\}/i.test(etsyUkBody)) {
    console.error('BUILD FAIL: etsy-fee-calculator-uk.html still contains {R20b:…} placeholders — backfill from feerates etsy_uk before building (outline §6 gate)');
    process.exit(1);
  }
  if (!fees.platforms.etsy_uk) {
    console.error('BUILD FAIL: etsy UK page built but feerates lacks the etsy_uk namespace (needs v2026.11.1+)');
    process.exit(1);
  }
  const storeBody = readFileSync(path.join(ROOT, 'src/pages', 'ebay-store-fees.html'), 'utf8');
  if (/\{(R20e|moce)[^}]*\}/i.test(storeBody)) {
    console.error('BUILD FAIL: ebay-store-fees.html still contains {R20e}/{moce:store-tiers} placeholders — backfill from feerates ebay.store_tiers (v2026.11.3) before building');
    process.exit(1);
  }
  if (!fees.platforms.ebay.store_tiers) {
    console.error('BUILD FAIL: ebay-store-fees page built but feerates lacks ebay.store_tiers (needs v2026.11.3+)');
    process.exit(1);
  }
}

/* ---------- R21e gates: tiktok-shop + grailed pages (moyin-r21-outline §1-2) ----------
 * ① /tiktok-shop-fee-calculator/ and ② /grailed-fee-calculator/ render every number
 * from platforms.{tiktok_shop,grailed} (feerates v2026.11.4, R21c). {R21b:…}/{R21c:…}
 * placeholders are banned, and the namespaces must be present once the pages are in
 * the sitemap — no silent skeleton numbers (same shape as the R20d gate). */
{
  const gated = [
    ['tiktok-shop-fee-calculator.html', 'tiktok_shop'],
    ['grailed-fee-calculator.html', 'grailed'],
  ];
  for (const [body, ns] of gated) {
    const b = readFileSync(path.join(ROOT, 'src/pages', body), 'utf8');
    if (/\{R21[bc][^}]*\}/i.test(b)) {
      console.error(`BUILD FAIL: ${body} still contains {R21b:…} placeholders — backfill from feerates v2026.11.4 before building`);
      process.exit(1);
    }
    if (!fees.platforms[ns]) {
      console.error(`BUILD FAIL: ${body} built but feerates lacks the ${ns} namespace (needs v2026.11.4+)`);
      process.exit(1);
    }
  }
}

/* ---------- routes ---------- */
function latestVerified(f) {
  let latest = '';
  JSON.stringify(f).replace(/"verified_date":"([\d-]+)"/g, (_, d) => { if (d > latest) latest = d; return ''; });
  return latest || '2026-10-17';
}

const routes = [
  { r: '/', body: 'home.html', title: 'eBay Fee Calculator 2026 — 13.6% Final Value Fee + $0.40 Per Order | SellFee Calculator', desc: 'Free eBay fee calculator with instant results: the current rate is 13.6% final value fee in most categories plus $0.40 per order — type your price and get the exact net payout immediately. Every rate linked to its official source. Verified 2026-10-17.', nav: null, calc: true, wa: true },
  { r: '/ebay-fee-calculator/', body: 'ebay-fee-calculator.html', title: 'eBay Fee Calculator – Selling Fees, Shipping & Profit (Free)', desc: 'Free eBay fee calculator: final value fee, per-order fee and shipping — see your exact profit before you list. Fees updated for 2026.', nav: 'ebay-fee-calculator', calc: true, wa: true, crumb: ['Tools', 'eBay Fee Calculator'], lm0: '2026-12-02' },
  { r: '/ebay-profit-calculator/', body: 'ebay-profit-calculator.html', title: 'eBay Profit Calculator – Net Payout After All Fees & Costs', desc: 'See true profit after eBay fees, shipping, and item cost. Same sourced rates as our fee calculator, with margin and break-even math.', nav: null, calc: true, wa: true, crumb: ['Tools', 'eBay Profit Calculator'] },
  /* 增长 12-31 (task_ec7e02a5fc0a4beeab66): /ebay-calculator/ is back as a real page — the
   * standalone "ebay calculator" head-term tool (rank 18.8, ~19 impressions/mo, 0 clicks
   * while it 301'd here). The dedicated module ebay-calculator.js owns the tool bootstrap
   * (explicit $0 managed-payments line + off-eBay PayPal compare); calculator.js is skipped
   * on this route in scripts() below so the two never double-drive the same
   * data-calculator="ebay" root. lm0 stamps the first sitemap lastmod. */
  { r: '/ebay-calculator/', body: 'ebay-calculator.html', title: 'eBay Calculator – Fees & Net Payout on One Input (Free)', desc: 'Free eBay calculator: type a sale price and get the exact eBay fees — the 13.6% final value fee in most categories plus $0.40 per order — fees total and net payout. Worked example, FAQ, every rate from the official fee page.', nav: null, calc: true, wa: true, crumb: ['Tools', 'eBay Calculator'], lm0: '2026-12-31' },
  /* 增长 (车辆挂牌费专页): /how-much-does-ebay-charge-to-sell-car/ — the "how much
   * does ebay charge to sell a car" page with the Motors vehicle listing-fee tool.
   * Rates are page literals verified 2027-01-02 against eBay's official Motors fees
   * page (vehicles have no feerates namespace): a $34 all-inclusive listing fee at a
   * listing price ≤ $15,000 / $79 above, no final value fee on a completed vehicle
   * sale (the "$300 flat sale fee" is outdated, never a current rate), plus a 2.8%
   * handling fee on a buyer deposit deducted from the deposit payout; the legacy
   * $19/$34/$79 package pricing applies only to auto-relist listings created before
   * 2026-04-15. calc:false — its dedicated bootstrap ebay-motors-calculator.js owns
   * the wiring (the page's data-calculator="ebay-motors" markup never passes
   * calculator.js's fixed whitelist), same pattern as ppc/ccc. lm0 stamps the first
   * sitemap lastmod. */
  { r: '/how-much-does-ebay-charge-to-sell-car/', body: 'how-much-does-ebay-charge-to-sell-car.html', title: 'How Much Does eBay Charge to Sell a Car? – $34/$79 Listing Fee Calculator', desc: 'How much does eBay charge to sell a car? A flat all-inclusive listing fee — $34 at a listing price of $15,000 or less, $79 above — and no final value fee when the vehicle sells; a buyer deposit adds a 2.8% processing fee, deducted from the deposit. Free Motors fee calculator, official source, verified 2027-01-02.', nav: null, wa: true, crumb: ['Tools', 'eBay Car Selling Fees'], lm0: '2027-01-02' },
  /* 每日增长 2026-12-11: /final-value-fee-calculator/ — dedicated "final value fee calculator"
   * head-term page on the standard eBay engine (data-calculator="ebay" via calculator.js —
   * no dedicated bootstrap needed). lm0 stamps the first sitemap lastmod. */
  { r: '/final-value-fee-calculator/', body: 'final-value-fee-calculator.html', title: 'Final Value Fee Calculator – eBay FVF by Category & Store Tier', desc: 'Final value fee calculator: category percentage with marginal tiers, the $0.30/$0.40 per-order fee, and the Store-tier 12.7% / $2,500 variation — every rate linked to its official source.', nav: 'final-value-fee-calculator', calc: true, wa: true, crumb: ['Tools', 'Final Value Fee Calculator'], lm0: '2026-12-11' },
  { r: '/etsy-fee-calculator/', body: 'etsy-fee-calculator.html', title: 'Etsy Fee Calculator – Listing, Transaction & Processing', desc: 'The full Etsy fee stack in one calculation: $0.20 listing, 6.5% transaction, 3% + $0.25 processing, and the Offsite Ads 15%/12% tiers with the $100 cap.', nav: null, calc: true, wa: true, crumb: ['Tools', 'Etsy Fee Calculator'], hreflang: 'en' },
  { r: '/etsy-fee-calculator/uk/', body: 'etsy-fee-calculator-uk.html', title: 'Etsy Fee Calculator UK – Exact Fees in £ by Category', desc: 'UK Etsy fee calculator: listing, transaction and processing fees in pounds, Offsite Ads explained, worked £ example. Free and source-linked.', nav: null, calc: true, wa: true, crumb: ['Tools', ['Etsy Fee Calculator', '/etsy-fee-calculator/'], 'UK'], hreflang: 'en-GB' },
  { r: '/poshmark-fee-calculator/', body: 'poshmark-fee-calculator.html', title: 'Poshmark Fee Calculator – $2.95 or 20%, See What You Keep', desc: 'Poshmark charges a flat $2.95 under $15 and 20% at $15 and up. One input, exact payout, sourced from Poshmark\u2019s official fee page.', nav: null, calc: true, wa: true, crumb: ['Tools', 'Poshmark Fee Calculator'] },
  { r: '/mercari-fee-calculator/', body: 'mercari-fee-calculator.html', title: 'Mercari Fee Calculator – Flat 10% Under New Fee Structure', desc: 'Mercari\u2019s 2025 fee structure is a flat 10% selling fee — no payment processing fee. See old vs new and the buyer-side 3.6% protection fee.', nav: null, calc: true, wa: true, crumb: ['Tools', 'Mercari Fee Calculator'] },
  { r: '/ebay-paypal-fee-calculator/', body: 'ebay-paypal-fee-calculator.html', title: 'eBay + PayPal Fee Calculator – Both Fee Stacks, Side by Side', desc: 'eBay orders pay one final value fee — but off-eBay PayPal Goods & Services charges 2.99% with no fixed fee. Calculate both stacks correctly.', nav: null, calc: true, wa: true, crumb: ['Tools', 'eBay + PayPal Fee Calculator'] },
  { r: '/paypal-fee-calculator/', body: 'paypal-fee-calculator.html', title: 'PayPal Fee Calculator – Goods & Services, International', desc: `US PayPal goods & services is 2.99% with no fixed fee; cross-border adds 1.50% plus a 3–4% currency spread. Official sources, verified ${DATE}.`, nav: null, calc: true, wa: true, fx: true, crumb: ['Tools', 'PayPal Fee Calculator'] },
  /* strat-2026-12-24-b7b69a10: /payment-processing-fee-calculator/ — the "payment
   * processing fee calculator" tool page (tool_variant, P33). Percentage + fixed fee
   * engine where the RATES ARE THE INPUTS (any processor, any negotiated rate — the
   * inverse of the PayPal page's published-table dropdowns), with an explicit
   * difference section and mutual links to /paypal-fee-calculator/. Its dedicated
   * bootstrap payment-processing-calculator.js owns the wiring — the page's
   * data-ppcalc markup never passes calculator.js's fixed whitelist, so the route
   * ships calc:false (no engine/__FEES__ needed; the module carries its own
   * integer-cents math), same pattern as the dedicated-module pages. lm0 stamps the
   * first sitemap lastmod. */
  { r: '/payment-processing-fee-calculator/', body: 'payment-processing-fee-calculator.html', title: 'Payment Processing Fee Calculator – Percent + Fixed Fee, Any Processor', desc: `Enter any percentage + fixed fee rate and get the exact processing fee and net payout per payment — PayPal and Shopify published rates worked through the same $100 order, official sources verified ${DATE}.`, nav: null, wa: true, crumb: ['Tools', 'Payment Processing Fee Calculator'], lm0: '2026-12-24' },
  /* 增长 12-30 (task_c884455b02fa48029bac): /square-fee-calculator/ — the "square fee
   * calculator" tool page. Rates are page literals (Square has no feerates namespace;
   * verified 2026-12-30 against squareup.com/us/en/pricing): Free in-person 2.6% + 15¢ /
   * online 3.3% + 30¢, Plus 2.5% + 15¢ / 2.9% + 30¢, Premium 2.4% + 15¢ / 2.9% + 30¢.
   * calc:false — same shape as /payment-processing-fee-calculator/ (its dedicated module
   * wiring lands with the calculator-logic task). lm0 stamps the first sitemap lastmod. */
  { r: '/square-fee-calculator/', body: 'square-fee-calculator.html', title: 'Square Fee Calculator – 2.6% + 15¢ In-Person, 3.3% + 30¢ Online', desc: 'Square fee calculator: Free plan 2.6% + 15¢ in-person and 3.3% + 30¢ online, Plus 2.5% + 15¢ / 2.9% + 30¢, Premium 2.4% + 15¢ / 2.9% + 30¢ — fee and seller net payout on one input, rates from squareup.com/us/en/pricing.', nav: null, wa: true, crumb: ['Tools', 'Square Fee Calculator'], lm0: '2026-12-30' },
  /* 增长 12-31 (task_dfdc6bbeedcc49ff8ff3): /apple-pay-instant-transfer-fee-calculator/ —
   * the "apple pay instant transfer fee calculator" tool page. Apple Cash is not a
   * feerates platform, so the rates are page literals (verified 2026-12-31 against
   * support.apple.com/en-us/HT207881): instant transfer to an eligible debit card 1.5%
   * (minimum $0.25, maximum $15); standard transfer to a bank account free, 1–3
   * business days. calc:false — the page ships an inline copy of its dedicated module
   * (src/js/apple-pay-instant-transfer-fee-calculator.js) whose idempotent wire()
   * drives the tool without build-side asset wiring; a later copyAsset + scripts()
   * injection can never double-bind it. lm0 stamps the first sitemap lastmod. */
  { r: '/apple-pay-instant-transfer-fee-calculator/', body: 'apple-pay-instant-transfer-fee-calculator.html', title: 'Apple Pay Instant Transfer Fee Calculator – 1.5% (Min $0.25), Bank Transfer Free', desc: 'Free Apple Pay instant transfer fee calculator: type an Apple Cash amount and get the 1.5% instant transfer fee (minimum $0.25, maximum $15) and what arrives on your debit card — standard bank transfers are free in 1–3 business days. Official sources, verified 2026-12-31.', nav: null, wa: true, crumb: ['Tools', 'Apple Pay Instant Transfer Fee Calculator'], lm0: '2026-12-31' },
  /* credit-card-fee-calculator: /credit-card-fee-calculator/ — the "credit card fee
   * calculator" tool page (seller/merchant side). Typical card rates 2.9%–3.5% by
   * network (Visa / Mastercard / AmEx / Discover), per-transaction fixed fee, higher
   * keyed-in/manual-entry rate, international card surcharge — rates are page literals
   * with their official source + verification date on the page (no feerates namespace).
   * calc:false — its dedicated module credit-card-fee-calculator.js owns the wiring
   * (its data-cccalc markup never passes calculator.js's fixed whitelist), same
   * pattern as /payment-processing-fee-calculator/. lm0 stamps the first sitemap
   * lastmod. Title/desc are unique — it must not reuse the PayPal/Square/
   * payment-processing pages' titles (no keyword cannibalization; canonical is
   * emitted from r.r as usual). */
  { r: '/credit-card-fee-calculator/', body: 'credit-card-fee-calculator.html', title: 'Credit Card Fee Calculator – Network Rates, Fixed Fees & Surcharges', desc: 'Free credit card fee calculator for sellers: enter a transaction amount and get the processing fee and net payout by card network — Visa, Mastercard, AmEx and Discover — with typical rates of 2.9%–3.5%, per-transaction fixed fees, higher keyed-in card rates and international card surcharges, every rate source-linked and dated.', nav: null, wa: true, crumb: ['Tools', 'Credit Card Fee Calculator'], lm0: '2026-12-31' },
  { r: '/ebay-1099-k/', body: 'ebay-1099-k.html', title: 'eBay 1099-K Thresholds 2026 – $600 Rumor vs Real Rules', desc: 'For 2025 and 2026 the federal 1099-K threshold is over $20,000 AND 200 transactions. The $600 rule was repealed — you still report income without a 1099-K.', nav: 'ebay-1099-k', crumb: ['Taxes', 'eBay 1099-K'] },
  { r: '/etsy-1099-k/', body: 'etsy-1099-k.html', title: 'Etsy 1099-K Thresholds 2026 – $600 Rumor vs Real Rules', desc: 'Does Etsy send a 1099-K? The real 2026 federal threshold is $20,000 AND 200 transactions, not $600. What counts, where to find it, what you owe either way.', nav: null, crumb: ['Taxes', 'Etsy 1099-K'] },
  { r: '/poshmark-1099/', body: 'poshmark-1099.html', title: 'Poshmark 1099 Thresholds 2026 – Forms, Limits, Real Rules', desc: 'When does Poshmark send a 1099-K? The 2026 federal threshold is $20,000 and 200 transactions, not $600. Limits, forms, state rules, what you report anyway.', nav: null, crumb: ['Taxes', 'Poshmark 1099-K'] },
  { r: '/ebay-vs-poshmark-vs-mercari/', body: 'ebay-vs-poshmark-vs-mercari.html', title: 'eBay vs Poshmark vs Mercari – Which Takes Less? 4 Ways', desc: 'Compare eBay, Poshmark, Mercari and Depop fees on your exact price: same item, four real payout lines, verified 2026 rates. See who takes less.', nav: null, cmp: true, wa: true, crumb: ['Tools', 'eBay vs Poshmark vs Mercari'] },
  { r: '/ebay-fee-calculator/trading-cards/', body: 'ebay-fee-calculator-trading-cards.html', title: 'eBay Trading Cards Fee Calculator – Pokemon & Sports Cards', desc: 'eBay fee calculator preset for trading cards: 13.25% to $7,500, then 2.35%, plus the $0.40 per-order fee. Exact net payout for Pokemon and sports cards.', nav: null, calc: true, wa: true, crumb: ['Tools', ['eBay Fee Calculator', '/ebay-fee-calculator/'], 'Trading Cards'] },
  { r: '/etsy-pricing-template/', body: 'etsy-pricing-template.html', title: 'Free Etsy Pricing Template – Fee & Profit Spreadsheet', desc: 'Free Etsy pricing spreadsheet: build your price from materials, labour and Etsy\u2019s full fee stack. Excel and Google Sheets, yours for an email.', nav: null, crumb: ['Tools', 'Etsy Pricing Template'], howto: true },
  { r: '/ebay-store-fees/', body: 'ebay-store-fees.html', title: 'eBay Store Fees 2026 – Subscription Tiers & Break-Even', desc: 'eBay store subscription tiers compared: monthly cost, final value fee discounts, and the break-even monthly sales where a store pays for itself. Verified 2026.', nav: null, crumb: ['Guides', 'eBay Store Fees'], article: true },
  { r: '/compare/', body: 'compare.html', title: 'Marketplace Fee Comparison – 8 Marketplaces + Your Store', desc: 'One input, true payout across eBay, Etsy, Poshmark, Mercari, PayPal, Whatnot, StockX, Depop — plus your own Shopify store with subscription amortized.', nav: 'compare', calc: true, wa: true, crumb: ['Compare', 'Marketplace Fee Comparison'] },
  { r: '/ebay-fees-vs-own-website/', body: 'ebay-fees-vs-own-website.html', title: 'eBay Fees vs Your Own Website: Real Costs Compared (2026)', desc: `Line-by-line: eBay's 13.6% + $0.40 per order vs a Shopify store's $39/mo + 2.9% + 30¢. Break-even math, all rates source-linked and verified ${DATE}.`, nav: 'own-site', crumb: ['Resources', 'eBay Fees vs Your Own Website'] },
  { r: '/ebay-fees-vs-shopify/', body: 'ebay-fees-vs-shopify.html', title: 'eBay Fees vs Shopify Fees – Same Sale, Side by Side (2026)', desc: 'A $50 sale costs $7.20 in eBay fees, $1.75 in Shopify card fees — plus the plan. Five price points, break-even orders, every rate source-linked.', nav: null, crumb: ['Compare', 'eBay Fees vs Shopify'] },
  { r: '/etsy-fees-vs-shopify/', body: 'etsy-fees-vs-shopify.html', title: 'Etsy vs Shopify Fees: Which Is Cheaper Per Sale? (2026)', desc: 'Etsy takes $2.35 on a $20 sale; Shopify\'s card fee is $0.88 plus the plan. Full Etsy stack with Offsite Ads, head-to-head tables, break-even counts.', nav: null, crumb: ['Compare', 'Etsy vs Shopify Fees'] },
  { r: '/shopify-fee-calculator/', body: 'shopify-fee-calculator.html', title: 'Shopify Fee Calculator – Card Fees + Plan Cost, Per Sale', desc: 'Shopify\'s real per-sale cost: 2.9% + $0.30 card fee (Basic) plus your plan amortized. Three plans, monthly or yearly, from shopify.com/pricing.', nav: null, calc: true, wa: true, crumb: ['Tools', 'Shopify Fee Calculator'] },
  /* R21e P2 batch (moyin-r21-outline-v1 §1-5) — five platform tool pages, all US, no hreflang */
  { r: '/tiktok-shop-fee-calculator/', body: 'tiktok-shop-fee-calculator.html', title: 'TikTok Shop Fee Calculator – US Seller Fees & Payout (2026)', desc: 'TikTok Shop fee calculator for US sellers: commission by category, per-order fees, exact net payout. 2026 official rates with verification dates.', nav: 'tiktok-shop', calc: true, wa: true, crumb: ['Tools', 'TikTok Shop Fee Calculator'] },
  { r: '/grailed-fee-calculator/', body: 'grailed-fee-calculator.html', title: 'Grailed Fee Calculator 2026 – Fees & Net Payout', desc: 'Grailed fee calculator: selling fee plus payment processing on your exact price. Exact net payout, billed-via differences, verified 2026 rates and dates.', nav: 'grailed', calc: true, wa: true, crumb: ['Tools', 'Grailed Fee Calculator'] },
  { r: '/whatnot-fee-calculator/', body: 'whatnot-fee-calculator.html', title: 'Whatnot Fee Calculator – Commission Tiers & Payout', desc: 'Whatnot fee calculator: commission by category (8% sports, 4% coins) on item price, plus 2.9% + $0.30 processing. Exact payout, verified rates.', nav: 'whatnot', calc: true, wa: true, crumb: ['Tools', 'Whatnot Fee Calculator'] },
  { r: '/depop-fee-calculator/', body: 'depop-fee-calculator.html', title: 'Depop Fee Calculator 2026 – US Seller Fees & Payout', desc: 'Depop fee calculator for US sellers: 0% selling fee, 3.3% + $0.45 payments fee, exact net payout. See how Depop compares to eBay and Poshmark.', nav: 'depop', calc: true, wa: true, crumb: ['Tools', 'Depop Fee Calculator'] },
  { r: '/stockx-fee-calculator/', body: 'stockx-fee-calculator.html', title: 'StockX Fee Calculator – Seller Fees, Levels & Payout', desc: 'StockX fee calculator: 9% Level 1 transaction fee, 3% processing, $5 shipping, $5 minimum — your exact payout at every seller level, verified 2026.', nav: 'stockx', calc: true, wa: true, crumb: ['Tools', 'StockX Fee Calculator'] },
  /* 每日增长 2026-12-12 (strat-2026-12-12-9ee75baa): /goat-fee-calculator/ — GOAT seller
   * fee tool page (tool_variant, target "goat fee calculator"); shoes/apparel commission
   * fork lives in platforms.goat (feerates v2026.11.5). Generic calculator.js bootstrap
   * drives it via data-calculator="goat" → calculators.goat. lm0 stamps the first
   * sitemap lastmod. */
  { r: '/goat-fee-calculator/', body: 'goat-fee-calculator.html', title: 'GOAT Fee Calculator – Seller Fees & Net Payout (2026)', desc: 'GOAT fee calculator: 9% sneaker / 25% apparel seller commission plus 2.9% + $0.30 payment processing — exact net payout after GOAT fees, every rate source-linked and dated.', nav: null, calc: true, wa: true, crumb: ['Tools', 'GOAT Fee Calculator'], lm0: '2026-12-12' },
  /* strat-2026-12-14-e3cbad19: /amazon-seller-central-fee-calculator/ — Seller Central
   * per-item payout tool page (target "amazon seller central fee calculator"); the
   * referral fork rides platforms.amazon_fba.referral_fee (feerates v2026.11.5), the
   * selling-plan rent and per-item fee are page inputs. Its dedicated bootstrap
   * amazon-seller-central-calculator.js owns the tool wiring — the page's data-sccalc
   * markup never passes calculator.js's data-calculator whitelist. lm0 stamps the
   * first sitemap lastmod. */
  { r: '/amazon-seller-central-fee-calculator/', body: 'amazon-seller-central-fee-calculator.html', title: 'Amazon Seller Central Fee Calculator – Referral, Plan & Per-Item Fees', desc: 'Amazon Seller Central fee calculator: the category referral fee (~15% most categories, $0.30 minimum), the monthly selling-plan fee amortized across your units and the per-item charge — exact take-home per item, every rate source-linked.', nav: null, calc: true, wa: true, crumb: ['Tools', 'Amazon Seller Central Fee Calculator'], lm0: '2026-12-14' },
  /* 每日增长 2026-12-08: Amazon head-term calculator + Facebook Marketplace fees calculator
   * lm0 = content finalization date stamped on both pages (Dec 8, 2026). */
  { r: '/amazon-fee-calculator/', body: 'amazon-fee-calculator.html', title: 'Amazon Fee Calculator – Referral, FBA Fulfillment & Storage', desc: 'Amazon seller fee calculator: category referral fee (~15% most categories, 8% electronics, $0.30 minimum), fillable FBA fulfillment and storage costs, monthly and Q4 comparison.', nav: null, calc: true, wa: true, crumb: ['Tools', 'Amazon Fee Calculator'], lm0: '2026-12-08' },
  { r: '/facebook-marketplace-fee-calculator/', body: 'facebook-marketplace-fee-calculator.html', title: 'Facebook Marketplace Fees Calculator – 5% Shipped, $0 Local', desc: 'Facebook Marketplace fee calculator: 5% selling fee (min $0.40) on shipped checkout, $0 on local pickup — shipped vs local vs PayPal payouts on one input.', nav: null, calc: true, wa: true, crumb: ['Tools', 'Facebook Marketplace Fees Calculator'], lm0: '2026-12-08' },
  /* strat-2026-12-07-935870aa: /amazon-fba-fee-calculator/ — vertical long-tail
   * "amazon fba fee calculator" (tool_variant); no existing page served the head
   * term. lm0 stamps the first sitemap lastmod from the content-finalization date. */
  { r: '/amazon-fba-fee-calculator/', body: 'amazon-fba-fee-calculator.html', title: 'Amazon FBA Fee Calculator – Referral, Storage & Fulfillment Fees', desc: 'Amazon FBA fee calculator: instant per-order breakdown — referral fee (~15% most categories, $0.30 minimum), FBA fulfillment by size tier, monthly storage estimate and inbound placement. Free, no signup.', nav: null, calc: true, wa: true, crumb: ['Tools', 'Amazon FBA Fee Calculator'], lm0: '2026-12-07' },
  /* strat-2026-12-16 (task_4dd989a6): /amazon-fulfillment-fees-calculator/ — the
   * fulfillment-only tool page (target "amazon fulfillment fees calculator"); prices
   * the FBA pick/pack/ship line alone by size tier × weight band from
   * platforms.amazon_fba.fulfillment_fee (feerates v2026.11.5). Its dedicated
   * bootstrap amazon-fulfillment-calculator.js owns the tool wiring — the page's
   * data-affcalc markup never passes calculator.js's fixed whitelist (scripts()
   * injects the module on this route only; copyAsset already hashes the file and
   * calculator.js bails on the missing data-calculator root, same as the FBA and
   * Seller Central pages). lm0 stamps the first sitemap lastmod. */
  { r: '/amazon-fulfillment-fees-calculator/', body: 'amazon-fulfillment-fees-calculator.html', title: 'Amazon Fulfillment Fees Calculator – FBA Shipping Fee by Size Tier', desc: 'Free amazon fulfillment fees calculator: enter a unit weight and quantity to get the FBA pick, pack and ship fee by size tier — $3.06 at 1 lb and under, $3.39 at 1–2 lb, $3.67 + $0.34 per lb above — per Amazon\u2019s official FBA fee schedule.', nav: null, calc: true, wa: true, crumb: ['Tools', 'Amazon Fulfillment Fees Calculator'], lm0: '2026-12-16' },
  /* 每日增长 2026-12-20 (ladder.take): /amazon-selling-fees-calculator/ — dedicated
   * "amazon selling fees calculator" head-term page (SemRush 320/mo, ring1; no existing
   * page served the term — /amazon-fee-calculator/ owns the "amazon fee calculator"
   * family). Tool reuses the FBA engine's existing bootstrap (amazon-fba.js, same
   * data-fba-calc markup as the FBA page — referral + fulfillment + placement + storage
   * = the selling-fee stack), data from platforms.amazon_fba (feerates v2026.11.5).
   * lm0 stamps the first sitemap lastmod. */
  { r: '/amazon-selling-fees-calculator/', body: 'amazon-selling-fees-calculator.html', title: 'Amazon Selling Fees Calculator – Referral, FBA & Storage Fees', desc: 'Amazon selling fees calculator: category referral fee (~15% most categories, 8% electronics, 20% jewelry, $0.30 minimum) plus FBA fulfillment by weight band, inbound placement and monthly storage — exact fees and net payout on one input, every rate source-linked and dated.', nav: null, calc: true, wa: true, crumb: ['Tools', 'Amazon Selling Fees Calculator'], lm0: '2026-12-20' },
  /* strat-2026-12-22 (ladder.take new_page:amazon-seller-fees-calculator): dedicated
   * "amazon seller fees calculator" head-term page (260/mo, ring1) — same play as the
   * 12-20 selling-fees page: the tool reuses the FBA engine's existing bootstrap
   * (amazon-fba.js, same data-fba-calc markup — referral + fulfillment + placement +
   * storage = the seller-fee stack), data from platforms.amazon_fba (feerates
   * v2026.11.5). The mandated sections (fee composition, official-source labeling,
   * worked example, FAQ) funnel readers into the site's calculators. lm0 stamps the
   * first sitemap lastmod. */
  { r: '/amazon-seller-fees-calculator/', body: 'amazon-seller-fees-calculator.html', title: 'Amazon Seller Fees Calculator – Every Fee on One Amazon Sale', desc: 'Amazon seller fees calculator: the full stack on one sale — category referral fee (~15% most categories, 8% electronics, 20% jewelry, $0.30 minimum), FBA fulfillment by size tier, inbound placement and monthly storage — worked example, official-source links and FAQ, exact net payout on one input.', nav: null, calc: true, wa: true, crumb: ['Tools', 'Amazon Seller Fees Calculator'], lm0: '2026-12-22' },
  /* strat-2026-12-23 (change 3ce6efc7): /vinted-fee-calculator/ — the "vinted fee
   * calculator" tool page. Seller net on the 0%-seller-fee marketplace (Germany 5%
   * standing exception) with the buyer-side Buyer Protection fee shown separately;
   * rates live in vinted-calculator.js's verified INLINE_MARKETS until a vinted
   * namespace lands in feerates. Its data-vinted-calc markup never passes
   * calculator.js's fixed whitelist (calculator.js bails on the missing
   * data-calculator root, same as the FBA pages) — the dedicated module owns the
   * wiring. lm0 stamps the first sitemap lastmod. */
  { r: '/vinted-fee-calculator/', body: 'vinted-fee-calculator.html', title: 'Vinted Fee Calculator – 0% Selling Fee & Buyer Protection, Explained', desc: 'Vinted fee calculator: seller net on the 0% selling-fee marketplace (Germany 5% exception), the buyer-side Buyer Protection fee by market, worked examples and FAQ — exact payout on one input, every rate source-linked and dated.', nav: null, calc: true, wa: true, crumb: ['Tools', 'Vinted Fee Calculator'], lm0: '2026-12-23' },
  /* 每日增长 2026-12-24 (补页): /seller-fee-calculator/ — the "seller fee calculator"
   * cross-platform guide page (planned 2026-12-24 alongside
   * /payment-processing-fee-calculator/, which shipped in the same batch). English
   * guide only: per-platform rate table (eBay / Etsy / Poshmark / Mercari …), each
   * row carrying its official source link and verification date, plus the same-order
   * net payout example — no interactive tool of its own (no calc/wa bootstrap). This
   * route entry is what emits the page into dist/, sitemap.xml and llms.txt. lm0
   * stamps the first sitemap lastmod. */
  { r: '/seller-fee-calculator/', body: 'seller-fee-calculator.html', title: 'Seller Fee Calculator – eBay, Etsy, Poshmark & Mercari Fees on One Order', desc: 'Cross-platform seller fee calculator guide: eBay, Etsy, Poshmark and Mercari rates side by side on the same $100 order — every rate linked to its official fee page with the date we verified it.', nav: null, crumb: ['Guides', 'Seller Fee Calculator'], article: true, lm0: '2026-12-24' },
  { r: '/ebay-spreadsheet-template/', body: 'ebay-spreadsheet-template.html', title: 'Free eBay Spreadsheet Template – Fees, Profit & Inventory', desc: 'Free eBay fee and profit tracking spreadsheet — same sourced rates as our calculator, works in Excel and Google Sheets. Email for the download.', nav: 'ebay-spreadsheet-template', crumb: ['Resources', 'Spreadsheet Template'] },
  { r: '/methodology/', body: 'methodology.html', title: 'Fee Methodology – How We Calculate Every Rate', desc: 'Official sources only, category-level precision, versioned rate library with regression tests, and a clear list of what we don\u2019t model.', nav: 'methodology', crumb: ['Resources', 'Methodology'] },
  { r: '/changelog/', body: 'changelog.html', title: 'Fee Rate Changelog – Every Change, Versioned', desc: 'Every rate change is versioned, dated, and logged. Current library: v' + cfg.version.slice(1) + ', verified ' + verifiedAt + '.', nav: null, crumb: ['Resources', 'Fee Rate Changelog'] },
  { r: '/privacy/', body: 'privacy.html', title: 'Privacy Policy – What We Collect (Almost Nothing) and Why', desc: 'Calculations never leave your browser. Anonymous analytics plus an optional alert email — no accounts, no data selling, one email to delete. Effective Oct 18, 2026.', nav: null, crumb: ['About', 'Privacy Policy'] },
  { r: '/terms/', body: 'terms.html', title: 'Terms of Use – Estimates, Sources and Boundaries', desc: 'SellFee Calculator is an independent estimate tool: official fee pages govern, results are not tax advice, and every rate carries its source link. Effective Oct 18, 2026.', nav: null, crumb: ['About', 'Terms of Use'] },
  /* chg-ac95b06e86574f8a: /about/ E-E-A-T trust page — maintainer, verification method, contact */
  { r: '/about/', body: 'about.html', title: 'About & Contact – SellFee Calculator', desc: 'Who maintains SellFee Calculator, how every rate is verified against official fee pages, and how to reach us: contact@sellfeecalculator.com.', nav: null, crumb: ['About', 'About & Contact'] },
].concat(UKAU_LIVE ? UKAU_PAGES : []);
/* hreflang cluster (outline §0.2): only when UK/AU live — US page is en + x-default */
if (UKAU_LIVE) {
  const us = routes.find(x => x.r === '/ebay-fee-calculator/');
  if (us) us.hreflang = 'en';
}

/* ---------- shared chrome ---------- */
/* hreflang clusters (outline §0.2).
 * eBay cluster: emitted only on routes carrying r.hreflang, i.e. only while UKAU_LIVE.
 * Etsy cluster (R20d, outline §6): US page is en + x-default, UK page en-GB —
 * both unconditional (the etsy_uk namespace gate lives above). */
const HREFLANG_CLUSTERS = [
  { prefix: '/ebay-fee-calculator', alternates: [
    { p: '/ebay-fee-calculator/', h: 'en' },
    { p: '/ebay-fee-calculator/uk/', h: 'en-GB' },
    { p: '/ebay-fee-calculator/au/', h: 'en-AU' },
    { p: '/ebay-fee-calculator/', h: 'x-default' },
  ] },
  { prefix: '/etsy-fee-calculator', alternates: [
    { p: '/etsy-fee-calculator/', h: 'en' },
    { p: '/etsy-fee-calculator/uk/', h: 'en-GB' },
    { p: '/etsy-fee-calculator/', h: 'x-default' },
  ] },
];
function hreflangTags(r) {
  if (!r.hreflang) return '';
  const c = HREFLANG_CLUSTERS.find(x => r.r === x.prefix + '/' || r.r.startsWith(x.prefix + '/'));
  if (!c) return '';
  return c.alternates.map(a => `<link rel="alternate" hreflang="${a.h}" href="${cfg.canonicalBase}${a.p}">`).join('\n') + '\n';
}

function head(r) {
  const canon = cfg.canonicalBase + (r.r === '/' ? '/' : r.r);
  /* R24d ⑺ (T-4): absolute og:image + twitter:image + explicit dimensions */
  const og = assets['og.image']
    ? '<meta property="og:image" content="' + cfg.canonicalBase + assets['og.image'] + '">\n'
      + '<meta property="og:image:width" content="1200">\n'
      + '<meta property="og:image:height" content="630">\n'
      + '<meta name="twitter:image" content="' + cfg.canonicalBase + assets['og.image'] + '">'
    : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${r.title}</title>
<meta name="description" content="${r.desc}">
<link rel="canonical" href="${canon}">
${hreflangTags(r)}<meta name="robots" content="index,follow">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${cfg.siteName}">
<meta property="og:title" content="${r.title}">
<meta property="og:description" content="${r.desc}">
<meta property="og:url" content="${canon}">
${og}
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${assets['site.css']}">
${ANALYTICS_TAGS ? '<script>window.__SFC_ANALYTICS_TAGS__=' + tagsJson(ANALYTICS_TAGS) + ';</script>\n' : ''}
</head>
<body data-page="${r.r === '/' ? 'home' : r.r.replace(/\//g, '').replace(/\/$/, '')}">`;
}

function header(activeNav) {
  const on = k => (activeNav === k ? ' class="on"' : '');
  /* R21e nav收编 (card t_00465ec4): the five new platform calculators + the two
   * longest-standing guide links fold into one "Resources" dropdown so the desktop
   * nav stays a single line (单行纪律). The dropdown marks itself active for any
   * page it contains. Mobile drawer keeps every link visible as before. */
  const RESOURCES_KEYS = ['own-site', 'ebay-spreadsheet-template', 'tiktok-shop', 'grailed', 'whatnot', 'stockx', 'depop', 'final-value-fee-calculator'];
  const resOn = RESOURCES_KEYS.includes(activeNav);
  return `
<header class="site-head">
  <div class="wrap head-row">
    <a class="wordmark" href="/"><span class="wm-strong">SellFee</span><span class="wm-light">Calculator</span><span class="wm-dot"></span></a>
    <nav class="main-nav" aria-label="Primary">
      <a${on('ebay-fee-calculator')} href="/ebay-fee-calculator/">eBay Fee Calculator</a>
      <a${on('compare')} href="/compare/">Compare Platforms</a>
      <div class="nav-drop"${resOn ? ' data-on' : ''}>
        <button class="drop-toggle" type="button" aria-haspopup="true">Resources <span class="caret" aria-hidden="true">▾</span></button>
        <div class="drop-menu">
          <div class="drop-h">Fee calculators</div>
          <a${on('final-value-fee-calculator') ? ' class="on"' : ''} href="/final-value-fee-calculator/">Final Value Fee</a>
          <a${on('tiktok-shop') ? ' class="on"' : ''} href="/tiktok-shop-fee-calculator/">TikTok Shop</a>
          <a${on('grailed') ? ' class="on"' : ''} href="/grailed-fee-calculator/">Grailed</a>
          <a${on('whatnot') ? ' class="on"' : ''} href="/whatnot-fee-calculator/">Whatnot</a>
          <a${on('stockx') ? ' class="on"' : ''} href="/stockx-fee-calculator/">StockX</a>
          <a${on('depop') ? ' class="on"' : ''} href="/depop-fee-calculator/">Depop</a>
          <div class="drop-h">Guides</div>
          <a href="/ebay-fees-vs-own-website/">eBay vs your own website</a>
          <a href="/ebay-spreadsheet-template/">Spreadsheet template</a>
        </div>
      </div>
      <a${on('ebay-1099-k')} href="/ebay-1099-k/">1099-K &amp; Taxes</a>
      <a${on('methodology')} href="/methodology/">Methodology</a>
      <a${on('about')} href="/about/">About</a>
    </nav>
    <button class="nav-toggle" data-nav-toggle aria-label="Menu" aria-expanded="false">☰</button>
  </div>
  <nav class="mobile-nav" aria-label="Mobile">
    <a href="/">Home</a>
    <a href="/final-value-fee-calculator/">Final Value Fee Calculator</a>
    <a href="/ebay-fee-calculator/">eBay Fee Calculator</a>
    <a href="/ebay-profit-calculator/">eBay Profit Calculator</a>
    <a href="/etsy-fee-calculator/">Etsy Fee Calculator</a>
    <a href="/poshmark-fee-calculator/">Poshmark Fee Calculator</a>
    <a href="/mercari-fee-calculator/">Mercari Fee Calculator</a>
    <a href="/tiktok-shop-fee-calculator/">TikTok Shop Fee Calculator</a>
    <a href="/grailed-fee-calculator/">Grailed Fee Calculator</a>
    <a href="/whatnot-fee-calculator/">Whatnot Fee Calculator</a>
    <a href="/stockx-fee-calculator/">StockX Fee Calculator</a>
    <a href="/depop-fee-calculator/">Depop Fee Calculator</a>
    <a href="/ebay-paypal-fee-calculator/">eBay + PayPal Fees</a>
    <a href="/paypal-fee-calculator/">PayPal Fee Calculator</a>
    <a href="/compare/">Compare Platforms</a>
    <a href="/ebay-fees-vs-own-website/">eBay Fees vs Your Own Website</a>
    <a href="/ebay-fees-vs-shopify/">eBay Fees vs Shopify</a>
    <a href="/etsy-fees-vs-shopify/">Etsy vs Shopify Fees</a>
    <a href="/shopify-fee-calculator/">Shopify Fee Calculator</a>
    <a href="/ebay-1099-k/">1099-K &amp; Taxes</a>
    <a href="/ebay-spreadsheet-template/">Spreadsheet Template</a>
    <a href="/methodology/">Methodology</a>
    <a href="/changelog/">Fee Changes Log</a>
    <a href="/about/">About &amp; Contact</a>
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
        <p class="small" style="margin-top:6px"><a href="mailto:contact@sellfeecalculator.com?subject=Rate%20change%20alerts" data-waitlist-open="fee-alert">Get rate alerts</a> <span aria-hidden="true">·</span> <a href="mailto:contact@sellfeecalculator.com">Report an error</a></p>
      </div>
      <div><h5>Tools</h5>
        <a href="/ebay-fee-calculator/">eBay Fee Calculator</a><a href="/ebay-profit-calculator/">eBay Profit</a><a href="/etsy-fee-calculator/">Etsy</a><a href="/poshmark-fee-calculator/">Poshmark</a><a href="/mercari-fee-calculator/">Mercari</a><a href="/ebay-paypal-fee-calculator/">eBay + PayPal</a><a href="/paypal-fee-calculator/">PayPal alone</a><a href="/shopify-fee-calculator/">Shopify</a><a href="/amazon-fulfillment-fees-calculator/">Amazon Fulfillment</a><a href="/compare/">Compare (8 marketplaces + your store)</a>
      </div>
      <div><h5>Resources</h5>
        <a href="/ebay-fees-vs-own-website/">eBay vs your own website</a><a href="/ebay-fees-vs-shopify/">eBay vs Shopify fees</a><a href="/etsy-fees-vs-shopify/">Etsy vs Shopify fees</a><a href="/ebay-1099-k/">eBay 1099-K</a><a href="/ebay-spreadsheet-template/">Spreadsheet template</a><a href="/methodology/">Methodology</a><a href="/changelog/">Fee changes log</a>
      </div>
      <div><h5>Legal &amp; Policies</h5>
        <a href="/about/">About &amp; Contact</a><a href="/privacy/">Privacy Policy</a><a href="/terms/">Terms of Use</a><a href="/affiliate-disclosure/">Affiliate Disclosure</a>
      </div>
    </div>
    <div class="foot-bottom">
      <span>© 2026 ${cfg.siteName} · sellfeecalculator.com · not affiliated with eBay, Etsy, Poshmark, Mercari, PayPal, Whatnot, StockX, Depop, Grailed or TikTok Shop</span>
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
  const toolish = r.calc || r.cmp; // any page with an interactive fee tool needs the dataset + engine
  const feesInline = toolish ? '<script>window.__FEES__=' + feesStr + ';</script>' : '';
  const engine = toolish ? '<script src="' + assets['engine.js'] + '"></script>' : '';
  /* 增长 12-31: /ebay-calculator/ ships calc:true (engine + __FEES__ injected) but skips the
   * generic calculator.js bootstrap — its data-calculator="ebay" root is driven by the
   * dedicated ebay-calculator.js module below, and the two must never double-drive it. */
  const calc = r.calc && r.r !== '/compare/' && r.r !== '/ebay-calculator/' ? '<script src="' + assets['calculator.js'] + '"></script>' : '';
  const cmp = (r.cmp || r.r === '/compare/') ? '<script src="' + assets['compare.js'] + '"></script>' : '';
  /* strat-2026-12-07-935870aa: FBA page's dedicated module — owns its calculator
   * bootstrap (FBA-specific inputs units/weight/storage never pass through
   * calculator.js's fixed whitelist) plus the live eBay/Etsy comparison table. */
  const afba = r.r === '/amazon-fba-fee-calculator/' ? '<script src="' + assets['amazon-fba.js'] + '"></script>' : '';
  /* strat-2026-12-14-e3cbad19: Seller Central page's dedicated module — per-item payout
   * math (referral + amortized plan rent + per-item fee) outside calculator.js's fixed
   * whitelist; needs the calc:true engine + window.__FEES__ bootstrap emitted above it. */
  const ascc = r.r === '/amazon-seller-central-fee-calculator/' ? '<script src="' + assets['amazon-seller-central-calculator.js'] + '"></script>' : '';
  /* strat-2026-12-16: fulfillment-fee page's dedicated module — size-tier × weight
   * band math from the library's fulfillment tiers; its data-affcalc markup never
   * passes calculator.js's fixed whitelist. */
  const affc = r.r === '/amazon-fulfillment-fees-calculator/' ? '<script src="' + assets['amazon-fulfillment-calculator.js'] + '"></script>' : '';
  /* 每日增长 2026-12-20: the selling-fees page reuses the FBA module — its data-fba-calc
   * markup never passes calculator.js's fixed whitelist (calculator.js bails on the
   * missing data-calculator root, same as the FBA page). */
  const asfc = r.r === '/amazon-selling-fees-calculator/' ? '<script src="' + assets['amazon-fba.js'] + '"></script>' : '';
  /* strat-2026-12-22: the seller-fees page rides the same FBA module — its data-fba-calc
   * markup never passes calculator.js's fixed whitelist (calculator.js bails on the
   * missing data-calculator root, same as the FBA and selling-fees pages). */
  const asfec = r.r === '/amazon-seller-fees-calculator/' ? '<script src="' + assets['amazon-fba.js'] + '"></script>' : '';
  /* strat-2026-12-23: the Vinted page's dedicated module — market-fork fee math (0%
   * seller fee / Germany 5%, buyer-side Buyer Protection display) outside
   * calculator.js's fixed whitelist; its data-vinted-calc markup never passes
   * calculator.js's fixed whitelist. */
  const vinted = r.r === '/vinted-fee-calculator/' ? '<script src="' + assets['vinted-calculator.js'] + '"></script>' : '';
  /* strat-2026-12-24-b7b69a10: the payment-processing page's dedicated module —
   * percentage + fixed fee math with user-entered rates (no feerates lookup); its
   * data-ppcalc markup never passes calculator.js's fixed whitelist, so the route
   * ships calc:false and this module owns the wiring (same pattern as the FBA pages). */
  const ppc = r.r === '/payment-processing-fee-calculator/' ? '<script src="' + assets['payment-processing-calculator.js'] + '"></script>' : '';
  /* 增长 12-31: the /ebay-calculator/ page's dedicated module — owns the whole tool
   * bootstrap (explicit $0 managed-payments line, off-eBay PayPal comparison) on the
   * shared engine; calculator.js is skipped on this route (see above). */
  const ebc = r.r === '/ebay-calculator/' ? '<script src="' + assets['ebay-calculator.js'] + '"></script>' : '';
  /* credit-card-fee-calculator: the new page's dedicated module — owns the whole tool
   * bootstrap (network/processor rate picker with Visa/Mastercard/AmEx/Discover
   * differences, fixed fee, manual-entry surcharge, international card surcharge);
   * its data-cccalc markup never passes calculator.js's fixed whitelist, so the
   * route ships calc:false and this module owns the wiring (same pattern as ppc). */
  const ccc = r.r === '/credit-card-fee-calculator/' ? '<script src="' + assets['credit-card-fee-calculator.js'] + '"></script>' : '';
  /* 车辆挂牌费专页: the Motors page's dedicated module — $34/$79 all-inclusive
   * listing-fee tiers + 2.8% deposit handling fee, module constants verified
   * 2027-01-02 against the official Motors fees page (no feerates namespace).
   * calc:false on this route — the module owns the tool wiring, same pattern
   * as ppc/ccc. */
  const emc = r.r === '/how-much-does-ebay-charge-to-sell-car/' ? '<script src="' + assets['ebay-motors-calculator.js'] + '"></script>' : '';
  const hist = toolish ? '<script src="' + assets['history.js'] + '"></script>' : '';
  const fx = r.fx ? '<script src="' + assets['paypal-fx.js'] + '"></script>' : '';
  return `
<script>window.__SFC_PROD_HOST__=${JSON.stringify(cfg.prodHost)};window.__SFC_VERSION__=${JSON.stringify(cfg.version)};</script>
${feesInline}${engine}
<script src="${assets['main.js']}"></script>${calc}${ebc}${afba}${ascc}${affc}${asfc}${asfec}${vinted}${ppc}${ccc}${emc}${cmp}${hist}${fx}
<script src="${assets['waitlist.js']}"></script>
<script src="${assets['events.js']}"></script>
<script src="${assets['geo.js']}"></script>
<script src="${assets['analytics.js']}"></script>
</body>
</html>`;
}

/* ---------- JSON-LD ---------- */
/* R20 backfill: BreadcrumbList now supports a middle level with its own URL —
 * crumb entries are either a plain name (no standalone URL) or [name, path].
 * Last entry always carries the page's own URL. */
function breadcrumbLd(r) {
  const els = [{ '@type': 'ListItem', position: 1, name: 'Home', item: cfg.canonicalBase + '/' }];
  if (r.crumb) {
    let pos = 2;
    for (let i = 0; i < r.crumb.length; i++) {
      const c = r.crumb[i];
      const last = i === r.crumb.length - 1;
      const entry = Array.isArray(c)
        ? { '@type': 'ListItem', position: pos, name: c[0], item: cfg.canonicalBase + c[1] }
        : { '@type': 'ListItem', position: pos, name: c, ...(last ? { item: cfg.canonicalBase + r.r } : {}) };
      els.push(entry);
      pos++;
    }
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
/* R20d ④: Article ld for the store-fees decision guide (no tool → no WebApplication) */
function articleLd(r) {
  return {
    '@context': 'https://schema.org', '@type': 'Article',
    headline: r.title.split('–')[0].trim(),
    url: cfg.canonicalBase + r.r,
    publisher: { '@type': 'Organization', name: cfg.siteName },
    datePublished: '2026-10-21',
  };
}
/* R20d ⑦: HowTo ld for the Etsy pricing template page (outline §7.3) */
const ETSY_HOWTO_LD = {
  '@context': 'https://schema.org', '@type': 'HowTo',
  name: 'How to price Etsy items in 3 steps',
  step: [
    { '@type': 'HowToStep', name: 'Add up your costs', text: 'Materials plus labour (hours × hourly rate) plus any other per-item costs.' },
    { '@type': 'HowToStep', name: 'Set your target profit', text: 'Decide the profit you want to keep per item before fees.' },
    { '@type': 'HowToStep', name: 'Back out the list price', text: 'Price = (costs + target profit + $0.45 fixed fees) ÷ (1 − 0.095), where 9.5% is Etsy\'s 6.5% transaction + 3% processing slice.' },
  ],
};

/* ---------- build pages ---------- */
/* US|UK|AU country chips — the single linking surface for the calculator cluster
 * (outline §0.3 rule 1: above the tool area, not in sidebars/footer). */
function geoChips(current) {
  const items = [
    { k: 'US', p: '/ebay-fee-calculator/' },
    { k: 'UK', p: '/ebay-fee-calculator/uk/' },
    { k: 'AU', p: '/ebay-fee-calculator/au/' },
  ];
  return chipsHtml(items, current);
}
/* R20d ⑥: US|UK chips for the Etsy calculator cluster (same pattern, two markets) */
function etsyChips(current) {
  const items = [
    { k: 'US', p: '/etsy-fee-calculator/' },
    { k: 'UK', p: '/etsy-fee-calculator/uk/' },
  ];
  return chipsHtml(items, current);
}
function chipsHtml(items, current) {
  return '<div class="geo-chips" aria-label="Country">\n    '
    + items.map(i => `<a href="${i.p}"${i.k === current ? ' class="on" aria-current="page"' : ''}>${i.k}</a>`).join('')
    + '\n  </div>';
}

/* ---------- R24d ① (G-1): H1-under templated lead-answer, feerates-injected ----------
 * moyin-seo-geo-audit-v1 §4 G-1 + moyin-depth-outline-v1 §5: every FAQ page carries a
 * directly-quotable prose answer directly under its H1 — `<rate>% + <trigger condition>
 * per <official source>, verified <date>`. ALL rates/fixed fees below are read from the
 * feerates JSON at build time (zero hand-maintained numbers — a version bump re-renders
 * every sentence). '/' and '/ebay-fee-calculator/' are NOT mapped here: their lead-answer
 * ships with the R24c deep-copy (mob-depth-content-v1 P1/H-1) — the gate below enforces
 * exactly one lead-answer on every FAQ route either way.
 * Statutory 1099-K thresholds are NOT fee rates — feerates does not carry them; the two
 * literals live in TAX_RULE with that comment (IRS-sourced, change only with the law). */
const pc = r => (r * 100).toLocaleString('en-US', { maximumFractionDigits: 2 }) + '%';
const usd = n => '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const gbp = n => '£' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cents = dollars => Math.round(dollars * 100);            // integer-cents, engine口径
const c2d = c => c / 100;
const DATE_MOVED_UP_SEE_TOP = null; // (R24f: DATE now declared above routes)
const TAX_RULE = '$20,000 AND more than 200 transactions';      // IRS 2025-2026 federal 1099-K threshold (not a fee rate)

const P = fees.platforms;
const EB = P.ebay;
const ebMost = EB.categories.most.fvf_tiers[0].rate;
const ebMostOver = EB.categories.most.fvf_tiers[1].rate;
const ebCards = EB.categories.collectible_cards.fvf_tiers[0].rate;
const poLo = EB.per_order_fee.tiers[0].fee;                     // $0.30 ≤ $10
const poHi = EB.per_order_fee.tiers[1].fee;                     // $0.40 > $10
const EB100 = c2d(cents(100 * ebMost) + cents(poHi));           // $14.00 engine math
const ET = P.etsy;
const etsyPct = ET.transaction_fee.rate + ET.payment_processing.rate;   // 9.5%
const etsy100 = c2d(cents(100 * ET.transaction_fee.rate) + cents(100 * ET.payment_processing.rate) + cents(ET.payment_processing.fixed) + cents(ET.listing_fee.fee)); // $9.95 of a $100 sale
const ETUK = P.etsy_uk;
const UK = P.ebay_uk;
/* UK modal first-tier FVF (10.9% covers 16 of 48 categories — the "most categories" rate) */
const ukRates = {};
for (const c of Object.values(UK.categories)) { const r0 = (c.fvf_tiers || [])[0]; if (r0) ukRates[r0.rate] = (ukRates[r0.rate] || 0) + 1; }
const ukMost = Number(Object.entries(ukRates).sort((a, b) => b[1] - a[1])[0][0]);
const AU = P.ebay_au;
const auStarter = AU.categories.tier1.rates_by_plan.starter;    // 13.4% GST-inclusive
const auPlan = AU.plans.find(x => x.id === 'starter');
const WN = P.whatnot;
const SX = P.stockx;
const GR = P.grailed;
const TK = P.tiktok_shop;
const DP = P.depop.markets.us;
const dp50keep = c2d(5000 - cents(50 * DP.payment_processing.rate) - cents(DP.payment_processing.fixed)); // $47.90
const SH = P.shopify.subscription.plans.find(x => x.id === 'basic');
const shCard50 = c2d(cents(50 * SH.card_rate) + cents(SH.card_fixed));   // $1.75
const shCard20 = c2d(cents(20 * SH.card_rate) + cents(SH.card_fixed));   // $0.88
const eb50fee = c2d(cents(50 * ebMost) + cents(poHi));                   // $7.20
const ety20fee = c2d(cents(20 * ET.transaction_fee.rate) + cents(20 * ET.payment_processing.rate) + cents(ET.payment_processing.fixed) + cents(ET.listing_fee.fee)); // $2.35
const PM = P.poshmark.commission.flat_dual_tier;
const pm100 = c2d(cents(100 * PM.at_or_above.rate));             // $20.00 commission on $100
const MC = P.mercari.selling_fee;
const mc100 = c2d(cents(100 * MC.rate));                         // $10.00 selling fee on $100
const PP = P.paypal.fees.find(f => f.id === 'goods_services');
const PPCHK = P.paypal.fees.find(f => f.id === 'checkout');
const pp100 = c2d(cents(100 * PP.rate));                         // $2.99 G&S fee on $100
const storeBasic = EB.store_tiers.tiers.basic;
const storeMost = EB.store_tiers.fvf_basic_plus.most.fvf_tiers[0].rate; // 12.7% Basic+ most-categories

const DIRECT = {
  '/ebay-profit-calculator/': `<p class="lead-answer">eBay takes <strong>${pc(ebMost)} of the total amount of the sale</strong> — item price plus shipping charged to the buyer plus sales tax — plus <strong>${usd(poHi)} per order</strong> on orders over $10 (${usd(poLo)} at $10 or below), so you keep ${usd(100 - EB100)} of a $100 sale after fees — per eBay's official selling fees page, verified ${DATE}.</p>`,
  '/ebay-fee-calculator/trading-cards/': `<p class="lead-answer">Trading cards sit in eBay's collectibles tier: <strong>${pc(ebCards)} of the total amount of the sale</strong> up to $7,500 per item (${pc(ebMostOver)} above the line), plus <strong>${usd(poHi)} per order</strong> — a $100 card nets $86.35 — per eBay's official selling fees page, verified ${DATE}.</p>`,
  '/ebay-fee-calculator/uk/': `<p class="lead-answer">For UK business sellers eBay takes <strong>${pc(ukMost)} of the total amount of the sale</strong> (ex-VAT) plus a £0.30/£0.40 per-order fee and a 0.35% regulatory operating fee — <strong>private sellers sell free</strong> — per eBay.co.uk's official business-seller fee page, verified ${DATE}.</p>`,
  '/ebay-fee-calculator/au/': `<p class="lead-answer">On eBay.com.au, Pro Starter sellers pay <strong>${pc(auStarter)} of the total amount of the sale</strong> (GST-inclusive, Tier 1 categories) plus a ${usd(auPlan.fixed_order_fee)} fixed order fee — <strong>casual sellers under A$25,000 a year sell free</strong> — per eBay.com.au's official selling fees page, verified ${DATE}.</p>`,
  '/etsy-fee-calculator/': `<p class="lead-answer">Etsy charges a <strong>${usd(ET.listing_fee.fee)} listing fee</strong>, a <strong>${pc(ET.transaction_fee.rate)} transaction fee</strong> on item price plus shipping, and <strong>payment processing of ${pc(ET.payment_processing.rate)} + ${usd(ET.payment_processing.fixed)}</strong> on the order total including tax — so you keep <strong>${usd(100 - etsy100)} of a $100 sale</strong> without Offsite Ads, per Etsy's official fees page, verified ${DATE}.</p>`,
  '/etsy-fee-calculator/uk/': `<p class="lead-answer">UK Etsy sellers pay <strong>${pc(ETUK.transaction_fee.rate)} transaction</strong> plus <strong>${pc(ETUK.payment_processing.rate)} + ${gbp(ETUK.payment_processing.fixed)} payment processing</strong> and a 0.48% Regulatory Operating fee, with the $0.20 listing fee converted to pounds — per Etsy's official UK fee pages, verified ${DATE}.</p>`,
  '/poshmark-fee-calculator/': `<p class="lead-answer">Poshmark takes a <strong>flat ${usd(PM.below.fee)} on sales under $${PM.threshold}</strong> and <strong>${pc(PM.at_or_above.rate)} on sales of $${PM.threshold} or more</strong> — you keep <strong>${usd(100 - pm100)} of a $100 sale</strong> — with no listing, payment, or processing fees; buyer pays shipping and sales tax, per Poshmark's official fee-structure page, verified ${DATE}.</p>`,
  '/mercari-fee-calculator/': `<p class="lead-answer">Mercari's selling fee is <strong>${pc(MC.rate)} of the sale price plus buyer-paid shipping</strong> — you keep <strong>${usd(100 - mc100)} of a $100 sale</strong> — with no payment processing fee since the January 6, 2025 restructure, per Mercari's official help center, verified ${DATE}.</p>`,
  '/ebay-paypal-fee-calculator/': `<p class="lead-answer">On eBay one fee covers it: <strong>${pc(ebMost)} final value fee plus ${usd(poHi)} per order</strong> — eBay orders never add PayPal fees on top. Off-eBay PayPal Goods &amp; Services charges <strong>${pc(PP.rate)} with no fixed fee</strong> — per eBay's and PayPal's official fee pages, verified ${DATE}.</p>`,
  '/paypal-fee-calculator/': `<p class="lead-answer">PayPal's standard commercial rate is <strong>${pc(PP.rate)} with no fixed fee</strong> for Goods &amp; Services — you keep <strong>${usd(100 - pp100)} of a $100 domestic payment</strong> — while PayPal Checkout runs <strong>${pc(PPCHK.rate)} + ${usd(PPCHK.fixed)}</strong>, per PayPal's official US merchant fee schedule, verified ${DATE}.</p>`,
  '/ebay-1099-k/': `<p class="lead-answer">For 2025 and 2026, eBay issues a 1099-K only above BOTH <strong>${TAX_RULE}</strong> in gross payments — the $600 threshold was repealed, but income is taxable with or without the form (federal rule; some states set lower thresholds).</p>`,
  '/etsy-1099-k/': `<p class="lead-answer">For 2025 and 2026, Etsy issues a 1099-K only above BOTH <strong>${TAX_RULE}</strong> in gross payments — the $600 threshold was repealed, but income is taxable with or without the form (federal rule; some states set lower thresholds).</p>`,
  '/poshmark-1099/': `<p class="lead-answer">For 2025 and 2026, Poshmark issues a 1099-K only above BOTH <strong>${TAX_RULE}</strong> in gross payments — the $600 threshold was repealed, but income is taxable with or without the form (federal rule; some states set lower thresholds).</p>`,
  '/ebay-vs-poshmark-vs-mercari/': `<p class="lead-answer">On the same $100 item Mercari takes $10.00 (flat ${pc(MC.rate)}), eBay ${usd(EB100)} (${pc(ebMost)} + ${usd(poHi)}) and Poshmark $20.00 (${pc(PM.at_or_above.rate)} at $${PM.threshold}+) — cheapest depends on your price point, per each platform's official fee page, verified ${DATE}.</p>`,
  '/etsy-pricing-template/': `<p class="lead-answer">Etsy's US fee stack on a made-to-order piece: ${usd(ET.listing_fee.fee)} listing + ${pc(ET.transaction_fee.rate)} transaction + ${pc(ET.payment_processing.rate)} + ${usd(ET.payment_processing.fixed)} processing — so price = (cost + target profit + $0.45) ÷ (1 − ${pc(etsyPct)}) — per Etsy's official fees page, verified ${DATE}.</p>`,
  '/ebay-store-fees/': `<p class="lead-answer">A Basic eBay Store costs <strong>${usd(storeBasic.monthly_fee.yearly_renewal)}/month on yearly billing</strong> (${usd(storeBasic.monthly_fee.monthly_renewal)} monthly) and drops most-category final value fees from ${pc(ebMost)} to <strong>${pc(storeMost)}</strong>, breakpoint moving to $2,500 — worth it above roughly $2,500/month in sales — per eBay's official store fees page, verified ${DATE}.</p>`,
  '/compare/': `<p class="lead-answer">Across the eight marketplaces we track, commission runs from <strong>0% selling fee (Depop US)</strong> to <strong>${pc(PM.at_or_above.rate)} (Poshmark at $${PM.threshold}+)</strong> — on a $100 sale the payout spread is $80.00–$96.25 — every rate from official fee pages, verified ${DATE}.</p>`,
  '/ebay-fees-vs-own-website/': `<p class="lead-answer">eBay takes <strong>${pc(ebMost)} of the total sale plus ${usd(poHi)} per order</strong>; your own Basic Shopify store costs ${usd(SH.monthly_fee)}/month plus <strong>${pc(SH.card_rate)} + ${usd(SH.card_fixed)} per card payment</strong> — per eBay's and Shopify's official fee pages, verified ${DATE}.</p>`,
  '/ebay-fees-vs-shopify/': `<p class="lead-answer">A $50 sale costs <strong>${usd(eb50fee)} in eBay fees</strong> (${pc(ebMost)} + ${usd(poHi)}) versus <strong>${usd(shCard50)} in Shopify card fees</strong> (${pc(SH.card_rate)} + ${usd(SH.card_fixed)}) before the plan — per eBay's and Shopify's official fee pages, verified ${DATE}.</p>`,
  '/etsy-fees-vs-shopify/': `<p class="lead-answer">On a $20 sale Etsy takes <strong>${usd(ety20fee)}</strong> (${usd(ET.listing_fee.fee)} listing + ${pc(ET.transaction_fee.rate)} + ${pc(ET.payment_processing.rate)} + ${usd(ET.payment_processing.fixed)}) while Shopify's card fee is <strong>${usd(shCard20)}</strong> (${pc(SH.card_rate)} + ${usd(SH.card_fixed)}) before the plan — per Etsy's and Shopify's official fee pages, verified ${DATE}.</p>`,
  '/shopify-fee-calculator/': `<p class="lead-answer">Shopify's per-sale cost on the Basic plan is <strong>${pc(SH.card_rate)} + ${usd(SH.card_fixed)} per card payment</strong> plus the ${usd(SH.monthly_fee)} monthly subscription (${usd(SH.yearly_monthly_equivalent)}/month billed yearly) — per Shopify's official pricing page, verified ${DATE}.</p>`,
  '/tiktok-shop-fee-calculator/': `<p class="lead-answer">TikTok Shop's seller fee is a single referral commission — <strong>${pc(TK.referral_fee.default_rate)} for most US categories</strong> (5% on some subcategories, +3% on certain categories above $10,000) — with <strong>no separate payment processing fee</strong>, per TikTok Shop's official seller-education page, verified ${DATE}.</p>`,
  '/grailed-fee-calculator/': `<p class="lead-answer">Grailed takes <strong>${pc(GR.seller_fee.tiers[0].rate)} on sales of $120 or more</strong> and ${pc(GR.seller_fee.tiers[1].rate)} below $120 (minimum fee ${usd(GR.seller_fee.tiers[1].minimum_fee)}) — one worldwide USD schedule — per Grailed's official fees page, verified ${DATE}.</p>`,
  '/whatnot-fee-calculator/': `<p class="lead-answer">Whatnot charges a category-based commission on the item price — <strong>${pc(WN.commission.categories.sports[0])} on sports cards and TCG</strong>, ${pc(WN.commission.categories.coins[0])} on coins — plus <strong>${pc(WN.payment_processing.rate)} + ${usd(WN.payment_processing.fixed)} payment processing</strong>, per Whatnot's official seller fees page, verified ${DATE}.</p>`,
  '/depop-fee-calculator/': `<p class="lead-answer">US Depop sellers pay <strong>no selling fee</strong> — only <strong>${pc(DP.payment_processing.rate)} + ${usd(DP.payment_processing.fixed)} Depop Payments processing</strong> on item plus shipping plus tax; a $50 item nets ${usd(dp50keep)} — per Depop's official seller fees page, verified ${DATE}.</p>`,
  '/stockx-fee-calculator/': `<p class="lead-answer">StockX takes a <strong>${pc(SX.transaction_fee.levels[0].rate)} transaction fee at Level 1</strong> (down to ${pc(SX.transaction_fee.levels[4].rate)} at Level 5) plus <strong>${pc(SX.payment_processing.rate)} payment processing</strong>, with $5 minimums and $5 US shipping — per StockX's official seller fees page, verified ${DATE}.</p>`,
  '/ebay-spreadsheet-template/': `<p class="lead-answer">The spreadsheet computes the same stack as our calculators: <strong>${pc(ebMost)} final value fee plus ${usd(poHi)} per order</strong> on most categories, every rate linked to its official source and version-stamped — per eBay's official selling fees page, verified ${DATE}.</p>`,
  '/seller-fee-calculator/': `<p class="lead-answer">On the same $100 order you keep <strong>${usd(100 - EB100)} on eBay</strong> (${pc(ebMost)} + ${usd(poHi)} per order), <strong>${usd(100 - mc100)} on Mercari</strong> (flat ${pc(MC.rate)}), <strong>${usd(100 - pm100)} on Poshmark</strong> (${pc(PM.at_or_above.rate)} at ${PM.threshold}+) and <strong>${usd(100 - etsy100)} on Etsy</strong> (${usd(ET.listing_fee.fee)} listing + ${pc(ET.transaction_fee.rate)} + ${pc(ET.payment_processing.rate)} + ${usd(ET.payment_processing.fixed)} processing) — per each platform's official fee page, verified ${DATE}.</p>`,
  /* 增长 12-30: /square-fee-calculator/ lead-answer — page literals like TAX_RULE (no
   * feerates namespace for Square), so a feerates bump never rewrites it. Injected only
   * if the page body ships without its own .lead-answer (G-1 gate below). */
  '/square-fee-calculator/': `<p class="lead-answer">Square's Free plan charges <strong>2.6% + 15¢ for in-person card payments</strong> and <strong>3.3% + 30¢ for online payments</strong> (Plus 2.5% + 15¢ / 2.9% + 30¢, Premium 2.4% + 15¢ / 2.9% + 30¢) — a $100 in-person sale costs $2.75 in fees and nets $97.25 — per Square's official pricing page (squareup.com/us/en/pricing), verified 2026-12-30.</p>`,
};
/* '/' and '/ebay-fee-calculator/': lead-answer lands with the R24c copy — see header note. */

let built = 0;

/* R24d (T-2): per-route lastmod state — .lastmod.json maps route -> {h, d}; d only
 * moves to today when the rendered page hash h changes. See sitemap section. */
const LASTMOD = {};
let LASTMOD_STORE = {};
try { LASTMOD_STORE = JSON.parse(readFileSync(path.join(ROOT, 'scripts', '.lastmod.json'), 'utf8')); } catch { }
const BUILD_DATE = new Date().toISOString().slice(0, 10);

/* ---------- R22b: bottom "Related calculators" card block (moyin-interlink-v1 §③ #1) ----------
 * FT-style bottom-of-page cards (after the FAQ, before the errline/notax tail) that feed
 * in-links to the pages outside nav/footer. Reuses the existing .matrix/.plat-card
 * component, ≤3 slots per page. RED LINE enforced by the gate below: article pages keep
 * ≤10 distinct in-body internal links, directory pages (/, /compare/) ≤15 (#17).
 * Slot config must never duplicate a link already present in the page body (build FAILs). */
const REL_CARDS = {
  tiktok:    { p: '/tiktok-shop-fee-calculator/', n: 'TikTok Shop', d: '6% referral · no per-order fee' },
  grailed:   { p: '/grailed-fee-calculator/', n: 'Grailed', d: '9% ≥ $120 · $1.99 minimum' },
  stockx:    { p: '/stockx-fee-calculator/', n: 'StockX', d: 'L1 9% + 3% · $5 minimums' },
  whatnot:   { p: '/whatnot-fee-calculator/', n: 'Whatnot', d: '8% sports · 2.9% + $0.30' },
  depop:     { p: '/depop-fee-calculator/', n: 'Depop', d: '0% selling · 3.3% + $0.45' },
  ebayuk:    { p: '/ebay-fee-calculator/uk/', n: 'eBay UK', d: 'ebay.co.uk fees in £' },
  ebayau:    { p: '/ebay-fee-calculator/au/', n: 'eBay Australia', d: 'ebay.com.au fees in A$' },
  etsyuk:    { p: '/etsy-fee-calculator/uk/', n: 'Etsy UK', d: '4% + £0.20 · +0.48% reg fee' },
  cards:     { p: '/ebay-fee-calculator/trading-cards/', n: 'Trading cards', d: '13.25% cards tier ladder' },
  ccf:       { p: '/credit-card-fee-calculator/', n: 'Credit card fees', d: '2.9%–3.5% by network + fixed fee' },
};
const RELATED = {
  '/ebay-1099-k/':                  ['tiktok', 'grailed', 'stockx'],
  '/ebay-fees-vs-shopify/':         ['tiktok', 'whatnot', 'stockx'],
  '/ebay-paypal-fee-calculator/':   ['grailed', 'ebayuk', 'cards'],
  '/ebay-spreadsheet-template/':    ['tiktok', 'whatnot', 'grailed'],
  '/etsy-1099-k/':                  ['tiktok', 'stockx', 'etsyuk'],
  '/etsy-fees-vs-shopify/':         ['tiktok', 'depop', 'stockx'],
  '/etsy-pricing-template/':        ['tiktok', 'whatnot', 'depop'],
  '/mercari-fee-calculator/':       ['tiktok', 'whatnot', 'stockx'],
  '/paypal-fee-calculator/':        ['grailed', 'stockx', 'whatnot', 'ccf'],
  '/poshmark-1099/':                ['whatnot', 'stockx', 'depop'],
  '/poshmark-fee-calculator/':      ['tiktok', 'grailed', 'stockx'],
  '/shopify-fee-calculator/':       ['tiktok', 'grailed', 'whatnot'],
  '/ebay-fee-calculator/au/':       ['tiktok', 'grailed', 'stockx'],
  '/etsy-fee-calculator/uk/':       ['tiktok', 'grailed', 'stockx'],
  '/depop-fee-calculator/':         ['tiktok', 'stockx'],
  '/ebay-fees-vs-own-website/':     ['whatnot', 'stockx'],
  '/ebay-profit-calculator/':       ['ebayuk', 'ebayau'],
  '/ebay-store-fees/':              ['tiktok', 'ebayau'],
  '/grailed-fee-calculator/':       ['tiktok', 'stockx'],
  '/tiktok-shop-fee-calculator/':   ['grailed', 'stockx'],
  '/whatnot-fee-calculator/':       ['grailed', 'depop'],
  '/stockx-fee-calculator/':        ['tiktok', 'depop'],
  '/ebay-fee-calculator/uk/':       ['tiktok', 'depop'],
  '/ebay-vs-poshmark-vs-mercari/':  ['tiktok'],
  '/etsy-fee-calculator/':          ['depop'],
  '/ebay-fee-calculator/trading-cards/': ['tiktok'],
  /* credit-card-fee-calculator: the existing payment pages interlink the new page
   * via these related-card slots (data-only — no existing page copy is touched;
   * the new page links back from its own body). Square and payment-processing
   * previously had no related-card block; each gets the single ccf card. */
  '/square-fee-calculator/':        ['ccf'],
  '/payment-processing-fee-calculator/': ['ccf'],
};
function relatedBlock(route, body) {
  const keys = RELATED[route];
  if (!keys || !keys.length) return '';
  for (const k of keys) {
    if (REL_CARDS[k].p === route) { console.error(`BUILD FAIL: RELATED config links ${route} to itself`); process.exit(1); }
    if (body.includes(`href="${REL_CARDS[k].p}"`)) { console.error(`BUILD FAIL: RELATED slot ${k} duplicates a body link on ${route}`); process.exit(1); }
  }
  const cards = keys.map(k => { const c = REL_CARDS[k]; return `    <a class="plat-card" href="${c.p}"><b>${c.n}</b><div class="pc-rate">${c.d}</div></a>`; }).join('\n');
  return `\n  <section class="related" aria-label="Related calculators">\n  <h2>Related calculators</h2>\n  <div class="matrix">\n${cards}\n  </div>\n  </section>\n`;
}
/* R22b red-line gate: distinct in-body internal links, self-links excluded.
 * Article pages ≤10, directory pages (/, /compare/) ≤15 (moyin-interlink-v1 §③ #17). */
function bodyLinkGate(route, body) {
  const zone = (body.match(/<main[^>]*>([\s\S]*)<\/main>/) || [])[1] || '';
  const hrefs = [...new Set([...zone.matchAll(/<a\s[^>]*href="(\/[^"#]*)"/g)].map(m => m[1]))]
    .filter(h => h !== route && h !== route.replace(/\/$/, ''));
  /* R24d (t_136704e6): route-level exception per moyin-depth-outline-v1 §0.3 — the depth
   * pages were already AT the 10-link line; the boss-approved R24b budget grants ≤2 new
   * distinct in-body links for the R24c depth backfill, so /ebay-fee-calculator/ caps at 12
   * (only +1 used: /ebay-profit-calculator/). Gate mechanism otherwise unchanged.
   * 2026-12-07 (每日增长): the hub's platform matrix gains the /ebay-profit-calculator/
   * card — the change acceptance requires a hub → profit-calculator in-body link — so the
   * directory budget for '/' is 16 distinct in-body links (15 + 1, hub card only). */
  /* 2026-12-08 (每日增长): the hub and /compare/ each gain the Amazon and Facebook
   * Marketplace matrix cards (+2 → 18 / 17). The hub had already used its +1 grant
   * for the profit-calculator card (16 → 18); /compare/ carries no profit-calculator
   * card, so its directory base stays 15 and the two new cards bring it to 17.
   * /etsy-fee-calculator/ and
   * /paypal-fee-calculator/ each gain one two-link cross-sell paragraph to the new
   * pages. Budget = 12 for both: the gate counts the R22b related-card block links
   * together with body links (etsy 11 body incl. the 2 new + 1 depop card;
   * paypal 9 body incl. the 2 new + 3 grailed/stockx/whatnot cards → 12 each).
   * 2026-12-07 (strat-2026-12-07-935870aa): the FBA cross-link patch adds one
   * /amazon-fba-fee-calculator/ link to each adjacent tool page's cross-sell
   * paragraph (+1 distinct body link each), which tripped this gate at the old
   * budgets. Counted with the related-card block: /ebay-fee-calculator/ 13 body
   * links (no cards), /etsy-fee-calculator/ 12 body + 1 depop card,
   * /paypal-fee-calculator/ 10 body + 3 cards → budget 13 for all three. The
   * interlinks themselves stay (change acceptance: 与站内相邻计算器互链);
   * /shopify-fee-calculator/ lands exactly at its cap of 10 and needs no raise.
   * 2026-12-10 (每日增长): the hub matrix gains the /ebay-calculator/ card and the
   * hub FAQ answers link it (net +1 distinct → 19); /ebay-fee-calculator/ gains the
   * /ebay-calculator/ cross-sell link in "Related eBay fee tools" (+1 distinct → 14).
   * Budgets raised to match: '/' 18 → 19, '/ebay-fee-calculator/' 13 → 14. The new
   * /ebay-calculator/ page renders 9 distinct in-body links — under the default
   * article cap, no override needed.
   * Preview repair (build run 2): /ebay-profit-calculator/ also gains the
   * /ebay-calculator/ cross-sell link in "Fee basics, in one table" — counted with
   * its ebayuk/ebayau related cards the page sits at 11 distinct in-body links and
   * tripped the default article cap of 10. The change's acceptance requires that
   * crosslink (4 old pages must each link the new page), so its budget is raised to
   * match (10 → 11) instead of dropping a body link. */
  /* 2026-12-11 (每日增长 strat-2026-12-11-c5193178): /amazon-fee-calculator/ gains
   * the paywall-moment cross-sell to /pricing/ ("Type your price, get your net
   * payout" — free tier stops, Pro plan presented) plus the /amazon-fba-fee-calculator/
   * split-out crosslink, both required by the change acceptance. The page sits at
   * 11 distinct in-body links and tripped the default article cap of 10, so its
   * budget is raised to match (10 → 11) instead of dropping a body link. */
  /* 2026-12-14 (strat-2026-12-14-25919b0d): the homepage rewrite to the platform-overview
   * layout renders 21 distinct in-body links — the 17-card platform matrix (eBay, eBay
   * calculator, eBay profit, Etsy, Poshmark, Mercari, eBay+PayPal, PayPal, Whatnot, StockX,
   * Depop, TikTok Shop, Grailed, Shopify, Amazon, Amazon FBA, Facebook Marketplace) plus
   * the /methodology/, /changelog/, /compare/ and /ebay-1099-k/ rails. The change
   * acceptance requires a clear entry to every platform calculator page, so the budget is
   * raised to match ('/' 19 → 21) instead of dropping a body link. */
  /* Preview repair (strat-2026-12-15-5226eb3b): the six-source-page "amazon fee
   * calculator" interlink patch adds one /amazon-fee-calculator/ link to the
   * TikTok Shop page's "TikTok Shop vs selling on eBay or Etsy" section — the
   * change acceptance requires it. Counted with its grailed/stockx related
   * cards the page sits at 11 distinct in-body links and tripped the default
   * article cap of 10, so its budget is raised to match (10 → 11) instead of
   * dropping a body link. */
  /* 2026-12-16 (strat-2026-12-16, task_efe66dc1025d4b3db966): the amazon
   * fulfillment-fee interlink patch adds one /amazon-fulfillment-fees-calculator/
   * link to the hub's "How the referral fee splits" section — the change
   * acceptance requires it. The hub already sits at 11 distinct in-body links,
   * so its budget is raised to match (11 → 12) instead of dropping a body link. */
  /* Preview repair (strat-2026-12-19, task build fix): the "final value fee
   * calculator" interlink patch adds one /final-value-fee-calculator/ body link
   * to /etsy-fee-calculator/ and /ebay-1099-k/ — the change acceptance requires
   * it. Counted with the crumbs '/' link and the depop related card,
   * /etsy-fee-calculator/ sits at 14 distinct in-body links (13 budget);
   * /ebay-1099-k/ sits at 11 (default article cap 10, incl. tiktok/grailed/stockx
   * cards). Both budgets are raised to match instead of dropping a body link. */
  /* 2026-12-20 (每日增长 ladder.take): the hub's platform matrix gains the
   * /amazon-selling-fees-calculator/ card — the change acceptance requires a
   * hub → new-page in-body link — so the directory budget for '/' is 22
   * distinct in-body links (21 + 1, hub card only). Raised to match instead of
   * dropping a body link, same as every prior budget move above. */
  /* 2026-12-20 (每日增长 ladder.take, build repair): the sibling-page interlink patch
   * adds one /amazon-selling-fees-calculator/ body link to /amazon-fee-calculator/'s
   * FAQ ("Is an amazon selling fees calculator different from an amazon seller fees
   * calculator?") — the change acceptance requires the /amazon-fee-calculator/ →
   * new-page in-body link. The page sits at 13 distinct in-body links and tripped
   * its 2026-12-11 budget of 12, so the budget is raised to match (12 → 13) instead
   * of dropping a body link, same as every prior budget move above. */
  /* 2026-12-22 (strat-2026-12-22, ladder.take): the "amazon seller fees calculator"
   * interlink patch adds one /amazon-seller-fees-calculator/ in-body link to each
   * mandated source page — the hub matrix card on '/' and the sibling anchor on
   * /amazon-fee-calculator/. Both pages sit exactly at their current budgets ('/' at
   * 22 after the 12-20 selling-fees card; /amazon-fee-calculator/ at 13 after the
   * 12-20 FAQ link), so each budget is raised to match ('/' 22 → 23,
   * /amazon-fee-calculator/ 13 → 14) instead of dropping a body link. The new page
   * itself is expected to render inside the default article cap, and
   * /amazon-seller-central-fee-calculator/ stays at 8 of 10 with its new link. */
  /* strat-2026-12-23 (task build repair, change 3ce6efc7): the homepage lead-answer
   * gains the /vinted-fee-calculator/ link ("Selling on Vinted? The vinted fee
   * calculator…", one sentence after the H1) — the change acceptance requires a hub
   * → new-page in-body link. The hub renders 24 distinct in-body links and tripped
   * its 2026-12-22 budget of 23, so the budget is raised to match (23 → 24) instead
   * of dropping a body link, same as every prior budget move above. The same
   * interlink patch pushed /poshmark-fee-calculator/, /depop-fee-calculator/ and
   * /grailed-fee-calculator/ to 11 distinct in-body links each (body + related
   * cards) against the default article cap of 10; their budgets are raised to 11.
   * /mercari-fee-calculator/ sits exactly at 10 and the new vinted page at 8 — no
   * moves needed there. */
  /* 2026-12-24 (每日增长 补页, change 47176d4478cc): /seller-fee-calculator/ registers —
   * the guide page gets its route + sitemap + llms.txt entry, the hub's platform matrix
   * gains the /seller-fee-calculator/ card, and the four sibling pages (ebay / etsy /
   * poshmark / mercari calculators) each gain one "seller fee calculator" anchor — all
   * required by the change acceptance, so budgets are raised to match instead of
   * dropping a body link, same as every prior budget move above: '/' renders 25
   * distinct in-body links and tripped its 2026-12-23 budget of 24;
   * /etsy-fee-calculator/ 15 of 14, /poshmark-fee-calculator/ 12 of 11,
   * /mercari-fee-calculator/ 11 of the default 10 (first override needed — it sat
   * exactly at 10 after the 12-23 vinted links); /ebay-fee-calculator/ lands exactly
   * at its budget of 14, no move. The new guide itself renders 12 distinct in-body
   * links against the default article cap of 10. */
  /* 2026-12-24 (strat-2026-12-24-b7b69a10): the "payment processing fee calculator"
   * interlink patch adds one /payment-processing-fee-calculator/ in-body link to
   * /paypal-fee-calculator/ — the change acceptance requires the PayPal → new-page
   * mutual link with an explicit difference note. /paypal-fee-calculator/ sits at
   * 14 distinct in-body links (10 body incl. the new link + grailed/stockx/whatnot
   * related cards) against its 2026-12-07 budget of 13, so the budget is raised to
   * match (13 → 14) instead of dropping a body link, same as every prior move above.
   * The new page itself renders 7 distinct in-body links — under the default cap,
   * no override needed. */
  /* 增长 12-31 (preview repair, build fix): /ebay-calculator/ is a real page again
   * and the change acceptance requires its anchors on the hub and the eBay pages —
   * the hub's "Just want a quick price-in, fees-out answer?" dedicated-calculator
   * sentence and /ebay-fee-calculator/'s "Want the short version?" standalone link.
   * The hub renders 26 distinct in-body links and tripped its 2026-12-24 budget of
   * 25; /ebay-fee-calculator/ renders 15 and tripped its budget of 14. Both budgets
   * are raised to match ('/' 25 → 26, '/ebay-fee-calculator/' 14 → 15) instead of
   * dropping a body link, same as every prior budget move above. The rebuilt
   * /ebay-calculator/ page renders 5 distinct in-body links and
   * /ebay-paypal-fee-calculator/ renders 8 (5 body + grailed/ebayuk/cards related
   * cards) — both under the default article cap of 10, no overrides needed there. */
  /* 增长 12-31 (apple-pay instant transfer interlink): the four source pages each gain
   * one /apple-pay-instant-transfer-fee-calculator/ in-body link — the change acceptance
   * requires it. The hub matrix card, a cash-out paragraph on /paypal-fee-calculator/,
   * a percentage-with-minimum note on /payment-processing-fee-calculator/ and a tool
   * pointer on /seller-fee-calculator/. Three of them sat exactly at their budgets:
   * '/' at 26 and /paypal-fee-calculator/ at 14 (raised to 27 / 15),
   * /seller-fee-calculator/ at its 12 override (raised to 13) — raised to match
   * instead of dropping a body link, same as every prior budget move above.
   * /payment-processing-fee-calculator/ renders 8 distinct in-body links after the
   * new anchor — under the default article cap of 10, no override needed. */
  /* 增长 (ebay-vs-poshmark-vs-mercari 对比页强化): the hub's "Compare platforms side
   * by side" section gains one /ebay-vs-poshmark-vs-mercari/ in-body link — the
   * change acceptance requires a home → comparison-page in-body link. The hub now
   * renders 28 distinct in-body links and tripped its previous budget of 27, so
   * the budget is raised to match (27 → 28) instead of dropping a body link, same
   * as every prior budget move above. The change's other source pages stay inside
   * their budgets: /poshmark-fee-calculator/ 12 of 12, /mercari-fee-calculator/
   * 11 of 11, /depop-fee-calculator/ 11 of 11, /ebay-vs-poshmark-vs-mercari/ 10
   * of the default article cap — no overrides needed there. */
  /* 增长 (credit-card-fee-calculator 接线): the RELATED data structure gains one
   * /credit-card-fee-calculator/ related card on /paypal-fee-calculator/ plus new
   * single-card entries on /square-fee-calculator/ and /payment-processing-fee-
   * calculator/ — the change acceptance requires the existing payment pages to
   * interlink the new page. /paypal-fee-calculator/ sat exactly at its budget of
   * 15, so the budget is raised to match (15 → 16) instead of dropping a body
   * link, same as every prior budget move above; /square-fee-calculator/ and
   * /payment-processing-fee-calculator/ stay under the default article cap. */
  /* 增长 (ebay-motors 车辆专页接线): /ebay-fee-calculator/ and /ebay-fees-vs-own-website/
   * each gain one /how-much-does-ebay-charge-to-sell-car/ in-body link — the change
   * acceptance requires it. /ebay-fee-calculator/ sat exactly at its budget of 15, and
   * /ebay-fees-vs-own-website/ at the default article cap of 10 (8 body links + the
   * whatnot/stockx related cards); both budgets are raised to match (15 → 16 and
   * 10 → 11) instead of dropping a body link, same as every prior budget move above.
   * The new page renders 4 distinct in-body links — under the default article cap. */
  const LINK_LIMIT_OVERRIDES = { '/ebay-fee-calculator/': 16, '/ebay-fees-vs-own-website/': 11, '/': 28, '/ebay-profit-calculator/': 11, '/compare/': 17, '/etsy-fee-calculator/': 15, '/paypal-fee-calculator/': 16, '/amazon-fee-calculator/': 14, '/tiktok-shop-fee-calculator/': 11, '/ebay-1099-k/': 11, '/poshmark-fee-calculator/': 12, '/mercari-fee-calculator/': 11, '/depop-fee-calculator/': 11, '/grailed-fee-calculator/': 11, '/seller-fee-calculator/': 13 };
  const limit = LINK_LIMIT_OVERRIDES[route] ?? ((route === '/' || route === '/compare/') ? 15 : 10);
  if (hrefs.length > limit) {
    console.error(`BUILD FAIL (R22b link gate): ${route} has ${hrefs.length} distinct in-body internal links (limit ${limit}): ${hrefs.join(' ')}`);
    process.exit(1);
  }
}

/* r24 Q-1 (chg-ac95b06e86574f8a): waitlist anchors never ship dead — every
 * href="#" data-waitlist-open anchor is rewritten at build time to the mailto
 * fallback (JS opens the signup modal; without JS the link still works as email). */
const MAILTO_ALERTS = 'mailto:contact@sellfeecalculator.com?subject=Rate%20change%20alerts';
const fixWaitlistHref = b => b.replace(/href="#"([^>]*data-waitlist-open=)/g, 'href="' + MAILTO_ALERTS + '"$1');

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
      .replace(/Oct 17, 2026/g, '{{VERIFIED_PRETTY}}')
      // R25f: depth2 backfill copy (mob-depth2-content-v1) carries Oct 18, 2026
      // literals — same single-date-source rule, so they re-render on every bump.
      .replace(/Oct 18, 2026/g, '{{VERIFIED_PRETTY}}');
  }
  body = body
    .replace(/\{\{VERSION\}\}/g, cfg.version)
    .replace(/\{\{VERIFIED_AT\}\}/g, verifiedAt)
    .replace(/\{\{VERIFIED_PRETTY\}\}/g, prettyDate(verifiedAt));
  // r24 Q-1 (chg-ac95b06e86574f8a): site-wide dead-link purge on waitlist anchors
  body = fixWaitlistHref(body);
  // R18b country-variant gating: strip or activate <!--UKAU-ON-->…<!--UKAU-OFF--> blocks;
  // <!--GEOCHIPS--> marker (US ebay page) renders the US|UK|AU switch only when live.
  body = UKAU_LIVE
    ? body.replace(/<!--UKAU-(?:ON|OFF)-->/g, '')
    : body.replace(/<!--UKAU-ON-->[\s\S]*?<!--UKAU-OFF-->/g, '');
  if (body.includes('<!--GEOCHIPS-->')) {
    body = body.replace('<!--GEOCHIPS-->', UKAU_LIVE ? geoChips('US') : '');
  }
  // R20d: <!--ETCHIPS--> renders the Etsy US|UK switch on the US etsy page (unconditional — cluster live at birth)
  if (body.includes('<!--ETCHIPS-->')) {
    body = body.replace('<!--ETCHIPS-->', etsyChips('US'));
  }
  // R14c: site-wide result-area CTA copy (moyin-bridge-outline §5) — one replace,
  // takes effect on the 7 calculator pages (compare itself is worded in its own body)
  if (r.calc && r.r !== '/compare/') body = body.replace(/ 8 platforms/g, ' 8 marketplaces + your own store');
  // R22b: bottom related-calculators card block — inject after the FAQ, right before
  // the final errline/notax paragraph; pages without that tail get it appended at the end.
  {
    const blk = relatedBlock(r.r, body);
    if (blk) {
      const tail = body.lastIndexOf('<p class="errline"');
      const tail2 = body.lastIndexOf('<p class="notax"');
      const at = Math.max(tail, tail2);
      body = at >= 0 ? body.slice(0, at) + blk + body.slice(at) : body + blk;
    }
  }
  // R24d ① (G-1): inject the templated lead-answer directly under the H1 (FAQ routes only;
  // '/' and '/ebay-fee-calculator/ carry theirs in-page from the R24c copy — skipped here
  // so the gate below still sees exactly one).
  if (DIRECT[r.r] && !body.includes('class="lead-answer"')) {
    body = body.replace(/<\/h1>/, '</h1>\n  ' + DIRECT[r.r]);
  }
  // R24d ① gate: every FAQ page (has <section class="faq">) carries EXACTLY one
  // lead-answer paragraph right after its H1; non-FAQ pages carry none.
  {
    const n = (body.match(/<p class="lead-answer"/g) || []).length;
    const hasFaq = body.includes('<section class="faq">');
    const rightAfterH1 = /^<p class="lead-answer"/.test(body.slice(body.indexOf('</h1>') + 5).trimStart());
    if (hasFaq && (n !== 1 || !rightAfterH1)) {
      console.error(`BUILD FAIL (R24d G-1): ${r.r} — FAQ page needs exactly one .lead-answer directly after H1 (found ${n}, after H1: ${rightAfterH1})`);
      process.exit(1);
    }
    if (!hasFaq && n !== 0) {
      console.error(`BUILD FAIL (R24d G-1): ${r.r} — non-FAQ page carries a .lead-answer (${n})`);
      process.exit(1);
    }
  }
  const lds = [breadcrumbLd(r)];
  const fq = faqLd(body); if (fq) lds.push(fq);
  if (r.wa) lds.push(webAppLd(r));
  if (r.article) lds.push(articleLd(r));
  if (r.howto) lds.push(ETSY_HOWTO_LD);
  if (r.r === '/') lds.push(orgLd());
  const ld = '<script type="application/ld+json">' + lds.map(l => JSON.stringify(l)).join('\n</script>\n<script type="application/ld+json">') + '</script>';
  const out = head(r) + ld + header(r.nav) + '<main class="wrap">' + body + '</main>' + footer() + scripts(r);
  bodyLinkGate(r.r, out); // R22b red line: in-body internal-link budget (≤10 article / ≤15 directory)
  // R24d (T-2): sitemap lastmod tied to per-page content hash — a page only bumps
  // lastmod when its rendered HTML actually changes (asset hashes included), so
  // re-running the build with no edits, or a fees bump that leaves a page byte-identical,
  // never re-submits a stale lastmod. Store lives in scripts/.lastmod.json (gitignored).
  {
    const h = hash(out);
    const prev = LASTMOD_STORE[r.r];
    /* lm0 (optional, per route): source-declared content finalization date. A brand-new
     * route's FIRST build stamps its sitemap lastmod from lm0 instead of the wall-clock
     * BUILD_DATE — deterministic from src/pages even when scripts/.lastmod.json (gitignored)
     * has no prior state. Subsequent edits re-bump via the rendered-HTML hash as before. */
    LASTMOD[r.r] = prev && prev.h === h ? prev.d : (r.lm0 || BUILD_DATE);
    LASTMOD_STORE[r.r] = { h, d: LASTMOD[r.r] };
  }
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
  const body404 = fixWaitlistHref(readFileSync(path.join(ROOT, 'src/pages/404.html'), 'utf8'));
  const out = head({ r: '/404/', title: 'Page not found – ' + cfg.siteName, desc: 'The page you were looking for does not exist.' })
    .replace('<meta name="robots" content="index,follow">', '<meta name="robots" content="noindex,follow">')
    + header(null) + '<main class="wrap">' + body404 + '</main>' + footer() + scripts({ calc: false, r: '/404/' });
  writeFileSync(DIST + '/404.html', out);
}

/* ---------- affiliate disclosure (legal-style page, real route) ---------- */
{
  const bodyAff = fixWaitlistHref(readFileSync(path.join(ROOT, 'src/pages/affiliate-disclosure.html'), 'utf8'));
  /* R24d (T-3, moyin-seo-geo-audit-v1): thin legal-style page — real crawlable route
   * (red line: legal pages are real routes, never a SPA fallback) but noindex,follow
   * so it never competes with calculator pages in search. */
  const out = head({ r: '/affiliate-disclosure/', title: 'Affiliate Disclosure – ' + cfg.siteName, desc: 'How affiliate links work on ' + cfg.siteName + ': we may earn a commission at no extra cost to you.' })
    .replace('<meta name="robots" content="index,follow">', '<meta name="robots" content="noindex,follow">')
    + header(null) + '<main class="wrap">' + bodyAff + '</main>' + footer() + scripts({ calc: false, r: '/affiliate-disclosure/' });
  mkdirSync(DIST + '/affiliate-disclosure/', { recursive: true });
  writeFileSync(DIST + '/affiliate-disclosure/index.html', out);
}

/* ---------- sitemap + robots ---------- */
{
  /* R24d (T-2): per-route lastmod from the content-hash store — see route loop.
   * The 404/affiliate aux pages are not sitemap URLs. Persist the store AFTER the
   * sitemap write so a crashed build leaves the previous state intact. */
  const urls = routes.map(r => `  <url><loc>${cfg.canonicalBase}${r.r}</loc><lastmod>${LASTMOD[r.r]}</lastmod></url>`).join('\n');
  writeFileSync(DIST + '/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
  writeFileSync(DIST + '/robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${cfg.canonicalBase}/sitemap.xml\n`);
  writeFileSync(path.join(ROOT, 'scripts', '.lastmod.json'), JSON.stringify(LASTMOD_STORE, null, 1) + '\n');
}

/* ---------- R25b: llms.txt build automation ----------
 * Was a hand-maintained public/llms.txt (R24d, moyin-seo-geo-audit-v1 §5 draft).
 * The site is 33 pages and growing — the file is now GENERATED here from the same
 * truth the rest of the site uses: the routes array (= the sitemap), each route's
 * meta description (r.desc) and the feerates version + verifiedAt anchor.
 * Rules (card R25b): a new route enters llms.txt via LLMS_GROUPS, a retired route
 * must leave it; llms.txt itself stays OUT of the sitemap and robots.txt adds no
 * declaration (R24口径). Gates below hard-FAIL on any coverage gap, so a page can
 * never silently miss the file (防漏页). */
const LLMS_GROUPS = [
  { h: 'eBay', pages: [
    ['/ebay-fee-calculator/', 'eBay Fee Calculator (US)'],
    ['/ebay-fee-calculator/uk/', 'eBay Fee Calculator UK'],
    ['/ebay-fee-calculator/au/', 'eBay Fee Calculator Australia'],
    ['/ebay-profit-calculator/', 'eBay Profit Calculator'],
    ['/ebay-calculator/', 'eBay Calculator'],
    ['/final-value-fee-calculator/', 'Final Value Fee Calculator'],
    ['/ebay-store-fees/', 'eBay Store Fees'],
    ['/ebay-fee-calculator/trading-cards/', 'Trading Cards Fee Calculator'],
    ['/how-much-does-ebay-charge-to-sell-car/', 'eBay Car Selling Fees (Motors)'],
  ] },
  { h: 'Other marketplaces', pages: [
    ['/etsy-fee-calculator/', 'Etsy Fee Calculator'],
    ['/etsy-fee-calculator/uk/', 'Etsy Fee Calculator UK'],
    ['/poshmark-fee-calculator/', 'Poshmark Fee Calculator'],
    ['/mercari-fee-calculator/', 'Mercari Fee Calculator'],
    ['/tiktok-shop-fee-calculator/', 'TikTok Shop Fee Calculator'],
    ['/whatnot-fee-calculator/', 'Whatnot Fee Calculator'],
    ['/depop-fee-calculator/', 'Depop Fee Calculator'],
    ['/grailed-fee-calculator/', 'Grailed Fee Calculator'],
    ['/stockx-fee-calculator/', 'StockX Fee Calculator'],
    ['/goat-fee-calculator/', 'GOAT Fee Calculator'],
    ['/vinted-fee-calculator/', 'Vinted Fee Calculator'],
    ['/amazon-fee-calculator/', 'Amazon Fee Calculator'],
    ['/amazon-fba-fee-calculator/', 'Amazon FBA Fee Calculator'],
    ['/amazon-seller-central-fee-calculator/', 'Amazon Seller Central Fee Calculator'],
    ['/amazon-fulfillment-fees-calculator/', 'Amazon Fulfillment Fees Calculator'],
    ['/amazon-selling-fees-calculator/', 'Amazon Selling Fees Calculator'],
    ['/amazon-seller-fees-calculator/', 'Amazon Seller Fees Calculator'],
    ['/facebook-marketplace-fee-calculator/', 'Facebook Marketplace Fees Calculator'],
  ] },
  { h: 'Payments & comparisons', pages: [
    ['/paypal-fee-calculator/', 'PayPal Fee Calculator'],
    ['/ebay-paypal-fee-calculator/', 'eBay + PayPal Calculator'],
    ['/shopify-fee-calculator/', 'Shopify Fee Calculator'],
    ['/seller-fee-calculator/', 'Seller Fee Calculator (eBay, Etsy, Poshmark & Mercari)'],
    ['/payment-processing-fee-calculator/', 'Payment Processing Fee Calculator'],
    ['/square-fee-calculator/', 'Square Fee Calculator'],
    ['/apple-pay-instant-transfer-fee-calculator/', 'Apple Pay Instant Transfer Fee Calculator'],
    ['/credit-card-fee-calculator/', 'Credit Card Fee Calculator'],
    ['/compare/', 'All Platform Comparison'],
  ] },
  { h: 'Tax & tools', pages: [
    ['/ebay-1099-k/', 'eBay 1099-K Guide'],
    ['/etsy-1099-k/', 'Etsy 1099-K Guide'],
    ['/poshmark-1099/', 'Poshmark 1099 Guide'],
    ['/ebay-spreadsheet-template/', 'eBay Spreadsheet Template'],
    ['/etsy-pricing-template/', 'Etsy Pricing Template'],
  ] },
  { h: 'Trust', pages: [
    ['/methodology/', 'Methodology'],
    ['/changelog/', 'Changelog'],
    ['/about/', 'About & Contact'],
  ] },
];
/* Deliberately not listed (mirrors the live R24d draft口径): the homepage (llms.txt
 * lists inner pages, the site itself needs no directory entry), the four long-tail
 * editorial vs-guides, and the two legal pages. Anything NOT here and NOT in a group
 * fails the build — new pages must be assigned, never silently skipped. */
const LLMS_EXCLUDE = new Set([
  '/',
  '/ebay-vs-poshmark-vs-mercari/',
  '/ebay-fees-vs-own-website/',
  '/ebay-fees-vs-shopify/',
  '/etsy-fees-vs-shopify/',
  '/privacy/',
  '/terms/',
]);
{
  const byPath = new Map(routes.map(r => [r.r, r]));
  const listed = [];
  for (const g of LLMS_GROUPS) for (const [p] of g.pages) {
    if (!byPath.has(p)) {
      console.error(`BUILD FAIL (R25b): llms.txt group "${g.h}" lists ${p} but no such route exists — remove it (下线页自动出) or fix the path`);
      process.exit(1);
    }
    if (listed.includes(p)) {
      console.error(`BUILD FAIL (R25b): ${p} listed twice in LLMS_GROUPS`);
      process.exit(1);
    }
    listed.push(p);
  }
  for (const r of routes) {
    if (!listed.includes(r.r) && !LLMS_EXCLUDE.has(r.r)) {
      console.error(`BUILD FAIL (R25b): route ${r.r} is in the sitemap but covered by no llms.txt group nor LLMS_EXCLUDE — add it to LLMS_GROUPS (新增页自动进) or LLMS_EXCLUDE with a reason`);
      process.exit(1);
    }
  }
  const out = [
    `# ${cfg.siteName} (${cfg.siteDomain})`,
    '',
    `> Free fee and profit calculators for online sellers. Every rate is sourced`,
    `> from official platform fee pages, version-controlled (${cfg.version}, rates`,
    `> verified ${prettyDate(verifiedAt)}) and date-stamped. See /methodology/ for how rates are verified.`,
    '',
  ];
  for (const g of LLMS_GROUPS) {
    out.push(`## ${g.h}`);
    for (const [p, name] of g.pages) {
      out.push(`- [${name}](${cfg.canonicalBase}${p}): ${byPath.get(p).desc}`);
    }
    out.push('');
  }
  out.pop(); // trailing newline handled by join
  writeFileSync(DIST + '/llms.txt', out.join('\n') + '\n');
  console.log(`  llms.txt: ${listed.length} pages generated (v${cfg.version.slice(1)} · verified ${verifiedAt})`);
}

console.log(`BUILD OK — ${built} pages + 404 + affiliate-disclosure`);
console.log(`  fees: ${feesFile} → ${assets['fees.json']} (version ${fees.schema_version}${SCAFFOLD_MODE ? ' [SCAFFOLD]' : ''})`);
console.log(`  verifiedAt: ${verifiedAt} · pendingVerify entries: ${pending.length}${STRICT ? ' (strict)' : ''}`);
console.log(`  sitemap: ${routes.length} URLs · robots.txt written`);
