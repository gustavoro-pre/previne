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
  const ativos = par.filter(x => x && typeof x === 'object'); const resumo = a => Object.entries(a).filter(([k, v]) => v !== null && v !== 0 && v !== false && v !== '' && !/^(id|idShift|excluded)$/i.test(k)).map(([k, v]) => k + '=' + String(v).slice(0, 18)).join(' ');
  const un = new Map(); ativos.forEach(x => { const k = resumo(x).replace(/\b(dia|day|diaSemana|weekday)\w*=\S+/gi, ''); un.set(k, (un.get(k) || 0) + 1); });
  [...un.entries()].slice(0, 6).forEach(([k, n]) => console.log(`  param x${n}: ${k}`.slice(0, 700)));
  (o.faixaExtra || []).forEach((f, i) => console.log(`  faixaExtra ${i + 1}: ${resumo(f)}`.slice(0, 400)));
}
await b.close();
