/* Engine tests — contract §10 hand-worked use cases (all 38).
 * "全绿才准报 DONE" (R8 task item 3). Integer-cents half-up per line.
 * Run: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// engine.js is UMD; under "type":"module" it attaches to globalThis instead of exporting
await import(path.join(ROOT, 'src/js/engine.js'));
const FeeEngine = globalThis.FeeEngine;
assert.ok(FeeEngine && FeeEngine.calc, 'FeeEngine loaded');
// discover the single production feerates JSON (same rule as validate-feerates.mjs)
const dataDir = path.join(ROOT, 'data');
const feesFile = (await import('node:fs')).readdirSync(dataDir).filter(f => /^feerates\..+\.json$/.test(f) && !f.includes('SCAFFOLD'))[0];
const FEES = JSON.parse(readFileSync(path.join(dataDir, feesFile), 'utf8'));

const calc = (platform, inputs) => FeeEngine.calc(platform, FEES, inputs);
const $ = (d) => Math.round(d * 100); // dollars → cents

/* ---------- A · eBay (EB-01…13) ---------- */
test('EB-01 most $100 order_total → fees $14.00, net $81.00', () => {
  const r = calc('ebay', { price: 85, shipping: 10, tax: 5, category: 'most' });
  assert.equal(r.feesTotal, $(14.00));
  assert.equal(r.netProceeds, $(81.00));
});
test('EB-02 most order_total exactly $10 → per-order $0.30 branch (inclusive)', () => {
  const r = calc('ebay', { price: 8, shipping: 2, category: 'most' });
  assert.equal(r.feesTotal, $(1.66));
  assert.equal(r.netProceeds, $(8.34));
});
test('EB-03 most $10.50 → half-up FVF $1.43 + $0.40', () => {
  const r = calc('ebay', { price: 10.5, category: 'most' });
  assert.equal(r.feesTotal, $(1.83));
  assert.equal(r.netProceeds, $(8.67));
});
test('EB-04 books_media $3,000 → $459.40', () => {
  const r = calc('ebay', { price: 3000, category: 'books_media' });
  assert.equal(r.feesTotal, $(459.40));
  assert.equal(r.netProceeds, $(2540.60));
});
test('EB-05 books_media $8,000 → marginal tier above $7,500 at 2.35%', () => {
  const r = calc('ebay', { price: 8000, category: 'books_media' });
  assert.equal(r.feesTotal, $(1159.65));
  assert.equal(r.netProceeds, $(6840.35));
});
test('EB-06 womens_bags $2,500 → $2,000 threshold then 9%', () => {
  const r = calc('ebay', { price: 2500, category: 'womens_bags' });
  assert.equal(r.feesTotal, $(345.40));
  assert.equal(r.netProceeds, $(2154.60));
});
test('EB-07 jewelry $6,000 → $5,000 threshold then 9%', () => {
  const r = calc('ebay', { price: 6000, category: 'jewelry' });
  assert.equal(r.feesTotal, $(840.40));
  assert.equal(r.netProceeds, $(5159.60));
});
test('EB-08 watches_pa $9,000 → three-segment tier', () => {
  const r = calc('ebay', { price: 9000, category: 'watches_pa' });
  assert.equal(r.feesTotal, $(617.90));
  assert.equal(r.netProceeds, $(8382.10));
});
test('EB-09 athletic_shoes order_total exactly $150 → 8% + per-order waived', () => {
  const r = calc('ebay', { price: 140, shipping: 10, category: 'athletic_shoes' });
  assert.equal(r.feesTotal, $(12.00));
  assert.equal(r.netProceeds, $(138.00));
});
test('EB-10 athletic_shoes $149.99 → 13.6% + $0.40', () => {
  const r = calc('ebay', { price: 149.99, category: 'athletic_shoes' });
  assert.equal(r.feesTotal, $(20.80));
  assert.equal(r.netProceeds, $(129.19));
});
test('EB-11 collectible_cards $2,400 → $318.40', () => {
  const r = calc('ebay', { price: 2400, category: 'collectible_cards' });
  assert.equal(r.feesTotal, $(318.40));
  assert.equal(r.netProceeds, $(2081.60));
});
test('EB-12 most order_total $100 + international surcharge → $15.65 (net = 85+10−fees)', () => {
  const r = calc('ebay', { price: 85, shipping: 10, tax: 5, category: 'most', surcharges: ['international'] });
  assert.equal(r.feesTotal, $(15.65));
  assert.equal(r.netProceeds, $(79.35));
});
test('EB-13 251st listing insertion fee $0.35 (own line)', () => {
  const r = calc('ebay', { price: 20, category: 'most', insertionBeyondFree: true });
  const ins = r.lines.find(l => l.label === 'Insertion fee');
  assert.ok(ins, 'insertion line present');
  assert.equal(ins.amount, $(0.35));
});

/* ---------- B · Etsy (ET-01…03) ---------- */
test('ET-01 price50+ship4+tax2 → $5.64 (txn base excludes tax)', () => {
  const r = calc('etsy', { price: 50, shipping: 4, tax: 2 });
  assert.equal(r.feesTotal, $(5.64));
  assert.equal(r.netProceeds, $(48.36));
});
test('ET-02 $1,180+$20 offsite 12% → cap $100 hits, total $214.45', () => {
  const r = calc('etsy', { price: 1180, shipping: 20, offsiteAds: true, offsiteAdsRate: '12' });
  assert.equal(r.feesTotal, $(214.45));
  assert.equal(r.netProceeds, $(985.55));
});
test('ET-03 $480+$20 offsite 15% → no cap, total $122.95', () => {
  const r = calc('etsy', { price: 480, shipping: 20, offsiteAds: true, offsiteAdsRate: '15' });
  assert.equal(r.feesTotal, $(122.95));
  assert.equal(r.netProceeds, $(377.05));
});

/* ---------- C · Poshmark (PM-01…03) ---------- */
test('PM-01 $12 → flat $2.95', () => {
  const r = calc('poshmark', { price: 12 });
  assert.equal(r.feesTotal, $(2.95));
  assert.equal(r.netProceeds, $(9.05));
});
test('PM-02 exactly $15 → 20% inclusive branch $3.00', () => {
  const r = calc('poshmark', { price: 15 });
  assert.equal(r.feesTotal, $(3.00));
  assert.equal(r.netProceeds, $(12.00));
});
test('PM-03 $100 → $20.00', () => {
  const r = calc('poshmark', { price: 100 });
  assert.equal(r.feesTotal, $(20.00));
  assert.equal(r.netProceeds, $(80.00));
});

/* ---------- D · Mercari (MC-01…02) ---------- */
test('MC-01 price80+ship8 → seller $8.80, buyer line $3.17 display-only', () => {
  const r = calc('mercari', { price: 80, shipping: 8 });
  assert.equal(r.feesTotal, $(8.80));
  assert.equal(r.netProceeds, $(79.20));
  assert.equal(r.buyerLines[0].amount, $(3.17));
});
test('MC-02 price30+ship6.49 → $3.65', () => {
  const r = calc('mercari', { price: 30, shipping: 6.49 });
  assert.equal(r.feesTotal, $(3.65));
  assert.equal(r.netProceeds, $(32.84));
});

/* ---------- E · PayPal (PP-01…04) ---------- */
test('PP-01 G&S $200 domestic → $5.98 no fixed fee', () => {
  const r = calc('paypal', { price: 200, method: 'goods_services' });
  assert.equal(r.feesTotal, $(5.98));
  assert.equal(r.netProceeds, $(194.02));
});
test('PP-02 checkout $200 → 3.49% + $0.49 = $7.47', () => {
  const r = calc('paypal', { price: 200, method: 'checkout' });
  assert.equal(r.feesTotal, $(7.47));
  assert.equal(r.netProceeds, $(192.53));
});
test('PP-03 $25 micropayments $1.34 vs standard_card $1.24', () => {
  assert.equal(calc('paypal', { price: 25, method: 'micropayments' }).feesTotal, $(1.34));
  assert.equal(calc('paypal', { price: 25, method: 'standard_card' }).feesTotal, $(1.24));
});
test('PP-04 cross-border checkout $200 → 4.99% + $0.49 = $10.47', () => {
  const r = calc('paypal', { price: 200, method: 'checkout', international: true });
  assert.equal(r.feesTotal, $(10.47));
  assert.equal(r.netProceeds, $(189.53));
});

/* ---------- F · Whatnot (WN-01…04) ---------- */
test('WN-01 sports standard 200+10ship+3tax → $22.48 dual base', () => {
  const r = calc('whatnot', { price: 200, shipping: 10, tax: 3, category: 'sports', tier: 'standard' });
  assert.equal(r.feesTotal, $(22.48));
  assert.equal(r.netProceeds, $(187.52));
});
test('WN-02 fashion t2 $400 no ship/tax → $37.90', () => {
  const r = calc('whatnot', { price: 400, category: 'fashion', tier: 't2' });
  assert.equal(r.feesTotal, $(37.90));
  assert.equal(r.netProceeds, $(362.10));
});
test('WN-03 tcg standard $2,000 promo → $178.30', () => {
  const r = calc('whatnot', { price: 2000, category: 'tcg', tier: 'standard' });
  assert.equal(r.feesTotal, $(178.30));
  assert.equal(r.netProceeds, $(1821.70));
  assert.ok(r.lines[0].note.includes('promotional terms, limited-time'));
});
test('WN-04 fashion $2,000 NOT promo-eligible → $218.30', () => {
  const r = calc('whatnot', { price: 2000, category: 'fashion', tier: 'standard' });
  assert.equal(r.feesTotal, $(218.30));
  assert.equal(r.netProceeds, $(1781.70));
});

/* ---------- G · StockX (SX-01…04) ---------- */
test('SX-01 L1 $100 → $17.00, payout $83.00', () => {
  const r = calc('stockx', { price: 100, level: 'l1' });
  assert.equal(r.feesTotal, $(17.00));
  assert.equal(r.netProceeds, $(83.00));
});
test('SX-02 L1 $30 minimum bites → $10.90, payout $19.10', () => {
  const r = calc('stockx', { price: 30, level: 'l1' });
  assert.equal(r.feesTotal, $(10.90));
  assert.equal(r.netProceeds, $(19.10));
});
test('SX-03 L3 $1,000 → $115.00', () => {
  const r = calc('stockx', { price: 1000, level: 'l3' });
  assert.equal(r.feesTotal, $(115.00));
  assert.equal(r.netProceeds, $(885.00));
});
test('SX-04 Flex L1 $100 → no shipping line, $12.00', () => {
  const r = calc('stockx', { price: 100, level: 'l1', flex: true });
  assert.equal(r.feesTotal, $(12.00));
  assert.equal(r.netProceeds, $(88.00));
});

/* ---------- H · Depop (DP-01…03) ---------- */
test('DP-01 US 60+5 → $2.60 half-up on 2.145', () => {
  const r = calc('depop', { price: 60, shipping: 5, market: 'us' });
  assert.equal(r.feesTotal, $(2.60));
  assert.equal(r.netProceeds, $(62.40));
});
test('DP-02 ROW 60+5 → $9.26 (processing pending_verify value)', () => {
  const r = calc('depop', { price: 60, shipping: 5, market: 'row' });
  assert.equal(r.feesTotal, $(9.26));
  assert.equal(r.netProceeds, $(55.74));
});
test('DP-03 UK £60+£5 → £2.19', () => {
  const r = calc('depop', { price: 60, shipping: 5, market: 'uk' });
  assert.equal(r.feesTotal, $(2.19));
  assert.equal(r.netProceeds, $(62.81));
  assert.equal(r.currency, 'GBP');
});

/* ---------- I · Cross-platform (XP-01…02) ---------- */
test('XP-01 collectible cards $2,400 ranking: Whatnot > StockX > eBay > Poshmark', () => {
  const wn = calc('whatnot', { price: 2400, category: 'tcg', tier: 'standard' });
  const sx = calc('stockx', { price: 2400, level: 'l1' });
  const eb = calc('ebay', { price: 2400, category: 'collectible_cards' });
  const pm = calc('poshmark', { price: 2400 });
  assert.equal(wn.feesTotal, $(189.90));
  assert.equal(sx.feesTotal, $(293.00));
  assert.equal(eb.feesTotal, $(318.40));
  assert.equal(pm.feesTotal, $(480.00));
  assert.ok(wn.netProceeds > sx.netProceeds && sx.netProceeds > eb.netProceeds && eb.netProceeds > pm.netProceeds);
});
test('XP-02 $12 low ticket: Depop $0.85 > Mercari $1.20 > eBay $2.03 > Poshmark $2.95', () => {
  assert.equal(calc('depop', { price: 12, market: 'us' }).feesTotal, $(0.85));
  assert.equal(calc('mercari', { price: 12 }).feesTotal, $(1.20));
  assert.equal(calc('ebay', { price: 12, category: 'most' }).feesTotal, $(2.03));
  assert.equal(calc('poshmark', { price: 12 }).feesTotal, $(2.95));
});

/* ---------- J · Shopify (SF-01…04, hand-worked, R14a) ----------
 * integer cents, half-up per line; subscription amortized over orders/month */
test('SF-01 $50 Basic monthly, Shopify Payments card, 30 orders/mo → $3.05', () => {
  const r = calc('shopify', { price: 50, plan: 'basic', billing: 'monthly', gateway: 'shopify_payments', ordersPerMonth: 30 });
  assert.equal(r.lines[0].amount, $(1.30)); // $39 ÷ 30
  assert.equal(r.lines[1].amount, $(1.75)); // 2.9% × $50 = $1.45 + $0.30
  assert.equal(r.feesTotal, $(3.05));
  assert.equal(r.netProceeds, $(46.95));
});
test('SF-02 $50 Basic monthly, third-party gateway → +2% stacked + PayPal Wallet $2.24 → $4.54', () => {
  const r = calc('shopify', { price: 50, plan: 'basic', billing: 'monthly', gateway: 'third_party', ordersPerMonth: 30 });
  assert.equal(r.lines[1].amount, $(1.00)); // +2% × $50
  assert.equal(r.lines[2].amount, $(2.24)); // 3.49% × $50 = $1.745 → $1.75 (half-up) + $0.49
  assert.equal(r.feesTotal, $(4.54));
  assert.equal(r.netProceeds, $(45.46));
});
test('SF-03 $100 Basic yearly amortized ($29/mo ÷ 25 orders) + card → $4.36', () => {
  const r = calc('shopify', { price: 100, plan: 'basic', billing: 'yearly', gateway: 'shopify_payments', ordersPerMonth: 25 });
  assert.equal(r.lines[0].amount, $(1.16)); // $29 ÷ 25
  assert.equal(r.lines[1].amount, $(3.20)); // 2.9% × $100 + $0.30
  assert.equal(r.feesTotal, $(4.36));
  assert.equal(r.netProceeds, $(95.64));
});
test('SF-04 $200 Grow monthly, Shopify Payments 2.7% → $9.20', () => {
  const r = calc('shopify', { price: 200, plan: 'grow', billing: 'monthly', gateway: 'shopify_payments' });
  assert.equal(r.lines[0].amount, $(3.50)); // $105 ÷ 30
  assert.equal(r.lines[1].amount, $(5.70)); // 2.7% × $200 + $0.30
  assert.equal(r.feesTotal, $(9.20));
  assert.equal(r.netProceeds, $(190.80));
});

/* ---------- K · BigCommerce (BC-01…02, hand-worked, R14a) ---------- */
test('BC-01 $50 Core monthly, open provider 2.0% → $2.30 (processing paid to provider)', () => {
  const r = calc('bigcommerce', { price: 50, plan: 'core', billing: 'monthly', gateway: 'third_party', ordersPerMonth: 30 });
  assert.equal(r.lines[0].amount, $(1.30)); // $39 ÷ 30
  assert.equal(r.lines[1].amount, $(1.00)); // 2.0% × $50
  assert.equal(r.feesTotal, $(2.30));
  assert.equal(r.netProceeds, $(47.70));
});
test('BC-02 $100 Growth yearly ($79/mo ÷ 30 → $2.63 half-up), embedded $0 → $2.63', () => {
  const r = calc('bigcommerce', { price: 100, plan: 'growth', billing: 'yearly', gateway: 'builtin', ordersPerMonth: 30 });
  assert.equal(r.lines[0].amount, $(2.63)); // 7900¢ ÷ 30 = 263.33¢ → 263¢
  assert.equal(r.lines[1].amount, $(0.00));
  assert.equal(r.feesTotal, $(2.63));
  assert.equal(r.netProceeds, $(97.37));
});

/* ---------- structural: source anchors on every line ---------- */
test('every engine line carries a source url + verifiedAt', () => {
  const platforms = ['ebay', 'etsy', 'poshmark', 'mercari', 'paypal', 'whatnot', 'stockx', 'depop'];
  for (const p of platforms) {
    const r = calc(p, { price: 100, shipping: 5, category: p === 'whatnot' ? 'sports' : 'most', offsiteAds: p === 'etsy' });
    assert.ok(r.lines.length >= 1, p + ' has lines');
    for (const l of r.lines) {
      assert.ok(l.source && l.source.url, p + ' line "' + l.label + '" missing source url');
      assert.match(l.source.verifiedAt, /^\d{4}-\d{2}-\d{2}$/, p + ' line missing verifiedAt');
    }
  }
  // store-platform reference entries (R14a) follow the same source discipline,
  // across all three/four dimension combinations
  for (const [p, inputs] of [
    ['shopify', { price: 100, shipping: 5, gateway: 'shopify_payments' }],
    ['shopify', { price: 100, shipping: 5, gateway: 'third_party', plan: 'advanced', billing: 'yearly' }],
    ['bigcommerce', { price: 100, shipping: 5, gateway: 'builtin' }],
    ['bigcommerce', { price: 100, shipping: 5, gateway: 'third_party', plan: 'growth', billing: 'yearly' }],
  ]) {
    const r = calc(p, inputs);
    assert.ok(r.lines.length >= 2, p + ' has lines');
    for (const l of r.lines) {
      assert.ok(l.source && l.source.url, p + ' line "' + l.label + '" missing source url');
      assert.match(l.source.verifiedAt, /^\d{4}-\d{2}-\d{2}$/, p + ' line missing verifiedAt');
    }
  }
});

/* ---------- R11.1 · display-layer category names (JSON labels untouched) ---------- */
test('R11.1 eBay FVF line uses human display name, not official slash string', () => {
  const r = calc('ebay', { price: 2400, category: 'collectible_cards' });
  assert.equal(r.lines[0].label, 'Final value fee — trading cards & collectibles (comics & CCG) 13.25% (≤ $7500.00 tier)');
  assert.equal(r.feesTotal, $(318.40)); // amounts unchanged (EB-11)
});
test('R11.1 every eBay category display name is short (no raw multi-slash chains)', () => {
  for (const [key, C] of Object.entries(FEES.platforms.ebay.categories)) {
    const name = FeeEngine.ebayCatDisplay(key, C);
    assert.ok(name && name.length > 0, key + ' has a display name');
    assert.ok(!/\/.*\//.test(name), key + ' display name has multi-slash chain: ' + name);
    assert.ok(name.length <= 45, key + ' display name too long: ' + name);
  }
  assert.equal(FeeEngine.ebayCatDisplay('books_media', FEES.platforms.ebay.categories.books_media), 'books, movies & music');
  assert.equal(FeeEngine.ebayCatDisplay('heavy_equipment', FEES.platforms.ebay.categories.heavy_equipment), 'heavy equipment & food trucks');
});

/* ---------- L · Your own store — compare row 9 wrapper (OS-01…04, hand-worked, R14c) ----------
 * ownStore = calculators.shopify (basic, shopify_payments) + break-even vs eBay category.
 * Break-even (moyin-bridge-outline §1.3): diff/order = eBay fee − card fee; N = ceil($fee ÷ diff). */
const own = (inp) => FeeEngine.ownStore(FEES, Object.assign({ ebayCategory: 'most' }, inp));
test('OS-01 default $100 × 30 orders/mo monthly → fees $4.50, break-even 4 orders, not dimmed', () => {
  const r = own({ price: 100, orders: 30, billing: 'monthly' });
  assert.equal(r.lines[0].amount, $(1.30)); // $39 ÷ 30
  assert.equal(r.lines[1].amount, $(3.20)); // 2.9% × $100 + $0.30
  assert.equal(r.feesTotal, $(4.50));
  assert.equal(r.netProceeds, $(95.50));
  assert.equal(r.breakevenOrders, 4);       // diff = $14.00 − $3.20 = $10.80 → ceil(39/10.80)
  assert.equal(r.belowBreakeven, false);
});
test('OS-02 3 orders/mo → amortized $13.00/order, below break-even (hint fires, row sinks)', () => {
  const r = own({ price: 100, orders: 3, billing: 'monthly' });
  assert.equal(r.lines[0].amount, $(13.00)); // $39 ÷ 3
  assert.equal(r.feesTotal, $(16.20));
  assert.equal(r.breakevenOrders, 4);
  assert.equal(r.belowBreakeven, true);
});
test('OS-03 annual billing $29/mo effective → amortized $0.97/order, break-even 3 orders', () => {
  const r = own({ price: 100, orders: 30, billing: 'annual' });
  assert.equal(r.lines[0].amount, $(0.97)); // round($29 ÷ 30)
  assert.equal(r.feesTotal, $(4.17));
  assert.equal(r.breakevenOrders, 3);       // ceil(29/10.80)
  assert.equal(r.belowBreakeven, false);
});
test('OS-04 trading-cards category (13.25% + $0.40) lowers diff → break-even 4 orders', () => {
  const r = own({ price: 100, orders: 30, billing: 'monthly', ebayCategory: 'collectible_cards' });
  assert.equal(r.diffPerOrderCents, $(10.45)); // $13.65 − $3.20
  assert.equal(r.breakevenOrders, 4);          // ceil(39/10.45)
});

/* ---------- M · R15b new pages (SF-05…06 hand-worked + CS-01…04 page-number guards) ---------- */
test('SF-05 $100 Grow yearly amortized ($79/mo ÷ 25) + 2.7% card → $6.16 (yearly discount)', () => {
  const r = calc('shopify', { price: 100, plan: 'grow', billing: 'yearly', gateway: 'shopify_payments', ordersPerMonth: 25 });
  assert.equal(r.lines[0].amount, $(3.16)); // $79 ÷ 25
  assert.equal(r.lines[1].amount, $(3.00)); // 2.7% × $100 + $0.30
  assert.equal(r.feesTotal, $(6.16));
  assert.equal(r.netProceeds, $(93.84));
});
test('SF-06 $200 Advanced monthly amortized ($399 ÷ 10) + 2.5% card → $45.20', () => {
  const r = calc('shopify', { price: 200, plan: 'advanced', billing: 'monthly', gateway: 'shopify_payments', ordersPerMonth: 10 });
  assert.equal(r.lines[0].amount, $(39.90)); // $399 ÷ 10
  assert.equal(r.lines[1].amount, $(5.30));  // 2.5% × $200 + $0.30
  assert.equal(r.feesTotal, $(45.20));
  assert.equal(r.netProceeds, $(154.80));
});
test('CS-01 /ebay-fees-vs-shopify/ $50 row: eBay $7.20 vs Shopify card $1.75, diff $5.45', () => {
  const eb = calc('ebay', { price: 50, category: 'most' });
  const sf = calc('shopify', { price: 50, plan: 'basic', billing: 'monthly', gateway: 'shopify_payments', ordersPerMonth: 30 });
  assert.equal(eb.feesTotal, $(7.20));   // 13.6% × $50 + $0.40
  assert.equal(sf.lines[1].amount, $(1.75)); // card line only (subscription is a separate table)
  assert.equal(eb.feesTotal - sf.lines[1].amount, $(5.45));
});
test('CS-02 /ebay-fees-vs-shopify/ $500 row: eBay $68.40 vs Shopify card $14.80, diff $53.60', () => {
  const eb = calc('ebay', { price: 500, category: 'most' });
  const sf = calc('shopify', { price: 500, plan: 'basic', billing: 'monthly', gateway: 'shopify_payments', ordersPerMonth: 30 });
  assert.equal(eb.feesTotal, $(68.40));
  assert.equal(sf.lines[1].amount, $(14.80));
  assert.equal(eb.feesTotal - sf.lines[1].amount, $(53.60));
});
test('CS-03 /etsy-fees-vs-shopify/ rows: $20 no-OA $2.35 / with 15% OA $5.35; $200 with OA $49.45', () => {
  assert.equal(calc('etsy', { price: 20 }).feesTotal, $(2.35));
  assert.equal(calc('etsy', { price: 20, offsiteAds: true, offsiteAdsRate: '15' }).feesTotal, $(5.35));
  assert.equal(calc('etsy', { price: 200, offsiteAds: true, offsiteAdsRate: '15' }).feesTotal, $(49.45)); // cap not hit
});
test('CS-04 /etsy-fees-vs-shopify/ quick answer + break-even inputs: $50 Etsy $5.20, $20 Shopify card $0.88, $50 diff $3.45', () => {
  assert.equal(calc('etsy', { price: 50 }).feesTotal, $(5.20));
  const sf = calc('shopify', { price: 20, plan: 'basic', billing: 'monthly', gateway: 'shopify_payments', ordersPerMonth: 30 });
  assert.equal(sf.lines[1].amount, $(0.88));
  assert.equal($(5.20) - calc('shopify', { price: 50, plan: 'basic', billing: 'monthly', gateway: 'shopify_payments', ordersPerMonth: 30 }).lines[1].amount, $(3.45));
});

/* ---------- N · R17b UK/AU namespaces (EBUK / EBAU / PPUK / PPAU hand-worked) ----------
 * Sources (all verified 2026-10-20, moce-ukau-facts-v1.md):
 *  - ebay_uk: ebay.co.uk/help/.../fees-business-sellers?id=4809 (last updated 2026-09-30), rates ex-VAT
 *  - ebay_au: ebay.com.au/help/.../ebay-stores-selling-fees-?id=4809 — EBAU-01…04 replicate the
 *    four OFFICIAL worked examples on that page verbatim ($2.98 / $24.42 / $17.16 / $477.73)
 *  - paypal_uk: paypal.com/uk/business/paypal-business-fees (last updated 2026-10-01)
 *  - paypal_au: paypal.com/au/business/paypal-business-fees (last updated 2026-10-13)
 * $() helper converts major units to cents regardless of currency — amounts are GBP/AUD pence/cents. */
test('EBUK-01 books £100 → 9.9% FVF + £0.40 per-order + 0.35% reg fee = £10.65', () => {
  const r = calc('ebay_uk', { price: 100, category: 'books' });
  assert.equal(r.lines[0].amount, $(9.90));
  assert.equal(r.lines[1].amount, $(0.40));
  assert.equal(r.lines[2].amount, $(0.35));
  assert.equal(r.feesTotal, $(10.65));
  assert.equal(r.netProceeds, $(89.35));
});
test('EBUK-02 jewellery_watches £1,500 → 14.9% ≤£1,000 then 4% + £0.40 + £5.25 = £174.65', () => {
  const r = calc('ebay_uk', { price: 1500, category: 'jewellery_watches' });
  assert.equal(r.lines[0].amount, $(169.00)); // 149.00 + 20.00
  assert.equal(r.feesTotal, $(174.65));
  assert.equal(r.netProceeds, $(1325.35));
});
test('EBUK-03 clothes_shoes exactly £10.00 → £0.30 per-order branch, reg fee half-up 4p = £1.53', () => {
  const r = calc('ebay_uk', { price: 10, category: 'clothes_shoes' });
  assert.equal(r.lines[1].amount, $(0.30));
  assert.equal(r.lines[2].amount, $(0.04));  // 3.5p half-up
  assert.equal(r.feesTotal, $(1.53));
  assert.equal(r.netProceeds, $(8.47));
});
test('EBUK-04 womens_bags £1,000 → £800 threshold: 12.9% then 7% + £0.40 + £3.50 = £121.10', () => {
  const r = calc('ebay_uk', { price: 1000, category: 'womens_bags' });
  assert.equal(r.lines[0].amount, $(117.20)); // 103.20 + 14.00
  assert.equal(r.feesTotal, $(121.10));
  assert.equal(r.netProceeds, $(878.90));
});
test('EBUK-05 vatOnFees toggle: books £100 fees £10.65 + 20% VAT £2.13 = £12.78', () => {
  const r = calc('ebay_uk', { price: 100, category: 'books', vatOnFees: true });
  assert.equal(r.lines[3].label.includes('VAT'), true);
  assert.equal(r.feesTotal, $(12.78));
  assert.equal(r.netProceeds, $(87.22));
});
test('EBUK-06 trainers item-price threshold: £120 item → 7% (not 11.9%), per-order still charged', () => {
  const r = calc('ebay_uk', { price: 120, category: 'trainers' });
  assert.equal(r.lines[0].amount, $(8.40)); // 7% × £120
  assert.equal(r.feesTotal, $(8.40 + 0.40 + 0.42));
  const lo = calc('ebay_uk', { price: 99.99, category: 'trainers' });
  assert.equal(lo.lines[0].amount, $(11.90)); // 11.9% × £99.99 → 1187.88... = 11.88 half-up
});
test('EBAU-01 OFFICIAL EXAMPLE Starter/Tier2 $20 → $0.30 + 13.4% = $2.98 (Starter uniform 13.4%)', () => {
  const r = calc('ebay_au', { price: 20, category: 'tier2', plan: 'starter' });
  assert.equal(r.lines[0].amount, $(2.68));
  assert.equal(r.feesTotal, $(2.98));
  assert.equal(r.netProceeds, $(17.02));
});
test('EBAU-02 OFFICIAL EXAMPLE Basic/Tier1 $300 → $0.33 + 8.03% = $24.42', () => {
  const r = calc('ebay_au', { price: 300, category: 'tier1', plan: 'basic' });
  assert.equal(r.lines[0].amount, $(24.09));
  assert.equal(r.feesTotal, $(24.42));
});
test('EBAU-03 OFFICIAL EXAMPLE Featured/Tier3 $150 → $0.33 + 11.22% = $17.16', () => {
  const r = calc('ebay_au', { price: 150, category: 'tier3', plan: 'featured' });
  assert.equal(r.feesTotal, $(17.16));
});
test('EBAU-04 OFFICIAL EXAMPLE Anchor/Tier4 $5,200 → 11.11% ≤$4,000 + 2.75% over + $0.33 = $477.73', () => {
  const r = calc('ebay_au', { price: 5200, category: 'tier4', plan: 'anchor' });
  assert.equal(r.lines[0].amount, $(477.40)); // 444.40 + 33.00
  assert.equal(r.feesTotal, $(477.73));
  assert.equal(r.netProceeds, $(4722.27));
});
test('EBAU-05 over-threshold + plan interaction: Basic/Tier2 $6,000 → 11.44% ≤4k + 2.75% over + $0.33 = $512.93', () => {
  const r = calc('ebay_au', { price: 6000, category: 'tier2', plan: 'basic' });
  assert.equal(r.lines[0].amount, $(512.60)); // 457.60 + 55.00
  assert.equal(r.feesTotal, $(512.93));
});
test('PPUK-01 £100 G&S domestic → 2.9% + £0.30 = £3.20', () => {
  const r = calc('paypal_uk', { price: 100 });
  assert.equal(r.feesTotal, $(3.20));
  assert.equal(r.netProceeds, $(96.80));
});
test('PPUK-02 £100 international: EEA sender +1.29% → £4.49; other sender +1.99% → £5.19', () => {
  assert.equal(calc('paypal_uk', { price: 100, international: true, senderRegion: 'eea' }).feesTotal, $(4.49));
  assert.equal(calc('paypal_uk', { price: 100, international: true }).feesTotal, $(5.19)); // default = other
});
test('PPAU-01 A$100 G&S domestic → 2.90% + A$0.30 = A$3.20; international +1.00% → A$4.20', () => {
  assert.equal(calc('paypal_au', { price: 100 }).feesTotal, $(3.20));
  assert.equal(calc('paypal_au', { price: 100, international: true }).feesTotal, $(4.20));
});
test('PPAU-02 micropayments A$8 → 5.00% + A$0.05 = A$0.45 (breaks even vs standard well below US $26.67)', () => {
  const r = calc('paypal_au', { price: 8, method: 'micropayments' });
  assert.equal(r.feesTotal, $(0.45));
  assert.equal(r.netProceeds, $(7.55));
});

/* ---------- O · R20b etsy_uk namespace (ETUK hand-worked; facts moce-etsyuk-facts-v1.md) ----------
 * Sources (all verified 2026-10-20):
 *  - help.etsy.com/hc/en-gb/articles/115014483627 (fees overview: $0.20 listing USD, 6.5% txn,
 *    Offsite Ads 15%/12% $100 USD cap, 2.5% FX)
 *  - help.etsy.com/hc/en-gb/articles/115015628847 (processing by bank country: UK 4% + £0.20 GBP;
 *    page updated 2026-10-20) — UK Regulatory Operating fee 0.48% (articles/1500011073202,
 *    updated 2026-10-17) — VAT 20% statutory (gov.uk/vat-rates; Etsy pages publish no number)
 * Hand-work: £20 item + £3 postage → listing 20p + txn 6.5%×2300=150p + proc 4%×2300+20=112p
 * + reg fee 0.48%×2300=11p = 293p = £2.93. $() = pence here. */
test('ETUK-01 £20 + £3 postage → 20p + 6.5% + (4%+£0.20) + 0.48% reg = £2.93 fees, £20.07 net', () => {
  const r = calc('etsy_uk', { price: 20, shipping: 3 });
  assert.equal(r.lines[0].amount, $(0.20));
  assert.equal(r.lines[1].amount, $(1.50));   // 149.5p half-up
  assert.equal(r.lines[2].amount, $(1.12));   // 92p + 20p
  assert.equal(r.lines[3].amount, $(0.11));   // 11.04p half-up
  assert.equal(r.feesTotal, $(2.93));
  assert.equal(r.netProceeds, $(20.07));
});
test('ETUK-02 vatOnFees toggle (no UK VAT ID): £2.93 fees + 20% VAT 59p = £3.52', () => {
  const r = calc('etsy_uk', { price: 20, shipping: 3, vatOnFees: true });
  assert.equal(r.lines[4].label.includes('VAT'), true);
  assert.equal(r.feesTotal, $(3.52));
  assert.equal(r.netProceeds, $(19.48));
});
test('ETUK-03 Offsite Ads 15% (sales < $10k/365d): +£3.45 → £6.38 total', () => {
  const r = calc('etsy_uk', { price: 20, shipping: 3, offsiteAds: true });
  assert.equal(r.lines[4].amount, $(3.45));
  assert.equal(r.feesTotal, $(6.38));
});
test('ETUK-04 Offsite Ads 12% + $100 USD cap: £900 + £50 → ads capped £100.00, fees £204.71, net £745.29', () => {
  const r = calc('etsy_uk', { price: 900, shipping: 50, offsiteAds: true, offsiteAdsRate: '12' });
  assert.equal(r.lines[4].amount, $(100.00)); // raw 12%×£950 = £114.00 > $100 cap (1:1 estimate, FX-disclosed)
  assert.equal(r.lines[4].label.includes('capped'), true);
  assert.equal(r.feesTotal, $(61.75 + 38.20 + 4.56 + 0.20 + 100.00));
  assert.equal(r.netProceeds, $(745.29));
});
test('ETUK-05 Etsy-collected buyer tax widens ONLY processing base: £20 + £3 + £4 tax → fees £3.09', () => {
  const r = calc('etsy_uk', { price: 20, shipping: 3, tax: 4 });
  assert.equal(r.lines[1].amount, $(1.50));   // txn base excludes buyer tax
  assert.equal(r.lines[2].amount, $(1.28));   // 4%×£27 + £0.20
  assert.equal(r.lines[3].amount, $(0.11));   // reg-fee base excludes buyer tax
  assert.equal(r.feesTotal, $(3.09));
  assert.equal(r.orderTotal, $(27.00));
  assert.equal(r.netProceeds, $(19.91));
});
test('ETUK-06 currency-conversion toggle 2.5% (listing currency ≠ bank currency): +58p → £3.51', () => {
  const r = calc('etsy_uk', { price: 20, shipping: 3, currencyConversion: true });
  assert.equal(r.lines[4].amount, $(0.58));   // 57.5p half-up
  assert.equal(r.feesTotal, $(3.51));
});
