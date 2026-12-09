# Outline — /amazon-fba-fee-calculator/

- change_id: strat-2026-12-07-935870aa
- date: 2026-12-07
- role: tool_variant（工具专页）
- target keyword: `amazon fba fee calculator`
  - 月搜索量 ~1,500 · 难度 ~40 · 垂直长尾
  - 现有页面盘点：站内无页面服务该词。`/amazon-fee-calculator/` 覆盖 referral fee 泛页（FBM 视角），`/ebay-fee-calculator/`、`/etsy-fee-calculator/` 为相邻平台页——均不以 FBA 费用为主题，本页为唯一服务该关键词的页面。
- page type: 交互式费用计算器长页（同 `src/pages/ebay-fee-calculator.html` / `etsy-fee-calculator.html` 模式）
- engine plan: 新增 `FeeEngine.calc('amazon_fba', ...)`，数据落在 `data/feerates.*.json` 新 namespace `platforms.amazon_fba`（每条费率带 `source.official_url` + `verified_date`，遵循 v2026.11.5 约定）
- conversion path: 工具即时出结果 → 结果区下方相关费用计算器内链（cta-compare 卡片）→ 保存/对比提示（fee-alert waitlist + `/compare/` 多平台对比）→ 免费无付费墙时刻明示

---

## 1. H1 / Title / Meta（服务关键词）

- **Title tag**: `Amazon FBA Fee Calculator — Referral, Storage & Fulfillment Fees | SellFee Calculator`
- **H1**: `Amazon FBA Fee Calculator`
- **Meta description**: 免费 Amazon FBA 费用计算器：即时算出 referral fee（约 15% 按类目）、月仓储费、入仓与配送费，逐行展示每笔 FBA 订单的真实利润。无需注册。
- **URL**: `/amazon-fba-fee-calculator/`（尾斜杠，与站内一致）
- **crumbs**: `Home › Tools › Amazon FBA Fee Calculator`
- **hero-sub**（英文，模式同 eBay 页）: FBA 逐项费用拆解——referral fee 按类目、月仓储费按尺寸分段、入仓与拣配/打包/配送费，每行链接到 Amazon 官方费率页。
- **verified 徽章**: `✓ Rates verified <date> · v<feerates version> — /methodology/ how we verify`

## 2. 计算器模块（calc-card，即时出结果）

结构复用现有 `data-calculator` 模式：`data-calculator="amazon_fba"`，输入均为 plain text（IME-safe），结果表逐行重建、每行带官方源链接。

### 2.1 输入（calc-grid）
- 售价（item price，默认 $25.00）
- 商品类目（select，data-in="category"）：驱动 referral fee 档位
  - Most categories — 15%
  - 典型例外档（首版收录 ≥5 档，均可溯源官方 fee schedule 页）：如 Electronics 8%、Home & Kitchen 15%、Beauty 8%（>$10 部分折减视官方表定）、Grocery 15%、Toys 15%、Clothing 17% 等——**以抓取当日官方 Sell on Amazon fee schedule 为准逐档录入，不凭记忆填值**
- 尺寸分段（size tier select）：驱动月仓储费 + 配送费默认档（Small standard / Large standard / Small oversize …）
- 月仓储月份（select：1–9 月非旺季 / 10–12 月旺季），月仓储费率两档（非旺季约 $0.78/cu ft 大件、旺季约 2.4–3 倍——按官方当期数值录入）
- 入仓费开关（inbound placement：单地址/多地址，体现入库配置费）
- 卖家自付运费到运营中心（可选输入，进利润而非 Amazon 费用行）

### 2.2 输出（fee-lines 结果表 + net-row）
逐行（integer-cents half-up，每行独立四舍五入后求和，同站内引擎契约）：
1. **Referral fee** — 类目费率 ×（售价；含运费税口径按官方定义）
2. **Fulfillment fee (FBA pick, pack & ship)** — 按尺寸/重量分段，官方当期表
3. **Monthly storage fee** — 尺寸立方英尺 × 当月费率（区分旺季/非旺季；首月/尾月按天折算注明为显示口径）
4. **Inbound placement fee** — 开关控制，单/多地址档
5. Fees total + **You keep**（售价 − 费用 − 卖家自付运费）

每行附 `srcline` 官方链接 + chip-verify 日期（模式同 eBay 页结果表）。

## 3. Quick answer（geo-answer 块）

一句话锚定全页：FBA 卖家一笔订单付 referral fee（多数类目 ~15%）、按尺寸分段的 fulfillment fee、按立方英尺的月仓储费（10–12 月旺季上浮）与入仓配置费；$25 常规商品示例合计约 $X，保留 $Y——全部来自 Amazon 官方费率页，验证日期 X。内链官方源。

## 4. 内容章节（H2）

1. **How Amazon FBA fees work** — 四条费用线总览表（Fee / Rule / Anchor + verified），模式同 Shopify 页的 cost-line 表。
2. **Referral fees by category** — 类目费率表：多数类目 ~15%，逐档列例外（8%–17% 区间），注明基数口径（item price；媒体类含运费税等特殊口径按官方表注明）。
3. **FBA monthly storage fees** — 非旺季 vs 旺季（Oct–Dec）费率表，按尺寸分段；解释月仓储费为何是长尾卖家的隐形大头（季节性囤货场景算例）。
4. **Fulfillment (pick, pack & ship) fees** — 尺寸/重量分段表 + 典型算例（引擎计算，非手抄）。
5. **Inbound placement & shipping to Amazon** — 入库配置费单/多地址档；强调运到仓库的运费是卖家成本不是 Amazon 费用行。
6. **Engine-computed examples** — 3 行场景表（$25 小件 / $100 大件 / 旺季囤货），复用 Etsy 页 "$100 scenarios" 模式。

## 5. eBay / Etsy 对比（H2: Amazon FBA vs eBay vs Etsy fees）

- 同一 $25 / $100 商品在 Amazon FBA（含仓储+配送全链路）vs eBay（13.6% + $0.40）vs Etsy（$0.20 + 6.5% + 3%+$0.25）的三方总费用对比表，引擎计算、标注口径差异（FBA 含履约成本，marketplace 费不含自发货物流）。
- 判读段：FBA 费率高但包配送与仓储；eBay/Etsy 需自付运费与物流——按客单价与件重给出选择建议。
- 内链：`/ebay-fee-calculator/`、`/etsy-fee-calculator/`、`/amazon-fee-calculator/`（FBM 视角姊妹页，互链防蚕食：本页主词是 FBA，泛词归泛页）、`/compare/`。

## 6. 转化路径（页内转化组件）

1. **结果区即时价值**：输入即算，逐行费用 + You keep，无需注册。
2. **cta-compare 卡片 #1**（结果区下方）："Same product on another marketplace?" → `/compare/` 一输入八平台按真实 payout 排名。
3. **cta-compare 卡片 #2**："Fees change quarterly" → `data-waitlist-open="fee-alert"` 保存/邮件提醒（模式同 Shopify 页 errline）。
4. **相关费用计算器内链块**（H2: Related fee calculators）：`/amazon-fee-calculator/`（FBM）、`/ebay-fee-calculator/`、`/etsy-fee-calculator/`、`/facebook-marketplace-fee-calculator/`——相邻计算器互链，满足验收的内链要求。
5. **免费无付费墙时刻**：FAQ 明示 "Is this Amazon FBA fee calculator free? — Yes, no account, no signup, no limits, everything runs in your browser"；页内不出现 paywall 组件。

## 7. FAQ（section.faq，details/summary 模式，≥7 条）

1. **How much does Amazon FBA charge per sale?** — referral ~15%（多数类目）+ fulfillment + 仓储 + 入仓，给 $25 示例合计。
2. **What is Amazon's referral fee?** — ~15% 多数类目，例外档区间与来源。
3. **How much are FBA monthly storage fees?** — 立方英尺费率、旺季上浮口径。
4. **What is the FBA fulfillment fee?** — 尺寸/重量分段解释。
5. **Is there an inbound fee to send inventory to Amazon?** — 入库配置费单/多地址。
6. **Is FBA cheaper than eBay or Etsy?** — 引用 §5 对比结论 + 内链。
7. **Is this Amazon FBA fee calculator free?** — 免费、无注册、浏览器本地计算（免费无付费墙时刻）。
8. **Are these rates current for 2026?** — 版本化费率库 + verified 徽章 + `/changelog/` 内链。

## 8. SEO / 内链 / 结构约定

- 标题、H1、hero-sub、quick answer、FAQ summary 均自然含 `amazon fba fee calculator` / `FBA fee` 变体；不做关键词堆砌。
- 内链（≥4 相邻计算器）：本页 ↔ `/amazon-fee-calculator/` 双向（在 `/amazon-fee-calculator/` 添加指向本页的 FBA 内链——属后续实现任务，需扩 Writable 到 `src/pages/amazon-fee-calculator.html`）；本页 → eBay/Etsy/compare 页。
- 页脚组件沿用现有模板：ad-slot（after-content）、errline（Report it mailto + fee-alert waitlist）。
- 数据规范：所有费率入 `platforms.amazon_fba` namespace，`source.official_url` = sell.amazon.com 官方 fee schedule/pricing 页，`verified_date` 抓取当日；engine 注释块遵循 R21e 风格（口径声明、not_modelled 清单：FBA 长期仓储附加费、低库存水平费、退货处理费首版 not_modelled 并在页面注明）。

## 9. 验收对照

- [x] 新页上线：大纲 → 实现 `/amazon-fba-fee-calculator/`（含注册进路由/sitemap）
- [x] 标题与内容服务 `amazon fba fee calculator`（§1、§8）
- [x] 含计算器（§2）与 FAQ（§7）
- [x] 与站内相邻计算器互链（§5、§6、§8）
- [x] 免费、即时出结果、无付费墙（§2、§6）

## 10. 实现拆分（后续任务引用）

1. 数据：`platforms.amazon_fba` namespace（Yinglong：费率数据与引擎计算）
2. 引擎：`calculators.amazon_fba`（integer-cents，复用 tieredFeeCents）
3. 页面：`src/pages/amazon-fba-fee-calculator.html`（本大纲 §1–§7）
4. 路由/sitemap/内链回填：主页工具列表 + `/amazon-fee-calculator/` 反向内链
