// PREVINE · Copia TODAS as roletas (drive_inv tipo ROLETA) para a pasta ROLETA - ARCELOR do Drive compartilhado. Não apaga origens.
// Confere por nome + md5 (não duplica). O log mostra só contagens.
import admin from 'firebase-admin';
import { google } from 'googleapis';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] });
const drive = google.drive({ version: 'v3', auth });
const DEST = process.env.DEST || '14oxwsXYKm4qabkHuFI4XxqbsipnswhCp';
const A = { supportsAllDrives: true, includeItemsFromAllDrives: true };
const ex = {}; let pt;
do { const r = await drive.files.list({ q: `'${DEST}' in parents and trashed = false`, pageSize: 1000, pageToken: pt, fields: 'nextPageToken, files(id,name,md5Checksum)', ...A });
  (r.data.files || []).forEach(f => { (ex[f.name] = ex[f.name] || []).push(f.md5Checksum || ''); }); pt = r.data.nextPageToken; } while (pt);
const q = await db.collection('drive_inv').where('tipo', '==', 'ROLETA').select('arquivo').get();
const c = { total: q.size, copiados: 0, jaTinha: 0, erros: 0, conferidos: 0, divergentes: 0 };
for (const d of q.docs) {
  try {
    const o = (await drive.files.get({ fileId: d.id, fields: 'name,md5Checksum,trashed', supportsAllDrives: true })).data; if (o.trashed) continue;
    let nome = o.name;
    if ((ex[nome] || []).includes(o.md5Checksum || '')) { c.jaTinha++; c.conferidos++; continue; }
    if (ex[nome]) nome = nome.replace(/(\.[^.]+)$/, ' (' + d.id.slice(0, 6) + ')$1');
    const n = (await drive.files.copy({ fileId: d.id, requestBody: { name: nome, parents: [DEST] }, fields: 'id,md5Checksum', supportsAllDrives: true })).data;
    c.copiados++; if (n.md5Checksum === o.md5Checksum) c.conferidos++; else c.divergentes++;
    (ex[nome] = ex[nome] || []).push(n.md5Checksum || '');
  } catch (e) { c.erros++; }
}
console.log('ROLETAS', JSON.stringify(c));
await db.doc('config/roleta_copia').set({ em: new Date().toISOString(), ...c });
