-- Product decision: OAuth client tokens (JWT with a non-empty client_id claim) must not
-- reach the workspace Data API or RPC. MCP reads go through the server (withUserDb sets
-- only {sub, role} claims), which this migration does not affect.

create function public.is_oauth_client()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(nullif((select auth.jwt()) ->> 'client_id', ''), '') <> ''
$$;

revoke execute on function public.is_oauth_client() from public, anon;
grant execute on function public.is_oauth_client() to authenticated;

-- Restrictive policies AND-combine with the existing permissive select policies.
create policy workspaces_block_oauth_client on public.workspaces
  as restrictive for select to authenticated
  using (not public.is_oauth_client());

create policy workspace_members_block_oauth_client on public.workspace_members
  as restrictive for select to authenticated
  using (not public.is_oauth_client());

-- Membership helpers also refuse OAuth tokens, so a client cannot probe membership
-- by workspace id through RPC and future policies built on them inherit the block.
create or replace function public.is_member(ws uuid)
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select not public.is_oauth_client() and exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid())
  )
$$;

create or replace function public.has_role(ws uuid, roles text[])
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select not public.is_oauth_client() and exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid()) and m.role = any (roles)
  )
$$;

-- Same function as 20261217000000, plus the OAuth client check right after the auth check.
create or replace function public.create_workspace(p_name text)
returns table (workspace_id uuid, created boolean)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_user uuid := (select auth.uid());
  v_name text := regexp_replace(p_name, '^\s+|\s+$', '', 'g');
  v_existing uuid;
  v_new uuid;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if public.is_oauth_client() then
    raise exception 'not allowed for OAuth clients' using errcode = '42501';
  end if;
  if v_name is null or char_length(v_name) not between 1 and 80 then
    raise exception 'invalid workspace name' using errcode = '22023';
  end if;

  -- Serialise calls of one user so parallel requests create a single workspace.
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 0));

  select m.workspace_id into v_existing
  from public.workspace_members m
  where m.user_id = v_user
  order by m.created_at, m.id
  limit 1;
  if found then
    return query select v_existing, false;
    return;
  end if;

  insert into public.workspaces (name) values (v_name) returning id into v_new;
  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_new, v_user, 'owner');
  return query select v_new, true;
end $$;
