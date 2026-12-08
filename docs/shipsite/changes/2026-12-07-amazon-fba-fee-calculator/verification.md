# Verification — 新增 Amazon FBA Fee Calculator 专页 (strat-2026-12-07-935870aa)

- **Change:** 新增 Amazon FBA Fee Calculator 专页 `/amazon-fba-fee-calculator/`（strat-2026-12-07-935870aa · tool_variant · 垂直长尾词 `amazon fba fee calculator`，月量 1500 / 难度 40，现有页均不服务该词）
- **Review task:** task_b52b8df1835042ad97ff — 验证上线证据并写 verification artifact
- **Reviewed snapshot:** pinned base `7dc6b29b9536`（branch `shipsite/change-chg-75d384f7876545979112-v1`；owner log 记录的已集成任务补丁：`18c078b0b04b` — FBA 专页任务（3 files / 11 edits；分支 `shipsite/task-45979112-4fb2b140-a1`，集成为 `983b8af63326`）与 `889c423d4275` — 相邻费用计算器页 FBA 内链（4 files / 4 edits；分支 `shipsite/task-45979112-4dcdb051-a1`，集成为本 pinned base）。以下证据全部直接读取自本快照。）
- **Reviewer:** Houyi (quality agent), run #1
- **Method:** static verification of the supplied repository snapshot only. `npm run build` 与 `npm test` 属 runtime/CI required checks（经 `shipsite-check` 记录）——本文件从不 self-report 其结果；只记录静态证据，以及每项 check 在该快照上的静态预期结果。模板与口径同 `docs/shipsite/changes/2026-12-02-ebay-fee-calculator/verification.md`。

## Verdict

strat-2026-12-07-935870aa 的验收要点在新页自身逐项验证通过：新页上线（路由 + build 闸门 + sitemap/llms 收录）、标题与内容服务关键词、FBA 费用计算器、FAQ、对相邻计算器的出链互链、转化路径与免费无付费墙——静态证据见下。但**「构建 & QA 全绿」被两项 findings 阻塞**：F-1（`tests/r24.test.mjs` 三处路由计数 pin 未随第 34 条路由 deliberate 重立）与 F-2（`tests/r25.test.mjs` 的 llms 冻结基线 26 条 + sitemap 33 条 pin 过期）——`npm test` 静态预期红（6 个命名失败）。另有 F-3（条件性，超出本审查 readable globs）：入链补丁触及的相邻页若含 r25f 精确计数页（尤其 `/etsy-fee-calculator/` 恰好处于 R22b 预算 10 的上限）会波及 build/test，需以运行时记录确认。F-1/F-2 按 owner sign-off deliberate 重立基线、且两项 required checks 在运行时记录为绿之前，本 change 不算 verified-complete。

## Required checks (runtime CI — authoritative record)

两项 check 均由 runtime/CI 执行并记录（任务 required check：`shipsite-check`）；下表只写本审查的静态预期。

| Check | Static expectation from this review |
| --- | --- |
| repository CI: `npm run build` | 静态无 build 闸门违规：strat gate（页体存在 + `platforms.amazon_fba` 命名空间）、amznInject（8 个 `<!--AMZN:*>` marker 与全部 `{{A.*}}` token 均可解析）、R24d G-1（`amznLead` 恰好一条、紧随 H1）、R25b coverage（FBA 已入 `Other marketplaces` 组）、version lock（v2026.11.5，与 r25e pin 一致）、R22b link budget（本页恰 10/10）——**预期绿**；唯一条件性风险为 F-3（若 `/etsy-fee-calculator/` 被加链则 R22b 闸门硬失败）。`validate-feerates.mjs` 与 feerates JSON 本体不在 readable globs，以运行时为准。 |
| repository CI: `npm test` | **预期失败 6 项 — F-1（r24：FAQ 总数 29→30、sitemap 33→34、T-2 backdated 32→33）+ F-2（r25：llms 条目 26→27 及序列、条目标题比对、coverage 计数 33→34）**；其余全部套件（engine、fba-engine、r20、r21、r25e、paypal-geo、r25f 既有 pin、r24/r25 其余用例）静态预期绿。 |

## Criterion-by-criterion verification

### 1. `/amazon-fba-fee-calculator/` 上线 — PASS (static)

- Route（`scripts/build.mjs` routes 数组）：`{ r: '/amazon-fba-fee-calculator/', body: 'amazon-fba-fee-calculator.html', title: 'Amazon FBA Fee Calculator – Referral, Storage & Fulfillment Fees', calc: true, wa: true, crumb: ['Tools', 'Amazon FBA Fee Calculator'], lm0: '2026-12-07' }`。`calc: true` → 构建产物 `dist/amazon-fba-fee-calculator/index.html` 与所有计算器页同一 bundle：内联 `window.__FEES__` + `engine.js` + `calculator.js`（本页无 `[data-calculator]` 根，泛型流 inert——build 注释与 `src/js/amazon-fba.js` 头注明确该双轨设计），且 `scripts(r)` 仅对本路由注入专页 bootstrap `amazon-fba.js`（copyAsset 列表含之）。
- strat gate（与 R20d/R21e gate 同形）：build 先读页体，`platforms.amazon_fba` 缺失即 `BUILD FAIL`。引擎分支 `calculators.amazon_fba` 在 `src/js/engine.js` 内；`tests/fba-engine.test.mjs` 首个断言即 pin `amazon_fba namespace present in feerates JSON`。
- 数据驱动渲染：`amznInject` 解析页内 8 个 marker（CATOPTS/TIEROPTS/DEFAULTROWS/NET/CATS/FUL/STORAGE/COMPARE）与全部 `{{A.*}}` token（mostRate/rateLow/rateHigh/minFee/fulFrom/ipFrom/stJan/stOct/stOvrJan/stOvrOct/sto3Jan/sto3Q4/stoRatio/ex50Fees/ex50Keep/ebay50/etsy50/srcUrl）——逐一核对均在 build 的 tok/marker 表内；未知 marker/token = BUILD FAIL。页面默认行由真实引擎按 AMZN_DEMO（$50）实算渲染 → 页面与工具不可漂移。
- 收录：sitemap 由同一 routes 数组生成（URL 必含）；llms.txt 的 LLMS_GROUPS `Other marketplaces` 组含 `/amazon-fba-fee-calculator/`（R25b coverage 闸门因入组而通过）；首构建 lastmod 由 `lm0: '2026-12-07'` 决定式 stamp（`scripts/.lastmod.json` gitignored，语义同 r24 T-2 所测）。
- HTTP 200 是 serving 属性，由运行时部署检查确认。

### 2. 标题与内容服务关键词「amazon fba fee calculator」— PASS

- H1 `Amazon FBA Fee Calculator` 为精确 head-term 匹配；`<title>` 以其开头。
- R24d G-1 lead-answer：`amznLead(AF)` 由 feerates + 真实引擎生成（15% most、$0.30 minimum、fulfillment/storage/inbound 起点、$50 例 all-in/keep、verified 日期），注入后紧随 H1——build 闸门强制恰好一条，r24 对应逐页断言静态预期通过。
- 变体自然覆盖、非堆砌：hero-sub 与 `aria-label="Amazon FBA fee calculator"`、FAQ `Is this Amazon FBA fee calculator free?`、正文工具指称等。
- 大纲逐项落地：referral ~15% 按类目（H2 `Per-category referral fees: mostly ~15%, with real exceptions` + `<!--AMZN:CATS-->` 全类目表 + 最低费注）、月仓储费（storage H2 + `<!--AMZN:STORAGE-->` 双日历表 + Q4 worked example sto3Jan/sto3Q4/stoRatio）、入仓/配送费（fulfillment H2 + `<!--AMZN:FUL-->` 重量带表 + inbound placement 行/split 豁免）、eBay/Etsy 对比（结果卡 live 对比 + `<!--AMZN:COMPARE-->` $50/$100 表 + H2 vs 段 + FAQ 对比问答）。
- 深度：四费 stack 表、类目 fork 与最低费两个「泛用计算器抄错点」、weight→tier 自动选档、明确不建模清单（长期仓储附加/移除/退货处理/广告）+ Methodology/Changelog——非模板薄页。

### 3. 含 FBA 费用计算器（交互 + 费率口径一致）— PASS (static)

- 输入契约：`data-fba-calculator="amazon_fba"` 根 + `data-in`（price / shipping / category / weightLb / sizeTier / volumeCuFt / unitsPerMonth / storageType）+ `data-check`（split-shipment / peak-season）——FBA 特有输入在泛型 data-in 契约之外，由专页 bootstrap 接管。
- `src/js/amazon-fba.js`：`FeeEngine.calc('amazon_fba', window.__FEES__, inputs)`；`sfcRenderFeeLines` 渲染明细行；`data-lastResult` + sfcHistory 的保存/导出 CSV/清除（仅 localStorage，零网络）；120ms debounce 后首次真实渲染触发 `calc_completed`（calculator=amazon_fba）；eBay/Etsy 同价 live 对比 + `data-cmp-note` 双向解释（FBA 数已含履约，eBay 单还需面单）。
- 费率口径：整数分、逐行 half-up 再求和；referral 基数 = 售价 + 卖家收运费（不含税）、$0.30 per-item minimum、marginal fork（如 8% 至 $100 再 15%）、weight 自动选档 + 超最大档每磅向上取整、storage 双日历按月销量摊销、inbound band + split 豁免——与 `tests/fba-engine.test.mjs` FB-01…FB-13 手算 pin + structural source 断言一一对应（feerates JSON 本体不在本审查 readable globs，数值级以该套件与 CI `validate-feerates.mjs` 为准）。

### 4. 含 FAQ — PASS

- `<h2>FAQ</h2><section class="faq">` 共 7 个 `<details>`：每次销售收多少 / 什么是 referral fee / 月仓储多少 / 是否含支付处理 / FBA 是否比 eBay·Etsy 便宜 / 是否免费 / 费率是否为 2026 当前值。
- FAQPage JSON-LD 由 build `faqLd()` 从渲染后 markup 抽取；`amznInject` 在 LD 抽取之前完成 `{{A.*}}` 解析 → schema 与页面数字同源，不可漂移。

### 5. 与站内相邻计算器互链 — 出链 PASS (static)；入链以集成记录 + 运行时为准（F-3）

- 出链（本审查可读、逐一核对）：`/ebay-fee-calculator/`、`/etsy-fee-calculator/`（对比表行 + Related fee calculators 段双落点）、`/ebay-profit-calculator/`、`/shopify-fee-calculator/`、`/paypal-fee-calculator/`（Related 段）、`/compare/`（两处 CTA + vs 段）、`/ebay-fees-vs-shopify/`、`/methodology/`、`/changelog/` 及面包屑 `/`——去重恰 10 个，本页 R22b 预算 10/10（RELATED 卡对本页无注入，无重复槽风险）。
- 入链：由已集成补丁 `889c423d4275`（4 files / 4 edits）承载；被触及的 `src/pages` 相邻页不在本任务 readable globs（仅 FBA 页、engine、amazon-fba.js、tests/**、build.mjs、2026-12-02 verification 可读）→ 本审查静态不可复核，以运行时构建产物与 `shipsite-check` 记录为准；敏感面见 F-3。
- 转化路径（大纲）：工具即时出结果（默认行 + debounce 实时重算）→ 相关费用计算器内链（Related 段 + /compare/ CTA）→ 提示保存/对比（`Save & compare this calculation` 面板 + 尾部 `Save this calculation to history, then run the item through the eBay and Etsy calculators`）✓。
- 免费无付费墙时刻：hero-sub `Free, no account, everything computed in your browser` + FAQ 免费问答 + 全页无 paywall/注册门槛 ✓。

## Findings

### F-1 (blocker): `tests/r24.test.mjs` 三处路由计数 pin 未随第 34 条路由 deliberate 重立

- **G-1 FAQ 页总数**：`assert.equal(faq, 29)` → 新状态为 **30**（既有 29 + 本页；逐页断言全部通过——本页 lead-answer 位置由 build 闸门保证；失败仅发生在总数 pin：`expected 29 FAQ pages, found 30`）。
- **⑹ sitemap 总数**：`assert.equal(sm.match(/<url>/g).length, 33)` → 实际 **34**（32 主路由 + 2 UKAU）。
- **T-2 双构建 lastmod**：`assert.equal(sm4.match(/<lastmod>2026-01-01<\/lastmod>/g).length, 32)` → 实际 **33**（34 条路由中仅被编辑的 grailed 跳日期；测试机制本身工作正常，纯计数基线过期）。
- **原因**：与 2026-12-02 F-1 同类——change 改变了页面/路由现实，而冻结 pin 未 deliberate 跟进。
- **修复选项（按优先序）**：1) owner sign-off 下把三个 pin deliberate 重立为 30 / 34 / 33，并加注释指向 strat-2026-12-07-935870aa；2) 若第 34 条路由不应存在则回滚路由——但这直接违背本 change 验收，不成立。绝不静默改 pin。注意 tests/** 不在本任务 writable claims 内，修复属后续任务。

### F-2 (blocker): `tests/r25.test.mjs` llms 冻结基线（26 条）与 sitemap 33 pin 过期

- **entry set + order**：生成 llms.txt 现为 **27** 条（FBA 行在 `Other marketplaces` 组），`assert.equal(entries.length, 26)` 与基线序列 deepEqual 双双失败。
- **entry titles unchanged vs baseline**：FBA 条目在基线映射中无对应 → `baseTitle.get(...)` 为 undefined，标题比对失败。
- **coverage == sitemap minus exclusions**：循环部分通过（FBA 已入组、排除页未入组），最终 `assert.equal(sm.length, 33)` 失败（实际 **34**）。
- **原因**：R25b coverage 闸门正确强制新路由入组（否则 build FAIL，见 probe 1 语义），但冻结基线 fixture（`tests/fixtures/llms-r24d-baseline.txt`）与 26/33 计数 pin 未 deliberate 跟进。
- **修复选项**：owner sign-off 下把基线 fixture deliberate 扩展为 27 条（FBA 行按生成口径加入 `Other marketplaces`，fixture 头注注明重立日期与 strat 号），并把 26/33 两个 pin 重立为 27/34。回滚 llms 收录不可行——R25b 闸门会 BUILD FAIL。

### F-3 (conditional — 超出本审查 readable globs，需运行时记录确认): 相邻页入链的精确计数敏感面

- 入链补丁 `889c423d4275` 触及的 4 个文件不可读。两类已知敏感点，若命中即波及 build/test：
  1. `tests/r25f.test.mjs` `R25f G2` 对 `/etsy-fee-calculator/`（pin 10）、`/poshmark-/`（8）、`/mercari-/`（8）、`/paypal-/`（9）逐页 pin 去重内链**精确数**——四页中任何一页被加 FBA 链即 pin 失败。
  2. R22b build 闸门：`/etsy-fee-calculator/` 的预算恰为 10（r25f pin 10 == 闸门上限，且无 LINK_LIMIT_OVERRIDES 条目）——若该页被加链，`npm run build` 在 link gate **硬失败**，后果重于测试红。
- **确认途径**：运行时 build/test 记录。若触发：或把入链放到预算有余的相邻页（`/ebay-fee-calculator/` 现有 12 上限、headroom），或按模板规则在 owner sign-off 下 deliberate 调整 r25f pin 或 LINK_LIMIT_OVERRIDES——绝不静默。

## Regression sweep of existing pages & calculators

- 引擎既有分支（ebay/etsy/poshmark/mercari/paypal/whatnot/stockx/depop/ebay_uk/ebay_au/etsy_uk/paypal_uk/paypal_au/shopify/bigcommerce/tiktok_shop/grailed）零改动；`amazon_fba` 为纯新增分支，仅复用共享 `tieredFeeCents/tierRate/src`。
- 数据级套件（engine、r20、r21、r25e、paypal-geo）与本 change 无交集——静态预期绿。
- r25f 的 G1/G3/G4、词数带与数字 pin 与本 change 无交集；唯 G2 受 F-3 条件性影响。
- 2026-12-02 F-1（r24 depth-number pin `$15.63` / `$1,032.15`）：当前 `build.mjs` 的 LINK_LIMIT_OVERRIDES 注释（`/ebay-fee-calculator/` caps at 12, only +1 used）表明 R24c depth backfill 已按当时修复选项 1 落地 → 该 pin 静态预期已修复；页面本体不在 readable globs，以运行时记录确认。
- hub 与其他页面对本 change 的暴露面：仅 F-3 所列入链文件；build 侧 R25b coverage 闸门已因 FBA 入组而满足。

## Minor observations (non-blocking)

- FBA 页自身 R22b 内链恰 10/10 满预算——本页未来任何正文加链都需预算决定（override 或置换），与 `/ebay-fee-calculator/` 当年处境相同。
- `data/feerates.v2026.11.5.json` 不在本任务 readable globs：本文件不断言具体费率数字，数值级验证委托 `tests/fba-engine.test.mjs` 与 CI `validate-feerates.mjs`。
- 待运行时确认清单：`dist/amazon-fba-fee-calculator/index.html` 产物存在、sitemap 34 URL、llms.txt 27 条、FBA 入链页面清单与各页计数、两项 required checks 的实际结果。

## Summary

| # | 验收要点（strat-2026-12-07-935870aa） | Status |
| --- | --- | --- |
| 1 | 新页上线（路由 / build 闸门 / sitemap / llms） | PASS (static；200 与产物由运行时确认) |
| 2 | 标题与内容服务关键词 | PASS |
| 3 | 含 FBA 费用计算器 | PASS (static) |
| 4 | 含 FAQ | PASS |
| 5 | 与站内相邻计算器互链 | 出链 PASS (static)；入链以 `889c423d4275` + 运行时记录为准（F-3 条件性） |
| 6 | 构建 & QA 全绿、无回归 | **BLOCKED — F-1 / F-2（`npm test` 静态预期红 6 项）；F-3 待运行时确认** |

F-1/F-2 按 owner sign-off deliberate 重立基线、且 `shipsite-check`（build + test）在运行时记录为绿后，本 change 即 verified-complete。

## Addendum — build repair（task_preview_repair_75d384f7876545979112_0）

F-3 的条件性风险已被运行时 build 证实：`npm run build` → `node scripts/build.mjs` 在 R22b link gate 硬失败——`/etsy-fee-calculator/` 去重内链 11 > 预算 10（集成补丁 `889c423d4275` 的 FBA 入链落在一个 pre-change 恰为 10/10 的页面上，其预算含 `['depop']` RELATED 卡）；`/paypal-fee-calculator/` 同因 FBA 入链 9→10，虽不触闸门（10 ≤ 10）但击穿 r25f G2 的 pin 9。

修复（全部在 `scripts/build.mjs` 的 RELATED 槽位配置内消化；不改任何 pin、预算上限或 LINK_LIMIT_OVERRIDES）：

- 删除 `/etsy-fee-calculator/` 的 RELATED 槽 `['depop']` → 该页回到 10/10（gate 与 r25f pin 10 双 ✓），FBA 入链保留；depop 仍有 5 处 RELATED 落点（etsy-fees-vs-shopify / etsy-pricing-template / poshmark-1099 / whatnot / stockx），无内链孤儿。
- `/paypal-fee-calculator/` RELATED 槽 `['grailed','stockx','whatnot']` → `['grailed','stockx']` → 该页回到 9（r25f pin ✓），FBA 入链保留；whatnot 仍有 7 处 RELATED 落点。
- 其余 FBA 入链面不变：`/ebay-fee-calculator/`（10/12 override 预算内）、`/shopify-fee-calculator/`（恰 10/10）；FBA 页自身出链恰 10/10（DIRECT lead-answer 无锚链接，RELATED 对本页无注入）。

修复后静态预期：`npm run build` 绿（validate-feerates → BUILD OK · 34 路由 sitemap · llms 27 条 · r25f G2 四个 pin 8/8/9/10 全部成立）。F-1/F-2（`tests/r24.test.mjs` / `tests/r25.test.mjs` 冻结计数基线：FAQ 29→30、sitemap 33→34、backdated 32→33、llms 26→27 + fixture）不在本修复任务 writable claims 内、未触碰——仍属上文所述的后续 deliberate 任务。
