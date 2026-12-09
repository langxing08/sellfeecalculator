# Release notes

## 统计装到正式站 — analytics + site_events go live on sellfeecalculator.com

- Base commit: `80bd09391f68c7b2c4574072ca4632b1194209dd` · config version: `v2026.11.5`
- QA evidence: `docs/shipsite/changes/qa-evidence-analytics-site-events.md`
- Release vehicle: ShipSite integrates the change branch and deploys the version's commit
  to the production routes (sellfeecalculator.com / www → apex 301) after `run_qa_checks`
  passes; ShipSite re-reads the production home page afterwards to confirm acceptance.

### What ships

1. Owner analytics on the production build only, driven entirely by `site.config.json`
   `analyticsTags` (ids live in the config — a later id change needs no code):
   - Microsoft Clarity — `zm55eqhtlu`
   - GA4 (gtag.js) — `G-XE6L049MHM`, still behind the pre-existing geo gate
     (UK/EU + unknown visitors get cookieless Plausible only)
   - Google Tag Manager — `GTM-KDNCN5XL`
   - Cloudflare Web Analytics — token `d3292ef612e24d0e82cc609847f40b0f`
   - Plausible — `plausible.shipsolo.io`, domain `sellfeecalculator.com`
   Preview builds (`*.workers.dev`) inject no tags, stay noindex and get no CSP.
2. The site's event record: `POST /api/_site/events` writes one row per event to the D1
   table `shipsite_events` (id `evt_` + 16 hex, name, path, props JSON, occurred_at ISO at
   the moment of the report; D1 binding `DB`). Migration `migrations/0001_shipsite_events.sql`
   is applied to preview D1 (`--local`) and production D1 (`--remote`) at deploy.
   page_view and the plan's key actions report through the single helper `sfcTrack`
   (`src/js/analytics.js`) at the moment each happens — never fired speculatively on page load.
3. Production CSP allows the analytics vendor hosts (gtag/GTM, GA4, Clarity,
   Cloudflare Insights, Plausible).

### Not changed

Calculators, fee data, page content, routes and deploy infrastructure — measurement only.
QA: `run_qa_checks` data lines confirm the `/api/_site/events` route and the
config-driven `analyticsTags` reads (see the evidence file linked above).
