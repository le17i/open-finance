-- Review fix: trim every kind of whitespace (tab, newline, CR) from the workspace name,
-- not only spaces. Same function as 20261211000100, only the trim changes.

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

