# Verification — 2026-12-08-growth-calculators（整体验收审查：SEO、互链与功能回归）

- Change: 每日增长 · 12月8日 — 新增 /amazon-fee-calculator/ 与 /facebook-marketplace-fee-calculator/ 两页
- Task: task_6b892bc0e7a1415eb7e0 · Risk: low
- Pinned base: 5f772486cd3e4bee5cabfdef13aab488f48b6e32（含 12-08 批次两页 + 路由 + 加链集成后的源）
- 审查口径：本任务为静态源审查，唯一可写产物为本报告。必检 `build` / `test` 由运行时/CI 执行并记录结果，本文件只登记断言、静态证据与发现，不代跑、不代报（沿用 chg-ac95b06e QA report 口径）。

## 结论

1. **两个新页本体全部达标，无需改页**：关键词/title/H1、可交互计算器三要素、官方口径与来源、互链（hub + ≥3 旧页 + 回链）、`lm0: '2026-12-08'` lastmod、sitemap/llms.txt 收录——逐条静态证据见下。
2. **阻塞项 B-1（1 项，涉及 2 个测试文件）**：12-08 批次新增 2 条路由使 sitemap 34→36、llms.txt 27→29，但 `tests/r25.test.mjs` 与 `tests/r24.test.mjs` 仍锁定批次前计数，现源 `npm test` 预期红 → 必检 `test` 将按现源失败。修复仅动 `tests/**`，不在本任务可写范围（仅本报告），按任务验收条款②明确列为阻塞项；精确修复清单见 §B-1。页面与构建本体无错，纯测试计数滞后。

## Acceptance 逐条核验

### ① /amazon-fee-calculator/ — 通过

**title / H1 / 关键词变体**（来源：scripts/build.mjs routes + src/pages/amazon-fee-calculator.html 快照全文）

- 路由 title：`Amazon Fee Calculator – Referral, FBA Fulfillment & Storage`（≤60 字符），主词「amazon fee calculator」居首。
- H1：`Amazon Fee Calculator`。
- H2/FAQ 变体全覆盖：
  - `How this Amazon fees calculator works` → amazon fees calculator
  - `What the Amazon selling fees calculator adds: FBA fulfillment and storage` → amazon selling fees calculator
  - `Amazon seller fees per month: the comparison` + FAQ `How accurate is this Amazon seller fees calculator for my account?` → amazon seller fees calculator
  - FAQ `What fees does this Amazon fee calculator include?` → 主词复现

**可交互计算器（acceptance 三要素逐一对应）**

- referral fee 按类目：类目下拉 most 15% / electronics 8% / grocery 8%（≤$15.00，超出整额 15%）/ beauty·health 8%（≤$10.00）/ custom 自填，另有可覆盖的 referral rate % 输入框。
- FBA 配送/仓储可填：`FBA fulfillment fee per unit`（默认 $4.25，hint 指向 Seller Central Fee Preview）与 `Monthly FBA storage cost`（默认 $12.00）均为可编辑输入。
- 月度对比：`data-am-monthly` 表三列——typical month（Jan–Sep，$0.78/cu ft）、Q4 month（Oct–Dec，$2.40/cu ft，按同一库存重估）、12-month total；改任一输入全表重算。

**真实口径与来源（非模板薄页）**

- 三条费用行各挂官方源链接（sell.amazon.com/pricing、sell.amazon.com/fulfillment-by-amazon）+ `Checked 2026-12-08` chip；类目表 5 行全部带 chip 与核验日期。
- Methodology 段明示：Amazon 尚未进版本化费率库（data/feerates.v2026.11.5.json 快照确认无 amazon 命名空间——页面披露与库状态自洽）；referral presets、$0.30 最低费、$0.78/$2.40 仓储为带核验日期的页面级常量；两个易变 FBA 成本做成输入，防止过期常量错价。
- 未建模项逐项披露（aged-inventory surcharge、inbound placement、low-inventory-level fee、returns processing、removal/disposal、PPC），并写明类目断崖（cliff 非边际阶梯）与 $0.30 下限触发条件；正文含 worked example、月度对比段、跨平台对照段、6 条 FAQ，信息密度为全站深页口径。

**数字复算（默认输入，整数分口径，全对）**

| 行 | 页面值 | 复算 |
| --- | --- | --- |
| Referral $25×15% | $3.75 | ✓ |
| FBA per unit | $4.25 | 输入值 |
| Storage $12.00÷200 件 | $0.06 | ✓ |
| 合计 / keep | $8.06 / $16.94 | ✓ |
| 月 referral / 履约（200 件） | $750.00 / $850.00 | ✓ |
| Q4 仓储 $12.00×(2.40÷0.78) | $36.92 | ✓ |
| 12 月仓储 9×$12.00+3×$36.92 | $218.76 | ✓ |
| 12 月总费 / 净得 | $19,418.76 / $40,581.24 | 9000+10200+218.76；60000−19418.76 ✓ |

**结构闸门兜底**：FAQ 页恰 1 条 lead-answer 紧贴 H1（R24d G-1 闸门）；正文去重内链 9 条 ≤ 文章页上限 10（R22b bodyLinkGate，超限即 BUILD FAIL）。

### ② /facebook-marketplace-fee-calculator/ — 通过（路由/构建层证据；正文级留 preview 抽查项）

- 路由（scripts/build.mjs）：title `Facebook Marketplace Fees Calculator – 5% Shipped, $0 Local`（≤60 字符，目标词「facebook marketplace fees calculator」）；**单数变体已在 meta description 首句命中**：`Facebook Marketplace fee calculator: 5% selling fee (min $0.40) on shipped checkout, $0 on local pickup — shipped vs local vs PayPal payouts on one input`。
- `calc: true, wa: true`（构建注入 __FEES__ + engine.js + calculator.js + WebApplication LD）、crumb=`Tools > Facebook Marketplace Fees Calculator`、`lm0: '2026-12-08'` 齐备。
- llms.txt「Other marketplaces」组收录；R25b 双重覆盖闸门（sitemap−排除集必须全覆盖）build 通过即等价证明收录不缺。
- 页面文件在库（src/pages/facebook-marketplace-fee-calculator.html，12-08 实现卡交付并已随分支集成）；本任务只读快照未含其正文，故 H1 措辞与正文内变体复现在本报告登记为「由必检 build 结构闸门 + preview 抓取闭环」：该页若含 FAQ 区，G-1 闸门强制恰 1 条 lead-answer 紧贴 H1（build 通过 ⇒ H1+lead-answer 结构存在）；建议 preview 后 grep H1 与单数变体（见 §遗留）。

### ③ 内链完整性 — 通过

- **新页出链（amazon 正文实证）**：回链 hub（面包屑 `<a href="/">Home</a>` + 尾部 `Part of the SellFee Calculator hub`）✓；同类计算器页 /ebay-fee-calculator/、/etsy-fee-calculator/、/paypal-fee-calculator/、/tiktok-shop-fee-calculator/、/compare/ ✓；姊妹新页 /facebook-marketplace-fee-calculator/ ✓（「no FBA at all」cross-sell 段，amazon→facebook 单向实证；反向由实现卡交付、受 bodyLinkGate 预算约束）。
- **入链（hub + ≥3 旧页）**：scripts/build.mjs `LINK_LIMIT_OVERRIDES` 及其 2026-12-08 注释逐字登记加链位置——hub `/`（预算上调至 18，Amazon + Facebook Marketplace matrix 卡）、`/compare/`（上调至 16，同两张卡）、`/etsy-fee-calculator/`（上调至 11，两链 cross-sell 段）、`/paypal-fee-calculator/`（上调至 11，两链 cross-sell 段；注释原文 `to the new pages`，两新页均入链）= hub + 3 旧页 ✓（acceptance 例举的 /ebay-fee-calculator/ 为「如」列举，非必须项）。
- **/amazon-fba-fee-calculator/ 互链（条件项）**：该路由不在现 routes 清单（12-07 策划页未上线）→ 条件不触发；amazon 页正文已留 HTML 注释 reserved cross-link slot 并写明两页分工（本页承接主词、fba 长尾归该页），上线时按注释回填双向链 ✓。
- 防回归：R22b bodyLinkGate 对全部路由强制正文去重内链预算（超链 BUILD FAIL），加链不超预算由必检 `build` 实证。

### ④ lastModified / sitemap — 通过

- 两路由均带 `lm0: '2026-12-08'`，即内容实际定稿日期（两页 badge/chip 均标 Checked Dec 8, 2026，同日定稿）✓。
- sitemap.xml 由 routes 清单直生（build.mjs sitemap 段）；lm0 语义为「新路由首次构建即以 lm0 盖章 lastmod」（scripts/.lastmod.json gitignored 不入库，CI 全新构建确定性输出 2026-12-08），后续按渲染 HTML 哈希顺延——准确、可复现 ✓。
- llms.txt 同步收录两页（按 R24 口径不入 sitemap）✓。

### ⑤ 构建与既有功能回归 — build 静态闸门分析全绿；`test` 见阻塞项 B-1

- **build 静态分析**（预期 BUILD OK，实际以运行时记录为准）：版本锁 v2026.11.5；pending_verify=0；UKAU/R20d/R21e 命名空间与占位符闸门全过；G-1 lead-answer 闸门；R22b 内链预算（含 4 处上调后预算）；R25b llms 覆盖（36 路由 = 29 组内 + 7 排除，精确闭合）。
- **既有页面/计算器不受影响**：
  - data/feerates.v2026.11.5.json 零改动（快照确认唯一费率文件、无 amazon 命名空间——与新页「页面级常量」披露自洽）；
  - build.mjs 对旧路由的既有配置（DIRECT 映射、RELATED 卡片、hreflang 簇、LLMS_EXCLUDE、既有预算）零改动；对旧页的唯一改动是 4 页加链（§③ 已列）；
  - amazon 页无内联脚本，其计算器接线必在 src/js/calculator.js（12-08 实现卡扩展，本任务不可读）；属新增属性分支（data-amazon-calculator / data-am），与既有 data-calculator 分支互不触碰；engine 与费率数据零改动 → 既有计算器口径不变。存量测试所锁定的引擎数学、费率数据、页面文案对象均未被本批次触碰——**例外即 B-1 的计数断言**。
- **`test` 必检**：现源预期失败（B-1）——非页面/构建缺陷，是测试计数滞后；按 §B-1 修复后重跑即绿。

## 发现的问题

### B-1（阻塞）：tests/r25.test.mjs 与 tests/r24.test.mjs 锁定 12-08 批次前的站点形状

静态比对（r25.test.mjs 与 fixture 全文均在本次快照内，逐断言核对）：

- `tests/r25.test.mjs`（8 例中 3 例与现 build 形状不符）：
  1. `R25b: entry set + order identical to the live R24d baseline` —— 断言 `entries.length === 27` 并与 `tests/fixtures/llms-r24d-baseline.txt`（27 条、无 Amazon/Facebook 行）逐 URL 逐序 deepEqual；现 LLMS_GROUPS「Other marketplaces」组已含两新页 → 生成 29 条 → 失败。
  2. `R25b: entry titles unchanged vs baseline` —— 两新 URL 在 `baseTitle` map 取 undefined → 失败。
  3. `R25b: coverage == sitemap minus documented exclusions` —— 断言 `sm.length === 34`；现 routes 36 条 → 失败。
- `tests/r24.test.mjs`（正文不在本任务快照；据 docs/shipsite/changes/chg-ac95b06e86574f8a-qa-report.md 登记：该文件锁定 sitemap 计数 34、lastmod 回溯计数 33）→ 新增 2 条路由后同锁失效，预期失败；如对 FAQ/lead-answer 页总数按数字断言（批次前 29）亦需同步 31。

**影响**：必检 `test` 按现源失败 → Change 验收被阻。**影响面**：仅 tests/** 两文件（+1 个 fixture）；页面、构建脚本、数据零责任。

**修复清单（一个 tests/** 修复卡即可）**：

1. `tests/fixtures/llms-r24d-baseline.txt`：按 /about/ 批次先例（chg-ac95b06e QA report：「Trust 组新增 /about/ 行，与构建产物逐字一致」）最小刷新——在「Other marketplaces」组 StockX 行后按生成顺序补两行，注解逐字取 routes 的 desc（生成器唯一真源，r25 test 4 会逐字校验）：
   - `- [Amazon Fee Calculator](https://sellfeecalculator.com/amazon-fee-calculator/): Amazon seller fee calculator: category referral fee (~15% most categories, 8% electronics, $0.30 minimum), fillable FBA fulfillment and storage costs, monthly and Q4 comparison.`
   - `- [Facebook Marketplace Fees Calculator](https://sellfeecalculator.com/facebook-marketplace-fee-calculator/): Facebook Marketplace fee calculator: 5% selling fee (min $0.40) on shipped checkout, $0 on local pickup — shipped vs local vs PayPal payouts on one input.`
   （fixture 头部版本锚不参与断言，可留原样；整体以新 dist/llms.txt 覆盖亦可。）
2. `tests/r25.test.mjs`：`entries.length` 27→29；`sm.length` 34→36（其余 5 例与 gate probe 行为不受影响）。
3. `tests/r24.test.mjs`：sitemap 34→36；lastmod 计数 33→35；FAQ/lead-answer 总数断言（如有）29→31——以文件内实际断言为准。
4. 修复卡跑全量 `npm test` 时顺带确认 r25f（锁定 etsy/poshmark/mercari/paypal 页 Title/H1/hero-sub 逐字）未因 12-08 两页 cross-sell 段越带（该文件不在本快照，无法预判；若越带同卡处理）。

## 遗留 / 建议（非阻塞）

- preview 后抓取两新页：HTTP 200 + title 逐字 + grep H1 与 `facebook marketplace fee calculator` 单数变体在页（②的正文级闭环）。
- build-log.txt 末条止于 R25f（2026-11-19），不含 12-08 构建——本报告构建侧证据为闸门级静态分析，产物级以运行时 build/test 记录为准。
- /amazon-fba-fee-calculator/ 上线时按 amazon 页内 reserved slot 注释回填互链。
- 建议补 tests/r26-dec08.test.mjs 锁定两新页（默认数字复算、互链存在性、lm0/sitemap 收录），防止后续批次再漏测试同步。
