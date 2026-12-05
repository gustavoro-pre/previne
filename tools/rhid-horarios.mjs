// RHiD (somente leitura): acha as telas de Horário/Jornada e mostra os nomes dos campos e valores de tolerância/hora extra (sem dados de pessoas).
import { chromium } from 'playwright';
const U = process.env.RHID_USUARIO, S = process.env.RHID_SENHA;
const b = await chromium.launch(); const ctx = await b.newContext({ locale: 'pt-BR' }); const p = await ctx.newPage(); const resp = [];
p.on('response', async r => { const u = new URL(r.url()); if (/rhid\.com\.br$/.test(u.hostname) && /\.svc\//.test(u.pathname) && r.request().method() === 'GET') { try { const t = await r.text(); resp.push({ path: u.pathname + u.search.slice(0, 60), t }); } catch {} } });
await p.goto('https://www.rhid.com.br/v2/#/login', { waitUntil: 'networkidle' });
await p.locator('input[type="email"], input[type="text"]').first().fill(U); await p.locator('input[type="password"]').first().fill(S);
await p.getByRole('button', { name: /entrar/i }).click(); await p.waitForTimeout(7000);
resp.length = 0;
await p.goto('https://www.rhid.com.br/v2/#/list/shift', { waitUntil: 'networkidle' }); await p.waitForTimeout(5000);
console.log('chamadas da tela de horários:'); resp.forEach(r => console.log('  ', r.path, '| bytes', r.t.length));
const alvo = resp.find(r => /shift/i.test(r.path) && r.t.length > 50);
if (alvo) { try { const j = JSON.parse(alvo.t); const L = j.data || j.records || j.items || (Array.isArray(j) ? j : []); console.log('horários cadastrados:', L.length || (j.recordsTotal ?? '?')); const row = L[0] || {}; console.log('campos de um horário:', Object.keys(row).join(', ')); const rel = Object.entries(row).filter(([k]) => /toler|extra|atraso|compens|banco|falta|nome|name|desc|tipo|type/i.test(k)); console.log('campos de interesse:', JSON.stringify(Object.fromEntries(rel)).slice(0, 1200)); } catch (e) { console.log('não é JSON:', alvo.t.slice(0, 200)); } }
const linhas = await p.locator('table tbody tr').count(); console.log('linhas na tabela:', linhas); console.log('cabeçalho:', (await p.locator('table thead th').allInnerTexts()).join(' | '));
await b.close();
