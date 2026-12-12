// Conta Azul (API v2): chave de acesso renovada a partir de config_priv/contaazul (só a conta de serviço lê). Cada renovação troca a chave renovável: sempre grava a nova.
import admin from 'firebase-admin';
export async function caToken(db) {
  const ref = db.doc('config_priv/contaazul'); const est = (await ref.get()).data() || {}; if (!est.refresh_token) throw new Error('sem chave renovável guardada (autorizar de novo)');
  const basic = 'Basic ' + Buffer.from((process.env.CA_CLIENT_ID || '').trim() + ':' + (process.env.CA_CLIENT_SECRET || '').trim()).toString('base64');
  const r = await fetch('https://api-v2.contaazul.com/oauth/token', { method: 'POST', headers: { Authorization: basic, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: est.refresh_token }) });
  const j = await r.json().catch(() => ({})); if (!j.access_token) throw new Error('renovação recusada: ' + r.status + ' ' + (j.error || ''));
  await ref.set({ refresh_token: j.refresh_token || est.refresh_token, atualizadoEm: new Date().toISOString() }, { merge: true }); return j.access_token;
}
export const caGet = async (tk, path) => { const r = await fetch('https://api-v2.contaazul.com' + path, { headers: { Authorization: 'Bearer ' + tk } }); const j = await r.json().catch(() => ({})); return { status: r.status, j }; };
export const caPost = async (tk, path, body) => { const r = await fetch('https://api-v2.contaazul.com' + path, { method: 'POST', headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch {} return { status: r.status, j, t }; };
