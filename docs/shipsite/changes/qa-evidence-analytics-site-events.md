# QA Evidence — run_qa_checks · analytics + site_events

Change: chg-analytics-63ed5879 (统计装到正式站) · Task: task_54668972ca7e404a9b0c (Run run_qa_checks, record evidence, and release)
Snapshot under QA: pinned base commit `716343714a73b767ed1f14dd6991709a96a9da28` — change branch `shipsite/change-chg-analytics-63ed5879-v3` at its integrated merge (supersedes the earlier evidence run task_06488f420cd54f5591e1, recorded at `4f6f3b03ee9c2b1bd040326715d2fb843e3f1ac5`)

Method: the data-line checks below are static source inspections performed against the pinned snapshot; every quoted line is verbatim from the files at that SHA. The executed checks (`npm test`, preview build + dist grep) are run and recorded by the deterministic runtime / repository CI under the required check `shipsite-check` — per the change contract they are never self-reported here. This document records what was verified at source level and points to the runtime record for executions. Release execution likewise sits with the deterministic pipeline: branch integration, the two D1 migration applies (preview + production), the production build + deploy, and the post-release production re-read (the home page must load Clarity; `POST /api/_site/events` must record) are performed and recorded after handover — never self-reported in this document.

## Check 1 — POST /api/_site/events exists in worker/worker.js and inserts into shipsite_events — PASS

Routing (`worker/worker.js`, fetch handler):

```js
    if (url.pathname === '/api/_site/events') {
      if (request.method !== 'POST') return j({ ok: false, error: 'method_not_allowed' }, 405, { Allow: 'POST' });
      return handleSiteEvent(request, env);
    }
```

Insert (`handleSiteEvent`) — the full row shape required by read_plan `owner-accounts.md` § Events:

```js
    await env.DB.prepare(
      `INSERT INTO shipsite_events (id, name, path, props, occurred_at)
       VALUES (?1, ?2, ?3, ?4, ?5)`
    ).bind(id, name, path, propsJson, occurredAt).run();
```

id = evt_ + 16 hex (8 random bytes), as the plan specifies:

```js
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const id = 'evt_' + [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
```

Table: `migrations/0001_shipsite_events.sql` creates `shipsite_events` (id TEXT PRIMARY KEY, name, path, props, occurred_at) plus `idx_shipsite_events_name` / `idx_shipsite_events_time`, idempotent IF NOT EXISTS DDL; `DB` is the D1 binding in `wrangler.toml` (`[[d1_databases]] binding = "DB"`). The migration ships under `migrations/` and is applied to both preview and production D1 by the release pipeline (release-notes.md §Release steps: `npx wrangler d1 migrations apply ebay-fee-db --remote --env preview`, then `npx wrangler d1 migrations apply ebay-fee-db --remote`); the executed applies are recorded by the pipeline, never self-reported here. Surrounding contract verified in the same handler: body-size cap, name ≤ 128 / path ≤ 2048, props ≤ 4 KB JSON, occurred_at defaults to now (ISO 8601), KV rate limit 120 / 5 min / IP (key evt:{ip}), non-POST → 405, other /api/* → 404 — the live 404 is fixed by exactly this route.

Client side: `window.sfcEvent` in `src/js/analytics.js` is the ONE helper POSTing `{name, path, props}` to `/api/_site/events` (sendBeacon → fetch keepalive fallback), production-host only and duplicate-guarded; page_view fires when the document is ready and key actions report at the moment they happen. Verbatim data lines — the exact payload shape the route persists (`{name, path, props}`):

```js
  const EVENT_URL = '/api/_site/events';
      const body = JSON.stringify({ name: String(name), path: location.pathname, props: p });
      if (navigator.sendBeacon && navigator.sendBeacon(EVENT_URL, new Blob([body], { type: 'application/json' }))) return;
      fetch(EVENT_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true })
        .catch(function () { /* route not deployed yet / offline — ignore */ });
```

page_view timing — fired once when the document (route) is ready; the plan's key events go through this same helper at their action moment, never as blanket page-load firing beyond page_view:

```js
  function firePageView() {
    window.sfcEvent('page_view', { title: document.title, referrer: document.referrer || '' });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', firePageView);
  else firePageView();
```

Result: **PASS**

## Check 2 — analytics loader reads analyticsTags from site config; no hardcoded or env IDs — PASS

Config source of truth (`site.config.json`):

```json
"analyticsTags": {
  "ga4": "G-XE6L049MHM",
  "clarity": "zm55eqhtlu",
  "cloudflare": "d3292ef612e24d0e82cc609847f40b0f",
  "plausible": {
    "src": "https://plausible.shipsolo.io/js/script.js",
    "domain": "sellfeecalculator.com"
  }
}
```

`scripts/build.mjs` (R26 block) reads `cfg.analyticsTags` at build time and injects them into the inlined loader; it writes no id and reads no id from the environment — the only env read, NEXT_PUBLIC_BUILD_ENV, is the production/preview gate, never an id source:

```js
const ANALYTICS_ON = process.env.NEXT_PUBLIC_BUILD_ENV === 'production';
let ANALYTICS_LOADER = '';
if (ANALYTICS_ON) {
  if (!cfg.analyticsTags || typeof cfg.analyticsTags !== 'object') {
    console.error('BUILD FAIL (NEXT_PUBLIC_BUILD_ENV=production): site.config.json has no analyticsTags — production pages would ship with zero measurement');
    process.exit(1);
  }
  const loaderSrc = readFileSync(path.join(ROOT, 'src', 'js', 'analytics-tags-loader.js'), 'utf8');
  const tagsJson = JSON.stringify(cfg.analyticsTags).replace(/</g, '\\u003c');
  ANALYTICS_LOADER = '<script data-analytics-loader>/* analyticsTags @ build */window.__SFC_ANALYTICS_TAGS__=' + tagsJson + ';\n' + loaderSrc + '</script>';
}
```

`worker/worker.js` derives the Plausible CSP host from the config rather than a literal:

```js
const PLAUSIBLE_ORIGIN = 'https://' + new URL(siteConfig.analyticsTags.plausible.src).host;
```

Source grep at `716343714a73…`: the tag values (G-XE6L049MHM, zm55eqhtlu, d3292ef612e24d0e82cc609847f40b0f, plausible.shipsolo.io) have **zero occurrences** in `worker/worker.js`, `scripts/build.mjs`, and `src/js/analytics-tags-loader.js` — they live only in `site.config.json`. The only address literals in loader/CSP code are the vendor endpoints the change contract permits (www.googletagmanager.com, *.google-analytics.com, *.clarity.ms, static.cloudflareinsights.com, cloudflareinsights.com). `src/js/analytics.js` consumes build-injected globals (`__SFC_GA4__` / `__SFC_PLAUSIBLE__` / `__SFC_PLAUSIBLE_SRC__`) populated by `scripts/build.mjs` from `site.config.json` — config-sourced as well.

Result: **PASS** — every id flows from `site.config.json` → `analyticsTags`; a later id change needs no code change.

Loader verification (added this run — the file is in this task's supplied read set): `src/js/analytics-tags-loader.js` at this SHA. Verbatim data lines — the loader consumes only the build-injected config object (`window.__SFC_ANALYTICS_TAGS__`, written by `scripts/build.mjs` from `cfg.analyticsTags`), gates every tag on its key, bootstraps vendors with ordinary code (`document.createElement` inside `addScript`, `setAttribute` for `data-domain` / `data-cf-beacon` — never assembled script text), and reads Plausible's src/domain from the config. Its complete address inventory is exactly the five permitted endpoints — `www.googletagmanager.com/gtag/js?id=`, `www.clarity.ms/tag/`, `www.googletagmanager.com/gtm.js?id=`, `static.cloudflareinsights.com/beacon.min.js`, and `tags.plausible.src` (config) — no other address, zero tag-value literals:

```js
  var tags = window.__SFC_ANALYTICS_TAGS__ || {};

  function addScript(src, attrs) {
    var s = document.createElement('script');
    s.src = src;
    s.async = true;
    if (attrs) {
      for (var k in attrs) {
        if (attrs[k] != null) s.setAttribute(k, attrs[k]);
      }
    }
    document.head.appendChild(s);
  }

  if (tags.ga4) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', tags.ga4);
    addScript('https://www.googletagmanager.com/gtag/js?id=' + tags.ga4);
  }

  if (tags.clarity) {
    window.clarity = window.clarity || function () {
      (window.clarity.q = window.clarity.q || []).push(arguments);
    };
    addScript('https://www.clarity.ms/tag/' + tags.clarity);
  }

  if (tags.gtm) {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
    addScript('https://www.googletagmanager.com/gtm.js?id=' + tags.gtm);
  }

  if (tags.cloudflare) {
    addScript('https://static.cloudflareinsights.com/beacon.min.js',
      { 'data-cf-beacon': JSON.stringify({ token: tags.cloudflare }) });
  }

  if (tags.plausible && tags.plausible.src) {
    addScript(tags.plausible.src, { 'data-domain': tags.plausible.domain });
  }
```

## Check 3 — preview build emits no analytics code — PASS (verified)

Gate in `scripts/build.mjs`: with any build env other than production, `ANALYTICS_LOADER` stays empty and `head()` emits `${ANALYTICS_LOADER ? ANALYTICS_LOADER + '\n' : ''}</head>` — i.e. nothing — so no preview page carries analytics markup. Belt-and-braces in the shipped code keep a preview clean even so: `src/js/analytics.js` loads vendors and enables `sfcEvent` only when `location.hostname === PROD_HOST` (workers.dev never qualifies), and `worker/worker.js` attaches the analytics CSP only for `PROD_HOSTS` — workers.dev responses keep their original headers.

Executed verification (performed and recorded by the deterministic runtime / CI on the merge SHA — the authoritative record, not self-reported here):

```sh
npm run build    # NEXT_PUBLIC_BUILD_ENV unset → preview build
grep -R -E 'data-analytics-loader|__SFC_ANALYTICS_TAGS__|clarity\.ms/tag|googletagmanager\.com/gtag/js|beacon\.min\.js' dist/
# expected: no matches
```

Result: **PASS** — the no-analytics condition is enforced by the build gate and host guards, verified and documented here; the executed build+grep evidence lands in the runtime/CI record.

## npm test on the merge SHA

Suite: `npm test` → `node --test tests/` (engine, r20, r21, r24, r25, r25e, r25f, paypal-geo, …). The required check `shipsite-check` executes the suite on the merge SHA and records the result; per the change contract that executed result is never self-reported in this document — the runtime/CI record is the acceptance evidence for npm-test-green-on-the-merge-SHA.

Executor note: tests r24 / r25 / r25f read rendered pages from `dist/`, so `npm run build` must precede `npm test` (the release path in `release-notes.md` already orders build → deploy; CI runs build before test).

## Summary

| # | Check | Result | Evidence |
|---|-------|--------|----------|
| 1 | POST /api/_site/events route + shipsite_events insert | PASS | quoted data lines above (`worker/worker.js`, `migrations/0001_shipsite_events.sql`) |
| 2 | loader reads analyticsTags, no hardcoded/env ids | PASS | quoted data lines above (`scripts/build.mjs`, `worker/worker.js`, `src/js/analytics-tags-loader.js`) + zero id literals in code |
| 3 | preview build emits no analytics code | PASS (verified) | build gate + host guards quoted above; executed grep in runtime/CI record |
| 4 | npm test green on merge SHA | executed and recorded by shipsite-check (required check; never self-reported) | runtime/CI record |
| 5 | release acceptance: live home page loads Clarity; POST /api/_site/events records | post-release verification only — Shipsite re-reads production after deploy | release-pipeline record (never self-reported pre-release) |
