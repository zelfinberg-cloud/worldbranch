CREATE TABLE runs (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('demo', 'import')),
  diff_json TEXT NOT NULL,
  diff_sha256 TEXT NOT NULL,
  world_root TEXT,
  world_dir TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  imported_at TEXT NOT NULL
);

CREATE TABLE decisions (
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  effect_id TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('approve', 'reject')),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (run_id, effect_id)
);

CREATE TABLE policy (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  policy_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE receipts (
  seq INTEGER PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES runs(id),
  receipt_json TEXT NOT NULL,
  receipt_sha256 TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE subscriptions (
  paddle_subscription_id TEXT PRIMARY KEY,
  paddle_customer_id TEXT,
  plan TEXT NOT NULL,
  status TEXT NOT NULL,
  current_period_end TEXT,
  last_event_occurred_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  received_at TEXT NOT NULL,
  outcome TEXT
);
