SELECT md5(jsonb_build_object(
'columns',(SELECT jsonb_agg(to_jsonb(q)) FROM (
 SELECT table_name,column_name,data_type,is_nullable,column_default,ordinal_position
 FROM information_schema.columns WHERE table_schema='public' AND
 (table_name IN ('admin_memberships','admin_audit_events') OR
 (table_name='quiz_questions' AND column_name IN ('question_type','options','max_score','grading_feedback')))
 ORDER BY table_name,ordinal_position) q),
'constraints',(SELECT jsonb_agg(to_jsonb(q)) FROM (
 SELECT conrelid::regclass::text AS table_name,conname,pg_get_constraintdef(oid) AS definition
 FROM pg_constraint WHERE conrelid IN ('public.admin_memberships'::regclass,'public.admin_audit_events'::regclass)
 OR (conrelid='public.quiz_questions'::regclass AND conname='quiz_questions_question_type_check')
 ORDER BY table_name,conname) q),
'rls',(SELECT jsonb_agg(to_jsonb(q)) FROM (
 SELECT c.relname,c.relrowsecurity,c.relforcerowsecurity FROM pg_class c
 JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'
 AND c.relname IN ('admin_memberships','admin_audit_events') ORDER BY c.relname) q),
'indexes',(SELECT jsonb_agg(to_jsonb(q)) FROM (
 SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public'
 AND tablename IN ('admin_memberships','admin_audit_events') ORDER BY indexname) q),
'policies',(SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) FROM (
 SELECT tablename,policyname,permissive,roles,cmd,qual,with_check FROM pg_policies
 WHERE schemaname='public' AND tablename IN ('admin_memberships','admin_audit_events')
 ORDER BY tablename,policyname) q),
'permissions',(SELECT jsonb_agg(to_jsonb(q)) FROM (
 SELECT t.table_name,r.role_name,p.privilege,has_table_privilege(r.role_name,'public.'||t.table_name,p.privilege) AS allowed
 FROM (VALUES('admin_memberships'),('admin_audit_events')) t(table_name)
 CROSS JOIN (VALUES('anon'),('authenticated'),('service_role')) r(role_name)
 CROSS JOIN (VALUES('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER')) p(privilege)
 ORDER BY t.table_name,r.role_name,p.privilege) q),
'functions',(SELECT jsonb_agg(to_jsonb(q)) FROM (
 SELECT p.proname,pg_get_function_identity_arguments(p.oid) AS args,
 pg_get_function_result(p.oid) AS result,p.prosecdef,p.proconfig,p.proacl,
 pg_get_expr(p.proargdefaults,0) AS defaults,
 md5(regexp_replace(p.prosrc,'[[:space:]]','','g')) AS source_compact_md5
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.proname IN ('admin_assert','admin_students','admin_overview','payment_assert_admin')
 ORDER BY p.proname) q),
'triggers',(SELECT jsonb_agg(to_jsonb(q)) FROM (
 SELECT c.relname AS table_name,t.tgname,pg_get_triggerdef(t.oid) AS definition,t.tgenabled
 FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relname IN ('admin_memberships','admin_audit_events') AND NOT t.tgisinternal
 ORDER BY c.relname,t.tgname) q)
)::text) AS schema_fingerprint
