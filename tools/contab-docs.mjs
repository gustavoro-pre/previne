// Contabilidade, passo 2: documentos do mês que só existem no Conta Azul (XML das notas de compra, cupons da CONTA IA e anexos dos lançamentos).
// SÓ LEITURA no Conta Azul. MODO=sondar mostra só nomes de campos e tipos de arquivo.
// Repositório público: o log nunca mostra nome, valor, número de documento nem conteúdo.
import admin from 'firebase-admin'; import { caEntrar } from './ca-login.mjs';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore(), MES = (process.env.MES || '').trim();
const S = 'https://services.contaazul.com', IA = S + '/conta-ai-inbox/v1';
const chaves = (o, n = 0) => o && typeof o === 'object' ? (Array.isArray(o) ? '[' + o.length + (o[0] ? ' ' + chaves(o[0], n + 1) : '') + ']' : '{' + Object.keys(o).map(k => k + (o[k] && typeof o[k] === 'object' && n < 3 ? chaves(o[k], n + 1) : ':' + (o[k] === null ? 'null' : typeof o[k] === 'string' && /^https?:/.test(o[k]) ? 'url' : typeof o[k]))).join(',') + '}') : typeof o;
const molde = u => { try { const x = new URL(u); return x.hostname + x.pathname.split('/').map(p => /^[a-z][a-z._-]{0,40}$|^v\d$/i.test(p) || !p ? p : ':x').join('/') + (x.search ? '?' + [...x.searchParams.keys()].map(k => /^[\w-]{1,30}$/.test(k) ? k : 'x').join('&') : ''); } catch { return '?'; } };
const ca = await caEntrar();
let corpo = null; ca.p.on('request', r => { if (/attachment-downloads/.test(r.url())) corpo = r.postData(); });
await ca.p.waitForTimeout(4000);
await ca.p.evaluate(u => { location.href = u; }, 'https://pro.contaazul.com/#/ca/conta-ia/captura'); await ca.p.waitForTimeout(9000);
const r = await ca.api('GET', IA + '/documents/inbox/entry'), docs = Array.isArray(r.j) ? r.j : [];
const d = docs.find(x => x.statements?.length), lin = ca.p.getByText(d.title || '§', { exact: false }).first();
await lin.click().catch(() => {}); await ca.p.waitForTimeout(8000);
try { const b = JSON.parse(corpo), k = (await ca.api('GET', `${IA}/documents/${d.id}`)).j; console.log('pedido do arquivo:', chaves(b), JSON.stringify(Object.fromEntries(Object.entries(b).map(([a, v]) => [a, v === k.fileKey ? '=fileKey' : v === k.externalFileId ? '=externalFileId' : v === k.id ? '=id' : v === k.fileName ? '=fileName' : v === k.fileType ? '=fileType' : typeof v === 'string' && /^[A-Z_a-z-]{1,25}$/.test(v) ? v : typeof v])))); const x = await ca.api('POST', S + '/contaazul-bff/ca-gateway/v1/attachment-downloads', b); console.log('resposta:', x.status, chaves(x.j)); } catch (e) { console.log('sem corpo:', String(e).slice(0, 80)); }
const ini = Date.parse(MES + '-01T03:00:00Z');
console.log('tipos no mês:', JSON.stringify(docs.filter(x => Date.parse(x.createdAt) >= ini).flatMap(x => x.statements || []).reduce((o, x) => (o[x.documentType] = (o[x.documentType] || 0) + 1, o), {})));
for (const q of ['/documents', '/documents?page=0&size=50', '/documents/inbox/resolved', '/documents/inbox/history', '/documents/history', '/documents/inbox/entry?resolved=true', '/documents/inbox/entry?isResolved=true', '/documents/resolved']) { const x = await ca.api('GET', IA + q); console.log('GET', q, x.status, Array.isArray(x.j) ? x.j.length : chaves(x.j).slice(0, 300)); }
const est = (await db.doc('config_priv/contaia_estado').get()).data() || {}, f = Object.entries(est.feitos || {}), sv = Object.entries(est.svFeitos || {});
console.log('anexados pelo robô:', f.length, '| com lançamento:', f.filter(([, v]) => String(v.chave || '').split('|')[2]).length, '| dos sem vínculo:', sv.length, '| em dezembro:', f.concat(sv).filter(([, v]) => String(v.em).startsWith(MES)).length);
const urls = await ca.p.evaluate(async () => { const o = new Set(); for (const u of [...new Set(performance.getEntriesByType('resource').map(e => e.name).filter(u => /contaazul.*\.js(\?|$)/.test(u)))].slice(0, 80)) { const t = await (await fetch(u)).text().catch(() => ''); for (const m of t.matchAll(/[`"'][^`"'\s]{0,140}(?:attachment|installments?\/)[^`"'\s]{0,140}[`"']/gi)) if (/\//.test(m[0])) o.add(m[0]); } return [...o].slice(0, 80); });
console.log('endereços no código da tela:\n  ' + urls.join('\n  '));
const id = f.map(([, v]) => String(v.chave || '').split('|')[2]).find(x => /^[0-9a-f-]{36}$/i.test(x));
if (id) for (const u of [`${S}/attachment-service/v2/attachments?entityId=${id}`, `${S}/contaazul-bff/finance/v1/installments/${id}`, `${S}/finance-pro/v1/installments/${id}`, `${S}/finance-pro-reader/v1/installments/${id}`, `${S}/contaazul-bff/ca-gateway/v1/attachments?entityId=${id}`]) { const x = await ca.api('GET', u); console.log('GET', molde(u), x.status, chaves(x.j).slice(0, 900)); }
await ca.fechar();
