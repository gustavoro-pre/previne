// RHiD · lista os departamentos cadastrados e compara com as áreas do cadastro do portal (SOMENTE LEITURA). Nomes de departamento/área não são dado pessoal: podem sair no log.
import admin from 'firebase-admin'; import { chromium } from 'playwright';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const F = (await db.collection('funcionarios').get()).docs.map(d => d.data()).filter(f => f.ativo !== false);
const areas = {}; F.forEach(f => { const a = (f.area || '(sem área)').trim(); areas[a] = (areas[a] || 0) + 1; });
console.log('ÁREAS NO PORTAL (ativos):', JSON.stringify(areas));
const b = await chromium.launch(); const ctx = await b.newContext({ locale: 'pt-BR' }); const p = await ctx.newPage(); const caps = [];
p.on('response', async r => { const u = new URL(r.url()); if (/rhid\.com\.br$/.test(u.hostname) && /department|departamento/i.test(u.pathname) && r.request().method() === 'GET') { try { caps.push({ path: u.pathname + u.search, t: await r.text() }); } catch {} } });
await p.goto('https://www.rhid.com.br/v2/#/login', { waitUntil: 'networkidle' });
await p.locator('input[type="email"], input[type="text"]').first().fill(process.env.RHID_USUARIO); await p.locator('input[type="password"]').first().fill(process.env.RHID_SENHA);
await p.getByRole('button', { name: /entrar/i }).click(); await p.waitForTimeout(8000);
const sw = JSON.parse(await (await ctx.request.get('https://www.rhid.com.br/v2/swagger.svc/swagger.json')).text());
console.log('swagger (department):', Object.entries(sw.paths).filter(([k]) => /depart/i.test(k)).map(([k, v]) => k + '[' + Object.keys(v).join('/') + ']').join(', '));
for (const rota of ['list/department', 'list/departments', 'list/departamento']) { await p.goto('https://www.rhid.com.br/v2/#/' + rota, { waitUntil: 'networkidle' }).catch(() => {}); await p.waitForTimeout(4000); if (caps.length) { console.log('rota:', rota); break; } }
console.log('chamadas:', caps.map(c => c.path.slice(0, 120) + ' (' + c.t.length + ')').join(' | '));
const g = caps.sort((a, c) => c.t.length - a.t.length)[0];
if (g) { try { const j = JSON.parse(g.t); const l = j.data || j.records || (Array.isArray(j) ? j : []); console.log('total:', j.recordsTotal ?? l.length, '| chaves:', Object.keys(l[0] || {}).join(',')); console.log('DEPARTAMENTOS RHiD:', JSON.stringify(l.map(x => ({ id: x.id, nome: x.name || x.nome, ...(x.idCompany != null ? { emp: x.idCompany } : {}) })))); } catch { console.log('não é JSON:', g.t.slice(0, 300)); } }
console.log('tela:', (await p.locator('table tbody tr').allInnerTexts()).slice(0, 80).join(' || ').replace(/\s+/g, ' ').slice(0, 1500));
await b.close();
