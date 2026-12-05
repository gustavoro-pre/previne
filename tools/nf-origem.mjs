// PREVINE · Junta, para conferência do faturamento: (1) todas as NFS-e emitidas (XML "Serviços - NF n.xml" no Drive),
// (2) os CSV "Acompanhamento dos Apontamentos" do portalRDO no Drive, resumidos por BM e por contrato/mês/grupo (sem nomes),
// (3) os boletins de medição já lidos (bm_import) e (4) os BROs achados nos e-mails (cache emails_l2_*).
// Grava um JSON em E-MAILS ZOHO/_RESULTADOS ("_dados_origem_nf.json"). Só lê; não grava nada no portal.
// Repositório público: o log mostra só contagens.
import admin from 'firebase-admin';
import { google } from 'googleapis';
import zlib from 'zlib';
import { Readable } from 'stream';

const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] });
const drive = google.drive({ version: 'v3', auth });
google.options({ timeout: 90000 });
const A = { supportsAllDrives: true, includeItemsFromAllDrives: true };
const dorme = ms => new Promise(r => setTimeout(r, ms));
async function tenta(fn, n = 6) { for (let i = 0; ; i++) { try { return await fn(); } catch (e) { const c = e.code || (e.response && e.response.status); if (i >= n || ![403, 429, 500, 502, 503].includes(+c)) throw e; await dorme(1000 * 2 ** i); } } }
async function lista(q) { const out = []; let pageToken; do { const r = await tenta(() => drive.files.list({ q, pageSize: 1000, pageToken, fields: 'nextPageToken, files(id, name, mimeType, modifiedTime, size, parents)', corpora: 'allDrives', ...A })); out.push(...(r.data.files || [])); pageToken = r.data.nextPageToken; } while (pageToken); return out; }
async function baixa(id) { const r = await tenta(() => drive.files.get({ fileId: id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' })); return Buffer.from(r.data); }
async function lerCache(nome) { const m = (await db.collection('cache').doc(nome).get()).data(); if (!m || !m.partes) return null; const bufs = [];
  for (let k = 0; k < m.partes; k++) bufs.push(Buffer.from((await db.collection('cache').doc(nome + '_' + k).get()).data().d)); return JSON.parse(zlib.gunzipSync(Buffer.concat(bufs)).toString()); }
const tag = (x, t) => { const m = x.match(new RegExp('<(?:\\w+:)?' + t + '\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?' + t + '>')); return m ? m[1].trim() : ''; };
const bloco = (x, t) => tag(x, t);

// ---------- 1. NFS-e ----------
const xmls = (await lista("name contains 'NF' and name contains '.xml' and trashed = false")).filter(f => /Servi[cç]os - NF \d+\.xml$/i.test(f.name));
const NF = {}; let lidos = 0, falhas = 0;
for (const f of xmls) {
  const n = +f.name.match(/NF (\d+)\.xml$/i)[1]; if (NF[n]) continue;
  try {
    const x = (await baixa(f.id)).toString('utf8'); lidos++;
    if (/<InfNfse/.test(x)) { // padrão ABRASF (notas até jan/2026)
      const tm = bloco(x, 'Tomador');
      NF[n] = { n, emi: tag(x, 'DataEmissao').slice(0, 10), comp: tag(x, 'Competencia').slice(0, 10), vServ: +tag(x, 'ValorServicos') || 0, vLiq: +tag(x, 'ValorLiquidoNfse') || 0,
        ret: 0, cnpj: tag(tm, 'Cnpj'), toma: tag(tm, 'RazaoSocial'), desc: tag(x, 'Discriminacao').replace(/\r/g, ''), loc: '', cStat: /NfseCancelamento|<tsStatusNfse>2/.test(x) ? 'CANCELADA' : '100', arq: f.id, fmt: 'abrasf' };
      NF[n].ret = +(NF[n].vServ - NF[n].vLiq).toFixed(2); continue;
    }
    const toma = bloco(x, 'toma');
    NF[n] = { n: +(tag(x, 'nNFSe') || n), emi: (tag(x, 'dhEmi') || tag(x, 'dhProc')).slice(0, 10), comp: tag(x, 'dCompet'), vServ: +tag(x, 'vServ') || 0, vLiq: +tag(x, 'vLiq') || 0,
      ret: +tag(x, 'vTotalRet') || 0, cnpj: tag(toma, 'CNPJ'), toma: tag(toma, 'xNome'), desc: tag(x, 'xDescServ').replace(/&#xD;|\r/g, ''), loc: tag(x, 'xLocPrestacao') || tag(x, 'xLocEmi'), cStat: tag(x, 'cStat'), arq: f.id };
  } catch (e) { falhas++; }
}
console.log('NFS-e: arquivos', xmls.length, '· notas', Object.keys(NF).length, '· falhas', falhas);

// ---------- 2. portalRDO ----------
const csvs = (await lista("name contains 'Acompanhamento' and trashed = false")).filter(f => /\.(csv|txt)$/i.test(f.name) && /apontamentos/i.test(f.name));
const visto = new Set(); const BM = {}; const GM = {}; const RDO = {};
const num = v => { const t = String(v ?? '').trim(); if (!t) return 0; return +(/,/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t) || 0; };
for (const f of csvs) {
  let t = (await baixa(f.id)).toString('utf8'); if (t.includes('�')) t = (await baixa(f.id)).toString('latin1');
  const L = t.replace(/^﻿/, '').split(/\r?\n/);
  const h = L[0].split(';').map(s => s.replace(/"/g, '').trim()); const ix = k => h.indexOf(k);
  const iS = ix('Status'), iD = ix('Data'), iPN = ix('PN'), iDoc = ix('N° Documento'), iIt = ix('N° Item'), iBM = ix('BM'), iC = ix('N° Contrato'), iCT = ix('Centro de Trabalho'), iG = ix('Grupo de Planejamento'), iHi = ix('Hora Início'), iV = ix('Total $'), iTT = ix('Trab.Total'), iRDO = ix('RDO');
  if (iS < 0 || iV < 0) continue;
  for (const ln of L.slice(1)) {
    const c = ln.split(';').map(s => s.replace(/^"|"$/g, '').trim()); if (!c[iS]) continue;
    const k = [c[iD], c[iPN], c[iDoc], c[iIt], c[iHi]].join('|'); if (visto.has(k)) continue; visto.add(k);
    const [dd, mm, yy] = c[iD].split('/'); const mes = `${yy}-${mm}`; const v = num(c[iV]); const st = c[iS]; const ctr = c[iC]; const g = c[iG] || '-';
    const bm = c[iBM] && c[iBM] !== '-' ? c[iBM] : '';
    if (bm) { const o = BM[bm] = BM[bm] || { bm, contrato: ctr, ct: c[iCT], v: 0, rep: 0, meses: {}, grupos: {}, status: {}, rdo: {} };
      if (st === 'Apontamento Reprovado') o.rep += v; else { o.v += v; o.meses[mes] = (o.meses[mes] || 0) + v; o.grupos[g] = (o.grupos[g] || 0) + v; }
      o.status[st] = (o.status[st] || 0) + 1; if (c[iRDO]) o.rdo[c[iRDO]] = 1; }
    if (c[iRDO]) { const r = RDO[c[iRDO]] = RDO[c[iRDO]] || { rdo: c[iRDO], bm, contrato: ctr, v: 0, rep: 0, meses: {}, grupos: {}, status: {}, ini: c[iD], fim: c[iD], n: 0 };
      if (bm && !r.bm) r.bm = bm; r.n++; if (st === 'Apontamento Reprovado') r.rep += v; else { r.v += v; r.meses[mes] = (r.meses[mes] || 0) + v; r.grupos[g] = (r.grupos[g] || 0) + v; }
      r.status[st] = (r.status[st] || 0) + 1; const di = `${yy}${mm}${dd}`; if (!r._i || di < r._i) { r._i = di; r.ini = c[iD]; } if (!r._f || di > r._f) { r._f = di; r.fim = c[iD]; } }
    const kg = [ctr, c[iCT], mes, g].join('|'); const o = GM[kg] = GM[kg] || { contrato: ctr, ct: c[iCT], mes, g, v: 0, min: 0, pd: {}, st: {} };
    o.st[st] = (o.st[st] || 0) + v; if (st !== 'Apontamento Reprovado') { o.v += v; o.min += num(c[iTT]); o.pd[c[iPN] + c[iD]] = 1; }
  }
}
for (const o of Object.values(BM)) { o.v = +o.v.toFixed(2); o.rdo = Object.keys(o.rdo).length; }
for (const o of Object.values(RDO)) { o.v = +o.v.toFixed(2); o.rep = +o.rep.toFixed(2); delete o._i; delete o._f; }
for (const o of Object.values(GM)) { o.pd = Object.keys(o.pd).length; o.v = +o.v.toFixed(2); }
console.log('portalRDO: arquivos', csvs.length, '· linhas', visto.size, '· BMs', Object.keys(BM).length);

// ---------- 3. boletins ----------
const BOL = []; (await db.collection('bm_import').get()).forEach(d => { const b = d.data(); BOL.push({ id: d.id, nome: b.nome || b.arquivo || '', comp: b.comp, pedido: b.pedido, centro: b.centro, escopo: (b.escopo || '').slice(0, 150), total: b.total, atual: b.atual, tipo: b.tipo, ordens: (b.ordens || []).map(o => o.area + ':' + o.valor).slice(0, 12), meses: b.meses }); });
console.log('Boletins:', BOL.length);

// ---------- 4. BROs ----------
const est = (await db.doc('config/emails_estado').get()).data() || {};
const BRO = []; for (const z of est.zips || []) { const c = await lerCache('emails_l2_' + z.id); if (c) BRO.push(...c.bro); }
console.log('BROs (citações):', BRO.length);

const out = JSON.stringify({ em: new Date().toISOString(), NF: Object.values(NF), BM: Object.values(BM), RDO: Object.values(RDO), GM: Object.values(GM), BOL, BRO, csvs: csvs.map(f => f.name + ' ' + f.modifiedTime) });
const P = est.pastasAnexos || {}; const NOME = '_dados_origem_nf.json.gz';
const ex = (await lista(`'${P._RES}' in parents and name = '${NOME}' and trashed = false`))[0];
const media = { mimeType: 'application/gzip', body: Readable.from(zlib.gzipSync(Buffer.from(out))) };
if (ex) await tenta(() => drive.files.update({ fileId: ex.id, media, supportsAllDrives: true })); else await tenta(() => drive.files.create({ requestBody: { name: NOME, parents: [P._RES] }, media, supportsAllDrives: true }));
console.log('::notice title=Origem das NF::notas ' + Object.keys(NF).length + ' · BMs ' + Object.keys(BM).length + ' · boletins ' + BOL.length + ' · BROs ' + BRO.length);
