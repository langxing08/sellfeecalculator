# Release Notes — 统计装到正式站 (analytics + site_events)

Change: chg-analytics-63ed5879 · Release snapshot: 716343714a73b767ed1f14dd6991709a96a9da28 (change branch `shipsite/change-chg-analytics-63ed5879-v3`, integrated) · Release task: task_54668972ca7e404a9b0c · QA evidence: `qa-evidence-analytics-site-events.md`

## What ships

1. **Analytics tags on the production build only.** `scripts/build.mjs` (R26 block) inlines the loader from `src/js/analytics-tags-loader.js` once per page in `<head>` when `NEXT_PUBLIC_BUILD_ENV=production`; any other build env emits nothing, so previews never load measurement. Tags are read from `site.config.json` → `analyticsTags` at build time (GA4 `G-XE6L049MHM`, Clarity `zm55eqhtlu`, Cloudflare `d3292ef6…`, Plausible `https://plausible.shipsolo.io/js/script.js` + domain `sellfeecalculator.com`). No id is hardcoded — an id change is a config edit only. The loader names no address beyond the vendor endpoints (googletagmanager.com, clarity.ms, static.cloudflareinsights.com, the config-supplied Plausible src).
2. **Production CSP** (`worker/worker.js`): `script-src` / `connect-src` allow `www.googletagmanager.com`, `*.google-analytics.com`, `*.clarity.ms`, `static.cloudflareinsights.com`, `cloudflareinsights.com`, and the Plausible script host read from `siteConfig.analyticsTags.plausible.src`. Applied only on the prod hosts; workers.dev preview responses are unchanged.
3. **`POST /api/_site/events`** (worker): validates `{name, path, props?, occurred_at?}`, writes one row to `shipsite_events` (`id = 'evt_' + 16 hex`), KV rate-limited 120/5min/IP, returns `{ok:true,id}`. Reported at the moment each event happens (page_view + key actions) via the client helper — never batched on page load.

## Release record — task_54668972ca7e404a9b0c (risk: low)

run_qa_checks evidence is recorded in `qa-evidence-analytics-site-events.md` at this release snapshot `716343714a73`: its data lines confirm (1) `POST /api/_site/events` exists in `worker/worker.js` and inserts one `shipsite_events` row through the `DB` D1 binding, and (2) the analytics loader + build read `analyticsTags` from `site.config.json` — no hardcoded or env ids, and `src/js/analytics-tags-loader.js` verified directly at the snapshot. The steps below, together with the post-release acceptance re-read (the live home page must load Clarity; `POST /api/_site/events` must record), are executed and recorded by the release pipeline — this page self-reports no execution.

## Release steps (executed by the release pipeline)

1. **D1 migration — preview**
   ```
   npx wrangler d1 migrations apply ebay-fee-db --remote --env preview
   ```
   Creates `shipsite_events` (+ `idx_shipsite_events_name`, `idx_shipsite_events_time`) on the preview database from `migrations/0001_shipsite_events.sql`.
2. **D1 migration — production**
   ```
   npx wrangler d1 migrations apply ebay-fee-db --remote
   ```
   Same migration against the production database bound as `DB` in `wrangler.toml` (id `81c868f7-…`). `CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS` make re-runs idempotent.
3. **Build + deploy (normal release path)**
   ```
   NEXT_PUBLIC_BUILD_ENV=production npm run build:strict
   npx wrangler deploy
   ```
   `--strict` is the production gate; the production build env is what bakes the analytics loader in.

## Post-release verification

- `curl -s -o /dev/null -w '%{http_code}' -X POST https://sellfeecalculator.com/api/_site/events -H 'Content-Type: application/json' -d '{"name":"page_view","path":"/"}'` → expect `200` and body `{"ok":true,"id":"evt_…"}` (must not be 404).
- `npx wrangler d1 execute ebay-fee-db --remote --command "SELECT id,name,path,occurred_at FROM shipsite_events ORDER BY occurred_at DESC LIMIT 1"` → the row above lands.
- `curl -s https://sellfeecalculator.com/ | grep -E 'clarity\.ms/tag|googletagmanager\.com/gtag/js'` → the served home HTML contains the analytics loader with the Clarity and GA4 sources (and `data-analytics-loader` marker).
- `curl -sI https://sellfeecalculator.com/ | grep -i content-security-policy` → CSP includes `*.clarity.ms` and `www.googletagmanager.com`.
- Acceptance (Shipsite re-read after release): the served home HTML must carry the analytics loader (`data-analytics-loader`) with the Clarity source (`clarity.ms/tag/`), and `POST /api/_site/events` must answer `200` with `{"ok":true,"id":"evt_…"}` and land its row in `shipsite_events` — read from production by Shipsite after the deploy and recorded in the release record.
- Rollback: analytics only affect HTML/headers — redeploying the prior Worker/assets removes them; `shipsite_events` is additive and safe to keep.
