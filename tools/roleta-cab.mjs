// Diagnóstico: mostra só os CABEÇALHOS (nomes das colunas) e os TIPOS de valor de cada arquivo de roleta — sem dados de pessoas.
import admin from 'firebase-admin'; import { google } from 'googleapis'; import ExcelJS from 'exceljs';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] });
const drive = google.drive({ version: 'v3', auth });
const IDS = ['1hA-py7u9FTkrIEuw2gE6qNLRTXdWp7Yy'];
const tipo = v => v instanceof Date ? 'data' : typeof v === 'number' ? 'num' : v && typeof v === 'object' ? 'obj' : String(v ?? '').trim() ? 'txt(' + String(v).trim().length + ')' : 'vazio';
for (const id of IDS) {
  const r = await drive.files.get({ fileId: id, alt: 'media' }, { responseType: 'arraybuffer' });
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(Buffer.from(r.data));
  for (const ws of wb.worksheets) {
    console.log('ABA', ws.name, 'linhas', ws.rowCount);
    let k = 0; ws.eachRow({ includeEmpty: false }, row => { if (k++ > 6) return; const v = row.values.slice(1);
      const txt = v.filter(x => typeof x === 'string' && x.trim()).length; const cab = txt >= 4 && k < 6;
      console.log(k, cab ? 'CAB: ' + v.map(x => String(x ?? '').trim()).join(' | ') : 'TIPOS: ' + v.map(tipo).join(' | ')); });
  }
}
