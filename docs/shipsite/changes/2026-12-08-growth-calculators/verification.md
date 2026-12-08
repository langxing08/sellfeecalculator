# 每日增长 2026-12-08 · 整体验收审查报告（verification）

任务：task_6b892bc0e7a1415eb7e0「整体验收审查：SEO、互链与功能回归」
审查基线：b2cff8761c0c（change 分支 shipsite/change-chg-a3adc9c47aad49afa7c7-v1，已含两新页、
hub/互链预算前置任务、Pangu sitemap/lastmod 核实记录 notes.md）
审查对象：/amazon-fee-calculator/ · /facebook-marketplace-fee-calculator/ 两新页 + 全站回归影响

## 0. 审查方式与证据边界

- 证据源 = 本次快照 26 文件：scripts/build.mjs（routes 表、G-1/R22b/R25b 闸门、sitemap/lastmod/llms 生成段、
  header/footer 公共 chrome）、data/feerates.v2026.11.5.json、tests/ 源码（r20/r21/r24/r25/r25e/paypal-geo
  + llms 基线 fixture）、前置核实记录 notes.md、历史 build-log.txt。
- **build 与 test 为 required checks，由运行时/CI 实际执行并记录回执；本报告只做静态预审与断言推演，
  不代跑、不自称构建或测试已通过**（沿用 notes.md §5 口径）。
- 两新页 body 及 home/compare/etsy/ebay/paypal 页 body 不在本快照（runtime 装载未含）：相关条目以
  「路由表逐字 + 构建硬闸 + 前置核实记录」为旁证，逐字核对列入 §6 残余缺口——本报告不冒认未见内容。

## 1. 结论速览（Change acceptance 逐条）

| # | acceptance 条目 | 结论 |
|---|---|---|
| ① | /amazon-fee-calculator/ 上线 200 + 交互计算器（类目 referral、FBA 配送/仓储可填、月度对比）+ title/H1 主词 + H2/FAQ 变体 + 真实口径非薄页 | 路由/元数据/口径声明/结构闸门：静态通过；H1 与变体逐字、字段接线 → §6.1 残余缺口 |
| ② | /facebook-marketplace-fee-calculator/ 同上 + 单数变体覆盖 | title 主词与 desc 单数变体已在路由表逐字核实；body 逐字项 → §6.1 |
| ③ | hub + ≥3 相关旧页入链；新页回链；fba 页互链（若已上线） | 出链回链旁证成立；入链预算事实成立（home/etsy/ebay）；≥3 旧页逐页枚举 → §6.2；fba 页未上线，条件句不触发（槽位已预留） |
| ④ | 两路由 lastModified 准确 + sitemap 收录 | **通过（源码级核实）**，见 §5 |
| ⑤ | 构建与质检通过、既有功能不受影响 | build 静态预审无阻塞（§7）；test 有 1 个硬阻塞 BLOCKER-1（§8，必须修复）；既有功能无回归面（§9） |

总判定：**结构与数据层验收通过；交付前置 1 个测试阻塞项 + 3 类残余验证缺口（非缺陷）。**

## 2. ① /amazon-fee-calculator/

- 路由已注册（build.mjs routes）：`r: '/amazon-fee-calculator/'`，body amazon-fee-calculator.html，
  `calc: true`（dist 注入 __FEES__ + engine + calculator + history，交互计算器管道成立）、`wa: true`
  （WebApplication JSON-LD）、`crumb: ['Tools', 'Amazon Fee Calculator']`。构建产物含
  dist/amazon-fee-calculator/index.html → worker 静态服务下路由 200 成立；生产 curl 归部署卡。
- title 逐字：`Amazon Fee Calculator – Referral, FBA & Storage, Per Sale` → 主词「amazon fee calculator」精确命中。
- meta desc 逐字核实：含「Amazon seller fee calculator」（seller 变体）、「referral fee by category (~15% most)」
  （类目口径）、「fillable FBA fulfillment and monthly storage per unit」（两项可填）、「standard vs Q4 peak
  monthly comparison」（月度对比）、「structure checked against official pages Dec 8, 2026」（真实口径声明 +
  定稿日期，与 lm0 同日）→ acceptance ①的口径三要素在元数据层全部在案。
- 结构闸门旁证（非薄页）：R24d G-1 硬闸要求 FAQ 页唯一 lead-answer 紧跟 H1（notes.md §4 静态核实满足）；
  R22b 内链闸记录该页 body 内链 7 条 ≤10；与 FB 新页互链。H1 文本与 H2/FAQ 变体（amazon fees calculator /
  amazon selling fees calculator / amazon seller fees calculator）逐字核对 → §6.1。
- 口径治理提示（非阻塞，见 §10.3）：amazon/facebook 费率未入 feerates v2026.11.5（无对应 namespace），
  页面为页内常数 + 官方页核对声明；与站点「费率入版本库 + 回归用例锁定」长期口径存在差异，按 change
  设计（~15%/可填）本轮不算验收阻塞。

## 3. ② /facebook-marketplace-fee-calculator/

- 路由已注册：`calc/wa/crumb/lm0` 同 §2 结构。
- title 逐字：`Facebook Marketplace Fees Calculator – 5% Shipped, $0 Local Pickup` → 主词「facebook
  marketplace fees calculator」命中。
- 单数变体：meta desc 首句即为「Facebook Marketplace fee calculator: …」→ 变体「facebook marketplace fee
  calculator」在 meta 层逐字覆盖；body 层 → §6.1。
- 费率口径真实：local pickup $0 / shipped checkout 5% / ≤$8 收 flat $0.40 —— 与 Meta 官方 seller help
  结构一致，desc 声明「every rate sourced from the official Meta seller help pages」。

## 4. ③ 内链

- **出链/回链（新页 → hub 与同类）**：notes.md §4 记录 Amazon 页 body 内链 7 条：/（hub）、/methodology/、
  /compare/、/facebook-marketplace-fee-calculator/（两新页互链）、/ebay-fee-calculator/、
  /tiktok-shop-fee-calculator/、/shopify-fee-calculator/；FB 页 8 条 ≤10。R22b bodyLinkGate 为构建硬闸
  （超限即 BUILD FAIL）→ 构建通过即证未超预算。回链 hub ✓、同类计算器页 ✓、互链 ✓。
- **入链（→ 新页）**：build.mjs `LINK_LIMIT_OVERRIDES = { '/': 17, '/ebay-fee-calculator/': 12,
  '/etsy-fee-calculator/': 12 }` + 源内注释明文「Daily-growth 2026-12-08 … home hub 15→17, Etsy 10→12」
  （'/ebay-fee-calculator/': 12 为 R24d 既有上限，本批使用其 +1 余量）→ home(+2)、etsy(+2)、ebay(余量内
  +1) 的入链预算事实成立。header()/footer() 公共 chrome 无新页链接（逐字核实）→ 入链全部走正文通道，
  与 R22b 口径一致。
- **≥3 相关旧页逐页枚举**：compare（R22b 收敛后 15 满额）与 paypal 等其余旧页 body 不在快照 → §6.2。
- **/amazon-fba-fee-calculator/ 互链**：routes 无此路由（12月7日策划页未上线）→ acceptance 条件句「若已
  上线」不触发；互链槽位已按 notes.md §4 以页面注释预留，待该页上线卡接入。

## 5. ④ lastmod / sitemap / llms / robots（通过）

- 两路由各带 `lm0: '2026-12-08'`（build.mjs 源内声明）。lastmod 机制：`LASTMOD[r.r] = prev && prev.h === h
  ? prev.d : (r.lm0 || BUILD_DATE)` → 首建（scripts/.lastmod.json 为 gitignored 构建态、无先验）即输出
  2026-12-08，**不吃墙钟、确定性成立**；后续真实改动由渲染 HTML 哈希抬升，无改动重建 sitemap 字节不变
  （r24 T-2 两建语义测试覆盖该机制）。定稿日与页面 checked/verified 声明同日 → 「准确 lastModified」满足。
- sitemap：由 routes 数组程序化生成（`routes.map(...)`）→ 两页必然收录；全站 URL 33 → 35。
- llms.txt：两页已在 LLMS_GROUPS「Other marketplaces」组（名称 Amazon Fee Calculator /
  Facebook Marketplace Fees Calculator，annotation = r.desc 单一真源）→ R25b 双向覆盖闸不 FAIL；
  llms.txt 不进 sitemap（R24 口径不变，r25 用例锁定）。
- robots.txt：`User-agent: * / Allow: /` + Sitemap 声明，无 Disallow 阻碍（notes.md §3）。

## 6. 残余验证缺口（非缺陷，需部署卡/运行时回执闭环）

1. **两新页 body 逐字核对**：H1 主词、H2/FAQ 关键词变体逐字（amazon fees / amazon selling fees /
   amazon seller fees calculator；FB 单数变体）、官方源链接行/芯片、计算器三类输入与月度对比字段实际接线。
   特别提示：engine 无 amazon/facebook namespace——若页面误标 `data-calculator="amazon"` 之类键会在该页
   运行时报错且不出数；两页计算器应走页内脚本或兼容路径，需浏览器实测两组输入确认。→ 部署卡执行
   HEAD/curl title 逐字 + 变体 grep + 浏览器交互实测（沿 R20g 先例）。
2. **入链逐页枚举**：对 dist 全站爬 href，逐向验证「hub + ≥3 相关旧页 → 两新页」；home/etsy/ebay 之外
   （compare 满额 15、paypal 等）是否有余量入链需产物证据。
3. **未在快照中的测试文件**：tests/engine.test.mjs、tests/r25f.test.mjs。r25f 锁四深度页（etsy/poshmark/
   mercari/paypal）title/H1 逐字——本批未触该四页，风险低；但若其钉 etsy 页正文内链数（R25f 记录 10，
   本批 +2 后为 12）或 home 词数带（R24c 记录 1380–1480，home +2 卡片入链可能上移）将新增失败——
   以 required check「test」回执为准。

## 7. ⑤ 构建静态预审（无阻塞）

- validate-feerates：data/ 未动（v2026.11.5，pending_verification = []）→ OK。
- version lock：site.config v2026.11.5（r25e 用例锁定；R25f 构建绿、未再动）→ OK。
- 占位/命名空间闸门：R17b/R20d/R21e 闸门页面本批未涉；新页无对应闸门要求。
- R24d G-1：两页 FAQ + 唯一 lead-answer 紧跟 H1（notes.md §4 静态核实；闸门硬校验）→ 满足。
- R22b 内链预算：按 overrides 配置内 → 满足（权威 = 构建回执）。
- R25b 覆盖闸：两新页已入组、组内无死路由、无重复 → 满足。
- RELATED：两新页无 RELATED 条目 → 不触发自链/重复链 FAIL。
- 结论：静态预审无 build 阻塞；权威结果以 required check「build」回执为准。

## 8. BLOCKER-1：r24/r25 测试钉数过期（必须修复，required check「test」硬阻塞）

性质：站点合规增长（+2 页入 sitemap 与 llms.txt）导致钉数断言过期——**非站点缺陷**；先例：R25e 曾同步
更新 r21/r24/r25 至 v2026.11.5。快照中两测试文件仍为批次前版本（基线 b2cff8761c0c 源码逐字核实，
实现任务未更新）。不修复则 `npm test` 必 FAIL，required check「test」不过。

失败推演（6 个用例）与修复规格：

1. tests/r24.test.mjs「R24d G-1: every FAQ page…」：`assert.equal(faq, 29, …)` → 实际 31（两新页均为 FAQ
   页：notes.md §4 + G-1 闸门口径）。修复：29 → 31（含消息文案 expected 29 → expected 31）。
2. tests/r24.test.mjs「R24d ⑹: llms.txt ships at dist root…」：`assert.equal(sm.match(/<url>/g).length,
   33)` → 实际 35。修复：33 → 35。
3. tests/r24.test.mjs「R24d T-2: sitemap lastmod…」末断言：`…length, 32, 'other 32 routes stay
   backdated'` → 实际 34（35 路由 − grailed 1）。修复：32 → 34（含消息）。T-2 其余断言不受 lm0 影响
   （新页 d 一并被回写 2026-01-01，bumped 仍仅 grailed 单元素，中间断言保持通过）。
4. tests/r25.test.mjs「entry set + order identical to the live R24d baseline」：`entries.length === 26` 与
   `deepEqual(entries.map(e => e.url), baseLinks.map(l => l.url))` → 实际 28 条；生成序列 = 基线 26 条 +
   在「Other marketplaces」组尾（**/stockx-fee-calculator/ 之后、/paypal-fee-calculator/ 之前**）插入
   /amazon-fee-calculator/ 与 /facebook-marketplace-fee-calculator/（LLMS_GROUPS 组内顺序）。修复：
   期望序列按该插入点拼接为 28 条。
5. 同文件「entry titles unchanged vs baseline」：两新 URL 不在 baseTitle 映射 → get() 为 undefined。
   修复：baseTitle.set 两条（'Amazon Fee Calculator'、'Facebook Marketplace Fees Calculator'，与
   LLMS_GROUPS 名称逐字一致）。
6. 同文件「coverage == sitemap minus documented exclusions」：`assert.equal(sm.length, 33)` → 35。
   修复：33 → 35。

不受影响用例：r25 组结构（5 组标题与顺序）、annotation == meta description（新页同一 r.desc 真源，
构造上成立）、头部版本锚、R24 口径（llms 不进 sitemap/robots）、闸门行为测试（tmp 副本探针）。

处置：已按流程 scopeRequests 申请 tests/r24.test.mjs、tests/r25.test.mjs（均在 Readable globs tests/**
内）；获批后按本节规格落补丁；未获批则本节即移交实现侧的阻塞清单（任务验收第二条「明确列出阻塞项」
分支成立）。

## 9. 既有功能回归面（无回归证据）

- build.mjs 改动面 = routes +2 条目、LLMS_GROUPS +2 行、LINK_LIMIT_OVERRIDES 新增 '/': 17 与
  '/etsy-fee-calculator/': 12（'/ebay-fee-calculator/': 12 为 R24d 既有）；无既有键值收缩、无闸门删改。
- engine.js / calculator.js / compare.js / worker.js / wrangler.toml：快照口径零改动（notes.md §5：任务
  禁改 worker）；r20 白名单 lockstep 用例仅涉 R20 路由，不受影响。
- 数据层：feerates v2026.11.5 未动；compare 预筛、paypal-fx、geo/analytics 均不涉。
- 既有 33 页：title/desc/模板 token 机制不变；两新页不带 hreflang；header()/footer() 未动。

## 10. 处置与后续建议

1. **修复 BLOCKER-1**（§8 规格；scopeRequests 已列两测试文件；R25e 同类钉数更新先例）。
2. 部署卡（独立后续）：生产 200 + title 逐字 + 关键词变体 grep + 320/390/1280 溢出抽测（沿 R20g 先例）；
   URL 集 33 → 35 → **IndexNow 全量重提**（R15c/R18c 先例：URL 集变化必重提）；§6.1/§6.2 在该卡闭环。
3. 数据治理建议（非阻塞）：两页费率迁入 feerates 版本库（namespace + verified_date + 回归用例），对齐
   站点「官方源 + 版本化 + 回归锁定」长期口径（R21 tiktok/grailed 先例）。
4. §6 三项 + BLOCKER-1 修复回执齐备后，本 change 方可标记 DONE。

—— 本报告由验收任务生成；build/test 权威结果以运行时 required checks 回执为准，报告不含自报的构建或测试结论。
