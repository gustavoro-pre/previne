// RHiD · novatos da admissão (SOMENTE LEITURA): junta admissões abertas/concluídas recentes e funcionários admitidos desde DESDE,
// grava a lista (sem salário) em JSON no Drive compartilhado para revisão do Gustavo, e mostra no log só contagens + campos do cadastro de pessoa do RHiD.
import admin from 'firebase-admin'; import { google } from 'googleapis'; import { Readable } from 'stream'; import { chromium } from 'playwright';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
const DESDE = process.env.DESDE || '2026-11-01', PROIB = /salar|remun|valor|pagamento|banco|conta|pix|holerite|contracheque|liquido|bruto/i;
const limpa = o => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => !PROIB.test(k) && (v === null || ['string', 'number', 'boolean'].includes(typeof v))));
const A = (await db.collection('admissoes').get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(a => a.status !== 'cancelado' && (a.status === 'aberto' || String(a.admissao || a.dataAdmissao || '').slice(0, 10) >= DESDE));
const F = (await db.collection('funcionarios').get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(f => f.ativo !== false && String(f.admissao || f.dataAdmissao || '').slice(0, 10) >= DESDE);
console.log('admissões (abertas ou desde', DESDE + '):', A.length, '| por status:', JSON.stringify(A.reduce((m, a) => (m[a.status] = (m[a.status] || 0) + 1, m), {})));
console.log('funcionários ativos admitidos desde', DESDE + ':', F.length);
const chavesA = [...new Set(A.flatMap(a => Object.keys(a)))].sort(), chavesF = [...new Set(F.flatMap(f => Object.keys(f)))].sort(); console.log('chaves admissão:', chavesA.join(',').slice(0, 900)); console.log('chaves funcionário:', chavesF.join(',').slice(0, 900));
const cands = A.map(a => ({ ...limpa(a), cand: limpa((a.cand && a.cand.dados) || a.cand || a.dados || {}) })); const out = { gerado: new Date().toISOString(), desde: DESDE, admissoes: cands, funcionarios: F.map(limpa) };
const pasta = process.env.PASTA || '0ACuRCZbhwVvDUk9PVA'; const nome = 'RHiD - novatos para cadastro (revisão).json';
const ex = (await drive.files.list({ q: `name='${nome}' and '${pasta}' in parents and trashed=false`, fields: 'files(id)', supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'allDrives' })).data.files;
const media = { mimeType: 'application/json', body: Readable.from([JSON.stringify(out, null, 1)]) };
if (ex.length) await drive.files.update({ fileId: ex[0].id, media, supportsAllDrives: true }); else await drive.files.create({ requestBody: { name: nome, parents: [pasta] }, media, supportsAllDrives: true });
console.log('JSON gravado no Drive compartilhado (restrito).');
// RHiD: login + campos do cadastro de pessoa (Swagger)
const b = await chromium.launch(); const ctx = await b.newContext({ locale: 'pt-BR' }); const p = await ctx.newPage();
await p.goto('https://www.rhid.com.br/v2/#/login', { waitUntil: 'networkidle' });
await p.locator('input[type="email"], input[type="text"]').first().fill(process.env.RHID_USUARIO); await p.locator('input[type="password"]').first().fill(process.env.RHID_SENHA);
await p.getByRole('button', { name: /entrar/i }).click(); await p.waitForTimeout(8000);
const j = JSON.parse(await (await ctx.request.get('https://www.rhid.com.br/v2/swagger.svc/swagger.json')).text()); const defs = j.definitions || {};
const resolve = s => s && (s.$ref ? defs[s.$ref.split('/').pop()] : s);
const lg = j.paths['/login'] && j.paths['/login'].post; console.log('\nLOGIN:', JSON.stringify((lg.parameters || []).map(x => ({ in: x.in, name: x.name, props: Object.keys((resolve(x.schema) || {}).properties || {}) }))), '| resposta:', JSON.stringify(Object.keys((resolve(((lg.responses || {})['200'] || {}).schema) || {}).properties || {})));
const po = j.paths['/person'].post; const body = (po.parameters || []).find(x => x.in === 'body'); const sc = resolve(body && body.schema); console.log('\nPOST /person corpo:', body && body.schema && (body.schema.$ref || body.schema.type), '| obrigatórios:', ((sc || {}).required || []).join(','));
const props = (sc || {}).properties || {}; console.log('campos:', Object.entries(props).map(([k, v]) => k + ':' + (v.type || (v.$ref || '').split('/').pop() || '?') + (v.enum ? '[' + v.enum.join('/') + ']' : '')).join(', ').slice(0, 3000));
const lp = j.paths['/person'].get; console.log('GET /person params:', (lp.parameters || []).map(x => x.name).join(','));
await b.close();
