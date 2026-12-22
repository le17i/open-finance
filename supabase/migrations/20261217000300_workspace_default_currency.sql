-- ADR-0003 phase 1: every workspace has a default currency (BR-1, BR-2), chosen at
-- creation or BRL. Existing rows get BRL from the column default.

alter table public.workspaces
  add column default_currency public.currency_code not null default 'BRL';

-- Replace create_workspace(p_name) with create_workspace(p_name, p_currency). The old
-- signature is dropped first so a call is never ambiguous between two overloads.
drop function public.create_workspace(text);

-- Same function as 20261217000100, plus the currency (null means BRL). An unsupported
-- currency fails the domain check before the body runs, so nothing is created (AC-3).
-- A repeated call returns the existing workspace unchanged: the first currency wins (AC-4).
create function public.create_workspace(
  p_name text,
  p_currency public.currency_code default null
)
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

  insert into public.workspaces (name, default_currency)
  values (v_name, coalesce(p_currency, 'BRL'::public.currency_code))
  returning id into v_new;
  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_new, v_user, 'owner');
  return query select v_new, true;
end $$;

revoke execute on function public.create_workspace(text, public.currency_code) from public, anon;
grant execute on function public.create_workspace(text, public.currency_code) to authenticated;
