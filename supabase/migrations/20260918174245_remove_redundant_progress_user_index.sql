BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- The unique (user_id, subject_id) index already covers owner lookups and
-- auth.users foreign-key checks. Avoid maintaining a second user_id index.
-- Hold the table lock while validating the catalog and removing the index.
LOCK TABLE public.subject_progress IN ACCESS EXCLUSIVE MODE;

DO $$
DECLARE
  target_table oid := 'public.subject_progress'::regclass;
  user_column smallint;
  subject_column smallint;
  redundant pg_catalog.pg_index%ROWTYPE;
  replacement pg_catalog.pg_index%ROWTYPE;
BEGIN
  SELECT attnum INTO user_column FROM pg_catalog.pg_attribute
    WHERE attrelid=target_table AND attname='user_id' AND NOT attisdropped;
  SELECT attnum INTO subject_column FROM pg_catalog.pg_attribute
    WHERE attrelid=target_table AND attname='subject_id' AND NOT attisdropped;
  SELECT * INTO redundant FROM pg_catalog.pg_index
    WHERE indexrelid=to_regclass('public.idx_subject_progress_user_id');
  IF NOT FOUND THEN RAISE EXCEPTION 'Expected redundant progress index is missing'; END IF;
  SELECT * INTO replacement FROM pg_catalog.pg_index
    WHERE indexrelid=to_regclass('public.subject_progress_user_id_subject_id_key');
  IF NOT FOUND THEN RAISE EXCEPTION 'Expected covering progress index is missing'; END IF;

  IF user_column IS NULL OR subject_column IS NULL
    OR redundant.indrelid<>target_table OR replacement.indrelid<>target_table
    OR NOT redundant.indisvalid OR NOT redundant.indisready
    OR redundant.indisunique OR redundant.indisprimary
    OR redundant.indisreplident OR redundant.indisclustered
    OR redundant.indpred IS NOT NULL OR redundant.indexprs IS NOT NULL
    OR redundant.indnkeyatts<>1 OR redundant.indnatts<>1
    OR redundant.indkey[0] IS DISTINCT FROM user_column
    OR NOT replacement.indisvalid OR NOT replacement.indisready OR NOT replacement.indisunique
    OR replacement.indpred IS NOT NULL OR replacement.indexprs IS NOT NULL
    OR replacement.indnkeyatts<>2 OR replacement.indnatts<>2
    OR replacement.indkey[0] IS DISTINCT FROM user_column
    OR replacement.indkey[1] IS DISTINCT FROM subject_column
    OR redundant.indclass[0] IS DISTINCT FROM replacement.indclass[0]
    OR redundant.indcollation[0] IS DISTINCT FROM replacement.indcollation[0]
    OR redundant.indoption[0] IS DISTINCT FROM replacement.indoption[0]
    OR (SELECT count(*) FROM pg_catalog.pg_class c JOIN pg_catalog.pg_am a ON a.oid=c.relam
        WHERE c.oid IN (redundant.indexrelid,replacement.indexrelid) AND a.amname='btree')<>2
    OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint
        WHERE conrelid=target_table AND conindid=replacement.indexrelid AND contype='u')
    OR EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conindid=redundant.indexrelid)
    OR EXISTS (SELECT 1 FROM pg_catalog.pg_depend
        WHERE refclassid='pg_catalog.pg_class'::regclass AND refobjid=redundant.indexrelid)
  THEN
    RAISE EXCEPTION 'Progress index contract changed; refusing to remove an index';
  END IF;
END;
$$;

DROP INDEX public.idx_subject_progress_user_id;
COMMIT;
