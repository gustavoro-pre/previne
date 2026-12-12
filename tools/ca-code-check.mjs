// Confere o que está no Secret CA_CODE: código de autorização (vale 3 min, uso único) ou chave renovável (refresh token) da API v2?
// Não mostra valores: só tamanho, formato, se é igual à chave guardada no banco e a resposta (status) do servidor.
import admin from 'firebase-admin'; import crypto from 'crypto';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore(), ref = db.doc('config_priv/contaazul');
const C = (process.env.CA_CODE || '').trim(), ID = (process.env.CA_CLIENT_ID || '').trim(), SEC = (process.env.CA_CLIENT_SECRET || '').trim();
if (!C) { console.log('CA_CODE vazio ou não cadastrado.'); process.exit(0); }
const h = x => crypto.createHash('sha256').update(x || '').digest('hex');
const est = (await ref.get()).data() || {};
const partes = C.split('.').length;
const formato = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(C) ? 'UUID (cara de código de autorização)'
  : partes === 5 ? 'JWE com 5 partes (cara de refresh token)' : partes === 3 ? 'JWT com 3 partes (cara de access/id token)' : 'outro';
console.log('CA_CODE: tamanho', C.length, '| formato:', formato, '| igual à chave renovável guardada no banco:', h(C) === h(est.refresh_token), '| banco tem chave:', !!est.refresh_token, '| última renovação:', est.atualizadoEm || '-');
const basic = 'Basic ' + Buffer.from(ID + ':' + SEC).toString('base64');
const post = async body => { const r = await fetch('https://api-v2.contaazul.com/oauth/token', { method: 'POST', headers: { Authorization: basic, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) }); const j = await r.json().catch(() => ({})); return { status: r.status, j }; };
const r = await post({ grant_type: 'refresh_token', refresh_token: C });
console.log('usado como refresh token:', r.status, r.j.error || (r.j.access_token ? 'ACEITO (é refresh token válido)' : ''), r.j.refresh_token ? '| servidor devolveu refresh novo' : '');
if (r.j.access_token) {
  if (r.j.refresh_token && r.j.refresh_token !== C && h(C) === h(est.refresh_token)) { await ref.set({ refresh_token: r.j.refresh_token, atualizadoEm: new Date().toISOString() }, { merge: true }); console.log('chave do banco era a mesma e girou: nova chave gravada no banco'); }
  else if (!est.refresh_token) { await ref.set({ refresh_token: r.j.refresh_token || C, atualizadoEm: new Date().toISOString() }, { merge: true }); console.log('banco não tinha chave: gravada'); }
} else {
  const a = await post({ grant_type: 'authorization_code', code: C, redirect_uri: 'https://app.previneeletrica.com.br/' });
  console.log('usado como código de autorização:', a.status, a.j.error || (a.j.access_token ? 'ACEITO' : ''));
  if (a.j.refresh_token && !est.refresh_token) { await ref.set({ refresh_token: a.j.refresh_token, atualizadoEm: new Date().toISOString() }, { merge: true }); console.log('banco não tinha chave: gravada'); }
}
