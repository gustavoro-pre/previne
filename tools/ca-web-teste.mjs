// Teste de login no Conta Azul pela tela (somente leitura): diz se entrou, se pediu código, e procura a área de notas de compra. Log sem dados de pessoas.
import { chromium } from 'playwright'; import crypto from 'crypto';
const b32 = t => { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = ''; for (const c of t.toUpperCase().replace(/[^A-Z2-7]/g, '')) bits += A.indexOf(c).toString(2).padStart(5, '0'); const o = []; for (let i = 0; i + 8 <= bits.length; i += 8) o.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(o); };
const totp = k => { const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000))); const h = crypto.createHmac('sha1', b32(k)).update(c).digest(); const o = h[19] & 15; return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0'); };
const U = process.env.CA_USUARIO, S = process.env.CA_SENHA;
if (!U || !S) { console.log('Secrets CA_USUARIO/CA_SENHA não encontrados.'); process.exit(0); }
const b = await chromium.launch(); const p = await (await b.newContext({ locale: 'pt-BR', viewport: { width: 1400, height: 900 } })).newPage();
await p.goto('https://app.contaazul.com/', { waitUntil: 'networkidle' }).catch(e => console.log('abrir:', e.message.slice(0, 80)));
console.log('endereço inicial:', new URL(p.url()).hostname + new URL(p.url()).pathname);
console.log('captcha:', await p.locator('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], [class*="captcha"]').count() > 0);
const campos = await p.locator('input').evaluateAll(l => l.map(i => i.type + ':' + (i.name || i.id || i.placeholder || '')).slice(0, 10)); console.log('campos:', campos.join(' | '));
await p.locator('input[type="email"], input[name*="mail" i], input[name*="user" i], input[type="text"]').first().fill(U).catch(e => console.log('sem campo e-mail'));
if (await p.locator('input[type="password"]').count() === 0) { await p.getByRole('button', { name: /continuar|próximo|avançar|entrar/i }).first().click().catch(() => {}); await p.waitForTimeout(3000); }
await p.locator('input[type="password"]').first().fill(S).catch(() => console.log('sem campo senha'));
await p.getByRole('button', { name: /entrar|acessar|login/i }).first().click().catch(() => {}); await p.waitForTimeout(10000);
if (process.env.CA_TOTP && /dois fatores|autenticaç/i.test(await p.locator('body').innerText().catch(() => ''))) {
  const ins = p.locator('input:visible'); console.log('campos do 2FA:', await ins.count()); const cod = totp(process.env.CA_TOTP);
  if (await ins.count() >= 6) { for (let i = 0; i < 6; i++) await ins.nth(i).fill(cod[i]); } else await ins.first().fill(cod);
  await p.getByRole('button', { name: /autenticar|confirmar|verificar/i }).first().click().catch(() => {}); await p.waitForTimeout(10000); }
const u = new URL(p.url()); const txt = (await p.locator('body').innerText().catch(() => '')).slice(0, 4000);
console.log('endereço após login:', u.hostname + u.pathname);
console.log('mensagem:', (txt.match(/(senha|inválid|incorret|código|verifica|captcha|bloquead|autenticaç|dois fatores)[^\n]{0,90}/i) || ['nenhuma'])[0]);
await p.goto('https://pro.contaazul.com/#/ca/compras/notas-de-compras', { waitUntil: 'networkidle' }).catch(() => {}); await p.waitForTimeout(8000);
console.log('tela de notas de compra:', new URL(p.url()).pathname + new URL(p.url()).hash);
const corpo = await p.locator('body').innerText().catch(() => ''); const linhas = await p.locator('tr').count();
console.log('linhas na tabela:', linhas, '| aparece "A informar":', (corpo.match(/A informar/g) || []).length, '| outras situações:', [...new Set((corpo.match(/\b(Informada|Confirmada|Recusada|Desconhecida|Ciência|Importada|Lançada)\b/gi) || []))].join(','));
console.log('botões por linha:', await p.locator('tr').nth(1).locator('a, button, [role=button], svg').count());
const bt = p.locator('tr').nth(1).locator('a, button, [role=button]'); const nb = await bt.count();
for (let i = 0; i < nb; i++) { const e = bt.nth(i); const info = await e.evaluate(x => [x.getAttribute('title'), x.getAttribute('aria-label'), x.getAttribute('data-original-title'), (x.innerText || '').trim().slice(0, 30), x.className.toString().slice(0, 40)].join(' | ')); await e.hover().catch(() => {}); await p.waitForTimeout(500); const tip = await p.locator('[role=tooltip], .tooltip, .popover').allInnerTexts().catch(() => []); console.log('botão', i + 1, ':', info, '| dica:', tip.join(' / ').slice(0, 80)); }
console.log('permissão negada:', /sem permiss|não tem permiss|acesso negado/i.test(corpo));
const menu = await p.locator('a, button').allInnerTexts().catch(() => []); console.log('menu:', [...new Set(menu.map(x => x.trim()).filter(x => x && x.length < 35))].slice(0, 50).join(' | '));
await b.close();
