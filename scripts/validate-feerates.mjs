/* validate-feerates.mjs — contract §3.3 gate (build pipeline step 1)
 * fail① schema_version must match site.config EXPECTED version
 * data_hash vs .last-build.json: data changed without bump → FAIL; bump without change → FAIL
 * fail② every rate rule must carry source.official_url + source.verified_date
 * fail③ every pending_verify:true rule must be claimed by pending_verification[].json_path
 * fail④ --strict: any pending → FAIL (production gate; preview builds allow pending)
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const STRICT = process.argv.includes('--strict');
const cfg = JSON.parse(readFileSync(path.join(ROOT, 'site.config.json'), 'utf8'));

const dataDir = path.join(ROOT, 'data');
const files = (await import('node:fs')).readdirSync(dataDir).filter(f => /^feerates\..+\.json$/.test(f) && !f.includes('SCAFFOLD')).sort();
if (!files.length) { console.error('VALIDATE FAIL: no production feerates JSON in data/'); process.exit(1); }
if (files.length > 1) { console.error('VALIDATE FAIL: multiple feerates JSON candidates: ' + files.join(', ')); process.exit(1); }
const feesFile = files[0];
const fees = JSON.parse(readFileSync(path.join(dataDir, feesFile), 'utf8'));

let failures = 0;
const fail = (msg) => { console.error('VALIDATE FAIL: ' + msg); failures++; };

// fail ① — version lock
if (!/^v\d{4}\.\d{2}\.\d+$/.test(fees.schema_version || '')) fail(`schema_version "${fees.schema_version}" does not match ^v\\d{4}.\\d{2}.\\d+$`);
if (fees.schema_version !== cfg.version) fail(`schema_version "${fees.schema_version}" !== site config version "${cfg.version}"`);

// data_hash drift detection
const canonical = JSON.stringify({ platforms: fees.platforms, changelog: fees.changelog });
const dataHash = createHash('sha256').update(canonical).digest('hex');
const lastPath = path.join(ROOT, '.last-build.json');
const prev = existsSync(lastPath) ? JSON.parse(readFileSync(lastPath, 'utf8')) : null;
if (prev && prev.version) {
  if (dataHash !== prev.data_hash && fees.schema_version === prev.version) fail('fee data changed but schema_version was not bumped');
  if (dataHash === prev.data_hash && fees.schema_version !== prev.version) fail('schema_version bumped but fee data unchanged');
}

// fail ② — source anchors on every rate rule (walk platforms)
// tier leaves (tiers/fvf_tiers/levels/flat_dual_tier/special_dual_tier) inherit
// the owning rule's source — contract §3 "tier 叶子继承所属规则的 source".
const TIER_KEYS = new Set(['tiers', 'fvf_tiers', 'levels', 'flat_dual_tier', 'special_dual_tier']);
const missingSource = [];
(function walk(node, trail) {
  if (!node || typeof node !== 'object') return;
  const isRateRule = ('rate' in node) || ('fee' in node) || ('fixed' in node) || ('fvf_tiers' in node) || ('tiers' in node) || ('flat_dual_tier' in node) || ('special_dual_tier' in node) || ('levels' in node);
  if (isRateRule && !(node.source && node.source.official_url && node.source.verified_date)) missingSource.push(trail);
  for (const [k, v] of Object.entries(node)) {
    if (v && typeof v === 'object') {
      if (k === 'source' || TIER_KEYS.has(k)) continue;
      walk(v, trail + '.' + k);
    }
  }
})(fees.platforms, 'platforms');
if (missingSource.length) fail('rate rules missing source.official_url/verified_date:\n  ' + missingSource.join('\n  '));

// fail ③④ — pending registry cross-check + strict gate
const pendingPaths = new Set((fees.pending_verification || []).map(p => p.json_path).filter(Boolean));
const flagged = [];
(function walk2(node, trail) {
  if (!node || typeof node !== 'object') return;
  for (const [k, v] of Object.entries(node)) {
    if (k === 'pending_verify' && v === true) flagged.push(trail);
    else if (v && typeof v === 'object') walk2(v, trail + '.' + k);
  }
})(fees.platforms, 'platforms');
const unclaimed = flagged.filter(t => !pendingPaths.has(t));
if (unclaimed.length) fail('pending_verify:true rules not claimed in pending_verification[]:\n  ' + unclaimed.join('\n  '));
if (STRICT) {
  if ((fees.pending_verification || []).length) fail(`--strict: ${fees.pending_verification.length} pending_verification entries (must be cleared before production)`);
  if (flagged.length) fail(`--strict: ${flagged.length} pending_verify:true rules`);
}

// R22b anchor-convergence gate (strat-2026-12-12-bab8aff3): each consolidation page
// must carry >=1 link to /ebay-fee-calculator/ with the exact anchor text
// "ebay fee calculator"; internal links to that route must use the canonical
// trailing-slash form (the worker 301s the bare path, and a bare href counts as a
// separate distinct link in the R22b link budget).
// strat-2026-12-18-40c07c1b: /ebay-calculator.html is retired — its unique content was
// merged into /ebay-fee-calculator.html, /ebay-calculator(/) 301s to /ebay-fee-calculator/
// (worker/worker.js), so the gate no longer reads the removed page.
const ANCHOR_PAGES = ['home.html', 'ebay-profit-calculator.html', 'final-value-fee-calculator.html'];
for (const p of ANCHOR_PAGES) {
  let html;
  try { html = readFileSync(path.join(ROOT, 'src', 'pages', p), 'utf8'); }
  catch { fail('R22b anchor gate: cannot read src/pages/' + p); continue; }
  const links = [...html.matchAll(/<a\s[^>]*href="(\/ebay-fee-calculator)(\/?)"[^>]*>([^<]*)<\/a>/g)];
  const converged = links.some(m => m[2] === '/' && m[3].trim().toLowerCase() === 'ebay fee calculator');
  if (!converged) fail('R22b anchor gate: src/pages/' + p + ' needs a link to /ebay-fee-calculator/ with anchor text "ebay fee calculator"');
  const bare = links.filter(m => m[2] === '');
  if (bare.length) fail('R22b anchor gate: src/pages/' + p + ' has ' + bare.length + ' non-canonical internal link(s) to /ebay-fee-calculator (use /ebay-fee-calculator/)');
}

if (failures) { console.error(`validate-feerates: ${failures} failure(s)`); process.exit(1); }

writeFileSync(lastPath, JSON.stringify({ version: fees.schema_version, data_hash: dataHash, file: feesFile, at: new Date().toISOString() }, null, 2));
const ruleCount = (canonical.match(/"official_url"/g) || []).length;
console.log(`validate-feerates OK — ${feesFile} v${fees.schema_version.slice(1)} · ${Object.keys(fees.platforms).length} platforms · ~${ruleCount} source anchors · data_hash ${dataHash.slice(0, 12)} · pending ${ (fees.pending_verification || []).length }${STRICT ? ' (strict)' : ''}`);
