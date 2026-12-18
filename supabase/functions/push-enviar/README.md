# push-enviar — notificações no aparelho (Web Push)

Envia notificação para os aparelhos inscritos em `push_subscriptions`
(iPhone com o Tarefeiro adicionado à tela de início e aberto pelo ícone,
ou navegador desktop). Inscrições que o serviço responder 404/410 são
apagadas automaticamente.

## O que falta para ligar (chaves e ordem)

1. Aplicar as migrations **antes** de publicar o frontend:
   `20261217124500_captura_caixa_entrada.sql` e
   `20261217133000_push_subscriptions.sql`.
2. Gerar o par de chaves VAPID uma única vez (guardar a privada como
   segredo; trocar o par depois invalida as inscrições existentes):

   ```bash
   npx web-push generate-vapid-keys
   ```
3. Cadastrar os secrets em Supabase → Edge Functions → Secrets:
   - `VAPID_PUBLIC_KEY` — chave pública do par.
   - `VAPID_PRIVATE_KEY` — chave privada do par (nunca vai ao app).
   - `VAPID_SUBJECT` — `mailto:` do responsável.
   - `PUSH_ENVIAR_KEY` — chave inventada, só para agendador e funções
     internas (a `captura-processar` usa a mesma para avisar).
4. Publicar a função: `supabase functions deploy push-enviar`
   (e republicar `captura-processar`, que ganhou o aviso opcional).
5. Colocar a chave pública no build do frontend:
   `VITE_VAPID_PUBLIC_KEY` na Vercel (e no `.env` local), depois publicar.
   Sem ela, a tela de configurações explica a pendência e nada quebra.
6. No iPhone: abrir o site no Safari → Compartilhar → Adicionar à Tela
   de Início → abrir pelo ícone → Configurações → Notificações →
   “Ativar notificações neste aparelho”.

## Gatilhos

- **Captura pronta para decidir:** a `captura-processar`, ao marcar um
  item como `pronto`, chama esta função (se `PUSH_ENVIAR_KEY` existir)
  com título “Captura pronta para decidir” e link para `/entrada`.
  Falha de push não derruba o processamento.
- **Resumo do dia (vencimentos e cobranças):** agendar uma chamada por
  manhã com `{ "tipo": "resumo_diario" }` e o header `x-push-key`.
  Ela conta tarefas vencendo/atrasadas e planejadas para hoje,
  monitoramentos com cobrança até hoje e capturas prontas
  (fuso America/Manaus); sem nada pendente, não envia. Exemplo:

  ```sql
  select cron.schedule(
    'push-resumo-diario',
    '0 11 * * *', -- 07:00 em Manaus (UTC-4)
    $$
    select net.http_post(
      url := 'https://<projeto>.supabase.co/functions/v1/push-enviar',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-push-key', public.push_chave_enviar()
      ),
      body := '{"tipo": "resumo_diario"}'::jsonb,
      timeout_milliseconds := 60000
    )
    $$
  );
  ```

  (Ajustar a função que lê a chave do Vault, como no `email-sync`.)

- **Aviso direto:** POST `{ "title", "body", "url", "tag", "user_id" }`
  com `x-push-key`, ou com a sessão do usuário (só os aparelhos dele).
