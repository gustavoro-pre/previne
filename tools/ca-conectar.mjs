// Conta Azul: troca o código de autorização (CA_CODE) por chaves e guarda no banco (config_priv/contaazul, só a conta de serviço lê). Teste só de leitura. Log: só status e contagens.
import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore(); const ref = db.doc('config_priv/contaazul');
const ID = (process.env.CA_CLIENT_ID || '').trim(), SEC = (process.env.CA_CLIENT_SECRET || '').trim(), CODE = (process.env.CA_CODE || '').trim(), RED = 'https://app.previneeletrica.com.br/';
if (!ID || !SEC) { console.log('Faltam CA_CLIENT_ID/CA_CLIENT_SECRET.'); process.exit(0); }
console.log('tamanhos (sem mostrar valores): id', ID.length, '| segredo', SEC.length, '| código', CODE.length, '| espaço/quebra dentro do id/segredo:', /\s/.test(ID + SEC), '| aspas:', /["']/.test(ID + SEC + CODE));
const basic = 'Basic ' + Buffer.from(ID + ':' + SEC).toString('base64');
async function token(body) { const r = await fetch('https://auth.contaazul.com/oauth2/token', { method: 'POST', headers: { Authorization: basic, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) }); const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch {} return { status: r.status, j, t }; }
async function tokenAlt(body) { const r = await fetch('https://auth.contaazul.com/oauth2/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...body, client_id: ID, client_secret: SEC }) }); const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch {} return { status: r.status, j, t }; }
let est = (await ref.get()).data() || {}; let tk;
if (CODE && !est.refresh_token) { tk = await token({ grant_type: 'authorization_code', code: CODE, redirect_uri: RED }); console.log('troca do código:', tk.status, tk.j.error || '', tk.j.error_description || ''); if (tk.j.error === 'invalid_client') { tk = await tokenAlt({ grant_type: 'authorization_code', code: CODE, redirect_uri: RED }); console.log('troca com credenciais no corpo:', tk.status, tk.j.error || '', tk.j.error_description || ''); } }
else if (est.refresh_token) { tk = await token({ grant_type: 'refresh_token', refresh_token: est.refresh_token }); console.log('renovação da chave:', tk.status, tk.j.error || ''); }
else { console.log('Sem CA_CODE e sem chave guardada.'); process.exit(0); }
if (!tk.j.access_token) { console.log('não obteve chave; resposta (sem segredos):', tk.t.replace(/"(access|refresh|id)_token":"[^"]+"/g, '"$1_token":"…"').slice(0, 250)); process.exit(0); }
await ref.set({ refresh_token: tk.j.refresh_token || est.refresh_token, atualizadoEm: new Date().toISOString(), expira_em: tk.j.expires_in || null }, { merge: true }); console.log('chave renovável guardada no banco.');
const A = { Authorization: 'Bearer ' + tk.j.access_token };
const c = await fetch('https://api-v2.contaazul.com/v1/conta-financeira?pagina=1&tamanho_pagina=20', { headers: A }); const cj = await c.json().catch(() => ({})); console.log('contas financeiras: status', c.status, '| quantidade', (cj.itens || cj.items || (Array.isArray(cj) ? cj : [])).length);
const hoje = new Date().toISOString().slice(0, 10), ate = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
const p = await fetch(`https://api-v2.contaazul.com/v1/financeiro/eventos-financeiros/contas-a-pagar/buscar?pagina=1&tamanho_pagina=50&data_vencimento_de=${hoje}&data_vencimento_ate=${ate}`, { headers: A }); const pj = await p.json().catch(() => ({})); console.log('contas a pagar (próx. 30 dias): status', p.status, '| quantidade', (pj.itens || pj.items || []).length, '| total', pj.itens_totais ?? pj.total ?? '-');
