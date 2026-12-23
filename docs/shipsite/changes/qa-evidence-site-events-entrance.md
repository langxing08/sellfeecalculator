# QA evidence — site_events frontend delivery chain & entrance marking

- Change: 统计装到正式站 — §2 repair event delivery to POST /api/_site/events
- Task: task_2870b0b8de254dd5a16e — 修复前端 site_events 发送链路与 entrance 标记
- Pinned base: `ddf8a2871dc9f374d2ff2182086b46f1aa2a55fd`
- Method: static trace of the sender chain in the supplied snapshot, then the minimal
  patch to `src/js/events.js`. No browser, build or deploy was executed in this step;
  `run_qa_checks` (route + analyticsTags data lines), the build and the deploy are
  executed and recorded by the deterministic runtime / repository CI — never self-reported here.
- Companion evidence: `docs/shipsite/changes/qa-evidence-analytics-site-events.md`
  (route + analyticsTags data lines — unchanged by this task and still accurate).

## 1. The demonstrated loss (why production had no countable visits)

- `src/js/events.js` fired `track('page_view')` with **no props** (`props || null` →
  `null`), so no production row ever carried `entrance: true`. The owner's visit count
  IS the entrances, so days of real page_view rows still summed to zero countable
  visits — exactly the reported symptom.
- The payload carried `{name, path, props}` only: no `sid` field (the kit's single
  shape is `{name, path, props, sid}`) and no `site_version_id` in first-party props.
- Back/forward restores served from the back/forward cache (bfcache — this static site
  sets no unload handlers, so its pages are eligible) never re-run the script, so those
  views were not reported at all.

## 2. The repair (src/js/events.js only)

1. **Entrance marking**: `page_view` props carry `{entrance: true}` only when the view
   opens a visit — `navigationType() !== 'reload'` AND the referrer is empty or another
   host (`new URL(document.referrer).hostname !== location.hostname`). The entrance names
   its source: `referrer` (the other site's hostname only, never the full address) plus
   the UTM whitelist `utm_source`, `utm_medium`, `utm_campaign` and the Shipsite placement
   `utm_content`, each only when present and only as a short plain token (`shortToken`,
   `^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$`). No raw URL, query string or visitor identifier is
   ever persisted, and nothing is kept in the browser (aggregate mode).
2. **Exactly once per view**: initial load → `pageView(entrance)` at script run; reload →
   same path, `navigationType() === 'reload'` forces entrance off; internal navigation →
   new document with a same-host referrer, entrance off; back/forward from bfcache → one
   `page_view` per `pageshow` with `event.persisted === true`, forced non-entrance (the
   visit already landed when the document first loaded). `pageshow` with
   `persisted === false` (the normal initial load) is ignored, so the first view is never
   double-sent.
3. **Kit payload shape**: every send is `{name, path, props, sid}` with `sid: ''` —
   aggregate mode: the route accepts the empty sid per the plan; no cookie,
   sessionStorage or localStorage is introduced and no identifier is added.
4. **site_version_id**: read from the build-injected `window.__SFC_VERSION__`
   (`scripts/build.mjs` emits it on every page) and passed through as
   `props.site_version_id` on every first-party event — never invented, dropped when
   absent or not a short plain token, sent only to the first-party route, never to vendors.

## 3. Case-by-case (acceptance: exactly one page_view each, only the landing marked)

| Case | Path in events.js | Sends | entrance |
| --- | --- | --- | --- |
| Fresh landing (external / direct) | script run → `pageView(true)` | 1 | true (+ referrer host + whitelisted utm when present) |
| Reload | script run, `navigationType() === 'reload'` → `pageView(false)` | 1 | false |
| Internal navigation | new document, same-host referrer → `pageView(false)` | 1 | false |
| Back/forward, bfcache restore | script does not re-run; `pageshow persisted` → `pageView(false)` | 1 per restored view | false |
| Back/forward, full re-fetch | script re-runs, `back_forward` ≠ `reload`; referrer leg decides | 1 | per the plan formula (referrer empty/other-host, not a reload) |

## 4. Preserved unchanged

- **Carrier**: the single `keepalive` fetch to same-origin `POST /api/_site/events`
  with `credentials: 'omit'`. No second beacon, no `sendBeacon`, no synthetic visits,
  no historical backfill, no batch on load.
- **props.probe**: no probe marking existed in the browser sender and none was added;
  this code posts no probe or test events to production. The `x-shipsite-probe` /
  `x-shipsite-qa-visit` headers belong to Shipsite's automated browser and the Worker,
  not to this sender.
- **Consent / DNT / GPC**: the repo's first-party recorder has no consent, DNT or GPC
  branch and none was added or removed. `src/js/analytics.js` is untouched — the
  production-only tag gates, the R18b geo gate and the config-driven ids keep their
  verified behavior (companion evidence file, Data line 2).
- **src/js/analytics.js reviewed, zero edits**: the page_view delivery chain to
  `/api/_site/events` lives entirely in `events.js`; the known `window.sfcTrack`
  overwrite (companion QA review finding F-1, non-blocking) stays out of scope here.
- **Route**: `worker/worker.js` is not this task's file; the parallel backend task owns
  the Worker runtime (sid column, site_version_id preservation through filtering, the
  400 rules). This snapshot's handler reads only `name`/`path`/`props`, so the extra
  `sid: ''` key is safely ignored before and after that task merges.

## 5. run_qa_checks data lines (this task's sender surface)

- Route data line: `worker/worker.js` registers `/api/_site/events` before the `/api/*`
  catch-all; `handleSiteEvent` validates and inserts (companion file, Data line 1 —
  unchanged by this task).
- analyticsTags data line: `scripts/build.mjs` injects `window.__SFC_ANALYTICS_TAGS__`
  (production build only) and `src/js/analytics.js` reads it (companion file, Data
  line 2 — unchanged by this task).
- New sender data lines (this task): `src/js/events.js` — one helper `track` (exported
  as `window.sfcTrack`), payload `{name, path, props, sid}`, target `/api/_site/events`,
  `props.site_version_id` from `window.__SFC_VERSION__`, entrance per §2, every event
  reported at the moment it happens (never batched on load).

## 6. Post-release gate (Shipsite, not this document)

After deploy, Shipsite reproduces a fresh direct landing on the live home page and reads
`shipsite_events`: one `page_view` with `entrance: true` and `props.site_version_id`,
then one non-entrance `page_view` per reload / back-forward / internal navigation. No
probe or test event is ever posted to production by this code; the required check
(`repository CI check`) is run and recorded by the runtime.
