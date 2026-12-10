-- Run only against the private analytics D1 database.
-- Counts are weighted estimates of events, never unique visitors.
SELECT day, site, event, SUM(estimated_count) AS estimated_events
FROM daily_events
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
