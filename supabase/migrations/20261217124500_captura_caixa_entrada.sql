-- Fase 1 da captura: caixa de entrada neutra + áudio guardado primeiro.
-- Migration ADITIVA: nenhuma coluna existente muda de tipo ou some, e o
-- schema backup não é tocado. Ordem de publicação: aplicar esta migration
-- ANTES de publicar o frontend novo (a captura grava nas colunas novas).
--
-- Para reverter (manual, depois de confirmar que nenhum áudio importa):
--   drop policy if exists "capturas-audio: dono apaga" on storage.objects;
--   drop policy if exists "capturas-audio: dono atualiza" on storage.objects;
--   drop policy if exists "capturas-audio: dono envia" on storage.objects;
--   drop policy if exists "capturas-audio: dono le" on storage.objects;
--   delete from storage.buckets where id = 'capturas-audio';
--   drop trigger if exists on_profile_created_seed_glossary on public.profiles;
--   drop function if exists public.seed_glossary_terms();
--   drop table if exists public.glossary_terms;
--   alter table public.tasks
--     drop column if exists capture_type, drop column if exists audio_path,
--     drop column if exists audio_duration_s, drop column if exists audio_mime_type,
--     drop column if exists raw_text, drop column if exists corrected_text,
--     drop column if exists refined_title, drop column if exists refined_text,
--     drop column if exists capture_item_type, drop column if exists suggested_area_id,
--     drop column if exists suggestion_reason, drop column if exists capture_confidence,
--     drop column if exists capture_questions, drop column if exists processing_status,
--     drop column if exists processing_error, drop column if exists processed_at;

-- ============ Colunas de captura/processamento em tasks ============
alter table public.tasks
  add column capture_type text check (capture_type in ('audio', 'texto')),
  add column audio_path text,
  add column audio_duration_s numeric(10, 2) check (audio_duration_s is null or audio_duration_s >= 0),
  add column audio_mime_type text,
  add column raw_text text,
  add column corrected_text text,
  add column refined_title text,
  add column refined_text text,
  add column capture_item_type text
    check (capture_item_type in ('tarefa', 'ideia', 'lembrete', 'duvida', 'informacao')),
  add column suggested_area_id uuid references public.areas(id) on delete set null,
  add column suggestion_reason text,
  add column capture_confidence numeric(4, 3)
    check (capture_confidence is null or (capture_confidence >= 0 and capture_confidence <= 1)),
  add column capture_questions jsonb not null default '[]'::jsonb,
  add column processing_status text
    check (processing_status in ('guardado', 'transcrevendo', 'processando', 'pronto', 'triado', 'erro')),
  add column processing_error text,
  add column processed_at timestamptz;

comment on column public.tasks.capture_type is 'audio | texto; null = tarefa comum, sem captura rápida.';
comment on column public.tasks.audio_path is 'Caminho no bucket privado capturas-audio: <user_id>/<task_id>.<ext>.';
comment on column public.tasks.raw_text is 'Texto original da captura ou transcrição bruta do áudio. Nunca sobrescrever.';
comment on column public.tasks.corrected_text is 'Transcrição corrigida (usuário ou processador), separada da bruta.';
comment on column public.tasks.refined_title is 'Título proposto pelo refinamento; vira title só quando o usuário aceita a triagem.';
comment on column public.tasks.refined_text is 'Ideia organizada pelo refinamento, em linguagem humana e concisa.';
comment on column public.tasks.suggested_area_id is 'Destino sugerido pelo processamento. Sugestão não move nada sozinha.';
comment on column public.tasks.processing_status is 'guardado | transcrevendo | processando | pronto | triado | erro.';
comment on column public.tasks.capture_questions is 'Perguntas do refinamento quando falta algo para decidir: ["..."].';

-- Fila do processador e tela da caixa: só itens capturados ainda na caixa.
create index tasks_captura_fila_idx
  on public.tasks (user_id, processing_status, created_at)
  where in_inbox and capture_type is not null;
create index tasks_suggested_area_id_idx on public.tasks (suggested_area_id);

-- ============ Glossário pessoal ============
create table public.glossary_terms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  term text not null,
  variants text[] not null default '{}',
  category text,
  pronunciation text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.glossary_terms is 'Termos próprios do usuário para a transcrição acertar (Valenzi, Sunflower...). Variantes são as formas erradas já ouvidas.';
create unique index glossary_terms_user_term_key on public.glossary_terms (user_id, lower(term));
create index glossary_terms_user_id_idx on public.glossary_terms (user_id);

create trigger set_updated_at before update on public.glossary_terms
  for each row execute function public.set_updated_at();

alter table public.glossary_terms enable row level security;
create policy "dono: select" on public.glossary_terms for select to authenticated using ((select auth.uid()) = user_id);
create policy "dono: insert" on public.glossary_terms for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "dono: update" on public.glossary_terms for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "dono: delete" on public.glossary_terms for delete to authenticated using ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.glossary_terms to authenticated;
revoke all on public.glossary_terms from anon;

-- Semente de termos: entra para quem já tem perfil e para perfis novos.
create or replace function public.seed_glossary_terms()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.glossary_terms (user_id, term, variants, category, pronunciation) values
    (new.id, 'Valenzi', array['valenci', 'valenze'], 'empresa', 'va-LEN-zi'),
    (new.id, 'Sunflower', array['sun flower', 'sanflower'], 'empresa', 'sân-fláu-er'),
    (new.id, 'Hospicare', array['hospicar'], 'empresa', null),
    (new.id, 'JM Soluções', array['jm solucoes'], 'empresa', null),
    (new.id, 'Cirúrgica Fernandes', array['cirurgica fernandes', 'cirurgia fernandes'], 'empresa', null),
    (new.id, 'BasePro', array['base pro'], 'sistema', null),
    (new.id, 'Nexo', array[]::text[], 'sistema', null),
    (new.id, 'Tarefeiro Pro', array['talifeiro'], 'sistema', null),
    (new.id, 'Super Whats', array['super watts'], 'sistema', null),
    (new.id, 'Bionexo', array['bio nexo'], 'sistema', null),
    (new.id, 'Licitanet', array['licita net'], 'sistema', null),
    (new.id, 'Omie', array['ome'], 'sistema', null),
    (new.id, 'PagBank', array['pag bank'], 'sistema', null),
    (new.id, 'empenho', array[]::text[], 'jargao', null),
    (new.id, 'pregão', array[]::text[], 'jargao', null),
    (new.id, 'licitação', array[]::text[], 'jargao', null),
    (new.id, 'Dri', array[]::text[], 'pessoa', null),
    (new.id, 'Adriele', array[]::text[], 'pessoa', null),
    (new.id, 'Diego', array[]::text[], 'pessoa', null),
    (new.id, 'Mari', array[]::text[], 'pessoa', null),
    (new.id, 'UPA Uvaranas', array['uvaranas'], 'cliente', null),
    (new.id, 'CEMA', array[]::text[], 'cliente', null),
    (new.id, 'Hemoam', array[]::text[], 'cliente', null)
  on conflict (user_id, lower(term)) do nothing;
  return new;
end;
$$;
revoke execute on function public.seed_glossary_terms() from public, anon, authenticated;

create trigger on_profile_created_seed_glossary
  after insert on public.profiles
  for each row execute function public.seed_glossary_terms();

-- Quem já existe recebe a mesma semente agora.
insert into public.glossary_terms (user_id, term, variants, category, pronunciation)
select p.id, s.term, s.variants, s.category, s.pronunciation
from public.profiles p
cross join (values
  ('Valenzi', array['valenci', 'valenze'], 'empresa', 'va-LEN-zi'),
  ('Sunflower', array['sun flower', 'sanflower'], 'empresa', 'sân-fláu-er'),
  ('Hospicare', array['hospicar'], 'empresa', null),
  ('JM Soluções', array['jm solucoes'], 'empresa', null),
  ('Cirúrgica Fernandes', array['cirurgica fernandes', 'cirurgia fernandes'], 'empresa', null),
  ('BasePro', array['base pro'], 'sistema', null),
  ('Nexo', array[]::text[], 'sistema', null),
  ('Tarefeiro Pro', array['talifeiro'], 'sistema', null),
  ('Super Whats', array['super watts'], 'sistema', null),
  ('Bionexo', array['bio nexo'], 'sistema', null),
  ('Licitanet', array['licita net'], 'sistema', null),
  ('Omie', array['ome'], 'sistema', null),
  ('PagBank', array['pag bank'], 'sistema', null),
  ('empenho', array[]::text[], 'jargao', null),
  ('pregão', array[]::text[], 'jargao', null),
  ('licitação', array[]::text[], 'jargao', null),
  ('Dri', array[]::text[], 'pessoa', null),
  ('Adriele', array[]::text[], 'pessoa', null),
  ('Diego', array[]::text[], 'pessoa', null),
  ('Mari', array[]::text[], 'pessoa', null),
  ('UPA Uvaranas', array['uvaranas'], 'cliente', null),
  ('CEMA', array[]::text[], 'cliente', null),
  ('Hemoam', array[]::text[], 'cliente', null)
) as s(term, variants, category, pronunciation)
on conflict (user_id, lower(term)) do nothing;

-- ============ Bucket privado dos áudios ============
-- Um arquivo por captura em <user_id>/<task_id>.<ext>; só o dono lê/escreve.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'capturas-audio', 'capturas-audio', false, 26214400,
  array['audio/webm', 'audio/mp4', 'audio/x-m4a', 'audio/ogg', 'audio/wav', 'audio/mpeg']
)
on conflict (id) do nothing;

create policy "capturas-audio: dono le" on storage.objects
  for select to authenticated
  using (bucket_id = 'capturas-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "capturas-audio: dono envia" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'capturas-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "capturas-audio: dono atualiza" on storage.objects
  for update to authenticated
  using (bucket_id = 'capturas-audio' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'capturas-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "capturas-audio: dono apaga" on storage.objects
  for delete to authenticated
  using (bucket_id = 'capturas-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
