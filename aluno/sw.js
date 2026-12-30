/* Portal do aluno: só recebe os lembretes. Não guarda nada no aparelho (o do portal, na raiz, guarda as telas da equipe e não serve aqui). */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {}; try { const j = e.data ? e.data.json() : {}; d = Object.assign({}, j.notification || {}, j.data || j); } catch (_) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'PREVINE', { body: d.body || '', icon: '../icon-192.png', badge: '../icon-192.png', tag: d.tag || 'previne', renotify: true, data: { url: d.url || './' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const url = new URL((e.notification.data || {}).url || './', self.registration.scope).href; if (!url.startsWith(self.registration.scope)) return;
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(cs => { const c = cs.find(x => x.url.startsWith(self.registration.scope)); if (c) return c.navigate(url).catch(() => {}).then(() => c.focus()); return self.clients.openWindow(url); }));
});
