-- A reservation is a batch or one diagnostic, never a visitor or a network address.
CREATE TABLE ingestion_budget (
  day TEXT NOT NULL,
  site TEXT NOT NULL CHECK (site IN ('app', 'landing')),
  batches INTEGER NOT NULL CHECK (batches BETWEEN 1 AND 1000),
  PRIMARY KEY (day, site)
) WITHOUT ROWID;
