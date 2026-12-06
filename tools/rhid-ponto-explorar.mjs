// RHiD (SOMENTE LEITURA): descobre como ler a apuração do ponto (rotas da tela e da API). Log sem nomes de pessoas.
import { chromium } from 'playwright';
const U = process.env.RHID_USUARIO, S = process.env.RHID_SENHA, BUSCA = new RegExp(process.env.BUSCA || 'jo[aã]o carlos', 'i');
const b = await chromium.launch(); const ctx = await b.newContext({ locale: 'pt-BR' }); const p = await ctx.newPage(); let reqInfo = null;
p.on('request', r => { const u = new URL(r.url()); if (/person\.svc\/a_status\/ativo/.test(u.pathname) && !reqInfo) reqInfo = { url: r.url(), headers: r.headers() }; });
await p.goto('https://www.rhid.com.br/v2/#/login', { waitUntil: 'networkidle' });
await p.locator('input[type="email"], input[type="text"]').first().fill(U); await p.locator('input[type="password"]').first().fill(S);
await p.getByRole('button', { name: /entrar/i }).click(); await p.waitForTimeout(8000);
await p.goto('https://www.rhid.com.br/v2/#/list/person', { waitUntil: 'networkidle' }); await p.waitForTimeout(4000);
let lista = []; if (reqInfo) { const u = new URL(reqInfo.url); u.searchParams.set('start', '0'); u.searchParams.set('length', '5000'); const h = { ...reqInfo.headers }; delete h['content-length']; try { lista = JSON.parse(await (await ctx.request.get(u.toString(), { headers: h })).text()).data || []; } catch {} }
const ach = lista.filter(x => BUSCA.test(x.name || '')); console.log('pessoas:', lista.length, '| achadas pela busca:', ach.length, '| ids:', ach.map(x => x.id + '/mat' + (x.registration || x.codigo || '?')).join(', '));
const sw = JSON.parse(await (await ctx.request.get('https://www.rhid.com.br/v2/swagger.svc/swagger.json')).text());
console.log('SWAGGER rotas (apuração/ponto):', Object.entries(sw.paths).filter(([k]) => /apur|cart|punch|result|mark|report|timecard|day|batida|afd|journey|inconsis|extra/i.test(k)).map(([k, v]) => k + '[' + Object.keys(v).join('/') + ']').join(', '));
console.log('SWAGGER todas as rotas:', Object.keys(sw.paths).join(' '));
const links = await p.evaluate(() => [...document.querySelectorAll('a[href*="#/"]')].map(a => (a.textContent || '').trim().replace(/\s+/g, ' ') + '→' + a.getAttribute('href')).filter(x => x.length > 4)); console.log('MENU:', [...new Set(links)].join(' | ').slice(0, 3500));
await b.close();
