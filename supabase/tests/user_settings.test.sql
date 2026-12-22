-- ADR-0003 phase 3: the locale_code domain, public.user_settings (RLS, grants, backfill)
-- and mark_onboarding_complete(). Run with `pnpm test:db`. The drift between the domain
-- and SUPPORTED_LOCALES is checked in locale-storage.int.test.ts.
begin;
select * from no_plan();

-- AC-40 (backfill): replay the migration's own backfill statement, as the Supabase CLI
-- recorded it, for a user who existed before it ran (users created later by other test
-- suites without a sign-in have no row, so "every user has a row" is not an invariant).
create temp table qa_backfill as
  select s.stmt from supabase_migrations.schema_migrations m, unnest(m.statements) as s(stmt)
   where m.version = '20261221000000'
     and s.stmt ~* 'insert into public\.user_settings \(user_id\)\s+select id from auth\.users';
select is((select count(*)::int from qa_backfill), 1,
  'AC-40: the user_settings migration backfills a row for every auth user');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000005e0e01', 'qa-us-e@example.test');
do $$ begin execute (select stmt from qa_backfill); execute (select stmt from qa_backfill); end $$;
select results_eq(
  $$select preferred_locale::text, onboarding_complete_at from public.user_settings
     where user_id = '00000000-0000-0000-0000-0000005e0e01'$$,
  $$values (null::text, null::timestamptz)$$,
  'AC-40: the backfill gives an existing user one row, with no locale and no completion');

-- Fixtures and helpers (rolled back at the end) ---------------------------
-- A and B are members of their own workspaces; N has no workspace.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000005e0a01', 'qa-us-a@example.test'),
  ('00000000-0000-0000-0000-0000005e0b01', 'qa-us-b@example.test'),
  ('00000000-0000-0000-0000-0000005e0c01', 'qa-us-n@example.test');
insert into public.workspaces (id, name) values
  ('00000000-0000-0000-0000-0000005ea001', 'qa settings A'),
  ('00000000-0000-0000-0000-0000005eb001', 'qa settings B');
insert into public.workspace_members (workspace_id, user_id, role) values
  ('00000000-0000-0000-0000-0000005ea001', '00000000-0000-0000-0000-0000005e0a01', 'owner'),
  ('00000000-0000-0000-0000-0000005eb001', '00000000-0000-0000-0000-0000005e0b01', 'owner');

-- SQLSTATE raised by q, or '00000'. A missing object (42P01, 42883, 42704) is returned as
-- is, so a test that expects a denial never passes only because the object is missing.
create function public.qa_sqlstate(q text) returns text language plpgsql as $$
begin execute q; return '00000';
exception when others then return sqlstate; end $$;
-- Rows affected by a write, or -1 when it raises.
create function public.qa_rows(q text) returns int language plpgsql as $$
declare n int;
begin execute q; get diagnostics n = row_count; return n;
exception when others then return -1; end $$;
-- Rows of user_settings visible to the current role, or -1 without the privilege.
create function public.qa_visible() returns bigint language plpgsql as $$
declare n bigint;
begin execute 'select count(*) from public.user_settings' into n; return n;
exception when others then return -1; end $$;
grant execute on function public.qa_sqlstate(text), public.qa_rows(text), public.qa_visible()
  to anon, authenticated;
-- Acts as user sub, with an OAuth client_id claim when given.
create function public.qa_as(sub text, client_id text default null) returns void
language sql as $$
  select set_config('request.jwt.claims', jsonb_strip_nulls(jsonb_build_object(
    'sub', sub, 'role', 'authenticated', 'client_id', client_id))::text, true)
$$;

-- AC-32, BR-12: the locale_code domain ------------------------------------
select ok(to_regtype('public.locale_code') is not null,
  'BR-12: the domain public.locale_code exists');
select is(
  (select t.typtype::text || ':' || t.typbasetype::regtype::text
     from pg_type t where t.oid = to_regtype('public.locale_code')),
  'd:text', 'BR-12: locale_code is a domain over text');
select is(public.qa_sqlstate(format('select %L::public.locale_code', l)), '00000',
  format('BR-12: %s is a supported locale', l))
  from unnest(array['en-US', 'pt-BR']) as l;
select is(public.qa_sqlstate(format('select %L::public.locale_code', l)), '23514',
  format('AC-32: %L is rejected by the domain', left(l, 20)))
  from unnest(array['fr-FR', 'pt', 'en', 'pt-br', 'PT-BR', 'en_US', '', ' en-US',
                    '<script>', repeat('a', 10000),
                    $v$'; drop table public.user_settings; --$v$]) as l;

-- The table -----------------------------------------------------------------
select has_table('public', 'user_settings', 'user_settings table exists');
select is(
  (select string_agg(column_name || ':' || coalesce(domain_name, data_type) || ':' || is_nullable,
                     ', ' order by column_name)
     from information_schema.columns
    where table_schema = 'public' and table_name = 'user_settings'),
  'created_at:timestamp with time zone:NO, onboarding_complete_at:timestamp with time zone:YES, '
  || 'preferred_locale:locale_code:YES, updated_at:timestamp with time zone:NO, user_id:uuid:NO',
  'BR-16: user_settings has user_id, preferred_locale (locale_code, null), onboarding_complete_at (null), created_at, updated_at');
select is(
  (select pg_get_constraintdef(oid) from pg_constraint
    where conrelid = to_regclass('public.user_settings') and contype = 'p'),
  'PRIMARY KEY (user_id)', 'user_id is the primary key');
select fk_ok('public', 'user_settings', array['user_id'], 'auth', 'users', array['id'],
  'user_id references auth.users(id)');
select is(
  (select confdeltype::text from pg_constraint
    where conrelid = 'public.user_settings'::regclass and contype = 'f'),
  'c', 'the row is deleted with the user (on delete cascade)');
select ok(
  (select relrowsecurity from pg_class where oid = to_regclass('public.user_settings')),
  'S-2: RLS is enabled on user_settings');

-- S-2: policies and grants ---------------------------------------------------
select is(
  (select string_agg(cmd, ',' order by cmd) from pg_policies
    where schemaname = 'public' and tablename = 'user_settings' and permissive = 'PERMISSIVE'),
  'INSERT,SELECT,UPDATE', 'S-2: permissive policies for select, insert and update only (no delete)');
select ok(
  (select bool_and(coalesce(qual, '') || coalesce(with_check, '') ~ 'user_id = \( SELECT auth\.uid\(\)')
     from pg_policies
    where schemaname = 'public' and tablename = 'user_settings' and permissive = 'PERMISSIVE'),
  'S-2: every permissive policy compares user_id with auth.uid()');
select ok(not has_table_privilege('anon', 'public.user_settings',
  'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'),
  'S-2: anon has no privilege on user_settings');
select ok(has_table_privilege('authenticated', 'public.user_settings', 'SELECT'),
  'S-2: authenticated may select');
select ok(not has_table_privilege('authenticated', 'public.user_settings',
  'DELETE, TRUNCATE, REFERENCES, TRIGGER'),
  'S-2: authenticated may not delete or truncate');
select ok(not has_table_privilege('authenticated', 'public.user_settings', 'INSERT, UPDATE'),
  'S-2: authenticated has no table-wide insert or update');
select is(
  (select string_agg(column_name, ',' order by column_name)
     from information_schema.column_privileges
    where table_schema = 'public' and table_name = 'user_settings'
      and grantee = 'authenticated' and privilege_type = 'INSERT'),
  'user_id', 'S-2: authenticated may insert user_id only');
select is(
  (select string_agg(column_name, ',' order by column_name)
     from information_schema.column_privileges
    where table_schema = 'public' and table_name = 'user_settings'
      and grantee = 'authenticated' and privilege_type = 'UPDATE'),
  'preferred_locale', 'T-7, BR-16: authenticated may update preferred_locale only');

-- mark_onboarding_complete(): definer, search_path, grants -------------------
select ok(
  (select p.prosecdef and coalesce(p.proconfig @> array['search_path=""'], false)
     from pg_proc p where p.oid = to_regprocedure('public.mark_onboarding_complete()')),
  'T-18, S-6: mark_onboarding_complete is security definer with search_path = ''''');
select ok(not has_function_privilege('public', 'public.mark_onboarding_complete()', 'EXECUTE'),
  'S-6: public cannot execute mark_onboarding_complete');
select ok(not has_function_privilege('anon', 'public.mark_onboarding_complete()', 'EXECUTE'),
  'S-6: anon cannot execute mark_onboarding_complete');

-- AC-40: a user creates their own row; a repeat creates nothing ---------------
select public.qa_as('00000000-0000-0000-0000-0000005e0a01');
set local role authenticated;
select is(public.qa_rows($q$insert into public.user_settings (user_id)
  values ('00000000-0000-0000-0000-0000005e0a01') on conflict do nothing$q$), 1,
  'AC-40: A inserts their own settings row');
select is(public.qa_rows($q$insert into public.user_settings (user_id)
  values ('00000000-0000-0000-0000-0000005e0a01') on conflict do nothing$q$), 0,
  'AC-40: a second insert on conflict do nothing adds no row');
select results_eq(
  $$select preferred_locale::text, onboarding_complete_at from public.user_settings$$,
  $$values (null::text, null::timestamptz)$$,
  'AC-40: the new row has no locale and no completion, and A sees only it');

-- A updates their own locale ------------------------------------------------
select is(public.qa_rows($q$update public.user_settings set preferred_locale = 'pt-BR'
  where user_id = '00000000-0000-0000-0000-0000005e0a01'$q$), 1,
  'AC-31: A updates their own preferred_locale');
select is(public.qa_sqlstate($q$update public.user_settings set preferred_locale = 'fr-FR'$q$),
  '23514', 'AC-32: fr-FR is rejected on update');

-- T-7, BR-16: the other columns are not writable ---------------------------------
select is(public.qa_sqlstate($q$update public.user_settings set onboarding_complete_at = now()$q$),
  '42501', 'T-7: onboarding_complete_at is not updatable (permission denied)');
select is(public.qa_sqlstate($q$update public.user_settings
  set user_id = '00000000-0000-0000-0000-0000005e0b01'$q$),
  '42501', 'BR-16: user_id is not updatable');
select is(public.qa_sqlstate($q$insert into public.user_settings (user_id, onboarding_complete_at)
  values ('00000000-0000-0000-0000-0000005e0a01', now())$q$),
  '42501', 'T-7: onboarding_complete_at cannot be set on insert');
select is(public.qa_sqlstate($q$delete from public.user_settings$q$), '42501',
  'S-2: A cannot delete their own row');
reset role;
select is(
  (select preferred_locale::text || ':' || (onboarding_complete_at is null)::text
     from public.user_settings where user_id = '00000000-0000-0000-0000-0000005e0a01'),
  'pt-BR:true', 'AC-31: A''s row has pt-BR and still no completion');

-- updated_at follows real changes only
update public.user_settings set updated_at = '2026-02-02T00:00:00Z'
 where user_id = '00000000-0000-0000-0000-0000005e0a01';
update public.user_settings set preferred_locale = preferred_locale
 where user_id = '00000000-0000-0000-0000-0000005e0a01';
select is(
  (select updated_at::text from public.user_settings
    where user_id = '00000000-0000-0000-0000-0000005e0a01'),
  '2026-02-02 00:00:00+00', 'a same-value update leaves updated_at unchanged');
update public.user_settings set preferred_locale = 'en-US'
 where user_id = '00000000-0000-0000-0000-0000005e0a01';
select ok(
  (select updated_at > '2026-02-02T00:00:00Z' from public.user_settings
    where user_id = '00000000-0000-0000-0000-0000005e0a01'),
  'updated_at is set by the trigger on a change');
update public.user_settings set preferred_locale = 'pt-BR'
 where user_id = '00000000-0000-0000-0000-0000005e0a01';

-- T-6, BR-16: B against A's row ------------------------------------------------
select public.qa_as('00000000-0000-0000-0000-0000005e0b01');
set local role authenticated;
select is(public.qa_visible(), 0::bigint, 'T-6: B sees no settings row (A''s is hidden)');
select is(public.qa_rows($q$update public.user_settings set preferred_locale = 'en-US'
  where user_id = '00000000-0000-0000-0000-0000005e0a01'$q$), 0,
  'T-6: B''s update of A''s row affects 0 rows');
select is(public.qa_sqlstate($q$insert into public.user_settings (user_id)
  values ('00000000-0000-0000-0000-0000005e0c01')$q$), '42501',
  'T-6: B cannot insert a row for another user');
select is(public.qa_sqlstate($q$delete from public.user_settings
  where user_id = '00000000-0000-0000-0000-0000005e0a01'$q$), '42501',
  'T-6: B cannot delete A''s row');
reset role;
select is(
  (select preferred_locale::text from public.user_settings
    where user_id = '00000000-0000-0000-0000-0000005e0a01'),
  'pt-BR', 'T-6: A''s row is unchanged after B''s attempts');

-- anon and OAuth client tokens --------------------------------------------------
select set_config('request.jwt.claims', '', true);
set local role anon;
select is(public.qa_visible(), -1::bigint, 'S-2: anon cannot select user_settings');
reset role;

select public.qa_as('00000000-0000-0000-0000-0000005e0a01', '11111111-1111-1111-1111-111111111111');
set local role authenticated;
select is(public.qa_visible(), 0::bigint,
  'OAuth: a client_id token does not read the user''s settings');
select is(public.qa_rows($q$update public.user_settings set preferred_locale = 'en-US'$q$), 0,
  'OAuth: a client_id token does not update the user''s settings');
reset role;

-- mark_onboarding_complete() --------------------------------------------------
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select is(public.qa_sqlstate($q$select public.mark_onboarding_complete()$q$), '28000',
  'mark_onboarding_complete raises without a user');
reset role;

-- N has no membership: refused (T-7).
select public.qa_as('00000000-0000-0000-0000-0000005e0c01');
set local role authenticated;
select is(public.qa_sqlstate($q$select public.mark_onboarding_complete()$q$), '42501',
  'T-7: mark_onboarding_complete raises for a user without a workspace');
reset role;

-- An OAuth client token is refused even for a member.
select public.qa_as('00000000-0000-0000-0000-0000005e0a01', '11111111-1111-1111-1111-111111111111');
set local role authenticated;
select is(public.qa_sqlstate($q$select public.mark_onboarding_complete()$q$), '42501',
  'OAuth: mark_onboarding_complete raises for a client_id token');
reset role;

-- A (member, with a row) completes; the value is returned.
select public.qa_as('00000000-0000-0000-0000-0000005e0a01');
set local role authenticated;
select is(public.mark_onboarding_complete(), now(),
  'mark_onboarding_complete sets and returns the completion time');
reset role;

-- The first completion wins.
update public.user_settings set onboarding_complete_at = '2026-03-03T00:00:00Z'
 where user_id = '00000000-0000-0000-0000-0000005e0a01';
select public.qa_as('00000000-0000-0000-0000-0000005e0a01');
set local role authenticated;
select is(public.mark_onboarding_complete(), '2026-03-03T00:00:00Z'::timestamptz,
  'a second call returns the first completion time');
reset role;
select is(
  (select onboarding_complete_at from public.user_settings
    where user_id = '00000000-0000-0000-0000-0000005e0a01'),
  '2026-03-03T00:00:00Z'::timestamptz, 'a second call keeps the first completion time');
select is(
  (select preferred_locale::text from public.user_settings
    where user_id = '00000000-0000-0000-0000-0000005e0a01'),
  'pt-BR', 'mark_onboarding_complete leaves the locale unchanged');

-- B (member, no row yet): the call creates B's row, completed, and touches only B.
select public.qa_as('00000000-0000-0000-0000-0000005e0b01');
set local role authenticated;
select is(public.mark_onboarding_complete(), now(),
  'mark_onboarding_complete works for a member without a settings row');
reset role;
select results_eq(
  $$select user_id, preferred_locale::text, onboarding_complete_at = now()
      from public.user_settings
     where user_id in ('00000000-0000-0000-0000-0000005e0a01', '00000000-0000-0000-0000-0000005e0b01')
     order by user_id$$,
  $$values ('00000000-0000-0000-0000-0000005e0a01'::uuid, 'pt-BR'::text, false),
           ('00000000-0000-0000-0000-0000005e0b01'::uuid, null::text, true)$$,
  'B''s call writes only B''s row');

select * from finish();
rollback;
