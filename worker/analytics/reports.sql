-- Run only against the private analytics D1 database.
-- Counts are weighted estimates of accepted events, never unique visitors.
-- Only visitors who explicitly opted in contribute product events. This self-selected
-- sample does not measure total usage or necessarily represent all visitors.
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
