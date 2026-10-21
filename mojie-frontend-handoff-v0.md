# mojie-frontend-handoff-v0 — sellfeecalculator.com R8

仓库：`/root/projects/sellfeecalculator`（git 已 init，user=mojie，无 remote）
真源：`/root/.hermes/mo/ebay-fee-calculator/moshu-contract-v1.md`（R7 契约，唯一真源）+ `data/feerates.v2026.10.1.json`

## 1. 源码路径

```
site.config.json          # 版本 v2026.10.1、canonical https://sellfeecalculator.com、GA4/Plausible id
package.json              # build / build:strict / test / deploy 脚本
src/pages/                # 12 内容页 + 404 + affiliate-disclosure（正文片段，构建期套壳）
src/css/site.css          # Ledger Paper 主题（红费用/绿净得/FEES TOTAL），头部 "Do not redesign here"
src/js/engine.js          # 费用引擎，UMD，纯函数零 DOM，契约 §3.2 规范数学
src/js/{main,calculator,compare,history,waitlist,analytics}.js
data/feerates.v2026.10.1.json  # R7 交付原件拷贝（勿手改；换版走 R7）
scripts/build.mjs         # SSG：套壳/令牌归一/sitemap/robots/哈希资产/费用 JSON 注入
scripts/validate-feerates.mjs  # 契约 §3.3 校验门（版本锁/data_hash 漂移/source 锚点/pending/--strict）
scripts/port-mocks.py     # 一次性移植脚本（已完成使命，留档）
worker/worker.js          # 静态资产 + POST /api/waitlist（契约 §5 全量）+ www→apex 301 + 尾斜杠 + workers.dev noindex
worker/schema.sql         # D1 waitlist 表（§5.6：first_feature/interests JSON/UNIQUE(email)）
wrangler.toml             # run_worker_first=true、ASSETS ./dist、D1/KV 绑定（id=PLACEHOLDER，见 §5）
public/{robots.txt,favicon.svg}
tests/engine.test.mjs     # 契约 §10 全部 38 组用例 + 结构断言，共 39 测试
```

## 2. 构建命令

- `npm run build` — validate-feerates → build.mjs；产物 `dist/`（12 页 + 404 + affiliate-disclosure + assets/ + data/fees.<hash>.json + sitemap.xml + robots.txt）
- `npm run build:strict` — 同上，但存在 pending_verification 即 FAIL（生产门，当前正确地 FAIL：7 条 pending，属 R7/数据侧清理项）
- `npm test` — node --test tests/，**39/39 全绿**（38 组手算用例 + source 锚点结构断言）
- 部署前置（未执行，待确认）：
  1. `wrangler d1 create ebay-fee-db` → 回填 wrangler.toml `database_id`
  2. `wrangler kv namespace create RATELIMIT` → 回填 `id`
  3. `wrangler d1 execute ebay-fee-db --file worker/schema.sql --remote`
  4. `wrangler deploy`（首次=workers.dev 预览域名；自定义域 sellfeecalculator.com 接入留待 R11）
- `wrangler deploy --dry-run` 已验证通过（42 文件、4.17 KiB worker、绑定识别正常）

## 3. 本地预览

```bash
npm run build
cd dist && python3 -m http.server 4173   # 或 npx wrangler dev（含 worker 逻辑：301/noindex/waitlist）
```
浏览器冒烟已过（headless，2026-10-17）：见 §6 验证日志。

## 4. 路由

| 路径 | 页面 |
|---|---|
| `/` | 首页（内嵌 most 类别计算器 + 历史 + 平台卡） |
| `/ebay-fee-calculator/` | 全类别（collectible_cards/books_media/womens_bags/jewelry/watches_pa/athletic_shoes/most…） |
| `/ebay-profit-calculator/` | 利润版（含 item cost） |
| `/etsy-fee-calculator/` `/poshmark-fee-calculator/` `/mercari-fee-calculator/` `/ebay-paypal-fee-calculator/` | 单平台 |
| `/compare/` | 9 行比价：8 marketplaces + "Your own store (Shopify Basic)"（月单量输入常驻默认 30、月付/年付切换、低于回本线垫底+提示；纯客户端） |
| `/ebay-fees-vs-own-website/` | R14c 枢纽决策页（速答块/eBay费率画像/自建站成本/回本表/决策树/FAQ6；JSON-LD=FAQPage+BreadcrumbList；骨架文案待 mob-hub-content-v1.md 回填，数字引库勿改） |
| `/ebay-1099-k/` `/ebay-spreadsheet-template/` `/methodology/` `/changelog/` | 内容页 |
| `/affiliate-disclosure/` | 联盟披露（新增；法律页路由见 §7） |
| `/*` 404 | worker `not_found_handling=404-page` |

尾斜杠规范 + www→apex 301 由 worker 处理（依赖 `run_worker_first=true`，已设）。

## 5. 静态资源与全局契约

- 哈希资产：`/assets/site.<hash>.css`、`/assets/<name>.<hash>.js`；费用数据 `/data/fees.<hash>.json` 构建期注入 `window.__FEES__`
- 全局：`window.__FEES__`、`window.__SFC_PROD_HOST__`、`window.__SFC_GA4__`、`window.__SFC_PLAUSIBLE__`、`window.sfcTrack`、`window.sfcToast`、`window.sfcHistory`
- 分析脚本仅生产域加载（analytics.js 判 `location.hostname`）；workers.dev 预览对 GA4/Plausible 零请求；worker 端 workers.dev 加 `X-Robots-Tag: noindex`（双保险）
- **全站零外域请求**：已剥离 Google Fonts，字体走系统栈回退（Public Sans→system-ui 栈；IBM Plex Mono→ui-monospace 栈）
- 隐私红线：历史 localStorage `efc.history.v1`（50 行 FIFO、整数分、feeVersion 标注）；waitlist 蜜罐字段客户端永不提交
- 版本令牌：页面内 `{{VERSION}}/{{VERIFIED_AT}}/{{VERIFIED_PRETTY}}` 构建期由 site.config + fees verifiedAt 解析；`.last-build.json` 做 data_hash 漂移检测（数据变未 bump / bump 未变均 FAIL）

## 6. 验证日志（build-log.txt 原文）

- `npm run build` → BUILD OK，12 页 + 404 + affiliate-disclosure，sitemap 12 URL
- `npm test` → tests 39 / pass 39 / fail 0（契约 §10 EB/ET/PM/MC/PP/WN/SX/DP/XP 全组 + source 锚点断言）
- `validate-feerates --strict` → 预期 FAIL（7 pending_verification + 4 pending_verify）——生产门正确关闭，清理属数据侧
- `wrangler deploy --dry-run` → 42 files, 4.17 KiB, 绑定 DB/RATELIMIT/ASSETS/BASE_URL 全部识别
- 浏览器冒烟（headless Chromium, 127.0.0.1:4173）：
  - 首页 85+10 → FVF −$12.92 + per-order −$0.40 + insertion $0.00，FEES TOTAL −$13.32；费行含 label/amount/note/source 链接（www.ebay.com，Verified 2026-10-17）
  - 类别切换 most→collectible_cards $2,400 → $318.40（= EB-11）
  - compare $100 → 8 平台行全渲染
  - 历史保存 → `efc.history.v1` 形状与契约 §6 完全一致（v:1/updated/rows[]/cents/feeVersion v2026.10.1）
  - 404 页渲染正常（"This page didn't sell"）
  - 375px 移动视口零水平滚动
  - 交互全程 performance 资源零外域请求；无 GA/Plausible script 标签

## 7. 法律页路由

- `/affiliate-disclosure/` — 真实独立路由、SSG 直出 200（非 SPA fallback）
- Privacy Policy / Terms / Contact：**未实现**——PRD 涉及个人姓名/地址披露，按老板隐私红线（不公开 DONG HAITAO 个人信息），条款文字与占位策略需老板拍板后补页（框架已就绪，加一个 src/pages 片段即可）

## 8. 已知边界与下一步

- R14c (2026-10-18)：`/ebay-fees-vs-own-website/` 枢纽页为骨架文案（大纲 §1 全模块+库内数字），墨笔 mob-hub-content-v1.md 到后回填文字、数字不动；hub 内链 /shopify-fee-calculator/、/ebay-fees-vs-shopify/、/etsy-fees-vs-shopify/ 为 R15 明日页，href 先留（当前 404 属预期）。全站未部署，待墨帅核验后统一部署+IndexNow。
- 版本令牌已泛化（R14a+R14c build.mjs）：页面 body 内任意 `vYYYY.MM.N` 一律归一为当前版本；changelog.html 豁免（append-only 历史）。CTA 文案单点替换在 build.mjs（` 8 platforms` → ` 8 marketplaces + your own store`，仅 calc 页、排除 compare）。

1. D1/KV 未创建（wrangler.toml 两处 PLACEHOLDER）→ 预览部署前执行 §2 步骤 1–4
2. strict 门关闭中：7 条 pending_verification（PayPal 换汇 PDF 等）→ R7/数据侧清理后自动开
3. Privacy/Terms/Contact 待老板定稿
4. `wrangler dev` 下 worker 路径（301/waitlist API）未冒烟（headless 冒烟跑在静态服务器上）；部署预览后补验 /api/waitlist 429/蜜罐行为
5. 域名 sellfeecalculator.com DNS 接入留 R11

---

## R20 增补（2026-10-21，墨界）

- 数据：`data/feerates.v2026.11.3.json`（唯一档；schema_version 已对齐 v2026.11.3；store_tiers=R20e）。site.config `version: v2026.11.3`。
- 新路由 7：`/ebay-vs-poshmark-vs-mercari/`（cmp 预筛 resale4）、`/ebay-fee-calculator/trading-cards/`（calc 预置 collectible_cards）、`/etsy-1099-k/`、`/poshmark-1099/`、`/ebay-store-fees/`（article LD）、`/etsy-fee-calculator/uk/`（etsy_uk calc）、`/etsy-pricing-template/`（howto LD；waitlist feature `etsy-pricing-template`）。sitemap 21→28。
- hreflang 双簇：ebay（en/en-GB/en-AU/x-default，随 UKAU_LIVE）+ etsy（en/en-GB/x-default，无条件）；`<!--ETCHIPS-->` 渲染 Etsy US|UK。
- 构建闸门：etsy UK 页含 `{R20b}` 或缺 `etsy_uk` → FAIL；store 页含 `{R20e}/{moce}` 或缺 `store_tiers` → FAIL。
- worker 白名单：SOURCE_WHITELIST +7 新路由、FEATURE_WHITELIST +`etsy-pricing-template`（与 waitlist.js SOURCE_PAGES lockstep，测试锁定）。
- 遗留：mob-r20-content-v1.md 逐段文案回填（小卡）；store 档入引擎（compare/计算器仍非店费率，store 页/methodology 已声明）；部署另开卡（build:strict 已绿）。

## 2026-10-21 补记：R20 文案回填（commit 284e9e6）
mob-r20-content-v1 + mob-storefees-content-v1 成文包已逐段落入 7 页并打 ⑧ 速答 patch；tests 104/104、build:strict 28 页全绿；③⑤ 联盟位空置（decisions #12）、核验锁保留；面包屑 Taxes/Guides/Tools 归位并支持三级。详见 build-log.txt 同日段落。部署未做（另卡）。
