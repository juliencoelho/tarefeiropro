import { useEffect, useState } from 'react';
import { Bell, BellOff, BellRing, Share, SquarePlus } from 'lucide-react';
import { toast } from 'sonner';
import { ativarPush, desativarPush, estadoPush, type EstadoPush } from '../../lib/push';

// Ativação de Web Push neste aparelho. Fica em Configurações →
// Notificações. No iPhone, push só existe com o app adicionado à tela
// de início e aberto pelo ícone.
export function NotificacoesPush() {
  const [estado, setEstado] = useState<EstadoPush | 'carregando'>('carregando');
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    estadoPush().then(setEstado).catch(() => setEstado('sem-suporte'));
  }, []);

  const ativar = async () => {
    setOcupado(true);
    try {
      const novo = await ativarPush();
      setEstado(novo);
      if (novo === 'ativo') toast.success('Notificações ativadas neste aparelho.');
      else if (novo === 'negado') toast.error('Permissão recusada. Libere nas configurações do aparelho.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não consegui ativar as notificações.');
      estadoPush().then(setEstado).catch(() => {});
    } finally {
      setOcupado(false);
    }
  };

  const desativar = async () => {
    setOcupado(true);
    try {
      setEstado(await desativarPush());
      toast.success('Notificações desativadas neste aparelho.');
    } catch {
      toast.error('Não consegui desativar agora.');
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-4">
      <div className="flex items-start gap-3">
        {estado === 'ativo'
          ? <BellRing className="w-5 h-5 mt-0.5 text-green-600" />
          : <Bell className="w-5 h-5 mt-0.5 text-slate-500 dark:text-slate-300" />}
        <div className="flex-1 min-w-0">
          <h3 className="font-medium text-slate-900 dark:text-white">Neste aparelho</h3>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            {estado === 'carregando' && 'Conferindo…'}
            {estado === 'ativo' && 'Ativas: captura pronta para decidir, vencimentos e cobranças do dia chegam aqui.'}
            {estado === 'inativo' && 'Receba aviso quando uma captura ficar pronta e dos vencimentos do dia.'}
            {estado === 'negado' && 'A permissão foi recusada neste aparelho. Para voltar atrás: Ajustes do iPhone → Notificações → Tarefeiro, ou as permissões do site no navegador.'}
            {estado === 'sem-suporte' && 'Este navegador não suporta notificações push.'}
            {estado === 'sem-chave' && 'Falta ligar a chave de notificações (VITE_VAPID_PUBLIC_KEY) na publicação. O resto já está pronto.'}
            {estado === 'ios-nao-instalado' && 'No iPhone, a notificação só funciona com o Tarefeiro na tela de início.'}
          </p>

          {estado === 'ios-nao-instalado' && (
            <ol className="text-sm text-slate-600 dark:text-slate-300 mt-2 space-y-1 list-none">
              <li className="flex items-center gap-2">
                <Share className="w-4 h-4 shrink-0" /> Toque em Compartilhar no Safari
              </li>
              <li className="flex items-center gap-2">
                <SquarePlus className="w-4 h-4 shrink-0" /> Escolha “Adicionar à Tela de Início”
              </li>
              <li>Abra pelo ícone novo e volte aqui para ativar.</li>
            </ol>
          )}

          {estado === 'inativo' && (
            <button
              onClick={ativar}
              disabled={ocupado}
              className="mt-3 inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium"
            >
              <Bell className="w-4 h-4" />
              {ocupado ? 'Ativando…' : 'Ativar notificações neste aparelho'}
            </button>
          )}
          {estado === 'ativo' && (
            <button
              onClick={desativar}
              disabled={ocupado}
              className="mt-3 inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              <BellOff className="w-4 h-4" />
              {ocupado ? 'Desativando…' : 'Desativar neste aparelho'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
