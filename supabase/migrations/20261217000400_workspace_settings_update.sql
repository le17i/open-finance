-- ADR-0003 phase 2: owners and admins change the workspace default currency (BR-5),
-- and nothing else on the row (T-3). The service checks workspace:settings first and
-- filters by ctx.workspaceId; this policy is the database-side guard (BR-6).

grant update (default_currency) on public.workspaces to authenticated;

-- has_role refuses OAuth client tokens, so the Data API cannot use this policy with them.
create policy workspaces_update_settings on public.workspaces
  for update to authenticated
  using (public.has_role(id, array['owner', 'admin']))
  with check (public.has_role(id, array['owner', 'admin']));

-- Keeps updated_at current on every real change, not on a same-value write; it writes only
-- the row being changed (BR-3).
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (to_jsonb(new) - 'updated_at') is distinct from (to_jsonb(old) - 'updated_at') then
    new.updated_at := now();
  end if;
  return new;
end $$;

revoke execute on function public.set_updated_at() from public, anon, authenticated;

create trigger workspaces_set_updated_at
before update on public.workspaces
for each row execute function public.set_updated_at();
