// RHiD (somente leitura): lista as justificativas (abono, atestado, folga...) com id e descrição. Sem dados de pessoas.
import { chromium } from 'playwright';
import { salvarRestrito } from './rdo-comum.mjs';
const U = process.env.RHID_USUARIO, S = process.env.RHID_SENHA;
const b = await chromium.launch(); const ctx = await b.newContext({ locale: 'pt-BR' }); const p = await ctx.newPage();
let reqInfo = null; const vistos = new Set();
p.on('request', r => { const u = new URL(r.url()); if (/person\.svc\/a_status\/ativo/.test(u.pathname) && !reqInfo) reqInfo = { url: r.url(), headers: r.headers() }; if (/justif/i.test(u.pathname)) vistos.add(r.method() + ' ' + u.pathname); });
await p.goto('https://www.rhid.com.br/v2/#/login', { waitUntil: 'networkidle' });
await p.locator('input[type="email"], input[type="text"]').first().fill(U); await p.locator('input[type="password"]').first().fill(S);
await p.getByRole('button', { name: /entrar/i }).click(); await p.waitForTimeout(8000);
await p.goto('https://www.rhid.com.br/v2/#/list/person', { waitUntil: 'networkidle' }); await p.waitForTimeout(3000);
for (const r of ['list/justification', 'list/justificativa', 'justification']) { try { await p.goto('https://www.rhid.com.br/v2/#/' + r, { waitUntil: 'networkidle' }); await p.waitForTimeout(3000); } catch {} }
const out = { vistos: [...vistos], tentativas: {} };
const h = reqInfo ? { ...reqInfo.headers } : {}; delete h['content-length'];
for (const path of ['customerdb/justification.svc/a', 'customerdb/justificativa.svc/a', 'customerdb/justificationtype.svc/a', ...[...vistos].map(v => v.split(' ')[1].replace(/^\/v2\//, ''))]) {
  try { const r = await ctx.request.get('https://www.rhid.com.br/v2/' + path + '?start=0&length=2000', { headers: h }); const t = await r.text(); out.tentativas[path] = { status: r.status(), amostra: t.slice(0, 200000) }; console.log(path.replace(/\d+/g, 'N'), r.status(), t.length); } catch (e) { console.log(path, 'erro'); }
}
await salvarRestrito(`resultado-justificativas-${Date.now()}.json`, JSON.stringify(out));
console.log('resultado gravado no arquivo restrito'); await b.close();
