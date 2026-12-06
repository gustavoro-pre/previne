// RHiD · compara novatos do portal com as pessoas já cadastradas no RHiD (SOMENTE LEITURA). Log: só contagens; detalhes em JSON restrito no Drive compartilhado.
import admin from 'firebase-admin'; import { google } from 'googleapis'; import { Readable } from 'stream'; import { chromium } from 'playwright';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
const dig = s => String(s || '').replace(/\D/g, ''), DESDE = '2026-11-01';
const A = (await db.collection('admissoes').get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(a => a.status === 'aberto' || (a.status === 'concluido' && String(a.admissao || '').slice(0, 10) >= DESDE));
const F = (await db.collection('funcionarios').get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(f => f.ativo !== false && String(f.admissao || '').slice(0, 10) >= DESDE);
const novos = new Map(); A.forEach(a => novos.set(dig(a.cpf), { origem: 'admissao-' + a.status, nome: a.nome, funcao: a.funcao, matricula: a.matricula || '' })); F.forEach(f => { if (!novos.has(dig(f.cpf))) novos.set(dig(f.cpf), { origem: 'funcionario', nome: f.nome, funcao: f.funcao, matricula: f.matricula || f.codFolha || '' }); });
console.log('novatos (portal):', novos.size);
const b = await chromium.launch(); const ctx = await b.newContext({ locale: 'pt-BR' }); const p = await ctx.newPage(); const caps = []; let reqInfo = null;
p.on('request', r => { const u = new URL(r.url()); if (/person\.svc\/a_status\/ativo/.test(u.pathname) && !reqInfo) reqInfo = { url: r.url(), headers: r.headers() }; });
p.on('response', async r => { const u = new URL(r.url()); if (/rhid\.com\.br$/.test(u.hostname) && /person/i.test(u.pathname) && r.request().method() === 'GET') { try { caps.push({ path: u.pathname, q: u.search, t: await r.text() }); } catch {} } });
await p.goto('https://www.rhid.com.br/v2/#/login', { waitUntil: 'networkidle' });
await p.locator('input[type="email"], input[type="text"]').first().fill(process.env.RHID_USUARIO); await p.locator('input[type="password"]').first().fill(process.env.RHID_SENHA);
await p.getByRole('button', { name: /entrar/i }).click(); await p.waitForTimeout(8000);
await p.goto('https://www.rhid.com.br/v2/#/list/person', { waitUntil: 'networkidle' }); await p.waitForTimeout(5000);
console.log('endereço:', p.url().replace(/^[^#]*/, ''), '| chamadas de pessoa:', caps.map(c => c.path.replace(/\d+/g, 'N')).join(', '));
if (reqInfo) { const u = new URL(reqInfo.url); u.searchParams.set('start', '0'); u.searchParams.set('length', '5000'); const h = { ...reqInfo.headers }; delete h['content-length']; const rr = await ctx.request.get(u.toString(), { headers: h }); console.log('releitura completa:', rr.status()); try { const jj = JSON.parse(await rr.text()); caps.push({ path: 'completa', q: '', t: JSON.stringify(jj) }); console.log('total informado:', jj.recordsTotal, '| recebidos:', (jj.data || []).length); } catch { console.log('releitura não é JSON'); } }
const grande = caps.sort((a, c) => c.t.length - a.t.length)[0]; let lista = [], chaves = [];
if (grande) { try { const j = JSON.parse(grande.t); lista = j.data || j.records || (Array.isArray(j) ? j : []); chaves = Object.keys(lista[0] || {}); console.log('resposta:', grande.path.replace(/\d+/g, 'N'), '| registros nesta página:', lista.length, '| total:', j.recordsTotal ?? j.total ?? '?', '| chaves:', chaves.join(',').slice(0, 600)); } catch (e) { console.log('não é JSON'); } }
const linhas = await p.locator('table tbody tr').count(); console.log('linhas na tela:', linhas, '| cabeçalho:', (await p.locator('table thead th').allInnerTexts()).join(' | ').slice(0, 300));
const cpfKey = chaves.find(k => /^cpf$|document|cpf/i.test(k)); const rhid = new Set(lista.map(x => dig(x[cpfKey]))); console.log('campo de CPF:', cpfKey, '| CPFs lidos:', rhid.size);
const faltam = [...novos.entries()].filter(([c]) => !rhid.has(c)).map(([c, v]) => ({ cpf: c, ...v })); const jaTem = novos.size - faltam.length;
console.log('já cadastrados no RHiD (por CPF):', jaTem, '| FALTAM:', faltam.length, '| por origem:', JSON.stringify(faltam.reduce((m, x) => (m[x.origem] = (m[x.origem] || 0) + 1, m), {})));
const j2 = JSON.parse(await (await ctx.request.get('https://www.rhid.com.br/v2/swagger.svc/swagger.json')).text()); const defs = j2.definitions || {}; const body = (j2.paths['/person'].post.parameters || []).find(x => x.in === 'body'); let sc = body.schema; if (sc.items) sc = sc.items; if (sc.$ref) sc = defs[sc.$ref.split('/').pop()];
console.log('POST /person item: obrigatórios:', (sc.required || []).join(','), '| campos:', Object.entries(sc.properties || {}).map(([k, v]) => k + ':' + (v.type || (v.$ref || '').split('/').pop() || '?')).join(', ').slice(0, 2500));
const nome = 'RHiD - novatos que faltam cadastrar (revisão).json'; const pasta = '0ACuRCZbhwVvDUk9PVA';
const ex = (await drive.files.list({ q: `name='${nome}' and '${pasta}' in parents and trashed=false`, fields: 'files(id)', supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'allDrives' })).data.files;
const media = { mimeType: 'application/json', body: Readable.from([JSON.stringify({ gerado: new Date().toISOString(), faltam, amostraRHiD: lista.slice(0, 2).map(x => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typeof v === 'object' ? '[obj]' : (/cpf|nome|name|pis|mae|email|fone|phone|rg/i.test(k) ? '***' : v)]))) }, null, 1)]) };
if (ex.length) await drive.files.update({ fileId: ex[0].id, media, supportsAllDrives: true }); else await drive.files.create({ requestBody: { name: nome, parents: [pasta] }, media, supportsAllDrives: true });
console.log('lista gravada no Drive (restrito).'); await b.close();
