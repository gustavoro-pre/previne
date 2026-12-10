// Diagnóstico (só leitura): por que a ficha sai sem foto. Log sem nomes (repositório público).
import admin from 'firebase-admin'; import { google } from 'googleapis';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] }) });
const nk = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
const ALVOS = (process.env.ALVOS || '').split(';').map(nk).filter(Boolean);
const A = (await db.collection('admissoes').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const T = (await drive.files.list({ q: `'${process.env.PASTA}' in parents and trashed=false and name contains 'FOTO__'`, fields: 'files(id,name)', supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'allDrives', pageSize: 500 })).data.files;
ALVOS.forEach((alvo, i) => { const t = alvo.split(' ');
  const as = A.filter(a => t.every(w => nk(a.nome).split(' ').includes(w)));
  console.log(`ALVO ${i + 1}: admissões ${as.length}; arquivos FOTO__ no Drive ${T.filter(f => t.every(w => nk(f.name.replace(/^FOTO__/i, '')).split(' ').includes(w))).length}`);
  as.forEach((a, j) => { const docs = (a.cand || {}).docs || {}; const ft = docs.foto || [];
    console.log(`  adm ${j + 1}: status=${a.status} criada=${String(a.criadoEm || a.criada || '').slice(0, 10)} admissao=${a.dataAdmissao || (a.reg || {}).dataAdmissao || ''} candStatus=${(a.cand || {}).status || ''} foto=${ft.length} ${ft.map(f => `[q=${f.q} partes=${f.partes} tipo=${f.tipo} por=${f.por || 'candidato'}]`).join(' ')} docs=${Object.keys(docs).filter(k => (docs[k] || []).length).join(',')} funcId=${a.funcionarioId ? 'sim' : 'não'}`); });
});
for (const [i, alvo] of ALVOS.entries()) { const t = alvo.split(' '); for (const a of A.filter(a => t.every(w => nk(a.nome).split(' ').includes(w)))) {
  const ft = (((a.cand || {}).docs || {}).foto || [])[0]; if (ft) { let n = 0; for (let p = 0; p < (ft.partes || 1); p++) n += (await db.doc(`admissoes/${a.id}/p/foto_${ft.v}_${p}`).get()).exists ? 1 : 0; console.log(`ALVO ${i + 1}: partes da foto encontradas ${n}/${ft.partes || 1}`); }
  const fs = (await db.collection('funcionarios').where('admissaoId', '==', a.id).get()).docs; for (const f of fs) { const c = (await db.doc('cart/' + f.id).get()).data() || {}; console.log(`ALVO ${i + 1}: funcionário ligado, carteirinha com foto=${!!c.foto} origem=${c.fotoOrigem || ''}`); } } }
