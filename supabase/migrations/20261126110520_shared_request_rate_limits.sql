BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE app_private.request_rate_limits (
  bucket text PRIMARY KEY,
  accepted_at timestamptz[] NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX request_rate_limits_expiry_idx ON app_private.request_rate_limits(expires_at);
ALTER TABLE app_private.request_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.request_rate_limits FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA app_private TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON app_private.request_rate_limits TO service_role;

-- Positive return values are seconds to wait. Zero reserves one request.
CREATE FUNCTION public.consume_request_rate_limit(p_bucket text, p_window_ms integer, p_max_requests integer)
RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  current_timepoint timestamptz;
  window_size interval;
  recent timestamptz[];
BEGIN
  IF p_bucket IS NULL OR p_bucket !~ '^[0-9a-f]{64}$'
     OR p_window_ms IS NULL OR p_window_ms NOT BETWEEN 1000 AND 86400000
     OR p_max_requests IS NULL OR p_max_requests NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'Invalid rate limit parameters' USING ERRCODE = '22023';
  END IF;

  -- Serialize even the very first reservation for a bucket. Hash collisions
  -- only serialize unrelated calls; counters are keyed by the full HMAC.
  PERFORM pg_advisory_xact_lock(1543389, hashtext(p_bucket));
  current_timepoint := clock_timestamp();
  window_size := p_window_ms * interval '1 millisecond';
  recent := ARRAY(
    SELECT hit FROM app_private.request_rate_limits AS r,
      LATERAL unnest(r.accepted_at) AS hits(hit)
    WHERE r.bucket = p_bucket AND hit > current_timepoint - window_size
    ORDER BY hit
  );

  IF cardinality(recent) >= p_max_requests THEN
    RETURN greatest(1, ceil(extract(epoch FROM (recent[1] + window_size - current_timepoint)))::integer);
  END IF;

  INSERT INTO app_private.request_rate_limits(bucket, accepted_at, expires_at)
  VALUES (p_bucket, array_append(recent, current_timepoint), current_timepoint + window_size)
  ON CONFLICT (bucket) DO UPDATE
    SET accepted_at = EXCLUDED.accepted_at, expires_at = EXCLUDED.expires_at;

  -- Remove inactive buckets in bounded batches without waiting on other workers.
  DELETE FROM app_private.request_rate_limits WHERE bucket IN (
    SELECT r.bucket FROM app_private.request_rate_limits AS r
    WHERE r.expires_at <= current_timepoint
    ORDER BY r.expires_at LIMIT 8 FOR UPDATE SKIP LOCKED
  );
  RETURN 0;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_request_rate_limit(text,integer,integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.consume_request_rate_limit(text,integer,integer) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
