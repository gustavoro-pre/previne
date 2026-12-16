// Conta Azul › conciliação bancária da conta C6 (pedido do Gustavo 16/12).
// MODO=olhar (esta versão): entra pela tela, abre o extrato/conciliação, registra os endereços que a tela chama e a forma das respostas
// (só nomes de campos e contagens: repositório público). As respostas completas ficam em config_priv/concil_c6_explora (só a conta de serviço lê).
// Nada é conciliado nesta versão.
import admin from 'firebase-admin'; import { caEntrar } from './ca-login.mjs';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore();
const molde = u => { try { const x = new URL(u); return x.hostname.replace('.contaazul.com', '') + x.pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id').replace(/\d{6,}/g, ':n') + (x.search ? '?' + [...x.searchParams.keys()].join('&') : ''); } catch { return '?'; } };
const tipo = v => Array.isArray(v) ? `lista[${v.length}]` : v === null ? 'nulo' : typeof v;
const forma = (o, d = 0) => !o || typeof o !== 'object' ? tipo(o) : Array.isArray(o) ? `lista[${o.length}]` + (o[0] && d < 2 ? '<' + forma(o[0], d + 1) + '>' : '') : '{' + Object.entries(o).slice(0, 40).map(([k, v]) => `${k}:${v && typeof v === 'object' && d < 2 ? forma(v, d + 1) : tipo(v)}`).join(', ') + '}';

const ca = await caEntrar();
const vistos = new Map(), guarda = {};
ca.p.on('response', async r => {
  const u = r.url(); if (!/services\.contaazul\.com/.test(u) || /\.(js|css|svg|png|woff2?)(\?|$)/.test(u)) return;
  const k = r.request().method() + ' ' + molde(u); let j = null; try { j = await r.json(); } catch {}
  vistos.set(k, (r.status()) + ' ' + (j ? forma(j).slice(0, 700) : '-'));
  if (j && /concil|extrato|statement|bank|transac|reconcil|movement/i.test(u)) guarda[String(Object.keys(guarda).length).padStart(2,'0') + '_' + k.replace(/[./#$[\]]/g, '_').slice(0, 140)] = JSON.stringify(j).slice(0, 900000);
});
await ca.p.waitForTimeout(3000);
const perm = await ca.api('GET', 'https://services.contaazul.com/app/me/permissions'); console.log('permissões do usuário do robô:', JSON.stringify(perm.j));
const das = await ca.api('GET', 'https://services.contaazul.com/contaazul-bff/dashboard/v1/financial-accounts');
const contas = (das.j?.dashboardBankAccounts || []).filter(a => a.numberOfPendingConciliations > 0);
for (const a of das.j?.dashboardBankAccounts || []) if (a.numberOfPendingConciliations) console.log('conta com pendências:', a.bankAccount?.nmBanco, '| cód. banco:', a.bankAccount?.codBanco, '| tipo:', a.bankAccount?.accountType, '| pendentes:', a.numberOfPendingConciliations, '| automático:', a.automaticBankFeedEnabled);
if (process.env.MODO === 'executar') {
  // concilia só os movimentos "conciliar (sugestão do Conta Azul)" do plano (valor, data ±10 dias e favorecido iguais; um para um).
  // Antes de cada um, relê a pendência: tem de continuar pendente, com a mesma sugestão e o mesmo valor. Um por vez; 3 erros seguidos = para.
  const { google } = await import('googleapis');
  const sa = JSON.parse(process.env.FIREBASE_SA); const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] });
  const drive = google.drive({ version: 'v3', auth });
  const CT = { c6: { plano: '1Dnhqnc5-7dwt_kTAANqIb3O4Ow30ggmm', id: 'fa1621d0-8ee0-4120-a024-bc0d72abaae4' }, inter: { plano: '1xS5nUuqMVZ8mHYW2uMpwN5s7zN1PhViM', id: '26229bd0-4c57-4291-af71-30167ef169c4' } }[process.env.CONTA || 'c6'];
  const MAX = +(process.env.MAX || 1);
  const plano = (await drive.files.get({ fileId: CT.plano, alt: 'media', supportsAllDrives: true }, { responseType: 'json' })).data;
  const VIA = process.env.VIA === 'busca' ? 'busca na API' : 'sugestão do Conta Azul';
  const alvo = new Map(plano.filter(r => r.acao === 'conciliar' && r.via === VIA).map(r => [r.stId, r]));
  const iso = (d, k) => new Date(new Date(d.slice(0, 10)).getTime() + k * 864e5).toISOString().slice(0, 10);
  async function acharEntrada(x, r) { // "Buscar lançamento" da tela: lançamentos em aberto de qualquer conta, ±12 dias
    const tipo = x.bankStatement.value < 0 ? 'EXPENSE' : 'REVENUE';
    for (const fmt of [d => d, d => d.split('-').reverse().join('/')]) {
      const achados = []; let st = 0, fj = null;
      for (let off = 0; off < 2000; off += 100) {
        const q = new URLSearchParams({ start_date: fmt(iso(x.bankStatement.date, -12)), end_date: fmt(iso(x.bankStatement.date, 12)), financial_account_id: CT.id, type: tipo, limit: '100', offset: String(off) });
        let g; for (let t = 0; t < 5; t++) { g = await ca.api('GET', 'https://services.contaazul.com/finance-pro-reader/v1/reconcilable-entries?' + q); if (g.status !== 429) break; await ca.p.waitForTimeout(6000 * (t + 1)); } st = g.status; fj = fj || g.j;
        const l = Array.isArray(g.j) ? g.j : (g.j?.items || []); achados.push(...l); if (l.length < 100) break; }
      if (st === 200) return { achados, st, fj };
      if (!acharEntrada.avisou) { acharEntrada.avisou = 1; console.log('busca recusada', st, JSON.stringify(fj).slice(0, 200)); }
    } return { achados: [], st: 0 };
  }
  const vivos = new Map();
  for (let off = 0; off < 5000; off += 100) { const r = await ca.api('POST', `https://services.contaazul.com/goldengate/rest/private/reconciliations/v2/pending-reconciliations?limit=100&offset=${off}&asc=date`, { financialAccountId: CT.id, searchTerm: null, startDate: '01/01/2025', endDate: '31/12/2026' });
    const l = r.j?.items || []; for (const x of l) vivos.set(x.bankStatement?.id, x); if (l.length < 100) break; }
  const est = (await db.doc('config_priv/concil_estado').get()).data() || { feitos: {} }; est.feitos ||= {};
  let ok = 0, err = 0, seg = 0, pulados = 0, jaFeitos = 0;
  for (const [stId, r] of alvo) {
    if ((MAX > 0 && ok >= MAX) || seg >= 3) break;
    if (est.feitos[stId]) { jaFeitos++; continue; }
    const x = vivos.get(stId); let m;
    if (VIA === 'busca na API') {
      if (!x || Math.abs(Math.abs(x.bankStatement.value) - Math.abs(r.valor)) > 0.01) { pulados++; continue; }
      const b = await acharEntrada(x, r);
      if (!acharEntrada.forma) { acharEntrada.forma = 1; console.log('busca: status', b.st, '| lidos', b.achados.length, '| forma:', forma(b.fj).slice(0, 900)); }
      const hits = b.achados.filter(e => e.id === r.parcelaId || e.installmentId === r.parcelaId);
      const e = hits[0]; const vc = e?.valueComposition || {};
      const limpo = e && e.entryType === 'INSTALLMENT' && Math.abs((+vc.grossValue || 0) - Math.abs(r.valor)) < 0.011 && !(+vc.discount) && !(+vc.interest) && !(+vc.fine) && !(+vc.fee) && !e.partialAcquittanceValue;
      if (hits.length !== 1 || !limpo) { pulados++; if (pulados <= 3) console.log('pulado: achados', hits.length, '| tipo', e?.entryType, '| composição simples', !!limpo); continue; }
      (acharEntrada.contas ||= {})[e.financialAccountName === undefined ? '?' : (e.financialAccountName === hits[0].financialAccountName && /C6|Inter/i.test(e.financialAccountName) ? e.financialAccountName.split(' ')[0] : 'outra conta')] = ((acharEntrada.contas || {})[e.financialAccountName] || 0) + 1;
      await ca.p.waitForTimeout(800);
      if (MAX === 0) { ok++; continue; }
      m = e;
    } else {
      m = (x?.matches || []).find(mm => mm.installmentId === r.parcelaId);
      if (!x || !m || Math.abs(Math.abs(x.bankStatement.value) - Math.abs(r.valor)) > 0.01 || (x.matches || []).length !== 1) { pulados++; continue; }
    }
    const corpo = [{ bankStatement: { id: x.bankStatement.id, version: x.bankStatement.version }, matchEntries: [{ id: m.id, version: m.version, type: m.type, entryType: 'INSTALLMENT', valueComposition: m.valueComposition, date: x.bankStatement.date }] }];
    if (ok === 0 && err === 0) console.log('corpo (forma):', forma(corpo));
    est.feitos[stId] = { estado: 'enviando', em: new Date().toISOString() }; await db.doc('config_priv/concil_estado').set(est);
    const res = await ca.api('POST', 'https://services.contaazul.com/goldengate/rest/private/reconciliations/v2', corpo);
    const sucesso = res.j?.success?.[0]; const erro = res.j?.errors?.[0];
    if (res.status < 300 && sucesso && !erro) { ok++; seg = 0; est.feitos[stId] = { estado: 'conciliado', conta: process.env.CONTA || 'c6', reconciliationId: typeof sucesso === 'string' ? sucesso : (sucesso.reconciliationId || sucesso.id || null), parcelaId: r.parcelaId, em: new Date().toISOString() }; }
    else { err++; seg++; est.feitos[stId] = { estado: 'erro', status: res.status, msg: String(erro?.message || JSON.stringify(res.j)).slice(0, 300), em: new Date().toISOString() }; console.log('erro:', res.status, String(erro?.message || '').slice(0, 160), '| forma:', forma(res.j).slice(0, 300)); }
    await db.doc('config_priv/concil_estado').set(est);
    if (ok === 1 && err === 0) { console.log('resposta (forma):', forma(res.j).slice(0, 400)); const rid = est.feitos[stId].reconciliationId; if (rid) { const q = await ca.api('GET', `https://services.contaazul.com/finance-pro-reader/v1/reconciliation/${rid}/acquittances?page=1&page_size=5`); console.log('conferência: baixas ligadas à conciliação:', q.j?.totalItems, '| valor confere:', (q.j?.items || []).some(b => Math.abs(Math.abs(+(b.value ?? b.valueComposition?.netValue ?? 0)) - Math.abs(r.valor)) < 0.011)); } }
  }
  const cnt = await ca.api('GET', 'https://services.contaazul.com/goldengate/rest/private/reconciliations/pending/count');
  if (acharEntrada.contas) console.log('conta atual dos lançamentos casados:', JSON.stringify(acharEntrada.contas));
  console.log(`[executar ${process.env.CONTA || 'c6'}] alvos ${alvo.size} | conciliados agora ${ok} | erros ${err} | já feitos antes ${jaFeitos} | pulados (mudou na tela) ${pulados} | pendentes agora: ${cnt.j?.[CT.id]}`);
}
if (process.env.MODO === 'olhar6') {
  const js = new Map(); ca.p.on('response', async r => { const u = r.url(); const ct = r.headers()['content-type'] || ''; if (/\.m?js(\?|$)/.test(u) || /javascript/.test(ct)) { try { js.set(u, await r.text()); } catch {} } });
  await ca.p.reload({ waitUntil: 'networkidle' }).catch(() => {}); await ca.p.waitForTimeout(5000);
  await ca.p.evaluate(() => { location.href = 'https://pro.contaazul.com/#/ca/financeiro/contas/corrente/fa1621d0-8ee0-4120-a024-bc0d72abaae4?tab=PENDING_RECONCILIATIONS'; }); await ca.p.waitForLoadState('networkidle').catch(() => {}); await ca.p.waitForTimeout(15000);
  const ach = new Map(); console.log('tamanho total js:', [...js.values()].reduce((a, t) => a + t.length, 0));
  for (const [u, t] of js) {
    for (const m of t.matchAll(/(?:reconciliations?|conciliation)\/[A-Za-z0-9_\-\/${}.]{2,100}/g)) { const k = m[0]; if (!ach.has(k)) { const i = m.index; ach.set(k, t.slice(Math.max(0, i - 160), i + 120).replace(/\s+/g, ' ')); } } }
  console.log('arquivos js:', js.size, '| endereços:', ach.size);
  if (process.env.FUNCS) for (const [u, t] of js) for (const f of process.env.FUNCS.split(',')) { const i = t.indexOf('function ' + f + '('); if (i >= 0) console.log('DEF', f, ':', t.slice(i, i + 1500).replace(/\s+/g, ' ')); }
  if (process.env.FUNCS) for (const [u, t] of js) { const i = t.indexOf('reconciliation/v2/search'); const j = t.indexOf('function TCt('); if (j >= 0) console.log('TCT:', t.slice(j, j + 900).replace(/\s+/g, ' ')); }
  if (!process.env.FUNCS) for (const [u, t] of js) { const k = t.indexOf('match.useBankStatementValue?'); if (k < 0) continue; const sn = t.slice(k - 120, k + 260); console.log('TRECHO:', sn.replace(/\s+/g, ' '));
    const nm = [...sn.slice(100).matchAll(/([\w$]+)\(\w\)/g)].map(x => x[1]); const m = [null, 'Ij', null, ...nm.slice(0, 3)];
    for (const f of [m[3], m[4], m[5]]) { const i = t.indexOf('function ' + f + '('); console.log('DEF', f, ':', t.slice(i, i + 1400).replace(/\s+/g, ' ')); }
    let n = 0; for (const c of t.matchAll(/reconciliationType:/g)) { if (n++ > 8) break; console.log('RT:', t.slice(Math.max(0, c.index - 300), c.index + 700).replace(/\s+/g, ' ')); }
    const i2 = t.indexOf(m[1] + '('); for (const c of [...t.matchAll(new RegExp('[^\\w]' + m[1] + '\\(', 'g'))].slice(0, 4)) console.log('USO', m[1], ':', t.slice(Math.max(0, c.index - 900), c.index + 300).replace(/\s+/g, ' '));
  }

  for (const [k, ctx] of ach) console.log('  ', k, '  ⟨', ctx.replace(/[A-Za-zÀ-ú]{3,}(?=[^A-Za-zÀ-ú]*$)/, '').slice(0, 300), '⟩');
}
if (process.env.MODO === 'um') {
  // concilia UM movimento claro do C6 (sugestão do Conta Azul, valor/data/favorecido iguais, um para um) pela própria tela e registra a chamada usada.
  const { google } = await import('googleapis');
  const sa = JSON.parse(process.env.FIREBASE_SA); const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] });
  const drive = google.drive({ version: 'v3', auth });
  const plano = (await drive.files.get({ fileId: '1Dnhqnc5-7dwt_kTAANqIb3O4Ow30ggmm', alt: 'media', supportsAllDrives: true }, { responseType: 'json' })).data;
  const fmt = v => Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dbr = d => d.split('-').reverse().join('/');
  const chave = r => dbr(r.data) + '|' + fmt(r.valor);
  const nChave = {}; for (const r of plano) nChave[chave(r)] = (nChave[chave(r)] || 0) + 1;
  const alvos = plano.filter(r => r.acao === 'conciliar' && r.via === 'sugestão do Conta Azul' && nChave[chave(r)] === 1);
  console.log('alvos claros (sugestão, data+valor únicos):', alvos.length);
  const req = []; ca.p.on('request', r => { const u = r.url(); if (/goldengate|finance-pro|reconcil/i.test(u) && r.method() !== 'GET' && r.method() !== 'HEAD') req.push({ m: r.method(), u, b: r.postData() || '' }); });
  await ca.p.evaluate(() => { location.href = 'https://pro.contaazul.com/#/ca/financeiro/contas/corrente/fa1621d0-8ee0-4120-a024-bc0d72abaae4?tab=PENDING_RECONCILIATIONS'; }); await ca.p.waitForLoadState('networkidle').catch(() => {}); await ca.p.waitForTimeout(12000);
  try { await ca.p.getByText(/Dezembro de 2026/).first().click({ timeout: 8000 }); await ca.p.waitForTimeout(2000); await ca.p.getByText(/Todos/i).first().click({ timeout: 4000 }); } catch {}
  await ca.p.waitForLoadState('networkidle').catch(() => {}); await ca.p.waitForTimeout(12000);
  req.length = 0;
  // acha o bloco de cada movimento: o menor elemento que tem um botão Conciliar e uma data
  const blocos = await ca.p.evaluate(() => { const bs = [...document.querySelectorAll('button')].filter(b => (b.textContent || '').trim() === 'Conciliar');
    return bs.map((b, i) => { let e = b; for (let k = 0; k < 12 && e; k++) { e = e.parentElement; if (e && /\d{2}\/\d{2}\/\d{4}/.test(e.innerText || '') && /\d,\d{2}/.test(e.innerText || '')) break; } return { i, t: (e?.innerText || '').replace(/\s+/g, ' ').slice(0, 400) }; }); });
  console.log('blocos com Conciliar na tela:', blocos.length, '| exemplo de formato:', (blocos[0]?.t || '').replace(/[A-Za-zÀ-ú]{3,}/g, w => /Conciliar|Desvincular|Editar|Arquivar|Recebimento|Pagamento|Despesa|Receita|Buscar|Novo|lançamento/i.test(w) ? w : 'x'));
  const niveis = await ca.p.evaluate(() => { const b = [...document.querySelectorAll('button')].find(b => (b.textContent || '').trim() === 'Conciliar'); const o = []; let e = b; for (let k = 0; k < 10 && e; k++) { e = e.parentElement; o.push(k + ':' + (e.className || '').toString().slice(0, 60) + ' [' + (e.innerText || '').replace(/\s+/g, ' ').slice(0, 160) + ']'); } return o; });
  for (const n of niveis) console.log('  nível', n.replace(/[A-Za-zÀ-ú]{3,}/g, w => /Conciliar|Desvincular|Editar|Arquivar|Recebimento|Pagamento|Despesa|Receita|Buscar|Novo|lançamento|row|card|grid|item|col|ds|reconcil|pending|statement|match/i.test(w) ? w : 'x').replace(/\d/g, '9'));
  let feito = null;
  if (process.env.SO_OLHAR) alvos.length = 0;
  for (const a of alvos) { const ds = dbr(a.data), vs = fmt(a.valor);
    const hit = blocos.filter(b => b.t.includes(ds) && b.t.includes(vs)); if (hit.length !== 1) continue;
    await ca.p.locator('button:text-is("Conciliar")').nth(hit[0].i).click({ timeout: 8000 }); feito = a; break; }
  await ca.p.waitForTimeout(8000);
  console.log('conciliou pela tela:', feito ? 'sim (1 movimento claro)' : 'não achei alvo visível');
  for (const r of req) console.log('  chamada:', r.m, r.u.replace(/https:\/\/services\.contaazul\.com\//, '').replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id').replace(/\d{6,}/g, ':n'), '| corpo:', r.b.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id').replace(/"[^"]*":"[^"]*[A-Za-z]{4,}[^"]*"/g, m => m.split(':')[0] + ':"…"').replace(/\d+\.\d+/g, 'N').slice(0, 700));
  await db.doc('config_priv/concil_um').set({ em: new Date().toISOString(), feito: feito || null, req });
}
if (process.env.MODO === 'lista') {
  // baixa a lista de pendências (C6 e Inter, 2026 inteiro) e guarda no Drive compartilhado (restrito). Só lê o Conta Azul.
  const { google } = await import('googleapis'); const { Readable } = await import('node:stream');
  const sa = JSON.parse(process.env.FIREBASE_SA); const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] });
  const drive = google.drive({ version: 'v3', auth }); const PASTA = '0ACuRCZbhwVvDUk9PVA';
  for (const [nome, id] of [['c6', 'fa1621d0-8ee0-4120-a024-bc0d72abaae4'], ['inter', '26229bd0-4c57-4291-af71-30167ef169c4']]) {
    const itens = [];
    for (let off = 0; off < 5000; off += 100) {
      const r = await ca.api('POST', `https://services.contaazul.com/goldengate/rest/private/reconciliations/v2/pending-reconciliations?limit=100&offset=${off}&asc=date`, { financialAccountId: id, searchTerm: null, startDate: '01/01/2025', endDate: '31/12/2026' });
      const l = Array.isArray(r.j) ? r.j : (r.j?.items || r.j?.content || r.j?.data || r.j?.pendingReconciliations || []);
      if (off === 0) console.log(nome, '| status', r.status, '| forma:', forma(r.j).slice(0, 1500));
      itens.push(...l); if (l.length < 100) break;
    }
    console.log(nome, '| pendências lidas:', itens.length);
    const nm = `_concil_pendentes_${nome}.json`; const media = { mimeType: 'application/json', body: Readable.from(Buffer.from(JSON.stringify(itens))) };
    const ex = (await drive.files.list({ q: `name='${nm}' and '${PASTA}' in parents and trashed=false`, corpora: 'drive', driveId: PASTA, includeItemsFromAllDrives: true, supportsAllDrives: true, fields: 'files(id)' })).data.files;
    const f = ex.length ? await drive.files.update({ fileId: ex[0].id, media, supportsAllDrives: true, fields: 'id' }) : await drive.files.create({ requestBody: { name: nm, parents: [PASTA] }, media, supportsAllDrives: true, fields: 'id' });
    console.log(nome, '| arquivo no Drive:', f.data.id);
  }
}
if (process.env.MODO === 'olhar5') {
  // tela de pendências da conta C6: troca o período para o ano todo e guarda a lista (só lê)
  const gg = []; ca.p.on('request', r => { const u = r.url(); if (/goldengate|finance-pro-reader/.test(u)) gg.push(r.method() + ' ' + u.replace(/https:\/\/services\.contaazul\.com\//, '') + (r.postData() ? ' corpo=' + r.postData().slice(0, 400) : '')); });
  await ca.p.evaluate(() => { location.href = 'https://pro.contaazul.com/#/ca/financeiro/contas/corrente/fa1621d0-8ee0-4120-a024-bc0d72abaae4?tab=PENDING_RECONCILIATIONS'; }); await ca.p.waitForLoadState('networkidle').catch(() => {}); await ca.p.waitForTimeout(12000);
  try { await ca.p.getByText(/Dezembro de 2026/).first().click({ timeout: 8000 }); await ca.p.waitForTimeout(2500);
    const ops = await ca.p.evaluate(() => [...document.querySelectorAll('li, [role=option], button, a')].map(x => (x.textContent || '').trim()).filter(t => t && t.length < 40));
    console.log('opções do período:', [...new Set(ops)].filter(t => /per|todo|mês|ano|dia|hoje|semana|últim|personal/i.test(t)).slice(0, 30).join(' | '));
    for (const t of [/Todo o período/i, /Todos/i, /Este ano/i, /Ano/i]) { try { await ca.p.getByText(t).first().click({ timeout: 3000 }); console.log('escolheu:', String(t)); break; } catch {} }
  } catch (e) { console.log('sem seletor de período:', e.message.slice(0, 80)); }
  await ca.p.waitForLoadState('networkidle').catch(() => {}); await ca.p.waitForTimeout(12000);
  const txt = await ca.p.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' '));
  console.log('tela tem', (txt.match(/Conciliar/g) || []).length, 'botões Conciliar |', (txt.match(/\d{2}\/\d{2}\/\d{4}/g) || []).length, 'datas');
  console.log('chamadas goldengate/reader (endereços completos, sem valores):'); for (const g of [...new Set(gg)]) console.log('  ', g.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id').replace(/"(description|name|value|amount)":"[^"]*"/g, '"$1":"…"').slice(0, 600));
}
if (process.env.MODO === 'olhar4') {
  // tela Outras contas: clica no aviso de conciliações pendentes da conta C6 e registra a tela e os endereços (só lê)
  const js = new Set(); ca.p.on('response', r => { const u = r.url(); if (/\.js(\?|$)/.test(u)) js.add(u); });
  await ca.p.evaluate(() => { location.href = 'https://pro.contaazul.com/#/ca/financeiro/contas?source=Menu%20Principal'; }); await ca.p.waitForLoadState('networkidle').catch(() => {}); await ca.p.waitForTimeout(12000);
  const linhas = await ca.p.evaluate(() => [...document.querySelectorAll('tr, [class*=row], [class*=card], li')].map(e => (e.innerText || '').replace(/\s+/g, ' ').trim()).filter(t => /C6|Inter/.test(t) && t.length < 300));
  console.log('linhas com C6/Inter:'); for (const l of [...new Set(linhas)].slice(0, 12)) console.log('  ', l.replace(/R\$ ?-?[\d.,]+/g, 'R$'));
  const badges = await ca.p.evaluate(() => [...document.querySelectorAll('[class*=reconciliation], [class*=badge]')].map(e => e.className + ' | ' + (e.innerText || '').trim().slice(0, 60)));
  console.log('avisos:', [...new Set(badges)].slice(0, 20).join(' || '));
  const alvo = ca.p.locator('[class*=reconciliation-badge], [class*=ReconciliationBadge]').first();
  let clicou = false;
  try { const row = ca.p.locator('tr:has-text("C6"), [class*=row]:has-text("C6")').first(); const b = row.locator('[class*=reconciliation], [class*=badge], a:has-text("concilia"), button:has-text("concilia")').first(); await b.click({ timeout: 8000 }); clicou = 'aviso da linha C6'; } catch {}
  if (!clicou) try { await ca.p.getByText(/C6 - Conta Corrente/).first().click({ timeout: 8000 }); clicou = 'nome da conta'; } catch {}
  await ca.p.waitForLoadState('networkidle').catch(() => {}); await ca.p.waitForTimeout(12000);
  const txt = await ca.p.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' '));
  console.log('clicou:', clicou, '| ficou em:', (await ca.p.evaluate(() => location.hash)).replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id').replace(/\d{4,}/g, ':n'));
  console.log('palavras:', [...new Set(txt.match(/[A-Za-zÀ-ú]{5,}/g) || [])].filter(w => /concil|pendent|sugest|ignorar|buscar|conciliar|transfer|lança|encontr|vincul/i.test(w)).slice(0, 40).join(' '));
  const bot = await ca.p.evaluate(() => [...document.querySelectorAll('button, [role=button], a, [role=tab]')].map(x => (x.textContent || '').trim()).filter(t => t && t.length < 40));
  console.log('botões:', [...new Set(bot)].filter(t => !/\d{2}\/\d{2}|R\$/.test(t)).slice(-45).join(' | '));
  const ach = new Set(); for (const u of js) { if (!/contaazul|cloudfront|ca-/.test(u)) continue; let t = ''; try { t = await (await fetch(u)).text(); } catch { continue; }
    for (const m of t.matchAll(/["'`]([^"'`\s]{0,60}(?:goldengate|reconciliations?\/|bank-feed|bankfeed|statement-entr|bank-transaction)[^"'`\s]{0,140})["'`]/gi)) ach.add(m[1]); }
  console.log('arquivos js:', js.size, '| endereços nos js:'); for (const a of [...ach].slice(0, 120)) console.log('  ', a.slice(0, 220));
}
if (process.env.MODO === 'olhar3') {
  // lê os arquivos .js do site e lista os endereços de conciliação que eles usam (nada é chamado além de GET dos arquivos)
  const js = new Set(); ca.p.on('response', r => { const u = r.url(); if (/contaazul\.com.*\.js(\?|$)/.test(u)) js.add(u); });
  for (const h of ['#/ca/financeiro/contas?source=Menu%20Principal', '#/ca/financeiro/extrato']) { await ca.p.evaluate(u => { location.href = 'https://pro.contaazul.com/' + u; }, h); await ca.p.waitForLoadState('networkidle').catch(() => {}); await ca.p.waitForTimeout(9000); }
  const achados = new Set(), rotas = new Set();
  for (const u of js) { let t = ''; try { t = await (await fetch(u)).text(); } catch { continue; }
    for (const m of t.matchAll(/["'`]([^"'`\s]{0,80}(?:reconciliation|conciliac|goldengate|bank-feed|statement-entr)[^"'`\s]{0,120})["'`]/gi)) achados.add(m[1]);
    for (const m of t.matchAll(/["'`](\/?(?:ca\/)?financeiro\/[a-z0-9\-\/:]*concil[a-z0-9\-\/:?=]*)["'`]/gi)) rotas.add(m[1]); }
  console.log('arquivos js:', js.size); console.log('endereços:'); for (const a of [...achados].slice(0, 150)) console.log('  ', a.slice(0, 220)); console.log('rotas:'); for (const a of rotas) console.log('  ', a);
}
if (process.env.MODO === 'olhar2') {
  // abre a tela de cada conta com pendência e registra o caminho da conciliação
  await ca.p.evaluate(() => { location.href = 'https://pro.contaazul.com/#/ca/financeiro/contas?source=Menu%20Principal'; }); await ca.p.waitForLoadState('networkidle').catch(() => {}); await ca.p.waitForTimeout(10000);
  const hrefs = await ca.p.evaluate(() => [...document.querySelectorAll('a[href], [ng-click], button')].map(a => (a.getAttribute('href') || a.getAttribute('ng-click') || '') + ' | ' + (a.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60)));
  console.log('tela de contas:'); for (const m of [...new Set(hrefs)].filter(s => /concil|extrato|conta|pend|#\//i.test(s)).slice(0, 60)) console.log('  ', m.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id').replace(/\d{6,}/g, ':n').replace(/R\$ ?[\d.,-]+/g, 'R$'));
  for (const a of contas) {
    const b = a.bankAccount || {};
    for (const h of [`#/ca/financeiro/conciliacao/${b.uuid}`, `#/ca/financeiro/contas/${b.uuid}/conciliacao`, `#/ca/financeiro/conciliacao?conta=${b.id}`, `#/ca/financeiro/contas/${b.id}`, `#/ca/financeiro/contas/${b.uuid}`]) {
      await ca.p.evaluate(u => { location.href = 'https://pro.contaazul.com/' + u; }, h); await ca.p.waitForLoadState('networkidle').catch(() => {}); await ca.p.waitForTimeout(9000);
      const txt = await ca.p.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' '));
      console.log('\n==', b.codBanco, h.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':uuid').replace(/\d{4,}/g, ':n'), '→', (await ca.p.evaluate(() => location.hash)).replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id').replace(/\d{4,}/g, ':n'), '| palavras:', [...new Set(txt.match(/[A-Za-zÀ-ú]{5,}/g) || [])].filter(w => /concil|pendent|sugest|ignorar|buscar|conciliar|transfer|novo/i.test(w)).slice(0, 25).join(' '));
      const bot = await ca.p.evaluate(() => [...document.querySelectorAll('button, [role=button], a, [role=tab]')].map(x => (x.textContent || '').trim()).filter(t => t && t.length < 40));
      console.log('  botões:', [...new Set(bot)].filter(t => !/\d{2}\/\d{2}|R\$/.test(t)).slice(-35).join(' | '));
    }
  }
}
await ca.p.goto('https://pro.contaazul.com/#/ca/dashboard', { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {}); await ca.p.waitForTimeout(8000);
const lk = await ca.p.evaluate(() => [...document.querySelectorAll('a, button')].map(a => ((a.getAttribute('href') || '') + ' | ' + (a.textContent || '').trim().slice(0, 50))).filter(s => /concil|extrato|financ/i.test(s)));
if (process.env.MODO !== 'olhar2') console.log('links do painel com concil/extrato/financ:'); for (const m of [...new Set(lk)].slice(0, 30)) console.log('  ', m.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id').replace(/\d{6,}/g, ':n'));
const menu = await ca.p.evaluate(() => [...document.querySelectorAll('a[href*="#/"]')].map(a => (a.getAttribute('href') || '') + ' | ' + (a.textContent || '').trim().slice(0, 40)).filter(s => /financ|extrato|concil|banc|conta/i.test(s)));
if (process.env.MODO !== 'olhar2') console.log('links do menu (financeiro):'); for (const m of [...new Set(menu)].slice(0, 40)) console.log('  ', m.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id'));
if (process.env.MODO !== 'olhar2') for (const h of ['#/ca/financeiro/extrato', '#/ca/financeiro/conciliacao', '#/ca/financeiro/conciliacao-bancaria', '#/ca/financeiro/contas-financeiras']) {
  await ca.p.evaluate(u => { location.href = 'https://pro.contaazul.com/' + u; }, h); await ca.p.waitForLoadState('networkidle').catch(() => {}); await ca.p.waitForTimeout(9000);
  const txt = await ca.p.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 2000));
  console.log('\n==', h, '| ficou em:', (await ca.p.evaluate(() => location.hash)).replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id'), '| palavras da tela:', (txt.match(/[A-Za-zÀ-ú]{5,}/g) || []).filter(w => /concil|extrato|import|pendent|sugest|lançament|ignorar|buscar|conciliar/i.test(w)).slice(0, 25).join(' '));
  const bot = await ca.p.evaluate(() => [...document.querySelectorAll('button, [role=button], a')].map(b => (b.textContent || '').trim()).filter(t => t && t.length < 40));
  console.log('  botões/links:', [...new Set(bot)].filter(t => !/\d{2}\/\d{2}|R\$/.test(t)).slice(0, 40).join(' | '));
}
console.log('\nchamadas vistas:'); for (const [k, v] of vistos) console.log('  ', k, '→', v);
await db.doc('config_priv/concil_c6_explora').set({ em: new Date().toISOString(), ...Object.fromEntries(Object.entries(guarda).map(([k, v]) => [k, v.slice(0, 60000)])) }).catch(e => console.log('não guardou as respostas:', e.message.slice(0, 80)));
console.log('respostas guardadas:', Object.keys(guarda).length);
await ca.fechar();
