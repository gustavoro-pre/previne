// PREVINE · Busca no índice dos e-mails exportados do Zoho (cache/emails) e grava o resultado em _RESULTADOS/_busca_emails.json.gz.
// BUSCA = expressão regular (sem acento, maiúsculas) aplicada a de/para/cc/assunto/anexos/texto; DE e ATE = datas (AAAA-MM-DD).
// Só lê. Repositório público: o log mostra só a contagem.
import admin from 'firebase-admin';
import { google } from 'googleapis';
import zlib from 'zlib';
import { Readable } from 'stream';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] });
const drive = google.drive({ version: 'v3', auth });
async function lerCache(nome) { const m = (await db.collection('cache').doc(nome).get()).data(); if (!m || !m.partes) return null; const bufs = [];
  for (let k = 0; k < m.partes; k++) bufs.push(Buffer.from((await db.collection('cache').doc(nome + '_' + k).get()).data().d)); return JSON.parse(zlib.gunzipSync(Buffer.concat(bufs)).toString()); }
const norm = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
const RX = new RegExp(process.env.BUSCA || '.', 'i'); const DE = process.env.DE || '0000', ATE = process.env.ATE || '9999';
const todos = (await lerCache('emails')) || [];
const achados = todos.filter(m => (m.d || '') >= DE && (m.d || '').slice(0, 10) <= ATE && RX.test(norm([m.de, m.deN, (m.para || []).join(' '), (m.cc || []).join(' '), m.as, JSON.stringify(m.anx || []), m.tx].join(' '))));
console.log('E-mails no índice:', todos.length, '· achados:', achados.length);
const est = (await db.doc('config/emails_estado').get()).data() || {}; const P = est.pastasAnexos || {};
const NOME = '_busca_emails.json.gz';
const ex = (await drive.files.list({ q: `'${P._RES}' in parents and name = '${NOME}' and trashed = false`, fields: 'files(id)', supportsAllDrives: true, includeItemsFromAllDrives: true })).data.files[0];
const media = { mimeType: 'application/gzip', body: Readable.from(zlib.gzipSync(Buffer.from(JSON.stringify(achados)))) };
if (ex) await drive.files.update({ fileId: ex.id, media, supportsAllDrives: true }); else await drive.files.create({ requestBody: { name: NOME, parents: [P._RES] }, media, supportsAllDrives: true });
