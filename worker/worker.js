// worker.js — P0: static assets + POST /api/waitlist (唯一服务端写入点)
// Contract: moshu-contract-v1 §5 (R7). DDL: worker/schema.sql (§5.6).
// www→apex 301 + trailing-slash canonical handled before static assets (PRD §5.9).

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8' };
const SOURCE_WHITELIST = new Set([
  '/', '/ebay-fee-calculator/', '/ebay-profit-calculator/', '/etsy-fee-calculator/',
  '/poshmark-fee-calculator/', '/mercari-fee-calculator/', '/ebay-paypal-fee-calculator/',
  '/paypal-fee-calculator/', '/ebay-fee-calculator/uk/', '/ebay-fee-calculator/au/',
  '/ebay-1099-k/', '/compare/', '/ebay-spreadsheet-template/', '/methodology/', '/changelog/',
  // R20d new routes — keep in lockstep with waitlist.js SOURCE_PAGES + build.mjs routes
  '/ebay-vs-poshmark-vs-mercari/', '/ebay-fee-calculator/trading-cards/',
  '/etsy-1099-k/', '/poshmark-1099/', '/etsy-fee-calculator/uk/',
  '/etsy-pricing-template/', '/ebay-store-fees/',
]);
const FEATURE_WHITELIST = new Set(['fee-alert', 'template-download', 'etsy-pricing-template']); // §5.2 — two at birth, +etsy template R20d
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_BODY = 8 * 1024;

// Production CSP (Change 统计装到正式站 §1) — allow the owner analytics tag hosts:
// www.googletagmanager.com (gtag.js + GTM), *.google-analytics.com (GA4 beacons),
// *.clarity.ms (Clarity), static.cloudflareinsights.com + cloudflareinsights.com
// (Cloudflare Web Analytics script + ingest) and the Plausible script host — keep
// the Plausible entry in lockstep with site.config.json analyticsTags.plausible.src.
// 'unsafe-inline' is required: the build ships inline JSON-LD / __FEES__ /
// __SFC_GEO__ / __SFC_ANALYTICS_TAGS__ scripts and inline style attributes.
const ANALYTICS_CSP_HOSTS = {
  script: 'https://www.googletagmanager.com https://*.google-analytics.com https://*.clarity.ms https://static.cloudflareinsights.com https://plausible.shipsolo.io',
  connect: 'https://www.googletagmanager.com https://*.google-analytics.com https://*.clarity.ms https://cloudflareinsights.com https://plausible.shipsolo.io',
  img: 'https://www.googletagmanager.com https://*.google-analytics.com https://*.clarity.ms https://static.cloudflareinsights.com https://plausible.shipsolo.io',
  frame: 'https://www.googletagmanager.com',
};
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' " + ANALYTICS_CSP_HOSTS.script,
  "connect-src 'self' " + ANALYTICS_CSP_HOSTS.connect,
  "img-src 'self' data: " + ANALYTICS_CSP_HOSTS.img,
  "frame-src " + ANALYTICS_CSP_HOSTS.frame,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');
const MAX_EVENT_BODY = 4 * 1024; // site events: name + path + small props JSON only

async function sha256Hex(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const j = (obj, status, extraHeaders) => new Response(JSON.stringify(obj), {
  status, headers: Object.assign({}, JSON_HEADERS, extraHeaders || {}),
});

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    const isWorkersDev = url.hostname.endsWith('.workers.dev');
    const headers = new Headers();
    if (isWorkersDev) headers.set('X-Robots-Tag', 'noindex');

    // R24a: protocol canonicalization — http → https 301, same path + same query.
    // Production zone only: *.workers.dev preview stays reachable over http so
    // health checks / local probes keep their semantics (they are noindexed anyway).
    // Runs before /api and asset serving, so __SFC_GEO__ injection only ever
    // happens on the https response (unchanged logic below).
    if (url.protocol === 'http:' && !isWorkersDev) {
      return Response.redirect('https://' + url.hostname + url.pathname + url.search, 301);
    }

    if (url.pathname === '/api/waitlist') {
      if (request.method !== 'POST') return j({ ok: false, error: 'method_not_allowed' }, 405, { Allow: 'POST' });
      return handleWaitlist(request, env);
    }
    if (url.pathname === '/api/_site/events') {
      if (request.method !== 'POST') return j({ ok: false, error: 'method_not_allowed' }, 405, { Allow: 'POST' });
      return handleSiteEvent(request, env);
    }
    if (url.pathname.startsWith('/api/')) {
      return j({ error: 'not_found' }, 404);
    }

    // strat-2026-12-18-40c07c1b: /ebay-calculator merged into /ebay-fee-calculator —
    // permanent 301 for both slash forms (before the trailing-slash canonicalizer, so the
    // retired route never reaches a static-asset 404); query string preserved.
    if (url.pathname === '/ebay-calculator' || url.pathname === '/ebay-calculator/') {
      return Response.redirect(url.origin + '/ebay-fee-calculator/' + url.search, 301);
    }

    // trailing slash 301 → canonical form carries the slash
    if (url.pathname !== '/' && !url.pathname.endsWith('/') && !url.pathname.includes('.')) {
      return Response.redirect(url.origin + url.pathname + '/' + url.search, 301);
    }
    // www → apex 301
    if (url.hostname.startsWith('www.')) {
      return Response.redirect('https://' + url.hostname.slice(4) + url.pathname + url.search, 301);
    }

    const res = await env.ASSETS.fetch(new Request(request));
    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    if (ctype.includes('text/html')) {
      // R18b geo split (decisions #15 ①): expose request.cf.country to the page so
      // analytics.js can route UK/EU (+unknown => EU) to cookieless Plausible only.
      const country = (request.cf && request.cf.country) ? String(request.cf.country) : '';
      const inject = '<script>window.__SFC_GEO__=' + JSON.stringify(country) + ';</script>';
      let html = await res.text();
      if (!html.includes('__SFC_GEO__')) {
        html = html.replace('</head>', inject + '</head>');
      }
      const out = new Response(html, res);
      if (headers.has('X-Robots-Tag')) out.headers.set('X-Robots-Tag', headers.get('X-Robots-Tag'));
      out.headers.set('X-SFC-Geo', country || 'unknown');
      // Production CSP — analytics tag hosts (Change 统计装到正式站 §1); *.workers.dev preview untouched.
      if (!isWorkersDev) out.headers.set('Content-Security-Policy', CSP);
      return out;
    }
    if (res && headers.has('X-Robots-Tag')) {
      const out = new Response(res.body, res);
      out.headers.set('X-Robots-Tag', headers.get('X-Robots-Tag'));
      return out;
    }
    return res;
  },
};

async function handleWaitlist(request, env) {
  // body size cap (§5.1)
  const len = parseInt(request.headers.get('Content-Length') || '0', 10);
  if (len > MAX_BODY) return j({ ok: false, error: 'invalid_payload' }, 400);

  let body;
  try { body = await request.json(); } catch { return j({ ok: false, error: 'invalid_payload' }, 400); }

  const email = String(body.email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 254 || /[\x00-\x1f]/.test(email)) {
    return j({ ok: false, error: 'invalid_email' }, 400);
  }
  const feature = String(body.feature || '').trim();
  if (!FEATURE_WHITELIST.has(feature)) return j({ ok: false, error: 'invalid_feature' }, 400);
  let source = String(body.source_page || body.source || '');
  if (!SOURCE_WHITELIST.has(source)) source = 'other';
  const honeypot = String(body.website || '');

  // honeypot: silent drop — same 200 as success, no DB write
  if (honeypot) return j({ ok: true }, 200);

  // KV rate limit: 5/h per raw IP (§5.7 — key wl:{ip}, TTL = remaining window)
  const ip = request.headers.get('CF-Connecting-IP') || '0.0.0.0';
  const rlKey = 'wl:' + ip;
  let count = 0, ttl = 3600;
  const prev = await env.RATELIMIT.getWithMetadata(rlKey);
  if (prev && prev.value) {
    count = parseInt(prev.value, 10) || 0;
    if (prev.metadata && prev.metadata.exp) ttl = Math.max(1, Math.min(3600, Math.ceil((prev.metadata.exp - Date.now()) / 1000)));
  }
  if (count >= 5) return j({ ok: false, error: 'rate_limited', retry_after_sec: ttl }, 429, { 'Retry-After': String(ttl) });
  await env.RATELIMIT.put(rlKey, String(count + 1), { expirationTtl: ttl, metadata: { exp: Date.now() + ttl * 1000 } });

  try {
    // C1: first record wins for first_feature; new feature appends to interests.
    // Response is identical for insert / duplicate / append — anti-enumeration.
    await env.DB.prepare(
      `INSERT INTO waitlist (email, first_feature, interests, source_page)
       VALUES (?1, ?2, json_array(?2), ?3)
       ON CONFLICT(email) DO UPDATE SET
         interests  = CASE WHEN EXISTS (SELECT 1 FROM json_each(waitlist.interests) WHERE value = ?4)
                      THEN interests ELSE json_insert(waitlist.interests, '$[#]', ?4) END,
         updated_at = datetime('now')`
    ).bind(email, feature, source, feature).run();
  } catch (e) {
    return j({ ok: false, error: 'internal' }, 500);
  }
  return j({ ok: true }, 200);
}

// POST /api/_site/events — the site's event record (Change 统计装到正式站 §2,
// owner-accounts.md "Events"): one row per reported event in shipsite_events
// (id 'evt_' + 16 hex, name, path, props JSON, occurred_at ISO — the moment it happened).
// DNT / Sec-GPC / a declined consent header → 204, nothing stored. Props are reduced
// to the whitelisted short labels below before the INSERT — never a raw URL, a query
// string, an identifier (sid / attempt_id / checkout reference) or free text;
// site_version_id survives so reads can still filter on it. Server-only funnel names
// (checkout_* / purchase / refund / paid_task) are refused with 400 and store nothing:
// only Worker code writes those rows, with 'evs_' ids.
const EVENT_PROP_WHITELIST = new Set([
  'entrance', 'returning',                                   // page_view visit flags
  'referrer',                                                // referrer hostname only — never the URL
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', // short placement labels
  'site_version_id',                                         // kit build version, kept for read filtering
  'probe',                                                   // 1 — automated check events, never counted
  'retry',                                                   // later task_start after a failure
  'reason',                                                  // short site code (too_large, wait, …)
  'feature',                                                 // waitlist feature tag
  'moment', 'offer_id', 'variant',                           // selling-funnel short tags
]);
// A kept string must be short and plain: no scheme, '/', '?', '&' or '@', so a raw
// URL or a query string can never be stored as a label.
const PLAIN_LABEL_RE = /^[A-Za-z0-9][A-Za-z0-9.:_-]{0,63}$/;
const SERVER_ONLY_EVENT_NAMES = new Set([
  'checkout_started', 'checkout_completed', 'checkout_error', 'checkout_expired',
  'payment_failed', 'purchase', 'refund', 'paid_task',
]);

function sanitizeEventProps(raw) {
  const clean = {};
  for (const key of Object.keys(raw)) {
    if (!EVENT_PROP_WHITELIST.has(key)) continue;
    const v = raw[key];
    if (typeof v === 'boolean') { clean[key] = v; continue; }
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e9) { clean[key] = v; continue; }
    if (typeof v === 'string') {
      const s = v.trim();
      if (PLAIN_LABEL_RE.test(s)) clean[key] = s;
    }
  }
  return clean;
}

async function handleSiteEvent(request, env) {
  // DNT / GPC / declined consent: acknowledge without recording — 204, no write.
  const dnt = (request.headers.get('DNT') || '').trim();
  const gpc = (request.headers.get('Sec-GPC') || '').trim();
  const consent = (request.headers.get('X-Shipsite-Consent') || '').trim().toLowerCase();
  if (dnt === '1' || gpc === '1' ||
      (consent && ['denied', 'false', '0', 'none', 'declined'].includes(consent))) {
    return new Response(null, { status: 204 });
  }

  const len = parseInt(request.headers.get('Content-Length') || '0', 10);
  if (len > MAX_EVENT_BODY) return j({ ok: false, error: 'invalid_payload' }, 400);

  let body;
  try { body = await request.json(); } catch { return j({ ok: false, error: 'invalid_payload' }, 400); }
  if (!body || typeof body !== 'object' || Array.isArray(body) || JSON.stringify(body).length > MAX_EVENT_BODY) {
    return j({ ok: false, error: 'invalid_payload' }, 400);
  }

  // The kit sends {name, path, props, sid} (`type` accepted as the same label);
  // sid keeps the shape compatible but is never retained — aggregate mode keeps
  // no visit ids, attempt ids or checkout references.
  const name = String(body.name != null ? body.name : (body.type != null ? body.type : '')).trim().toLowerCase();
  if (!/^[a-z][a-z0-9_]{1,39}$/.test(name)) return j({ ok: false, error: 'invalid_name' }, 400);
  if (SERVER_ONLY_EVENT_NAMES.has(name)) return j({ ok: false, error: 'event_name_forbidden' }, 400);

  // Path only: strip any origin, query string or fragment the sender attached.
  let p = String(body.path || '').trim() || '/';
  const abs = p.match(/^https?:\/\/[^/]+(\/.*)$/i);
  if (abs) p = abs[1];
  if (!p.startsWith('/')) p = '/' + p;
  p = p.split(/[?#]/)[0];
  if (p.length > 512) p = p.slice(0, 512);
  const path = p;

  // Persist ONLY whitelisted short-label props; unknown keys, identifiers and
  // free text are dropped before the row is stored.
  let props = null;
  if (body.props && typeof body.props === 'object' && !Array.isArray(body.props)) {
    const clean = sanitizeEventProps(body.props);
    // Automated checks are marked probe:1 even on production (never counted).
    if (request.headers.get('x-shipsite-probe') || request.headers.get('x-shipsite-qa-visit')) {
      clean.probe = 1;
    }
    if (Object.keys(clean).length > 0) props = JSON.stringify(clean);
  }

  const bytes = crypto.getRandomValues(new Uint8Array(8)); // 8 bytes → 16 hex chars
  const id = 'evt_' + [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
  const occurredAt = new Date().toISOString();

  try {
    await env.DB.prepare(
      `INSERT INTO shipsite_events (id, name, path, props, occurred_at) VALUES (?1, ?2, ?3, ?4, ?5)`
    ).bind(id, name, path, props, occurredAt).run();
  } catch (e) {
    return j({ ok: false, error: 'internal' }, 500);
  }
  return j({ ok: true, id }, 200);
}
