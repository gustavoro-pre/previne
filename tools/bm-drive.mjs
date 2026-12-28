// PREVINE · Lê os Boletins de Medição (xlsx) do Drive e grava um resumo de cada um em bm_import/{idArquivo}.
// Junta as revisões do mesmo boletim (_rev01, REV 02, (1), "Cópia de"…) e marca só a mais nova como atual.
// O lançamento nos pedidos é feito no portal (Pedidos e medições › Boletins encontrados), com o OK do Gustavo.
// Só lê o Drive. Repositório público: o log mostra só contagens.
import admin from 'firebase-admin';
import { google } from 'googleapis';
import { abrirPlanilha } from './planilha.mjs';

const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore(); db.settings({ ignoreUndefinedProperties: true });
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] });
const drive = google.drive({ version: 'v3', auth });
const REFAZER = process.env.REFAZER === 'sim';
const SIMULAR = process.env.SIMULAR === 'sim'; // lê e conta, sem gravar nada
google.options({ timeout: 90000 }); // nenhum download pode travar a rodada

const norm = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const MESES = { JANEIRO: 1, FEVEREIRO: 2, MARCO: 3, ABRIL: 4, MAIO: 5, JUNHO: 6, JULHO: 7, AGOSTO: 8, SETEMBRO: 9, OUTUBRO: 10, NOVEMBRO: 11, DEZEMBRO: 12 };
const cel = c => c && typeof c === 'object' && !(c instanceof Date) ? (c.result !== undefined ? c.result : c.text !== undefined ? c.text : (c.richText ? c.richText.map(x => x.text).join('') : '')) : c;
const numero = v => { if (typeof v === 'number') return v; const t = String(v ?? '').replace(/[R$\s]/g, ''); if (!t || t === '-') return 0;
  const n = parseFloat(/,\d{1,2}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '')); return isFinite(n) ? n : 0; };

/* revisão e chave do boletim (o mesmo boletim em revisões diferentes tem a mesma chave) */
function revDe(nome) { const m = norm(nome).match(/\bREV(?:ISAO)? ?0*(\d{1,2})\b/); return m ? +m[1] : 0; }
function chaveDe(nome) {
  return norm(String(nome).replace(/\.(xlsx|xls)$/i, '')).replace(/\bREV(?:ISAO)? ?\d{1,2}\b/g, ' ').replace(/\bCOPIA (DE )?\b/g, ' ').replace(/\b\d\b$/, ' ').replace(/\s+/g, ' ').trim();
}
function compDoNome(nome) {
  const n = norm(nome); const y = (n.match(/\b(20\d\d)\b/) || [])[1];
  const ms = Object.keys(MESES).filter(m => new RegExp('\\b' + m + '\\b').test(n));
  return y && ms.length ? `${y}-${String(MESES[ms[ms.length - 1]]).padStart(2, '0')}` : '';
}
function compDe(v) {
  if (v instanceof Date) return v.toISOString().slice(0, 7);
  const s = String(v ?? ''); let m = s.match(/(\d{1,2})\s*\/\s*(20\d\d)/); if (m) return `${m[2]}-${m[1].padStart(2, '0')}`;
  m = s.match(/(20\d\d)-(\d\d)/); if (m) return `${m[1]}-${m[2]}`; return '';
}

function ler(rows, nome) {
  const R = rows.map(r => r.map(cel)); const N = R.map(r => r.map(norm));
  const achar = rx => { for (let i = 0; i < N.length; i++) for (let j = 0; j < N[i].length; j++) if (rx.test(N[i][j] || '')) return [i, j]; return null; };
  const abaixo = (p, d = 1) => p ? (R[p[0] + d] || [])[p[1]] : undefined;
  const aDireita = p => { if (!p) return; const r = R[p[0]]; for (let j = p[1] + 1; j < r.length; j++) if (r[j] !== '' && r[j] != null) return r[j]; };
  const o = { comp: '', pedido: '', centro: '', empresa: '', escopo: '', itens: [], total: 0, ordens: [] };
  const pm = achar(/^MES DA MEDICAO/); o.comp = compDe(aDireita(pm) ?? abaixo(pm)) || compDe(abaixo(pm)) || compDoNome(nome);
  const pc = achar(/^CONTRATO ?PEDIDO$|^CONTRATO$|^PEDIDO$/); o.pedido = String(abaixo(pc) ?? '').replace(/\D/g, '') || (String(nome).match(/\b(\d{10})\b/) || [])[1] || '';
  o.centro = String(abaixo(achar(/^CENTRO$/)) ?? '').trim(); o.empresa = String(abaixo(achar(/^EMPRESA$/)) ?? '').trim();
  const pe = achar(/^ESCOPO/); if (pe) { const r = R[pe[0] + 1] || []; o.escopo = String(r.find(x => x !== '' && x != null) ?? aDireita(pe) ?? '').trim().slice(0, 300); }
  // itens: linha de cabeçalho com ITEM, DESCRICAO e VALOR
  const hi = N.findIndex(r => r.includes('ITEM') && r.some(x => /^DESCRICAO/.test(x)) && r.some(x => /^VALOR/.test(x)));
  if (hi >= 0) {
    const h = N[hi]; const ci = h.indexOf('ITEM'), cd = h.findIndex(x => /^DESCRICAO/.test(x)), cv = h.findIndex(x => /^VALOR/.test(x)),
      cq = h.findIndex(x => /^QUANTIDADE|^QTD/.test(x)), cp = h.findIndex(x => /^PRECO/.test(x)), ca = h.findIndex(x => /^ATIVIDADE/.test(x));
    for (let i = hi + 1; i < R.length; i++) {
      const r = R[i], n = N[i]; if (n.some(x => x === 'TOTAL')) { o.total = numero([...r].reverse().find(x => numero(x) > 0)); break; }
      if (!String(r[ci] ?? '').trim() || !String(r[cd] ?? '').trim()) continue;
      o.itens.push({ item: String(r[ci]).trim(), desc: String(r[cd]).trim().slice(0, 200), atividade: ca >= 0 ? String(r[ca] ?? '').trim() : '',
        qtd: cq >= 0 ? numero(r[cq]) : 0, preco: cp >= 0 ? numero(r[cp]) : 0, valor: numero(r[cv]) });
    }
    if (!o.total) o.total = +o.itens.reduce((a, x) => a + x.valor, 0).toFixed(2);
  }
  // ordens e centros de custo (OBSERVAÇÕES)
  const ho = N.findIndex(r => r.includes('ORDEM') && r.some(x => /^CENTRO DE CUSTO/.test(x)));
  if (ho >= 0) {
    const h = N[ho]; const co = h.indexOf('ORDEM'), cc = h.findIndex(x => /^CENTRO DE CUSTO/.test(x)), ca = h.findIndex(x => x === 'AREA'), cv = h.findIndex(x => /^VALOR/.test(x));
    for (let i = ho + 1; i < Math.min(R.length, ho + 40); i++) { const r = R[i]; const ord = String(r[co] ?? '').replace(/\D/g, ''); if (!ord) { if (o.ordens.length) break; continue; }
      o.ordens.push({ area: ca >= 0 ? String(r[ca] ?? '').trim() : '', ordem: ord, cc: String(r[cc] ?? '').trim(), valor: cv >= 0 ? numero(r[cv]) : 0 }); }
  }
  o.total = +(+o.total || 0).toFixed(2);
  return o;
}

/* Planilhas de HH (medição por horas): resumo por mês — horas e valor somados das colunas que parecem horas/valor, mês pela coluna de data
   (ou pelo nome do arquivo). Não guarda nomes nem linhas: só os totais. */
function dataDe(v) { if (v instanceof Date) return v.toISOString().slice(0, 10); const m = String(v ?? '').match(/(\d{1,2})\/(\d{1,2})\/(20\d\d)/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; }
function lerHH(wb, nome) {
  const meses = {}; let horas = 0, valor = 0, linhas = 0; const contr = new Set(); const abas = [];
  for (const ws of wb.worksheets) {
    const R = []; ws.eachRow({ includeEmpty: false }, row => { if (R.length < 60000) R.push(row.values.slice(1).map(cel)); });
    let hi = -1;
    for (let i = 0; i < Math.min(R.length, 40); i++) { const n = R[i].map(norm); const txt = n.filter(x => x && isNaN(+x)).length;
      if (txt >= 3 && n.some(x => /^(HH|HORAS?|TRAB|HN$|QTD|QUANTIDADE|TOTAL HORAS)/.test(x)) && n.some(x => /^(DATA|VALOR|TOTAL|NOME|PN)/.test(x))) { hi = i; break; } }
    if (hi < 0) continue;
    const H = R[hi].map(norm); const ix = rx => H.findIndex(x => rx.test(x));
    const cD = ix(/^DATA$|^DATA /), cH = ix(/^HH$|^HH |^TRAB ?TOTAL|^TOTAL (DE )?HORAS|^HORAS|^HN$|^QTD|^QUANTIDADE/), cV = ix(/^VALOR|^TOTAL ?\$|^TOTAL R|^TOTAL$/), cC = ix(/CONTRATO|PEDIDO/);
    if (cH < 0 && cV < 0) continue; abas.push(ws.name);
    for (let i = hi + 1; i < R.length; i++) { const r = R[i]; if (r.some(x => norm(x) === 'TOTAL' || /^TOTAL GERAL/.test(norm(x)))) continue;
      const h = cH >= 0 ? numero(r[cH]) : 0, v = cV >= 0 ? numero(r[cV]) : 0; if (!h && !v) continue;
      const d = cD >= 0 ? dataDe(r[cD]) : ''; const m = d ? d.slice(0, 7) : (compDoNome(nome) || '?');
      const t = meses[m] = meses[m] || { h: 0, v: 0, n: 0 }; t.h += h; t.v += v; t.n++; horas += h; valor += v; linhas++;
      if (cC >= 0) { const c = String(r[cC] ?? '').replace(/\D/g, ''); if (c.length >= 8) contr.add(c); } }
  }
  Object.values(meses).forEach(t => { t.h = +t.h.toFixed(2); t.v = +t.v.toFixed(2); });
  const princ = Object.entries(meses).sort((a, b) => b[1].n - a[1].n)[0];
  const nc = (String(nome).match(/\b(57\d{8}|44\d{8})\b/) || [])[1]; if (nc) contr.add(nc);
  return { meses, comp: princ ? princ[0] : compDoNome(nome), horas: +horas.toFixed(2), valor: +valor.toFixed(2), linhas, contratos: [...contr], abas };
}

/* boletins visíveis para a conta de serviço (pastas compartilhadas, inclusive a do PC) */
const arqs = []; let pageToken;
do {
  const r = await drive.files.list({ q: "name contains 'Boletim' and trashed = false and (mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' or mimeType = 'application/vnd.ms-excel' or mimeType = 'application/vnd.google-apps.spreadsheet')",
    pageSize: 1000, pageToken, fields: 'nextPageToken, files(id, name, mimeType, modifiedTime, size, parents)', supportsAllDrives: true, includeItemsFromAllDrives: true });
  arqs.push(...(r.data.files || [])); pageToken = r.data.nextPageToken;
} while (pageToken);
console.log('Boletins visíveis:', arqs.length);

/* planilhas de HH visíveis (exceto boletins e os relatórios de HHT de segurança) */
const hhs = []; pageToken = undefined;
do {
  const r = await drive.files.list({ q: "(name contains 'HH' or name contains 'Medição' or name contains 'MEDIÇÃO' or name contains 'Medicao' or name contains 'MEDICAO') and not name contains 'Boletim' and trashed = false and (mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' or mimeType = 'application/vnd.google-apps.spreadsheet')",
    pageSize: 1000, pageToken, fields: 'nextPageToken, files(id, name, mimeType, modifiedTime, size)', supportsAllDrives: true, includeItemsFromAllDrives: true });
  hhs.push(...(r.data.files || []).filter(f => !/\bHHT\b/i.test(f.name))); pageToken = r.data.nextPageToken;
} while (pageToken);
console.log('Planilhas de HH/medição visíveis:', hhs.length);
const estRef = db.doc('config/bm_import'); const est = (await estRef.get()).data() || {}; const feitos = REFAZER ? {} : (est.feitos || {});
const cont = { arquivos: arqs.length, lidos: 0, erros: 0, semPedido: 0, semComp: 0 };
let lote = db.batch(), n = 0; const flush = async () => { if (n) { if (!SIMULAR) await lote.commit(); lote = db.batch(); n = 0; } };
const T0 = Date.now(); let parou = false;
for (const f of arqs) {
  if (feitos[f.id] === f.modifiedTime) continue;
  if (Date.now() - T0 > 40 * 6e4) { parou = true; break; } // continua na próxima rodada
  if (cont.lidos && cont.lidos % 200 === 0) { await flush(); if (!SIMULAR) await estRef.set({ feitos, ultima: new Date().toISOString() }, { merge: true }); }
  try {
    let rows = [];
    if (f.mimeType === 'application/vnd.google-apps.spreadsheet') {
      const r = await drive.files.export({ fileId: f.id, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }, { responseType: 'arraybuffer' });
      const wb = await abrirPlanilha(r.data, { max: 5000, soPrimeira: true }); wb.worksheets[0].eachRow({ includeEmpty: true }, row => rows.push(row.values.slice(1)));
    } else {
      const r = await drive.files.get({ fileId: f.id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' });
      const wb = await abrirPlanilha(r.data, { max: 5000, soPrimeira: true }); wb.worksheets[0].eachRow({ includeEmpty: true }, row => rows.push(row.values.slice(1)));
    }
    const o = ler(rows, f.name);
    if (!o.pedido) cont.semPedido++; if (!o.comp) cont.semComp++;
    lote.set(db.doc('bm_import/' + f.id), Object.assign(o, { arquivo: f.name, link: 'https://drive.google.com/file/d/' + f.id + '/view', mod: f.modifiedTime,
      chave: chaveDe(f.name), rev: revDe(f.name), lidoEm: new Date().toISOString() }), { merge: true });
    if (++n >= 300) await flush();
    feitos[f.id] = f.modifiedTime; cont.lidos++;
  } catch (e) { cont.erros++; if (e.travou) { cont.travados = (cont.travados || 0) + 1; feitos[f.id] = f.modifiedTime; } } // o que trava só volta a ser lido se o arquivo mudar
}
await flush();
const contH = { arquivos: hhs.length, lidos: 0, erros: 0, semValor: 0 };
for (const f of hhs) {
  if (feitos[f.id] === f.modifiedTime) continue;
  if (Date.now() - T0 > 40 * 6e4) { parou = true; break; }
  if (contH.lidos && contH.lidos % 50 === 0) { await flush(); if (!SIMULAR) await estRef.set({ feitos, ultima: new Date().toISOString() }, { merge: true }); }
  try {
    const r = f.mimeType === 'application/vnd.google-apps.spreadsheet'
      ? await drive.files.export({ fileId: f.id, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }, { responseType: 'arraybuffer' })
      : await drive.files.get({ fileId: f.id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' });
    const wb = await abrirPlanilha(r.data, { max: 60000 });
    const o = lerHH(wb, f.name); if (!o.valor && !o.horas) contH.semValor++;
    lote.set(db.doc('hh_import/' + f.id), Object.assign(o, { arquivo: f.name, link: 'https://drive.google.com/file/d/' + f.id + '/view', mod: f.modifiedTime, rev: revDe(f.name), lidoEm: new Date().toISOString() }));
    if (++n >= 300) await flush(); feitos[f.id] = f.modifiedTime; contH.lidos++;
  } catch (e) { contH.erros++; feitos[f.id] = f.modifiedTime; }
}
await flush();
/* HH: a mais recente de cada mês (por contrato quando houver) */
const H = (await db.collection('hh_import').select('comp', 'contratos', 'mod', 'rev', 'atual', 'valor', 'horas').get()).docs.map(d => Object.assign({ id: d.id }, d.data()));
const gH = {}; H.filter(x => x.valor || x.horas).forEach(x => { const k = (x.comp || '?') + '|' + ((x.contratos || [])[0] || ''); (gH[k] = gH[k] || []).push(x); });
const visH = new Set(hhs.map(f => f.id));
for (const g of Object.values(gH)) { const top = g.filter(x => visH.has(x.id)).sort((a, b) => (b.rev - a.rev) || String(b.mod).localeCompare(String(a.mod)))[0];
  for (const x of g) { const at = !!top && x.id === top.id; if (x.atual !== at) { lote.update(db.doc('hh_import/' + x.id), { atual: at, versoes: g.length }); if (++n >= 300) await flush(); } } }
await flush();
console.log(`::notice title=Planilhas de HH::arquivos ${contH.arquivos} · lidos agora ${contH.lidos} · erros ${contH.erros} · sem horas/valor ${contH.semValor} · meses/contratos ${Object.keys(gH).length}`);

/* revisões: dentro da mesma chave, a atual é a de maior revisão (empate: a modificada por último) */
const todos = (await db.collection('bm_import').select('chave', 'rev', 'mod', 'atual').get()).docs.map(d => Object.assign({ id: d.id }, d.data()));
const grupos = {}; todos.forEach(x => (grupos[x.chave] = grupos[x.chave] || []).push(x));
let mudou = 0; const vis = new Set(arqs.map(f => f.id));
for (const g of Object.values(grupos)) {
  const vivos = g.filter(x => vis.has(x.id)); const top = vivos.sort((a, b) => (b.rev - a.rev) || String(b.mod).localeCompare(String(a.mod)))[0];
  for (const x of g) { const at = !!top && x.id === top.id; if (x.atual !== at) { lote.update(db.doc('bm_import/' + x.id), { atual: at, revisoes: g.length }); mudou++; if (++n >= 300) await flush(); } }
}
await flush();
if (!SIMULAR) await estRef.set({ feitos, ultima: new Date().toISOString(), cont: Object.assign(cont, { boletins: Object.keys(grupos).length }) }, { merge: true });
if (parou) console.log('Tempo esgotado: continua na próxima rodada.');
console.log(`::notice title=Boletins::arquivos ${cont.arquivos} · lidos agora ${cont.lidos} · erros ${cont.erros} · sem pedido ${cont.semPedido} · sem competencia ${cont.semComp} · boletins (sem repetir revisao) ${Object.keys(grupos).length} · marcacoes de revisao ${mudou}`);
