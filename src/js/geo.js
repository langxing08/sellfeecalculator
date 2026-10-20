/* SellFee Calculator — geo classification for analytics consent routing (R18b, decisions #15 ①)
 * UK/EU visitors (GDPR/UK-GDPR aligned jurisdictions) get cookieless Plausible only;
 * GA4 loads solely for visitors from known non-EU countries.
 * DEFAULT-DENY: an unknown or missing country code is treated as EU (GA4 stays off).
 * Country source: Worker injects window.__SFC_GEO__ from request.cf.country (Cloudflare).
 * UMD: browser (window.sfcGeoRegion) + node:test (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.sfcGeoRegion = factory().region; root.sfcGeoGA4Allowed = factory().ga4Allowed; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  // GB + EU-27 + EEA (IS, LI, NO) + GDPR-aligned (CH) + Channel Islands (UK GDPR)
  const EU_SET = new Set([
    'GB', 'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR',
    'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI',
    'ES', 'SE', 'IS', 'LI', 'NO', 'CH', 'JE', 'GG', 'IM',
  ]);
  function region(country) {
    const c = String(country || '').trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(c)) return 'UNKNOWN';
    return EU_SET.has(c) ? 'EU' : 'ROW';
  }
  // GA4 only for confidently-non-EU countries; UNKNOWN => deny (conservative side)
  function ga4Allowed(country) { return region(country) === 'ROW'; }
  return { region, ga4Allowed, EU_SET };
});
