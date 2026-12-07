// worker.js — P0: static assets + POST /api/waitlist + POST /api/_site/events (唯一服务端写入点)
// Contract: moshu-contract-v1 §5 (R7). DDL: worker/schema.sql (§5.6) + migrations/0001_shipsite_events.sql.
// www→apex 301 + trailing-slash canonical handled before static assets (PRD §5.9).

import siteConfig from '../site.config.json';

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8' };

// 生产环境 CSP：放行 analytics 供应商主机（www.googletagmanager.com、*.google-analytics.com、
// *.clarity.ms、static.cloudflareinsights.com、cloudflareinsights.com、Plausible 脚本主机——
// 主机读自 site.config.json 的 analyticsTags，代码里不硬编码完整脚本地址）。
// 仅生产域名响应附加 CSP；预览（workers.dev）响应头保持原状。
const PROD_HOSTS = new Set(['sellfeecalculator.com', 'www.sellfeecalculator.com']);
const PLAUSIBLE_ORIGIN = 'https://' + new URL(siteConfig.analyticsTags.plausible.src).host;
const CSP_SCRIPT_SRC = [
  "'self'", "'unsafe-inline'",
  'www.googletagmanager.com',
  '*.google-analytics.com',
  '*.clarity.ms',
  'static.cloudflareinsights.com',
  'cloudflareinsights.com',
  PLAUSIBLE_ORIGIN,
].join(' ');
const CSP_CONNECT_SRC = [
  "'self'",
  'www.googletagmanager.com',
  '*.google-analytics.com',
  '*.clarity.ms',
  'static.cloudflareinsights.com',
  'cloudflareinsights.com',
  PLAUSIBLE_ORIGIN,
].join(' ');
const ANALYTICS_CSP = 'script-src ' + CSP_SCRIPT_SRC + '; connect-src ' + CSP_CONNECT_SRC;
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
// shipsite_events（/api/_site/events）限制：props 体积、name/path 长度、每 IP 速率
const MAX_PROPS = 4 * 1024;
const MAX_NAME = 128;
const MAX_PATH = 2048;
const EVT_RL_MAX = 120;    // 事件上限：120 次 / 5 分钟 / 原始 IP
const EVT_RL_WINDOW = 300; // 秒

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
    // Shipsite 站点事件（owner-accounts.md「Events」）：page_view 与关键动作发生时各报一次
    if (url.pathname === '/api/_site/events') {
      if (request.method !== 'POST') return j({ ok: false, error: 'method_not_allowed' }, 405, { Allow: 'POST' });
      return handleSiteEvent(request, env);
    }
    if (url.pathname.startsWith('/api/')) {
      return j({ error: 'not_found' }, 404);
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
      // 仅生产域名附加 analytics CSP；workers.dev 预览不加，保持原响应头
      if (PROD_HOSTS.has(url.hostname)) out.headers.set('Content-Security-Policy', ANALYTICS_CSP);
      if (headers.has('X-Robots-Tag')) out.headers.set('X-Robots-Tag', headers.get('X-Robots-Tag'));
      out.headers.set('X-SFC-Geo', country || 'unknown');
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

// POST /api/_site/events — Shipsite 站点事件记录（owner-accounts.md「Events」）。
// Body: { name, path, props?, occurred_at? } → shipsite_events 写一行；客户端 helper 在事件发生
// 时刻逐条上报，不在页面加载时补报。校验失败 4xx 且不落库；KV 限流防滥用；成功返回 2xx。
async function handleSiteEvent(request, env) {
  // body size cap（同 waitlist §5.1）
  const len = parseInt(request.headers.get('Content-Length') || '0', 10);
  if (len > MAX_BODY) return j({ ok: false, error: 'invalid_payload' }, 400);

  let body;
  try { body = await request.json(); } catch { return j({ ok: false, error: 'invalid_payload' }, 400); }

  // name / path：非空字符串，超长同样拒绝（4xx，不写库）
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const path = typeof body.path === 'string' ? body.path.trim() : '';
  if (!name || !path || name.length > MAX_NAME || path.length > MAX_PATH) {
    return j({ ok: false, error: 'invalid_payload' }, 400);
  }

  // props：可选 JSON，序列化后限量
  let propsJson = '{}';
  if (body.props !== undefined && body.props !== null) {
    try { propsJson = JSON.stringify(body.props); } catch { return j({ ok: false, error: 'invalid_payload' }, 400); }
    if (propsJson.length > MAX_PROPS) return j({ ok: false, error: 'invalid_payload' }, 400);
  }

  // occurred_at：缺省取当前时间（ISO 8601）
  const occurredAt = (typeof body.occurred_at === 'string' && body.occurred_at.length > 0 && body.occurred_at.length <= 64)
    ? body.occurred_at
    : new Date().toISOString();

  // KV 速率限制：EVT_RL_MAX 次 / EVT_RL_WINDOW 秒 / 原始 IP（键 evt:{ip}，模式同 waitlist §5.7）
  const ip = request.headers.get('CF-Connecting-IP') || '0.0.0.0';
  const rlKey = 'evt:' + ip;
  let count = 0, ttl = EVT_RL_WINDOW;
  const prev = await env.RATELIMIT.getWithMetadata(rlKey);
  if (prev && prev.value) {
    count = parseInt(prev.value, 10) || 0;
    if (prev.metadata && prev.metadata.exp) ttl = Math.max(1, Math.min(EVT_RL_WINDOW, Math.ceil((prev.metadata.exp - Date.now()) / 1000)));
  }
  if (count >= EVT_RL_MAX) return j({ ok: false, error: 'rate_limited', retry_after_sec: ttl }, 429, { 'Retry-After': String(ttl) });
  await env.RATELIMIT.put(rlKey, String(count + 1), { expirationTtl: ttl, metadata: { exp: Date.now() + ttl * 1000 } });

  // id = 'evt_' + 16 hex（8 随机字节）
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const id = 'evt_' + [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');

  try {
    await env.DB.prepare(
      `INSERT INTO shipsite_events (id, name, path, props, occurred_at)
       VALUES (?1, ?2, ?3, ?4, ?5)`
    ).bind(id, name, path, propsJson, occurredAt).run();
  } catch (e) {
    return j({ ok: false, error: 'internal' }, 500);
  }
  return j({ ok: true, id }, 200);
}
