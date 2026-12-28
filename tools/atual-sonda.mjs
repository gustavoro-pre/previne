// Sonda só de leitura: a conta de serviço enxerga as roletas novas do Drive? Que formato têm? (só contagens e datas)
import admin from 'firebase-admin'; import { google } from 'googleapis';
const sa = JSON.parse(process.env.FIREBASE_SA); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] });
const drive = google.drive({ version: 'v3', auth }); google.options({ timeout: 60000 }); const p = (...a) => console.log('[s]', ...a);
const L = async (q, o) => (await drive.files.list(Object.assign({ q, pageSize: 200, fields: 'files(id,name,mimeType,modifiedTime,createdTime,size,parents,driveId)', supportsAllDrives: true, includeItemsFromAllDrives: true }, o))).data.files || [];
if (process.env.PARTE === 'roleta') {
  const A = await L("(name contains 'roleta' or name contains 'previne') and createdTime > '2026-12-04T12:00:00' and trashed = false"); p('novas visiveis', A.length);
  const PT = [...new Set(A.flatMap(f => f.parents || []))]; for (const f of A) p(f.createdTime, f.modifiedTime, (f.name.match(/\.\w+$/) || ['-'])[0], f.size, f.driveId ? 'compartilhado' : 'antigo', 'pasta', PT.indexOf((f.parents || [])[0]), /roleta/i.test(f.name) ? 'nome roleta' : 'nome previne');
  for (const id of ['1_RUvrnTkI-d3sN-mntKdZ3hXz45UoUY-', '1Pnzvk8ngKP0Omek4bpvPGLAuLdMB8VO_']) try { const r = await drive.files.get({ fileId: id, fields: 'mimeType,size,modifiedTime', supportsAllDrives: true }); p('direto ok', r.data.mimeType, r.data.size || '', r.data.modifiedTime); } catch (e) { p('direto erro', e.code); }
  try { const r = await L("'1Pnzvk8ngKP0Omek4bpvPGLAuLdMB8VO_' in parents and trashed = false"); p('pasta do RH', r.length, JSON.stringify(r.map(f => [f.createdTime.slice(0, 10), (f.name.match(/\.\w+$/) || [f.mimeType.slice(-6)])[0], f.size]).sort().slice(-12))); } catch (e) { p('pasta erro', e.code); }
  try { const r = await L("'1Pnzvk8ngKP0Omek4bpvPGLAuLdMB8VO_' in parents and trashed = false"); } catch (e) {}
  try { const r = await drive.files.get({ fileId: '1_RUvrnTkI-d3sN-mntKdZ3hXz45UoUY-', alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' }); const t = Buffer.from(r.data).toString('latin1'); const li = t.split(/\r?\n/); p('slk linhas', li.length, 'tipos', JSON.stringify(li.slice(0, 200000).reduce((a, x) => (a[x.slice(0, 2)] = (a[x.slice(0, 2)] || 0) + 1, a), {})));
    // forma das células da 1ª e 2ª linha, com letras e números trocados
    li.filter(x => /^C;/.test(x)).slice(0, 60).forEach(x => p('cel', x.slice(0, 90).replace(/[0-9]/g, '9').replace(/K"([^"]*)"/, (m, a) => 'K"' + (/^[A-Za-zÀ-ú ()\/.]+$/.test(a) && a.length < 26 && li.indexOf(x) < li.findIndex(y => /;Y2[;\r]?/.test(y) || /;Y2$/.test(y)) ? a : a.replace(/[A-Za-zÀ-ú]/g, 'a')) + '"')));
    li.filter(x => /^P;/.test(x)).slice(0, 6).forEach(x => p('fmt', x.slice(0, 60))); } catch (e) { p('baixar erro', e.code || e.message); }
}
process.exit(0);
