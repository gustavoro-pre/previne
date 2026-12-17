// Conta Azul › conciliação bancária (pedido do Gustavo 16/12; automática nas rodadas de 07h41 e 13h41 desde 17/12: "Tudo que entrar pra conciliar").
// Regras: concilia só o que já tem lançamento e casa com clareza (valor igual, data ±10 dias, mesmo favorecido, um para um). Não cria lançamento.
// O resto vai para a lista de decisão (ca-concil-plano.mjs MODO=propor). Log público: só contagens.
// MODO=lista: baixa as pendências de TODAS as contas com conciliação pendente para o Drive compartilhado restrito
//   (_concil_pendentes_<conta>.json + índice _concil_contas.json).
// MODO=executar: CONTA=todas|<conta>, VIA=ambas|sugestao|busca, MAX (0 = só confere; vazio = todos). Depois refaz a lista (para a proposta).
import admin from 'firebase-admin'; import { caEntrar } from './ca-login.mjs';
import { google } from 'googleapis'; import { Readable } from 'node:stream';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] });
const drive = google.drive({ version: 'v3', auth }); const PASTA = '0ACuRCZbhwVvDUk9PVA';
const tipo = v => Array.isArray(v) ? `lista[${v.length}]` : v === null ? 'nulo' : typeof v;
const forma = (o, d = 0) => !o || typeof o !== 'object' ? tipo(o) : Array.isArray(o) ? `lista[${o.length}]` + (o[0] && d < 2 ? '<' + forma(o[0], d + 1) + '>' : '') : '{' + Object.entries(o).slice(0, 40).map(([k, v]) => `${k}:${v && typeof v === 'object' && d < 2 ? forma(v, d + 1) : tipo(v)}`).join(', ') + '}';
const br = d => d.toISOString().slice(0, 10).split('-').reverse().join('/');
const INI = '01/01/2025', FIM = br(new Date(Date.now() + 40 * 864e5));
async function acharArq(nm) { return (await drive.files.list({ q: `name='${nm}' and '${PASTA}' in parents and trashed=false`, corpora: 'drive', driveId: PASTA, includeItemsFromAllDrives: true, supportsAllDrives: true, fields: 'files(id)' })).data.files[0]?.id || null; }
async function lerJson(nm) { const id = await acharArq(nm); return id ? (await drive.files.get({ fileId: id, alt: 'media', supportsAllDrives: true }, { responseType: 'json' })).data : null; }
async function gravarJson(nm, dado) { const id = await acharArq(nm); const media = { mimeType: 'application/json', body: Readable.from(Buffer.from(JSON.stringify(dado))) };
  return id ? (await drive.files.update({ fileId: id, media, supportsAllDrives: true, fields: 'id' })).data.id : (await drive.files.create({ requestBody: { name: nm, parents: [PASTA] }, media, supportsAllDrives: true, fields: 'id' })).data.id; }
const FIXOS = { 'fa1621d0-8ee0-4120-a024-bc0d72abaae4': 'c6', '26229bd0-4c57-4291-af71-30167ef169c4': 'inter' };
const slugDe = (id, nome) => FIXOS[id] || String(nome || id).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

const ca = await caEntrar();
await ca.p.waitForTimeout(3000);
async function lista() {
  const das = await ca.api('GET', 'https://services.contaazul.com/contaazul-bff/dashboard/v1/financial-accounts');
  const contas = (das.j?.dashboardBankAccounts || []).filter(a => a.numberOfPendingConciliations > 0).map(a => ({ id: a.bankAccount?.uuid, nome: a.bankAccount?.nmBanco || '', pend: a.numberOfPendingConciliations }));
  // o id da conta na conciliação é o uuid do painel (= id da API oficial); confere pelo contador da própria conciliação
  const cnt = await ca.api('GET', 'https://services.contaazul.com/goldengate/rest/private/reconciliations/pending/count');
  for (const [id, n] of Object.entries(cnt.j || {})) if (n > 0 && !contas.some(c => c.id === id)) contas.push({ id, nome: '', pend: n });
  const idx = [];
  for (const c of contas) {
    const slug = slugDe(c.id, c.nome), itens = [];
    for (let off = 0; off < 10000; off += 100) {
      const r = await ca.api('POST', `https://services.contaazul.com/goldengate/rest/private/reconciliations/v2/pending-reconciliations?limit=100&offset=${off}&asc=date`, { financialAccountId: c.id, searchTerm: null, startDate: INI, endDate: FIM });
      const l = r.j?.items || []; itens.push(...l); if (l.length < 100) break;
    }
    await gravarJson(`_concil_pendentes_${slug}.json`, itens);
    idx.push({ slug, id: c.id, nome: c.nome, pendentes: itens.length });
    console.log(`[lista] ${slug} | pendências lidas: ${itens.length}`);
  }
  await gravarJson('_concil_contas.json', idx);
  return idx;
}
async function executar(CT, VIA, MAX) {
  // concilia só o que o plano marcou "conciliar" (valor igual, data ±10 dias, mesmo favorecido, um para um).
  // Antes de cada um, relê a pendência: tem de continuar pendente, com o mesmo valor (e, pela sugestão, a mesma sugestão única). Um por vez; 3 erros seguidos = para.
  const plano = await lerJson(`_concil_plano_${CT.slug}.json`); if (!plano) { console.log(`[executar ${CT.slug}] sem plano`); return { ok: 0, err: 0 }; }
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
  for (let off = 0; off < 5000; off += 100) { const r = await ca.api('POST', `https://services.contaazul.com/goldengate/rest/private/reconciliations/v2/pending-reconciliations?limit=100&offset=${off}&asc=date`, { financialAccountId: CT.id, searchTerm: null, startDate: INI, endDate: FIM });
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
    if (res.status < 300 && sucesso && !erro) { ok++; seg = 0; est.feitos[stId] = { estado: 'conciliado', conta: CT.slug, reconciliationId: typeof sucesso === 'string' ? sucesso : (sucesso.reconciliationId || sucesso.id || null), parcelaId: r.parcelaId, em: new Date().toISOString() }; }
    else { err++; seg++; est.feitos[stId] = { estado: 'erro', status: res.status, msg: String(erro?.message || JSON.stringify(res.j)).slice(0, 300), em: new Date().toISOString() }; console.log('erro:', res.status, String(erro?.message || '').slice(0, 160), '| forma:', forma(res.j).slice(0, 300)); }
    await db.doc('config_priv/concil_estado').set(est);
    if (ok === 1 && err === 0) { console.log('resposta (forma):', forma(res.j).slice(0, 400)); const rid = est.feitos[stId].reconciliationId; if (rid) { const q = await ca.api('GET', `https://services.contaazul.com/finance-pro-reader/v1/reconciliation/${rid}/acquittances?page=1&page_size=5`); console.log('conferência: baixas ligadas à conciliação:', q.j?.totalItems, '| valor confere:', (q.j?.items || []).some(b => Math.abs(Math.abs(+(b.value ?? b.valueComposition?.netValue ?? 0)) - Math.abs(r.valor)) < 0.011)); } }
  }
  const cnt = await ca.api('GET', 'https://services.contaazul.com/goldengate/rest/private/reconciliations/pending/count');
  if (acharEntrada.contas) console.log('conta atual dos lançamentos casados:', JSON.stringify(acharEntrada.contas));
  console.log(`[executar ${CT.slug} · ${VIA}] alvos ${alvo.size} | conciliados agora ${ok} | erros ${err} | já feitos antes ${jaFeitos} | pulados (mudou na tela) ${pulados} | pendentes agora: ${cnt.j?.[CT.id]}`);
  return { ok, err, pendentes: cnt.j?.[CT.id] ?? null };
}

const MODO = process.env.MODO || 'lista';
if (MODO === 'lista') await lista();
if (MODO === 'executar') {
  const idx = (await lerJson('_concil_contas.json')) || [];
  const quais = !process.env.CONTA || process.env.CONTA === 'todas' ? idx : idx.filter(c => c.slug === process.env.CONTA);
  const vias = !process.env.VIA || process.env.VIA === 'ambas' ? ['sugestão do Conta Azul', 'busca na API'] : [process.env.VIA === 'busca' ? 'busca na API' : 'sugestão do Conta Azul'];
  const MAX = process.env.MAX === undefined || process.env.MAX === '' ? 100000 : +process.env.MAX;
  const rodada = { em: new Date().toISOString(), contas: {} };
  for (const c of quais) { const t = rodada.contas[c.slug] = { nome: c.nome, conciliados: 0, erros: 0 };
    for (const v of vias) { const r = await executar(c, v, MAX); t.conciliados += r.ok; t.erros += r.err; if (r.pendentes != null) t.pendentes = r.pendentes; } }
  if (MAX > 0) await db.doc('config_priv/concil_rodada').set(rodada);
  console.log('[rodada]', Object.entries(rodada.contas).map(([k, t]) => `${k}: conciliados ${t.conciliados}, erros ${t.erros}, pendentes ${t.pendentes ?? '?'}`).join(' | '));
  if (MAX > 0) await lista();   // lista atualizada para a proposta
}
await ca.fechar();
