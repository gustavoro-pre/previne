// RHiD (SOMENTE LEITURA): lê TODOS os parâmetros de TODOS os horários (com espera/repetição) e mostra os que tratam de tolerância, compensação, atraso e hora extra. Sem dados de pessoas.
import { chromium } from 'playwright';
const U = process.env.RHID_USUARIO, S = process.env.RHID_SENHA;
const b = await chromium.launch(); const ctx = await b.newContext({ locale: 'pt-BR' }); const p = await ctx.newPage(); let reqInfo = null, det = null;
const vistos = new Set(); p.on('request', r => { const u = new URL(r.url()); if (/shift/i.test(u.pathname)) vistos.add(r.method() + ' ' + u.pathname.replace(/\d+/g, 'N')); if (/shift\.svc\/a(\?|$)/.test(u.pathname + u.search) && /draw=|length=/.test(u.search) && !reqInfo) reqInfo = { url: r.url(), headers: r.headers() }; });
p.on('response', async r => { const u = new URL(r.url()); if (/shift\.svc\/a\/\d+$/.test(u.pathname)) { try { det = JSON.parse(await r.text()); } catch {} } });
await p.goto('https://www.rhid.com.br/v2/#/login', { waitUntil: 'networkidle' });
await p.locator('input[type="email"], input[type="text"]').first().fill(U); await p.locator('input[type="password"]').first().fill(S);
await p.getByRole('button', { name: /entrar/i }).click(); await p.waitForTimeout(7000);
await p.goto('https://www.rhid.com.br/v2/#/list/shift', { waitUntil: 'networkidle' }); await p.waitForTimeout(4000);
let lista = []; if (reqInfo) { const u = new URL(reqInfo.url); u.searchParams.set('start', '0'); u.searchParams.set('length', '500'); const h = { ...reqInfo.headers }; delete h['content-length']; try { lista = JSON.parse(await (await ctx.request.get(u.toString(), { headers: h })).text()).data || []; } catch {} }
console.log('chamadas shift:', [...vistos].join(' , '), '| reqInfo:', !!reqInfo);
console.log('horários na lista:', lista.length);
const sel = x => { const v = x.valueN ?? x.valueB ?? x.valueS; const op = (x.options || []).find(q => (q.value ?? q.id ?? q.key) == v); return op ? (op.label || op.name || op.text || op.description || v) : v; };
const cat = new Map(), falhas = [], res = [];
for (const s of lista) {
  let o = null;
  for (let t = 0; t < 4 && !o; t++) { det = null; await p.goto('https://www.rhid.com.br/v2/#/list/shift', { waitUntil: 'networkidle' }); await p.goto('https://www.rhid.com.br/v2/#/edit/shift/' + s.id, { waitUntil: 'networkidle' }); for (let w = 0; w < 12 && !det; w++) await p.waitForTimeout(1000); const d = det && (det.data && !Array.isArray(det.data) ? det.data : det); if (d && Array.isArray(d.parameter) && d.parameter.length > 50) o = d; }
  if (!o) { falhas.push(s.id + ':' + (s.name || '')); continue; }
  res.push({ id: s.id, name: o.name, faixa: o.tipoFaixaHoraExtra, n: o.parameter.length });
  for (const x of o.parameter) { const k = `${String(x.order).padStart(3, '0')} ${x.name}`; const v = String(sel(x)); if (!cat.has(k)) cat.set(k, { v: new Map(), opts: (x.options || []).map(q => q.label || q.name || q.text || q.description).filter(Boolean).slice(0, 8) }); const e = cat.get(k); e.v.set(v, (e.v.get(v) || 0) + 1); }
}
console.log('lidos:', res.length, '| falharam:', falhas.length, falhas.join(' ; '));
console.log('HORÁRIOS:', res.map(r => `${r.id}=${r.name}(${r.n}p,faixa=${r.faixa})`).join(' ; '));
const key = /toler|compens|atras|extra|banco|falta|arredond|limite|desconto|jornada|intervalo/i; const todos = [...cat.entries()].sort();
console.log('PARÂMETROS:', todos.length);
for (const [k, e] of todos) { const vs = [...e.v.entries()].sort((a, c) => c[1] - a[1]).map(([v, n]) => `${v}×${n}`).join(' | '); console.log((key.test(k) ? 'PARAM* ' : 'param  ') + k + ' => ' + vs.slice(0, 220) + (e.opts.length && key.test(k) ? '  [opções: ' + e.opts.join(' / ').slice(0, 300) + ']' : '')); }
await b.close();
