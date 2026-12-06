// RHiD (SOMENTE LEITURA): testa a API pública /apuracao_ponto para uma pessoa (por id) e período; mostra a estrutura e resumo dos dias. Sem nomes no log.
import { chromium } from 'playwright';
const U = process.env.RHID_USUARIO, S = process.env.RHID_SENHA, PID = process.env.PID_RHID || '33', DE = process.env.DE, ATE = process.env.ATE;
const b = await chromium.launch(); const ctx = await b.newContext({ locale: 'pt-BR' }); const p = await ctx.newPage(); let loginReq = null, loginRes = null;
p.on('request', r => { if (/login/i.test(r.url()) && r.method() === 'POST' && !loginReq) loginReq = { url: r.url(), body: r.postData(), headers: r.headers() }; });
p.on('response', async r => { if (/login/i.test(r.url()) && r.request().method() === 'POST' && !loginRes) { try { loginRes = { status: r.status(), t: await r.text() }; } catch {} } });
await p.goto('https://www.rhid.com.br/v2/#/login', { waitUntil: 'networkidle' });
await p.locator('input[type="email"], input[type="text"]').first().fill(U); await p.locator('input[type="password"]').first().fill(S);
await p.getByRole('button', { name: /entrar/i }).click(); await p.waitForTimeout(8000);
console.log('login UI:', loginReq && loginReq.url.replace(/^https?:\/\/[^/]+/, ''), '| corpo (chaves):', loginReq && loginReq.body ? Object.keys((() => { try { return JSON.parse(loginReq.body); } catch { return Object.fromEntries(new URLSearchParams(loginReq.body)); } })()).join(',') : '?', '| resposta:', loginRes && loginRes.status, '| chaves resp:', loginRes ? Object.keys((() => { try { return JSON.parse(loginRes.t); } catch { return {}; } })()).join(',') : '?');
const sw = JSON.parse(await (await ctx.request.get('https://www.rhid.com.br/v2/swagger.svc/swagger.json')).text());
const ap = sw.paths['/apuracao_ponto'].get; console.log('SWAGGER /apuracao_ponto params:', JSON.stringify((ap.parameters || []).map(x => ({ n: x.name, in: x.in, t: x.type, req: x.required, d: (x.description || '').slice(0, 80) }))));
console.log('SWAGGER resp:', JSON.stringify(ap.responses).slice(0, 600));
let tok = null; try { const j = JSON.parse(loginRes.t); tok = j.accessToken || j.token || j.access_token || (j.data && (j.data.token || j.data.accessToken)); } catch {}
console.log('token no login da UI:', !!tok);
const hoje = new Date(); const ate = ATE || hoje.toISOString().slice(0, 10), de = DE || new Date(hoje - 30 * 864e5).toISOString().slice(0, 10);
const qs = new URLSearchParams({ idPerson: PID, startDate: de, endDate: ate, dataInicial: de, dataFinal: ate }).toString();
for (const [nome, hdr] of [['cookie-sessão', {}], ['Bearer', tok ? { Authorization: 'Bearer ' + tok } : null]]) { if (!hdr) continue; const r = await ctx.request.get('https://www.rhid.com.br/v2/api.svc/apuracao_ponto?' + qs, { headers: hdr }); const t = await r.text(); console.log('GET apuracao_ponto via', nome, '->', r.status(), t.length, 'bytes |', t.slice(0, 400).replace(/\s+/g, ' ')); }
await b.close();
