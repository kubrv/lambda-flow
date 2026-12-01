-- FIX RÁPIDO: new row violates row-level security policy for table "motoboys"
-- Cole TUDO no SQL Editor do Supabase e rode uma vez.
-- Depois: Auth → usuário → confirme que profiles.role = 'company' e company_id preenchido.

-- 0) Grants (sem isso o RLS nem chega a avaliar WITH CHECK direito em alguns projetos)
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.motoboys to authenticated;
grant select on table public.profiles to authenticated;

-- 1) Helpers SECURITY DEFINER (não sofrem RLS de profiles)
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

-- 2) Remove QUALQUER policy antiga em motoboys
do $$
declare r record;
begin
  for r in
    select policyname
    from pg_policies
    where schemaname = 'public' and tablename = 'motoboys'
  loop
    execute format('drop policy if exists %I on public.motoboys', r.policyname);
  end loop;
end $$;

alter table public.motoboys enable row level security;

-- 3) Policies novas (upsert precisa de SELECT + INSERT + UPDATE)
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

-- 4) Diagnóstico: contas company sem empresa (essas NÃO conseguem inserir)
select user_id, email, role, company_id
from public.profiles
where role = 'company' and company_id is null;

-- Se aparecer linha acima, vincule a empresa:
-- update public.profiles
-- set company_id = 'SEU-UUID-DA-EMPRESA'
-- where user_id = 'SEU-USER-UUID';
