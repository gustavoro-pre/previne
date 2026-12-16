// Conta Azul › plano da conciliação (C6 e Inter). Lê as listas de pendências que ca-concil.mjs (MODO=lista) guardou no Drive restrito.
// Log público: só nomes de campos e contagens.
import { google } from 'googleapis';
const sa = JSON.parse(process.env.FIREBASE_SA); const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] });
const drive = google.drive({ version: 'v3', auth });
const tipo = v => Array.isArray(v) ? `lista[${v.length}]` : v === null ? 'nulo' : typeof v;
const forma = (o, d = 0) => !o || typeof o !== 'object' ? tipo(o) : Array.isArray(o) ? `lista[${o.length}]` + (o[0] && d < 4 ? '<' + forma(o[0], d + 1) + '>' : '') : '{' + Object.entries(o).map(([k, v]) => `${k}:${v && typeof v === 'object' && d < 4 ? forma(v, d + 1) : tipo(v)}`).join(', ') + '}';
const conta = {}; const inc = (k) => conta[k] = (conta[k] || 0) + 1;
for (const [nome, arq] of [['c6', '1juKYSKGJCDBuq5KV6l0eXwkZESfhVyvW'], ['inter', '10spXakGNOmnQ0VrBGnPf0XewTlpPMND_']]) {
  const L = (await drive.files.get({ fileId: arq, alt: 'media', supportsAllDrives: true }, { responseType: 'json' })).data;
  console.log(`\n== ${nome}: ${L.length} pendências`);
  const comM = L.find(x => x.matches?.length) || L[0];
  console.log('forma (item com sugestão):', forma(comM));
  const c = {}; const add = k => c[k] = (c[k] || 0) + 1;
  for (const x of L) { add('matchType=' + x.matchType); add('sugestões=' + Math.min(x.matches?.length || 0, 3)); add('tipo=' + (x.bankStatement?.type || x.bankStatement?.operationType || '?')); }
  console.log(Object.entries(c).sort().map(([k, v]) => `${k}: ${v}`).join(' | '));
  const ds = L.map(x => x.bankStatement?.date || x.bankStatement?.transactionDate).filter(Boolean).sort(); console.log('período:', ds[0], '→', ds[ds.length - 1]);
}
