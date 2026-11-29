// PREVINE · Importa os CSV "Acompanhamento dos Apontamentos" do portalRDO que estiverem no Drive (qualquer pasta compartilhada com a conta de serviço)
// para a Medição (med_mes/{AAAA-MM}_{PN}.dias.{DD}.med). Mesma leitura da tela (alocacao/med.js: MEDC.medicao), juntando todos os arquivos.
// Só lê o Drive; roda quando aparece arquivo novo ou alterado. Log só com contagens (repositório público).
import admin from 'firebase-admin';
import { google } from 'googleapis';
import fs from 'node:fs';

const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore(); db.settings({ ignoreUndefinedProperties: true });
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] });
const drive = google.drive({ version: 'v3', auth });
const REFAZER = process.env.REFAZER === 'sim';
const src = fs.readFileSync(new URL('../alocacao/med.js', import.meta.url), 'utf8');
const i = src.indexOf('const MEDC'); const j = src.indexOf('})();', i) + 5;
const MEDC = new Function(src.slice(i, j) + '\nreturn MEDC;')();

const arqs = []; let pageToken;
do {
  const r = await drive.files.list({ q: "name contains 'Acompanhamento' and name contains 'Apontamentos' and trashed = false", pageSize: 1000, pageToken,
    fields: 'nextPageToken, files(id, name, mimeType, modifiedTime, size)', supportsAllDrives: true, includeItemsFromAllDrives: true });
  arqs.push(...(r.data.files || []).filter(f => /\.(csv|txt)$/i.test(f.name))); pageToken = r.data.nextPageToken;
} while (pageToken);
const estRef = db.doc('config/medicao_imp'); const est = (await estRef.get()).data() || {}; const feitos = REFAZER ? {} : (est.feitos || {});
const novos = arqs.filter(f => feitos[f.id] !== f.modifiedTime);
console.log('Arquivos do portalRDO no Drive:', arqs.length, '· novos/alterados:', novos.length);
if (!novos.length) process.exit(0);

// junta todos os arquivos (siderurgia e trefilaria juntos, como na tela); repetidos são ignorados pelo MEDC
let todas = [];
for (const f of arqs) {
  const r = await drive.files.get({ fileId: f.id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' });
  const L = MEDC.csv(MEDC.decodificar(new Uint8Array(r.data)));
  if (todas.length) { const hi = L.findIndex(x => x.some(c => MEDC.nk(c) === 'STATUS')); todas = todas.concat(L.slice(hi + 1)); } else todas = L;
}
const R = MEDC.medicao(todas); const P = R.pessoas;
const mapaDoc = await db.doc('med_cfg/pn').get(); const MAPA = mapaDoc.exists ? (mapaDoc.data().map || {}) : {};
const porDoc = {}; let pd = 0;
for (const [pn, p] of Object.entries(P)) for (const [d, v] of Object.entries(p.dias)) {
  const mes = d.slice(0, 7), dd = d.slice(8, 10), id = mes + '_' + pn;
  const o = porDoc[id] = porDoc[id] || { mes, pn, nome: p.nome || '', dias: {} };
  if (MAPA[pn]) o.fid = MAPA[pn]; o.dias[dd] = { med: v }; pd++;
}
const agora = new Date().toISOString(); const ops = Object.entries(porDoc);
for (const [, o] of ops) { o.atualizadoEm = agora; o.imp_med = { em: agora, por: 'Drive (automático)' }; }
for (let k = 0; k < ops.length; k += 400) { const b = db.batch(); ops.slice(k, k + 400).forEach(([id, o]) => b.set(db.doc('med_mes/' + id), o, { merge: true })); await b.commit(); }
arqs.forEach(f => feitos[f.id] = f.modifiedTime);
const meses = [...new Set(Object.values(porDoc).map(o => o.mes))].sort();
await estRef.set({ feitos, ultima: agora, cont: { arquivos: arqs.length, linhas: R.linhas, pessoaDia: pd, docs: ops.length, meses } }, { merge: true });
console.log(`::notice title=Medição portalRDO::arquivos ${arqs.length} · lançamentos ${R.linhas} · pessoa-dia ${pd} · documentos ${ops.length} · meses ${meses[0]} a ${meses[meses.length - 1]}`);
