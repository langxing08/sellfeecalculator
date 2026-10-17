-- D1 schema — ebay-fee-db / waitlist (moshu-contract-v1 §5.6, verbatim)
CREATE TABLE IF NOT EXISTS waitlist (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL,                      -- 小写规范化
  first_feature TEXT NOT NULL CHECK (first_feature IN ('fee-alert','template-download')),
  interests     TEXT NOT NULL DEFAULT '[]',         -- JSON 数组，元素 ∈ feature 枚举
  source_page   TEXT NOT NULL,                      -- §5.3 白名单值或 'other'
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now')),
  status        TEXT NOT NULL DEFAULT 'active',
  UNIQUE(email)
);
CREATE INDEX IF NOT EXISTS idx_waitlist_source ON waitlist(source_page);
CREATE INDEX IF NOT EXISTS idx_waitlist_feature ON waitlist(first_feature);
