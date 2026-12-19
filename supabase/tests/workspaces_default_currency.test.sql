-- ADR-0003 phase 1: the currency_code domain, workspaces.default_currency and
-- create_workspace(p_name, p_currency). Run with `pnpm test:db`. Parallel calls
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

select * from finish();
rollback;
