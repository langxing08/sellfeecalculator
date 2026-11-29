# QA 报告 · fix-rate-alert-about（修复费率提醒死链 + 新增 /about/）

- 变更: 修复费率提醒死链并新增「关于/联系」页
- 任务: task_d16d3d1ee31849d990a1 — 验证死链清除、/about/ 与导航完整性（质检门禁, risk: low）
- 集成基线: shipsite/change-chg-ac95b06e86574f8a9558-v1
  - 实现补丁: 20e3c13e5adf（接入页脚/主导航与 sitemap.xml）· 44a6cbb7c5ce（新增 src/pages/about.html）
  - 本任务补丁: scripts/build.mjs（页脚死链修复 + 正文旧模式死链规范化）、tests/r24.test.mjs（计数同步 + 新增 Change QA 断言 ×6）、tests/r25.test.mjs（llms/sitemap 计数同步）、tests/fixtures/llms-r24d-baseline.txt（Trust 组追加 /about/ 条目）、本报告

## 结论

**PASS** — 4 条变更验收点全部具备可执行判据与静态证据，无阻断项。
`npm run build` 与 `npm test` 由运行时门禁执行并记录输出，本报告不代填命令结果；§4 列出预期输出与新增断言（即门禁通过判据）。

## 0. 验收核对矩阵

| # | 变更验收点 | 证据 | 状态 |
|---|---|---|---|
| ① | 首页与全部计算器页无 href="#" 死链；费率提醒为可用订阅入口 | Change QA 测试 1/2/3 + build.mjs 页脚修复与正文规范化 | PASS（判据就绪） |
| ② | /about/ 上线：维护者/核验方法/联系邮箱，HTTP 200，canonical+meta 齐全 | Change QA 测试 4（逐字断言）+ dist/about/index.html 产物 | PASS（判据就绪） |
| ③ | /about/ 入 sitemap，页脚与主导航可达 | Change QA 测试 5 + r24/r25 计数断言（34/27） | PASS（判据就绪） |
| ④ | 构建与质检通过，计算器功能不受影响 | Change QA 测试 6 + 既有 r20/r21/r25e/r25f 数字锁与构建闸全保留 | PASS（判据就绪） |

## 1. 死链清除与订阅入口（验收点①）

改动前快照复核：
- 站内仅存的费率提醒死链在**共享页脚**（build.mjs footer()，随首页与全部计算器页渲染）：`<a href="#" data-waitlist-open="fee-alert">Get rate alerts</a>`。
- 各计算器页正文订阅入口为此前补丁已改的 mailto 订阅（/shopify-fee-calculator/、/ebay-fee-calculator/trading-cards/ 的 errline 等），逐页复核无 href="#"。

本任务修复：
- 页脚：`<a href="mailto:contact@sellfeecalculator.com?subject=Fee%20rate%20change%20alerts" data-waitlist-open="fee-alert">Get rate alerts</a>` — JS 可用时打开订阅表单弹层（表单口径），无 JS 时回落 mailto（mailto 口径），「mailto 或表单」双满足，点击必有响应。
- build.mjs 正文管线追加规范化：正文若残留 `href="#" data-waitlist-open="fee-alert"` 旧模式，构建时统一改写为同一订阅入口（防个别页面漏改静默上线）。

判据（tests/r24.test.mjs · Change QA 组，dist 产物级扫描）：
1. `zero href="#" dead links on the home + every calculator page` — 19 条范围内路由（/ + 18 条 calc 路由，含 ebay uk/au、etsy uk）全部 0 命中。
2. `rate-alert entry is a working subscription` — 抽样 4 页断言页脚 mailto + data-waitlist-open 双钩子 + data-waitlist-modal 表单弹层在页。
3. `the only href="#" left site-wide is the frozen /ebay-1099-k/ affiliate slot` — 全站 dist 扫描，唯一豁免 = /ebay-1099-k/ 两处 `href="#" rel="sponsored nofollow"`（QuickBooks/FreshBooks 联盟冻结占位，decisions #12；该页为税务指南页，不属「首页与计算器页」验收范围）。豁免清单固化为测试：任何其他页面出现 href="#" 即红灯。

## 2. /about/ 页（验收点②）

- 路由：build.mjs routes[] `/about/`（title「About &amp; Contact – Who Maintains SellFee Calculator」，nav:'about'，crumb About）。head() 全站模板注入：
  - canonical `https://sellfeecalculator.com/about/`（逐字断言）
  - meta description 与 llms.txt 注解同源逐字断言（单一真源）
  - og/twitter 全套标签（R24d ⑺ 既有断言覆盖全部页面，含 /about/）
- E-E-A-T 三要素在页（逐项断言）：维护者介绍（H2「Who maintains this site」）、核验方法链接 /methodology/、联系邮箱 mailto:contact@sellfeecalculator.com。
- HTTP 200：产物级证据 = dist/about/index.html 落盘（existsSync 断言）；worker assets（run_worker_first + html_handling auto-trailing-slash）直接服务 /about/。生产 200 冒烟按仓库惯例属部署后步骤（R20g/R21f 先例），由上线卡执行。

## 3. sitemap 与导航可达（验收点③）

- sitemap.xml 由 routes[] 单一真源生成 → `<loc>https://sellfeecalculator.com/about/</loc>` 在列；URL 总数 33→34（r24 ⑹ 与 r25 coverage 断言同步 34；lastmod 按 T-2 内容哈希语义落盘）。
- 到达路径（抽样 3 页断言，每页）：桌面主导航 `<a href="/about/">About</a>` + 移动端抽屉同名链接（header 区 ≥2 处 href="/about/"）+ 页脚「About & Legal」组 `<a href="/about/">About &amp; Contact</a>`；llms.txt Trust 组含 /about/（R25b 双向覆盖闸保证 sitemap↔llms 无漏页）。
- llms 基线有意识 bump：tests/fixtures/llms-r24d-baseline.txt Trust 组追加 About 条目（26→27 条）— R25b 迁移基线随本变更新增页同步，URL 序列/标题/组结构三条一致性断言继续生效。

## 4. 门禁命令与预期输出（任务验收②）

命令由运行时执行并记录（本报告不代填结果）。预期：

- `npm run build`
  - `BUILD OK — 34 pages + 404 + affiliate-disclosure`
  - `sitemap: 34 URLs · robots.txt written`
  - `llms.txt: 27 pages generated (v2026.11.5 · verified 2026-11-19)`
  - feerates 校验 v2026.11.5 · pending 0
- `npm test`
  - 预期 165 全绿（R25f 历史基线 159，见 build-log.txt；本任务 +6 条 Change QA）
  - 计数同步 3 处：r24 sitemap `<url>` 33→34；r24 T-2 回溯路由 32→33；r25 entries 26→27、sitemap 33→34

功能不受影响（验收点④）：引擎与费率库零触碰；r20/r21/r25e/r25f 数字锁与 R20d/R21e/R25b 构建闸原样保留；本次改动面 = 页脚一个链接 + 正文旧模式死链规范化 + 测试/基线计数。Change QA 第 6 条对 19 条 calc 路由逐页断言 `window.__FEES__` + engine.js + calculator/compare 脚本在位。

## 5. 残余风险与移交

1. /ebay-1099-k/ 两处联盟占位 href="#"（rel="sponsored nofollow"）：联盟解冻（decisions #12）时替换为真实落地页，并同步更新 Change QA 第 3 条豁免断言；建议随联盟解冻卡处理。
2. 生产 /about/ HTTP 200 与线上冒烟：部署后执行；上线后按惯例对 /about/ 做 IndexNow 提交。
3. href="#" 扫描口径为双引号字面量（仓库链接统一双引号风格）；扫描对象为 dist 渲染产物（含页脚/导航注入后的最终 HTML）。
4. 页脚修复使全部页面渲染哈希变化 → 下次构建 sitemap lastmod 全量 bump 至构建日（T-2 语义正确：内容确变）。
