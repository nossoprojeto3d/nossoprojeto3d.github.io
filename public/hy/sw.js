// HY: recebe os avisos no celular (Web Push) e abre o app no lugar certo ao tocar
self.addEventListener('push', (e) => {
  let a = {}; try { a = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(a.titulo || 'HY', { body: a.corpo || '', icon: 'icone-192.png', badge: 'icone-192.png', tag: a.tag, renotify: !!a.tag, data: { url: a.url || '#/treino' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const alvo = new URL('./' + e.notification.data.url, self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((l) => {
    const c = l.find((x) => x.url.startsWith(self.registration.scope));
    return c ? c.focus().then((w) => w.navigate(alvo)) : clients.openWindow(alvo);
  }));
});
