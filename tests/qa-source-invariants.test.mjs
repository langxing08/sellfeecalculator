/* QA source invariants — chg-ac95b06e86574f8a (validation task task_7be055d15c6844ab9961).
 * tests/r24.test.mjs already enforces Q-1…Q-4 on the BUILT pages (dist). This file pins the
 * same properties at the SOURCE level so the dead-link fix and the /about/ page cannot
 * regress unnoticed in a review diff:
 *   ① scripts/build.mjs (the site-wide header/footer chrome lives here) never emits href="#"
 *      and the single fee-alert trigger stays a real mailto subscription entry;
 *   ② src/js/waitlist.js binds those triggers (preventDefault → subscription form modal) and
 *      the build injects waitlist.js on every page — clicks always respond (no-JS → mailto);
 *   ③ src/pages/about.html keeps the E-E-A-T trio (maintainers, /methodology/ link, contact
 *      email) with no dead anchors, and the route stays wired into all three chrome entries;
 *   ④ the home body keeps zero dead anchors and its fee-alert entry stays mailto.
 * Additive only — no existing assertion is weakened. Required checks (npm run build /
 * npm test) are executed by the runtime/CI, never self-reported.
 * Run: node --test tests/qa-source-invariants.test.mjs  (also picked up by npm test) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const BUILD = readFileSync(path.join(ROOT, 'scripts', 'build.mjs'), 'utf8');
const WAITLIST = readFileSync(path.join(ROOT, 'src', 'js', 'waitlist.js'), 'utf8');
const ABOUT = readFileSync(path.join(ROOT, 'src', 'pages', 'about.html'), 'utf8');
const HOME = readFileSync(path.join(ROOT, 'src', 'pages', 'home.html'), 'utf8');
const anchorTags = (t) => t.match(/<a\b[^>]*>/g) || [];

test('QA-SI ①: site chrome (build.mjs) emits no dead href="#" and the fee-alert trigger is a working mailto', () => {
  assert.ok(!/href="#"/.test(BUILD),
    'scripts/build.mjs still contains a dead href="#" — header()/footer() chrome is generated here and ships on every page');
  const feeAlert = anchorTags(BUILD).filter(a => a.includes('data-waitlist-open="fee-alert"'));
  assert.equal(feeAlert.length, 1, 'expected exactly one site-wide fee-alert anchor (footer chrome)');
  assert.match(feeAlert[0],
    /href="mailto:contact@sellfeecalculator\.com\?subject=Fee%20rate%20change%20alerts"/,
    'the fee-alert chrome anchor must remain a working mailto subscription entry');
});

test('QA-SI ②: fee-alert clicks always respond — waitlist.js binds the form, the build injects it site-wide', () => {
  assert.ok(WAITLIST.includes("querySelectorAll('[data-waitlist-open]')"),
    'waitlist.js must select the [data-waitlist-open] triggers');
  assert.match(WAITLIST, /addEventListener\('click', function \(e\) \{\s*e\.preventDefault\(\)/,
    'trigger clicks must preventDefault and open the subscription form (mailto is the no-JS fallback)');
  assert.ok(BUILD.includes("assets['waitlist.js']"),
    'build must inject waitlist.js into every page (scripts() chrome)');
});

test('QA-SI ③: /about/ keeps the E-E-A-T trio, no dead anchors, and all three chrome entries', () => {
  assert.ok(ABOUT.includes('Who maintains this site'), 'maintainer section missing');
  assert.ok((ABOUT.match(/<a href="\/methodology\//g) || []).length >= 1, 'methodology verification link missing');
  assert.ok(ABOUT.includes('href="mailto:contact@sellfeecalculator.com"'), 'contact email missing');
  assert.ok(!/href="#"/.test(ABOUT), 'about body must not carry dead anchors');
  assert.ok(BUILD.includes("{ r: '/about/', body: 'about.html'"), '/about/ route registration missing');
  assert.ok(BUILD.includes("nav: 'about'"), '/about/ must stay wired into the desktop nav (nav: about)');
  const entries = BUILD.match(/<a[^>]*href="\/about\/"[^>]*>[^<]*</g) || [];
  assert.equal(entries.length, 3, 'expected exactly 3 chrome entries: desktop nav + mobile drawer + footer');
});

test('QA-SI ④: home body keeps zero dead anchors; its fee-alert entry stays a working mailto', () => {
  assert.ok(!/href="#"/.test(HOME), 'home body still carries a dead href="#"');
  const feeAlert = anchorTags(HOME).filter(a => a.includes('data-waitlist-open="fee-alert"'));
  assert.equal(feeAlert.length, 1, 'expected exactly one fee-alert anchor in the home body (errline)');
  assert.match(feeAlert[0], /href="mailto:contact@sellfeecalculator\.com/,
    'fee-alert anchor must stay a working mailto entry');
});
