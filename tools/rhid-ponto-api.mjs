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
let tok = null, dk = []; try { const j = JSON.parse(loginRes.t); let D = j.Data ?? j.data ?? j; if (typeof D === 'string') { try { const q = JSON.parse(D); D = q; } catch { tok = D; } } if (!tok && D && typeof D === 'object') { dk = Object.keys(D); tok = D.accessToken || D.token || D.AccessToken || D.Token || D.access_token; } console.log('Data tipo:', typeof (j.Data ?? j.data), '| tamanho:', String(j.Data ?? '').length, '| parece JWT:', /^eyJ/.test(String(j.Data ?? ''))); } catch (e) { console.log('erro parse login:', e.message); }
console.log('Data (chaves):', dk.join(','), '| token:', !!tok);
const hoje = new Date(); const ate = process.env.ATE || hoje.toISOString().slice(0, 10), de = process.env.DE || new Date(hoje - 30 * 864e5).toISOString().slice(0, 10);
const qs = new URLSearchParams({ dataIni: de, dataFinal: ate, idPerson: PID }).toString(); let regs = null;
for (const [nome, hdr] of [['raw', { Authorization: tok }], ['Bearer', { Authorization: 'Bearer ' + tok }]]) { if (!tok) break; const r = await ctx.request.get('https://www.rhid.com.br/v2/api.svc/apuracao_ponto?' + qs, { headers: hdr }); const t = await r.text(); console.log('GET apuracao_ponto', nome, '->', r.status(), t.length, 'bytes |', t.slice(0, 200).replace(/\s+/g, ' ')); if (r.status() === 200 && !regs) { try { let j = JSON.parse(t); if (typeof j === 'string') j = JSON.parse(j); regs = j.data || j; } catch {} } }
if (regs && regs.length) { console.log('dias:', regs.length, '| CHAVES:', Object.keys(regs[0]).join(',')); const mask = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, /^(name|pis|cpf|nome)$/i.test(k) ? '***' : v])); console.log('REG0:', JSON.stringify(mask(regs[0])).slice(0, 2500)); console.log('REG1:', JSON.stringify(mask(regs[1] || {})).slice(0, 2500)); }
await b.close();
