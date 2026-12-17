-- ADR-0001 phase 1: workspaces, memberships, helpers and RLS.

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete restrict,
  role text not null check (role in ('owner', 'admin', 'viewer')),
  created_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);

create index workspace_members_user_id_idx on public.workspace_members (user_id);

-- BR-1: a workspace always keeps at least one owner.
create function public.workspace_members_keep_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Serialise changes per workspace so two concurrent demotions cannot both pass.
  perform pg_advisory_xact_lock(hashtextextended(old.workspace_id::text, 0));
  if old.role = 'owner'
     and (tg_op = 'DELETE' or new.role is distinct from 'owner' or new.workspace_id <> old.workspace_id)
     -- A cascade from deleting the workspace itself is allowed.
     and exists (select 1 from public.workspaces w where w.id = old.workspace_id)
     and not exists (
       select 1 from public.workspace_members m
       where m.workspace_id = old.workspace_id and m.role = 'owner' and m.id <> old.id
     )
  then
    raise exception 'a workspace must keep at least one owner' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create trigger workspace_members_keep_owner
before update or delete on public.workspace_members
for each row execute function public.workspace_members_keep_owner();

-- Membership helpers used by RLS policies (security definer avoids policy recursion).
create function public.is_member(ws uuid)
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid())
  )
$$;

create function public.has_role(ws uuid, roles text[])
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid()) and m.role = any (roles)
  )
$$;

revoke execute on function public.is_member(uuid) from public, anon;
revoke execute on function public.has_role(uuid, text[]) from public, anon;
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.has_role(uuid, text[]) to authenticated;

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;

create policy workspaces_select on public.workspaces
  for select to authenticated
  using (public.is_member(id));

create policy workspace_members_select on public.workspace_members
  for select to authenticated
  using (public.is_member(workspace_id));

-- Reads only: all writes go through security definer functions.
revoke all on public.workspaces, public.workspace_members from anon, authenticated;
grant select on public.workspaces, public.workspace_members to authenticated;
