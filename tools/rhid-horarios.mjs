// RHiD (somente leitura): acha as telas de Horário/Jornada e mostra os nomes dos campos e valores de tolerância/hora extra (sem dados de pessoas).
import { chromium } from 'playwright';
const U = process.env.RHID_USUARIO, S = process.env.RHID_SENHA;
const b = await chromium.launch(); const ctx = await b.newContext({ locale: 'pt-BR' }); const p = await ctx.newPage(); const resp = [];
p.on('response', async r => { const u = new URL(r.url()); if (/rhid\.com\.br$/.test(u.hostname) && /\.svc\//.test(u.pathname) && r.request().method() === 'GET') { try { const t = await r.text(); resp.push({ path: u.pathname + u.search.slice(0, 60), t }); } catch {} } });
await p.goto('https://www.rhid.com.br/v2/#/login', { waitUntil: 'networkidle' });
await p.locator('input[type="email"], input[type="text"]').first().fill(U); await p.locator('input[type="password"]').first().fill(S);
await p.getByRole('button', { name: /entrar/i }).click(); await p.waitForTimeout(7000);
const rotas = await p.locator('a[href*="#/"]').evaluateAll(a => [...new Set(a.map(x => x.getAttribute('href')))]);
console.log('rotas:', rotas.length); console.log(rotas.filter(r => /hor[aá]rio|jornada|regra|escala|toler|extra|banco|apura|abono|justific/i.test(r)).join(' | '));
console.log('todas (resumo):', rotas.map(r => r.replace(/^.*#\//, '')).slice(0, 150).join(' '));
await b.close();
