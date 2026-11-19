/* R18b tests — PayPal page tool use cases (≥4) + geo split branches (≥3) + worker injection.
 * Geo policy (decisions #15 ①): UK/EU (GDPR-aligned set) and UNKNOWN country →
 * cookieless Plausible only; GA4 loads only for known non-EU countries.
 * Run: node --test tests/paypal-geo.test.mjs  (also picked up by npm test)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
await import(path.join(ROOT, 'src/js/engine.js'));
const FeeEngine = globalThis.FeeEngine;
assert.ok(FeeEngine && FeeEngine.calc, 'FeeEngine loaded');
// geo.js attaches sfcGeoRegion/sfcGeoGA4Allowed to globalThis in browser mode
await import(path.join(ROOT, 'src/js/geo.js'));
assert.ok(typeof globalThis.sfcGeoRegion === 'function', 'geo classifier loaded');
await import(path.join(ROOT, 'src/js/paypal-fx.js'));
const FX = globalThis.SfcPaypalFx;
assert.ok(FX && FX.spreadCents, 'SfcPaypalFx loaded');

const dataDir = path.join(ROOT, 'data');
const feesJson = readdirSync(dataDir).filter(f => /^feerates\..+\.json$/.test(f) && !f.includes('SCAFFOLD'))[0];
const FEES = JSON.parse(readFileSync(path.join(dataDir, feesJson), 'utf8'));

const calc = (platform, inputs) => FeeEngine.calc(platform, FEES, inputs);
const $ = (d) => Math.round(d * 100); // dollars → cents

/* ---------- PP · PayPal page tool (R18b task item 5, ≥4 use cases) ---------- */

test('PP-01 $100 goods & services → fee exactly $2.99 (no fixed fee)', () => {
  const r = calc('paypal', { price: 100, method: 'goods_services' });
  assert.equal(r.feesTotal, $(2.99));
  assert.equal(r.netProceeds, $(97.01));
});

test('PP-02 international stacks +1.50% on top of the domestic rate', () => {
  const r = calc('paypal', { price: 100, method: 'goods_services', international: true });
  // 2.99% + 1.50% = 4.49
  assert.equal(r.feesTotal, $(4.49));
  assert.equal(r.lines.length, 2);
  assert.match(r.lines[1].label, /Cross-border/);
});

test('PP-03 mode select: commercial checkout keeps its fixed fee (3.49% + $0.49)', () => {
  const r = calc('paypal', { price: 100, method: 'checkout' });
  assert.equal(r.feesTotal, $(3.98));
});

test('PP-04 FX spread toggle: static library rate × user-entered amount (4.00% / 3.00%)', () => {
  const cc = FEES.platforms.paypal.currency_conversion;
  assert.equal(cc.rate_payments, 0.04);
  assert.equal(cc.rate_other, 0.03);
  // user enters €250.00 to be converted → payer-side G&S spread cost
  assert.equal(FX.spreadCents(250, FX.rateFor(cc, 'rate_payments')), $(10.00));
  // same amount under "all other transactions"
  assert.equal(FX.spreadCents(250, FX.rateFor(cc, 'rate_other')), $(7.50));
  // sanity: zero/negative amounts never produce a fee
  assert.equal(FX.spreadCents(0, 0.04), 0);
  assert.equal(FX.spreadCents(100, 0), 0);
});

/* ---------- GEO · analytics geo split (R18b task item 5, ≥3 branch use cases) ---------- */

test('GEO-01 GB (UK) → EU region, GA4 denied, Plausible unaffected', () => {
  assert.equal(globalThis.sfcGeoRegion('GB'), 'EU');
  assert.equal(globalThis.sfcGeoGA4Allowed('GB'), false);
});

test('GEO-02 EU/EEA/GDPR-aligned members → EU (GA4 denied)', () => {
  for (const c of ['DE', 'FR', 'IE', 'PL', 'NO', 'IS', 'CH', 'JE']) {
    assert.equal(globalThis.sfcGeoRegion(c), 'EU', c);
    assert.equal(globalThis.sfcGeoGA4Allowed(c), false, c);
  }
});

test('GEO-03 US / AU and other non-EU → GA4 allowed', () => {
  for (const c of ['US', 'AU', 'CA', 'JP', 'CN', 'SG']) {
    assert.equal(globalThis.sfcGeoRegion(c), 'ROW', c);
    assert.equal(globalThis.sfcGeoGA4Allowed(c), true, c);
  }
});

test('GEO-04 unknown or missing country code → treated as EU (default deny)', () => {
  assert.equal(globalThis.sfcGeoRegion(''), 'UNKNOWN');
  assert.equal(globalThis.sfcGeoRegion(undefined), 'UNKNOWN');
  assert.equal(globalThis.sfcGeoRegion('X1!'), 'UNKNOWN');
  assert.equal(globalThis.sfcGeoGA4Allowed(''), false);
  assert.equal(globalThis.sfcGeoGA4Allowed(undefined), false);
});

/* ---------- WK · worker geo injection (request.cf.country → window.__SFC_GEO__) ---------- */

const worker = (await import(path.join(ROOT, 'worker/worker.js'))).default;

function makeEnv(html, ctype = 'text/html; charset=utf-8') {
  return {
    ASSETS: { fetch: async () => new Response(html, { headers: { 'content-type': ctype } }) },
    RATELIMIT: { getWithMetadata: async () => null, put: async () => {} },
    DB: { prepare: () => ({ bind: () => ({ run: async () => {} }) }) },
  };
}
function makeReq(pathname, country) {
  const r = new Request('https://sellfeecalculator.com' + pathname);
  if (country !== undefined) Object.defineProperty(r, 'cf', { value: { country } });
  return r;
}

test('WK-01 GB request → HTML gets window.__SFC_GEO__="GB" + X-SFC-Geo header', async () => {
  const res = await worker.fetch(makeReq('/', 'GB'), makeEnv('<html><head><title>t</title></head><body></body></html>'));
  const body = await res.text();
  assert.match(body, /window\.__SFC_GEO__="GB"/);
  assert.equal(res.headers.get('X-SFC-Geo'), 'GB');
});

test('WK-02 US request → "US"; missing cf.country → "" (page default-denies)', async () => {
  const env = makeEnv('<html><head></head><body></body></html>');
  const us = await worker.fetch(makeReq('/ebay-fee-calculator/', 'US'), env);
  assert.match(await us.text(), /window\.__SFC_GEO__="US"/);
  const none = await worker.fetch(makeReq('/ebay-fee-calculator/'), env);
  assert.match(await none.text(), /window\.__SFC_GEO__=""/);
});

test('WK-03 non-HTML asset passes through untouched (no injection)', async () => {
  const res = await worker.fetch(makeReq('/assets/site.abc.css', 'GB'), makeEnv('body{}', 'text/css'));
  const body = await res.text();
  assert.equal(body.includes('__SFC_GEO__'), false);
});

/* ---------- WK · R24a http→https 301 protocol canonicalization ---------- */

function makeHttpReq(fullUrl) {
  return new Request(fullUrl);
}

test('WK-04 http:// apex / → 301 https:// same path, __SFC_GEO__ untouched on https side', async () => {
  const res = await worker.fetch(makeHttpReq('http://sellfeecalculator.com/'), makeEnv('<html><head></head><body></body></html>'));
  assert.equal(res.status, 301);
  assert.equal(res.headers.get('Location'), 'https://sellfeecalculator.com/');
});

test('WK-05 http:// subpage + query → 301 preserves path & search verbatim', async () => {
  const res = await worker.fetch(makeHttpReq('http://sellfeecalculator.com/ebay-fee-calculator/uk/?utm_source=x&a=1'), makeEnv('<html></html>'));
  assert.equal(res.status, 301);
  assert.equal(res.headers.get('Location'), 'https://sellfeecalculator.com/ebay-fee-calculator/uk/?utm_source=x&a=1');
});

test('WK-06 http:// www host → 301 to https www first (one hop, protocol only)', async () => {
  const res = await worker.fetch(makeHttpReq('http://www.sellfeecalculator.com/compare/'), makeEnv('<html></html>'));
  assert.equal(res.status, 301);
  assert.equal(res.headers.get('Location'), 'https://www.sellfeecalculator.com/compare/');
});

test('WK-07 *.workers.dev over http is exempt (preview/health semantics preserved); geo.js probe path 301s but stays same-path', async () => {
  const dev = await worker.fetch(makeHttpReq('http://sellfeecalculator.preview.workers.dev/'), makeEnv('<html><head></head><body></body></html>'));
  assert.notEqual(dev.status, 301); // no protocol hijack on workers.dev
  assert.match(await dev.text(), /__SFC_GEO__/); // still serves + injects

  const geo = await worker.fetch(makeHttpReq('http://sellfeecalculator.com/js/geo.abc.js'), makeEnv('/*js*/', 'text/javascript'));
  assert.equal(geo.status, 301);
  assert.equal(geo.headers.get('Location'), 'https://sellfeecalculator.com/js/geo.abc.js'); // same asset path, protocol-only
});
