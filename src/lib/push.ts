import { supabase } from './supabase';
import { ehErroDeTabelaAusente } from './db';

// Web Push (notificação no aparelho, inclusive iPhone com o app na tela
// de início). A chave pública VAPID vem do build (VITE_VAPID_PUBLIC_KEY);
// a privada fica só nos secrets da função push-enviar.

export type EstadoPush =
  | 'sem-suporte' // navegador sem service worker / PushManager
  | 'ios-nao-instalado' // iPhone/iPad fora da tela de início: push não existe
  | 'sem-chave' // falta VITE_VAPID_PUBLIC_KEY no build
  | 'negado' // usuário recusou a permissão
  | 'ativo' // inscrito neste aparelho
  | 'inativo'; // pode ativar

const CHAVE_PUBLICA = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined)?.trim();

export function registrarServiceWorker(): void {
  if (!import.meta.env.PROD) return; // em dev, SW só atrapalha o HMR
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((e) => {
      console.warn('Service worker não registrou:', e);
    });
  });
}

function ehIOS(): boolean {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function instalado(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as { standalone?: boolean }).standalone === true
  );
}

export async function estadoPush(): Promise<EstadoPush> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return ehIOS() && !instalado() ? 'ios-nao-instalado' : 'sem-suporte';
  }
  if (ehIOS() && !instalado()) return 'ios-nao-instalado';
  if (!CHAVE_PUBLICA) return 'sem-chave';
  if (Notification.permission === 'denied') return 'negado';
  const registro = await navigator.serviceWorker.getRegistration('/');
  const inscricao = await registro?.pushManager.getSubscription();
  return inscricao ? 'ativo' : 'inativo';
}

function chaveParaBytes(base64Url: string): Uint8Array {
  const preenchimento = '='.repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + preenchimento).replace(/-/g, '+').replace(/_/g, '/');
  const bruto = atob(base64);
  return Uint8Array.from(bruto, (c) => c.charCodeAt(0));
}

// Só chamar a partir de um toque/clique do usuário: o iOS exige o gesto
// para mostrar o pedido de permissão.
export async function ativarPush(): Promise<EstadoPush> {
  const estado = await estadoPush();
  if (estado === 'ativo' || estado === 'negado' || estado === 'sem-suporte' ||
      estado === 'ios-nao-instalado' || estado === 'sem-chave') {
    return estado;
  }
  const permissao = await Notification.requestPermission();
  if (permissao !== 'granted') return permissao === 'denied' ? 'negado' : 'inativo';

  const registro = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;
  const inscricao = await registro.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: chaveParaBytes(CHAVE_PUBLICA!) as BufferSource,
  });
  await salvarInscricao(inscricao);
  return 'ativo';
}

async function salvarInscricao(inscricao: PushSubscription): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Sessão não encontrada. Entre de novo e tente ativar.');
  const json = inscricao.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    throw new Error('O navegador devolveu uma inscrição incompleta.');
  }
  const { error } = await supabase.from('push_subscriptions').upsert(
    {
      user_id: user.id,
      endpoint: json.endpoint,
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
      user_agent: navigator.userAgent.slice(0, 300),
    },
    { onConflict: 'endpoint' },
  );
  if (error) {
    // Preview antes da migration: avisa sem quebrar Configurações e
    // desfaz a inscrição, para não fingir que está ativo.
    if (ehErroDeTabelaAusente(error, 'push_subscriptions')) {
      await inscricao.unsubscribe().catch(() => false);
      throw new Error('As notificações ainda não foram ativadas no servidor (falta a migration). Nada foi ligado neste aparelho.');
    }
    throw new Error(`Não consegui guardar este aparelho: ${error.message}`);
  }
}

export async function desativarPush(): Promise<EstadoPush> {
  const registro = await navigator.serviceWorker.getRegistration('/');
  const inscricao = await registro?.pushManager.getSubscription();
  if (inscricao) {
    // Tabela ausente (pré-migration) não impede desligar neste aparelho.
    await supabase.from('push_subscriptions').delete().eq('endpoint', inscricao.endpoint);
    await inscricao.unsubscribe();
  }
  return estadoPush();
}
