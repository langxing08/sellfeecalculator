-- Migration 0001 — shipsite_events: the site's event record
-- (Change 统计装到正式站 §2; owner-accounts.md "Events"). DDL mirrors worker/schema.sql.
-- Apply to preview AND production (deploy-time, by the runtime):
--   npx wrangler d1 migrations apply ebay-fee-db --local   # preview / local D1
--   npx wrangler d1 migrations apply ebay-fee-db --remote  # production D1
CREATE TABLE IF NOT EXISTS shipsite_events (
  id          TEXT PRIMARY KEY,                   -- 'evt_' + 16 hex (worker-generated)
  name        TEXT NOT NULL,                      -- event name (page_view, fee_calculated, fee_alert_signup, template_download)
  path        TEXT NOT NULL,                      -- page path where the event happened
  props       TEXT,                               -- JSON object, nullable
  occurred_at TEXT NOT NULL                       -- ISO 8601 — the moment it happened
);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_name_time ON shipsite_events(name, occurred_at);
