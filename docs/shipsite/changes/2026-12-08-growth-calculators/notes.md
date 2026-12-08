# 每日增长 2026-12-08 · 任务核实记录：sitemap 收录与 lastModified 输出

任务：核实 scripts/build.mjs 生成 sitemap.xml 时收录 /amazon-fee-calculator/ 与
/facebook-marketplace-fee-calculator/，且 lastmod 为准确定稿日期；robots.txt 无阻碍。
结论：**核实通过，sitemap 逻辑无需修补**（本任务无 build.mjs 代码改动）。

## 1. Sitemap 收录

- dist/sitemap.xml 完全由 `routes` 数组自动生成（build.mjs「sitemap + robots」段：
  `routes.map(r => …)`），新增页不存在独立维护清单，不会漏。
- 两条新路由均为显式条目：
  - `/amazon-fee-calculator/`（body: amazon-fee-calculator.html）
  - `/facebook-marketplace-fee-calculator/`（body: facebook-marketplace-fee-calculator.html）
- 附带核实：两页均已登记进 LLMS_GROUPS（llms.txt「Other marketplaces」组），
  R25b 防漏页闸门不会因此 FAIL；llms.txt 本身按既定口径不进 sitemap。

## 2. lastmod 准确性（R24d T-2 机制复核）

- 两条新路由各带 `lm0: '2026-12-08'`（= 内容实际定稿/核源日期，与页面内
  「checked/verified 2026-12-08」口径一致）。
- 机制：`scripts/.lastmod.json` 为 gitignored 构建态；首建（无 prior 状态）时
  `LASTMOD = r.lm0 || BUILD_DATE`，即首次构建也输出定稿日 2026-12-08，
  不吃构建当日墙钟——确定性成立。页面后续真实改动会因渲染 HTML 哈希变化
  重新抬升 lastmod；无改动重跑构建不会回写新日期。

## 3. robots.txt

- `public/robots.txt`：`User-agent: * / Allow: /` + Sitemap 声明，无 Disallow 阻碍。
- 构建另写 dist/robots.txt，内容同口径。两页均为 `index,follow`（head 默认），
  无 noindex。

## 4. 相关构建闸门静态复核

- R24d G-1：两页均含 FAQ `<section class="faq">`，且各自唯一 `.lead-answer`
  紧跟 `</h1>`，闸门条件满足。
- R22b 正文内链闸门：Amazon 页正文去重内链 7 个（/、/methodology/、/compare/、
  /facebook-marketplace-fee-calculator/、/ebay-fee-calculator/、
  /tiktok-shop-fee-calculator/、/shopify-fee-calculator/）≤10；Facebook 页 8 个 ≤10。
- 互链分工：两新页互链；各自回链 /compare/ 与 /methodology/；
  `/amazon-fee-calculator/` 与 `/amazon-fba-fee-calculator/` 的互链槽位已在页面
  注释中预留（该路由属 12月7日策划页，上线后接入，不在本任务范围）。
  hub 与旧页入口内链由前置任务（hub 覆盖 + LINK_LIMIT_OVERRIDES 预算）完成。

## 5. 边界确认

- 未改 wrangler.toml / worker（任务禁止）。
- 未改任何页面功能代码；本任务唯一产出为本核实记录文件。
- build 与 test 由运行时/CI 实际执行并记录，本记录仅为静态核实结论，不代跑。