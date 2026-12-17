-- Web Push: aparelhos inscritos para receber notificação (iPhone com o
-- app na tela de início, desktop etc.). Migration ADITIVA; o schema
-- backup não é tocado. Aplicar ANTES de publicar o frontend que grava
-- aqui (botão "Ativar notificações neste aparelho").
--
-- Para reverter: drop table if exists public.push_subscriptions;

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  -- Endpoint do serviço de push do navegador; um por aparelho/navegador.
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.push_subscriptions is 'Inscrições Web Push por aparelho. A função push-enviar apaga as que o serviço responder 404/410 (aparelho que sumiu).';

-- Um endpoint pertence a um aparelho: reinscrever atualiza a linha.
create unique index push_subscriptions_endpoint_key on public.push_subscriptions (endpoint);
create index push_subscriptions_user_id_idx on public.push_subscriptions (user_id);

create trigger set_updated_at before update on public.push_subscriptions
  for each row execute function public.set_updated_at();

alter table public.push_subscriptions enable row level security;
create policy "dono: select" on public.push_subscriptions for select to authenticated using ((select auth.uid()) = user_id);
create policy "dono: insert" on public.push_subscriptions for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "dono: update" on public.push_subscriptions for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "dono: delete" on public.push_subscriptions for delete to authenticated using ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.push_subscriptions to authenticated;
revoke all on public.push_subscriptions from anon;
