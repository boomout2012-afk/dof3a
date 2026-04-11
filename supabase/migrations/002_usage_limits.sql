-- =============================================================================
-- Migration 002: Usage Limits Infrastructure
-- Per-user daily usage caps for AI features (chat, quiz, guide)
-- =============================================================================

-- 1. Config table: tunable daily limits per feature
CREATE TABLE public.usage_limits (
  feature text PRIMARY KEY CHECK (feature IN ('chat', 'quiz', 'guide')),
  daily_limit integer NOT NULL DEFAULT 20,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Counter table: per-user per-feature per-day usage
CREATE TABLE public.daily_usage (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  feature text NOT NULL CHECK (feature IN ('chat', 'quiz', 'guide')),
  usage_date date NOT NULL,
  count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, feature, usage_date)
);

CREATE INDEX daily_usage_lookup_idx ON public.daily_usage (user_id, feature, usage_date);

-- 3. RLS policies
ALTER TABLE public.usage_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_usage ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can read limits"
  ON public.usage_limits FOR SELECT TO authenticated USING (true);

CREATE POLICY "Users can view own usage"
  ON public.daily_usage FOR SELECT USING (auth.uid() = user_id);

-- 4. Atomic check-and-increment RPC function
CREATE OR REPLACE FUNCTION public.check_and_increment_usage(
  p_user_id uuid,
  p_feature text
)
RETURNS TABLE (allowed boolean, remaining integer, daily_limit integer)
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_max integer;
  v_current integer;
  v_today date;
BEGIN
  -- Use Africa/Khartoum timezone for fair midnight reset (UTC+2, no DST)
  v_today := (CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Khartoum')::date;

  -- Look up the daily limit for this feature (default 20 if no config row)
  SELECT ul.daily_limit INTO v_max
  FROM public.usage_limits ul
  WHERE ul.feature = p_feature;

  IF v_max IS NULL THEN
    v_max := 20;
  END IF;

  -- Upsert: ensure a row exists for today (DO NOTHING if already there)
  INSERT INTO public.daily_usage (user_id, feature, usage_date, count)
  VALUES (p_user_id, p_feature, v_today, 0)
  ON CONFLICT (user_id, feature, usage_date) DO NOTHING;

  -- Conditional increment: only if count < limit
  UPDATE public.daily_usage
  SET count = count + 1
  WHERE user_id = p_user_id
    AND feature = p_feature
    AND usage_date = v_today
    AND count < v_max
  RETURNING count INTO v_current;

  -- If v_current IS NULL, the UPDATE matched no rows (limit already reached)
  IF v_current IS NULL THEN
    SELECT du.count INTO v_current
    FROM public.daily_usage du
    WHERE du.user_id = p_user_id
      AND du.feature = p_feature
      AND du.usage_date = v_today;

    RETURN QUERY SELECT false, 0::integer, v_max;
  ELSE
    RETURN QUERY SELECT true, (v_max - v_current)::integer, v_max;
  END IF;
END;
$$;

-- 5. Seed data: default daily limits
INSERT INTO public.usage_limits (feature, daily_limit) VALUES
  ('chat', 5),
  ('quiz', 2),
  ('guide', 2);
