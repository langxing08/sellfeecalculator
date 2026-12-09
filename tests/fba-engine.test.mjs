/* Amazon FBA engine tests — feerate-db v2026.11.5 platforms.amazon_fba + calculators.amazon_fba.
 * /amazon-fba-fee-calculator/ data+engine task (strat-2026-12-07-935870aa).
 * Normal + boundary coverage: referral category forks & $0.30/item minimum, fulfillment weight
 * bands (1 lb / 2 lb inclusive boundaries, per-lb above 2 lb half-up), inbound placement,
 * monthly storage season fork, standard-size 20 lb ceiling, multi-unit orders, zero-price edge,
 * hyphenated calc alias, line source anchors, eBay compare-row parity.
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
assert.ok(FEES.platforms.amazon_fba, 'platforms.amazon_fba present in ' + feesFile);

const calc = (platform, inputs) => FeeEngine.calc(platform, FEES, inputs);
const $ = (d) => Math.round(d * 100); // dollars → cents

/* ---------- A · referral fee (category forks + $0.30/item minimum) ---------- */
test('FB-01 $25 most 15% + ≤1 lb fulfillment + placement → $7.10 fees, $17.90 net', () => {
  const r = calc('amazon_fba', { price: 25, category: 'most', weightLb: 1 });
  assert.equal(r.lines[0].amount, $(3.75));  // 15% × $25
  assert.equal(r.lines[1].amount, $(3.06));  // standard ≤ 1 lb band
  assert.equal(r.lines[2].amount, $(0.29));  // inbound placement (standard)
  assert.equal(r.feesTotal, $(7.10));
  assert.equal(r.netProceeds, $(17.90));
  assert.equal(r.orderTotal, $(25.00));
});
test('FB-02 referral base = item + seller-charged shipping: $50+$10 → $9.00 referral', () => {
  const r = calc('amazon_fba', { price: 50, shipping: 10, category: 'most', weightLb: 1 });
  assert.equal(r.lines[0].amount, $(9.00));
  assert.equal(r.feesTotal, $(9.00 + 3.06 + 0.29));
  assert.equal(r.netProceeds, $(60 - 9 - 3.06 - 0.29));
});
test('FB-03 category forks: consumer_electronics 8% / jewelry 20%; unknown → most 15%', () => {
  const el = calc('amazon_fba', { price: 100, category: 'consumer_electronics', weightLb: 2 });
  assert.equal(el.lines[0].amount, $(8.00));
  assert.equal(el.lines[1].amount, $(3.39)); // exactly 2 lb → 1–2 lb band (inclusive)
  assert.equal(el.feesTotal, $(8.00 + 3.39 + 0.29));
  const jw = calc('amazon_fba', { price: 100, category: 'jewelry', weightLb: 1 });
  assert.equal(jw.lines[0].amount, $(20.00));
  const fb = calc('amazon_fba', { price: 25, category: 'does_not_exist', weightLb: 1 });
  assert.equal(fb.feesTotal, $(7.10)); // falls back to most (FB-01)
  assert.ok(el.lines[0].label.includes('Consumer Electronics'));
});
test('FB-04 $0.30/item minimum: $1 item → referral $0.30, negative payout disclosed', () => {
  const r = calc('amazon_fba', { price: 1, category: 'most', weightLb: 1 });
  assert.equal(r.lines[0].amount, $(0.30));
  assert.ok(r.lines[0].label.includes('minimum'));
  assert.equal(r.feesTotal, $(0.30 + 3.06 + 0.29));
  assert.equal(r.netProceeds, $(1 - 0.30 - 3.06 - 0.29)); // −$2.65: FBA cost exceeds price on low-ticket items
});

/* ---------- B · weight bands + storage ---------- */
test('FB-05 weight boundaries: 1 lb / 2 lb inclusive; per-lb above 2 lb half-up', () => {
  const f = (w) => calc('amazon_fba', { price: 10, weightLb: w }).lines[1].amount;
  assert.equal(f(1), $(3.06));    // ≤ 1 lb inclusive
  assert.equal(f(1.01), $(3.39)); // next band starts above 1 lb
  assert.equal(f(2), $(3.39));    // 1–2 lb inclusive
  assert.equal(f(2.01), $(3.67)); // +0.34¢ → rounds to 0 at 2.01 lb
  assert.equal(f(2.05), $(3.69)); // 1.7¢ half-up → 2¢
  assert.equal(f(3), $(4.01));    // $3.67 + $0.34
  assert.equal(f(20), $(9.79));   // $3.67 + 18 × $0.34
});
test('FB-06 weight missing → ≤ 1 lb band default; weight > 20 lb throws (oversize not modelled)', () => {
  assert.equal(calc('amazon_fba', { price: 10 }).lines[1].amount, $(3.06));
  assert.throws(() => calc('amazon_fba', { price: 10, weightLb: 20.5 }), /oversize/);
  assert.throws(() => calc('amazon_fba', { price: 10, weightLb: 55 }), /not modelled/);
});
test('FB-07 storage line: 1 cu ft Jan–Sep $0.78 → $7.88 total; 0.5 cu ft Oct–Dec $1.20', () => {
  const r = calc('amazon_fba', { price: 25, category: 'most', weightLb: 1, storageCuFt: 1 });
  assert.equal(r.lines.length, 4);
  assert.equal(r.lines[3].amount, $(0.78));
  assert.ok(r.lines[3].label.includes('Jan–Sep'));
  assert.equal(r.feesTotal, $(7.88));
  assert.equal(r.netProceeds, $(17.12));
  const q4 = calc('amazon_fba', { price: 25, category: 'most', weightLb: 1, storageCuFt: 0.5, storageSeason: 'oct_dec' });
  assert.equal(q4.lines[3].amount, $(1.20)); // 0.5 × $2.40
  assert.ok(q4.lines[3].label.includes('Oct–Dec'));
  assert.equal(q4.feesTotal, $(3.75 + 3.06 + 0.29 + 1.20));
});
test('FB-08 no storageCuFt → 3 fee lines only', () => {
  const r = calc('amazon_fba', { price: 25, category: 'most', weightLb: 1 });
  assert.equal(r.lines.length, 3);
});

/* ---------- C · multi-unit, zero-price edge, hyphen alias ---------- */
test('FB-09 units=2: fulfillment/placement ×2, minimum ×2, referral on order total', () => {
  const r = calc('amazon_fba', { price: 60, category: 'most', weightLb: 1, units: 2 });
  assert.equal(r.lines[0].amount, $(9.00));  // 15% × $60 ≥ 2 × $0.30
  assert.equal(r.lines[1].amount, $(6.12));  // $3.06 × 2
  assert.equal(r.lines[2].amount, $(0.58));  // $0.29 × 2
  assert.equal(r.feesTotal, $(15.70));
  assert.equal(r.netProceeds, $(44.30));
});
test('FB-10 units=3 minimum ×3: $4 total → referral $0.90', () => {
  const r = calc('amazon_fba', { price: 4, category: 'most', weightLb: 1, units: 3 });
  assert.equal(r.lines[0].amount, $(0.90)); // min $0.30 × 3 > 15% × $4 = $0.60
  assert.equal(r.lines[1].amount, $(3.06 * 3));
  assert.equal(r.lines[2].amount, $(0.29 * 3));
});
test('FB-11 zero price → referral minimum still charged, no crash', () => {
  const r = calc('amazon_fba', { price: 0, category: 'most', weightLb: 1 });
  assert.equal(r.lines[0].amount, $(0.30));
  assert.equal(r.netProceeds, $(0 - 0.30 - 3.06 - 0.29));
});
test("FB-12 hyphenated alias calc('amazon-fba') === calc('amazon_fba')", () => {
  assert.equal(calc('amazon-fba', { price: 25, weightLb: 1 }).feesTotal, calc('amazon_fba', { price: 25, weightLb: 1 }).feesTotal);
});

/* ---------- structural: source anchors + eBay compare parity ---------- */
test('every amazon_fba line carries a source url + verifiedAt', () => {
  for (const inputs of [
    { price: 25, weightLb: 1 },
    { price: 100, category: 'consumer_electronics', weightLb: 2 },
    { price: 50, shipping: 5, category: 'jewelry', weightLb: 0.5, storageCuFt: 0.5, storageSeason: 'oct_dec' },
    { price: 200, weightLb: 10, units: 2 },
  ]) {
    const r = calc('amazon_fba', inputs);
    assert.ok(r.lines.length >= 3, 'amazon_fba has lines');
    for (const l of r.lines) {
      assert.ok(l.source && l.source.url, 'line "' + l.label + '" missing source url');
      assert.match(l.source.verifiedAt, /^\d{4}-\d{2}-\d{2}$/, 'line missing verifiedAt');
    }
  }
});
test('FB-13 compare parity for /amazon-fba-fee-calculator/ cross-links: eBay $25 $3.80 vs FBA $7.10', () => {
  const eb = calc('ebay', { price: 25, category: 'most' });
  const fba = calc('amazon_fba', { price: 25, category: 'most', weightLb: 1 });
  assert.equal(eb.feesTotal, $(3.80));  // 13.6% × $25 + $0.40 per-order (order > $10)
  assert.equal(fba.feesTotal, $(7.10)); // referral $3.75 + fulfillment $3.06 + placement $0.29
  assert.ok(fba.feesTotal > eb.feesTotal);
});
