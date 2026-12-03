CREATE TABLE snapshots (
  id TEXT PRIMARY KEY COLLATE BINARY,
  target TEXT,
  account_id INTEGER,
  request_key TEXT,
  created_day INTEGER,
  access_day INTEGER
) STRICT, WITHOUT ROWID;
