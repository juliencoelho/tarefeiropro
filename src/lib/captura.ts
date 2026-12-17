// Captura rápida: áudio guardado primeiro, processamento depois.
// O áudio original vive no bucket privado `capturas-audio`, um arquivo por
// tarefa em `<user_id>/<task_id>.<ext>`. Se o upload falhar, o blob fica no
// IndexedDB deste aparelho para tentar de novo sem perder a gravação.
import { supabase } from './supabase';
import { ehErroDeTabelaAusente } from './db';
import type { ProcessingStatus } from '../types';

export const BUCKET_AUDIO = 'capturas-audio';

export const rotuloProcessamento: Record<ProcessingStatus, string> = {
  guardado: 'Guardado, aguardando processamento',
  transcrevendo: 'Transcrevendo…',
  processando: 'Processando…',
  pronto: 'Pronto para decidir',
  triado: 'Triado',
  erro: 'Deu erro no processamento',
};

export function formatarDuracao(segundos: number): string {
  const s = Math.max(0, Math.round(segundos));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Título provisório de captura por texto: primeira linha, cortada sem quebrar palavra.
export function tituloDaCaptura(texto: string): string {
  const primeira = texto.trim().split(/\r?\n/)[0].trim();
  if (primeira.length <= 110) return primeira;
  return `${primeira.slice(0, 107).replace(/\s+\S*$/, '')}…`;
}

export function extensaoDoAudio(mimeType: string): string {
  if (mimeType.includes('mp4') || mimeType.includes('m4a')) return 'm4a';
  if (mimeType.includes('ogg')) return 'ogg';
  if (mimeType.includes('wav')) return 'wav';
  if (mimeType.includes('mpeg') || mimeType.includes('mp3')) return 'mp3';
  return 'webm';
}

export const caminhoDoAudio = (userId: string, taskId: string, mimeType: string): string =>
  `${userId}/${taskId}.${extensaoDoAudio(mimeType)}`;

export async function enviarAudio(path: string, blob: Blob): Promise<string | null> {
  const { error } = await supabase.storage
    .from(BUCKET_AUDIO)
    .upload(path, blob, { contentType: (blob.type || 'audio/webm').split(';')[0], upsert: true });
  return error ? error.message : null;
}

// URL temporária para ouvir o original (bucket é privado).
export async function urlDoAudio(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from(BUCKET_AUDIO).createSignedUrl(path, 3600);
  return error ? null : data.signedUrl;
}

// ---- Áudio pendente de upload (IndexedDB) ----
const DB_NOME = 'tarefeiro-capturas';
const STORE = 'audios-pendentes';

interface AudioPendente {
  blob: Blob;
  durationS: number;
  mimeType: string;
}

function abrirDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NOME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function comStore<T>(modo: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await abrirDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, modo).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export const guardarAudioPendente = (taskId: string, audio: AudioPendente): Promise<void> =>
  comStore('readwrite', (s) => s.put(audio, taskId)).then(() => undefined).catch(() => undefined);

export const lerAudioPendente = (taskId: string): Promise<AudioPendente | null> =>
  comStore<AudioPendente | undefined>('readonly', (s) => s.get(taskId))
    .then((v) => v ?? null)
    .catch(() => null);

export const apagarAudioPendente = (taskId: string): Promise<void> =>
  comStore('readwrite', (s) => s.delete(taskId)).then(() => undefined).catch(() => undefined);

// Ensina um termo ao glossário pessoal (correção de transcrição).
// Devolve a mensagem de erro, ou null se gravou.
export async function ensinarTermoGlossario(termo: string, variante: string): Promise<string | null> {
  const term = termo.trim();
  const variant = variante.trim();
  if (!term) return 'Informe o termo correto.';
  const { data: existente, error: erroLeitura } = await supabase
    .from('glossary_terms')
    .select('id, variants')
    .ilike('term', term)
    .maybeSingle();
  if (erroLeitura) {
    return ehErroDeTabelaAusente(erroLeitura, 'glossary_terms')
      ? 'O glossário ainda não foi ativado no servidor (falta a migration).'
      : erroLeitura.message;
  }
  if (existente) {
    const variants: string[] = existente.variants ?? [];
    if (variant && !variants.some((v) => v.toLowerCase() === variant.toLowerCase())) {
      const { error } = await supabase
        .from('glossary_terms')
        .update({ variants: [...variants, variant] })
        .eq('id', existente.id);
      return error ? error.message : null;
    }
    return null;
  }
  const { error } = await supabase
    .from('glossary_terms')
    .insert({ term, variants: variant ? [variant] : [], category: 'correcao' });
  return error ? error.message : null;
}
