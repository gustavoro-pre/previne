// Funcionários ativos sem subárea (e sem área) + departamento atual no RHiD → planilha restrita no Drive compartilhado. SOMENTE LEITURA. Log: só contagens.
import admin from 'firebase-admin'; import { google } from 'googleapis'; import { Readable } from 'stream'; import { chromium } from 'playwright';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
const dig = s => String(s || '').replace(/\D/g, ''), vz = s => !String(s || '').trim();
const F = (await db.collection('funcionarios').get()).docs.map(d => d.data()).filter(f => f.ativo !== false && vz(f.subarea));
console.log('ativos sem subárea:', F.length, '| destes sem área:', F.filter(f => vz(f.area)).length);
const b = await chromium.launch(); const ctx = await b.newContext({ locale: 'pt-BR' }); const p = await ctx.newPage(); let reqInfo = null;
p.on('request', r => { const u = new URL(r.url()); if (/person\.svc\/a_status\/ativo/.test(u.pathname) && !reqInfo) reqInfo = { url: r.url(), headers: r.headers() }; });
await p.goto('https://www.rhid.com.br/v2/#/login', { waitUntil: 'networkidle' });
await p.locator('input[type="email"], input[type="text"]').first().fill(process.env.RHID_USUARIO); await p.locator('input[type="password"]').first().fill(process.env.RHID_SENHA);
await p.getByRole('button', { name: /entrar/i }).click(); await p.waitForTimeout(8000);
await p.goto('https://www.rhid.com.br/v2/#/list/person', { waitUntil: 'networkidle' }); await p.waitForTimeout(5000);
let lista = []; if (reqInfo) { const u = new URL(reqInfo.url); u.searchParams.set('start', '0'); u.searchParams.set('length', '5000'); const h = { ...reqInfo.headers }; delete h['content-length']; const rr = await ctx.request.get(u.toString(), { headers: h }); try { const j = JSON.parse(await rr.text()); lista = j.data || []; } catch {} }
const chaves = Object.keys(lista[0] || {}); const kCpf = chaves.find(k => /cpf/i.test(k)), kDep = chaves.find(k => /^departmentName$|^departamento$|depart.*name|name.*depart/i.test(k)) || chaves.find(k => /depart/i.test(k) && typeof lista[0][k] === 'string');
console.log('RHiD pessoas:', lista.length, '| campo CPF:', kCpf, '| campo depto:', kDep, '| chaves:', chaves.join(',').slice(0, 400));
const dep = new Map(lista.map(x => [dig(x[kCpf]), kDep ? (x[kDep] && x[kDep].name) || x[kDep] : '']));
const linhas = F.map(f => { const area = (f.area || '').trim(), uni = (f.unidade || '').trim(); const sug = /^obras$/i.test(area) ? 'SF' : ''; return [f.nome || '', f.funcao || '', area || '(vazia)', uni || '(vazia)', f.matricula || f.codFolha || '', dep.has(dig(f.cpf)) ? (dep.get(dig(f.cpf)) || '(sem depto)') : '(não está no RHiD)', sug, '', '', '']; })
  .sort((a, c) => (a[2] === '(vazia)') - (c[2] === '(vazia)') || a[2].localeCompare(c[2]) || a[0].localeCompare(c[0]));
const cab = ['Nome', 'Função', 'Área (portal)', 'Unidade (portal)', 'Matrícula/folha', 'Departamento no RHiD hoje', 'Unidade sugerida (Obras = SF)', 'ÁREA correta', 'SUBÁREA correta', 'UNIDADE correta'];
const csv = [cab, ...linhas].map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\n');
const nome = 'Funcionários sem subárea - corrigir portal e RHiD (restrito)'; const pasta = '0ACuRCZbhwVvDUk9PVA';
const ex = (await drive.files.list({ q: `name='${nome}' and '${pasta}' in parents and trashed=false`, fields: 'files(id)', supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'allDrives' })).data.files;
for (const e of ex) await drive.files.delete({ fileId: e.id, supportsAllDrives: true }).catch(() => {});
const r = await drive.files.create({ requestBody: { name: nome, parents: [pasta], mimeType: 'application/vnd.google-apps.spreadsheet' }, media: { mimeType: 'text/csv', body: Readable.from([csv]) }, fields: 'id,webViewLink', supportsAllDrives: true });
console.log('planilha criada no Drive (restrito), linhas:', linhas.length, '| id:', r.data.id);
await b.close();
