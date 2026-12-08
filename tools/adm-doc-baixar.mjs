// Baixa um documento do candidato (slot) da admissão e grava na pasta restrita do Drive compartilhado. ADM=id da admissão, SLOT=ctps|rg|... Log só com contagens.
import admin from 'firebase-admin'; import { google } from 'googleapis'; import { Readable } from 'stream';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
const PASTA = '1_u-ypWWywjQ7UBkmV_442MC4GWSBoZHB', ADM = process.env.ADM, SLOT = process.env.SLOT || 'ctps';
const a = (await db.doc('admissoes/' + ADM).get()).data(); const L = ((a.cand || {}).docs || {})[SLOT] || [];
console.log('arquivos no slot:', L.length); let n = 0;
for (const arq of L) {
  let b64 = ''; for (let i = 0; i < arq.partes; i++) { const p = await db.doc(`admissoes/${ADM}/p/${SLOT}_${arq.v}_${i}`).get(); if (!p.exists) throw new Error('parte ausente'); b64 += p.data().d; }
  const buf = Buffer.from(b64, 'base64'); const ext = /pdf/.test(arq.tipo) ? 'pdf' : /png/.test(arq.tipo) ? 'png' : 'jpg'; n++;
  const nm = `DOWNLOAD_${ADM}__${SLOT}_${n}.${ext}`;
  const r = await drive.files.create({ requestBody: { name: nm, parents: [PASTA] }, media: { mimeType: arq.tipo, body: Readable.from(buf) }, fields: 'id', supportsAllDrives: true });
  console.log('gravado', nm, buf.length, 'bytes', r.data.id);
}
