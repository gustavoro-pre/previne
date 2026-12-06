// RHiD (somente leitura): mostra os parâmetros (tolerância, hora extra, compensação) de alguns horários. Sem dados de pessoas.
import { chromium } from 'playwright';
const U = process.env.RHID_USUARIO, S = process.env.RHID_SENHA;
const b = await chromium.launch(); const p = await (await b.newContext({ locale: 'pt-BR' })).newPage(); let det = null;
p.on('response', async r => { const u = new URL(r.url()); if (/shift\.svc\/a\/\d+$/.test(u.pathname)) { try { det = JSON.parse(await r.text()); } catch {} } });
await p.goto('https://www.rhid.com.br/v2/#/login', { waitUntil: 'networkidle' });
await p.locator('input[type="email"], input[type="text"]').first().fill(U); await p.locator('input[type="password"]').first().fill(S);
await p.getByRole('button', { name: /entrar/i }).click(); await p.waitForTimeout(7000);
for (const id of [73, 86, 77, 81, 72]) {
  det = null; await p.goto('https://www.rhid.com.br/v2/#/list/shift', { waitUntil: 'networkidle' }); await p.goto('https://www.rhid.com.br/v2/#/edit/shift/' + id, { waitUntil: 'networkidle' }); await p.waitForTimeout(4000);
  const o = det && (det.data && !Array.isArray(det.data) ? det.data : det); if (!o) { console.log('## horário', id, ': sem dados'); continue; }
  console.log(`\n## horário ${id}: ${o.name} | tipo=${o.type} | ciclos=${o.cycles} | tipoFaixaHoraExtra=${o.tipoFaixaHoraExtra} | penalidade=${o.paramPenalidade}`);
  const par = Array.isArray(o.parameter) ? o.parameter : []; if (id === 73) console.log('chaves de um parâmetro:', Object.keys(par[0] || {}).join(','), '| chaves de faixaExtra:', Object.keys((o.faixaExtra || [])[0] || {}).join(','));
  const sel = x => { const v = x.valueN ?? x.valueB ?? x.valueS; const op = (x.options || []).find(q => (q.value ?? q.id ?? q.key) == v); return (op ? (op.label || op.name || op.text || op.description) : v); };
  const todos = par.map(x => `${x.order}.${x.name}=${sel(x)}`); if (id === 73) console.log('TODOS (' + todos.length + '): ' + todos.join(' ; ').slice(0, 6000));
  else { const base = par.map(x => `${x.order}.${x.name}=${sel(x)}`); console.log('IGUAL AO 73?', JSON.stringify(base) === JSON.stringify((globalThis.b73 || []))); }
  if (id === 73) globalThis.b73 = par.map(x => `${x.order}.${x.name}=${sel(x)}`);
  if (id === 73) console.log('detalheFaixaExtra[0]:', JSON.stringify((o.faixaExtra || [])[0]?.detalheFaixaExtra).slice(0, 1200));
}
await b.close();
