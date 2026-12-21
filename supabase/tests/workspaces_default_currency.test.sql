-- ADR-0003 phases 1 and 2: the currency_code domain, workspaces.default_currency,
-- create_workspace(p_name, p_currency) and changing the default currency (owner and
-- admin only, that column only). Run with `pnpm test:db`. Parallel calls
-- (AC-4) are covered in src/features/workspaces/service.int.test.ts, pgTAP has one session.
begin;
select * from no_plan();

-- Fixtures and helpers (rolled back at the end) ---------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000c0a001', 'qa-cur-a@example.test'),
  ('00000000-0000-0000-0000-000000c0a002', 'qa-cur-b@example.test'),
  ('00000000-0000-0000-0000-000000c0a003', 'qa-cur-c@example.test'),
  ('00000000-0000-0000-0000-000000c0a004', 'qa-cur-d@example.test');

create table public.qa_calls (
  label text, workspace_id uuid, created boolean
);
grant all on public.qa_calls to authenticated;

-- Returns the SQLSTATE raised by q, or '00000' when it succeeds. A missing
-- relation, function or type (42P01, 42883, 42704) is returned as is, so a test
-- that expects a rejection never passes only because the object does not exist yet.
create function public.qa_sqlstate(q text) returns text
language plpgsql as $$
begin
  execute q;
  return '00000';
exception when others then
  return sqlstate;
end $$;
grant execute on function public.qa_sqlstate(text) to anon, authenticated;

-- BR-7: the domain and its values ------------------------------------------
select ok(to_regtype('public.currency_code') is not null,
  'BR-7: the domain public.currency_code exists');
select is(
  (select t.typtype::text || ':' || t.typbasetype::regtype::text
     from pg_type t where t.oid = to_regtype('public.currency_code')),
  'd:text', 'BR-7: currency_code is a domain over text');

select is(public.qa_sqlstate(format('select %L::public.currency_code', c)), '00000',
  format('BR-7: %s is a supported currency', c))
  from unnest(array['USD', 'EUR', 'BRL', 'GBP', 'JPY', 'CAD', 'AUD']) as c;

select is(public.qa_sqlstate(format('select %L::public.currency_code', c)), '23514',
  format('BR-7: %L is rejected by the domain', left(c, 20)))
  from unnest(array['usd', 'Usd', 'brl', 'XYZ', 'BTC', '', ' BRL', 'BRL ', 'US',
                    repeat('A', 10000), $v$'; drop table public.workspaces; --$v$]) as c;

-- BR-1, BR-2: the column ---------------------------------------------------
select is(
  (select domain_schema || '.' || domain_name || ':' || is_nullable
     from information_schema.columns
    where table_schema = 'public' and table_name = 'workspaces'
      and column_name = 'default_currency'),
  'public.currency_code:NO',
  'BR-1: workspaces.default_currency uses currency_code and is not null');
select ok(
  (select column_default from information_schema.columns
    where table_schema = 'public' and table_name = 'workspaces'
      and column_name = 'default_currency') like '''BRL''%',
  'BR-2: workspaces.default_currency defaults to BRL');

-- A row written without a currency (as every row before the migration was) has BRL.
-- `add column ... not null default 'BRL'` fills existing rows with the same default.
insert into public.workspaces (name) values ('qa legacy workspace');
select is(
  (select default_currency::text from public.workspaces where name = 'qa legacy workspace'),
  'BRL', 'BR-2: a workspace stored without a currency has BRL');
select is((select count(*)::int from public.workspaces where default_currency is null), 0,
  'BR-1: no workspace has a null default currency');

select is(public.qa_sqlstate(
  $q$update public.workspaces set default_currency = null where name = 'qa legacy workspace'$q$),
  '23502', 'BR-1: a null default currency is rejected');
select is(public.qa_sqlstate(
  $q$update public.workspaces set default_currency = 'usd' where name = 'qa legacy workspace'$q$),
  '23514', 'BR-1: a lower-case currency is rejected');
select is(public.qa_sqlstate(
  $q$update public.workspaces set default_currency = 'XYZ' where name = 'qa legacy workspace'$q$),
  '23514', 'BR-1: an unsupported currency is rejected');

-- BR-3: the setting never writes another table ------------------------------
select is(
  (select count(*)::int
     from pg_trigger t join pg_proc p on p.oid = t.tgfoid
    where t.tgrelid = 'public.workspaces'::regclass
      and not t.tgisinternal
      and ((t.tgtype & 2) = 0 or p.prosrc ~* '\m(insert|update|delete)\M')),
  0, 'BR-3: no AFTER trigger and no trigger that writes rows on workspaces');
select is(
  (select count(*)::int from pg_rules where schemaname = 'public' and tablename = 'workspaces'),
  0, 'BR-3: no rule on workspaces');

-- create_workspace(p_name, p_currency) -------------------------------------
select ok(to_regprocedure('public.create_workspace(text)') is null,
  'the one-argument create_workspace(text) is dropped');
select ok(to_regprocedure('public.create_workspace(text, public.currency_code)') is not null,
  'create_workspace(text, currency_code) exists');
select is(
  (select count(*)::int from pg_proc
    where pronamespace = 'public'::regnamespace and proname = 'create_workspace'),
  1, 'there is one create_workspace, so a call is never ambiguous');
select ok(
  (select p.prosecdef and coalesce(p.proconfig @> array['search_path=""'], false)
     from pg_proc p
    where p.oid = to_regprocedure('public.create_workspace(text, public.currency_code)')),
  'T-18: create_workspace is security definer with search_path = ''''');
select ok(
  (select pg_get_function_arguments(p.oid) ~ 'p_currency (public\.)?currency_code DEFAULT NULL'
     from pg_proc p
    where p.oid = to_regprocedure('public.create_workspace(text, public.currency_code)')),
  'p_currency is optional (default null)');
select ok(not has_function_privilege('public',
  'public.create_workspace(text, public.currency_code)', 'EXECUTE'),
  'S-6: public cannot execute create_workspace');
select ok(not has_function_privilege('anon',
  'public.create_workspace(text, public.currency_code)', 'EXECUTE'),
  'S-6: anon cannot execute create_workspace');
select ok(has_function_privilege('authenticated',
  'public.create_workspace(text, public.currency_code)', 'EXECUTE'),
  'authenticated can execute create_workspace');

-- AC-2: without a currency the workspace gets BRL (user A) -------------------
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000c0a001","role":"authenticated"}', true);
set local role authenticated;
insert into public.qa_calls select 'a1', * from public.create_workspace('No currency');
reset role;
select is(
  (select default_currency::text from public.workspaces
    where id = (select workspace_id from public.qa_calls where label = 'a1')),
  'BRL', 'AC-2: create_workspace(name) without a currency creates the workspace with BRL');

-- AC-1 and AC-4: USD first, then BRL keeps USD (user B) ------------------------
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000c0a002","role":"authenticated"}', true);
set local role authenticated;
insert into public.qa_calls select 'b1', * from public.create_workspace('Dollar home', 'USD');
insert into public.qa_calls select 'b2', * from public.create_workspace('Real home', 'BRL');
reset role;
select is((select created from public.qa_calls where label = 'b1'), true,
  'AC-1: the first call creates the workspace');
select is(
  (select default_currency::text from public.workspaces
    where id = (select workspace_id from public.qa_calls where label = 'b1')),
  'USD', 'AC-1: create_workspace(name, USD) creates the workspace with USD');
select is((select workspace_id from public.qa_calls where label = 'b2'),
          (select workspace_id from public.qa_calls where label = 'b1'),
  'AC-4: a repeated call returns the same workspace');
select is((select created from public.qa_calls where label = 'b2'), false,
  'AC-4: a repeated call reports created = false');
select is(
  (select default_currency::text || ':' || name from public.workspaces
    where id = (select workspace_id from public.qa_calls where label = 'b1')),
  'USD:Dollar home', 'AC-4: the first currency wins and the workspace is unchanged');
select is(
  (select count(*)::int from public.workspace_members
    where user_id = '00000000-0000-0000-0000-000000c0a002'),
  1, 'AC-4: still one membership for the user');

-- AC-3: an unsupported currency creates nothing (user C) -----------------------
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000c0a003","role":"authenticated"}', true);
set local role authenticated;
select is(public.qa_sqlstate(
  format('select * from public.create_workspace(%L, %L)', 'Bad currency', c)), '23514',
  format('AC-3: create_workspace with currency %L is rejected', c))
  from unnest(array['XYZ', 'usd', '']) as c;
reset role;
select is(
  (select count(*)::int from public.workspace_members
    where user_id = '00000000-0000-0000-0000-000000c0a003'),
  0, 'AC-3: no membership was created for the rejected calls');
select is((select count(*)::int from public.workspaces where name = 'Bad currency'), 0,
  'AC-3: no workspace was created for the rejected calls');

-- An explicit null currency means BRL (user D) ------------------------------
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000c0a004","role":"authenticated"}', true);
set local role authenticated;
insert into public.qa_calls select 'd1', * from public.create_workspace('Null currency', null);
reset role;
select is(
  (select default_currency::text from public.workspaces
    where id = (select workspace_id from public.qa_calls where label = 'd1')),
  'BRL', 'AC-2: create_workspace(name, null) creates the workspace with BRL');

-- anon cannot call it, whatever the currency --------------------------------
set local role anon;
select is(public.qa_sqlstate($q$select * from public.create_workspace('Anon', 'USD')$q$),
  '42501', 'anon calling create_workspace(name, currency) is denied');
reset role;

-- Phase 2: changing the default currency ------------------------------------
-- Users: A owner, A2 admin, V viewer of workspace WA; B owner of workspace WB.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000c0b001', 'qa-cur2-a@example.test'),
  ('00000000-0000-0000-0000-000000c0b002', 'qa-cur2-a2@example.test'),
  ('00000000-0000-0000-0000-000000c0b003', 'qa-cur2-v@example.test'),
  ('00000000-0000-0000-0000-000000c0b004', 'qa-cur2-b@example.test');
insert into public.workspaces (id, name, updated_at) values
  ('00000000-0000-0000-0000-00000000aa01', 'qa WA', '2026-01-01T00:00:00Z'),
  ('00000000-0000-0000-0000-00000000bb01', 'qa WB', '2026-01-01T00:00:00Z');
insert into public.workspace_members (workspace_id, user_id, role) values
  ('00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-000000c0b001', 'owner'),
  ('00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-000000c0b002', 'admin'),
  ('00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-000000c0b003', 'viewer'),
  ('00000000-0000-0000-0000-00000000bb01', '00000000-0000-0000-0000-000000c0b004', 'owner');

-- Rows changed by the last statement run through qa_rows (0 when denied by RLS).
create function public.qa_rows(q text) returns int
language plpgsql as $$
declare n int;
begin
  execute q;
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function public.qa_rows(text) to authenticated;

-- A hash of every row of every public table except workspaces and the qa fixtures.
create function public.qa_snapshot() returns text
language plpgsql as $$
declare
  t record;
  h text;
  acc text := '';
begin
  for t in
    select tablename from pg_tables
    where schemaname = 'public' and tablename <> 'workspaces' and tablename not like 'qa\_%'
    order by tablename
  loop
    execute format(
      'select coalesce(md5(string_agg(x::text, %L order by x::text)), %L) from public.%I x',
      ',', '', t.tablename) into h;
    acc := acc || t.tablename || ':' || h || ';';
  end loop;
  return acc;
end $$;

-- S-1: grants and the policy
select ok(has_column_privilege('authenticated', 'public.workspaces', 'default_currency', 'UPDATE'),
  'S-1: authenticated may update default_currency');
select ok(not has_column_privilege('authenticated', 'public.workspaces', c, 'UPDATE'),
  format('S-1, T-3: authenticated may not update %s', c))
  from unnest(array['id', 'name', 'created_at', 'updated_at']) as c;
select ok(not has_table_privilege('authenticated', 'public.workspaces', 'INSERT, DELETE'),
  'S-1: authenticated still has no insert or delete on workspaces');
select ok(not has_column_privilege('anon', 'public.workspaces', 'default_currency', 'UPDATE'),
  'S-1: anon may not update default_currency');
select is(
  (select format('%s|%s|%s', p.cmd, array_to_string(p.roles, ','), p.permissive)
     from pg_policies p
    where p.schemaname = 'public' and p.tablename = 'workspaces'
      and p.policyname = 'workspaces_update_settings'),
  'UPDATE|authenticated|PERMISSIVE', 'S-1: workspaces_update_settings is an update policy for authenticated');
select ok(
  (select p.qual = p.with_check and p.qual ~ 'has_role\(id, ARRAY\[''owner''::text, ''admin''::text\]\)'
     from pg_policies p
    where p.schemaname = 'public' and p.tablename = 'workspaces'
      and p.policyname = 'workspaces_update_settings'),
  'R-2: using and with check are both has_role(id, owner, admin)');
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'workspaces' and cmd in ('UPDATE', 'ALL')),
  1, 'S-1: workspaces_update_settings is the only update policy on workspaces');

-- AC-9, BR-5: the viewer changes nothing
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000c0b003","role":"authenticated"}', true);
set local role authenticated;
select is(public.qa_rows(
  $q$update public.workspaces set default_currency = 'USD'
     where id = '00000000-0000-0000-0000-00000000aa01'$q$), 0,
  'AC-9, BR-5: a viewer''s update affects 0 rows');
reset role;
select is((select default_currency::text from public.workspaces
            where id = '00000000-0000-0000-0000-00000000aa01'), 'BRL',
  'AC-9: the currency stays BRL after the viewer''s attempt');

-- AC-12, BR-6: B's owner changes nothing in A, with or without a filter
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000c0b004","role":"authenticated"}', true);
set local role authenticated;
select is(public.qa_rows(
  $q$update public.workspaces set default_currency = 'JPY'
     where id = '00000000-0000-0000-0000-00000000aa01'$q$), 0,
  'AC-12: B''s owner cannot update A''s row');
select is(public.qa_rows(
  $q$update public.workspaces set default_currency = 'GBP'$q$), 1,
  'AC-12: B''s owner without a filter updates only B''s own row');
reset role;
select is((select default_currency::text from public.workspaces
            where id = '00000000-0000-0000-0000-00000000aa01'), 'BRL',
  'AC-12: A is unchanged after B''s attempts');

-- T-3: other columns are not writable, even for the owner
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000c0b001","role":"authenticated"}', true);
set local role authenticated;
select is(public.qa_sqlstate(
  $q$update public.workspaces set name = 'Renamed'
     where id = '00000000-0000-0000-0000-00000000aa01'$q$), '42501',
  'T-3: the owner''s update of name is permission denied');
select is(public.qa_sqlstate(
  $q$update public.workspaces set id = gen_random_uuid()
     where id = '00000000-0000-0000-0000-00000000aa01'$q$), '42501',
  'T-3: the owner''s update of id is permission denied');
select is(public.qa_sqlstate(
  $q$update public.workspaces set default_currency = 'usd'
     where id = '00000000-0000-0000-0000-00000000aa01'$q$), '23514',
  'T-4: an unsupported currency is rejected by the domain');

-- OAuth client tokens cannot use the policy (has_role refuses them)
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000c0b001","role":"authenticated","client_id":"11111111-1111-1111-1111-111111111111"}', true);
select is(public.qa_rows(
  $q$update public.workspaces set default_currency = 'EUR'
     where id = '00000000-0000-0000-0000-00000000aa01'$q$), 0,
  'an OAuth client token of the owner updates 0 rows');

-- AC-5, AC-7: the owner changes it; only that column of that row changes
reset role;
create table public.qa_before (other_tables text, other_workspaces text, wa text);
insert into public.qa_before
  select public.qa_snapshot(),
         (select md5(string_agg(w::text, ',' order by w.id)) from public.workspaces w
           where w.id <> '00000000-0000-0000-0000-00000000aa01'),
         (select id::text || name || created_at::text from public.workspaces
           where id = '00000000-0000-0000-0000-00000000aa01');

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000c0b001","role":"authenticated"}', true);
set local role authenticated;
select is(public.qa_rows(
  $q$update public.workspaces set default_currency = 'USD'
     where id = '00000000-0000-0000-0000-00000000aa01'$q$), 1,
  'AC-5: the owner''s update affects 1 row');
reset role;
select is((select default_currency::text from public.workspaces
            where id = '00000000-0000-0000-0000-00000000aa01'), 'USD',
  'AC-5: the currency is USD');
select is(public.qa_snapshot(), (select other_tables from public.qa_before),
  'AC-7: changing default_currency writes no other public table');
select is(
  (select md5(string_agg(w::text, ',' order by w.id)) from public.workspaces w
    where w.id <> '00000000-0000-0000-0000-00000000aa01'),
  (select other_workspaces from public.qa_before),
  'AC-7: no other workspace row changed');
select is(
  (select id::text || name || created_at::text from public.workspaces
    where id = '00000000-0000-0000-0000-00000000aa01'),
  (select wa from public.qa_before),
  'AC-7: the id, name and created_at of the row are unchanged');
select ok(
  (select updated_at > '2026-01-01T00:00:00Z' from public.workspaces
    where id = '00000000-0000-0000-0000-00000000aa01'),
  'updated_at is set by the trigger on a change');

-- A same-value write is not a change: updated_at stays as it was.
update public.workspaces set updated_at = '2026-02-02T00:00:00Z'
 where id = '00000000-0000-0000-0000-00000000aa01';
update public.workspaces set default_currency = default_currency
 where id = '00000000-0000-0000-0000-00000000aa01';
select is(
  (select updated_at::text from public.workspaces
    where id = '00000000-0000-0000-0000-00000000aa01'),
  '2026-02-02 00:00:00+00',
  'a same-value update leaves updated_at unchanged');

-- AC-6: the admin changes it
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000c0b002","role":"authenticated"}', true);
set local role authenticated;
select is(public.qa_rows(
  $q$update public.workspaces set default_currency = 'EUR'
     where id = '00000000-0000-0000-0000-00000000aa01'$q$), 1,
  'AC-6: the admin''s update affects 1 row');
reset role;
select is((select default_currency::text from public.workspaces
            where id = '00000000-0000-0000-0000-00000000aa01'), 'EUR',
  'AC-6: the currency is EUR');

-- anon is denied
set local role anon;
select is(public.qa_sqlstate(
  $q$update public.workspaces set default_currency = 'USD'$q$), '42501',
  'P-6: anon cannot update workspaces');
reset role;

select * from finish();
rollback;
