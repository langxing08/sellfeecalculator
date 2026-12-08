# Deploy Record — Apply D1 migration and deploy production

- **Change**: 统计装到正式站 — clarity, gtm, site_events on the live site
- **Task**: task_acb662f6434943b68ab9 — "Apply D1 migration and deploy production"
- **Pinned base**: `b5e0902a355b26c1ee5d73827941534da41d000e` (change branch `shipsite/change-chg-analytics-06b9e053-v1`, which already contains the reviewed analytics/events implementation)
- **Scope of this document**: the deploy-time procedure and verification plan only. The migration apply, the production build and `wrangler deploy`, and the required `shipsite-check` are executed and recorded by the deterministic runtime / repository CI after hand-over; no command outcome is claimed here.

## Prerequisites (verified in the snapshot)

- `wrangler.toml` → `[[d1_databases]] binding = "DB"`, `database_name = "ebay-fee-db"`, `database_id = 81c868f7-6872-42e2-9691-4ba171b40b88` (placeholder replaced — deploy-safe), `main = "worker/worker.js"`, production routes `sellfeecalculator.com/*` and `www.sellfeecalculator.com/*`, `[assets] directory = "./dist"` with `run_worker_first = true`.
- `worker/worker.js` already serves `POST /api/_site/events` (writes `shipsite_events` via the `DB` binding) and sets the analytics CSP on production HTML responses.
- `migrations/0001_shipsite_events.sql` creates `shipsite_events (id, name, path, props, occurred_at)` + `idx_shipsite_events_name_time`, idempotent (`IF NOT EXISTS`), with apply commands documented in-file.

## Deploy-time steps (performed by the runtime)

1. **Production D1 migration** — `npx wrangler d1 migrations apply ebay-fee-db --remote` (creates `shipsite_events` in the production database bound as `DB`).
2. **Preview / local D1 migration** — `npx wrangler d1 migrations apply ebay-fee-db --local` (same schema on preview, per the change requirement "applied to preview and production").
3. **Production build** — `NEXT_PUBLIC_BUILD_ENV=production npm run build` (the `production` value is the build gate in `scripts/build.mjs` that injects `analyticsTags` into pages; preview builds must never set it).
4. **Deploy** — `npx wrangler deploy` (workers.dev preview deploys, if any, must use a build **without** `NEXT_PUBLIC_BUILD_ENV=production`).
5. **Required check** — `shipsite-check` runs in CI; `npm test` may also be run by CI. Results are recorded by the runtime, never here.

## Acceptance verification (by Shipsite's read of the live site, post-deploy)

- **Migration applied to production D1** → `shipsite_events` exists in the production `ebay-fee-db` database; `POST https://sellfeecalculator.com/api/_site/events` returns `200 {"ok":true,"id":"evt_<16 hex>"}` instead of 404 (the Worker route is already live in the deployed `worker/worker.js`).
- **Live home page loads the analytics tags** → the production build's `head()` injects `window.__SFC_ANALYTICS_TAGS__`; `src/js/analytics.js` appends the Clarity (`/tag/<id>`), GTM (`gtm.start` push + `/gtm.js?id=`), GA4, Cloudflare (`beacon.min.js` + `data-cf-beacon`) and Plausible (`src`/`data-domain` from config) scripts to `document.head`, gated to the production host only.
- **site_events reporting live** → `page_view` POSTs to `/api/_site/events` on the production host only (guard in `src/js/events.js`); the row lands in D1 via `DB`.

## Notes

- Rollback is a redeploy of the previous Worker build; the D1 migration is additive (`CREATE TABLE IF NOT EXISTS`) and harmless if left in place.
- The CSP Plausible host (`plausible.shipsolo.io`) is coupled to `analyticsTags.plausible.src`; if the owner changes the Plausible host in settings, `ANALYTICS_CSP_HOSTS` in `worker/worker.js` must be updated in lockstep.
