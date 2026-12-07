/* Amazon FBA engine tests — strat-2026-12-07-935870aa (hand-worked, integer cents half-up per line).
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
assert.ok(FEES.platforms.amazon_fba, 'amazon_fba namespace present in feerates JSON');

const calc = (inputs) => FeeEngine.calc('amazon_fba', FEES, inputs);
const $ = (d) => Math.round(d * 100); // dollars → cents

/* ---------- FB · amazon_fba (hand-worked) ---------- */
test('FB-01 $25 most / small standard → referral $3.75 + fulfillment $3.06 + inbound $0.10 = $6.91', () => {
  const r = calc({ price: 25 });
  assert.equal(r.lines.length, 3);
  assert.equal(r.lines[0].amount, $(3.75));
  assert.equal(r.lines[1].amount, $(3.06));
  assert.equal(r.lines[2].amount, $(0.10));
  assert.equal(r.feesTotal, $(6.91));
  assert.equal(r.netProceeds, $(18.09));
  assert.equal(r.orderTotal, $(25.00));
  assert.equal(r.currency, 'USD');
});
test('FB-02 $1 item → tiered referral 15¢ < $0.30 minimum → $0.30 applied', () => {
  const r = calc({ price: 1 });
  assert.equal(r.lines[0].amount, $(0.30));
  assert.ok(r.lines[0].label.includes('minimum applied'));
  assert.equal(r.feesTotal, $(3.46));
  assert.equal(r.netProceeds, -246); // 1.00 − 3.46
});
test('FB-03 consumer electronics marginal tiers: $100 → 8% $8.00 (inclusive); $150 → $8.00 + 15%×$50 = $15.50', () => {
  assert.equal(calc({ price: 100, category: 'consumer_electronics' }).lines[0].amount, $(8.00));
  const hi = calc({ price: 150, category: 'consumer_electronics' });
  assert.equal(hi.lines[0].amount, $(15.50));
  assert.ok(hi.lines[0].label.includes('above $100.00'));
});
test('FB-04 category rates: clothing 17% $40 → $6.80; jewelry 20% $300 → $60.00', () => {
  assert.equal(calc({ price: 40, category: 'clothing_accessories' }).lines[0].amount, $(6.80));
  assert.equal(calc({ price: 300, category: 'jewelry' }).lines[0].amount, $(60.00));
});
test('FB-05 grocery tiers: $15 → $1.20 < $0.30 minimum → $0.30; $40 → $1.20 + 15%×$25 = $4.95', () => {
  const lo = calc({ price: 15, category: 'grocery' });
  assert.equal(lo.lines[0].amount, $(0.30));
  assert.ok(lo.lines[0].label.includes('minimum applied'));
  assert.equal(calc({ price: 40, category: 'grocery' }).lines[0].amount, $(4.95));
});
test('FB-06 weight picks the tier: 0.25 lb → small standard; 2.5 lb → Standard 5; 10 lb → $5.93 + $0.39×6 = $8.27', () => {
  assert.equal(calc({ price: 10, weightLb: 0.25 }).lines[1].amount, $(3.06));
  assert.equal(calc({ price: 10, weightLb: 2.5 }).lines[1].amount, $(5.35));
  const r = calc({ price: 30, weightLb: 10 });
  assert.equal(r.lines[1].amount, $(8.27));
  assert.ok(r.lines[1].label.includes('Standard 7'));
  assert.equal(r.lines[2].amount, $(0.62)); // inbound band > 2 lb
  assert.equal(r.feesTotal, $(13.39));
  assert.equal(r.netProceeds, $(16.61));
});
test('FB-07 peak storage: 2 cu ft Oct–Dec ÷ 10 units/mo → $0.48/unit; $100 → fees $18.64', () => {
  const r = calc({ price: 100, volumeCuFt: 2, peakSeason: true, unitsPerMonth: 10 });
  assert.equal(r.lines.length, 4);
  assert.equal(r.lines[3].amount, $(0.48));
  assert.ok(r.lines[3].label.includes('Oct–Dec'));
  assert.equal(r.feesTotal, $(18.64));
  assert.equal(r.netProceeds, $(81.36));
});
test('FB-08 non-peak oversize storage: 1 cu ft ÷ 30 units → 1.6¢ half-up = $0.02; fees $10.68 on $50', () => {
  const r = calc({ price: 50, volumeCuFt: 1, storageType: 'oversize' });
  assert.equal(r.lines[3].amount, $(0.02));
  assert.equal(r.feesTotal, $(10.68));
});
test('FB-09 inboundPlacement:false → split shipment, no placement line', () => {
  const r = calc({ price: 25, inboundPlacement: false });
  assert.equal(r.lines.length, 2);
  assert.equal(r.feesTotal, $(6.81));
});
test('FB-10 unknown category falls back to most (15%)', () => {
  const r = calc({ price: 25, category: 'gadget' });
  assert.equal(r.lines[0].amount, $(3.75));
  assert.ok(r.lines[0].label.includes('most categories'));
});
test('FB-11 seller-charged shipping joins the referral base: $20 + $5 ship → $3.75 on $25', () => {
  const r = calc({ price: 20, shipping: 5 });
  assert.equal(r.lines[0].amount, $(3.75));
  assert.equal(r.orderTotal, $(25.00));
  assert.equal(r.netProceeds, $(18.09));
});
test('FB-12 boundary: $0 and negative price → $0.30 minimum still charged, net negative in fmt', () => {
  for (const price of [0, -5]) {
    const r = calc({ price });
    assert.equal(r.feesTotal, $(3.46));
    assert.equal(r.netProceeds, -346);
    assert.equal(r.fmt.net, '-$3.46');
  }
});
test('FB-13 sizeTier select without weight: standard_4 (1–2 lb) → $4.77', () => {
  const r = calc({ price: 10, sizeTier: 'standard_4' });
  assert.equal(r.lines[1].amount, $(4.77));
});
test('structural: every amazon_fba line carries source url + verifiedAt across input combos', () => {
  const combos = [
    { price: 100 },
    { price: 100, category: 'consumer_electronics', weightLb: 5 },
    { price: 100, volumeCuFt: 3, peakSeason: true, unitsPerMonth: 5, storageType: 'oversize' },
    { price: 100, inboundPlacement: false, sizeTier: 'standard_4' },
  ];
  for (const inp of combos) {
    const r = calc(inp);
    assert.ok(r.lines.length >= 2, 'lines present');
    for (const l of r.lines) {
      assert.ok(l.source && l.source.url, 'line "' + l.label + '" missing source url');
      assert.match(l.source.verifiedAt, /^\d{4}-\d{2}-\d{2}$/, 'line missing verifiedAt');
    }
  }
});
