/* Service worker do Tarefeiro Pro.
 *
 * Papel dele: receber Web Push e abrir a tela certa ao tocar na
 * notificação. Ele NÃO faz cache de páginas nem de assets de propósito:
 * assim nenhuma versão velha fica presa no aparelho depois de um deploy
 * (a rede sempre entrega a versão atual). Se um dia entrar cache
 * offline, usar network-first para navegação.
 */

self.addEventListener('install', (event) => {
  // Assume na hora, sem esperar todas as abas fecharem.
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let dados = {};
  try {
    dados = event.data ? event.data.json() : {};
  } catch {
    dados = { body: event.data ? event.data.text() : '' };
  }
  const titulo = dados.title || 'Tarefeiro Pro';
  const opcoes = {
    body: dados.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: dados.tag || undefined,
    data: { url: dados.url || '/' },
  };
  event.waitUntil(self.registration.showNotification(titulo, opcoes));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const destino = new URL(
    (event.notification.data && event.notification.data.url) || '/',
    self.location.origin,
  ).href;
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((janelas) => {
        for (const janela of janelas) {
          if (new URL(janela.url).origin === self.location.origin && 'focus' in janela) {
            if ('navigate' in janela) janela.navigate(destino).catch(() => {});
            return janela.focus();
          }
        }
        return self.clients.openWindow(destino);
      }),
  );
});
