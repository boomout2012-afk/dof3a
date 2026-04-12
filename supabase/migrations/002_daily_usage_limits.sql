-- 002_daily_usage_limits.sql
-- Daily usage tracking and rate limiting for AI features (chat, quiz, guide)

-- ============================================================
-- 1. usage_limits — configurable per-feature daily caps
-- ============================================================
CREATE TABLE IF NOT EXISTS public.usage_limits (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  feature    text        UNIQUE NOT NULL CHECK (feature IN ('chat', 'quiz', 'guide')),
  daily_limit integer   NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.usage_limits ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can read usage limits"
  ON public.usage_limits FOR SELECT
  TO authenticated
  USING (true);

-- ============================================================
-- 2. daily_usage — per-user per-feature per-day counter
-- ============================================================
CREATE TABLE IF NOT EXISTS public.daily_usage (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid        NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  feature    text        NOT NULL,
  usage_date date        NOT NULL,
  count      integer     NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, feature, usage_date)
);

ALTER TABLE public.daily_usage ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own daily usage"
  ON public.daily_usage FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own daily usage"
  ON public.daily_usage FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

-- ============================================================
-- 3. check_and_increment_usage — atomic check-and-increment RPC
-- ============================================================
CREATE OR REPLACE FUNCTION public.check_and_increment_usage(
  p_user_id uuid,
  p_feature text
)
RETURNS TABLE (allowed boolean, remaining integer, daily_limit integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today       date;
  v_daily_limit integer;
  v_new_count   integer;
BEGIN
  -- Use Sudan timezone for day boundary
  v_today := (now() AT TIME ZONE 'Africa/Khartoum')::date;

  -- Look up the configured limit, with sensible fallback defaults
  SELECT ul.daily_limit INTO v_daily_limit
    FROM public.usage_limits ul
   WHERE ul.feature = p_feature;

  IF v_daily_limit IS NULL THEN
    v_daily_limit := CASE p_feature
      WHEN 'chat'  THEN 5
      WHEN 'quiz'  THEN 2
      WHEN 'guide' THEN 2
      ELSE 20
    END;
  END IF;

  -- Atomic upsert: insert new row or increment existing count
  INSERT INTO public.daily_usage (user_id, feature, usage_date, count)
  VALUES (p_user_id, p_feature, v_today, 1)
  ON CONFLICT (user_id, feature, usage_date)
  DO UPDATE SET count = daily_usage.count + 1
  RETURNING daily_usage.count INTO v_new_count;

  -- Return result: allowed only if count is within limit
  RETURN QUERY SELECT
    (v_new_count <= v_daily_limit) AS allowed,
    GREATEST(0, v_daily_limit - v_new_count)::integer AS remaining,
    v_daily_limit AS daily_limit;
END;
$$;

-- ============================================================
-- 4. Seed default limits
-- ============================================================
INSERT INTO public.usage_limits (feature, daily_limit) VALUES
  ('chat',  5),
  ('quiz',  2),
  ('guide', 2)
ON CONFLICT (feature) DO NOTHING;
