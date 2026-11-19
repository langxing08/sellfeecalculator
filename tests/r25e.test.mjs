/* R25e test suite — data corrections to feerates v2026.11.5 (R25a review P-2/P-3).
 * P-2: paypal.micropayments note previously claimed breakeven vs. standard card at
 *      ~$26.67. Arithmetic: micro 4.99%+$0.09 vs standard_card 2.99%+$0.49 breaks even
 *      at exactly $20.00 ((0.49-0.09)/(0.0499-0.0299)); $26.67 is the breakeven vs.
 *      Checkout 3.49%+$0.49 ((0.49-0.09)/(0.0499-0.0349)). The official merchant-fees
 *      PDF (2026-05-14 edition, re-fetched 2026-11-19) publishes no breakeven figure —
 *      $26.67 was an unattributed in-house annotation.
 * P-3: mercari.selling_fee note dated the restructure 2026-01-06; official article 169
 *      ("Effective January 6, 2025: 10% selling fee") and article 2517 ("new fee
 *      structure starting January 6, 2025", ACH direct-deposit fee removed) both say
 *      2025. Site copy ("new 2025 structure" on home/compare/mercari pages + engine
 *      label) was already correct — these tests pin that alignment so library and copy
 *      cannot drift apart again.
 * Run: node --test tests/r25e.test.mjs */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const feesFile = readdirSync(path.join(ROOT, 'data')).filter(f => /^feerates\..+\.json$/.test(f) && !f.includes('SCAFFOLD'))[0];
const fees = JSON.parse(readFileSync(path.join(ROOT, 'data', feesFile), 'utf8'));

/* ---------- P-2: micropayments breakeven note ---------- */

test('R25e P-2: breakeven arithmetic — $20.00 vs standard card, ~$26.67 vs Checkout', () => {
  const micro = fees.platforms.paypal.fees.find(f => f.id === 'micropayments');
  const card  = fees.platforms.paypal.fees.find(f => f.id === 'standard_card');
  const chk   = fees.platforms.paypal.fees.find(f => f.id === 'checkout');
  const be = (a, b) => (b.fixed - a.fixed) / (a.rate - b.rate);
  assert.equal(be(micro, card).toFixed(2), '20.00');
  assert.equal(be(micro, chk).toFixed(2), '26.67');
});

test('R25e P-2: note names both breakevens with explicit comparands', () => {
  const micro = fees.platforms.paypal.fees.find(f => f.id === 'micropayments');
  assert.equal(micro.note,
    'Breaks even vs. standard card (2.99% + $0.49) at $20.00; vs. Checkout (3.49% + $0.49) at ~$26.67.');
  assert.equal(micro.rate, 0.0499);          // rate itself untouched
  assert.equal(micro.fixed, 0.09);
  assert.equal(micro.source.verified_date, '2026-11-19');
});

/* ---------- P-3: mercari restructure date 2025-01-06 ---------- */

test('R25e P-3: selling_fee note says 2025-01-06, no 2026 restructure date anywhere', () => {
  const m = fees.platforms.mercari;
  assert.equal(m.selling_fee.rate, 0.1);     // rate untouched
  assert.ok(m.selling_fee.note.includes('2025-01-06'), 'note must carry the 2025-01-06 date');
  const raw = readFileSync(path.join(ROOT, 'data', feesFile), 'utf8');
  const stray = raw.split('\n')
    .filter(l => l.includes('2026-01-06') && !l.includes('"changes"'));
  assert.deepEqual(stray, [], '2026-01-06 may only appear inside the changelog description');
});

test('R25e P-3: payment_processing note attributes the old fee and ACH removal to 2025-01-06', () => {
  const pp = fees.platforms.mercari.payment_processing;
  assert.equal(pp.fee, 0);
  assert.ok(pp.note.includes('buyer-paid 2.9% + $0.50'));
  assert.ok(pp.note.includes('2025-01-06'));
  assert.ok(pp.note.includes('Instant Pay $3'));
});

test('R25e P-3: mercari sources re-verified 2026-11-19', () => {
  const m = fees.platforms.mercari;
  assert.equal(m.verified_date, '2026-11-19');
  assert.equal(m.selling_fee.source.official_url, 'https://www.mercari.com/us/help_center/article/169');
  assert.equal(m.payment_processing.source.official_url, 'https://www.mercari.com/us/help_center/article/2517');
});

/* ---------- copy alignment: engine label + pages keep the (correct) 2025 wording ---------- */

test('R25e copy: engine + pages say "2025 structure" — consistent with the library date', () => {
  const engine = readFileSync(path.join(ROOT, 'src', 'js', 'engine.js'), 'utf8');
  assert.ok(engine.includes('(new 2025 structure)'));
  const home = readFileSync(path.join(ROOT, 'src', 'pages', 'home.html'), 'utf8');
  assert.ok(home.includes('(new structure)'));            // platform card, no year → not stale
  const compare = readFileSync(path.join(ROOT, 'src', 'pages', 'compare.html'), 'utf8');
  assert.ok(compare.includes('new 2025 structure'));
  const mpage = readFileSync(path.join(ROOT, 'src', 'pages', 'mercari-fee-calculator.html'), 'utf8');
  assert.ok(mpage.includes("Mercari's 2025 structure"));
  assert.ok(mpage.includes('ended 2025-01-06'));          // old payment fee row
  assert.ok(!mpage.includes('2026-01-06'));
});

/* ---------- version bump hygiene ---------- */

test('R25e version: v2026.11.5 + changelog entry present, no rate deltas vs v2026.11.4 semantics', () => {
  assert.equal(fees.schema_version, 'v2026.11.5');
  const e = fees.changelog.at(-1);
  assert.equal(e.version, 'v2026.11.5');
  assert.equal(e.date, '2026-11-19');
  assert.ok(e.changes.includes('R25e'));
  const cfg = JSON.parse(readFileSync(path.join(ROOT, 'site.config.json'), 'utf8'));
  assert.equal(cfg.version, 'v2026.11.5');                // version lock (build re-checks)
});
