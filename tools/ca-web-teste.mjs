// Teste de login no Conta Azul pela tela (somente leitura): diz se entrou, se pediu código, e procura a área de notas de compra. Log sem dados de pessoas.
import { chromium } from 'playwright';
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
const u = new URL(p.url()); const txt = (await p.locator('body').innerText().catch(() => '')).slice(0, 4000);
console.log('endereço após login:', u.hostname + u.pathname);
console.log('mensagem:', (txt.match(/(senha|inválid|incorret|código|verifica|captcha|bloquead|autenticaç|dois fatores)[^\n]{0,90}/i) || ['nenhuma'])[0]);
const menu = await p.locator('a, button').allInnerTexts().catch(() => []); console.log('menu:', [...new Set(menu.map(x => x.trim()).filter(x => x && x.length < 35))].slice(0, 50).join(' | '));
await b.close();
