# Outline — /amazon-fba-fee-calculator/ (strat-2026-12-07-935870aa)

- **Change**: 增长策划 · 12月7日（strat-2026-12-07-935870aa）
- **角色**: tool_variant 工具专页
- **目标关键词**: `amazon fba fee calculator`（月量 1500，难度 40）— 现有页面均不服务该词，全新垂直长尾
- **转化路径**: 工具即时出结果 → 相关费用计算器内链 → 提示保存/对比；**免费、无付费墙时刻**（与全站一致）
- **验收**: 新页上线、标题与内容服务该关键词、含计算器与 FAQ、与站内相邻计算器互链

## 0. 页面模板（沿用现有 tool 页约定）

参照 `src/pages/ebay-fee-calculator.html` / `etsy-fee-calculator.html` / `shopify-fee-calculator.html` 的既有结构：

1. crumbs：`<a href="/">Home</a> › Tools › Amazon FBA Fee Calculator`
2. `<h1>`（见 §1）
3. hero-sub 一句话价值主张 + verified badge（`✓ Rates verified … · vX — how we verify`，链接 `/methodology/`）
4. `<section class="card calc-card" data-calculator="amazon_fba">` 计算器卡（引擎 `FeeEngine.calc('amazon_fba', FEES, inputs)`，费率进 versioned rate library，如 `platforms.amazon_fba`）
5. geo-answer「Quick answer」块
6. 内容章节（见 §3–§6）
7. `<section class="faq">` FAQ（见 §7）
8. 内链 + 转化 CTA（见 §8）

## 1. 标题与 Meta（服务关键词）

- **Title**: `Amazon FBA Fee Calculator — Referral, Storage & Fulfillment Fees`
- **H1**: `Amazon FBA Fee Calculator`
- **hero-sub**: 按 FBA 费用四件套逐行拆解一笔销售——referral fee、月仓储费、入仓费、配送费——每一行都带官方来源链接，即时显示 You keep。
- URL: `/amazon-fba-fee-calculator/`（尾斜杠，与站内一致）

## 2. 计算器模块（calc-card 内的输入）

即时出结果，integer-cents half-up per fee line，与 `src/js/engine.js` 全站引擎约定一致：

- **Item price**（sale price，USD）
- **Category → referral fee rate**：下拉，按类目给率（多数类目 **~15%**，如 8%–15.45% 区间；最低价保护 minimum referral fee 按类目 $0.30 起）——数据走 feerates 按类目表
- **Fulfillment channel**：FBA small standard / large standard / oversize（决定配送费 pick & pack 档位）
- **Item weight & dimensions**（尺寸分段判定）
- **Storage: cubic feet × duration**（月仓储费；Q4 高峰费率可选 toggle）
- **Inbound placement**：单点入仓 / 分仓（Amazon 入仓费 inbound placement service fee）

结果表（fee-lines 表 + net-row「You keep」）：每行 label + amount + srcline 官方来源链接 + chip-verify 日期。

## 3. 章节：The FBA fee stack（四条费用线）

对标 ebay 页「What this eBay fee calculator includes」+ etsy 页「The full fee stack」的表格模式：

| Fee | 规则 | 备注 |
|---|---|---|
| Referral fee | 多数类目 ~15%（按类目 8%–15.45%），minimum referral fee 按类目 | base: item price（不含税的售价） |
| FBA fulfillment fee | small standard / large standard / oversize 按重量档 | per unit，pick & pack |
| Monthly inventory storage | 每立方英尺月费，1–9 月 vs 10–12 月（Q4）两档 | 体积计费 |
| Inbound placement service fee | 单点/分仓入仓费，按尺寸分段 | 新卖家豁免窗口注明 |

## 4. 章节：Per-category referral fees（~15% 按类目详表）

data num 表：类目 / referral rate / minimum fee / verified chip。核心叙事：**「大多数类目就是 15%」**——这是搜索意图里最常被问的点，也是 generic 竞品计算器最常抄错的部分（类目例外与 minimum fee）。

## 5. 章节：Monthly storage fees（月仓储费）

1–9 月与 10–12 月（Q4 peak）费率两档表 + 一个 engine-computed 算例（如 1 cu ft 小标准件存 3 个月的成本），并注明长期仓储附加费（aged inventory surcharge）为 not_modelled、仅披露（与全站 not_modelled 契约一致）。

## 6. 章节：Amazon FBA vs eBay vs Etsy（对比）

- 三平台同价算例表（如 $50 / $100 售价，engine-computed：FBA 四条费用线 vs eBay 13.6%+$0.40 vs Etsy $0.20+6.5%+3%+$0.25）
- 叙事要点：Amazon 的 referral fee 已含支付处理（同 eBay，无单独 processing line）；FBA 配送费是「卖家承担的物流成本」而非平台佣金——对比时口径要对齐
- 内链到 `/compare/`（8 平台排位）与 `/ebay-fees-vs-shopify/` 类对比页

## 7. FAQ（section.faq，details/summary，首个 open）

1. **How much does Amazon FBA charge per sale?**（referral ~15% + fulfillment + storage + inbound，给一笔 $50 算例）
2. **What is Amazon's referral fee?**（~15% 按类目，最低费）
3. **How much are FBA monthly storage fees?**（两档费率 + 体积算法）
4. **Does the referral fee include payment processing?**（是——同 eBay 口径）
5. **Is FBA cheaper than eBay or Etsy?**（取决于价格带与物流成本，链接对比章节）
6. **Is this Amazon FBA fee calculator free?**（是——无账号、无注册、无限制，全浏览器端运行；免费无付费墙时刻）
7. **Are these rates current for 2026?**（versioned rate library + verified 日期 + `/changelog/`）

## 8. 内链与转化路径

- **计算器结果下方 cta-compare**：`One input, 8 marketplaces + your own store, ranked by true payout` → `/compare/`
- **相邻计算器互链（互惠：本页上线后相邻页可回链）**：
  - `/ebay-fee-calculator/` · `/etsy-fee-calculator/` · `/shopify-fee-calculator/`（同簇 tool_variant）
  - `/paypal-fee-calculator/`（FBA 之外的自发货收款）
- **保存/对比提示**：结果区 errline 行复用现有模式：`Fees change — get an email when they do`（data-waitlist-open="fee-alert"）+ `Found an error? Report it`（mailto:contact@sellfeecalculator.com）
- 文末 cta-compare（ghost 样式，参照 etsy 页 pricing-template CTA）：提示保存结果 / 加入对比

## 9. 数据与引擎落点（后续 Task）

- `data/feerates.*.json` 新增 `platforms.amazon_fba`：referral fees 按类目（含 minimum）、fulfillment 分档、storage 两档、inbound placement——每条带 `source.official_url` + `verified_date`（无继承，遵守 conventions.source_inheritance）
- `src/js/engine.js` 新增 `calculators.amazon_fba`（integer-cents half-up per fee line，净额 = price − fees；storage 为 per-month 显示行）
- 站内索引/导航/compare 行的接入由页面 Task 一并处理（本 Task 不动）

## 10. 不做（out of scope，页面披露即可）

- 长期仓储附加费（aged surcharge）、移除费（removal/disposal）、退货处理费、广告费、月度专业卖家订阅 $39.99——列为 not_modelled 注记，不进计算器默认行
