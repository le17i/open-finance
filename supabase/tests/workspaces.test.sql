-- ADR-0001 phase 1: workspaces, workspace_members, create_workspace, RLS.
-- Run with `pnpm test:db` (supabase test db). Parallel calls (AC-4) are
-- covered in src/db/schema/workspaces.int.test.ts, pgTAP has one session.
begin;
select * from no_plan();

-- Fixtures and helpers (rolled back at the end) ---------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'qa-a@example.test'),
  ('00000000-0000-0000-0000-0000000000b2', 'qa-b@example.test'),
  ('00000000-0000-0000-0000-0000000000c3', 'qa-c@example.test'),
  ('00000000-0000-0000-0000-0000000000d4', 'qa-d@example.test');

create table public.qa_calls (
  label text, workspace_id uuid, created boolean
);
grant all on public.qa_calls to authenticated;

-- Returns the SQLSTATE raised by q, or '00000' when it succeeds. A missing
-- relation or function (42P01, 42883) is returned as is, so a test that
-- expects a denial never passes only because the object does not exist yet.
create function public.qa_sqlstate(q text) returns text
language plpgsql as $$
begin
  execute q;
  return '00000';
exception when others then
  return sqlstate;
end $$;
grant execute on function public.qa_sqlstate(text) to anon, authenticated;

-- Row count visible to the current role; 0 when the role has no privilege.
create function public.qa_visible(t text) returns bigint
language plpgsql as $$
declare n bigint;
begin
  execute format('select count(*) from %s', t) into n;
  return n;
exception when insufficient_privilege then
  return 0;
end $$;
grant execute on function public.qa_visible(text) to anon, authenticated;

-- Structure -------------------------------------------------------------
select has_table('public', 'workspaces', 'workspaces table exists');
select has_table('public', 'workspace_members', 'workspace_members table exists');
select ok(
  (select relrowsecurity from pg_class where oid = to_regclass('public.workspaces')),
  'RLS is enabled on workspaces');
select ok(
  (select relrowsecurity from pg_class where oid = to_regclass('public.workspace_members')),
  'RLS is enabled on workspace_members');
-- ADR-0003 replaced create_workspace(text) with create_workspace(text, currency_code).
select ok(to_regprocedure('public.create_workspace(text, public.currency_code)') is not null,
  'create_workspace(text, currency_code) exists');
select has_function('public', 'is_member', array['uuid'], 'is_member(uuid) exists');
select has_function('public', 'has_role', array['uuid', 'text[]'], 'has_role(uuid, text[]) exists');
select col_is_unique('public', 'workspace_members', array['workspace_id', 'user_id'],
  'unique (workspace_id, user_id)');
select ok(
  exists (select 1 from pg_indexes
          where schemaname = 'public' and tablename = 'workspace_members'
            and indexdef ~ '\(user_id\)'),
  'index on workspace_members.user_id');
select fk_ok('public', 'workspace_members', array['user_id'], 'auth', 'users', array['id'],
  'user_id references auth.users(id)');

-- security definer functions pin search_path (empty)
select is(
  (select count(*)::int from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('create_workspace', 'is_member', 'has_role')
      and p.prosecdef
      and coalesce(p.proconfig @> array['search_path=""'], false)),
  3, 'create_workspace, is_member and has_role are security definer with search_path = ''''');
select is(
  (select count(*)::int from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.prosecdef
      and p.proname not like 'qa\_%'
      and not coalesce(p.proconfig @> array['search_path=""'], false)),
  0, 'no security definer function in public lacks search_path = ''''');

-- Privileges: authenticated can only read -------------------------------
select ok(has_table_privilege('authenticated', 'public.workspaces', 'SELECT'),
  'authenticated may select workspaces');
select ok(has_table_privilege('authenticated', 'public.workspace_members', 'SELECT'),
  'authenticated may select workspace_members');
select ok(not has_table_privilege('authenticated', 'public.workspaces', 'INSERT, UPDATE, DELETE'),
  'authenticated has no write privilege on workspaces');
select ok(not has_table_privilege('authenticated', 'public.workspace_members', 'INSERT, UPDATE, DELETE'),
  'authenticated has no write privilege on workspace_members');
select ok(not has_function_privilege('anon',
  'public.create_workspace(text, public.currency_code)', 'EXECUTE'),
  'anon cannot execute create_workspace');
select ok(has_function_privilege('authenticated',
  'public.create_workspace(text, public.currency_code)', 'EXECUTE'),
  'authenticated can execute create_workspace');

-- No user: create_workspace raises -----------------------------------------
select ok(
  public.qa_sqlstate($q$select * from public.create_workspace('Nobody')$q$)
    not in ('00000', '42P01', '42883'),
  'create_workspace without an authenticated user raises');

-- AC-1: user A creates a workspace and becomes its owner -------------------
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

insert into public.qa_calls
  select 'a1', * from public.create_workspace('Alpha');

select is((select created from public.qa_calls where label = 'a1'), true,
  'AC-1: first call reports created = true');
select is((select count(*)::int from public.workspaces
            where id = (select workspace_id from public.qa_calls where label = 'a1')
              and name = 'Alpha'), 1,
  'AC-1: the workspace exists with the given name');
select results_eq(
  $$select user_id, role from public.workspace_members
     where workspace_id = (select workspace_id from public.qa_calls where label = 'a1')$$,
  $$values ('00000000-0000-0000-0000-0000000000a1'::uuid, 'owner'::text)$$,
  'AC-1: exactly one membership, the caller as owner');

-- AC-3: a second call returns the same workspace ----------------------------
insert into public.qa_calls
  select 'a2', * from public.create_workspace('Another name');

select is((select workspace_id from public.qa_calls where label = 'a2'),
          (select workspace_id from public.qa_calls where label = 'a1'),
  'AC-3: second call returns the same workspace');
select is((select created from public.qa_calls where label = 'a2'), false,
  'AC-3: second call reports created = false');
select is((select count(*)::int from public.workspaces), 1,
  'AC-3: still one workspace for the user');
select is((select count(*)::int from public.workspace_members), 1,
  'AC-3: still one membership for the user');
select is((select name from public.workspaces limit 1), 'Alpha',
  'AC-3: the existing workspace is not renamed');

-- Direct writes are denied for authenticated (even to the owner) -------------
select is(public.qa_sqlstate(
  $q$insert into public.workspaces (name) values ('Direct')$q$), '42501',
  'RLS: direct insert into workspaces is denied');
select is(public.qa_sqlstate(
  $q$update public.workspaces set name = 'Renamed'$q$), '42501',
  'RLS: direct update of workspaces is denied');
select is(public.qa_sqlstate(
  $q$delete from public.workspaces$q$), '42501',
  'RLS: direct delete from workspaces is denied');
select is(public.qa_sqlstate(
  $q$insert into public.workspace_members (workspace_id, user_id, role)
     select id, '00000000-0000-0000-0000-0000000000c3', 'owner' from public.workspaces$q$), '42501',
  'RLS: direct insert into workspace_members is denied');
select is(public.qa_sqlstate(
  $q$update public.workspace_members set role = 'viewer'$q$), '42501',
  'RLS: direct update of workspace_members is denied');
select is(public.qa_sqlstate(
  $q$delete from public.workspace_members$q$), '42501',
  'RLS: direct delete from workspace_members is denied');

-- Name validation (1 to 80 characters after trim), as user C -----------------
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}', true);

select ok(public.qa_sqlstate($q$select * from public.create_workspace('')$q$)
  not in ('00000', '42P01', '42883'), 'empty name is rejected');
select ok(public.qa_sqlstate($q$select * from public.create_workspace('    ')$q$)
  not in ('00000', '42P01', '42883'), 'blank name is rejected');
select ok(public.qa_sqlstate($q$select * from public.create_workspace(null)$q$)
  not in ('00000', '42P01', '42883'), 'null name is rejected');
select ok(public.qa_sqlstate(
  $q$select * from public.create_workspace(repeat('x', 81))$q$)
  not in ('00000', '42P01', '42883'), 'name of 81 characters is rejected');
-- Names of any whitespace are blank: same error as the empty name (22023).
select is(public.qa_sqlstate($q$select * from public.create_workspace('')$q$), '22023',
  'empty name is rejected with invalid workspace name');
select is(public.qa_sqlstate($q$select * from public.create_workspace(E'\t')$q$), '22023',
  'tab-only name is rejected like an empty name');
select is(public.qa_sqlstate($q$select * from public.create_workspace(E'\n')$q$), '22023',
  'newline-only name is rejected like an empty name');
select is(public.qa_sqlstate($q$select * from public.create_workspace(E'\r')$q$), '22023',
  'carriage-return-only name is rejected like an empty name');
select is(public.qa_sqlstate(
  $q$select * from public.create_workspace(E' \t \r\n \t ')$q$), '22023',
  'mixed whitespace-only name is rejected like an empty name');
select is((select count(*)::int from public.workspace_members), 0,
  'rejected names create nothing');
select is(public.qa_sqlstate(
  $q$select * from public.create_workspace(repeat('x', 80))$q$), '00000',
  'name of 80 characters is accepted');
reset role;
select is((select count(*)::int from public.workspaces where name = repeat('x', 80)), 1,
  'the 80 character workspace was created');
select is((select count(*)::int from public.workspaces
            where id in (select workspace_id from public.workspace_members
                          where user_id = '00000000-0000-0000-0000-0000000000c3')), 1,
  'user C has exactly one workspace');

-- anon cannot call create_workspace and sees nothing ------------------------
set local role anon;
select is(public.qa_sqlstate($q$select * from public.create_workspace('Anon')$q$), '42501',
  'anon calling create_workspace is denied');
select is(public.qa_visible('public.workspaces'), 0::bigint, 'anon sees no workspaces');
select is(public.qa_visible('public.workspace_members'), 0::bigint, 'anon sees no memberships');
reset role;

-- AC-14: user B (no membership) sees nothing of A or C ----------------------
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
set local role authenticated;
select is(public.qa_visible('public.workspaces'), 0::bigint,
  'AC-14: user B sees no workspace of others');
select is(public.qa_visible('public.workspace_members'), 0::bigint,
  'AC-14: user B sees no membership of others');
select is(public.qa_sqlstate(
  $q$update public.workspaces set name = 'Hijack'$q$), '42501',
  'AC-14: user B cannot update A''s workspace');
select is(public.qa_sqlstate(
  $q$delete from public.workspace_members$q$), '42501',
  'AC-14: user B cannot delete A''s membership');
select is(public.qa_sqlstate(
  $q$insert into public.workspace_members (workspace_id, user_id, role)
     values (gen_random_uuid(), '00000000-0000-0000-0000-0000000000b2', 'owner')$q$), '42501',
  'AC-14: user B cannot insert a membership for self');
select ok(not public.is_member(
  (select workspace_id from public.qa_calls where label = 'a1')),
  'is_member is false for a non-member');
select ok(not public.has_role(
  (select workspace_id from public.qa_calls where label = 'a1'), array['owner', 'admin', 'viewer']),
  'has_role is false for a non-member');
reset role;

-- Data written by the failed attempts is unchanged ----------------------------
select is((select name from public.workspaces
            where id = (select workspace_id from public.qa_calls where label = 'a1')), 'Alpha',
  'denied updates left the workspace untouched');

-- BR-3 / helpers: two members in one workspace, two memberships for one user --
insert into public.workspace_members (workspace_id, user_id, role)
  select workspace_id, '00000000-0000-0000-0000-0000000000b2', 'viewer'
  from public.qa_calls where label = 'a1';

select is((select count(*)::int from public.workspace_members
            where workspace_id = (select workspace_id from public.qa_calls where label = 'a1')), 2,
  'BR-3: a workspace accepts two members');

with ws2 as (
  insert into public.workspaces (name) values ('Second') returning id
)
insert into public.workspace_members (workspace_id, user_id, role)
  select id, '00000000-0000-0000-0000-0000000000a1', 'owner' from ws2;

select is((select count(*)::int from public.workspace_members
            where user_id = '00000000-0000-0000-0000-0000000000a1'), 2,
  'BR-3: a user accepts two memberships');

-- Member B (viewer) now sees the workspace and its members, not the second one
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.workspaces), 1,
  'AC-14: a member sees only the workspaces they belong to');
select is((select count(*)::int from public.workspace_members), 2,
  'AC-14: a member sees the members of their own workspace only');
select ok(public.is_member((select workspace_id from public.qa_calls where label = 'a1')),
  'is_member is true for a member');
select ok(public.has_role(
  (select workspace_id from public.qa_calls where label = 'a1'), array['viewer']),
  'has_role is true for the member''s role');
select ok(not public.has_role(
  (select workspace_id from public.qa_calls where label = 'a1'), array['owner', 'admin']),
  'has_role is false for roles the member does not hold');
reset role;

-- Role and uniqueness constraints --------------------------------------------
select is(public.qa_sqlstate(
  $q$insert into public.workspace_members (workspace_id, user_id, role)
     select workspace_id, '00000000-0000-0000-0000-0000000000c3', 'superuser'
     from public.qa_calls where label = 'a1'$q$), '23514',
  'role check constraint rejects an unknown role');
select is(public.qa_sqlstate(
  $q$insert into public.workspace_members (workspace_id, user_id, role)
     select workspace_id, '00000000-0000-0000-0000-0000000000b2', 'admin'
     from public.qa_calls where label = 'a1'$q$), '23505',
  'unique (workspace_id, user_id) rejects a duplicate membership');

-- BR-1: the last owner cannot be removed or demoted ---------------------------
select ok(public.qa_sqlstate(
  $q$delete from public.workspace_members
     where role = 'owner'
       and workspace_id = (select workspace_id from public.qa_calls where label = 'a1')$q$)
  not in ('00000', '42P01', '42883'),
  'BR-1: deleting the only owner is rejected');
select ok(public.qa_sqlstate(
  $q$update public.workspace_members set role = 'admin'
     where role = 'owner'
       and workspace_id = (select workspace_id from public.qa_calls where label = 'a1')$q$)
  not in ('00000', '42P01', '42883'),
  'BR-1: demoting the only owner is rejected');
select is((select count(*)::int from public.workspace_members
            where role = 'owner'
              and workspace_id = (select workspace_id from public.qa_calls where label = 'a1')), 1,
  'BR-1: the owner is still there after the rejected changes');

-- With a second owner, demoting one is allowed; removing a non-owner is too
update public.workspace_members set role = 'owner'
  where user_id = '00000000-0000-0000-0000-0000000000b2'
    and workspace_id = (select workspace_id from public.qa_calls where label = 'a1');
select is(public.qa_sqlstate(
  $q$update public.workspace_members set role = 'admin'
     where user_id = '00000000-0000-0000-0000-0000000000a1'
       and workspace_id = (select workspace_id from public.qa_calls where label = 'a1')$q$), '00000',
  'BR-1: demoting one of two owners is allowed');
select is(public.qa_sqlstate(
  $q$delete from public.workspace_members
     where user_id = '00000000-0000-0000-0000-0000000000a1'
       and workspace_id = (select workspace_id from public.qa_calls where label = 'a1')$q$), '00000',
  'BR-1: removing a non-owner member is allowed');

-- A name padded with spaces and tabs is accepted and stored trimmed (user D) --
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000d4","role":"authenticated"}', true);
set local role authenticated;
select is(public.qa_sqlstate(
  $q$select * from public.create_workspace(E'  \t Padded name \t  ')$q$), '00000',
  'a name padded with spaces and tabs is accepted');
reset role;
select is((select w.name from public.workspaces w
            join public.workspace_members m on m.workspace_id = w.id
            where m.user_id = '00000000-0000-0000-0000-0000000000d4'), 'Padded name',
  'the padded name is stored trimmed of spaces and tabs');

-- OAuth client tokens are blocked from the workspace Data API and RPC --------
-- Supabase OAuth access tokens carry a client_id claim (web tokens never do).
-- E is a member; F has no membership. Empty client_id counts as absent.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e5', 'qa-e@example.test'),
  ('00000000-0000-0000-0000-0000000000f6', 'qa-f@example.test');
with ws as (
  insert into public.workspaces (name) values ('OAuth fixture') returning id
)
insert into public.workspace_members (workspace_id, user_id, role)
  select id, '00000000-0000-0000-0000-0000000000e5', 'owner' from ws;

-- E with a web claim set (no client_id): sees own rows, as before
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000e5","role":"authenticated"}', true);
set local role authenticated;
select is(public.qa_visible('public.workspaces'), 1::bigint,
  'OAuth: claims without client_id read the member''s workspace');
select is(public.qa_visible('public.workspace_members'), 1::bigint,
  'OAuth: claims without client_id read the member''s membership');

-- E with an empty client_id: same as absent
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000e5","role":"authenticated","client_id":""}', true);
select is(public.qa_visible('public.workspaces'), 1::bigint,
  'OAuth: an empty client_id counts as absent for workspaces');
select is(public.qa_visible('public.workspace_members'), 1::bigint,
  'OAuth: an empty client_id counts as absent for workspace_members');

-- E with a client_id: sees nothing although a member
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000e5","role":"authenticated","client_id":"11111111-1111-1111-1111-111111111111"}', true);
select is(public.qa_visible('public.workspaces'), 0::bigint,
  'OAuth: a client_id token sees no workspaces even for a member');
select is(public.qa_visible('public.workspace_members'), 0::bigint,
  'OAuth: a client_id token sees no memberships even for a member');
select is(public.qa_sqlstate($q$select * from public.create_workspace('Via OAuth')$q$), '42501',
  'OAuth: create_workspace with a client_id token raises 42501 for a member');
reset role;

-- F (no membership) with a client_id: create_workspace denied, nothing written
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000f6","role":"authenticated","client_id":"11111111-1111-1111-1111-111111111111"}', true);
set local role authenticated;
select is(public.qa_sqlstate($q$select * from public.create_workspace('Via OAuth')$q$), '42501',
  'OAuth: create_workspace with a client_id token raises 42501 for a user with no membership');
reset role;
select is((select count(*)::int from public.workspace_members
            where user_id = '00000000-0000-0000-0000-0000000000f6'), 0,
  'OAuth: the denied create_workspace wrote no membership');
select is((select count(*)::int from public.workspaces where name = 'Via OAuth'), 0,
  'OAuth: the denied create_workspace wrote no workspace');

-- F with an empty client_id: create_workspace works as for a web session
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000f6","role":"authenticated","client_id":""}', true);
set local role authenticated;
select is(public.qa_sqlstate($q$select * from public.create_workspace('Empty client id')$q$), '00000',
  'OAuth: an empty client_id counts as absent for create_workspace');
reset role;

-- F with no client_id claim at all: the web path still works (idempotent)
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000f6","role":"authenticated"}', true);
set local role authenticated;
select is(public.qa_sqlstate($q$select * from public.create_workspace('Web again')$q$), '00000',
  'OAuth: claims without client_id can still call create_workspace');
reset role;
select is((select count(*)::int from public.workspace_members
            where user_id = '00000000-0000-0000-0000-0000000000f6'), 1,
  'OAuth: the web path created exactly one membership');

select * from finish();
rollback;
