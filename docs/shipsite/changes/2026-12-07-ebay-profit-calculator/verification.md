# Verification — 每日增长 2026-12-07：eBay Profit Calculator 专页改强（质检记录）

- **质检任务**: task_4a5916dafac04c388ca9（构建 / sitemap 收录 / 功能回归）
- **所属变更**: chg-dd7411a4e33d4d1293f3 · 每日增长 12月7日
- **质检基准**: pinned base `04971a99d651`（已含本变更内容任务集成提交 18fc6e09dd96[3 文件] 与 c088dbdfdebc[1 文件]）
- **记录日期**: 2026-12-07

## 0. 方法与边界

本文档只记录两类证据：

1. **静态证据** — 基于基准提交源码（`scripts/build.mjs`、`src/pages/**`、`tests/**`、`package.json`）逐项核对得出，全部可复现；
2. **运行时门禁** — required checks `build`、`test` 由 Shipsite 运行时在补丁落地后执行并写入任务运行记录。本文档固定命令与可从源码**确定性推导**的期望值，不代填任何实际执行输出；`dist/**` 为构建产物，逐项回填命令见 §6。

## 1. 门禁 1 — build

命令（`package.json` scripts.build）：`npm run build` = `node scripts/validate-feerates.mjs && node scripts/build.mjs`

由 build.mjs 源码确定性推导的期望输出：

- `BUILD OK — 33 pages + 404 + affiliate-disclosure`（routes 数组共 33 条，含 `/ebay-profit-calculator/`）
- `  sitemap: 33 URLs · robots.txt written`
- `  llms.txt: 26 pages generated (v2026.11.5 · verified 2026-11-19)`
- `  verifiedAt: 2026-11-19 · pendingVerify entries: 0`
- 版本锁：feerates `schema_version` 必须等于 site.config version（均为 `v2026.11.5`，tests/r25e、r25f 锁定），否则 BUILD FAIL

与本页直接相关的失败闸门见 §5；任一触发即 build 失败。

## 2. 门禁 2 — test（功能回归）

命令（`package.json` scripts.test）：`npm test` = `node --test tests/`，测试集 8 个文件：

| 测试文件 | 覆盖 | 与本次验收的关系 |
| --- | --- | --- |
| tests/engine.test.mjs | 费率引擎数学 | 原有计算器功能回归兜底 |
| tests/r20.test.mjs | R20 页面数学 + 静态锚 | 四平台 payout 手算锚（如 $50 → eBay $7.20）防引擎/数据回归 |
| tests/r21.test.mjs | tiktok_shop / grailed 数据锁 | 回归 |
| tests/r24.test.mjs | G-1 lead-answer、og:image、lastmod 两跑语义、内链锚 | ① 29 个 FAQ 页（含本页）H1 后恰一条 lead-answer；② 本页渲染须含 `13.6% of the total amount of the sale`、`$0.40 per order`、`$86.00`（spot matrix）；③ lastmod 与内容哈希耦合；④ `/ebay-spreadsheet-template/` → 本页内链被 interlink #16 断言锁定 |
| tests/r25.test.mjs | llms.txt 生成与覆盖闸门 | 含 eBay Profit Calculator 条目；sitemap 恒 33 URL |
| tests/r25e.test.mjs | feerates v2026.11.5 数据修正 | verifiedAt = 2026-11-19 的来源锚 |
| tests/r25f.test.mjs | 四页深改回归 + 版本锚 | `Rates verified Nov 19, 2026 · v2026.11.5` 渲染；无过期日期字面量 |
| tests/paypal-geo.test.mjs | PayPal 页 + geo + worker 注入 | 回归 |

期望：全部通过（实际结果以运行时记录为准；任何失败阻断验收项「build 与 test 全部通过」）。

## 3. 页面证据 — title / H1 / 首段 / FAQ / 官方来源

### 3.1 title 与 meta description（routes 配置，静态可证）

- `<title>` = `eBay Profit Calculator – Net Payout After All Fees & Costs` — 主词 **eBay Profit Calculator** 保持首位
- meta description = `See true profit after eBay fees, shipping, and item cost. Same sourced rates as our fee calculator, with margin and break-even math.` — 表达净利/盈亏平衡意图，非单纯费用求和，与「算净利而非只算费」口径一致
- 该路由 `wa: true` → 页面附 WebApplication JSON-LD（FinanceApplication、免费 offer）

### 3.2 H1 与首段

- 构建 **R24d G-1 闸门**强制：含 `<section class="faq">` 的页面必须在 `</h1>` 后紧跟恰好一条 `<p class="lead-answer">`，不满足即 BUILD FAIL → 渲染首屏结构确定为 `H1 → lead-answer`；
- 期望 H1 = `eBay Profit Calculator`（变更口径：title/H1 保持主词；以 §6.3 命令在 dist 回填确认）；
- 构建侧预置 lead-answer（scripts/build.mjs `DIRECT` map，仅当正文未自带 `class="lead-answer"` 时注入；数值全部取自 feerates v2026.11.5，verified 2026-11-19）：

  > eBay takes **13.6% of the total amount of the sale** — item price plus shipping charged to the buyer plus sales tax — plus **$0.40 per order** on orders over $10 ($0.30 at $10 or below), so you keep **$86.00 of a $100 sale after fees** — per eBay's official selling fees page, verified Nov 19, 2026.

- 若内容任务写入了自带 lead-answer，则注入跳过，但 G-1 唯一性/位置闸门与 r24 spot matrix（上述三个数字串必须出现在渲染页）仍强制等效证据；
- 官方来源口径：句式 `per eBay's official selling fees page` + 正文 chip-verify 源链；费率取自版本化库（每规则带 official_url 与 verified_date）。本次变更即内容深化任务产出（利润/利润率/盈亏平衡口径 + FAQ 补充），非模板薄页。

### 3.3 FAQ

- FAQPage JSON-LD 由 `faqLd()` 从渲染后 `<section class="faq">` 的 `<details>` 自动提取——schema 与页面同源、不可漂移（构建机制，静态可证）；
- 变体覆盖（`ebay profit calculator` 的 `etsy / fees / profit margin` 等意图词）与本次补充的 FAQ 条目为内容任务产出，在 dist 渲染层按 §6.3 命令回填确认；本文档不对其具体文案做无据断言。

## 4. 门禁 3 — sitemap 收录与 lastModified

- 生成机制（静态可证，scripts/build.mjs）：sitemap.xml 对 routes 每条路由输出 `<url><loc>{canonicalBase}{route}</loc><lastmod>{lastmod}</lastmod></url>`；`/ebay-profit-calculator/` 在 routes 中 → **必然收录**；
- lastmod 语义（R24d T-2，tests/r24.test.mjs 锁定）：与渲染 HTML 内容哈希耦合——内容变化 → lastmod 更新为构建执行日 `BUILD_DATE`；本路由**无 `lm0`** 且本次变更改写了页面内容 → 首次构建即打上构建执行日；
- 期望片段（构建于 2026-12-07 执行时）：

```xml
<url><loc>https://sellfeecalculator.com/ebay-profit-calculator/</loc><lastmod>2026-12-07</lastmod></url>
```

- 全量：`dist/sitemap.xml` 恒 33 个 `<url>`（tests/r24 与 r25 双重断言）；llms.txt 含同页条目，且 llms.txt 本身不入 sitemap、robots.txt 不声明（R24口径）；
- 口径说明：lastmod 字面值 = 构建执行日期。若运行时实际构建晚于 2026-12-07，lastmod 为该执行日——语义仍为「内容变更后的首次构建日期」（哈希耦合不变），验收按运行记录中的实际构建日期判读。

## 5. 本页相关的构建失败闸门（回归防护清单）

1. **R24d G-1**：FAQ 页 H1 后恰一条 lead-answer；非 FAQ 页不得携带 lead-answer；
2. **R22b related 闸门**：`RELATED['/ebay-profit-calculator/'] = ['ebayuk', 'ebayau']`；槽位禁止自链、禁止重复正文已有 href，否则 BUILD FAIL；
3. **R22b 链接预算**：本路由正文 distinct 内链 ≤ 10（article 档），超限 BUILD FAIL；
4. **R25b 覆盖闸门**：llms.txt 组 ↔ sitemap 双向校验，漏页/双列均 FAIL；
5. **版本锁 + pendingVerify**：feerates 版本必须与 site.config 一致；`--strict` 下存在 pending_verify 即 FAIL。

## 6. 内链清单与 dist 回填命令

### 6.1 入链 → `/ebay-profit-calculator/`（源码静态核验，11 项）

| # | 来源 | 位置 / 锚文本 | 证据 |
| --- | --- | --- | --- |
| 1 | 全站 chrome（每页） | 移动端导航 eBay Profit Calculator | scripts/build.mjs header() |
| 2 | 全站 chrome（每页） | 页脚 Tools 列 eBay Profit | scripts/build.mjs footer() |
| 3 | `/ebay-fee-calculator/`（fee hub） | 正文链接 | scripts/build.mjs R24d 预算注释「only +1 used: /ebay-profit-calculator/」 |
| 4 | `/ebay-fee-calculator/trading-cards/` | profit calculator（insertion 段）+ eBay profit calculator →（尾部 CTA），共 2 处 | 页面源码 |
| 5 | `/ebay-spreadsheet-template/` | the calculator behind the spreadsheet | 页面源码 + tests/r24 interlink #16 断言 |
| 6 | `/tiktok-shop-fee-calculator/` | profit calculator methodology | 页面源码 |
| 7 | `/grailed-fee-calculator/` | profit calculator methodology | 页面源码 |
| 8 | `/whatnot-fee-calculator/` | profit calculator methodology | 页面源码 |
| 9 | `/stockx-fee-calculator/` | profit calculator methodology | 页面源码 |
| 10 | `/depop-fee-calculator/` | profit calculator methodology | 页面源码 |
| 11 | `/404.html`（noindex 工具卡） | plat-card 指向本页 | 页面源码（锚文本历史错位，见 §8） |

### 6.2 变更新增入链与本页回链（渲染层回填）

- `home.html`（站点 hub）与 `/paypal-fee-calculator/` 等相关旧页的**新增入链**由内容任务落盘；这两份源文件未包含在本次质检加载上下文中，按以下命令在 dist 回填确认（验收第二条的渲染级证据）：

```bash
# 全站入链来源清单
grep -rl 'href="/ebay-profit-calculator/"' dist --include='index.html' | sort
# hub 与两个相关旧页的入链计数
grep -c 'href="/ebay-profit-calculator/"' dist/index.html dist/ebay-fee-calculator/index.html dist/paypal-fee-calculator/index.html
```

- 本页对 hub 与同类页的**回链**：RELATED 注入保证两张同类计算器卡（`/ebay-fee-calculator/uk/`、`/ebay-fee-calculator/au/`），构建闸门禁止自链/重复；出链全量清单：

```bash
grep -o 'href="/[^"#]*"' dist/ebay-profit-calculator/index.html | sort -u
```

### 6.3 页面首屏与 FAQ 回填

```bash
grep -n '<title>\|<h1>\|lead-answer\|FAQPage' dist/ebay-profit-calculator/index.html
grep -c '<details' dist/ebay-profit-calculator/index.html   # FAQ 条目数（含本次补充）
```

### 6.4 sitemap 回填

```bash
grep -n 'ebay-profit-calculator' dist/sitemap.xml   # 期望：lastmod == 构建执行日（2026-12-07）
grep -c '<url>' dist/sitemap.xml                     # 期望：33
```

## 7. 验收对照表

| 验收项 | 证据位置 | 状态 |
| --- | --- | --- |
| build 通过（required check） | §1 命令 + 期望输出；任务运行记录 | 运行时执行记录 |
| test 全通过、原有计算器无回归（required check） | §2 测试集映射；任务运行记录 | 运行时执行记录 |
| sitemap 含该页且 lastmod = 内容修改日期 | §4 机制 + 期望片段 + §6.4 | 静态机制已证；字面值随构建执行日 |
| title/H1 主词保持；首段覆盖净利意图；真实方法 + 官方来源 | §3.1–3.2（title/desc、G-1、lead-answer 机制、源链口径） | 静态可证 |
| FAQ 补充并自然覆盖搜索变体；非模板薄页 | §3.3 + §6.3 渲染回填 | dist 回填确认 |
| hub 与 ≥2 个相关旧页入链；本页回链 hub 与同类页 | §6.1（11 项静态核验）+ §6.2 回链机制与命令 | 大部分静态已证；home/paypal 入链渲染回填 |

## 8. 备注

- 本文档为质检任务唯一落盘产物，位于 writable claims（`docs/shipsite/changes/2026-12-07-ebay-profit-calculator/**`）内；未改动任何源码、测试或构建文件；
- 历史遗留（非本变更范围，未改动）：`src/pages/404.html` 指向 `/ebay-profit-calculator/` 的工具卡锚文本为「Etsy / Poshmark / Mercari」，与目标页不符，建议后续内容修复单独处理；
- `scripts/.lastmod.json` 为 gitignored 构建状态：全新 checkout 的首次构建中，除带 `lm0` 的路由（仅 `/ebay-fee-calculator/`，2026-12-02）外，其余路由 lastmod 均为构建执行日——与本页语义一致，不影响验收判读。
