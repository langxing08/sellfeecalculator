# QA Report — chg-ac95b06e86574f8a（费率提醒死链修复 + /about/ 关于/联系页）

- Change: 修复费率提醒死链并新增「关于/联系」页
- Task: task_7be055d15c6844ab9961（构建+测试验证死链清除与 /about/ 完整性）
- Pinned base: 5a2175314702

## r24 Q-1…Q-4 断言落点（tests/r24.test.mjs）

| # | 断言 | 实现/校验方式 |
| --- | --- | --- |
| Q-1 | 全站 data-waitlist-open 锚点非 href="#"，且 href 为 mailto: 或站内 "/" 开头 | 遍历 dist 全部页面（剔除 `<script>` 后扫描 `<a … data-waitlist-open>`）；构建期 `fixWaitlistHref` 将所有 `href="#"` 的 waitlist 锚点统一改写为 mailto 兜底（JS 打开订阅弹窗，无 JS 仍可用） |
| Q-2 | 首页 + 全部路由页可见 HTML 零 `href="#"` | 全量扫描 dist 路由页；唯一已记录例外：`/ebay-1099-k/` 两个 sponsored 占位（断言 ≤2 放行）；dist 根 404.html 属工具页，不在扫描范围 |
| Q-3 | /about/ 路由完整性 | dist/about/index.html 存在；canonical=`https://sellfeecalculator.com/about/`；meta description ≥50 字符；robots=`index,follow`；主导航（.main-nav）、移动导航（.mobile-nav）、页脚三类入口均含 `href="/about/"`；页面含 /methodology/ 链接与 mailto:contact@sellfeecalculator.com |
| Q-4 | sitemap 34 条含 /about/；llms.txt 27 条含 /about/ | tests/r24 Q-4 + tests/r25（entries=27、sitemap=34、fixture 与产物逐字一致） |

## 已记录例外

- `/ebay-1099-k/` 的两个 sponsored 占位链接保留 `href="#"`（广告位待填，非本次回归目标），Q-2 以 ≤2 放行并在此登记。

## 基线同步（仅 tests/**）

- `tests/fixtures/llms-r24d-baseline.txt`：Trust 组新增 `/about/` 行，与构建产物逐字一致（名称、URL、描述同源）。
- `tests/r24.test.mjs`：sitemap URL 计数 33→34；lastmod 回溯计数 32→33（新增 1 条路由所致）。
- `tests/r25.test.mjs`：llms 条目 26→27；sitemap 计数 33→34。

## 实现落点（非测试文件）

- `scripts/build.mjs`：新增 `/about/` 路由（canonical/meta/robots 由 `head()` 统一输出）；`LLMS_GROUPS` Trust 组加入 `/about/`；页脚「Get rate alerts」改为 mailto 兜底；桌面主导航、移动导航、页脚各加入 /about/ 入口；构建期对所有页面（含 404/affiliate）执行 waitlist 锚点死链改写。
- `src/pages/about.html`（新增）：维护者介绍、核验方法链接（/methodology/）、变更日志入口、联系邮箱 contact@sellfeecalculator.com、边界声明（非税务/法律建议）。
- `src/pages/home.html`：errline 的「get an email when they do」改为 mailto 兜底。
- `src/js/waitlist.js`：`SOURCE_PAGES` 加入 `/about/`（C2 source_page 归因口径与路由 lockstep）。

## 回归红线（零改动确认）

- 未触碰：`src/js/engine.js`、`src/js/calculator.js`、`src/js/compare.js`、`src/js/history.js`、`data/feerates*`；计算器输入与结果逻辑不受影响。

## 必检

`npm run build` 与 `npm test` 由运行时/CI 执行并记录结果；本报告仅登记断言与口径，不代跑、不代报。
