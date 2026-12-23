-- 007: connection activity monitoring — one upserted row per minute for the activity dashboard.
CREATE TABLE IF NOT EXISTS activity_minute_samples (
  bucket timestamptz PRIMARY KEY,
  api_requests integer NOT NULL DEFAULT 0,
  page_views integer NOT NULL DEFAULT 0,
  sse_connects integer NOT NULL DEFAULT 0,
  errors integer NOT NULL DEFAULT 0,
  unique_ips integer NOT NULL DEFAULT 0,
  online_peak integer NOT NULL DEFAULT 0,
  sse_peak integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT NOW()
);
