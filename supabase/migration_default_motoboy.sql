-- Motoboy padrão da empresa (pré-selecionado em novas rotas)
alter table public.app_settings
  add column if not exists default_motoboy_id text;
