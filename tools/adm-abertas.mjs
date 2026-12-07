// Lista (restrita, no Drive compartilhado) das admissões em aberto: nome, função, datas, matrícula, etapas e se já chegou algo da contabilidade. Log só com contagens.
import admin from 'firebase-admin'; import { google } from 'googleapis';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
const str = v => v == null ? '' : String(v);
const A = (await db.collection('admissoes').where('status', '==', 'aberto').get()).docs;
const L = [];
for (const d of A) { const a = d.data(); const docs = await d.ref.collection('d').get(); const ct = docs.docs.map(x => x.data()).filter(x => /contab|^ct/i.test(str(x.origem) + str(x.tipo) + x.id)).length;
  const et = {}; Object.entries(a.etapas || {}).forEach(([k, v]) => { et[k] = (v && typeof v === 'object') ? (v.ok ? 'ok' : (v.st || v.status || 'pend')) : v; });
  L.push({ id: d.id, nome: a.nome, funcao: a.funcao, unidade: a.unidade, abertoEm: str(a.abertoEm).slice(0, 10), admissao: a.dataAdmissao || a.admissao || a.dataInicio || '', matricula: a.matricula || '', email: a.email || (a.cand || {}).email || '', etapas: et, envioContab: a.envioContab || a.contab || null, docsDaContab: ct, camposTop: Object.keys(a).filter(k => !['cand', 'textos', 'assinar', 'etapas'].includes(k)).join(',') }); }
const nm = 'Admissões em aberto (restrito).json', pa = '0ACuRCZbhwVvDUk9PVA'; const media = { mimeType: 'application/json', body: JSON.stringify({ geradoEm: new Date().toISOString(), total: L.length, lista: L }, null, 1) };
const ex = (await drive.files.list({ q: `name='${nm}' and '${pa}' in parents and trashed=false`, fields: 'files(id)', supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'allDrives' })).data.files;
if (ex.length) await drive.files.update({ fileId: ex[0].id, media, supportsAllDrives: true }); else await drive.files.create({ requestBody: { name: nm, parents: [pa] }, media, supportsAllDrives: true });
console.log('Admissões em aberto gravadas (restrito):', L.length);
