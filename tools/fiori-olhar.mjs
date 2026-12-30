// PREVINE · Fiori da ArcelorMittal: olha a tela de entrada SEM login. Não digita nem envia nada e não recebe senha nenhuma.
// Confere endereço, conexão segura e campos, para decidir se é seguro entrar depois. Log: só a página pública de entrada.
import { chromium } from 'playwright';
const DOM = /(^|\.)arcelormittal\.com\.br$/i, URL0 = 'https://sapfiori.arcelormittal.com.br/sap/bc/ui5_ui5/ui2/ushell/shells/abap/Fiorilaunchpad.html?sap-language=PT';
const sem = u => { try { const x = new URL(u); return x.protocol + '//' + x.host + x.pathname.slice(0, 80); } catch { return '?'; } };
const b = await chromium.launch(), c = await b.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', viewport: { width: 1600, height: 1000 } }), p = await c.newPage(); let ruim = 0;
const nav = [], hosts = new Set();
p.on('request', r => { hosts.add(new URL(r.url()).host); if (r.isNavigationRequest() && r.frame() === p.mainFrame()) nav.push(r.method() + ' ' + sem(r.url())); });
try {
  const r = await p.goto(URL0, { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForTimeout(12000);
  const u = new URL(p.url()), s = r && await r.securityDetails();
  console.log('HTTP', r && r.status(), '· título:', (await p.title()).slice(0, 80)); console.log('página final:', sem(p.url())); console.log('caminho:', nav.join(' → '));
  console.log('conexão segura:', u.protocol === 'https:' ? 'sim' : 'NÃO', '· certificado para', s && s.subjectName, '· emitido por', s && s.issuer, '· vale até', s && new Date(s.validTo * 1000).toISOString().slice(0, 10));
  console.log('dentro de arcelormittal.com.br:', DOM.test(u.hostname) ? 'sim' : 'NÃO'); if (u.protocol !== 'https:' || !DOM.test(u.hostname)) ruim++;
  console.log('sites chamados pela página:', [...hosts].join(', ')); console.log('quadros:', p.frames().map(f => sem(f.url())).join(' | '));
  console.log('textos:'); (await p.locator('body').innerText()).split('\n').map(x => x.trim()).filter(x => x && x.length <= 160).slice(0, 50).forEach(x => console.log('  ' + x));
  console.log('formulários:'); (await p.locator('form').evaluateAll(f => f.map(x => `${x.method} ${x.action.split('?')[0]} id=${x.id} name=${x.name}`))).forEach(x => console.log('  ' + x));
  console.log('campos:'); (await p.locator('input,select,button,a[role=button]').evaluateAll(e => e.map(x => `${x.tagName.toLowerCase()} type=${x.type || ''} name=${x.name || ''} id=${x.id || ''} visível=${!!(x.offsetWidth || x.offsetHeight)}${x.tagName === 'SELECT' ? ' opções=' + [...x.options].map(o => o.text).slice(0, 40).join('/') : ''}`))).slice(0, 60).forEach(x => console.log('  ' + x));
} catch (e) { ruim++; console.log('erro:', String(e.message || e).split('\n')[0].slice(0, 220)); }
await b.close(); process.exit(ruim ? 1 : 0);
