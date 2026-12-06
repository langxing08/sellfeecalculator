-- D1 migration 0001 — ebay-fee-db / shipsite_events（Shipsite 站点事件，owner-accounts.md「Events」）
-- 写入方：POST /api/_site/events（worker/worker.js handleSiteEvent），每次访问 / 关键动作发生时各写一行。
CREATE TABLE IF NOT EXISTS shipsite_events (
  id          TEXT PRIMARY KEY,           -- 'evt_' + 16 hex（crypto.getRandomValues 生成）
  name        TEXT NOT NULL,              -- 事件名（如 page_view / fee_calculated）
  path        TEXT NOT NULL,              -- 事件发生的页面路径
  props       TEXT,                       -- JSON 对象文本（Worker 序列化，无附加属性时为 '{}'）
  occurred_at TEXT NOT NULL               -- ISO 8601；客户端未传时由 Worker 取当前时间
);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_name ON shipsite_events(name);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_time ON shipsite_events(occurred_at);
