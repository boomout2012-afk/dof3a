BEGIN;
SET LOCAL lock_timeout = '5s';

-- Cache the session identity once per statement. Keep policy commands, target
-- roles and every ownership condition unchanged, including implicit WITH CHECK.
DO $$
DECLARE p record; statement text; changed boolean;
BEGIN
  FOR p IN
    SELECT policies.* FROM pg_catalog.pg_policies policies
    JOIN (VALUES
      ('profiles','Users can view own profile'),
      ('profiles','Users can insert own profile'),
      ('profiles','Users can update own profile'),
      ('chat_sessions','Users can view own chat sessions'),
      ('chat_sessions','Users can insert own chat sessions'),
      ('chat_sessions','Users can update own chat sessions'),
      ('chat_sessions','Users can delete own chat sessions'),
      ('chat_messages','Users can view messages in own sessions'),
      ('chat_messages','Users can insert messages in own sessions'),
      ('quizzes','Users can view own quizzes'),
      ('quiz_questions','Users can view questions in own quizzes'),
      ('study_guides','Users can view own study guides'),
      ('study_guides','Users can insert own study guides'),
      ('study_guides','Users can update own study guides'),
      ('study_guides','Users can delete own study guides'),
      ('activity_log','Users can view own activity'),
      ('activity_log','Users can insert own activity'),
      ('subject_progress','Users can view own progress'),
      ('subject_progress','Users can insert own progress'),
      ('subject_progress','Users can update own progress'),
      ('daily_usage','daily_usage_own_read')
    ) targets(table_name,policy_name)
      ON policies.tablename=targets.table_name AND policies.policyname=targets.policy_name
    WHERE policies.schemaname='public'
  LOOP
    statement:=format('ALTER POLICY %I ON %I.%I',p.policyname,p.schemaname,p.tablename);
    changed:=false;
    IF position('auth.uid()' IN p.qual)>0
      AND p.qual !~* 'SELECT[[:space:]]+auth[.]uid[(][)]' THEN
      statement:=statement || format(' USING (%s)',replace(p.qual,'auth.uid()','(SELECT auth.uid())'));
      changed:=true;
    END IF;
    IF position('auth.uid()' IN p.with_check)>0
      AND p.with_check !~* 'SELECT[[:space:]]+auth[.]uid[(][)]' THEN
      statement:=statement || format(' WITH CHECK (%s)',replace(p.with_check,'auth.uid()','(SELECT auth.uid())'));
      changed:=true;
    END IF;
    IF changed THEN EXECUTE statement; END IF;
  END LOOP;
END;
$$;

-- Remove only known standalone duplicates, never a constraint/replica-identity
-- index. An equivalent valid immediate unique index must remain, so quota
-- upserts and uniqueness enforcement work on both fresh and legacy schemas.
DO $$
DECLARE target text; doomed record;
BEGIN
  FOREACH target IN ARRAY ARRAY[
    'public.usage_limits_feature_unique',
    'public.daily_usage_user_feature_day_unique',
    'public.daily_usage_lookup_idx'
  ] LOOP
    SELECT i.*,c.relnamespace,c.relname INTO doomed
      FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class c ON c.oid=i.indexrelid
      WHERE i.indexrelid=to_regclass(target);
    IF NOT FOUND THEN CONTINUE; END IF;
    IF NOT doomed.indisprimary AND NOT doomed.indisreplident AND NOT doomed.indisclustered
      AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_constraint WHERE conindid=doomed.indexrelid)
      AND EXISTS (
        SELECT 1 FROM pg_catalog.pg_index kept
        WHERE kept.indrelid=doomed.indrelid AND kept.indexrelid<>doomed.indexrelid
          AND kept.indisunique AND kept.indisvalid AND kept.indisready AND kept.indimmediate
          AND kept.indnkeyatts=doomed.indnkeyatts AND kept.indnatts=doomed.indnatts
          AND kept.indkey=doomed.indkey AND kept.indclass=doomed.indclass
          AND kept.indcollation=doomed.indcollation AND kept.indoption=doomed.indoption
          AND kept.indnullsnotdistinct=doomed.indnullsnotdistinct
          AND kept.indexprs IS NOT DISTINCT FROM doomed.indexprs
          AND kept.indpred IS NOT DISTINCT FROM doomed.indpred
      ) THEN
      EXECUTE format('DROP INDEX %I.%I',doomed.relnamespace::regnamespace::text,doomed.relname);
    END IF;
  END LOOP;
END;
$$;
COMMIT;
