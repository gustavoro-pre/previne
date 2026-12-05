// Teste de login no RHiD (somente leitura): entra com RHID_USUARIO/RHID_SENHA, diz se entrou e quais chamadas de API o sistema usa. Log: sem nomes, senhas nem dados de pessoas.
import { chromium } from 'playwright';
const U = process.env.RHID_USUARIO, S = process.env.RHID_SENHA;
if (!U || !S) { console.log('Secrets RHID_USUARIO/RHID_SENHA não encontrados.'); process.exit(0); }
const b = await chromium.launch(); const p = await (await b.newContext({ locale: 'pt-BR' })).newPage(); const apis = new Set();
p.on('request', r => { const u = new URL(r.url()); if (/rhid|controlid/.test(u.hostname) && !/\.(js|css|png|svg|woff2?|ico|jpg)$/.test(u.pathname)) apis.add(r.method() + ' ' + u.hostname + u.pathname.replace(/\d{3,}/g, 'N')); });
await p.goto('https://www.rhid.com.br/v2/#/login', { waitUntil: 'networkidle' });
console.log('captcha na tela de login:', await p.locator('iframe[src*="recaptcha"], .g-recaptcha, [class*="captcha"]').count() > 0);
const em = p.locator('input[type="email"], input[type="text"]').first(); await em.fill(U); await p.locator('input[type="password"]').first().fill(S);
await p.getByRole('button', { name: /entrar/i }).click(); await p.waitForTimeout(8000);
const url = p.url().replace(/\?.*/, ''); const txt = (await p.locator('body').innerText()).slice(0, 3000);
console.log('endereço após o login:', url.replace(/https:\/\/[^#]*/, ''));
console.log('entrou:', !/#\/login/.test(url));
console.log('mensagem de erro/verificação:', (txt.match(/(senha|usuário|inválid|incorret|código|verifica|captcha|bloquead)[^\n]{0,80}/i) || ['nenhuma'])[0]);
if (!/#\/login/.test(url)) { const menu = await p.locator('a, button').allInnerTexts(); console.log('itens de menu:', [...new Set(menu.map(x => x.trim()).filter(x => x && x.length < 40))].slice(0, 60).join(' | ')); }
console.log('chamadas vistas:'); [...apis].sort().forEach(x => console.log('  ' + x));
await b.close();
