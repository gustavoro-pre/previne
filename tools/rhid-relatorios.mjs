// RHiD (somente leitura): lista no Swagger as operações de relatório/impressão (espelho de ponto, PDF). Sem dados de pessoas.
import { chromium } from 'playwright';
const U = process.env.RHID_USUARIO, S = process.env.RHID_SENHA;
const b = await chromium.launch(); const ctx = await b.newContext({ locale: 'pt-BR' }); const p = await ctx.newPage();
const vistos = new Set();
p.on('request', r => { const u = new URL(r.url()); if (/rhid\.com\.br/.test(u.host) && /relat|report|espelho|pdf|print|imprim/i.test(u.pathname)) vistos.add(r.method() + ' ' + u.pathname); });
await p.goto('https://www.rhid.com.br/v2/#/login', { waitUntil: 'networkidle' });
await p.locator('input[type="email"], input[type="text"]').first().fill(U); await p.locator('input[type="password"]').first().fill(S);
await p.getByRole('button', { name: /entrar/i }).click(); await p.waitForTimeout(8000);
const j = JSON.parse(await (await ctx.request.get('https://www.rhid.com.br/v2/swagger.svc/swagger.json')).text());
const re = /relat|report|espelho|pdf|print|imprim|folha|cartao|cartão|timesheet|mirror/i;
console.log('operações no swagger:', Object.keys(j.paths || {}).length);
for (const [k, v] of Object.entries(j.paths || {})) for (const [m, o] of Object.entries(v)) {
  const txt = k + ' ' + (o.summary || '') + ' ' + (o.description || '') + ' ' + (o.tags || []).join(',');
  if (re.test(txt)) console.log(' ', m.toUpperCase(), k, '|', (o.summary || o.description || '').replace(/\s+/g, ' ').slice(0, 90), '| params:', (o.parameters || []).map(x => x.name + (x.in ? '@' + x.in : '')).join(',').slice(0, 200));
}
// rotas da tela de relatórios (só nomes de rotas do app, sem abrir dados)
try { await p.goto('https://www.rhid.com.br/v2/#/report', { waitUntil: 'networkidle' }); await p.waitForTimeout(4000); } catch {}
const links = await p.evaluate(() => [...document.querySelectorAll('a[href*="#/"]')].map(a => a.getAttribute('href')).filter(h => /relat|report|espelho|print|imprim/i.test(h)));
console.log('rotas de relatório no menu:', [...new Set(links)].join(' ; ').slice(0, 800));
console.log('chamadas vistas:', [...vistos].join(' ; ').slice(0, 800));
await b.close();
