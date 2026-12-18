# captura-processar

Transcreve o áudio guardado na caixa de entrada e refina a captura
(título, texto organizado, destino sugerido com confiança). Não move nada
sozinho: o item fica `pronto` e quem decide é o usuário na tela Entrada.

## O que falta para ligar (decisão/secret do Julien)

Sem estes passos a função responde 501 e as capturas ficam guardadas na
fila (`processing_status = 'guardado'`), sem perda:

1. Aplicar a migration `20261217124500_captura_caixa_entrada.sql`
   **antes** de publicar o frontend novo.
2. Cadastrar os secrets em Supabase → Edge Functions → Secrets:
   - `OPENAI_API_KEY` — chave da OpenAI (transcrição + refinamento).
   - `CAPTURA_PROCESSAR_KEY` — chave inventada, só para o agendador.
   - Opcionais: `OPENAI_TRANSCRIBE_MODEL` (padrão `gpt-transcribe`; não usar
  `whisper-1`, deprecado com desligamento em 26/02/2027) e
  `OPENAI_REFINE_MODEL` (padrão `gpt-4o-mini`).
3. Publicar a função: `supabase functions deploy captura-processar`.
4. Agendar a chamada (a cada 2 minutos, por exemplo), guardando a chave
   no Vault como já é feito com o `email-sync`. Exemplo de SQL, ajustando
   a função que lê a chave do Vault:

```sql
select cron.schedule(
  'captura-processar',
  '*/2 * * * *',
  $$
  select net.http_post(
    url := 'https://<projeto>.supabase.co/functions/v1/captura-processar',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-captura-key', public.captura_chave_processar()
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  )
  $$
);
```

Também dá para chamar pelo app com a sessão do usuário (processa só as
capturas dele), sem a chave do agendador.

## Contrato de estados (`tasks.processing_status`)

`guardado → transcrevendo → processando → pronto → triado`, com `erro`
gravando o motivo em `processing_error`. A transcrição bruta vai para
`raw_text` antes do refinamento e nunca é sobrescrita; correção do
usuário vai para `corrected_text`. Sugestão com confiança abaixo de 0,6
não é gravada como destino.
