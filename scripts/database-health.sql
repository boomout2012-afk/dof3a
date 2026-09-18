-- Read-only operational snapshot. Run as the project postgres role in SQL Editor.
-- No user records, query text, credentials, or stored configuration values are returned.
-- Advisors remain a separate check: this snapshot does not replace Security Advisor.
WITH app_tables AS (
  SELECT c.oid,c.relname,c.reltuples,c.relrowsecurity
  FROM pg_catalog.pg_class c
  WHERE c.relnamespace='public'::regnamespace AND c.relkind='r'
), missing_fk_indexes AS (
  SELECT c.conrelid::regclass::text AS table_name,c.conname
  FROM pg_catalog.pg_constraint c
  JOIN app_tables t ON t.oid=c.conrelid
  WHERE c.contype='f' AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_index i
    JOIN pg_catalog.pg_class ic ON ic.oid=i.indexrelid
    JOIN pg_catalog.pg_am am ON am.oid=ic.relam
    WHERE i.indrelid=c.conrelid AND i.indisvalid AND i.indisready
      AND i.indpred IS NULL AND i.indexprs IS NULL AND am.amname='btree'
      AND i.indnkeyatts>=cardinality(c.conkey)
      AND ARRAY(SELECT i.indkey[n] FROM generate_series(0,cardinality(c.conkey)-1) n)
        @> c.conkey
  )
)
SELECT jsonb_build_object(
  'checked_at',now(),
  'database',current_database(),
  'server_started_at',pg_postmaster_start_time(),
  'database_stats',(
    SELECT jsonb_build_object(
      'connections',numbackends,
      'max_connections',current_setting('max_connections')::integer,
      'cache_hit_percent',round(100.0*blks_hit/nullif(blks_hit+blks_read,0),2),
      'deadlocks',deadlocks,'temp_bytes',temp_bytes,'stats_reset',stats_reset
    ) FROM pg_catalog.pg_stat_database WHERE datname=current_database()
  ),
  'blocked_sessions',(
    SELECT count(*) FROM pg_catalog.pg_stat_activity
    WHERE datname=current_database() AND cardinality(pg_blocking_pids(pid))>0
  ),
  'idle_transactions_over_60s',(
    SELECT count(*) FROM pg_catalog.pg_stat_activity
    WHERE datname=current_database() AND state LIKE 'idle in transaction%'
      AND now()-xact_start>interval '60 seconds'
  ),
  'invalid_indexes',(
    SELECT coalesce(jsonb_agg(i.indexrelid::regclass::text),'[]'::jsonb)
    FROM pg_catalog.pg_index i
    WHERE NOT i.indisvalid OR NOT i.indisready
  ),
  'missing_foreign_key_indexes',(
    SELECT coalesce(jsonb_agg(to_jsonb(f)),'[]'::jsonb) FROM missing_fk_indexes f
  ),
  'public_tables_without_rls',(
    SELECT coalesce(jsonb_agg(relname),'[]'::jsonb) FROM app_tables WHERE NOT relrowsecurity
  ),
  'tables_without_planner_statistics',(
    SELECT coalesce(jsonb_agg(relname),'[]'::jsonb) FROM app_tables WHERE reltuples<0
  ),
  'public_privileged_functions_callable_by_users',(
    SELECT coalesce(jsonb_agg(p.oid::regprocedure::text),'[]'::jsonb)
    FROM pg_catalog.pg_proc p
    WHERE p.pronamespace='public'::regnamespace AND p.prosecdef
      AND (has_function_privilege('anon',p.oid,'EXECUTE')
        OR has_function_privilege('authenticated',p.oid,'EXECUTE'))
  ),
  'application_table_statistics',(
    SELECT jsonb_agg(jsonb_build_object(
      'table',t.relname,'estimated_rows',t.reltuples::bigint,
      'dead_rows_estimate',s.n_dead_tup,
      'last_analyze',s.last_analyze,'last_autoanalyze',s.last_autoanalyze,
      'last_autovacuum',s.last_autovacuum
    ) ORDER BY t.relname)
    FROM app_tables t JOIN pg_catalog.pg_stat_user_tables s ON s.relid=t.oid
  )
) AS database_health;
