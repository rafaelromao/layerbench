CREATE TABLE snapshots (
  id TEXT PRIMARY KEY COLLATE BINARY,
  target TEXT,
  account_id INTEGER,
  request_key TEXT,
  created_day INTEGER,
  access_day INTEGER
) STRICT, WITHOUT ROWID;

CREATE UNIQUE INDEX snapshots_by_request ON snapshots (account_id, request_key)
  WHERE request_key IS NOT NULL;

CREATE INDEX snapshots_by_account_day ON snapshots (account_id, created_day)
  WHERE account_id IS NOT NULL;

CREATE INDEX snapshots_by_last_access ON snapshots (coalesce(access_day, created_day))
  WHERE target IS NOT NULL;

CREATE TABLE snapshot_budget (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  create_day INTEGER NOT NULL DEFAULT 0,
  creates INTEGER NOT NULL DEFAULT 0,
  access_day INTEGER NOT NULL DEFAULT 0,
  accesses INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 0,
  payload_bytes INTEGER NOT NULL DEFAULT 0,
  issued INTEGER NOT NULL DEFAULT 0
) STRICT;

INSERT INTO snapshot_budget (singleton) VALUES (1);

CREATE TRIGGER snapshot_created AFTER INSERT ON snapshots WHEN NEW.target IS NOT NULL BEGIN
  UPDATE snapshot_budget
  SET creates = CASE WHEN create_day = NEW.created_day THEN creates + 1 ELSE 1 END,
      create_day = NEW.created_day,
      active = active + 1,
      payload_bytes = payload_bytes + length(NEW.target),
      issued = issued + 1
  WHERE singleton = 1;
END;

CREATE TRIGGER snapshot_accessed AFTER UPDATE OF access_day ON snapshots
WHEN NEW.access_day IS NOT NULL AND NEW.access_day IS NOT OLD.access_day BEGIN
  UPDATE snapshot_budget
  SET accesses = CASE WHEN access_day = NEW.access_day THEN accesses + 1 ELSE 1 END,
      access_day = NEW.access_day
  WHERE singleton = 1;
END;

CREATE TRIGGER snapshot_expired AFTER UPDATE OF target ON snapshots
WHEN OLD.target IS NOT NULL AND NEW.target IS NULL BEGIN
  UPDATE snapshot_budget
  SET active = active - 1, payload_bytes = payload_bytes - length(OLD.target)
  WHERE singleton = 1;
END;
