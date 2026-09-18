import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

/** Runs only inside the disposable local database supplied by the main harness. */
export async function runTriggerSecurityTests(db) {
  const database = (await db.query('SELECT current_database() AS name')).rows[0].name;
  assert.match(database, /^payments_test_/, 'trigger fixtures require the disposable payment database');
  const migration = await readFile(new URL(
    '../supabase/migrations/20260918100502_restrict_trigger_function_execution.sql', import.meta.url,
  ), 'utf8');

  // A database without either optional function must also accept the migration.
  await db.query(migration);
  await db.query(`
    ALTER TABLE auth.users ADD COLUMN raw_user_meta_data jsonb DEFAULT '{}'::jsonb;
    ALTER TABLE public.profiles ADD COLUMN academic_path text;
    CREATE FUNCTION public.handle_new_user() RETURNS trigger LANGUAGE plpgsql
      SECURITY DEFINER SET search_path = public AS $$
    BEGIN
      INSERT INTO public.profiles(id,full_name,academic_path)
      VALUES(NEW.id,coalesce(NEW.raw_user_meta_data->>'full_name',''),
        coalesce(NEW.raw_user_meta_data->>'academic_path','sciences'));
      RETURN NEW;
    END $$;
    CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
      FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
    CREATE FUNCTION public.rls_auto_enable() RETURNS event_trigger LANGUAGE plpgsql
      SECURITY DEFINER SET search_path = pg_catalog AS $$
    DECLARE cmd record;
    BEGIN
      FOR cmd IN SELECT * FROM pg_event_trigger_ddl_commands()
        WHERE command_tag IN ('CREATE TABLE','CREATE TABLE AS','SELECT INTO')
          AND object_type IN ('table','partitioned table')
      LOOP
        IF cmd.schema_name = 'public' THEN
          EXECUTE format('ALTER TABLE IF EXISTS %s ENABLE ROW LEVEL SECURITY',cmd.object_identity);
        END IF;
      END LOOP;
    END $$;
    CREATE EVENT TRIGGER test_ensure_rls ON ddl_command_end
      WHEN TAG IN ('CREATE TABLE','CREATE TABLE AS','SELECT INTO')
      EXECUTE FUNCTION public.rls_auto_enable();
    CREATE FUNCTION public.unrelated_trigger_acl_fixture() RETURNS boolean
      LANGUAGE sql AS $$ SELECT true $$;
    GRANT EXECUTE ON FUNCTION public.handle_new_user(),public.rls_auto_enable()
      TO PUBLIC,anon,authenticated,service_role;
    GRANT INSERT ON auth.users TO authenticated;
    GRANT CREATE ON SCHEMA public TO authenticated;
  `);

  await db.query(migration);
  await db.query(migration); // Repeated release/setup must remain safe.
  for (const name of ['handle_new_user', 'rls_auto_enable']) {
    for (const role of ['anon', 'authenticated']) {
      assert.equal((await db.query('SELECT has_function_privilege($1,$2,\'EXECUTE\') AS allowed',
        [role, `public.${name}()`])).rows[0].allowed, false);
    }
    assert.equal((await db.query('SELECT has_function_privilege(\'service_role\',$1,\'EXECUTE\') AS allowed',
      [`public.${name}()`])).rows[0].allowed, true, 'preserve the existing service grant');
  }

  for (const role of ['anon', 'authenticated']) {
    await db.query(`SET ROLE ${role}`);
    await assert.rejects(db.query('SELECT public.handle_new_user()'), /permission denied/);
    await assert.rejects(db.query('SELECT public.rls_auto_enable()'), /permission denied/);
    assert.equal((await db.query('SELECT public.unrelated_trigger_acl_fixture() AS allowed')).rows[0].allowed, true);
    await db.query('RESET ROLE');
  }

  const userId = '90000000-0000-4000-8000-000000000001';
  await db.query('SET ROLE authenticated');
  await db.query('INSERT INTO auth.users(id,raw_user_meta_data) VALUES($1,$2)',
    [userId, { full_name: 'Synthetic signup', academic_path: 'sciences' }]);
  await db.query('CREATE TABLE public.trigger_rls_fixture(id integer)');
  await db.query('RESET ROLE');

  const profile = (await db.query('SELECT full_name,academic_path FROM public.profiles WHERE id=$1', [userId])).rows[0];
  assert.deepEqual(profile, { full_name: 'Synthetic signup', academic_path: 'sciences' },
    'signup trigger still creates a profile for a caller with no function EXECUTE');
  assert.equal((await db.query("SELECT relrowsecurity FROM pg_class WHERE oid='public.trigger_rls_fixture'::regclass")).rows[0].relrowsecurity,
    true, 'DDL event trigger still enables RLS for a caller with no function EXECUTE');
  console.log('Trigger EXECUTE restrictions passed: missing functions, repeat apply, direct-call denial, signup and automatic RLS remain functional.');
}
