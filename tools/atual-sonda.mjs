// Sonda só de leitura: por que 4 roletas e os boletins não entram (só contagens, tempos e tipo de erro).
import admin from 'firebase-admin'; import { google } from 'googleapis'; import ExcelJS from 'exceljs';
const sa = JSON.parse(process.env.FIREBASE_SA); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] });
const drive = google.drive({ version: 'v3', auth }); google.options({ timeout: 60000 });
const lista = async (q) => { const out = []; let pageToken; do { const r = await drive.files.list({ q, pageSize: 1000, pageToken, fields: 'nextPageToken, files(id, name, mimeType, modifiedTime, size)', supportsAllDrives: true, includeItemsFromAllDrives: true }); out.push(...(r.data.files || [])); pageToken = r.data.nextPageToken; } while (pageToken); return out; };
const limite = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('tempo')), ms))]);
const p = (...a) => console.log('[s]', ...a);
if (process.env.PARTE === 'roleta') {
  const feitos = ((await db.doc('config/roleta_imp').get()).data() || {}).feitos || {}; const L = [];
  const anda = async id => { for (const f of await lista(`'${id}' in parents and trashed = false`)) f.mimeType.endsWith('.folder') ? await anda(f.id) : L.push(f); }; await anda('14oxwsXYKm4qabkHuFI4XxqbsipnswhCp');
  p('pasta', L.length, 'tipos', JSON.stringify(L.reduce((a, f) => (a[(f.name.match(/\.\w+$/) || [f.mimeType])[0]] = (a[(f.name.match(/\.\w+$/) || [f.mimeType])[0]] || 0) + 1, a), {})), 'mais novo', L.map(f => f.modifiedTime).sort().pop());
  const di = (await db.collection('drive_inv').where('tipo', '==', 'ROLETA').select('arquivo', 'mime', 'mod').get()).docs.map(d => ({ id: d.id, name: d.data().arquivo || '', mimeType: d.data().mime, modifiedTime: d.data().mod, inv: 1 }));
  const ids = new Set(L.map(f => f.id)); const T = L.concat(di.filter(f => !ids.has(f.id))).filter(f => /\.(xlsx|xls|csv)$/i.test(f.name) && feitos[f.id] !== f.modifiedTime); p('por ler', T.length);
  for (const f of T) { let e = 'ok', n = 0; try { const r = await drive.files.get({ fileId: f.id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' }); const b = Buffer.from(r.data); n = b.length; const wb = new ExcelJS.Workbook(); await wb.xlsx.load(b); } catch (x) { e = (x.code || '') + ' ' + String(x.message).slice(0, 90); } p('roleta', f.inv ? 'inventario' : 'pasta', f.modifiedTime, (f.name.match(/\.\w+$/) || [])[0], n, e); }
} else {
  const est = (await db.doc('config/bm_import').get()).data() || {}, feitos = est.feitos || {};
  const pl = "(mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' or mimeType = 'application/vnd.ms-excel' or mimeType = 'application/vnd.google-apps.spreadsheet')";
  const A = await lista("name contains 'Boletim' and trashed = false and " + pl); const novos = A.filter(f => feitos[f.id] !== f.modifiedTime); p('visiveis', A.length, 'por ler', novos.length, 'ja lidos ainda visiveis', A.length - novos.length, 'mod mais novo', A.map(f => f.modifiedTime).sort().pop());
  p('tipos', JSON.stringify(novos.reduce((a, f) => (a[f.mimeType.slice(-14)] = (a[f.mimeType.slice(-14)] || 0) + 1, a), {})), 'tamanho max', Math.max(...novos.map(f => +f.size || 0)), 'nomes repetidos', novos.length - new Set(novos.map(f => f.name)).size);
  const T0 = Date.now(); let k = 0; const err = {};
  for (const f of novos) { if (Date.now() - T0 > 6 * 6e4) break; const t = Date.now(); let e = 'ok'; try { const r = f.mimeType.includes('google-apps') ? await drive.files.export({ fileId: f.id, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }, { responseType: 'arraybuffer' }) : await drive.files.get({ fileId: f.id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' }); const td = Date.now() - t; const wb = new ExcelJS.Workbook(); await limite(wb.xlsx.load(Buffer.from(r.data)), 60000); const ws = wb.worksheets[0]; if (Date.now() - t > 5000 || k < 3) p('lento', k, 'baixar', td, 'total', Date.now() - t, 'tam', f.size, 'abas', wb.worksheets.length, 'linhas', ws.rowCount, 'colunas', ws.columnCount); } catch (x) { e = (x.code || '') + ' ' + String(x.message).slice(0, 80); if (Date.now() - t > 5000) p('lento erro', k, Date.now() - t, f.size, e); } err[e] = (err[e] || 0) + 1; k++; }
  p('testados', k, 'em s', Math.round((Date.now() - T0) / 1000), JSON.stringify(err));
}
process.exit(0);
