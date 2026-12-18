import { Inbox, LayoutGrid, Mail, Mic, Sun } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useAppStore } from '../../store/useAppStore';
import { caixaDeEntrada } from '../../lib/tarefas';
import { pendentesDeAcao, useEmails } from '../../store/useEmails';
import { cn } from '../../lib/utils';

// Barra inferior do celular: navegação fixa no alcance do polegar, com o
// microfone de captura no centro. Substitui o botão flutuante solto.
// No desktop não existe (a barra lateral faz esse papel).
export function BottomNav() {
  const { tasks, setQuickCaptureOpen, setMobileMenuOpen, mobileMenuOpen, isQuickCaptureOpen, isTaskModalOpen } =
    useAppStore();
  const { pathname } = useLocation();
  const naCaixa = caixaDeEntrada(tasks).length;
  const emailsPendentes = useEmails((s) => pendentesDeAcao(s.emails).length);

  if (mobileMenuOpen || isQuickCaptureOpen || isTaskModalOpen) return null;

  const item = (ativo: boolean) =>
    cn(
      'relative flex flex-col items-center justify-center gap-0.5 min-h-11 min-w-11 flex-1 rounded-xl text-[11px] font-medium transition-colors',
      ativo
        ? 'text-blue-600 dark:text-blue-400'
        : 'text-slate-500 dark:text-slate-300 active:bg-slate-100 dark:active:bg-slate-800',
    );

  const selo = (n: number) =>
    n > 0 ? (
      <span className="absolute top-1 right-[calc(50%-1.35rem)] min-w-4 h-4 px-1 rounded-full bg-blue-600 text-white text-[10px] font-semibold flex items-center justify-center">
        {n > 99 ? '99+' : n}
      </span>
    ) : null;

  return (
    <nav
      aria-label="Navegação principal"
      className="md:hidden fixed bottom-0 inset-x-0 z-30 max-w-full overflow-x-clip border-t border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur pb-[env(safe-area-inset-bottom)]"
    >
      <div className="flex items-end gap-1 px-2 pt-1.5 pb-1.5">
        <Link to="/" className={item(pathname === '/')} aria-current={pathname === '/' ? 'page' : undefined}>
          <Sun className="w-6 h-6" />
          Hoje
        </Link>
        <Link
          to="/entrada"
          className={item(pathname === '/entrada')}
          aria-current={pathname === '/entrada' ? 'page' : undefined}
        >
          <Inbox className="w-6 h-6" />
          Entrada
          {selo(naCaixa)}
        </Link>

        {/* Microfone central, elevado: é a ação principal no celular */}
        <div className="flex-1 flex justify-center">
          <button
            onClick={() => setQuickCaptureOpen(true)}
            aria-label="Capturar na caixa de entrada"
            className="-mt-7 w-16 h-16 shrink-0 rounded-full bg-blue-600 active:bg-blue-700 text-white shadow-lg shadow-blue-600/30 ring-4 ring-slate-50 dark:ring-slate-900 flex items-center justify-center"
          >
            <Mic className="w-7 h-7" />
          </button>
        </div>

        <Link
          to="/emails"
          className={item(pathname === '/emails')}
          aria-current={pathname === '/emails' ? 'page' : undefined}
        >
          <Mail className="w-6 h-6" />
          E-mails
          {selo(emailsPendentes)}
        </Link>
        <button
          onClick={() => setMobileMenuOpen(true)}
          className={item(pathname.startsWith('/area/'))}
          aria-label="Abrir áreas e menu"
        >
          <LayoutGrid className="w-6 h-6" />
          Áreas
        </button>
      </div>
    </nav>
  );
}
