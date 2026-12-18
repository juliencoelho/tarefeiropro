// Envia Web Push para os aparelhos inscritos (push_subscriptions).
//
// Quem pode chamar:
//   - Agendador/outras funções, com o header x-push-key (secret
//     PUSH_ENVIAR_KEY): pode avisar qualquer usuário e rodar o resumo.
//   - O app com a sessão do usuário: só avisa os aparelhos dele mesmo.
//
// Corpo (JSON):
//   { "title": "...", "body": "...", "url": "/entrada", "tag": "captura",
//     "user_id": "<uuid, só agendador>" }
//   { "tipo": "resumo_diario", "user_id": "<uuid, opcional>" }
//     -> monta o aviso de vencimentos/cobranças de hoje (America/Manaus)
//        e capturas prontas; sem nada pendente, não envia.
//
// Secrets necessários (Supabase → Edge Functions → Secrets):
//   VAPID_PUBLIC_KEY   mesma chave pública do build (VITE_VAPID_PUBLIC_KEY)
//   VAPID_PRIVATE_KEY  chave privada do par VAPID (nunca vai ao app)
//   VAPID_SUBJECT      mailto: do responsável (ex.: mailto:voce@exemplo.com)
//   PUSH_ENVIAR_KEY    chave inventada, só para agendador/funções internas
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import webpush from 'npm:web-push@3.6.7';
import { mensagemDeErro, servidor, usuarioDaRequisicao } from '../_shared/microsoft.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-push-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (corpo: unknown, status = 200): Response =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const db = servidor();

interface Inscricao {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

interface Aviso {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

async function enviarPara(inscricoes: Inscricao[], aviso: Aviso) {
  const payload = JSON.stringify(aviso);
  let enviadas = 0;
  let removidas = 0;
  let falhas = 0;
  for (const inscricao of inscricoes) {
    try {
      await webpush.sendNotification(
        { endpoint: inscricao.endpoint, keys: { p256dh: inscricao.p256dh, auth: inscricao.auth } },
        payload,
        { TTL: 60 * 60 * 12 },
      );
      enviadas += 1;
    } catch (e) {
      const status = (e as { statusCode?: number })?.statusCode;
      if (status === 404 || status === 410) {
        // Aparelho desinstalou/expirou: limpa para não tentar de novo.
        await db.from('push_subscriptions').delete().eq('id', inscricao.id);
        removidas += 1;
      } else {
        falhas += 1;
        console.warn('Push falhou:', status ?? '', mensagemDeErro(e));
      }
    }
  }
  return { enviadas, removidas, falhas };
}

function hojeEmManaus(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Manaus' }).format(new Date());
}

async function avisoResumo(userId: string): Promise<Aviso | null> {
  const hoje = hojeEmManaus();
  const [tarefas, cobrancas, capturas] = await Promise.all([
    db.from('tasks').select('id', { count: 'exact', head: true })
      .eq('user_id', userId).neq('status', 'feito').eq('in_inbox', false)
      .or(`due_date.lte.${hoje},planned_for.eq.${hoje}`),
    db.from('monitoring_items').select('id', { count: 'exact', head: true })
      .eq('user_id', userId).eq('status', 'aberto').lte('follow_up_on', hoje),
    db.from('tasks').select('id', { count: 'exact', head: true })
      .eq('user_id', userId).eq('in_inbox', true).eq('processing_status', 'pronto'),
  ]);
  const partes: string[] = [];
  if (tarefas.count) partes.push(`${tarefas.count} ${tarefas.count === 1 ? 'tarefa vence' : 'tarefas vencem'} hoje ou estão atrasadas`);
  if (cobrancas.count) partes.push(`${cobrancas.count} ${cobrancas.count === 1 ? 'cobrança para fazer' : 'cobranças para fazer'}`);
  if (capturas.count) partes.push(`${capturas.count} ${capturas.count === 1 ? 'captura pronta' : 'capturas prontas'} para decidir`);
  if (!partes.length) return null;
  return {
    title: 'Tarefeiro Pro — seu dia',
    body: partes.join(' · '),
    url: '/',
    tag: `resumo-${hoje}`,
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ erro: 'Use POST.' }, 405);

  const chaveAgendador = Deno.env.get('PUSH_ENVIAR_KEY');
  const viaAgendador = Boolean(chaveAgendador) && req.headers.get('x-push-key') === chaveAgendador;
  const usuario = viaAgendador ? null : await usuarioDaRequisicao(req);
  if (!viaAgendador && !usuario) return json({ erro: 'Não autorizado.' }, 401);

  const publica = Deno.env.get('VAPID_PUBLIC_KEY');
  const privada = Deno.env.get('VAPID_PRIVATE_KEY');
  const assunto = Deno.env.get('VAPID_SUBJECT');
  if (!publica || !privada || !assunto) {
    return json({
      erro: 'Faltam os secrets VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY e/ou VAPID_SUBJECT. Ver supabase/functions/push-enviar/README.md.',
    }, 501);
  }
  webpush.setVapidDetails(assunto, publica, privada);

  const corpo = await req.json().catch(() => ({})) as Record<string, unknown>;
  const userIdPedido = typeof corpo.user_id === 'string' ? corpo.user_id : null;
  if (usuario && userIdPedido && userIdPedido !== usuario.id) {
    return json({ erro: 'Sessão só pode avisar os próprios aparelhos.' }, 403);
  }

  // Resumo diário: um aviso por usuário com aparelho inscrito.
  if (corpo.tipo === 'resumo_diario') {
    const alvo = usuario?.id ?? userIdPedido;
    let consulta = db.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth');
    if (alvo) consulta = consulta.eq('user_id', alvo);
    const { data, error } = await consulta;
    if (error) return json({ erro: mensagemDeErro(error) }, 500);
    const porUsuario = new Map<string, Inscricao[]>();
    for (const inscricao of (data ?? []) as Inscricao[]) {
      porUsuario.set(inscricao.user_id, [...(porUsuario.get(inscricao.user_id) ?? []), inscricao]);
    }
    let avisados = 0;
    let enviadas = 0;
    let removidas = 0;
    for (const [userId, inscricoes] of porUsuario) {
      const aviso = await avisoResumo(userId);
      if (!aviso) continue;
      const resultado = await enviarPara(inscricoes, aviso);
      avisados += 1;
      enviadas += resultado.enviadas;
      removidas += resultado.removidas;
    }
    return json({ usuarios_avisados: avisados, enviadas, removidas });
  }

  // Aviso direto.
  const title = typeof corpo.title === 'string' && corpo.title.trim() ? corpo.title.trim().slice(0, 120) : null;
  if (!title) return json({ erro: 'Informe title (ou tipo: "resumo_diario").' }, 400);
  const aviso: Aviso = {
    title,
    body: typeof corpo.body === 'string' ? corpo.body.trim().slice(0, 300) : '',
    url: typeof corpo.url === 'string' && corpo.url.startsWith('/') ? corpo.url : '/',
    tag: typeof corpo.tag === 'string' ? corpo.tag.slice(0, 80) : undefined,
  };
  const alvo = usuario?.id ?? userIdPedido;
  if (!alvo) return json({ erro: 'Informe user_id (agendador) ou chame com a sessão do usuário.' }, 400);
  const { data, error } = await db
    .from('push_subscriptions')
    .select('id, user_id, endpoint, p256dh, auth')
    .eq('user_id', alvo);
  if (error) return json({ erro: mensagemDeErro(error) }, 500);
  const resultado = await enviarPara((data ?? []) as Inscricao[], aviso);
  return json({ aparelhos: (data ?? []).length, ...resultado });
});
