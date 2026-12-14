-- Run only against the private analytics D1 database.
-- Counts are weighted estimates of accepted events, never unique visitors.
-- Essential events may include visitors who have not objected; optional events require opt-in.
-- Neither tier measures total usage or unique visitors; optional events are self-selected.
-- They can undercount actual activity during throttling or delivery failures.
-- Exclude ingestion_throttled from product totals; it is a bounded diagnostic signal.
SELECT day, site, event, SUM(estimated_count) AS estimated_events
FROM daily_events
WHERE event <> 'ingestion_throttled'
GROUP BY day, site, event
ORDER BY day DESC, site, event;

-- Most opened verified bundled layouts.
SELECT json_extract(dimensions, '$.publicId') AS layout, SUM(estimated_count) AS estimated_opens
FROM daily_events
WHERE event = 'layout_opened' AND json_extract(dimensions, '$.layoutType') = 'bundled'
GROUP BY layout
ORDER BY estimated_opens DESC;

-- Distinguish zero-event reconciled days from missing data.
SELECT day, refreshed_at FROM aggregated_days ORDER BY day DESC;

-- Flag days with observed site throttling (absence does not prove completeness).
SELECT day, site, SUM(estimated_count) AS estimated_throttle_markers
FROM daily_events
WHERE event = 'ingestion_throttled'
GROUP BY day, site
ORDER BY day DESC, site;

-- Budget consumption. A site at 1000 is closed for the remainder of the UTC day.
SELECT day, site, batches FROM ingestion_budget ORDER BY day DESC LIMIT 14;

-- Optional document loads; bucket counts combine across days, percentiles do not.
SELECT site, json_extract(dimensions,'$.source') AS source,
  json_extract(dimensions,'$.duration') AS duration, SUM(estimated_count) AS loads
FROM daily_events WHERE event='page_loaded' AND day >= date('now','-30 days')
GROUP BY 1,2,3;

-- Days with data missing in the previous week.
WITH RECURSIVE days(day) AS (
  SELECT date('now','-7 days') UNION ALL SELECT date(day,'+1 day') FROM days
  WHERE day < date('now','-1 day')
)
SELECT day FROM days WHERE NOT EXISTS (SELECT 1 FROM aggregated_days a WHERE a.day=days.day);
