/* R21c test suite — feerates v2026.11.4: platforms.tiktok_shop + platforms.grailed.
 * 12 hand-worked examples (TTS-01..06, GR-01..06) from moce-tiktok-grailed-ingest-v1.md §3,
 * each cross-verified in R21b against official worked examples (TTS-01/06) and third-party
 * recomputations (GR-01..05 verifiedfees, GR-06 tryly). Numbers below are computed FROM the
 * DB tables (integer cents, half-up rounding) and locked to the hand-derived values, so a
 * future data regression can't silently drift them.
 * Engine calculators ship with the R21e page batch — these assertions are data-level.
 * Run: node --test tests/r21.test.mjs */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const feesFile = readdirSync(path.join(ROOT, 'data')).filter(f => /^feerates\..+\.json$/.test(f) && !f.includes('SCAFFOLD'))[0];
const fees = JSON.parse(readFileSync(path.join(ROOT, 'data', feesFile), 'utf8'));

const ttk = fees.platforms.tiktok_shop;
const gr = fees.platforms.grailed;

/* cents math: x in cents, rate decimal → cents, half-up */
const pct = (cents, rate) => Math.round(cents * rate);          // rate has ≤4 dp; cents*rate is exact enough at these magnitudes
const halfUp = (centsFloat) => Math.floor(centsFloat + 0.5);

/* ---------- library-level locks ---------- */
test('R21c library: v2026.11.5 library + both platforms present, sources dated 2026-10-23', () => {
  assert.equal(fees.schema_version, 'v2026.11.5');
  assert.equal(ttk.verified_date, '2026-10-23');
  assert.equal(gr.verified_date, '2026-10-23');
  assert.equal(ttk.referral_fee.default_rate, 0.06);
  assert.equal(ttk.per_order_processing_fee, null);
  assert.equal(ttk.refund_administration_fee.rate, 0.20);
  assert.equal(ttk.refund_administration_fee.cap_per_sku, 5.00);
  assert.equal(gr.seller_fee.tiers[0].rate, 0.09);
  assert.equal(gr.seller_fee.tiers[1].rate, 0.06);
  assert.equal(gr.seller_fee.tiers[1].minimum_fee, 1.99);
  assert.equal(gr.payment_processing.levels[0].domestic.rate, 0.0349);
  assert.equal(gr.payment_processing.levels[0].domestic.fixed, 0.49);
  assert.equal(gr.payment_processing.levels[0].international.rate, 0.0499);
});

/* ---------- tiktok_shop: TTS-01..06 ---------- */

/* referral fee from DB rates; over $10,000 legs use the override's over_10k_rate */
function ttkReferral(baseCents, rate) { return pct(baseCents, rate); }

test('TTS-01 formula check (official definition): $102 pay + $5 discount − $2 tax → base $105, fee $6.30, net $98.70', () => {
  const base = 10200 + 500 - 200;                                // 10500
  const fee = ttkReferral(base, ttk.referral_fee.default_rate);  // 6% from DB
  assert.equal(fee, 630);
  assert.equal(base - fee, 9870);  // CORRECTED: ingest-v1 printed net $95.70 (=102−6.30, mixed bases);
                                   // self-consistent net on the fee base is 105−6.30=$98.70. Official page has
                                   // no referral worked example; formula verified verbatim on T2 (2026-10-23).
});

test('TTS-02 $20 apparel @default 6% → fee $1.20, net $18.80', () => {
  const fee = ttkReferral(2000, ttk.referral_fee.default_rate);
  assert.equal(fee, 120);
  assert.equal(2000 - fee, 1880);
});

test('TTS-03 $1,000 diamond jewelry @5% override → fee $50.00, net $950.00', () => {
  const r = ttk.referral_fee.category_overrides[0].rate;         // jewelry 5%
  assert.equal(r, 0.05);
  const fee = ttkReferral(100000, r);
  assert.equal(fee, 5000);
  assert.equal(100000 - fee, 95000);
});

test('TTS-04 $12,000 pre-owned watch: 5% first $10k + 3% over (DB over_10k_rate) → fee $560.00, net $11,440.00', () => {
  const o = ttk.referral_fee.category_overrides[1];              // pre-owned: 0.05 / over_10k 0.03
  assert.equal(o.rate, 0.05); assert.equal(o.over_10k_rate, 0.03);
  const fee = pct(1000000, o.rate) + pct(200000, o.over_10k_rate);
  assert.equal(fee, 56000);
  assert.equal(1200000 - fee, 1144000);
});

test('TTS-04b $12,000 collectible: 6% first $10k + 3% over → fee $660.00, net $11,340.00', () => {
  const o = ttk.referral_fee.category_overrides[2];              // collectibles: 0.06 / over_10k 0.03
  assert.equal(o.rate, 0.06); assert.equal(o.over_10k_rate, 0.03);
  const fee = pct(1000000, o.rate) + pct(200000, o.over_10k_rate);
  assert.equal(fee, 66000);
  assert.equal(1200000 - fee, 1134000);
});

test('TTS-05 new seller $100 first-month @3% promo → fee $3.00, net $97.00', () => {
  const p = ttk.referral_fee.new_seller_promo;
  assert.equal(p.rate, 0.03); assert.equal(p.duration_days, 30);
  const fee = ttkReferral(10000, p.rate);
  assert.equal(fee, 300);
  assert.equal(10000 - fee, 9700);
});

test('TTS-06 refund administration fee (official scenarios): 20% of SKU referral fee, $5 cap → $0.12 / $5.00', () => {
  const admin = (skuReferralFeeCents) =>
    Math.min(pct(skuReferralFeeCents, ttk.refund_administration_fee.rate),
             Math.round(ttk.refund_administration_fee.cap_per_sku * 100));
  assert.equal(admin(pct(1000, 0.06)), 12);    // $10 SKU → referral $0.60 → 20% = $0.12
  assert.equal(admin(pct(50000, 0.06)), 500);  // $500 SKU → referral $30 → 20% = $6 → capped $5.00
});

/* ---------- grailed: GR-01..06 ---------- */

/* commission + processing from DB tables; cents, half-up at the end of each fee line */
function grailed(saleCents, { intl = false, level = 'stripe_onboarded' } = {}) {
  const tiers = gr.seller_fee.tiers;
  const tier = saleCents >= 12000 ? tiers[0] : tiers[1];
  const minFee = tier.minimum_fee ? Math.round(tier.minimum_fee * 100) : 0;
  const commission = Math.max(pct(saleCents, tier.rate), minFee);
  const lv = gr.payment_processing.levels.find(l => l.id === level);
  assert.ok(lv, 'level ' + level);
  const leg = intl ? lv.international : lv.domestic;
  const processing = halfUp(saleCents * leg.rate + leg.fixed * 100);
  const total = commission + processing;
  return { commission, processing, total, net: saleCents - total };
}

test('GR-01 $200 jacket, US Stripe-onboarded → comm $18.00 + proc $7.47 = $25.47, net $174.53', () => {
  const r = grailed(20000);
  assert.deepEqual(r, { commission: 1800, processing: 747, total: 2547, net: 17453 });
});

test('GR-02 $50 tee, US onboarded → comm $3.00 + proc $2.24 = $5.24, net $44.76', () => {
  const r = grailed(5000);
  assert.deepEqual(r, { commission: 300, processing: 224, total: 524, net: 4476 });
});

test('GR-03 $25 low value trips the $1.99 minimum → comm $1.99 + proc $1.36 = $3.35, net $21.65', () => {
  const r = grailed(2500);
  assert.deepEqual(r, { commission: 199, processing: 136, total: 335, net: 2165 });
});

test('GR-04 $100 listing + $10 buyer shipping, no Grailed Label → sale base $110: comm $6.60 + proc $4.33 = $10.93, net $99.07', () => {
  const r = grailed(11000);   // commission & processing both on sale price incl. shipping (base assumption, flagged in DB)
  assert.deepEqual(r, { commission: 660, processing: 433, total: 1093, net: 9907 });
});

test('GR-05 the $120 cliff is NON-monotonic: $119 nets $107.22 > $120 nets $104.52', () => {
  const a = grailed(11900);
  const b = grailed(12000);
  assert.deepEqual(a, { commission: 714, processing: 464, total: 1178, net: 10722 });
  assert.deepEqual(b, { commission: 1080, processing: 468, total: 1548, net: 10452 });
  assert.ok(a.net > b.net, 'pricing at $119 must beat $120 — the cliff copy depends on this');
});

test('GR-06 $250 international buyer, onboarded → comm $22.50 + proc (4.99%+$0.49) $12.97 = $35.47, net $214.53', () => {
  const r = grailed(25000, { intl: true });
  assert.deepEqual(r, { commission: 2250, processing: 1297, total: 3547, net: 21453 });
});
