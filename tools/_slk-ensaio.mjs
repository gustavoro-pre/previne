import admin from 'firebase-admin'; import { google } from 'googleapis'; import { lerSlk } from './slk.mjs';
const sa = JSON.parse(process.env.FIREBASE_SA); const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] }); const drive = google.drive({ version: 'v3', auth });
const r = await drive.files.get({ fileId: '1_RUvrnTkI-d3sN-mntKdZ3hXz45UoUY-', alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' }); const t = Buffer.from(r.data).toString('latin1'); const li = t.split(/\r?\n/);
console.log('[r] B/O', li.filter(x => /^[BO];/.test(x)).join(' | '), 'fim', li.slice(-3).join('|').slice(0, 60));
const L = lerSlk(t); console.log('[r] linhas', L.length, 'cheias', L.filter(x => x.length > 5).length, 'maior X', Math.max(...L.map(x => x.length)));
const tam = {}; L.forEach(x => tam[x.length] = (tam[x.length] || 0) + 1); console.log('[r] tamanhos', JSON.stringify(tam));
const vaz = L.slice(1).filter(x => x[0] === '' || x[2] === '' || x[3] === '' || x[7] === ''); console.log('[r] sem cadastro/data/hora/tipo', vaz.length);
console.log('[r] meio', li.slice(300, 330).map(x => x.slice(0, 40).replace(/[0-9]/g, '9').replace(/[a-zà-ú]/gi, 'a')).join(' ¦ ')); const k = li.findIndex((x, i) => i > 400000); console.log('[r] meio2', li.slice(k, k + 12).map(x => x.slice(0, 40).replace(/K.*/, 'K*')).join(' ¦ '));
const D = {}; L.slice(1).forEach(x => { const d = Math.floor(+x[2]); D[d] = (D[d] || 0) + 1; }); console.log('[r] por dia', JSON.stringify(D)); const Tp = {}; L.slice(1).forEach(x => { const d = String(x[7]).length + '/' + String(x[9]).length; Tp[d] = (Tp[d] || 0) + 1; }); console.log('[r] tipos', JSON.stringify(Tp)); process.exit(0);
