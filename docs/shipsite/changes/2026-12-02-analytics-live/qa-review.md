# QA Review — Analytics & site_events live (Change 统计装到正式站)

- **Change**: 统计装到正式站 — clarity, gtm, site_events on the live site
- **Task**: task_c18aa328b0a84a0b9b60 — "Review analytics and events implementation"
- **Pinned base reviewed**: `4189f9bd18671470d6675a5aeb8f3a6a8fe9b667`
- **Method**: static code review of the pinned snapshot. No builds, tests, deploys or migrations were executed in this step; the required check `shipsite-check` and `npm test` are run by the deterministic runtime/CI after hand-over and their results are never self-reported here.
- **Files reviewed**: `site.config.json`, `scripts/build.mjs`, `src/js/analytics.js`, `src/js/events.js`, `worker/worker.js`, `worker/schema.sql`, `migrations/0001_shipsite_events.sql`, `wrangler.toml`, `tests/*`.

## Verdict

**PASS with observations.** Production-only gating and config-sourced analytics ids are confirmed; the loader names no address beyond the five vendor endpoints; the events route validates input; the migration mirrors the schema; the CSP carries every required host. One P3 finding (F-1) and four informational notes — none blocking.

## 1. Production-only tag loading — PASS

Three gates, all required before any tag loads or any event fires:

1. **Build gate** (`scripts/build.mjs`): `PROD_BUILD = process.env.NEXT_PUBLIC_BUILD_ENV === 'production'`; `ANALYTICS_TAGS = PROD_BUILD && cfg.analyticsTags ? cfg.analyticsTags : null`. `head()` emits `window.__SFC_ANALYTICS_TAGS__=…` only when that is non-null, with `<` escaped to `\u003c` (`tagsJson`) so the payload can never terminate the inline script. Preview builds (`NEXT_PUBLIC_BUILD_ENV` unset or any other value) inject nothing into any page.
2. **Runtime gate** (`src/js/analytics.js`): `TAGS = window.__SFC_ANALYTICS_TAGS__ || null` and `isProd = !!PROD_HOST && location.hostname === PROD_HOST` (host from `window.__SFC_PROD_HOST__`, injected on every page); `if (!isProd || !TAGS) return;` precedes every tag block. A workers.dev preview or local dist server fails the host check even if a production artifact were served there.
3. **Events gate** (`src/js/events.js`): same guard — `if (!PROD_HOST || window.location.hostname !== PROD_HOST) return;` — so `/api/_site/events` is never POSTed from previews or local servers.

The build copies `events.js` + `analytics.js` and includes both in `scripts()` on every page, so the realization of "one component in the layout" is the single site-wide loader file (this repo is a static SSG — there is no React/Next layout to host a `"use client"` component; the functional contract is preserved: browser-side, renders nothing itself, appends to `document.head` at run time, production-only). ⇒ **Never on a preview.**

## 2. Config-driven ids only — PASS

Single source: `site.config.json → analyticsTags`, wired by the build into `window.__SFC_ANALYTICS_TAGS__` and read by the loader. No id literal exists in `analytics.js`, no id is read from the environment (the only env read is `NEXT_PUBLIC_BUILD_ENV`, which gates production-ness, not ids), and ids are `encodeURIComponent`-ed into vendor URLs at runtime — a later id change needs no code change.

| Vendor | Key read | Config value | Loader usage |
|---|---|---|---|
| GA4 | `analyticsTags.ga4` | `G-XE6L049MHM` | `gtag('config', TAGS.ga4)` + `/gtag/js?id=` |
| Clarity | `analyticsTags.clarity` | `zm55eqhtlu` | `/tag/<id>` after the queue-function bootstrap |
| GTM | `analyticsTags.gtm` | `GTM-KDNCN5XL` | `{ 'gtm.start': Date.now(), event: 'gtm.js' }` push + `/gtm.js?id=` |
| Cloudflare | `analyticsTags.cloudflare` | `d3292ef612e24d0e82cc609847f40b0f` | `data-cf-beacon` = `JSON.stringify({ token })` on `beacon.min.js` |
| Plausible | `analyticsTags.plausible.src` / `.domain` | `https://plausible.shipsolo.io/js/script.js` / `sellfeecalculator.com` | `src` + `data-domain`, both read from config, never written |

Each tag loads only when its key is present (per-key `if (TAGS.x)` guards; Plausible additionally requires both `src` and `domain`).

## 3. Loader URL allowlist — PASS

`src/js/analytics.js` is the only script-element-creating file. The complete set of addresses named in it:

- `https://www.googletagmanager.com/gtag/js?id=<ga4>`
- `https://www.clarity.ms/tag/<clarity>`
- `https://www.googletagmanager.com/gtm.js?id=<gtm>`
- `https://static.cloudflareinsights.com/beacon.min.js`
- `TAGS.plausible.src` — read from the config, never written

No other URL appears in the file. Vendor bootstraps are ordinary code, never script text: `dataLayer` init + `window.gtag` + `gtag('js', …)`/`gtag('config', …)`; the `window.clarity` queue function; the `gtm.start` push. `src/js/events.js` creates no script elements (fetch to the same-origin `/api/_site/events` only).

## 4. Events route input validation — PASS

`POST /api/_site/events` → `handleSiteEvent` (`worker/worker.js`), D1 bound as `DB` (`wrangler.toml` `[[d1_databases]] binding = "DB"`):

- **Method**: non-POST → `405` + `Allow: POST`; unknown `/api/*` → `404`.
- **Size**: `Content-Length` cap 4 KB (`MAX_EVENT_BODY`) → 400; the re-serialized body is independently capped, covering missing/chunked length headers.
- **Parse**: `request.json()` guarded → 400 `invalid_payload`.
- **name**: trimmed, `/^[a-z0-9_]{1,64}$/i` else 400 `invalid_name`.
- **path**: default `/`, leading slash enforced, capped at 512 chars.
- **props**: plain objects only (arrays rejected); serialized ≤ 2048 chars, else stored as `null`.
- **Row**: `id = 'evt_' +` 16 hex from `crypto.getRandomValues` (8 bytes); `occurred_at` = ISO timestamp at insert — the moment it happened; prepared-statement INSERT into `shipsite_events`; DB failure → 500 `internal`; success → `{ ok: true, id }`.

Client side, one helper (`window.sfcTrack` in `events.js`) reports the plan's events at the moment each happens: `page_view` when the served page loads (on a static site, being served IS the view moment — documented in-file), `fee_calculated` only after real user input via a `MutationObserver` on `tr.fee-total` (throttled to one row / 10 s), and `fee_alert_signup` / `template_download` on the waitlist modal form's submit. Nothing is batched on page load.

## 5. Migration correctness — PASS

`migrations/0001_shipsite_events.sql` matches `worker/schema.sql` and the contract verbatim: `shipsite_events(id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT NOT NULL, props TEXT NULL, occurred_at TEXT NOT NULL)` + `idx_shipsite_events_name_time(name, occurred_at)`, idempotent (`IF NOT EXISTS`), with apply commands documented for preview/local and `--remote` production. Applying the migration to both D1 environments is a deploy-time action performed by the runtime — not claimed by this review.

## 6. CSP additions — PASS

`ANALYTICS_CSP_HOSTS` (worker.js), applied to `Content-Security-Policy` on production HTML responses only (`if (!isWorkersDev)`) — workers.dev previews untouched:

| Directive | Hosts added |
|---|---|
| script-src | www.googletagmanager.com, *.google-analytics.com, *.clarity.ms, static.cloudflareinsights.com, plausible.shipsolo.io |
| connect-src | www.googletagmanager.com, *.google-analytics.com, *.clarity.ms, cloudflareinsights.com (ingest), plausible.shipsolo.io |
| img-src | same set incl. static.cloudflareinsights.com |
| frame-src | www.googletagmanager.com |

Every host the Change requires is present. `'unsafe-inline'` remains necessary and documented for the site's inline JSON-LD / `__FEES__` / `__SFC_GEO__` / `__SFC_ANALYTICS_TAGS__` scripts and inline style attributes. The Plausible host is kept in lockstep with `site.config.json → analyticsTags.plausible.src` (documented coupling in worker.js: if the owner moves the Plausible host, the CSP entry must follow).

## 7. Tests — runtime-verified (not self-reported)

This review executed no commands. The required check `shipsite-check` and `npm test` run in the deterministic runtime/CI after hand-over. Static read of the changed surfaces found no expected regression:

- `head()` injection is conditional and additive; the page-render suites assert structural properties inside `<main>` (lead-answer position/count, word bands, link budgets, meta descriptions), none of which the `<head>`-injected tag script disturbs. The content-hash lastmod store will naturally bump once on the first build carrying the new bytes — by design, not a regression.
- Worker changes add one route and a header on non-workers.dev HTML; the existing worker tests (geo injection `__SFC_GEO__`, X-SFC-Geo, http→https 301 semantics, workers.dev exemption, asset passthrough) traverse unchanged logic and assert nothing the additions negate.
- The waitlist contract (source/feature whitelists, honeypot, rate limit, anti-enumeration response) is untouched; the events handler is a separate code path.

## Findings

| # | Severity | Finding | Disposition |
|---|---|---|---|
| F-1 | P3 | `window.sfcTrack` is defined twice: `events.js` exports the site-event recorder, then `analytics.js` (loaded after `events.js` in `scripts()`) overwrites the same global with the GA4/Plausible dual-send helper. Plan-event coverage is unaffected — `events.js` wires all four events through its internal `track` closure — but a future call site expecting `sfcTrack` to record a site event would only forward to GA4/Plausible. | Non-blocking. Recommend a follow-up rename (e.g. `window.sfcSendAnalytics`) or a delegating wrapper. |
| F-2 | Info | GA4 is additionally gated by the pre-existing R18b geo policy (`sfcGeoGA4Allowed(window.__SFC_GEO__)`): UK/EU/unknown → cookieless Plausible only, GA4 for known non-EU countries. Keys remain config-sourced; "each only when its key is there" holds (key AND policy). `gtag('config', …)` adds `anonymize_ip: true` — privacy hardening, no id drift. | Accepted as established site policy (decisions #15 ①, /privacy/). |
| F-3 | Info | `/api/_site/events` is reachable on preview hosts at the Worker level (route is not host-gated server-side). The client never posts there off the prod host, so exposure is limited to direct API calls, which are size/shape-capped and never trusted. | Acceptable; noted. |
| F-4 | Info | Event id = 8 random bytes; a PRIMARY KEY collision would 500 without retry. Birthday bound ≈10⁹ rows for 50% — negligible for this table's purpose. | Acceptable. |
| F-5 | Info | The Change's `"use client"` component wording is realized as the single `analytics.js` loader in this static-SSG repo (no component framework). Functional contract preserved: production-only, config-driven, appends to `document.head`, renders nothing itself. | Accepted; architecture translation documented. |

## Acceptance mapping

- **"Review confirms production-only gating and config-sourced analytics ids"** → confirmed by §1 and §2 (build-env + tags-null + prod-host triple gate; ids from `site.config.json` only, no literals, no env reads).
- **"Tests (npm test) pass and shipsite-check is green"** → executed by the runtime/CI as the required check; see §7 — this document records review evidence, not test outcomes.
- Review-description items: production-only loading ✓ (§1) · config-driven ids only ✓ (§2) · no foreign URLs in the loader ✓ (§3) · events route input validation ✓ (§4) · migration correctness ✓ (§5) · CSP additions ✓ (§6) · tests still pass → runtime-run (`shipsite-check` required check, `npm test` in CI; §7).

## Live-site acceptance note

The change acceptance ("The live home page loads clarity, gtm, site_events and … POST /api/_site/events answers — Shipsite reads the live site") is verified by Shipsite's production read after deploy: the production build injects `__SFC_ANALYTICS_TAGS__` → the loader appends the Clarity tag, GTM (after the `gtm.start` push) and the remaining vendor tags to `document.head`; `page_view` POSTs to `/api/_site/events`, which inserts into D1 `shipsite_events` (migration applied to preview and production by the deploy runtime).