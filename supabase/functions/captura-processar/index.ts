// Processador da caixa de entrada: transcreve o áudio guardado e refina a
// captura (título, texto organizado, destino sugerido), sem mover nada
// sozinho — quem decide a triagem é o usuário na tela Entrada.
//
// Chamado pelo agendador (header x-captura-key) ou pelo app com a sessão do
// usuário (processa só as capturas dele).
//
// Secrets necessários (Supabase → Edge Functions → Secrets):
//   OPENAI_API_KEY        chave da OpenAI (transcrição + refinamento)
//   CAPTURA_PROCESSAR_KEY chave do agendador, inventada pelo Julien
// Opcionais: OPENAI_TRANSCRIBE_MODEL (padrão gpt-transcribe),
//            OPENAI_REFINE_MODEL (padrão gpt-4o-mini)
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { mensagemDeErro, servidor, URL_FUNCOES, usuarioDaRequisicao } from '../_shared/microsoft.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-captura-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (corpo: unknown, status = 200): Response =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const db = servidor();
const LOTE = 5;

interface Captura {
  id: string;
  user_id: string;
  capture_type: 'audio' | 'texto';
  audio_path: string | null;
  audio_mime_type: string | null;
  raw_text: string | null;
  corrected_text: string | null;
}

interface Termo {
  term: string;
  variants: string[];
  pronunciation: string | null;
}

const PROMPT_REFINAMENTO = `Você organiza capturas rápidas do Julien (empresário em Manaus: Valenzi,
Sunflower, JM Soluções, Cirúrgica Fernandes, Hospicare, projetos e vida
pessoal). Ele despeja a ideia do jeito que está na cabeça, por áudio ou
texto. Seu trabalho é devolver a ideia clara, não decidir por ele.

Regras:
- Preserve todos os fatos, nomes, valores e prazos citados. Não invente
  nada que ele não disse; o que faltar, marque como pergunta.
- Corrija nomes próprios pelo glossário fornecido.
- Escreva em português humano e conciso, frases curtas, sem jargão técnico.
- Separe: o que é fato, o que é ideia, o que é tarefa e o que é dúvida.
- Sugira destino somente entre as áreas fornecidas, com o motivo em meia
  linha e sua confiança. Sem certeza, destino_sugerido deve ser null.

Devolva somente JSON válido com as chaves:
titulo (curto, começa com verbo se for tarefa), texto_refinado (no máximo
um parágrafo curto), tipo (tarefa|ideia|lembrete|duvida|informacao),
destino_sugerido (nome exato de uma área ou null), motivo (meia linha),
prazo_citado (data ou null), responsavel_citado (nome ou null),
perguntas (lista, só o que realmente falta para decidir), confianca (0 a 1).`;

async function transcrever(captura: Captura, termos: Termo[], chave: string): Promise<string> {
  const { data: arquivo, error } = await db.storage.from('capturas-audio').download(captura.audio_path!);
  if (error || !arquivo) throw new Error(`Áudio não encontrado no bucket: ${error?.message ?? 'sem arquivo'}`);

  const extensao = captura.audio_path!.split('.').pop() || 'webm';
  const form = new FormData();
  form.append('file', arquivo, `captura.${extensao}`);
  const modelo = Deno.env.get('OPENAI_TRANSCRIBE_MODEL') ?? 'gpt-transcribe';
  form.append('model', modelo);
  if (modelo === 'gpt-transcribe') {
    // Modelo atual: languages[] substitui language, e o glossário entra
    // como keywords literais — é o que faz "Valenzi" não virar "valenci".
    // (whisper-1 e os gpt-4o-*-transcribe estão deprecados, com
    // desligamento em 26/02/2027.)
    form.append('languages[]', 'pt');
    for (const t of termos) {
      const termo = t.term.replace(/[<>\r\n]/g, '').trim();
      if (termo) form.append('keywords[]', termo);
    }
    form.append('prompt', 'Captura rápida em português de um empresário em Manaus, falando das empresas e sistemas dele.');
  } else {
    form.append('language', 'pt');
    const contexto = termos
      .map((t) => (t.pronunciation ? `${t.term} (${t.pronunciation})` : t.term))
      .join(', ');
    if (contexto) form.append('prompt', `Termos próprios do usuário: ${contexto}.`);
  }

  const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${chave}` },
    body: form,
  });
  const corpo = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Transcrição recusada (${res.status}): ${String(corpo?.error?.message ?? '').slice(0, 200)}`);
  const texto = String(corpo.text ?? '').trim();
  if (!texto) throw new Error('Transcrição voltou vazia.');
  return texto;
}

async function refinar(
  texto: string,
  termos: Termo[],
  areas: { id: string; name: string }[],
  chave: string,
): Promise<Record<string, unknown>> {
  const glossario = termos
    .map((t) => (t.variants.length ? `${t.term} (já ouvido como: ${t.variants.join(', ')})` : t.term))
    .join('; ');
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: Deno.env.get('OPENAI_REFINE_MODEL') ?? 'gpt-4o-mini',
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: PROMPT_REFINAMENTO },
        {
          role: 'user',
          content: [
            `Áreas disponíveis: ${areas.map((a) => a.name).join(', ') || '(nenhuma)'}`,
            `Glossário: ${glossario || '(vazio)'}`,
            '',
            'Captura original:',
            texto,
          ].join('\n'),
        },
      ],
    }),
  });
  const corpo = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Refinamento recusado (${res.status}): ${String(corpo?.error?.message ?? '').slice(0, 200)}`);
  const conteudo = corpo?.choices?.[0]?.message?.content;
  if (!conteudo) throw new Error('Refinamento voltou vazio.');
  return JSON.parse(conteudo) as Record<string, unknown>;
}

// Aviso opcional no aparelho: se o push não estiver ligado (sem
// PUSH_ENVIAR_KEY) ou falhar, o processamento segue sem prejuízo.
async function avisarCapturaPronta(captura: Captura, titulo: string | null): Promise<void> {
  const chavePush = Deno.env.get('PUSH_ENVIAR_KEY');
  if (!chavePush) return;
  try {
    await fetch(`${URL_FUNCOES}/push-enviar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-push-key': chavePush },
      body: JSON.stringify({
        user_id: captura.user_id,
        title: 'Captura pronta para decidir',
        body: titulo ?? 'Uma captura foi processada e espera sua triagem.',
        url: '/entrada',
        tag: `captura-${captura.id}`,
      }),
    });
  } catch (e) {
    console.warn('Push da captura falhou:', mensagemDeErro(e));
  }
}

async function processarUma(captura: Captura, chave: string): Promise<void> {
  // Reserva o item: só processa quem conseguiu trocar guardado -> transcrevendo/processando.
  const estadoInicial = captura.capture_type === 'audio' && !captura.raw_text ? 'transcrevendo' : 'processando';
  const { data: reservada, error: erroReserva } = await db
    .from('tasks')
    .update({ processing_status: estadoInicial, processing_error: null })
    .eq('id', captura.id)
    .eq('processing_status', 'guardado')
    .select('id')
    .maybeSingle();
  if (erroReserva) throw erroReserva;
  if (!reservada) return; // outra rodada pegou primeiro

  try {
    const [{ data: termos }, { data: areas }] = await Promise.all([
      db.from('glossary_terms').select('term, variants, pronunciation').eq('user_id', captura.user_id),
      db.from('areas').select('id, name').eq('user_id', captura.user_id).eq('archived', false).order('position'),
    ]);
    const listaTermos = (termos ?? []) as Termo[];
    const listaAreas = (areas ?? []) as { id: string; name: string }[];

    let texto = (captura.corrected_text || captura.raw_text || '').trim();
    if (captura.capture_type === 'audio' && !texto) {
      if (!captura.audio_path) throw new Error('Captura de áudio sem arquivo enviado.');
      texto = await transcrever(captura, listaTermos, chave);
      // Transcrição bruta gravada antes do refinamento: se ele falhar, ela fica.
      await db.from('tasks')
        .update({ raw_text: texto, processing_status: 'processando' })
        .eq('id', captura.id);
    }
    if (!texto) throw new Error('Captura sem texto para refinar.');

    const r = await refinar(texto, listaTermos, listaAreas, chave);
    const confiancaBruta = Number(r.confianca);
    const confianca = Number.isFinite(confiancaBruta)
      ? Math.min(1, Math.max(0, confiancaBruta))
      : null;
    const nomeSugerido = typeof r.destino_sugerido === 'string' ? r.destino_sugerido.trim() : '';
    const areaSugerida = confianca !== null && confianca >= 0.6
      ? listaAreas.find((a) => a.name.toLowerCase() === nomeSugerido.toLowerCase())
      : undefined;
    const tipo = ['tarefa', 'ideia', 'lembrete', 'duvida', 'informacao'].includes(String(r.tipo))
      ? String(r.tipo)
      : null;
    const perguntas = Array.isArray(r.perguntas)
      ? r.perguntas.filter((p): p is string => typeof p === 'string' && p.trim().length > 0).slice(0, 5)
      : [];

    const tituloRefinado = typeof r.titulo === 'string' && r.titulo.trim() ? r.titulo.trim().slice(0, 200) : null;
    const { error } = await db.from('tasks').update({
      refined_title: tituloRefinado,
      refined_text: typeof r.texto_refinado === 'string' ? r.texto_refinado.trim() : null,
      capture_item_type: tipo,
      suggested_area_id: areaSugerida?.id ?? null,
      suggestion_reason: areaSugerida && typeof r.motivo === 'string' ? r.motivo.trim().slice(0, 300) : null,
      capture_confidence: confianca,
      capture_questions: perguntas,
      processing_status: 'pronto',
      processing_error: null,
      processed_at: new Date().toISOString(),
    }).eq('id', captura.id);
    if (error) throw error;
    await avisarCapturaPronta(captura, tituloRefinado);
  } catch (e) {
    await db.from('tasks').update({
      processing_status: 'erro',
      processing_error: mensagemDeErro(e),
    }).eq('id', captura.id);
    throw e;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ erro: 'Use POST.' }, 405);

  const chaveAgendador = Deno.env.get('CAPTURA_PROCESSAR_KEY');
  const viaAgendador = Boolean(chaveAgendador) && req.headers.get('x-captura-key') === chaveAgendador;
  const usuario = viaAgendador ? null : await usuarioDaRequisicao(req);
  if (!viaAgendador && !usuario) return json({ erro: 'Não autorizado.' }, 401);

  const chaveOpenAi = Deno.env.get('OPENAI_API_KEY');
  if (!chaveOpenAi) {
    return json({
      erro: 'Falta o secret OPENAI_API_KEY (Supabase → Edge Functions → Secrets). As capturas ficam guardadas na fila.',
    }, 501);
  }

  let consulta = db
    .from('tasks')
    .select('id, user_id, capture_type, audio_path, audio_mime_type, raw_text, corrected_text')
    .eq('in_inbox', true)
    .not('capture_type', 'is', null)
    .eq('processing_status', 'guardado')
    .order('created_at')
    .limit(LOTE);
  if (usuario) consulta = consulta.eq('user_id', usuario.id);

  const { data, error } = await consulta;
  if (error) return json({ erro: mensagemDeErro(error) }, 500);

  const capturas = (data ?? []) as Captura[];
  let prontas = 0;
  let erros = 0;
  for (const captura of capturas) {
    try {
      await processarUma(captura, chaveOpenAi);
      prontas += 1;
    } catch {
      erros += 1; // detalhe fica em processing_error do item
    }
  }
  return json({ encontradas: capturas.length, prontas, erros });
});
