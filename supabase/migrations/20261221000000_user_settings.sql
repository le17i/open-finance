-- ADR-0003 phase 3: the supported locales (BR-12) and one settings row per user (BR-16).
-- locale_code mirrors SUPPORTED_LOCALES in src/lib/i18n/locales.ts; the drift test
-- (locale-storage.int.test.ts) fails when the two lists differ. Case-sensitive: 'pt-br' is rejected.

create domain public.locale_code as text
  check (value in ('en-US', 'pt-BR'));

-- No financial data; the row has no meaning without the user, so it goes with them.
create table public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  preferred_locale public.locale_code null,
  onboarding_complete_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- AC-40: every existing user gets a row with no locale and no completion.
insert into public.user_settings (user_id)
select id from auth.users
on conflict do nothing;

create trigger user_settings_set_updated_at
before update on public.user_settings
for each row execute function public.set_updated_at();

alter table public.user_settings enable row level security;

-- BR-16: a user sees and changes only their own row. No delete policy.
create policy user_settings_select on public.user_settings
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy user_settings_insert on public.user_settings
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy user_settings_update on public.user_settings
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Same product decision as 20261217000100: OAuth client tokens do not reach this table.
create policy user_settings_block_oauth_client on public.user_settings
  as restrictive for all to authenticated
  using (not public.is_oauth_client())
  with check (not public.is_oauth_client());

-- T-7: only preferred_locale is writable by the user; onboarding_complete_at is set by
-- mark_onboarding_complete() alone.
revoke all on public.user_settings from anon, authenticated;
grant select on public.user_settings to authenticated;
grant insert (user_id) on public.user_settings to authenticated;
grant update (preferred_locale) on public.user_settings to authenticated;

-- Records the first onboarding completion of the signed-in user and returns it. Needs a
-- membership; a later call keeps the first value. Creates the row when it is missing.
create function public.mark_onboarding_complete()
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_at timestamptz;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if public.is_oauth_client() then
    raise exception 'not allowed for OAuth clients' using errcode = '42501';
  end if;
  if not exists (select 1 from public.workspace_members m where m.user_id = v_user) then
    raise exception 'no workspace membership' using errcode = '42501';
  end if;

  insert into public.user_settings as s (user_id, onboarding_complete_at)
  values (v_user, now())
  on conflict (user_id) do update
    set onboarding_complete_at = coalesce(s.onboarding_complete_at, excluded.onboarding_complete_at)
  returning s.onboarding_complete_at into v_at;
  return v_at;
end $$;

revoke execute on function public.mark_onboarding_complete() from public, anon;
grant execute on function public.mark_onboarding_complete() to authenticated;
