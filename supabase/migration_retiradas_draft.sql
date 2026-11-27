-- Rascunho geral de retiradas (visão empresa) — não é por dia.
alter table public.app_settings
  add column if not exists retiradas_draft text not null default '';
