-- Corrige RLS multi-empresa (erro: new row violates row-level security policy for table "motoboys")
-- Causa típica: policy com subquery em profiles sujeita a RLS, ou só FOR ALL sem SELECT
-- explícito o bastante para upsert (INSERT … ON CONFLICT DO UPDATE).
-- Rode no SQL Editor do Supabase.

-- 1) Helpers SECURITY DEFINER: leem profiles sem bater no RLS
create or replace function public.user_company_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select company_id
  from public.profiles
  where user_id = auth.uid()
    and company_id is not null
  order by case when role = 'company' then 0 else 1 end
  limit 1;
$$;

create or replace function public.user_company_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select company_id
  from public.profiles
  where user_id = auth.uid()
    and company_id is not null;
$$;

create or replace function public.user_is_company_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where user_id = auth.uid()
      and role = 'company'
      and company_id is not null
  );
$$;

revoke all on function public.user_company_id() from public;
revoke all on function public.user_company_ids() from public;
revoke all on function public.user_is_company_admin() from public;
grant execute on function public.user_company_id() to authenticated;
grant execute on function public.user_company_ids() to authenticated;
grant execute on function public.user_is_company_admin() to authenticated;

grant select, insert, update, delete on table public.motoboys to authenticated;

-- 2) Recria policies das tabelas de tenant
-- motoboys
alter table public.motoboys enable row level security;
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'motoboys'
  loop
    execute format('drop policy if exists %I on public.motoboys', r.policyname);
  end loop;
end $$;

create policy "motoboys_select" on public.motoboys
  for select to authenticated
  using (company_id = public.user_company_id());

create policy "motoboys_insert" on public.motoboys
  for insert to authenticated
  with check (
    public.user_is_company_admin()
    and company_id = public.user_company_id()
  );

create policy "motoboys_update" on public.motoboys
  for update to authenticated
  using (
    public.user_is_company_admin()
    and company_id = public.user_company_id()
  )
  with check (
    public.user_is_company_admin()
    and company_id = public.user_company_id()
  );

create policy "motoboys_delete" on public.motoboys
  for delete to authenticated
  using (
    public.user_is_company_admin()
    and company_id = public.user_company_id()
  );

-- addresses
alter table public.addresses enable row level security;
drop policy if exists "addresses_all" on public.addresses;
drop policy if exists "addresses_company" on public.addresses;
drop policy if exists "addresses_select" on public.addresses;
drop policy if exists "addresses_insert" on public.addresses;
drop policy if exists "addresses_update" on public.addresses;
drop policy if exists "addresses_delete" on public.addresses;

create policy "addresses_select" on public.addresses
  for select to authenticated
  using (company_id in (select public.user_company_ids()));

create policy "addresses_insert" on public.addresses
  for insert to authenticated
  with check (
    public.user_is_company_admin()
    and company_id in (select public.user_company_ids())
  );

create policy "addresses_update" on public.addresses
  for update to authenticated
  using (
    public.user_is_company_admin()
    and company_id in (select public.user_company_ids())
  )
  with check (
    public.user_is_company_admin()
    and company_id in (select public.user_company_ids())
  );

create policy "addresses_delete" on public.addresses
  for delete to authenticated
  using (
    public.user_is_company_admin()
    and company_id in (select public.user_company_ids())
  );

-- finance_entries
alter table public.finance_entries enable row level security;
drop policy if exists "finance_entries_all" on public.finance_entries;
drop policy if exists "finance_entries_company" on public.finance_entries;
drop policy if exists "finance_entries_select" on public.finance_entries;
drop policy if exists "finance_entries_insert" on public.finance_entries;
drop policy if exists "finance_entries_update" on public.finance_entries;
drop policy if exists "finance_entries_delete" on public.finance_entries;

create policy "finance_entries_select" on public.finance_entries
  for select to authenticated
  using (company_id in (select public.user_company_ids()));

create policy "finance_entries_insert" on public.finance_entries
  for insert to authenticated
  with check (
    public.user_is_company_admin()
    and company_id in (select public.user_company_ids())
  );

create policy "finance_entries_update" on public.finance_entries
  for update to authenticated
  using (
    public.user_is_company_admin()
    and company_id in (select public.user_company_ids())
  )
  with check (
    public.user_is_company_admin()
    and company_id in (select public.user_company_ids())
  );

create policy "finance_entries_delete" on public.finance_entries
  for delete to authenticated
  using (
    public.user_is_company_admin()
    and company_id in (select public.user_company_ids())
  );

-- date_routes
alter table public.date_routes enable row level security;
drop policy if exists "date_routes_all" on public.date_routes;
drop policy if exists "date_routes_company" on public.date_routes;
drop policy if exists "date_routes_select" on public.date_routes;
drop policy if exists "date_routes_insert" on public.date_routes;
drop policy if exists "date_routes_update" on public.date_routes;
drop policy if exists "date_routes_delete" on public.date_routes;

create policy "date_routes_select" on public.date_routes
  for select to authenticated
  using (company_id in (select public.user_company_ids()));

create policy "date_routes_insert" on public.date_routes
  for insert to authenticated
  with check (
    public.user_is_company_admin()
    and company_id in (select public.user_company_ids())
  );

create policy "date_routes_update" on public.date_routes
  for update to authenticated
  using (
    public.user_is_company_admin()
    and company_id in (select public.user_company_ids())
  )
  with check (
    public.user_is_company_admin()
    and company_id in (select public.user_company_ids())
  );

create policy "date_routes_delete" on public.date_routes
  for delete to authenticated
  using (
    public.user_is_company_admin()
    and company_id in (select public.user_company_ids())
  );

-- day_routes
alter table public.day_routes enable row level security;
drop policy if exists "day_routes_all" on public.day_routes;
drop policy if exists "day_routes_company" on public.day_routes;
drop policy if exists "day_routes_select" on public.day_routes;
drop policy if exists "day_routes_insert" on public.day_routes;
drop policy if exists "day_routes_update" on public.day_routes;
drop policy if exists "day_routes_delete" on public.day_routes;

create policy "day_routes_select" on public.day_routes
  for select to authenticated
  using (company_id in (select public.user_company_ids()));

create policy "day_routes_insert" on public.day_routes
  for insert to authenticated
  with check (
    public.user_is_company_admin()
    and company_id in (select public.user_company_ids())
  );

create policy "day_routes_update" on public.day_routes
  for update to authenticated
  using (
    public.user_is_company_admin()
    and company_id in (select public.user_company_ids())
  )
  with check (
    public.user_is_company_admin()
    and company_id in (select public.user_company_ids())
  );

create policy "day_routes_delete" on public.day_routes
  for delete to authenticated
  using (
    public.user_is_company_admin()
    and company_id in (select public.user_company_ids())
  );

-- app_settings
alter table public.app_settings enable row level security;
drop policy if exists "app_settings_all" on public.app_settings;
drop policy if exists "app_settings_company" on public.app_settings;
drop policy if exists "app_settings_select" on public.app_settings;
drop policy if exists "app_settings_insert" on public.app_settings;
drop policy if exists "app_settings_update" on public.app_settings;
drop policy if exists "app_settings_delete" on public.app_settings;

create policy "app_settings_select" on public.app_settings
  for select to authenticated
  using (company_id in (select public.user_company_ids()));

create policy "app_settings_insert" on public.app_settings
  for insert to authenticated
  with check (
    public.user_is_company_admin()
    and company_id in (select public.user_company_ids())
  );

create policy "app_settings_update" on public.app_settings
  for update to authenticated
  using (
    public.user_is_company_admin()
    and company_id in (select public.user_company_ids())
  )
  with check (
    public.user_is_company_admin()
    and company_id in (select public.user_company_ids())
  );

create policy "app_settings_delete" on public.app_settings
  for delete to authenticated
  using (
    public.user_is_company_admin()
    and company_id in (select public.user_company_ids())
  );

-- 3) Sanity: contas company sem company_id (bloqueiam insert)
-- select user_id, email, role, company_id from public.profiles where role = 'company' and company_id is null;
