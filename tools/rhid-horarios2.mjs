// RHiD (somente leitura): abre cada Horário e mostra campos/valores de tolerância, hora extra e compensação (sem dados de pessoas).
import { chromium } from 'playwright';
const U = process.env.RHID_USUARIO, S = process.env.RHID_SENHA;
const b = await chromium.launch(); const p = await (await b.newContext({ locale: 'pt-BR', viewport: { width: 1500, height: 1000 } })).newPage(); const resp = [];
p.on('response', async r => { const u = new URL(r.url()); if (/rhid\.com\.br$/.test(u.hostname) && /\.svc\//.test(u.pathname) && r.request().method() === 'GET') { try { resp.push({ path: u.pathname, t: await r.text() }); } catch {} } });
await p.goto('https://www.rhid.com.br/v2/#/login', { waitUntil: 'networkidle' });
await p.locator('input[type="email"], input[type="text"]').first().fill(U); await p.locator('input[type="password"]').first().fill(S);
await p.getByRole('button', { name: /entrar/i }).click(); await p.waitForTimeout(7000);
await p.goto('https://www.rhid.com.br/v2/#/list/shift', { waitUntil: 'networkidle' }); await p.waitForTimeout(4000);
const n = await p.locator('table tbody tr').count(); console.log('horários na tela:', n);
const rel = /toler|extra|atras|compens|banco|falta|jornada|intervalo|arredond|noturn|hora|minut|limit/i;
for (let i = 0; i < n; i++) {
  await p.goto('https://www.rhid.com.br/v2/#/list/shift', { waitUntil: 'networkidle' }); await p.waitForTimeout(2500); resp.length = 0;
  const row = p.locator('table tbody tr').nth(i); const nome = (await row.locator('td').first().innerText()).trim().replace(/\d{3,}/g, '#');
  const alvo = row.locator('a, button, i, .fa, [class*=edit], [title*=dit]').filter({ hasNot: p.locator('input[type=checkbox]') }); const k = await alvo.count();
  await (k ? alvo.first() : row).click().catch(() => {}); await p.waitForTimeout(4000);
  console.log(`\n## ${i + 1}. ${nome} | endereço: ${p.url().replace(/^[^#]*/, '')} | chamadas: ${resp.map(r => r.path.split('/').pop()).join(',')}`);
  for (const r of resp) { if (!/shift.*\/\d+$/i.test(r.path)) continue; if (i === 0) console.log("  caminho: " + r.path.replace(/\d+/g, "N") + " | bytes " + r.t.length); try { const j = JSON.parse(r.t); const o = j.data && !Array.isArray(j.data) ? j.data : j; const flat = (x, pre = '') => Object.entries(x || {}).flatMap(([a, v]) => v && typeof v === 'object' && !Array.isArray(v) ? flat(v, pre + a + '.') : Array.isArray(v) ? [[pre + a, '[' + v.length + ']']] : [[pre + a, v]]); const todos = flat(o); if (i === 0) console.log('  TODOS OS CAMPOS: ' + todos.map(([a, v]) => a + '=' + String(v).slice(0, 25)).join('; ').slice(0, 3500)); const campos = todos.filter(([a]) => rel.test(a)); if (campos.length) console.log('  ' + r.path.split('/').pop() + ': ' + campos.map(([a, v]) => a + '=' + v).join('; ').slice(0, 1500)); } catch {} }
  const txt = await p.locator('body').innerText().catch(() => ''); const m = txt.match(/(toler|hora extra|compens|atraso)[^\n]{0,90}/gi); if (m) console.log('  tela:', [...new Set(m)].slice(0, 8).join(' || ').slice(0, 700));
}
await b.close();
