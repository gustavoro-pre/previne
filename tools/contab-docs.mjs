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
const vistos = new Set(); ca.p.on('response', r => { if (!/\.(js|css|svg|woff2?|ico)(\?|$)/.test(r.url())) vistos.add(r.request().method() + ' ' + r.status() + ' ' + molde(r.url()) + ' ' + (r.headers()['content-type'] || '').split(';')[0]); });
const cru = u => ca.p.evaluate(async ([u, h]) => { try { const r = await fetch(u, { credentials: 'include', headers: h }); const b = new Uint8Array(await r.arrayBuffer()); return { s: r.status, t: r.headers.get('content-type') || '', n: b.length, i: String.fromCharCode(...b.slice(0, 5)) }; } catch { return { s: 'erro' }; } }, [u, ca.cab]);
await ca.p.waitForTimeout(4000);
await ca.p.evaluate(u => { location.href = u; }, 'https://pro.contaazul.com/#/ca/conta-ia/captura'); await ca.p.waitForTimeout(9000);
const r = await ca.api('GET', IA + '/documents/inbox/entry'), docs = Array.isArray(r.j) ? r.j : (r.j?.items || r.j?.data || []);
console.log('caixa:', r.status, docs.length, '| criados no mês:', docs.filter(d => String(d.createdAt).startsWith(MES)).length);
const d = docs.find(x => x.statements?.length);
if (d) {
  console.log('documento:', chaves(d)); const k = await ca.api('GET', `${IA}/documents/${d.id}/financial/statements/${d.statements[0].extractionId}`); console.log('detalhe:', k.status, chaves(k.j));
  for (const s of ['', '/file', '/download', '/url', '/preview', '/content', '/attachment']) { const x = await ca.api('GET', `${IA}/documents/${d.id}${s}`); console.log('GET documents/:id' + s, x.status, x.j ? chaves(x.j) : ''); }
  vistos.clear(); const lin = ca.p.getByText(d.title || d.statements[0].beneficiaryName || '§', { exact: false }).first();
  if (await lin.count()) { await lin.click().catch(() => {}); await ca.p.waitForTimeout(9000); console.log('ao abrir um documento:\n  ' + [...vistos].join('\n  ')); } else console.log('não achei a linha do documento');
}
const ini = Date.parse(MES + '-01T03:00:00Z'), notas = [];
for (let pg = 0; pg < 10; pg++) { const x = await ca.api('GET', `${S}/app/productinvoice/v1/imported?page=${pg}&pageSize=100&modifiedAfter=${ini}`); const L = Array.isArray(x.j) ? x.j : (x.j?.items || x.j?.data || Object.values(x.j || {}).find(Array.isArray) || []); if (!pg) console.log('notas:', x.status, chaves(L[0])); notas.push(...L); if (L.length < 100) break; }
console.log('notas importadas no mês:', notas.length, '| emitidas no mês:', notas.filter(n => n.emission && new Date(n.emission).toISOString().startsWith(MES)).length);
const c = String(notas[0]?.invoiceId || '').replace(/^NFe/, '');
for (const e of ['.xml', '.pdf', '/danfe']) console.log('nota' + e, JSON.stringify(await cru(`${S}/app/invoice/import/purchase/download/${c}${e}`)));
const P = (await db.doc('config_priv/contab_parcelas').get()).data()?.itens || []; let com = 0, am = null; const st = {};
for (const x of P) { const a = await ca.api('GET', `${S}/attachment-service/v2/attachments?entityId=${x.id}&asc=createdAt`); st[a.status] = (st[a.status] || 0) + 1; const L = Array.isArray(a.j) ? a.j : (a.j?.items || a.j?.content || a.j?.data || []); if (L.length) { com++; am ||= L[0]; } }
console.log('parcelas:', P.length, '| situação:', JSON.stringify(st), '| com anexo:', com, '| campos do anexo:', chaves(am));
await ca.fechar();
