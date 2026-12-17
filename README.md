# Tarefeiro Pro

Central pessoal de tarefas, compromissos e monitoramento (segundo cérebro).

- **Front:** React + Vite + Tailwind + Zustand
- **Banco:** Supabase (Postgres com RLS por usuário e tempo real)
- **Deploy:** Vercel, publicado automaticamente a cada push na `master`

## Rodar localmente

```bash
npm install
cp .env.example .env   # preencha URL e chave publicável do Supabase
npm run dev
```

## Banco de dados

O schema está em `supabase/migrations/`. Toda tabela tem dono (`user_id`) e só o dono
enxerga as próprias linhas. Só e-mails cadastrados em `public.allowed_signups` conseguem
criar conta.

O assistente (Cowork) lê e escreve direto no banco pelo conector do Supabase. Ao inserir
por SQL, informe `user_id` e use `source = 'cowork'`.

## Captura rápida (caixa de entrada)

A captura nasce neutra na caixa de entrada, sem empresa; chip de área é opcional.
Áudio é guardado primeiro no bucket privado `capturas-audio` e processado depois
pela função `captura-processar` (transcrição com glossário + refinamento), que
sugere destino sem mover nada sozinha.

Ordem de publicação desta fase: **migration primeiro, frontend depois**
(`20261217124500_captura_caixa_entrada.sql`), porque a captura grava nas colunas
novas. A função só processa depois de cadastrar os secrets `OPENAI_API_KEY` e
`CAPTURA_PROCESSAR_KEY` e agendar a chamada — ver
`supabase/functions/captura-processar/README.md`. Sem isso, as capturas ficam
guardadas na fila, sem perda.

## App instalável e notificações (PWA + Web Push)

O Tarefeiro é instalável (manifest + ícones) e, no iPhone, a notificação
só funciona com o app adicionado à tela de início e aberto pelo ícone:
Configurações → Notificações → “Ativar notificações neste aparelho”.
O service worker (`public/sw.js`) só recebe push e abre a tela certa —
sem cache, para nenhuma versão velha ficar presa depois de um deploy.

Avisos previstos: captura pronta para decidir (a `captura-processar`
chama a `push-enviar` ao terminar) e resumo da manhã com vencimentos e
cobranças (`tipo: resumo_diario`). Para ligar: migration
`20261217133000_push_subscriptions.sql` antes do frontend, par de chaves
VAPID (pública em `VITE_VAPID_PUBLIC_KEY` na Vercel; privada e
`PUSH_ENVIAR_KEY` nos secrets) e deploy das funções — passo a passo em
`supabase/functions/push-enviar/README.md`.
