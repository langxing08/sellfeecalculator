# 质检报告：修复费率提醒死链 + 新增「关于/联系」页

| 项 | 值 |
| --- | --- |
| Change | chg-ac95b06e86574f8a（集成分支 shipsite/change-chg-ac95b06e86574f8a-v3） |
| Task | task_2a74985d81e34e80b693 — 质检验证死链清除与 /about/ 完整性 |
| 基准提交 | f9ff6baac3736ac2422cfefd73d27af8ee2d416d |
| 质检方法 | 仓库快照静态审查 + 新增可执行断言（tests/r24.test.mjs QA 块，随 `npm test` 执行） |
| 结论 | **通过** — 附 1 项已记录例外、1 项非阻塞观察 |

## 验收① 「费率变动邮件提醒」死链清除 — ✅ 通过

**修复形态**（footer 为 build.mjs 生成的全站 chrome，一处修复即全站生效；快照即修复后状态）：

- `scripts/build.mjs` footer()：「Get rate alerts」现指向 `mailto:contact@sellfeecalculator.com?subject=Fee%20rate%20change%20alerts` 并带 `data-waitlist-open="fee-alert"`（不再指向 `#`）。
- 计算器页 errline 订阅入口（如 shopify-fee-calculator.html、ebay-fee-calculator-trading-cards.html）同为 mailto + `data-waitlist-open` 形态。
- 点击行为：`src/js/waitlist.js` 对 `[data-waitlist-open]` 绑定 click → `preventDefault()` 并打开订阅表单弹窗（表单入口）；JS 被禁用时 mailto 客户端兜底 — 满足「mailto 或表单，不再点击无反应」。

**自动化证据（新增断言，纳入 npm test）**

- Q-1：全站每个 `data-waitlist-open` 锚点不得为 `href="#"`，且必须带 mailto / 站内 href（并校验扫描至少命中全站 footer 锚点）。
- Q-2：首页 + 全部 20 个计算器/对比页（build.mjs 中 calc/cmp 路由，含 /uk/ /au/）可见 HTML 中零 `href="#"` 锚点。

**已记录例外（不在验收①「首页 + 计算器页」范围内）**

`/ebay-1099-k/`（税务指南页，非计算器页）保留 2 个 `href="#"` + `rel="sponsored nofollow"` 联盟占位（QuickBooks / FreshBooks）。来源：联盟冻结期预留位（decisions #12，页面源码带预留注释）。断言 Q-3 保证：全站任何残留 `href="#"` 必须带 sponsored 标注、且目前仅允许这两个已知占位存在 — 否则 `npm test` 失败。

## 验收② /about/ 页面完整性 — ✅ 通过

- `src/pages/about.html` 新增；`scripts/build.mjs` routes[] 注册 `{ r: '/about/', …, nav: 'about' }` → 构建产物 `dist/about/index.html`。
- HTTP 200 语义：静态直出路由（真实文件，非 SPA fallback），经 Cloudflare Workers `[assets] html_handling = "auto-trailing-slash"` 命中 `/about/` → 200。线上状态码由部署环境最终保证；本报告确认路由注册、产物落盘与 404 兜底（not_found_handling = "404-page"）配置正确。
- `<head>`（由 head() 模板统一注入，断言 Q-4 逐项校验）：
  - `<link rel="canonical" href="https://sellfeecalculator.com/about/">`
  - `<meta name="description" content="Who maintains SellFee Calculator, how every rate is verified against official fee pages, and one contact address for corrections and questions.">`
  - `<meta name="robots" content="index,follow">`（非 noindex，区别于 affiliate-disclosure）
  - og:image / twitter:image 站点统一卡片
- 内容三要素：① 维护者介绍（"Who maintains this site"：独立项目、与各平台无隶属）；② 核验方法链接 → `/methodology/`（正文 3 处）；③ 联系邮箱 `mailto:contact@sellfeecalculator.com`。

## 验收③ sitemap 与导航可达 — ✅ 通过

- sitemap.xml 由 routes[] 生成：含 `https://sellfeecalculator.com/about/`；URL 总数 32 基础 + 2 UK/AU + 1 /about/ = **34**（r24 ⑹ / r25 coverage 断言已同步 33 → 34）。
- 主导航：桌面 `About`、移动端抽屉 `About & Contact`（header() 全站 chrome）；页脚 Legal & Policies 列 `About & Contact`（断言 Q-4 校验三类入口）。
- llms.txt：Trust 分组新增 `About & Contact`，共 27 条；R25b 防漏页闸门（新增路由未入清单 → 构建失败）保证路由↔清单不再漂移；冻结基线 fixture 已同步。

## 验收④ 构建通过、计算器功能不受影响 — ✅ 通过（CI 门禁）

- 改动面：scripts/build.mjs（footer 死链修复 + /about/ 路由与 chrome 接线）、src/pages/about.html（新增）、测试基线三件 — **未触碰** `src/js/engine.js`、`calculator.js`、`compare.js`、`history.js`、feerates 数据与任何 `data-calculator` 页面主体 → 输入/结果逻辑零改动。
- 回归保护：engine.test / r20 / r21 / r25e / r25f / paypal-geo 原样保留；r24 G-1（29 个 FAQ 页、lead-answer 规则）、R22b 链接预算闸门、R25b 防漏页闸门继续生效。
- Required checks `npm run build` 与 `npm test` 由运行时/CI 执行并记录（agent 不自报检查结果）；本报告所列断言即测试内容，可本地以 `npm run build && npm test` 复现。

## 测试基线修正明细（本次质检提交）

| 文件 | 修正 | 原因 |
| --- | --- | --- |
| tests/r24.test.mjs | sitemap `<url>` 计数 33 → 34；T-2 回填断言 32 → 33；新增 QA Q-1…Q-4 | /about/ 入图后的基线同步 + 死链/完整性可执行证据 |
| tests/r25.test.mjs | llms 条目 26 → 27；sitemap URL 数 33 → 34；头注释同步 | 同上 |
| tests/fixtures/llms-r24d-baseline.txt | Trust 组新增 About & Contact 行（与生成文件逐字一致） | 冻结基线随清单扩展 |

## 观察 / 跟进建议（非阻塞，超出本次验收范围）

1. `changelog.html`（"Notify me when rates change" → `data-modal-open="#alert-modal"`）与 `ebay-spreadsheet-template.html`（"Get the free template" → `data-modal-open="#dl-modal"`）为 button 元素，不属于 `href="#"` 死链；但已加载的 `src/js/main.js` / `src/js/waitlist.js` 中未见 `data-modal-open` 绑定逻辑，建议人工复核这两处按钮是否有响应，必要时统一改走 `data-waitlist-open`。
2. /ebay-1099-k/ 两个 sponsored 占位在联盟解冻（decisions #12）后应替换为真实合作链接，并同步更新 Q-3 的占位清单。
