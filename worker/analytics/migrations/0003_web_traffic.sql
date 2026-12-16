-- Daily Cloudflare Web Analytics page views, copied by the scheduled aggregation Worker.
-- One 'total' row per reconciled day and site (zero is a real answer); the other kinds are the
-- day's countries, first path segments, referring hosts and device types. No visitor identifiers.
CREATE TABLE web_traffic (
  day TEXT NOT NULL,
  site TEXT NOT NULL CHECK (site IN ('app', 'landing')),
  kind TEXT NOT NULL CHECK (kind IN ('total', 'country', 'path', 'referrer', 'device')),
  key TEXT NOT NULL,
  page_views REAL NOT NULL CHECK (page_views >= 0),
  visits REAL NOT NULL CHECK (visits >= 0),
  PRIMARY KEY (day, site, kind, key)
) WITHOUT ROWID;

-- A site-day absent here is unknown, not zero.
CREATE TABLE web_traffic_days (
  day TEXT NOT NULL,
  site TEXT NOT NULL CHECK (site IN ('app', 'landing')),
  refreshed_at TEXT NOT NULL,
  PRIMARY KEY (day, site)
) WITHOUT ROWID;
