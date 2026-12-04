// PREVINE · Importa as roletas da ArcelorMittal direto do Drive (pasta "ROLETA - ARCELOR") para a Medição (med_mes/{AAAA-MM}_{PN}.dias.{DD}.rol).
// Mesma regra da tela (alocacao/med.js: MEDC.roleta), inclusive as saídas da usina para a lista de descontos do RH.
// Só lê o Drive. Cada arquivo é lido uma vez (config/roleta_imp guarda id + data de modificação).
// O repositório é público: o log mostra só contagens.
import admin from 'firebase-admin';
import { google } from 'googleapis';
import ExcelJS from 'exceljs';
import fs from 'node:fs';

const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore(); db.settings({ ignoreUndefinedProperties: true });
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] });
const drive = google.drive({ version: 'v3', auth });
const PASTA = process.env.PASTA || '14oxwsXYKm4qabkHuFI4XxqbsipnswhCp';
const REFAZER = process.env.REFAZER === 'sim';

// núcleo da tela (sem DOM)
const src = fs.readFileSync(new URL('../alocacao/med.js', import.meta.url), 'utf8');
const i = src.indexOf('const MEDC'); const j = src.indexOf('})();', i) + 5;
// roda no mesmo contexto do Node (datas do ExcelJS precisam passar no 'instanceof Date')
const MEDC = new Function(src.slice(i, j) + '\nreturn MEDC;')();

async function filhos(id) {
  const out = []; let pageToken;
  do {
    const r = await drive.files.list({ q: `'${id}' in parents and trashed = false`, pageSize: 1000, pageToken,
      fields: 'nextPageToken, files(id, name, mimeType, modifiedTime, size)', supportsAllDrives: true, includeItemsFromAllDrives: true });
    out.push(...(r.data.files || [])); pageToken = r.data.nextPageToken;
  } while (pageToken);
  return out;
}
async function todos(id, acc = []) {
  for (const f of await filhos(id)) {
    if (f.mimeType === 'application/vnd.google-apps.folder') await todos(f.id, acc);
    else if (/\.(xlsx|xls|csv)$/i.test(f.name) || f.mimeType === 'application/vnd.google-apps.spreadsheet') acc.push(f);
  }
  return acc;
}
async function linhas(f) {
  if (f.mimeType === 'application/vnd.google-apps.spreadsheet') {
    const r = await drive.files.export({ fileId: f.id, mimeType: 'text/csv' }, { responseType: 'arraybuffer' });
    return MEDC.csv(MEDC.decodificar(new Uint8Array(r.data)));
  }
  const r = await drive.files.get({ fileId: f.id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' });
  const buf = Buffer.from(r.data);
  if (/\.csv$/i.test(f.name)) return MEDC.csv(MEDC.decodificar(new Uint8Array(buf)));
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf); const out = [];
  for (const ws of wb.worksheets) ws.eachRow({ includeEmpty: false }, row => out.push(row.values.slice(1).map(c => c && typeof c === 'object' && !(c instanceof Date)
    ? (c.result !== undefined ? c.result : c.text !== undefined ? c.text : (c.richText ? c.richText.map(x => x.text).join('') : '')) : c)));
  return out;
}

const cfgDoc = await db.doc('med_cfg/geral').get(); const cfg = Object.assign({ almocoMin: 60, almIni: '11:00', almFim: '14:00', tolAlm: 60, tolFora: 15 }, cfgDoc.exists ? cfgDoc.data() : {});
const minDe = t => { const m = String(t || '').match(/(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
const R = { almIni: minDe(cfg.almIni) ?? 660, almFim: minDe(cfg.almFim) ?? 840, tolAlm: +cfg.tolAlm, tolFora: +cfg.tolFora };
const mapaDoc = await db.doc('med_cfg/pn').get(); const MAPA = mapaDoc.exists ? (mapaDoc.data().map || {}) : {};
const estRef = db.doc('config/roleta_imp'); const est = (await estRef.get()).data() || {}; const feitos = REFAZER ? {} : (est.feitos || {});

const arqs = await todos(PASTA);
// roletas achadas pelo inventário em qualquer outra pasta (ex.: arquivos vindos do PC)
try {
  const q = await db.collection('drive_inv').where('tipo', '==', 'ROLETA').select('arquivo', 'mime', 'mod').get();
  const ja = new Set(arqs.map(f => f.id));
  q.forEach(d => { const o = d.data(); if (!ja.has(d.id) && /\.(xlsx|xls|csv)$/i.test(o.arquivo || '')) arqs.push({ id: d.id, name: o.arquivo, mimeType: o.mime, modifiedTime: o.mod }); });
} catch (e) {}
console.log('Arquivos de roleta na pasta:', arqs.length);
const novos = arqs.filter(f => feitos[f.id] !== f.modifiedTime);
const cont = { arquivos: arqs.length, novos: novos.length, semCabecalho: 0, erros: 0, pessoasDia: 0, docs: 0, comDesconto: 0 };
const existCache = {};
for (const f of novos) {
  let L; try { L = await linhas(f); } catch (e) { cont.erros++; continue; }
  let r; try { r = MEDC.roleta(L, +cfg.almocoMin || 0, R); } catch (e) { cont.semCabecalho++; feitos[f.id] = f.modifiedTime; continue; }
  const P = r.pessoas; const datas = Object.values(P).flatMap(p => Object.keys(p.dias)); if (!datas.length) { feitos[f.id] = f.modifiedTime; continue; }
  const ini = datas.reduce((a, b) => a < b ? a : b), fim = datas.reduce((a, b) => a > b ? a : b);
  const meses = [...new Set(datas.map(d => d.slice(0, 7)))];
  for (const mes of meses) if (!existCache[mes]) { existCache[mes] = {}; (await db.collection('med_mes').where('mes', '==', mes).get()).docs.forEach(d => existCache[mes][d.id] = d.data()); }
  const porDoc = {};
  for (const [pn, p] of Object.entries(P)) for (const [d, v] of Object.entries(p.dias)) {
    const mes = d.slice(0, 7), dd = d.slice(8, 10), id = mes + '_' + pn;
    const o = porDoc[id] = porDoc[id] || { mes, pn, nome: p.nome || '', dias: {} };
    if (MAPA[pn] && !(existCache[mes][id] || {}).fid) o.fid = MAPA[pn];
    o.dias[dd] = { rol: v }; cont.pessoasDia++; if (v.desc) cont.comDesconto++;
  }
  // dias do período deste arquivo que tinham roleta e não vieram: limpa (igual à tela)
  for (const mes of meses) for (const [id, e] of Object.entries(existCache[mes])) for (const dd of Object.keys(e.dias || {})) {
    const d = e.mes + '-' + dd; if (d < ini || d > fim || !(e.dias[dd] || {}).rol) continue;
    if (!(e.pn in P)) continue; // outra unidade/arquivo: não mexe em quem não está neste arquivo
    const o = porDoc[id] = porDoc[id] || { mes: e.mes, pn: e.pn, dias: {} }; if (!o.dias[dd]) o.dias[dd] = { rol: null };
  }
  const agora = new Date().toISOString(); const ops = Object.entries(porDoc);
  for (const [, o] of ops) { o.atualizadoEm = agora; o.imp_rol = { em: agora, por: 'Drive (automático)', ini, fim }; }
  for (let k = 0; k < ops.length; k += 400) { const b = db.batch(); ops.slice(k, k + 400).forEach(([id, o]) => b.set(db.doc('med_mes/' + id), o, { merge: true })); await b.commit(); }
  cont.docs += ops.length; feitos[f.id] = f.modifiedTime;
  await estRef.set({ feitos, ultima: agora }, { merge: true });
}
await estRef.set({ feitos, ultima: new Date().toISOString(), cont }, { merge: true });
console.log(`::notice title=Roletas do Drive::arquivos ${cont.arquivos} · lidos agora ${cont.novos} · sem cabecalho de roleta ${cont.semCabecalho} · erros ${cont.erros} · pessoa-dia ${cont.pessoasDia} · com desconto ${cont.comDesconto} · documentos gravados ${cont.docs}`);
