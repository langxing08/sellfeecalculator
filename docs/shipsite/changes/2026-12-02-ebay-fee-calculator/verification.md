# Verification — 新增 eBay Fee Calculator 专页 (2026-12-02 batch)

- **Change:** 新增 eBay Fee Calculator 专页 `/ebay-fee-calculator/`
- **Review task:** task_424e9b5577d94f609152 — Review and verify build, tests, and acceptance evidence
- **Reviewed snapshot:** pinned base `a51dba8a1683` (branch `shipsite/change-chg-47511687071b4e0b81a4-v1`; includes integrated task patch `fbf1de8fe368` — hub + sibling crosslinks, 2 files / 2 edits)
- **Reviewer:** Houyi (quality agent), run #1
- **Method:** static verification of the supplied repository snapshot only. `npm run build` and `npm test` are runtime/CI required checks recorded there — this document never self-reports their outcomes; it records static evidence and the statically expected outcome of each check.

## Verdict

4 of 5 change acceptance criteria verify clean against the snapshot. **Criterion 5 is blocked by finding F-1** (a pinned regression test no longer matches the rewritten page), so the change is not verified-complete until F-1 is repaired and both required CI checks are green in the runtime record.

## Required checks (runtime CI — authoritative record)

| Check | Static expectation from this review |
| --- | --- |
| repository CI: `npm run build` | No build-gate violation found (R24d G-1, R22b link budget, R25b llms coverage, version lock all pass static analysis) — expected green |
| repository CI: `npm test` | **One expected failure — F-1** (`tests/r24.test.mjs` depth-number pin on `/ebay-fee-calculator/`) |

## Criterion-by-criterion verification

### 1. `/ebay-fee-calculator/` 200 + interactive calculator, consistent fee 口径, result explanation — PASS (static)

- Route in `scripts/build.mjs`: `{ r: '/ebay-fee-calculator/', body: 'ebay-fee-calculator.html', calc: true, wa: true, nav: 'ebay-fee-calculator', crumb: ['Tools', 'eBay Fee Calculator'], lm0: '2026-12-02' }`. With `calc: true` the build emits `dist/ebay-fee-calculator/index.html` shipping the same `engine.js` + `calculator.js` + inline `window.__FEES__` bundle as every calculator page. (HTTP 200 is a serving property; the runtime deployment check confirms it.)
- Interactive markup follows the site-wide calculator contract exactly — `data-calculator="ebay"`, `data-in="price"`, `data-in="shipping"`, `data-in="category"`, `data-check="insertion"`, `data-surcharge="international-fee|below-standard|very-high-inad"` — the same contract as the hub calculator in `src/pages/home.html`.
- Fee 口径 parity: defaults `$100.00 / shipping $0.00 / most categories` render `−$13.60` final value fee + `−$0.40` per-order + `$0.00` insertion = `−$14.00`, keep `$86.00` — identical to the hub default and to the engine suite's integer-cents half-up math. The page's worked examples cross-check against `tests/engine.test.mjs`: a $2,500 handbag keeps $2,154.60 (EB-06), $149.99 athletic shoes cost $20.80 (EB-10), exactly $150.00 takes 8% = $12.00 with the per-order fee waived (EB-09 family).
- Result explanation: every fee line carries a label, tier note, official-source link and verification chip; the "What this eBay fee calculator includes" section documents the engine (integer cents, per-line half-up, then summed), the four seller-side charges, and why sales tax is deliberately not an input.

### 2. Title/H1 target the head term; H2/FAQ cover 「ebay fees calculator」; real methodology, not thin — PASS

- H1 `eBay Fee Calculator` is an exact head-term match. Title `eBay Seller Fee Calculator – Exact FVF by Category & Tier` targets the term (see Minor observations for the "Seller" insert).
- Variant coverage is natural, not stuffed: H2 "What this **eBay fee calculator** includes"; H2 "Category thresholds most **eBay fee calculators** miss"; FAQ "Does this **eBay fees calculator** include shipping and sales tax?".
- Depth: 12-row category table with tier breakpoints and per-row verification chips; per-order dual-tier section; four threshold-miss cases; payment-processing section; UK/AU pointers; "Methodology and sources" (official help id 4822 captured into a versioned, dated rate library, with methodology + changelog links); 9-question FAQ — clearly not a template thin page.

### 3. Hub ↔ page ↔ sibling crosslinks, bidirectional — PASS

| From → To | Snapshot evidence |
| --- | --- |
| Home hub → `/ebay-fee-calculator/` | platform-matrix card "eBay fee calculator", "see the full category table →", fee-traps tail "eBay fee calculator →", primary nav |
| `/ebay-fee-calculator/` → hub | breadcrumb `<a href="/">Home</a>` |
| `/ebay-fee-calculator/` → sibling `/ebay-paypal-fee-calculator/` | CTA "eBay + PayPal fees →" |
| `/ebay-paypal-fee-calculator/` → `/ebay-fee-calculator/` | CTA "eBay fee calculator →" + "Related calculator" section link |

All hops verified; the pair is bidirectionally reachable. The page also links `/paypal-fee-calculator/` (payment-processing section), satisfying the acceptance's alternative sibling.

### 4. Accurate lastModified + sitemap inclusion — PASS (static)

- The route carries `lm0: '2026-12-02'` — the declared content-finalization date of this batch. Per `scripts/build.mjs`, a route's first build stamps its sitemap lastmod from `lm0` instead of wall-clock, and `scripts/.lastmod.json` is gitignored — a fresh CI build deterministically emits `<lastmod>2026-12-02</lastmod>` for this URL.
- The sitemap is generated from the same `routes` array, so `/ebay-fee-calculator/` is included; 33 URLs total matches the pins in `tests/r24.test.mjs` and `tests/r25.test.mjs` (no route-count drift from this change).

### 5. Build & QA pass; existing pages/calculators unaffected — **FAIL until F-1 is repaired**

All build gates pass static analysis (R24d G-1: exactly one lead-answer directly under H1; R22b link budget: 10/12 distinct in-body internal links on the page, 15/15 on the hub; R25b llms.txt coverage; version-token normalization). `home.html` and `src/pages/ebay-paypal-fee-calculator.html` remain functionally unchanged. But one existing test now pins page content the rewrite dropped — see F-1.

## Finding F-1 (blocker): R24 depth-number pin broken on `/ebay-fee-calculator/`

- **Test:** `tests/r24.test.mjs` → `R24d card: R24c depth numbers render on /ebay-fee-calculator/ (15.63 / 12.00 / 1,032.15)`. It reads `dist/ebay-fee-calculator/index.html` and asserts the page contains `$15.63`, `$1,032.15` and `$12.00`.
- **Observed:** current `src/pages/ebay-fee-calculator.html` contains `$12.00` (athletic-shoes 8% example) but **neither `$15.63` nor `$1,032.15`** anywhere. The build injects no such numbers for this route (no `DIRECT` lead-answer entry, no RELATED cards), so a rebuilt `dist/` keeps them absent → the test fails → `npm test` red.
- **Cause:** the page was rewritten for this change and the R24c depth worked-example copy was dropped instead of carried over. The `$15.63` example (a $100 item + $12 buyer-paid shipping is fee-rated on $112 → 13.6% = $15.23 + $0.40 = $15.63) still exists on the hub (`home.html`), but the pin reads the dedicated page.
- **Repair options for the fix plan (in order of preference):**
  1. Restore the R24c depth worked-example copy onto `src/pages/ebay-fee-calculator.html` from the file's pre-change git history, so the rebuilt page again contains `$15.63` and `$1,032.15`. Re-check R22b (currently 10/12 — headroom) and R24d G-1 after the edit.
  2. If the depth copy was intentionally replaced, amend the `tests/r24.test.mjs` pin deliberately to the new engine-computed anchors **with owner sign-off** — never silently.
- **Caveat:** the exact scenario behind `$1,032.15` cannot be reconstructed from the supplied snapshot; recovery must come from the page's git history or the original R24c depth document.

## Regression sweep of existing pages & calculators

- Hub default calculator unchanged: `−$13.60 / −$0.40 / $0.00 / −$14.00`, keep `$86.00 of $100.00` — consistent with the engine suite.
- `/ebay-paypal-fee-calculator/` untouched; both of its `/ebay-fee-calculator/` links intact.
- Engine, feerates JSON, worker, geo/FX/waitlist scripts sit outside this change's diff; the data-level suites (`engine`, `r20`, `r21`, `r25e`, `paypal-geo`) are unaffected by it.
- Sitemap/llms invariants (33 sitemap URLs, 26 llms entries, documented exclusions) intact — verified statically against `scripts/build.mjs`.

## Minor observations (non-blocking)

- The route title inserts "Seller" (`eBay Seller Fee Calculator…`) while the H1 is the exact head term; dropping "Seller" would give contiguous exact-phrase title matching but is not required by the acceptance as written — owner's call.
- `scripts/.lastmod.json` is gitignored by design; the `lm0` mechanism keeps first-build lastmod deterministic (same semantics `tests/r24.test.mjs` T-2 exercises).

## Summary

| # | Acceptance criterion | Status |
| --- | --- | --- |
| 1 | 200 + working calculator, consistent 口径, explanation | PASS (static; 200 confirmed by runtime) |
| 2 | Title/H1 head term, variant coverage, real depth/sources | PASS |
| 3 | Bidirectional hub/sibling crosslinks | PASS |
| 4 | Accurate lastmod + sitemap inclusion | PASS (static) |
| 5 | Build & QA green, no regression | **FAIL — F-1** |
