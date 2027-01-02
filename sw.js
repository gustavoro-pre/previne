/* Guarda o portal e os módulos no aparelho para abrir sem internet. Os dados ficam no cache do Firestore. */
const V = 'previne-v261';
const SHELL = ['./logo.js', './termo.js', './ui.css', './ui.js', './balcao/', './balcao/index.html', './balcao/balcao.js', './pessoas/', './pessoas/index.html', './pessoas/pessoas.js', './pessoas/vida.js', './pessoas/papeis.js', './contas.js', './pendencias.js', './inicio.js', './inicio.css', './graf.js', './graf.css', './painel/', './painel/index.html', './painel/painel.js', './painel/painel.css', './relatorios/', './relatorios/index.html', './relatorios/relatorios.js', './relatorios/relatorios.css', './relatorios/lista.js', './relatorios/guia.js', './cadastro/', './cadastro/index.html', './cadastro/cad.js', './atual.js', './reparo.js', './absenteismo.js', './', './index.html', './fb.js', './firebase-config.js', './manifest.webmanifest', './icon-192.png', './icon-512.png',
  './ferramentas/', './ferramentas/index.html', './treinamentos/', './treinamentos/index.html', './treinamentos/trein.js', './indicadores/', './indicadores/index.html', './indicadores/ind.js', './indicadores/absent.js', './ranking/', './ranking/index.html', './ranking/rk.js', './inventario/', './inventario/index.html', './inventario/inv.js', './indicadores/pessoas.js', './indicadores/contracheques.js', './indicadores/salarios.js', './indicadores/horas.js', './rel.js', './kpi.js', './indicadores/folha-parse.js', './alocacao/', './alocacao/index.html', './alocacao/aloc.js', './alocacao/med.js', './admissao/', './admissao/index.html', './admissao/adm.js', './admissao/comum.js', './admissao/ficha.js', './documentos/', './documentos/index.html', './documentos/doc.js', './documentos/padrao.html', './documentos/padrao.js', './documentos/compara.js', './pasta/', './pasta/index.html', './pasta/pasta.js', './pasta/nucleo.mjs', './doc/', './doc/index.html', './doc/ver.js', './propostas/', './propostas/index.html', './propostas/prop.js', './propostas/propdoc.js', './propostas/proppdf.js', './carteirinhas/', './carteirinhas/index.html', './carteirinhas/cart.js', './matriz/', './matriz/index.html', './matriz/mat.js', './ocorrencias/', './ocorrencias/index.html', './ocorrencias/oc.js', './acessos/', './acessos/index.html', './acessos/ac.js', './desligamento/', './desligamento/index.html', './desligamento/desl.js', './direcao/', './direcao/index.html', './direcao/dir.js', './legais/', './legais/index.html', './legais/leg.js', './compras/', './compras/index.html', './compras/comp.js', './pedidos/', './pedidos/index.html', './pedidos/ped.js', './frota/', './frota/index.html', './frota/frota.js', './frota/manut.js', './financeiro/', './financeiro/index.html', './financeiro/fin.js', './financeiro/matriz.js', './campo/', './campo/index.html', './campo/campo.js', './assinaturas/', './assinaturas/index.html', './assinaturas/ass.js', './vagas/', './vagas/index.html', './vagas/vagas.js', './apadrinhamento/', './apadrinhamento/index.html', './apadrinhamento/apad.js', './avaliacao/', './avaliacao/index.html', './avaliacao/av.js'];
const LIBS = /^https:\/\/(www\.gstatic\.com\/firebasejs|cdn\.jsdelivr\.net\/npm|fonts\.(googleapis|gstatic)\.com)\//;
const MODS = ['relatorios', 'pessoas', 'balcao', 'ferramentas', 'treinamentos', 'indicadores', 'alocacao', 'admissao', 'documentos', 'pasta', 'doc', 'aluno'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
/* notificações: o servidor manda só dados (title, body, url) e o app mostra */
self.addEventListener('push', e => {
  let d = {}; try { const j = e.data ? e.data.json() : {}; d = Object.assign({}, j.notification || {}, j.data || j); } catch (_) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'PREVINE', { body: d.body || '', icon: './icon-192.png', badge: './icon-192.png', tag: d.tag || 'previne', renotify: true, data: { url: d.url || './' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const url = new URL((e.notification.data || {}).url || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => { const c = cs.find(x => x.url.startsWith(self.registration.scope)); if (c) { c.navigate(url).catch(() => {}); return c.focus(); } return self.clients.openWindow(url); }));
});
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin === location.origin) {
    const mod = MODS.find(m => u.pathname.includes('/' + m + '/'));
    const rq = r.mode === 'navigate' ? r : new Request(r, { cache: 'no-cache' });
    e.respondWith(fetch(rq).then(res => { const cp = res.clone(); caches.open(V).then(c => c.put(r, cp)); return res; })
      .catch(() => caches.match(r).then(m => m || caches.match(r.mode === 'navigate' && mod ? './' + mod + '/index.html' : './index.html'))));
  } else if (LIBS.test(r.url)) {
    e.respondWith(caches.match(r).then(m => { const f = fetch(r).then(res => { if (res.ok || res.type === 'opaque') { const cp = res.clone(); caches.open(V).then(c => c.put(r, cp)); } return res; }).catch(() => m); return m || f; }));
  }
});
