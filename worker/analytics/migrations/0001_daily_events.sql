CREATE TABLE daily_events (
  day TEXT NOT NULL,
  site TEXT NOT NULL CHECK (site IN ('app', 'landing')),
  event TEXT NOT NULL,
  dimensions TEXT NOT NULL CHECK (json_valid(dimensions)),
  estimated_count REAL NOT NULL CHECK (estimated_count >= 0),
  PRIMARY KEY (day, site, event, dimensions)
) WITHOUT ROWID;

CREATE TABLE aggregated_days (
  day TEXT PRIMARY KEY,
  refreshed_at TEXT NOT NULL
) WITHOUT ROWID;
