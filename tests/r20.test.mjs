/* R20d test suite — new page math locked against hand-worked examples.
 * Every number below was hand-derived first (see comments), then encoded,
 * so a future engine/data regression can't silently drift the published pages.
 * Run: node --test tests/r20.test.mjs */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const vm = require('vm');
const engineSrc = readFileSync(new URL('../src/js/engine.js', import.meta.url), 'utf8');
const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(engineSrc, ctx);
const FeeEngine = ctx.window.FeeEngine || ctx.FeeEngine;

// discover the single production feerates JSON (same rule as engine.test.mjs / validate-feerates.mjs)
import { readdirSync as _rd } from 'node:fs';
const _feesFile = _rd(new URL('../data', import.meta.url)).filter(f => /^feerates\..+\.json$/.test(f) && !f.includes('SCAFFOLD'))[0];
const fees = JSON.parse(readFileSync(new URL('../data/' + _feesFile, import.meta.url), 'utf8'));
const usd = (c) => '$' + (c / 100).toFixed(2);
const gbp = (c) => '£' + (c / 100).toFixed(2);

/* ---------- ① vs page: same item, four payouts ---------- */
test('R20 ① vs page $50: eBay 7.20 / Poshmark 10.00 / Mercari 5.00 / Depop 2.10', () => {
  const cases = [
    ['ebay', { price: 50 }, 720, '7.20'],
    ['poshmark', { price: 50 }, 1000, '10.00'],
    ['mercari', { price: 50 }, 500, '5.00'],
    ['depop', { price: 50, shipping: 0, market: 'US' }, 210, '2.10'],
  ];
  for (const [p, inp, expC, expS] of cases) {
    const r = FeeEngine.calc(p, fees, inp);
    assert.equal(usd(r.feesTotal), '$' + expS, p);
    assert.equal(r.feesTotal, expC, p + ' cents');
  }
});

test('R20 ① vs page $14.99 row: 2.44 / 2.95 / 1.50 / 0.94', () => {
  assert.equal(FeeEngine.calc('ebay', fees, { price: 14.99 }).feesTotal, 244);
  assert.equal(FeeEngine.calc('poshmark', fees, { price: 14.99 }).feesTotal, 295);
  assert.equal(FeeEngine.calc('mercari', fees, { price: 14.99 }).feesTotal, 150);
  assert.equal(FeeEngine.calc('depop', fees, { price: 14.99, market: 'US' }).feesTotal, 94);
});

test('R20 ① vs page $200 row: 27.60 / 40.00 / 20.00 / 7.05', () => {
  assert.equal(FeeEngine.calc('ebay', fees, { price: 200 }).feesTotal, 2760);
  assert.equal(FeeEngine.calc('poshmark', fees, { price: 200 }).feesTotal, 4000);
  assert.equal(FeeEngine.calc('mercari', fees, { price: 200 }).feesTotal, 2000);
  assert.equal(FeeEngine.calc('depop', fees, { price: 200, market: 'US' }).feesTotal, 705);
});

/* ---------- ② trading cards: worked examples incl. $7,500 breakpoint ---------- */
test('R20 ② cards: $100 → fees 13.65, keep 86.35', () => {
  const r = FeeEngine.calc('ebay', fees, { price: 100, category: 'collectible_cards' });
  assert.equal(r.feesTotal, 1365);
  assert.equal(r.netProceeds, 8635);
});

test('R20 ② cards: $7,500 → fees 994.15; $10,000 → fees 1052.90 (breakpoint math)', () => {
  const a = FeeEngine.calc('ebay', fees, { price: 7500, category: 'collectible_cards' });
  assert.equal(a.feesTotal, 99415);            // 7500×13.25% = 993.75 + 0.40
  assert.equal(a.netProceeds, 650585);
  const b = FeeEngine.calc('ebay', fees, { price: 10000, category: 'collectible_cards' });
  assert.equal(b.feesTotal, 105290);           // 993.75 + 2500×2.35% + 0.40
  assert.equal(b.netProceeds, 894710);
});

test('R20 ② cards store contrast: Basic+ store pays 12.35% to $2,500 → $7,500 order saves 567.50', () => {
  const st = fees.platforms.ebay.store_tiers;
  const tiers = st.fvf_basic_plus.collectible_cards.fvf_tiers; // [{up_to:2500,rate:.1235},{rate:.0235}]
  assert.equal(tiers[0].rate, 0.1235);
  assert.equal(tiers[1].rate, 0.0235);
  const storeFvf = Math.round(2500 * 100 * 0.1235 + 5000 * 100 * 0.0235) + 40; // 30875+11750+40 = 426.65
  assert.equal(storeFvf, 42665);
  const noStore = FeeEngine.calc('ebay', fees, { price: 7500, category: 'collectible_cards' }).feesTotal;
  assert.equal(noStore - storeFvf, 56750);
});

/* ---------- ⑧ store break-even: subscription ÷ 0.9 points ---------- */
test('R20 ⑧ store break-evens: Basic ≈ $3,100/mo, Premium ≈ $8,300, Anchor ≈ $38,900', () => {
  const st = fees.platforms.ebay.store_tiers.tiers;
  assert.equal(st.basic.monthly_fee.monthly_renewal, 27.95);
  assert.equal(st.premium.monthly_fee.monthly_renewal, 74.95);
  assert.equal(st.anchor.monthly_fee.monthly_renewal, 349.95);
  // rate gap: most 13.6% → 12.7%
  const gap = fees.platforms.ebay.categories.most.fvf_tiers[0].rate - st.fvf_basic_plus ? 0.009 : 0;
  assert.equal(Math.round(st.basic.monthly_fee.monthly_renewal / 0.009), 3106);   // ≈ $3,100
  assert.equal(Math.round(st.premium.monthly_fee.monthly_renewal / 0.009), 8328); // ≈ $8,300
  assert.equal(Math.round(st.anchor.monthly_fee.monthly_renewal / 0.009), 38883);  // ≈ $38,900
});

/* ---------- ⑥ Etsy UK: £50 item + £4 postage ---------- */
test('R20 ⑥ etsy_uk £50+£4: fees £6.33, keep £47.67 (listing+txn+proc+regulatory)', () => {
  const r = FeeEngine.calc('etsy_uk', fees, { price: 50, shipping: 4 });
  assert.equal(gbp(r.feesTotal), '£6.33');
  assert.equal(r.netProceeds, 4767);
  // line-level: 0.20 + 3.51 + 2.36 + 0.26 (string compare — vm arrays cross contexts)
  assert.equal(r.lines.map(l => l.amount).join(','), '20,351,236,26');
});

test('R20 ⑥ etsy_uk toggles: VAT on fees +20% when no UK VAT ID; conversion 2.5% adds a line', () => {
  const base = FeeEngine.calc('etsy_uk', fees, { price: 50, shipping: 4 });
  const vat = FeeEngine.calc('etsy_uk', fees, { price: 50, shipping: 4, vatOnFees: true });
  assert.equal(vat.lines.length, base.lines.length + 1);
  assert.equal(vat.lines.at(-1).label.startsWith('VAT on seller fees'), true);
  assert.equal(vat.feesTotal - base.feesTotal, 127); // 20% of 633 = 126.6 → 127
  const cc = FeeEngine.calc('etsy_uk', fees, { price: 50, shipping: 4, currencyConversion: true });
  assert.equal(cc.lines.length, base.lines.length + 1);
  assert.equal(cc.lines.at(-1).label.startsWith('Currency conversion'), true);
});

test('R20 ⑥ etsy_uk vs etsy US processing differs: 4%+£0.20 vs 3%+$0.25', () => {
  const ukP = fees.platforms.etsy_uk.payment_processing;
  const usP = fees.platforms.etsy.payment_processing;
  assert.equal(ukP.rate, 0.04); assert.equal(ukP.fixed, 0.20);
  assert.equal(usP.rate, 0.03); assert.equal(usP.fixed, 0.25);
  assert.equal(fees.platforms.etsy_uk.regulatory_operating_fee.rate, 0.0048);
});

/* ---------- ⑦ Etsy pricing formula: fees built into the price ---------- */
test('R20 ⑦ pricing formula: (22+18+10+0.45)/(1-0.095) = 55.75 → keep ≈ costs+profit', () => {
  const price = Math.round(((22 + 18 + 10 + 0.45) / (1 - 0.095)) * 100) / 100; // 55.75
  assert.equal(price, 55.75);
  const r = FeeEngine.calc('etsy', fees, { price, category: 'physical' });
  assert.equal(usd(r.feesTotal), '$5.74');   // 0.20 + 6.5% + 3% + 0.25 on 55.75 (per-line rounding)
  assert.equal(r.netProceeds, 5001);          // costs 40 + profit 10 + 1¢ rounding
  // cents-tight variant: $55.74 keeps exactly $50.00
  assert.equal(FeeEngine.calc('etsy', fees, { price: 55.74, category: 'physical' }).netProceeds, 5000);
});

/* ---------- static anchors on the new pages ---------- */
const page = (f) => readFileSync(new URL('../src/pages/' + f, import.meta.url), 'utf8');
test('R20 static: tax pages carry both $20,000 AND 200 — never one half', () => {
  for (const f of ['etsy-1099-k.html', 'poshmark-1099.html']) {
    const s = page(f);
    assert.ok(s.includes('$20,000') && s.includes('200 transactions'), f);
    assert.ok(/\$600/.test(s) && /repealed/i.test(s), f + ' debunks $600');
  }
});
test('R20 static: gates — no {R20b}/{R20e} placeholders left in new pages', () => {
  for (const f of ['etsy-fee-calculator-uk.html', 'ebay-store-fees.html']) {
    assert.doesNotMatch(page(f), /\{R20[be][^}]*\}/i, f);
  }
});
test('R20 static: vs page preset + four-platform table; cards page preset to 13.25%', () => {
  const vs = page('ebay-vs-poshmark-vs-mercari.html');
  assert.ok(vs.includes('data-preset="resale4"'));
  assert.ok(vs.includes('Depop keeps'));
  const tc = page('ebay-fee-calculator-trading-cards.html');
  assert.ok(tc.includes('data-category="collectible_cards"'));
  assert.ok(tc.includes('13.25%'));
  assert.ok(tc.includes('$7,500'));
});
test('R20 static: whitelists in lockstep — waitlist SOURCE_PAGES ⊇ new routes, worker feature added', () => {
  const wl = readFileSync(new URL('../src/js/waitlist.js', import.meta.url), 'utf8');
  const wk = readFileSync(new URL('../worker/worker.js', import.meta.url), 'utf8');
  const routes = ['/ebay-vs-poshmark-vs-mercari/', '/ebay-fee-calculator/trading-cards/', '/etsy-1099-k/',
    '/poshmark-1099/', '/etsy-fee-calculator/uk/', '/etsy-pricing-template/', '/ebay-store-fees/'];
  for (const r of routes) {
    assert.ok(wl.includes("'" + r + "'"), 'waitlist missing ' + r);
    assert.ok(wk.includes("'" + r + "'"), 'worker missing ' + r);
  }
  assert.ok(wk.includes("'etsy-pricing-template'"), 'worker feature whitelist missing etsy-pricing-template');
});
