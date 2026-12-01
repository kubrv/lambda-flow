-- Isolamento multi-empresa: endereços, motoboys, rotas, financeiro e settings
-- Dados atuais (sem company_id) passam para a Lambda Dental Lab.

-- UUID da empresa seed Lambda (mesmo de migration_auth_billing.sql)
-- a0000000-0000-4000-8000-000000000001

-- 1) Colunas company_id
alter table public.motoboys
  add column if not exists company_id uuid references public.companies (id) on delete cascade;

alter table public.addresses
  add column if not exists company_id uuid references public.companies (id) on delete cascade;

alter table public.finance_entries
  add column if not exists company_id uuid references public.companies (id) on delete cascade;

alter table public.date_routes
  add column if not exists company_id uuid references public.companies (id) on delete cascade;

alter table public.day_routes
  add column if not exists company_id uuid references public.companies (id) on delete cascade;

alter table public.app_settings
  add column if not exists company_id uuid references public.companies (id) on delete cascade;

-- 2) Backfill: tudo que já existe pertence à Lambda
update public.motoboys
set company_id = 'a0000000-0000-4000-8000-000000000001'
where company_id is null;

update public.addresses
set company_id = 'a0000000-0000-4000-8000-000000000001'
where company_id is null;

update public.finance_entries
set company_id = 'a0000000-0000-4000-8000-000000000001'
where company_id is null;

update public.date_routes
set company_id = 'a0000000-0000-4000-8000-000000000001'
where company_id is null;

update public.day_routes
set company_id = 'a0000000-0000-4000-8000-000000000001'
where company_id is null;

update public.app_settings
set company_id = 'a0000000-0000-4000-8000-000000000001'
where company_id is null;

-- 3) NOT NULL onde possível
alter table public.motoboys alter column company_id set not null;
alter table public.addresses alter column company_id set not null;
alter table public.finance_entries alter column company_id set not null;
alter table public.date_routes alter column company_id set not null;
alter table public.day_routes alter column company_id set not null;

-- 4) PKs compostas: rotas por empresa
do $$
begin
  if exists (
    select 1 from pg_constraint
    where conname = 'date_routes_pkey' and conrelid = 'public.date_routes'::regclass
  ) then
    alter table public.date_routes drop constraint date_routes_pkey;
  end if;
exception when others then
  -- tenta nomes alternativos
  begin
    alter table public.date_routes drop constraint if exists date_routes_pkey;
  exception when others then null;
  end;
end $$;

alter table public.date_routes
  drop constraint if exists date_routes_pkey;

do $$
begin
  alter table public.date_routes
    add primary key (company_id, route_date);
exception
  when invalid_table_definition then null; -- já é PK composta
  when unique_violation then null;
end $$;

do $$
begin
  alter table public.day_routes drop constraint if exists day_routes_pkey;
exception when others then null;
end $$;

do $$
begin
  alter table public.day_routes
    add primary key (company_id, day);
exception
  when invalid_table_definition then null;
  when unique_violation then null;
end $$;

-- 5) app_settings: 1 linha por empresa (company_id vira PK)
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.app_settings'::regclass
      and contype = 'c'
  loop
    execute format('alter table public.app_settings drop constraint %I', c.conname);
  end loop;
end $$;

update public.app_settings
set company_id = 'a0000000-0000-4000-8000-000000000001'
where company_id is null;

alter table public.app_settings alter column company_id set not null;

alter table public.app_settings drop constraint if exists app_settings_pkey;
do $$
begin
  alter table public.app_settings
    add primary key (company_id);
exception
  when invalid_table_definition then null;
  when unique_violation then null;
end $$;

-- Perfis de motoboy herdam a empresa do cadastro
update public.profiles p
set company_id = m.company_id
from public.motoboys m
where p.motoboy_id = m.id
  and p.company_id is null
  and m.company_id is not null;

-- 6) Índices
create index if not exists motoboys_company_idx on public.motoboys (company_id);
create index if not exists addresses_company_idx on public.addresses (company_id);
create index if not exists finance_entries_company_idx on public.finance_entries (company_id);

-- 7) RLS por empresa — policies finais em migration_fix_tenant_rls.sql
-- (helpers SECURITY DEFINER + SELECT/INSERT/UPDATE/DELETE separados, necessários para upsert).
-- Mantém enable aqui; rode migration_fix_tenant_rls.sql em seguida.
alter table public.motoboys enable row level security;
alter table public.addresses enable row level security;
alter table public.finance_entries enable row level security;
alter table public.date_routes enable row level security;
alter table public.day_routes enable row level security;
alter table public.app_settings enable row level security;

-- Placeholder permissivo só se ainda não existir policy (evita lockout antes do fix).
-- Preferir sempre rodar migration_fix_tenant_rls.sql logo após esta.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'motoboys'
  ) then
    execute $p$
      create policy "motoboys_company" on public.motoboys
        for all using (
          company_id in (
            select company_id from public.profiles where user_id = auth.uid()
          )
        )
        with check (
          company_id in (
            select company_id from public.profiles where user_id = auth.uid()
          )
        )
    $p$;
  end if;
end $$;
