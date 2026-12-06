// RHiD (SOMENTE LEITURA): mostra parâmetros de um horário pela API pública e o contrato do PUT /shift. Sem dados de pessoas.
import { chromium } from 'playwright';
const U = process.env.RHID_USUARIO, S = process.env.RHID_SENHA, ID = process.env.SHIFT_ID || '132';
const b = await chromium.launch(); const ctx = await b.newContext({ locale: 'pt-BR' }); const p = await ctx.newPage(); let loginBody = null;
p.on('request', r => { if (/\/api\/auth\/login/.test(r.url()) && r.method() === 'POST' && !loginBody) loginBody = r.postData(); });
await p.goto('https://www.rhid.com.br/v2/#/login', { waitUntil: 'networkidle' });
await p.locator('input[type="email"], input[type="text"]').first().fill(U); await p.locator('input[type="password"]').first().fill(S);
await p.getByRole('button', { name: /entrar/i }).click(); await p.waitForTimeout(8000);
let dom = null; try { dom = JSON.parse(loginBody).domain; } catch {}
const tok = (await (await ctx.request.post('https://www.rhid.com.br/v2/api.svc/login', { data: { email: U, password: S, domain: dom, system: 'rhid' } })).json()).accessToken;
const sw = JSON.parse(await (await ctx.request.get('https://www.rhid.com.br/v2/swagger.svc/swagger.json')).text());
const sp = sw.paths['/shift/{id}'] || {}; console.log('SWAGGER /shift/{id} métodos:', Object.keys(sp).join(','), '| /shift:', Object.keys(sw.paths['/shift'] || {}).join(',') || 'não existe');
for (const m of Object.keys(sp)) console.log('  ', m, '|', (sp[m].summary || '').slice(0, 200), '|', JSON.stringify((sp[m].parameters || []).map(x => ({ n: x.name, in: x.in, d: (x.description || '').slice(0, 220), s: x.schema && x.schema.$ref }))).slice(0, 900));
const r = await ctx.request.get('https://www.rhid.com.br/v2/api.svc/shift/' + ID, { headers: { Authorization: 'Bearer ' + tok } }); const t = await r.text(); console.log('GET shift', ID, '->', r.status(), t.length, 'bytes');
let o = null; try { o = JSON.parse(t); if (typeof o === 'string') o = JSON.parse(o); o = o.data && !Array.isArray(o.data) ? o.data : o; } catch {}
if (o) { console.log('chaves:', Object.keys(o).join(',').slice(0, 500)); const par = o.parameter || o.parameters || []; console.log('nº parâmetros:', par.length, '| chaves de um:', Object.keys(par[0] || {}).join(','));
 const sel = x => { const v = x.valueN ?? x.valueB ?? x.valueS; const op = (x.options || []).find(q => (q.value ?? q.id ?? q.key) == v); return op ? (op.label || op.name || op.text || op.description || v) : v; };
 for (const x of par) if (/compensa.*faltas x extra|Atraso \(horas|Saída antecipada|Faltas na compensação|Considera Extras|Tolerância (Extra|Falta) por batida|Horas extra (antes|após)|Modo compensação/i.test(x.name)) console.log(`PARAM id=${x.id ?? x.idParameter ?? '?'} ordem=${x.order} "${x.name}" = ${sel(x)} (valor bruto ${x.valueN ?? x.valueB ?? x.valueS}) tipo=${x.type ?? ''} opções=${(x.options || []).map(q => (q.value ?? q.id ?? q.key) + ':' + (q.label || q.name || q.text || q.description)).join(' / ').slice(0, 200)}`); }
await b.close();
