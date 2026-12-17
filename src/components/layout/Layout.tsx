import { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { TaskModal } from '../modals/TaskModal';
import { QuickCapture } from '../tasks/QuickCapture';
import { BottomNav } from './BottomNav';
import { useAppStore } from '../../store/useAppStore';
import { useAtualizarMonitoramento } from '../../hooks/useItensMonitorados';
import { useEmails } from '../../store/useEmails';
import { cn } from '../../lib/utils';

export function Layout() {
  const { sidebarCollapsed, mobileMenuOpen, setMobileMenuOpen } = useAppStore();
  useAtualizarMonitoramento();

  // E-mails: carga inicial e tempo real (o robô grava no servidor a cada 10 min)
  const { carregar: carregarEmails, ouvir: ouvirEmails } = useEmails();
  useEffect(() => {
    carregarEmails();
    return ouvirEmails();
  }, [carregarEmails, ouvirEmails]);

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-clip bg-slate-50 dark:bg-slate-900 flex">
      <Sidebar />

      {/* Fundo escurecido atrás da gaveta no celular */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-30 md:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      <div className={cn(
        'flex-1 flex flex-col min-w-0 max-w-full overflow-x-clip transition-all duration-300',
        sidebarCollapsed ? 'md:ml-16' : 'md:ml-64'
      )}>
        <Header />
        <main className="flex-1 min-w-0 max-w-full overflow-x-clip pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:pb-0">
          <Outlet />
        </main>
      </div>
      <BottomNav />
      <TaskModal />
      <QuickCapture />
    </div>
  );
}
