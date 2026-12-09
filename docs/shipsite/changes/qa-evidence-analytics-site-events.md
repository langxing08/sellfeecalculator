# QA evidence — 统计装到正式站 (production analytics + site_events)

- Change: 统计装到正式站 — install the site's measurement on the live site:
  ① config-driven analytics tags on the production build only, ② the site's event record
  (POST /api/_site/events → D1 `shipsite_events`).
- Base commit under check: `80bd09391f68c7b2c4574072ca4632b1194209dd`
- Check: `run_qa_checks` — repository runner `.github/workflows/shipsite-check.yml`
  (job `check`). The ShipSite runtime/CI executes the check and records the verdict;
  this file records the source evidence its data lines gate on and makes no claim of a
  runtime result itself.
- Prior runs of this change found no code gap: the tag loader/build wiring, the
  production CSP and the events route + migration were each confirmed already present
  (tasks 'Wire config-driven analytics tags into shared page template (production only)',
  'Allow analytics vendor hosts in production CSP', 'Add POST /api/_site/events route and
  D1 shipsite_events table' — all no-change confirmations).

## Data line 1 — the site's event record: POST /api/_site/events

Evidence in `worker/worker.js` (route + handler) and `wrangler.toml` (binding):

- Route registered before the `/api/*` catch-all 404:
  `url.pathname === '/api/_site/events'`; non-POST → `405 { ok:false, error:'method_not_allowed' }`
  with `Allow: POST`.
- `handleSiteEvent` implements exactly the owner-accounts.md 'Events' shape:
  - body cap `MAX_EVENT_BODY = 4 * 1024`, JSON-parse guarded;
  - `name` validated against `/^[a-z0-9_]{1,64}$/i`;
  - `path` normalized to a leading slash, capped at 512 chars;
  - `props` persisted as a JSON string, plain objects only, ≤ 2048 chars;
  - id: `'evt_' + 16 hex` — `crypto.getRandomValues(new Uint8Array(8))`, hex-encoded;
  - `occurred_at`: `new Date().toISOString()` — stamped at the moment the event arrives;
  - write: `INSERT INTO shipsite_events (id, name, path, props, occurred_at) VALUES (?1, ?2, ?3, ?4, ?5)`
    on `env.DB`; insert failure → `500 { error:'internal' }`, success → `200 { ok:true, id }`.
- D1 binding: `wrangler.toml` `[[d1_databases]] binding = "DB"` (database `ebay-fee-db`).
- Table + migration: `migrations/0001_shipsite_events.sql` — verified in run #2 of the
  events task (no-change confirmation): consistent with `worker/schema.sql`, idempotent,
  applied to preview D1 (`--local`) and production D1 (`--remote`) at deploy.
- Client side: the shared template (scripts/build.mjs `scripts()`) ships
  `src/js/events.js` on every route, and the single reporting helper
  `window.sfcTrack(event, params)` lives in `src/js/analytics.js` — events and page_view
  are reported at the moment they happen; the `isProd` guard sends nothing on previews
  and the production-host guard gates every vendor/site call.

## Data line 2 — analytics ids are config-driven (`analyticsTags`), production only

Evidence in `site.config.json`, `scripts/build.mjs`, `src/js/analytics.js`, `worker/worker.js`:

- Single source of ids: `site.config.json` → `analyticsTags` =
  `ga4 G-XE6L049MHM · clarity zm55eqhtlu · gtm GTM-KDNCN5XL ·
  cloudflare d3292ef612e24d0e82cc609847f40b0f · plausible.src https://plausible.shipsolo.io/js/script.js ·
  plausible.domain sellfeecalculator.com` — Shipsite keeps this current from the owner's
  settings, so a later id change needs no code.
- Build wiring (`scripts/build.mjs`):
  `const PROD_BUILD = process.env.NEXT_PUBLIC_BUILD_ENV === 'production';`
  `const ANALYTICS_TAGS = PROD_BUILD && cfg.analyticsTags ? cfg.analyticsTags : null;`
  `head()` injects `window.__SFC_ANALYTICS_TAGS__` into every rendered page's `<head>`
  only when the map is non-null — preview builds inject nothing at all. This static build
  has no separate `src/js/analytics-tags-loader.js`: the shared page template plus
  `src/js/analytics.js` fill the layout-component role (render-nothing loader,
  production-only).
- Loader (`src/js/analytics.js`): reads `window.__SFC_ANALYTICS_TAGS__`; each vendor tag
  only when its key exists; vendor bootstraps are ordinary code, never script text:
  - GA4 — `dataLayer`/`gtag` bootstrap, then `https://www.googletagmanager.com/gtag/js?id=<analyticsTags.ga4>`
    (still behind the pre-existing R18b geo gate: UK/EU + unknown → cookieless Plausible only);
  - Clarity — `window.clarity` queue bootstrap, then `https://www.clarity.ms/tag/<analyticsTags.clarity>`;
  - GTM — `dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' })`, then
    `https://www.googletagmanager.com/gtm.js?id=<analyticsTags.gtm>`;
  - Cloudflare — `https://static.cloudflareinsights.com/beacon.min.js` with
    `setAttribute('data-cf-beacon', JSON.stringify({ token: TAGS.cloudflare }))`;
  - Plausible — src + domain read from `TAGS.plausible`; no default script URL is ever
    written in code.
  The only URLs named in the file are the five vendor endpoints; no id is hardcoded.
  Second layer: the prod-host guard (`window.__SFC_PROD_HOST__` vs `location.hostname`).
- CSP (`worker/worker.js` `ANALYTICS_CSP_HOSTS`, set on production HTML responses only,
  never on `*.workers.dev` previews): `script-src` allows `www.googletagmanager.com`,
  `*.google-analytics.com`, `*.clarity.ms`, `static.cloudflareinsights.com`,
  `plausible.shipsolo.io`; `connect-src` adds `cloudflareinsights.com`; `img-src` mirrors;
  `frame-src` allows `www.googletagmanager.com`. Previews stay noindex, tag-free, CSP-free.

## Change acceptance mapping

Acceptance: 'The live home page loads clarity, site_events (Shipsite reads it after the release)'.

- Home route `/` is rendered by the shared template; its `scripts()` emits the
  `analytics.js` loader on every route, and `TAGS.clarity = zm55eqhtlu` is present, so a
  production browser on sellfeecalculator.com appends
  `https://www.clarity.ms/tag/zm55eqhtlu` (async) — CSP-allowed.
- site_events: every route ships `events.js`; reports land on the verified
  `/api/_site/events` route and persist to D1 `shipsite_events` (Data line 1).
- Final gate: after release, ShipSite re-reads the production home page and must observe
  Clarity loading and site_events being recorded. The runtime performs `run_qa_checks`,
  the branch integration and the deploy; this document only records the code evidence.
