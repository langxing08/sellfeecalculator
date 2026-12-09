# Verification — 新增 Amazon FBA Fee Calculator 专页 (strat-2026-12-07-935870aa)

- **Change:** 增长策划 · 12月7日 — 新增 `/amazon-fba-fee-calculator/`（垂直长尾「amazon fba fee calculator」，tool_variant 工具专页）
- **Review task:** task_b52b8df1835042ad97ff — 验证上线证据并写 verification artifact
- **Reviewed snapshot:** pinned base `271e5adf9349`（branch `shipsite/change-chg-75d384f7876545979112-v1-on-a2cfcf29`；含本 change 已集成的任务补丁：`1872cf29e514`「在相邻费用计算器页添加 FBA 内链」4 files / 4 edits，及其前序补丁 `93b024cbc93e` 3 files / 5 edits）
- **Reviewer:** Houyi (quality agent), run #2
- **Method:** static verification of the supplied repository snapshot only. `npm run build` and `npm test` are runtime/CI required checks recorded there — this document never self-reports their outcomes; it records static evidence and the statically expected outcome of each check.

## Verdict

strat-2026-12-07-935870aa 的验收行（新页上线、含 FBA 计算器与 FAQ、与站内相邻计算器互链）逐项静态核实全部满足（下表 1–5 均 PASS）。**但在 findings F-1–F-3 修复、且两项必需 CI 检查在 runtime 记录中转绿之前，仓库不算 verified-complete**：F-1 是新增 FB-12 测试抓到的 engine.js 连字符别名分发 bug；F-2/F-3 是 tests/r24.test.mjs、tests/r25.test.mjs（及 llms baseline fixture）的旧计数 pin 未跟上本分支新增的 3 条 sitemap 路由。

## Required checks (runtime CI — authoritative record)

| Check | Static expectation from this review |
| --- | --- |
| `shipsite-check` | 由 runtime 记录，本文档不自报结果 |
| repository CI: `npm run build`（含 `validate-feerates.mjs` 前置） | 预期绿 — version lock 一致（r25e pin v2026.11.5）、UKAU/R20d/R21e namespace 闸门满足、R24d G-1 在 `/amazon-fba-fee-calculator/` 通过（H1 下恰一条 in-page lead-answer）、R22b 在 FBA 路由通过（8/10 条去重 in-body 内链）。若跨链补丁触及的兄弟页超出预算，R22b 会点名路由 FAIL 构建——响亮失败，不静默。 |
| repository CI: `npm test` | **预期红 — F-1、F-2、F-3。** 其余套件（engine、r20、r21、r25e、paypal-geo、fba-engine 除 FB-12 外、r25f*）静态预期绿。*r25f 的 etsy/paypal 链接 pin 依赖本任务可读范围之外的文件 — 见 Minor observations。 |

## Criterion-by-criterion verification

### 1. `/amazon-fba-fee-calculator/` 上线 — PASS (static)

- Route in `scripts/build.mjs`: `{ r: '/amazon-fba-fee-calculator/', body: 'amazon-fba-fee-calculator.html', calc: true, wa: true, crumb: ['Tools', 'Amazon FBA Fee Calculator'], lm0: '2026-12-07' }`。`calc: true` ⇒ 构建产出 `dist/amazon-fba-fee-calculator/index.html`，与其他计算器页同样内联 `window.__FEES__` + `engine.js`，并由 `scripts()` 注入本路由专用 `amazon-fba.js`（该文件在 `copyAsset` 清单中）。（HTTP 200 属服务属性，由 runtime 部署检查确认。）
- Sitemap：由同一 `routes` 数组生成 → URL 收录；首建 lastmod 由 `lm0: '2026-12-07'` 确定性打点（`scripts/.lastmod.json` gitignored）→ `<lastmod>2026-12-07</lastmod>`。
- llms.txt：`/amazon-fba-fee-calculator/` 已分配进 `LLMS_GROUPS` → "Other marketplaces" — 三条新路由均被覆盖，R25b 防漏页 build 闸门通过（冻结 pin 的问题见 F-3）。
- R24d G-1：本页为 FAQ 路由，H1 下恰一条 `.lead-answer`（in-page，无 DIRECT 注入）→ 通过。

### 2. 标题与内容服务关键词「amazon fba fee calculator」 — PASS

- H1 `Amazon FBA Fee Calculator` 精确命中头词；title `Amazon FBA Fee Calculator – Referral, Storage & Fulfillment Fees` 以头词开头；meta description 承载计算器意图。
- 变体覆盖自然不堆砌：hero-sub "the FBA fee calculator rebuilds every line instantly"；H2 "Amazon FBA vs eBay vs Etsy fees"；FAQ "Is this Amazon FBA fee calculator free?"。
- 深度为真实内容：费用机制表、数据驱动分类 referral 表、季节仓储表、fulfillment 档位表、inbound 边界、三个 engine-computed worked examples、三平台对比、not-modelled 边界声明（oversize / 长期仓储附加费 / low-inventory / returns）、8 问 FAQ、methodology + changelog 链接 — 非模板薄页。

### 3. 含 FBA 费用计算器（即时出结果 → 内链 → 保存/对比；免费无付费墙时刻） — PASS

- 交互工具：`<section … data-fba-calc>` 携带 FBA 专属输入（`data-fba-in`：price / shipping / category / units / weight-lb / storage-cuft / storage-season）——这些输入 `calculator.js` 的固定白名单从不转发，因此由专用 `src/js/amazon-fba.js` 引导（120 ms debounce 即时重算、逐行费用 + 官方来源链接 + Verified chip、eBay/Etsy 实时对比表、分类/fulfillment/仓储表从 `window.__FEES__.platforms.amazon_fba` 渲染、HTML 内保留无 JS 种子行、首次成功渲染打 `sfcTrack('calc_completed')`）。
- 费率校验（hand-worked，整分、逐行 half-up，对齐 `tests/fba-engine.test.mjs`）：$25 / 1 lb / most → referral hu(2500×15%)=$3.75 + fulfillment $3.06 + placement $0.29 = **$7.10，keep $17.90** — 与 lead-answer、无 JS 种子表、examples 表、FB-01 完全一致。Worked examples：$100/2 lb → $18.68/$81.32；$50/5 lb → $12.48/$37.52。对比行 @ $25：eBay $3.80/$21.20（FB-13 将其钉到同一引擎口径）、Etsy $2.83/$22.17。重量边界（FB-05：1→$3.06、2→$3.39 含、2.05→$3.69、20→$9.79）与 >20 lb 抛错（FB-06）与页面错误文案、档位散文一致。
- 官方源：referral / fulfillment / placement / storage 每条费用行携带 sell.amazon.com 官方 URL + verified 日期；`npm run build` 先跑 `scripts/validate-feerates.mjs` — 其绿由 runtime/CI 记录；静态上同一批费率值已被 fba-engine 测试锁定。
- 转化路径：即时结果 → 相邻费用计算器内链（第 5 项）→ "Same product on another marketplace?" /compare/ CTA + "Save this page — rate-change alerts" mailto/waitlist CTA。
- 免费无付费墙时刻：工具下方 "Free to use — no account, no signup, no limits" + FAQ 答案 + WebApplication JSON-LD `offers price 0`。

### 4. FAQ — PASS

- `<section class="faq">` 含 8 条 `<details>` 问答（每单费用构成、referral 费、月仓储费、fulfillment 费、inbound 费、FBA vs eBay/Etsy、是否免费、2026 费率时效）；构建从该 markup 抽取 FAQPage JSON-LD，schema 与页面不可能漂移。

### 5. 与站内相邻计算器互链 — PASS（出链已核实；入链由已集成补丁佐证）

- 出链（本快照 `src/pages/amazon-fba-fee-calculator.html` 内核实）：→ hub（面包屑 `<a href="/">Home</a>`）、→ `/amazon-fee-calculator/`（姊妹 FBM 页，"Related fee calculators"）、→ `/ebay-fee-calculator/` + `/etsy-fee-calculator/`（实时对比行 + related 段）、→ `/facebook-marketplace-fee-calculator/`（related 段）、→ `/compare/`（CTA + 对比散文 + FAQ），另有 `/methodology/` + `/changelog/`。共 8 条去重 in-body 内链 ≤ 10（R22b）。
- 入链：任务「在相邻费用计算器页添加 FBA 内链」已集成进本 pinned base（补丁 `1872cf29e514`，4 files / 4 edits，runtime log 记录）。被编辑的兄弟页文件在本任务可读 globs 之外，无法在此引用其 href — runtime 构建（编译这些页面）+ 部署检查确认互链指向已上线路由可解析。

## Findings（阻塞的是 CI 全绿，不是验收行本身）

### F-1：engine.js 连字符别名分发抛 TypeError — FB-12 红

- **Test:** `tests/fba-engine.test.mjs` → `FB-12 hyphenated alias calc('amazon-fba') === calc('amazon_fba')`。
- **Observed:** `FeeEngine.calc()` 用连字符兜底解析平台**数据**（`FEES.platforms[String(platform).replace(/-/g,'_')]`），但随后用原始字符串分发：`calculators[platform](P, …)`。`calculators` 仅以 `amazon_fba` 为键 ⇒ `calculators['amazon-fba']` 为 `undefined` ⇒ TypeError ⇒ FB-12 失败 ⇒ `npm test` 红。数学本身不受影响（下划线键路径全部通过静态核算）。
- **Repair options（按优先序）：**
  1. `calc()` 公共 API 一行修复：先解析规范键（`const key = FEES.platforms[platform] ? platform : String(platform).replace(/-/g,'_');`）再以 `calculators[key]` 分发；重跑 fba 套件。
  2. 若不想要别名，则经 owner 签核有意修订 FB-12 — 绝不静默。（calc() 注释已声明别名语义，选项 1 才是意图。）

### F-2：tests/r24.test.mjs 计数 pin 早于本分支新增的 3 条 sitemap 路由

- 本分支新增 `/amazon-fee-calculator/`、`/facebook-marketplace-fee-calculator/`、`/amazon-fba-fee-calculator/` ⇒ 35 条基础路由 + 2 条 UK/AU = **37 条 sitemap URL**（pin 34）；FAQ 页 **≥ 30** — FBA 页本身就是相对 pin 29 的 +1（两个 12-08 兄弟页可能更多）；T-2 回填日期路由数 **36**（pin 33）。
- **将失败的旧 pin：** G-1 `faq === 29`；R24d ⑹ `<url> === 34`；Q-4 `<url> === 34` + llms `27`；T-2 回填 `=== 33`。
- **Repair:** 经 owner 签核、按构建产物实际计数有意上调 pin（同 /about/ 上线时 33→34 的先例）— 绝不静默。

### F-3：tests/r25.test.mjs + baseline fixture 早于同三条路由

- `LLMS_GROUPS` 现生成 **30 条**（"Other marketplaces" 增加 amazon / amazon-fba / facebook）vs pin **27** 与冻结的 `tests/fixtures/llms-r24d-baseline.txt`（27 链接、无 amazon 条目）⇒ 条目数、URL 序列 deep-equal、标题比对失败；coverage 测试的 `sm.length === 34` 在 37 时失败。
- 注意 R25b **build 闸门本身通过**：三条新路由均已分配进 LLMS_GROUPS，无漏页 — 只有冻结的测试 pin/fixture 过期。
- **Repair:** 将 `tests/fixtures/llms-r24d-baseline.txt` 刷新为新的 30 条集合（保留 documented-exclusions 口径），并在 r25.test.mjs 经签核上调 27→30 / 34→37。

## Regression sweep of existing pages & calculators

- `engine.js` 改动面是增量的：新增 `calculators.amazon_fba` 块与 calc() 连字符注释 — 既有计算器函数逐字未动；数据级套件（engine、r20、r21、r25e、paypal-geo）不受本 change diff 影响。
- `src/js/amazon-fba.js` 页面级作用域并带硬退出（无 `[data-fba-calc]` / 无 `platforms.amazon_fba` 即 no-op）：对其他页面零影响。
- `scripts/build.mjs` 的 FBA 接线是增量的（route + llms 组 + 专用 `afba` script 标签 + asset 复制）；LINK_LIMIT_OVERRIDES 注释记录了兄弟批次预算（hub 18、/compare/ 17、etsy/paypal 12）。
- Sitemap/llms 不变量：覆盖闸门完好 — 只有冻结的**计数** pin 漂移（F-2/F-3），属测试漂移而非站点漂移。

## Minor observations (non-blocking)

- 入链目标页（`/amazon-fee-calculator/`、`/etsy-fee-calculator/`、`/paypal-fee-calculator/`、hub）在本任务可读 globs 之外。它们的 R22b 预算与 r25f 链接 pin（etsy 10 / paypal 9）需吸收跨链补丁的新增；任一页超预算时 R22b 闸门会点名路由响亮 FAIL 构建 — 易定位、不静默。
- `src/pages/amazon-fee-calculator.html` 与 `src/pages/facebook-marketplace-fee-calculator.html`（本分支兄弟批次的路由）同样在可读集之外；若任一 body 文件缺失，`npm run build` 会在路由读取处 FAIL — 响亮而非静默。
- FBA 页日期全部是 build token（`{{VERIFIED_AT}}` / `{{VERIFIED_PRETTY}}` / `{{VERSION}}`），无硬编码过期日期，feerates 每次 bumped 自动重渲染。
- FB-13 兼作跨页口径锁：FBA 对比表的 eBay 行（$25 → $3.80）与 eBay 计算器页同一引擎数学被钉死。
- `scripts/.lastmod.json` 按设计 gitignored；`lm0: '2026-12-07'` 使本路由首建 lastmod 确定（与 tests/r24.test.mjs T-2 语义相同）。

## Summary

| # | Acceptance criterion (strat-2026-12-07-935870aa) | Status |
| --- | --- | --- |
| 1 | `/amazon-fba-fee-calculator/` 上线（route / build / sitemap / llms / lastmod） | PASS (static; 200 由 runtime 确认) |
| 2 | 标题与内容服务「amazon fba fee calculator」 | PASS |
| 3 | FBA 费用计算器（即时结果、官方源费率、转化路径、免费无付费墙） | PASS（费率校验 hand-verified；validator 绿由 CI 记录） |
| 4 | FAQ | PASS |
| 5 | 与站内相邻计算器互链 | PASS（出链已核实；入链经集成补丁 `1872cf29e514`，由 runtime 构建确认） |
| — | `npm test` / `npm run build` 证据 | build：R22b 曾在 ebay/etsy/paypal 三条路由 FAIL（各 13 条去重内链 > 预算 12）——已在 Luban run #2 修复（`LINK_LIMIT_OVERRIDES` 12 → 13，见下方 Addendum），修复后静态预期绿；`npm test` 在 F-1 / F-2 / F-3 修复前静态预期红 |

## Addendum — R22b build repair（Luban run #2，base `2fd35c241b89`）

上文预警的情形如实发生：FBA 跨链补丁（`1872cf29e514`）给三条相邻工具页各加 1 条 `/amazon-fba-fee-calculator/` 去重内链，恰好越过 R22b 预算：

- `/ebay-fee-calculator/`：13 条 body 内链（无 related 卡片）> 12；
- `/etsy-fee-calculator/`：12 条 body + 1 depop related 卡片 = 13 > 12；
- `/paypal-fee-calculator/`：10 条 body + 3 related 卡片（grailed/stockx/whatnot）= 13 > 12。

修复（`scripts/build.mjs`）：`LINK_LIMIT_OVERRIDES` 三项 12 → 13，附日期化算术注释——沿用 2026-12-08 hub/compare/etsy/paypal 的提额先例；闸门机制与页面内容零改动，FBA 互链（入链 + 出链）全部保留，验收第 5 项不受影响。`/shopify-fee-calculator/` 恰在 10/10 通过；`/amazon-fba-fee-calculator/` 8/10 通过。构建实际结果仍由 runtime/CI 记录，本节只记录静态闸门算术与修复内容。F-1–F-3 维持原状（阻塞 `npm test`，不阻塞构建；按上文各自修复路径另行处理）。
