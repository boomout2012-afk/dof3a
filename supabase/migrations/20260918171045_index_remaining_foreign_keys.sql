BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- Full leading-column B-tree indexes for the remaining unindexed foreign keys.
-- Live catalog preflight found no covering index for these columns. Parent-row
-- UPDATE/DELETE checks otherwise scan each referencing table as its data grows.
-- The tables are currently small, so ordinary CREATE INDEX keeps the migration
-- atomic. Existing indexes, constraints, permissions and data stay unchanged.

CREATE INDEX activity_log_subject_id_idx ON public.activity_log USING btree (subject_id);
COMMENT ON INDEX public.activity_log_subject_id_idx IS
  'Supports subject activity lookups and subjects parent FK checks / ON DELETE SET NULL.';

CREATE INDEX admin_audit_events_actor_id_idx ON public.admin_audit_events USING btree (actor_id);
COMMENT ON INDEX public.admin_audit_events_actor_id_idx IS
  'Supports audit lookups by actor and auth.users parent FK checks.';

CREATE INDEX chat_sessions_subject_id_idx ON public.chat_sessions USING btree (subject_id);
COMMENT ON INDEX public.chat_sessions_subject_id_idx IS
  'Supports subject conversation lookups and subjects parent FK checks / ON DELETE SET NULL.';

CREATE INDEX payment_audit_events_actor_id_idx ON public.payment_audit_events USING btree (actor_id);
COMMENT ON INDEX public.payment_audit_events_actor_id_idx IS
  'Supports payment audit lookups by actor and auth.users parent FK checks.';

CREATE INDEX payment_bank_transactions_statement_id_idx ON public.payment_bank_transactions USING btree (statement_id);
COMMENT ON INDEX public.payment_bank_transactions_statement_id_idx IS
  'Supports imported-statement transaction lookups and payment_statement_imports parent FK checks.';

CREATE INDEX payment_matches_actor_id_idx ON public.payment_matches USING btree (actor_id);
COMMENT ON INDEX public.payment_matches_actor_id_idx IS
  'Supports reconciliation decision lookups by actor and auth.users parent FK checks.';

CREATE INDEX payment_orders_plan_id_idx ON public.payment_orders USING btree (plan_id);
COMMENT ON INDEX public.payment_orders_plan_id_idx IS
  'Supports orders by plan and payment_plans parent FK checks.';

CREATE INDEX payment_statement_imports_actor_id_idx ON public.payment_statement_imports USING btree (actor_id);
COMMENT ON INDEX public.payment_statement_imports_actor_id_idx IS
  'Supports statement-import lookups by actor and auth.users parent FK checks.';

CREATE INDEX quiz_generations_user_id_idx ON public.quiz_generations USING btree (user_id);
COMMENT ON INDEX public.quiz_generations_user_id_idx IS
  'Supports owned generation lookups and auth.users parent FK checks / ON DELETE CASCADE.';

CREATE INDEX quizzes_subject_id_idx ON public.quizzes USING btree (subject_id);
COMMENT ON INDEX public.quizzes_subject_id_idx IS
  'Supports quizzes by subject and subjects parent FK checks / ON DELETE SET NULL.';

CREATE INDEX study_guides_subject_id_idx ON public.study_guides USING btree (subject_id);
COMMENT ON INDEX public.study_guides_subject_id_idx IS
  'Supports guides by subject and subjects parent FK checks / ON DELETE SET NULL.';

-- The active-grant index is partial: parent checks must also cover revoked grants.
CREATE INDEX subscription_grants_user_id_idx ON public.subscription_grants USING btree (user_id);
COMMENT ON INDEX public.subscription_grants_user_id_idx IS
  'Covers auth.users parent FK checks across all grants, including revoked grants excluded by the active-grant index.';

COMMIT;
