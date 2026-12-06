// RHiD (SOMENTE LEITURA): abre a edição do horário na tela e mostra onde ficam os campos de compensação/atraso (HTML do campo), sem salvar.
import { chromium } from 'playwright';
const U = process.env.RHID_USUARIO, S = process.env.RHID_SENHA, ID = process.env.SHIFT_ID || '132';
const b = await chromium.launch(); const ctx = await b.newContext({ locale: 'pt-BR', viewport: { width: 1500, height: 1200 } }); const p = await ctx.newPage(); let det = null;
p.on('response', async r => { if (/shift\.svc\/a\/\d+$/.test(new URL(r.url()).pathname)) { try { det = JSON.parse(await r.text()); } catch {} } });
await p.goto('https://www.rhid.com.br/v2/#/login', { waitUntil: 'networkidle' });
await p.locator('input[type="email"], input[type="text"]').first().fill(U); await p.locator('input[type="password"]').first().fill(S);
await p.getByRole('button', { name: /entrar/i }).click(); await p.waitForTimeout(7000);
await p.goto('https://www.rhid.com.br/v2/#/list/shift', { waitUntil: 'networkidle' }); await p.goto('https://www.rhid.com.br/v2/#/edit/shift/' + ID, { waitUntil: 'networkidle' }); for (let w = 0; w < 12 && !det; w++) await p.waitForTimeout(1000);
const o = det && (det.data && !Array.isArray(det.data) ? det.data : det); const sel = x => { const v = x.valueN ?? x.valueB ?? x.valueS; const op = (x.options || []).find(q => (q.value ?? q.id ?? q.key) == v); return op ? (op.label || op.name || op.text || op.description || v) : v; };
for (const x of (o && o.parameter) || []) if (/compensação \(faltas|Atraso \(horas|Saída antecipada|Considera Extras|Faltas na compensação|Horas extra (antes|após)/i.test(x.name)) console.log(`PARAM ordem=${x.order} "${x.name}" = ${sel(x)} (bruto ${x.valueN ?? x.valueB ?? x.valueS}; campos: ${Object.keys(x).join(',')})`);
console.log('abas/botões:', (await p.locator('a[role="tab"], .nav-tabs a, button').allInnerTexts()).map(s => s.trim()).filter(Boolean).slice(0, 40).join(' | '));
for (const nome of ['Modo Compensação (faltas x extra)', 'Atraso (horas de falta no início da jornada)']) { const n = await p.getByText(nome, { exact: false }).count(); console.log('campo na tela?', nome, '->', n); if (n) { const h = await p.getByText(nome, { exact: false }).first().evaluate(e => { let x = e; for (let i = 0; i < 3 && x.parentElement; i++) x = x.parentElement; return x.outerHTML.replace(/\s+/g, ' ').slice(0, 900); }); console.log('HTML:', h); } }
await b.close();
