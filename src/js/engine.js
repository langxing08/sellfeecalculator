/* SellFee Calculator — fee engine (pure, integer-cents, zero DOM)
 * Data source: data/feerates.v2026.11.1.json (R7 contract moshu-contract-v1 §3; UK/AU namespaces R17b; etsy_uk R20b)
 * Canonical math (contract §3.2):
 *   order_total  = price + handling + buyer shipping + sales tax
 *   net_proceeds = price + buyer shipping − seller fees (tax is pass-through)
 *   rounding     = integer cents, half-up PER FEE LINE, lines summed
 *   tiers        = marginal: up_to inclusive on cumulative amount, last tier open
 * UMD: browser (window.FeeEngine) + node:test (module.exports)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FeeEngine = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const toCents = (d) => Math.round(Number(d) * 100 + Number.EPSILON);
  const fmt = (cents) => (cents < 0 ? '-$' : '$') + (Math.abs(cents) / 100).toFixed(2);
  const pct = (x) => (x * 100).toFixed(x * 100 % 1 ? 2 : 1).replace(/\.0$/, '').replace(/(\.\d)0$/, '$1') + '%';
  // half-up rounding on a positive cents value
  const hu = (c) => Math.floor(c + 0.5);

  function src(rule, label) {
    const s = (rule && rule.source) || {};
    return { url: s.official_url || '', label: label || 'official source', verifiedAt: s.verified_date || '' };
  }

  /* marginal tier fee: tiers [{up_to, rate}] — percentage applies to the portion
     inside each tier; up_to inclusive; last tier without up_to is the remainder */
  function tieredFeeCents(amountCents, tiers) {
    let prev = 0, fee = 0;
    for (const t of tiers) {
      const cap = t.up_to !== undefined ? toCents(t.up_to) : Infinity;
      const portion = Math.max(0, Math.min(amountCents, cap) - prev);
      fee += hu(portion * t.rate);
      prev = cap;
      if (amountCents <= cap) break;
    }
    return fee;
  }
  function tierRate(tiers, amountCents) {
    for (const t of tiers) {
      if (t.up_to === undefined || amountCents <= toCents(t.up_to)) return t.rate;
    }
    return tiers[tiers.length - 1].rate;
  }

  const calculators = {};

  /* Display-only short names for eBay categories (R11.1).
   * feerates JSON keeps the official classification verbatim (source of truth);
   * this map exists purely so the UI never shows raw multi-slash strings like
   * "comic books & memorabilia / non-sport / sports trading cards / ccg".
   * Fallback for unknown keys: official label minus first parenthetical, lowercased. */
  const EBAY_CAT_DISPLAY = {
    most: 'most categories',
    books_media: 'books, movies & music',
    coins: 'coins & paper money',
    bullion: 'bullion',
    collectible_cards: 'trading cards & collectibles (comics & CCG)',
    womens_bags: "women's handbags",
    jewelry: 'jewelry & watches',
    watches_pa: 'watches, parts & accessories',
    nft: 'NFTs',
    guitars: 'guitars & basses',
    athletic_shoes: 'athletic shoes',
    heavy_equipment: 'heavy equipment & food trucks',
  };
  function ebayCatDisplay(catKey, C) {
    return EBAY_CAT_DISPLAY[catKey] || (C ? C.label.split(' (')[0].toLowerCase() : '');
  }

  /* ===================== eBay ===================== */
  calculators.ebay = function (P, inp) {
    const price = toCents(inp.price || 0), shipping = toCents(inp.shipping || 0), tax = toCents(inp.tax || 0);
    const orderTotal = price + shipping + tax; // + handling (not in UI)
    const cat = P.categories[inp.category] ? inp.category : 'most';
    const C = P.categories[cat];
    const lines = [];
    const S = src(C, P.name + ': selling fees (official)');

    let perOrderWaived = false;
    if (C.special_dual_tier) {
      const d = C.special_dual_tier;
      if (orderTotal >= toCents(d.threshold)) {
        lines.push({ label: 'Final value fee — ' + pct(d.at_or_above.rate) + ' (order ≥ ' + fmt(toCents(d.threshold)) + ')', amount: hu(orderTotal * d.at_or_above.rate), source: S });
        perOrderWaived = !!d.at_or_above.per_order_fee_waived;
      } else {
        lines.push({ label: 'Final value fee — ' + pct(d.below.rate) + ' (order < ' + fmt(toCents(d.threshold)) + ')', amount: hu(orderTotal * d.below.rate), source: S });
      }
    } else {
      const r = tierRate(C.fvf_tiers, orderTotal);
      lines.push({ label: 'Final value fee — ' + ebayCatDisplay(cat, C) + ' ' + pct(r) + (C.fvf_tiers.length > 1 ? tierNote(C.fvf_tiers, orderTotal) : ''), amount: tieredFeeCents(orderTotal, C.fvf_tiers), source: S });
    }

    // per-order fee: dual tier on order total; judged BEFORE tier, waived only by athletic-shoes ≥ branch
    if (!perOrderWaived) {
      const po = P.per_order_fee;
      const f = orderTotal <= toCents(po.tiers[0].up_to) ? po.tiers[0].fee : po.tiers[1].fee;
      lines.push({ label: 'Per-order fee (order ' + (orderTotal <= toCents(po.tiers[0].up_to) ? '≤' : '>') + ' ' + fmt(toCents(po.tiers[0].up_to)) + ')', amount: toCents(f), source: src(po) });
    }

    // insertion fee (only when user opts in: beyond free allotment)
    if (inp.insertionBeyondFree) {
      const per = C.insertion_fee_per_listing !== undefined ? C.insertion_fee_per_listing : P.insertion_fee.per_listing;
      const free = C.insertion_fee_free ? 0 : P.insertion_fee.free_per_month;
      lines.push({ label: 'Insertion fee', amount: toCents(per), note: free ? 'beyond ' + free + ' free listings/month' : 'no free allotment in this category', source: src(P.insertion_fee) });
    } else if (!C.insertion_fee_free && !C.insertion_fee_per_listing) {
      lines.push({ label: 'Insertion fee', amount: 0, note: P.insertion_fee.free_per_month + ' free listings/month, then ' + fmt(toCents(P.insertion_fee.per_listing)), source: src(P.insertion_fee) });
    }

    // optional surcharges — each its own line, only when checked
    for (const sId of (inp.surcharges || [])) {
      const s = (P.surcharges || []).find(x => x.id === sId);
      if (s) lines.push({ label: s.label + ' (' + pct(s.rate) + ')', amount: hu(orderTotal * s.rate), source: src(s) });
    }

    const feesTotal = lines.reduce((a, l) => a + l.amount, 0);
    return { lines, feesTotal, orderTotal, netProceeds: price + shipping - feesTotal };
  };
  function tierNote(tiers, amount) {
    const t = tiers.find(x => x.up_to !== undefined && amount <= toCents(x.up_to));
    return t ? ' (≤ ' + fmt(toCents(t.up_to)) + ' tier)' : '';
  }

  /* ===================== Etsy ===================== */
  calculators.etsy = function (P, inp) {
    const price = toCents(inp.price || 0), shipping = toCents(inp.shipping || 0), tax = toCents(inp.tax || 0);
    const lines = [];
    lines.push({ label: 'Listing fee', amount: toCents(P.listing_fee.fee), source: src(P.listing_fee) });
    const txnBase = price + shipping; // US: no sales tax in txn base
    lines.push({ label: 'Transaction fee ' + pct(P.transaction_fee.rate), amount: hu(txnBase * P.transaction_fee.rate), note: 'base: item + shipping', source: src(P.transaction_fee) });
    const pp = P.payment_processing;
    const procBase = price + shipping + tax;
    lines.push({ label: 'Payment processing ' + pct(pp.rate) + ' + ' + fmt(toCents(pp.fixed)), amount: hu(procBase * pp.rate) + toCents(pp.fixed), note: 'base: order total incl. tax', source: src(pp) });
    if (inp.offsiteAds) {
      const oa = P.offsite_ads;
      const rate = inp.offsiteAdsRate === '12' ? oa.tiers[1].rate : oa.tiers[0].rate;
      const raw = hu((price + shipping) * rate);
      const capped = Math.min(raw, toCents(oa.cap_per_order));
      lines.push({ label: 'Offsite Ads ' + pct(rate) + (capped < raw ? ' (capped at ' + fmt(toCents(oa.cap_per_order)) + '/sale)' : ''), amount: capped, source: src(oa) });
    }
    const feesTotal = lines.reduce((a, l) => a + l.amount, 0);
    const orderTotal = price + shipping + tax;
    return { lines, feesTotal, orderTotal, netProceeds: price + shipping - feesTotal };
  };

  /* ===================== Poshmark ===================== */
  calculators.poshmark = function (P, inp) {
    const price = toCents(inp.price || 0);
    const d = P.commission.flat_dual_tier;
    const lines = [];
    if (price < toCents(d.threshold)) {
      lines.push({ label: 'Commission — flat (sale < ' + fmt(toCents(d.threshold)) + ')', amount: toCents(d.below.fee), source: src(P.commission) });
    } else {
      lines.push({ label: 'Commission ' + pct(d.at_or_above.rate) + ' (sale ≥ ' + fmt(toCents(d.threshold)) + ')', amount: hu(price * d.at_or_above.rate), source: src(P.commission) });
    }
    const feesTotal = lines.reduce((a, l) => a + l.amount, 0);
    return { lines, feesTotal, orderTotal: price, netProceeds: price - feesTotal };
  };

  /* ===================== Mercari ===================== */
  calculators.mercari = function (P, inp) {
    const price = toCents(inp.price || 0), shipping = toCents(inp.shipping || 0);
    const base = price + shipping;
    const lines = [{ label: 'Selling fee ' + pct(P.selling_fee.rate) + ' (new 2025 structure)', amount: hu(base * P.selling_fee.rate), note: 'base: price + buyer-paid shipping', source: src(P.selling_fee) }];
    const buyerLines = [];
    if (P.buyer_protection_fee) {
      buyerLines.push({ label: 'Buyer protection fee ' + pct(P.buyer_protection_fee.rate) + ' — buyer side, not deducted from you', amount: hu(base * P.buyer_protection_fee.rate) });
    }
    const feesTotal = lines.reduce((a, l) => a + l.amount, 0);
    return { lines, feesTotal, orderTotal: base, netProceeds: base - feesTotal, buyerLines };
  };

  /* ===================== PayPal ===================== */
  calculators.paypal = function (P, inp) {
    const amount = toCents((inp.price || 0) + (inp.shipping || 0));
    const _f = P.fees.find(x => x.id === (inp.method || 'goods_services'));
    if (!_f) console.warn('[sfc] paypal: unknown fee id "' + (inp.method || 'goods_services') + '" — falling back to "' + P.fees[0].id + '"');
    const f = _f || P.fees[0];
    const lines = [{ label: f.label.split('(')[0].trim() + ' ' + pct(f.rate) + (f.fixed ? ' + ' + fmt(toCents(f.fixed)) : '') + ' — no hidden extras', amount: hu(amount * f.rate) + toCents(f.fixed || 0), source: src(f) }];
    if (inp.international) {
      const cb = P.cross_border_surcharge;
      lines.push({ label: 'Cross-border surcharge ' + pct(cb.rate), amount: hu(amount * cb.rate), source: src(cb) });
    }
    const feesTotal = lines.reduce((a, l) => a + l.amount, 0);
    return { lines, feesTotal, orderTotal: amount, netProceeds: amount - feesTotal };
  };

  /* ===================== Whatnot ===================== */
  // promo eligibility: commission-category slugs the high-value promo covers
  // (contract use cases: tcg/coins eligible, fashion NOT — WN-03 vs WN-04)
  const WN_PROMO_CATS = { tcg: 1, coins: 1 };
  calculators.whatnot = function (P, inp) {
    const price = toCents(inp.price || 0), shipping = toCents(inp.shipping || 0), tax = toCents(inp.tax || 0);
    const cat = inp.category || P.commission.default_category;
    const tierIdx = Math.max(0, P.commission.tier_axis.findIndex(t => t.id === (inp.tier || 'standard')));
    const rate = P.commission.categories[cat] ? P.commission.categories[cat][tierIdx] : P.commission.categories[P.commission.default_category][tierIdx];
    const lines = [];
    const promo = P.high_value_promo && P.high_value_promo.promo && WN_PROMO_CATS[cat] && price > toCents(P.high_value_promo.threshold);
    if (promo) {
      const th = toCents(P.high_value_promo.threshold);
      lines.push({ label: 'Commission ' + pct(rate) + ' on first ' + fmt(th) + ' — high-value promo', amount: hu(th * rate), note: 'promotional terms, limited-time: 0% on the portion above ' + fmt(th), source: src(P.high_value_promo) });
    } else {
      lines.push({ label: 'Commission ' + pct(rate) + ' (' + P.commission.tier_axis[tierIdx].label.split(' ')[0] + ' tier)', amount: hu(price * rate), note: 'base: GMV (item price only)', source: src(P.commission) });
    }
    const pp = P.payment_processing;
    const buyerTotal = price + shipping + tax;
    lines.push({ label: 'Payment processing ' + pct(pp.rate) + ' + ' + fmt(toCents(pp.fixed)), amount: hu(buyerTotal * pp.rate) + toCents(pp.fixed), note: 'base: buyer total (item + shipping + tax)', source: src(pp) });
    const feesTotal = lines.reduce((a, l) => a + l.amount, 0);
    return {
      lines, feesTotal, orderTotal: buyerTotal, netProceeds: price + shipping - feesTotal,
      baseNote: 'Dual base: commission on GMV (item price) · processing on buyer\'s total payment',
    };
  };

  /* ===================== StockX ===================== */
  calculators.stockx = function (P, inp) {
    const price = toCents(inp.price || 0);
    const lvl = (P.transaction_fee.levels.find(l => l.id === (inp.level || 'l1')) || P.transaction_fee.levels[0]);
    let txn = hu(price * lvl.rate);
    const minFee = toCents(P.minimum_seller_fee.fee);
    let minApplied = false;
    if (txn < minFee) { txn = minFee; minApplied = true; }
    const lines = [{ label: 'Transaction fee ' + pct(lvl.rate) + ' (' + lvl.label + ')' + (minApplied ? ' — minimum ' + fmt(minFee) + ' applied' : ''), amount: txn, source: src(P.transaction_fee) }];
    lines.push({ label: 'Payment processing ' + pct(P.payment_processing.rate), amount: hu(price * P.payment_processing.rate), source: src(P.payment_processing) });
    const flex = !!inp.flex;
    if (!flex) lines.push({ label: 'Shipping (US, seller-paid label)', amount: toCents(P.shipping_fee.fee), source: src(P.shipping_fee) });
    const feesTotal = lines.reduce((a, l) => a + l.amount, 0);
    return { lines, feesTotal, orderTotal: price, netProceeds: price - feesTotal };
  };

  /* ===================== Depop ===================== */
  calculators.depop = function (P, inp) {
    const m = P.markets[inp.market] ? inp.market : P.default_market;
    const M = P.markets[m];
    const price = toCents(inp.price || 0), shipping = toCents(inp.shipping || 0), tax = toCents(inp.tax || 0);
    const lines = [];
    const sf = M.selling_fee;
    if (sf.rate > 0) lines.push({ label: 'Selling fee ' + pct(sf.rate) + ' (' + m.toUpperCase() + ' market)', amount: hu((price + shipping) * sf.rate), source: src(sf) });
    else lines.push({ label: 'Marketplace commission (' + m.toUpperCase() + ') 0%', amount: 0, note: 'buyer-side marketplace fee affects close rate, not payout', source: src(sf) });
    const pp = M.payment_processing;
    lines.push({ label: 'Payment processing ' + pct(pp.rate) + ' + ' + fmt(toCents(pp.fixed)), amount: hu((price + shipping + tax) * pp.rate) + toCents(pp.fixed), source: src(pp) });
    const feesTotal = lines.reduce((a, l) => a + l.amount, 0);
    return { lines, feesTotal, orderTotal: price + shipping + tax, netProceeds: price + shipping - feesTotal, currency: M.currency };
  };

  /* ===================== TikTok Shop (R21e, feerate-db v2026.11.4) =====================
   * One referral fee covers ALL TikTok Shop seller fees except shipping and tax
   * (official definition) — there is no separate per-order payment processing fee,
   * so we never render one (structure纠偏 vs competitor calculators).
   * Base = customer payment incl. buyer-paid shipping (platform discounts / buyer
   * tax pass-through not modelled). Category forks (feerates category_overrides):
   *   most 6% · fine jewelry 5% · pre-owned 5% (+3% above $10k) · collectibles 6% (+3% above $10k)
   * New-seller promo: flat 3% for the first 30 days (optional toggle).
   * Refund administration fee (20% of referral fee, $5 cap) exists but only applies
   * to refunded SKUs — not modelled per sale (not_modelled contract). */
  const TTS_CATS = [
    { key: 'most', label: 'most categories', match: null },
    { key: 'jewelry', label: 'fine jewelry', match: 'Jewelry' },
    { key: 'pre_owned', label: 'Pre-Owned', match: 'Pre-Owned' },
    { key: 'collectibles', label: 'Collectibles', match: 'Collectibles' },
  ];
  function ttsOverride(R, catKey) {
    const c = TTS_CATS.find(x => x.key === catKey);
    if (!c || !c.match) return null;
    return R.category_overrides.find(o => String(o.match || '').startsWith(c.match)) || null;
  }
  calculators.tiktok_shop = function (P, inp) {
    const price = toCents(inp.price || 0), shipping = toCents(inp.shipping || 0);
    const base = price + shipping; // customer payment incl. buyer-paid shipping
    const R = P.referral_fee;
    const catKey = TTS_CATS.some(x => x.key === inp.category) ? inp.category : 'most';
    const cat = TTS_CATS.find(x => x.key === catKey);
    const o = ttsOverride(R, catKey);
    let rate, over = null, note = 'base: customer payment incl. buyer-paid shipping — one fee covers all TikTok Shop seller fees except shipping & tax (no separate processing fee)';
    if (inp.newSellerPromo && R.new_seller_promo) {
      rate = R.new_seller_promo.rate;
      note = 'new-seller promo: ' + pct(rate) + ' for your first ' + R.new_seller_promo.duration_days + ' days — ' + note;
    } else {
      rate = o ? o.rate : R.default_rate;
      over = (o && o.over_10k_rate !== undefined) ? o.over_10k_rate : null;
    }
    const tiers = over !== null ? [{ up_to: 10000, rate }, { rate: over }] : [{ rate }];
    const label = 'Commission ' + pct(rate)
      + (over !== null && base > toCents(10000) ? ' + ' + pct(over) + ' above ' + fmt(toCents(10000)) : '')
      + ' (' + cat.label + ')';
    const lines = [{ label, amount: tieredFeeCents(base, tiers), note, source: src(inp.newSellerPromo ? R.new_seller_promo : (o || R), 'TikTok Shop: referral fee (official)') }];
    const feesTotal = lines[0].amount;
    return { lines, feesTotal, orderTotal: base, netProceeds: base - feesTotal };
  };

  /* ===================== Grailed (R21e, feerate-db v2026.11.4) =====================
   * Two fee lines only: selling fee (9% at ≥$120, else 6% with a $1.99 minimum,
   * effective 2026-05-20) + payment processing (3 levels × domestic/international;
   * default stripe_onboarded 3.49% + $0.49 domestic). The $120 tier boundary is a
   * real cliff: $119 nets MORE than $120 (GR-05 hand-worked).
   * Commission base: listing price with Grailed Label (default), listing + buyer
   * shipping without. Processing base: full transaction incl. buyer shipping
   * (ASSUMPTION disclosed on page). No listing fee; free for buyers. */
  calculators.grailed = function (P, inp) {
    const price = toCents(inp.price || 0), shipping = toCents(inp.shipping || 0);
    const useLabel = inp.grailedLabel !== false; // default: using Grailed Label
    const saleBase = useLabel ? price : price + shipping;
    const txnBase = price + shipping;
    const lines = [];
    const tiers = P.seller_fee.tiers;
    const standard = tiers.find(t => t.id === 'standard') || tiers[0];
    const reduced = tiers.find(t => t.id === 'reduced') || tiers[1];
    const thM = String(standard.if || '').match(/>=\s*\$?([\d.]+)/);
    const th = toCents(thM ? thM[1] : 120);
    let comm;
    if (saleBase >= th) {
      comm = hu(saleBase * standard.rate);
      lines.push({ label: 'Selling fee ' + pct(standard.rate) + ' (sale ≥ ' + fmt(th) + ')', amount: comm, note: 'base: ' + (useLabel ? 'listing price (Grailed Label)' : 'listing price + buyer shipping (no Label)'), source: src(P.seller_fee) });
    } else {
      comm = hu(saleBase * reduced.rate);
      const minFee = reduced.minimum_fee !== undefined ? toCents(reduced.minimum_fee) : null;
      const minApplied = minFee !== null && comm < minFee;
      if (minApplied) comm = minFee;
      lines.push({ label: 'Selling fee ' + pct(reduced.rate) + ' (sale < ' + fmt(th) + ')' + (minApplied ? ' — ' + fmt(minFee) + ' minimum applied' : ''), amount: comm, note: 'base: ' + (useLabel ? 'listing price (Grailed Label)' : 'listing price + buyer shipping (no Label)'), source: src(P.seller_fee) });
    }
    const PP = P.payment_processing;
    const lvl = PP.levels.find(l => l.id === (inp.level || PP.default_level)) || PP.levels[0];
    const geo = inp.international ? lvl.international : lvl.domestic;
    lines.push({ label: 'Payment processing ' + pct(geo.rate) + ' + ' + fmt(toCents(geo.fixed)) + (inp.international ? ' — international buyer' : ''), amount: hu(txnBase * geo.rate) + toCents(geo.fixed), note: 'base: full transaction incl. buyer shipping — Grailed does not publish the exact base, this is the consistent reading (disclosed assumption)', source: src(PP) });
    const feesTotal = lines.reduce((a, l) => a + l.amount, 0);
    return { lines, feesTotal, orderTotal: txnBase, netProceeds: txnBase - feesTotal };
  };

/* ===================== eBay UK / eBay AU (R17b, feerate-db v2026.11.1) =====================
 * Same integer-cents math as the US calculator; regional differences:
 *  - ebay_uk: business sellers; per-order £0.30/£0.40 (£10 dual tier, same shape as US),
 *    plus a mandatory 0.35% regulatory operating fee on every order; category table is
 *    the full 48-row UK table (ex-VAT — VAT never mixed into base rates; optional
 *    vatOnFees toggle adds one 20% line on the fee subtotal). Trainers threshold tests
 *    the ITEM selling price (not order total).
 *  - ebay_au: Pro-plan matrix — FVF rate and fixed order fee both vary by plan
 *    (starter/basic/featured/anchor); per-item marginal tiers with a reduced rate on the
 *    portion above A$4,000. Published rates are GST-INCLUSIVE (no extra line).
 */
  const curFmt = (sym) => (c) => (c < 0 ? '-' + sym : sym) + (Math.abs(c) / 100).toFixed(2);

  calculators.ebay_uk = function (P, inp) {
    const gbp = curFmt('£');
    const price = toCents(inp.price || 0), shipping = toCents(inp.shipping || 0), tax = toCents(inp.tax || 0);
    const orderTotal = price + shipping + tax;
    const cat = P.categories[inp.category] ? inp.category : 'everything_else';
    const C = P.categories[cat];
    const lines = [];
    const S = src(C, P.name + ': fees for business sellers (official)');

    if (C.special_dual_tier) {
      const d = C.special_dual_tier;
      // UK trainers: threshold tests the ITEM selling price, per-order fee NOT waived
      const base = d.threshold_base === 'item_selling_price' ? price : orderTotal;
      const r = base >= toCents(d.threshold) ? d.at_or_above.rate : d.below.rate;
      lines.push({ label: 'Final value fee — ' + pct(r) + ' (' + C.label.split(' (')[0] + ', item price ' + (base >= toCents(d.threshold) ? '≥' : '<') + ' ' + gbp(toCents(d.threshold)) + ')', amount: hu(orderTotal * r), source: S });
    } else {
      const r = tierRate(C.fvf_tiers, orderTotal);
      lines.push({ label: 'Final value fee — ' + C.label.split(' (')[0] + ' ' + pct(r) + (C.fvf_tiers.length > 1 ? ' (marginal tiers)' : ''), amount: tieredFeeCents(orderTotal, C.fvf_tiers), source: S });
    }

    const po = P.per_order_fee;
    const perOrder = orderTotal <= toCents(po.tiers[0].up_to) ? po.tiers[0].fee : po.tiers[1].fee;
    lines.push({ label: 'Per-order fee (order ' + (orderTotal <= toCents(po.tiers[0].up_to) ? '≤' : '>') + ' ' + gbp(toCents(po.tiers[0].up_to)) + ')', amount: toCents(perOrder), source: src(po) });

    const rof = P.regulatory_operating_fee;
    lines.push({ label: 'Regulatory operating fee ' + pct(rof.rate), amount: hu(orderTotal * rof.rate), note: 'UK-specific, charged on every business sale', source: src(rof) });

    for (const sId of (inp.surcharges || [])) {
      const s = (P.surcharges || []).find(x => x.id === sId);
      if (s) lines.push({ label: s.label + ' (' + pct(s.rate) + ')', amount: hu(orderTotal * s.rate), source: src(s) });
    }

    let feesTotal = lines.reduce((a, l) => a + l.amount, 0);
    if (inp.vatOnFees) {
      const vatCents = hu(feesTotal * P.vat.rate);
      lines.push({ label: 'VAT on seller fees ' + pct(P.vat.rate) + ' (business, ex-VAT rates)', amount: vatCents, note: 'UK business fee rates are exclusive of VAT; reclaimable if VAT-registered', source: src(P.vat) });
      feesTotal += vatCents;
    }
    return { lines, feesTotal, orderTotal, netProceeds: price + shipping - feesTotal, currency: P.currency };
  };

  calculators.ebay_au = function (P, inp) {
    const aud = curFmt('A$');
    const price = toCents(inp.price || 0), shipping = toCents(inp.shipping || 0), tax = toCents(inp.tax || 0);
    const orderTotal = price + shipping + tax;
    const planId = P.plans.some(p => p.id === inp.plan) ? inp.plan : P.default_plan;
    const plan = P.plans.find(p => p.id === planId);
    const cat = P.categories[inp.category] ? inp.category : 'tier2';
    const C = P.categories[cat];
    const lines = [];

    if (C.fee !== undefined) { // flat-fee category (Services)
      lines.push({ label: C.label + ' — flat fee', amount: toCents(C.fee), source: src(C) });
    } else if (C.rate !== undefined) { // flat-rate category (NFT), all plans
      lines.push({ label: 'Final value fee — ' + C.label.split(' — ')[0] + ' ' + pct(C.rate), amount: hu(orderTotal * C.rate), note: 'all Pro plans', source: src(C) });
    } else {
      const rate = C.rates_by_plan[planId];
      const tiers = [{ up_to: C.over_threshold, rate }, { rate: plan.over_4000_rate }];
      lines.push({ label: 'Final value fee — ' + C.label.split(' — ')[0] + ' ' + pct(rate) + (orderTotal > toCents(C.over_threshold) ? ' then ' + pct(plan.over_4000_rate) + ' above ' + aud(toCents(C.over_threshold)) : '') + ' (' + plan.label + ')', amount: tieredFeeCents(orderTotal, tiers), note: 'GST-inclusive published rate; per-item marginal tiers', source: src(C) });
    }
    lines.push({ label: 'Fixed order fee (' + plan.label + ')', amount: toCents(plan.fixed_order_fee), source: src(plan) });

    for (const sId of (inp.surcharges || [])) {
      const s = (P.surcharges || []).find(x => x.id === sId);
      if (s) lines.push({ label: s.label + ' (' + pct(s.rate) + ')', amount: hu(orderTotal * s.rate), source: src(s) });
    }

    const feesTotal = lines.reduce((a, l) => a + l.amount, 0);
    return { lines, feesTotal, orderTotal, netProceeds: price + shipping - feesTotal, currency: P.currency };
  };

/* ===================== PayPal UK / PayPal AU (R17b) =====================
 * Same shape as the US paypal calculator; UK cross-border is two-band by
 * sender region (EEA +1.29% / other +1.99%), AU is a flat +1.00%.
 */
  calculators.paypal_uk = function (P, inp) {
    const gbp = curFmt('£');
    const amount = toCents((inp.price || 0) + (inp.shipping || 0));
    const _f = P.fees.find(x => x.id === (inp.method || 'goods_services')) || P.fees[0];
    const lines = [{ label: _f.label.split('(')[0].trim() + ' ' + pct(_f.rate) + (_f.fixed ? ' + ' + gbp(toCents(_f.fixed)) : '') + ' — UK domestic', amount: hu(amount * _f.rate) + toCents(_f.fixed || 0), source: src(_f) }];
    if (inp.international) {
      const cb = (P.cross_border_surcharge || []).find(x => x.id === (inp.senderRegion === 'eea' ? 'sender_eea' : 'sender_other'));
      if (cb) lines.push({ label: cb.label + ' ' + pct(cb.rate), amount: hu(amount * cb.rate), source: src(cb) });
    }
    const feesTotal = lines.reduce((a, l) => a + l.amount, 0);
    return { lines, feesTotal, orderTotal: amount, netProceeds: amount - feesTotal, currency: P.currency };
  };
  calculators.paypal_au = function (P, inp) {
    const aud = curFmt('A$');
    const amount = toCents((inp.price || 0) + (inp.shipping || 0));
    const _f = P.fees.find(x => x.id === (inp.method || 'goods_services')) || P.fees[0];
    const lines = [{ label: _f.label.split('(')[0].trim() + ' ' + pct(_f.rate) + (_f.fixed ? ' + ' + aud(toCents(_f.fixed)) : '') + ' — AU domestic', amount: hu(amount * _f.rate) + toCents(_f.fixed || 0), source: src(_f) }];
    if (inp.international) {
      const cb = (P.cross_border_surcharge || [])[0];
      if (cb) lines.push({ label: cb.label + ' ' + pct(cb.rate), amount: hu(amount * cb.rate), source: src(cb) });
    }
    const feesTotal = lines.reduce((a, l) => a + l.amount, 0);
    return { lines, feesTotal, orderTotal: amount, netProceeds: amount - feesTotal, currency: P.currency };
  };

/* ===================== Etsy UK (R20b, feerate-db v2026.11.1) =====================
 * Same integer-pence math as the US etsy calculator; UK differences:
 *  - payment processing 4% + £0.20 (base incl. postage + applicable tax)
 *  - mandatory Regulatory Operating fee 0.48% on item + postage + gift wrap
 *  - fixed fees are USD-denominated (listing $0.20, Offsite Ads $10k thresholds /
 *    $100 cap) — converted at market FX; engine shows 1:1 GBP estimate + disclosure
 *  - VAT 20% on seller fees ONLY when no UK VAT ID on file — optional toggle line,
 *    never mixed into base rates (decision #15); statutory rate anchored to gov.uk
 *  - optional 2.5% currency-conversion line (listing currency ≠ bank currency)
 */
  calculators.etsy_uk = function (P, inp) {
    const gbp = curFmt('£');
    const price = toCents(inp.price || 0), shipping = toCents(inp.shipping || 0), tax = toCents(inp.tax || 0);
    const lines = [];
    lines.push({ label: 'Listing fee', amount: toCents(P.listing_fee.fee), note: '$0.20 USD charged, converted to GBP at market rate — 20p shown as estimate', source: src(P.listing_fee) });
    const txnBase = price + shipping; // item + postage + gift wrap; excludes Etsy-collected buyer tax
    lines.push({ label: 'Transaction fee ' + pct(P.transaction_fee.rate), amount: hu(txnBase * P.transaction_fee.rate), note: 'base: item + postage + gift wrap', source: src(P.transaction_fee) });
    const pp = P.payment_processing;
    const procBase = price + shipping + tax;
    lines.push({ label: 'Payment processing ' + pct(pp.rate) + ' + ' + gbp(toCents(pp.fixed)), amount: hu(procBase * pp.rate) + toCents(pp.fixed), note: 'base: order total incl. postage + applicable tax', source: src(pp) });
    const rof = P.regulatory_operating_fee;
    lines.push({ label: 'Regulatory operating fee ' + pct(rof.rate), amount: hu(txnBase * rof.rate), note: 'UK-specific, charged on every order; subject to VAT', source: src(rof) });
    if (inp.offsiteAds) {
      const oa = P.offsite_ads;
      const rate = inp.offsiteAdsRate === '12' ? oa.tiers[1].rate : oa.tiers[0].rate;
      const raw = hu(txnBase * rate);
      const capped = Math.min(raw, toCents(oa.cap_per_order));
      lines.push({ label: 'Offsite Ads ' + pct(rate) + (capped < raw ? ' (capped at $100 USD/order)' : ''), amount: capped, note: 'USD-denominated fee ($10k/365d thresholds, $100 cap) — GBP shown as 1:1 estimate, actual varies with FX', source: src(oa) });
    }
    if (inp.currencyConversion) {
      const cc = P.currency_conversion;
      lines.push({ label: 'Currency conversion ' + pct(cc.rate), amount: hu((price + shipping) * cc.rate), note: 'listing currency ≠ payment bank currency', source: src(cc) });
    }
    let feesTotal = lines.reduce((a, l) => a + l.amount, 0);
    if (inp.vatOnFees) {
      const vatCents = hu(feesTotal * P.vat.rate);
      lines.push({ label: 'VAT on seller fees ' + pct(P.vat.rate), amount: vatCents, note: 'applies when no UK VAT ID on file; VAT-registered sellers are not charged (invoice only)', source: src(P.vat) });
      feesTotal += vatCents;
    }
    return { lines, feesTotal, orderTotal: price + shipping + tax, netProceeds: price + shipping - feesTotal, currency: P.currency };
  };

/* ===================== Shopify (store-platform reference, R14a) =====================
 * Three dimensions: plan (basic/grow/advanced) x billing (monthly/yearly)
 * x gateway (shopify_payments | third_party). Not a marketplace — no commission.
 * Subscription is amortized: monthly fee / orders per month (default 30, user-set).
 * Card fee base = full transaction incl. shipping & tax (Shopify Payments US online). */
  calculators.shopify = function (P, inp) {
    const price = toCents(inp.price || 0), shipping = toCents(inp.shipping || 0), tax = toCents(inp.tax || 0);
    const plan = P.subscription.plans.find(p => p.id === (inp.plan || 'basic')) || P.subscription.plans[0];
    const billing = inp.billing === 'yearly' ? 'yearly' : 'monthly';
    const gateway = inp.gateway === 'third_party' ? 'third_party' : 'shopify_payments';
    const ordersPerMonth = Math.max(1, Number(inp.ordersPerMonth) || 30);
    const base = price + shipping + tax;
    const lines = [];
    const monthlyFee = billing === 'yearly' ? plan.yearly_monthly_equivalent : plan.monthly_fee;
    lines.push({
      label: 'Subscription ' + plan.label + ' ' + fmt(toCents(monthlyFee)) + '/mo ÷ ' + ordersPerMonth + ' orders',
      amount: hu(toCents(monthlyFee) / ordersPerMonth),
      note: billing === 'yearly' ? 'yearly plan, monthly-equivalent, amortized per order' : 'monthly billing, amortized per order',
      source: src(plan)
    });
    if (gateway === 'shopify_payments') {
      lines.push({ label: 'Shopify Payments ' + pct(plan.card_rate) + ' + ' + fmt(toCents(plan.card_fixed)), amount: hu(base * plan.card_rate) + toCents(plan.card_fixed), note: 'US online card rate; base: full transaction incl. shipping & tax', source: src(plan) });
    } else {
      lines.push({ label: 'Third-party gateway fee +' + pct(plan.third_party_surcharge), amount: hu(base * plan.third_party_surcharge), note: P.third_party_gateway.semantics, source: src(P.third_party_gateway) });
      const rp = P.third_party_gateway.reference_processor;
      lines.push({ label: 'Reference processor (' + rp.label + ') ' + pct(rp.rate) + ' + ' + fmt(toCents(rp.fixed)), amount: hu(base * rp.rate) + toCents(rp.fixed), note: rp.note + ' — paid to the processor, not Shopify', source: src(rp) });
    }
    const feesTotal = lines.reduce((a, l) => a + l.amount, 0);
    return { lines, feesTotal, orderTotal: base, netProceeds: price + shipping - feesTotal };
  };

  /* ===================== BigCommerce (store-platform reference, R14a) =====================
 * plan (core/growth) x billing (monthly/yearly); with embedded payments the
 * platform surcharge is $0 (processing charged by the provider); with open
 * (non-embedded) providers BigCommerce charges a per-plan GMV surcharge. */
  calculators.bigcommerce = function (P, inp) {
    const price = toCents(inp.price || 0), shipping = toCents(inp.shipping || 0), tax = toCents(inp.tax || 0);
    const plan = P.subscription.plans.find(p => p.id === (inp.plan || 'core')) || P.subscription.plans[0];
    const billing = inp.billing === 'yearly' ? 'yearly' : 'monthly';
    const ordersPerMonth = Math.max(1, Number(inp.ordersPerMonth) || 30);
    const base = price + shipping + tax;
    const lines = [];
    const monthlyFee = billing === 'yearly' ? plan.yearly_monthly_equivalent : plan.monthly_fee;
    lines.push({
      label: 'Subscription ' + plan.label + ' ' + fmt(toCents(monthlyFee)) + '/mo ÷ ' + ordersPerMonth + ' orders',
      amount: hu(toCents(monthlyFee) / ordersPerMonth),
      note: billing === 'yearly' ? 'annual billing, monthly-equivalent, amortized per order' : 'monthly billing, amortized per order',
      source: src(plan)
    });
    if (inp.gateway === 'third_party') {
      lines.push({ label: 'Open-provider surcharge ' + pct(plan.third_party_surcharge), amount: hu(base * plan.third_party_surcharge), note: P.third_party_gateway.semantics, source: src(P.third_party_gateway) });
    } else {
      lines.push({ label: 'Embedded payments platform fee ' + fmt(0), amount: 0, note: P.builtin_payments.note, source: src(P.builtin_payments) });
    }
    const feesTotal = lines.reduce((a, l) => a + l.amount, 0);
    return { lines, feesTotal, orderTotal: base, netProceeds: price + shipping - feesTotal };
  };

  /* ===================== Your own store — compare row 9 wrapper (R14c) =====================
   * Delegates fee lines to calculators.shopify (plan×billing×gateway, feerate-db v2026.10.3)
   * and adds the break-even order count from the hub formula
   * (moyin-bridge-outline §1.3, generalized to the selected eBay category):
   *   diff/order = eBay fee/order − Shopify Payments card fee/order
   *   N = ceil(plan monthly fee ÷ diff) ; orders/mo < N → row sinks to bottom + hint */
  function ownStore(FEES, inp) {
    const P = FEES.platforms.shopify;
    if (!P) throw new Error('ownStore: platforms.shopify missing (needs feerate-db v2026.10.3+)');
    const billing = inp.billing === 'annual' ? 'yearly' : 'monthly';
    const orders = Math.max(1, Math.round(inp.orders || 30));
    const r = calculators.shopify(P, {
      price: inp.price || 0, shipping: inp.shipping || 0,
      plan: 'basic', billing: billing, gateway: 'shopify_payments', ordersPerMonth: orders,
    });
    const plan = P.subscription.plans.find(p => p.id === 'basic') || P.subscription.plans[0];
    const monthlyCents = toCents(billing === 'yearly' ? plan.yearly_monthly_equivalent : plan.monthly_fee);
    // Shopify Payments card line (gateway=shopify_payments ⇒ lines[1])
    const cardCents = r.lines[1].amount;
    let breakevenOrders = null, diffPerOrder = 0;
    try {
      const eb = calculators.ebay(FEES.platforms.ebay, { price: inp.price || 0, shipping: inp.shipping || 0, category: inp.ebayCategory });
      diffPerOrder = eb.feesTotal - cardCents;
      if (diffPerOrder > 0) breakevenOrders = Math.ceil(monthlyCents / diffPerOrder);
    } catch (e) { /* eBay rates unavailable — skip break-even */ }
    return Object.assign(r, {
      breakevenOrders, diffPerOrderCents: diffPerOrder,
      belowBreakeven: breakevenOrders !== null && orders < breakevenOrders,
      baseNote: 'Your own store: shipping is self-arranged — carrier label cost is not modeled here.',
    });
  }

  /* ===================== Amazon FBA (feerate-db v2026.11.5 · /amazon-fba-fee-calculator/) =====================
   * Per-order FBA seller cost stack, US standard size (≤ 20 lb), integer-cents half-up per line:
   *   referral fee      — category fork (most 15% / consumer electronics 8% / jewelry 20%),
   *                       base = total sales price (item + seller-charged shipping; Amazon-collected
   *                       tax excluded), $0.30 per item minimum × units
   *   fulfillment fee   — per-unit weight bands: ≤ 1 lb $3.06 · 1–2 lb $3.39 · > 2 lb $3.67
   *                       + $0.34 per lb above the first 2 lb
   *   inbound placement — $0.29 per unit standard size (AMP single-location plans pay $0, not modelled)
   *   monthly storage   — optional estimate: $/cu ft season rate (Jan–Sep vs Oct–Dec) × storageCuFt
   * net_proceeds = item price + seller-charged shipping − seller fees. Weight > 20 lb throws:
   * oversize fulfillment tiers are recorded as not_modelled in feerates (official rate card only). */
  calculators.amazon_fba = function (P, inp) {
    const price = toCents(inp.price || 0), shipping = toCents(inp.shipping || 0);
    const units = Math.max(1, Math.round(Number(inp.units) || 1));
    const saleBase = price + shipping; // referral base: item + seller-charged shipping (Amazon tax pass-through excluded)
    const lines = [];

    const catKey = P.referral_fee.categories[inp.category] ? inp.category : 'most';
    const cat = P.referral_fee.categories[catKey];
    const rawRef = hu(saleBase * cat.rate);
    const minEach = toCents(P.referral_fee.minimum_fee);
    const minRef = minEach * units;
    lines.push({
      label: 'Referral fee — ' + cat.label + ' ' + pct(cat.rate) + (rawRef < minRef ? ' — ' + fmt(minEach) + '/item minimum' + (units > 1 ? ' × ' + units : '') + ' applied' : ''),
      amount: Math.max(rawRef, minRef),
      note: 'base: total sales price (item + seller-charged shipping; Amazon-collected sales tax excluded)',
      source: src(cat, 'Amazon: selling on Amazon fee schedule (official)')
    });

    const w = Number(inp.weightLb) > 0 ? Number(inp.weightLb) : 1;
    if (w > 20) throw new Error('amazon_fba: ' + w + ' lb exceeds the modelled standard-size ceiling (20 lb) — oversize fulfillment tiers are not modelled (feerates not_modelled)');
    const T = P.fulfillment_fee.tiers;
    const t = T.find(x => x.up_to_lb !== undefined && w <= x.up_to_lb) || T[T.length - 1];
    const fulfillUnit = toCents(t.fee) + (t.per_lb_above !== undefined ? hu(Math.max(0, w - t.per_lb_above) * t.per_lb_fee * 100) : 0);
    lines.push({
      label: 'FBA fulfillment fee ' + fmt(fulfillUnit) + (units > 1 ? ' × ' + units : '') + ' (' + t.label + ')',
      amount: fulfillUnit * units,
      note: 'base: per unit, US standard size — pick/pack/ship',
      source: src(P.fulfillment_fee, 'Amazon: FBA features and fees (official)')
    });

    const place = P.inbound_placement_fee.tiers.find(x => x.id === 'standard') || P.inbound_placement_fee.tiers[0];
    lines.push({
      label: 'Inbound placement service fee ' + fmt(toCents(place.fee)) + (units > 1 ? ' × ' + units : ''),
      amount: toCents(place.fee) * units,
      note: 'per unit, standard size — $0 when a single-location AMP-eligible inbound plan is used',
      source: src(P.inbound_placement_fee, 'Amazon: FBA inbound placement service fee (official)')
    });

    if (Number(inp.storageCuFt) > 0) {
      const season = inp.storageSeason === 'oct_dec' ? 'october_december' : 'january_september';
      const rate = P.monthly_storage_fee.standard_size[season];
      lines.push({
        label: 'Monthly storage ' + fmt(toCents(rate)) + '/cu ft × ' + Number(inp.storageCuFt) + ' cu ft (standard, ' + (season === 'october_december' ? 'Oct–Dec' : 'Jan–Sep') + ')',
        amount: hu(Number(inp.storageCuFt) * rate * 100),
        note: 'monthly inventory storage estimate — billed monthly by cubic foot',
        source: src(P.monthly_storage_fee, 'Amazon: monthly inventory storage fee (official)')
      });
    }

    const feesTotal = lines.reduce((a, l) => a + l.amount, 0);
    return { lines, feesTotal, orderTotal: saleBase, netProceeds: saleBase - feesTotal };
  };

  /* ===================== GOAT (feerate-db v2026.11.5 · /goat-fee-calculator/) =====================
   * Two-category seller commission (sneakers 9% / apparel & accessories 25%) on the
   * item price, plus payment processing 2.9% + $0.30, also on the item price. Both
   * lines integer-cents, half-up per fee line (contract §3.2口径). Authentication
   * shipping (seller-paid label to GOAT) is a logistics cost, not a fee line — same
   * treatment as Grailed Label. */
  calculators.goat = function (P, inp) {
    const price = toCents(inp.price || 0);
    const cat = P.commission.categories[inp.category] ? inp.category : 'sneakers';
    const C = P.commission.categories[cat];
    const lines = [];
    lines.push({ label: 'Seller commission ' + pct(C.rate) + ' (' + C.label + ')', amount: hu(price * C.rate), note: 'base: item price', source: src(P.commission, 'GOAT: seller fees (official)') });
    const pp = P.payment_processing;
    lines.push({ label: 'Payment processing ' + pct(pp.rate) + ' + ' + fmt(toCents(pp.fixed)), amount: hu(price * pp.rate) + toCents(pp.fixed), note: 'base: item price', source: src(pp) });
    const feesTotal = lines.reduce((a, l) => a + l.amount, 0);
    return { lines, feesTotal, orderTotal: price, netProceeds: price - feesTotal };
  };

  /* ===================== public API ===================== */
  function calc(platform, FEES, inputs) {
    // hyphenated aliases (e.g. 'amazon-fba') resolve to the underscore platform key
    const P = FEES.platforms[platform] || FEES.platforms[String(platform).replace(/-/g, '_')];
    if (!P) throw new Error('unknown platform: ' + platform);
    const r = calculators[platform](P, inputs || {});
    r.fmt = { fees: fmt(r.feesTotal), net: fmt(r.netProceeds), total: fmt(r.orderTotal) };
    return r;
  }

  return { calc, calculators, ownStore, toCents, fmt, pct, tierRate, tieredFeeCents, ebayCatDisplay };
});
