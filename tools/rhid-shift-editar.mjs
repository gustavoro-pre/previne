// RHiD · altera UM parâmetro de UM horário pela tela (modo teste = só mostra; gravar = salva) e confere antes/depois. Sem dados de pessoas.
import { chromium } from 'playwright';
const U = process.env.RHID_USUARIO, S = process.env.RHID_SENHA, ID = process.env.SHIFT_ID, CAMPO = process.env.CAMPO, NOVO = process.env.NOVO, GRAVAR = process.env.MODO === 'gravar';
const b = await chromium.launch(); const ctx = await b.newContext({ locale: 'pt-BR', viewport: { width: 1500, height: 1400 } }); const p = await ctx.newPage(); let det = null;
p.on('response', async r => { if (/shift\.svc\/a\/\d+$/.test(new URL(r.url()).pathname) && r.request().method() === 'GET') { try { det = JSON.parse(await r.text()); } catch {} } });
p.on('dialog', d => d.accept().catch(() => {}));
const sel = x => { const v = x.valueN ?? x.valueB ?? x.valueS; const op = (x.options || []).find(q => (q.value ?? q.id ?? q.key) == v); return op ? (op.label || op.name || op.text || op.description || v) : v; };
const abre = async () => { det = null; await p.goto('https://www.rhid.com.br/v2/#/list/shift', { waitUntil: 'networkidle' }); await p.goto('https://www.rhid.com.br/v2/#/edit/shift/' + ID, { waitUntil: 'networkidle' }); for (let w = 0; w < 15 && !det; w++) await p.waitForTimeout(1000); const o = det && (det.data && !Array.isArray(det.data) ? det.data : det); return o && Array.isArray(o.parameter) && o.parameter.length > 100 ? o : null; };
const snap = o => Object.fromEntries(o.parameter.map(x => [x.order + ' ' + x.name, String(sel(x))]));
await p.goto('https://www.rhid.com.br/v2/#/login', { waitUntil: 'networkidle' });
await p.locator('input[type="email"], input[type="text"]').first().fill(U); await p.locator('input[type="password"]').first().fill(S);
await p.getByRole('button', { name: /entrar/i }).click(); await p.waitForTimeout(7000);
let o = null; for (let t = 0; t < 3 && !o; t++) o = await abre(); if (!o) { console.log('ERRO: não carregou o horário'); process.exit(1); }
const antes = snap(o); const chave = Object.keys(antes).find(k => k.endsWith(' ' + CAMPO)); console.log(`horário ${ID} "${o.name}" | ${CAMPO} ANTES = ${antes[chave]} | alvo = ${NOVO} | modo = ${GRAVAR ? 'GRAVAR' : 'teste'}`);
if (antes[chave] === NOVO) { console.log('já está com o valor desejado; nada a fazer.'); await b.close(); process.exit(0); }
const caixas = p.locator(`my-combo-box[label="${CAMPO}"]`); const n = await caixas.count(); let feito = false;
for (let i = 0; i < n && !feito; i++) { const c = caixas.nth(i); const s = c.locator('select'); if (await s.count() && await s.first().isVisible().catch(() => false)) { const opcoes = await s.first().locator('option').allInnerTexts(); console.log('opções do campo:', opcoes.map(t => t.trim()).join(' / ')); if (GRAVAR) { await s.first().selectOption({ label: NOVO }); feito = true; } else feito = true; } }
if (!feito) { const aba = ['Parâmetros Básicos', 'Avançado', 'Horas Extra', 'Tolerâncias']; for (const a of aba) { await p.getByText(a, { exact: true }).first().click().catch(() => {}); await p.waitForTimeout(800); for (let i = 0; i < n && !feito; i++) { const s = caixas.nth(i).locator('select'); if (await s.count() && await s.first().isVisible().catch(() => false)) { console.log('aba:', a, '| opções:', (await s.first().locator('option').allInnerTexts()).map(t => t.trim()).join(' / ')); if (GRAVAR) await s.first().selectOption({ label: NOVO }); feito = true; } } if (feito) break; } }
if (!feito) { console.log('ERRO: não achei o campo como lista; HTML:', (await caixas.first().evaluate(e => e.outerHTML.replace(/\s+/g, ' ').slice(-700)).catch(() => '?'))); await b.close(); process.exit(2); }
if (!GRAVAR) { console.log('teste: campo encontrado, nada salvo.'); await b.close(); process.exit(0); }
await p.waitForTimeout(800); await p.getByRole('button', { name: /^salvar$/i }).first().click(); await p.waitForTimeout(5000);
console.log('toast/alerta:', (await p.locator('.toast, .swal2-popup, .alert, .toast-message, [class*="toast"]').allInnerTexts().catch(() => [])).map(t => t.trim().replace(/\s+/g, ' ')).filter(Boolean).slice(0, 4).join(' | '));
const o2 = await abre(); if (!o2) { console.log('ERRO: não consegui reler após salvar'); process.exit(3); }
const depois = snap(o2); const difs = Object.keys(depois).filter(k => depois[k] !== antes[k]).map(k => `${k}: ${antes[k]} → ${depois[k]}`); console.log('DEPOIS:', depois[chave], '| parâmetros diferentes:', difs.length, '|', difs.join(' ; '));
console.log('antes→depois conferido (outros parâmetros inalterados):', difs.length === 1 && depois[chave] === NOVO ? 'SIM' : 'NÃO — conferir'); await b.close();
