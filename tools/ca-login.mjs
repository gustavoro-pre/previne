// Conta Azul pela tela: login sozinho (CA_USUARIO, CA_SENHA e CA_TOTP dos Secrets), com o código do 2FA gerado aqui.
// Uso: const ca = await caEntrar(); ... await ca.api('GET', url); ... await ca.fechar();
// Log sem dados: só endereço, situação e contagens. Falhou 2 vezes → para (não insiste, para não bloquear a conta).
import { chromium } from 'playwright'; import crypto from 'crypto';

const b32 = t => { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = ''; for (const c of t.toUpperCase().replace(/[^A-Z2-7]/g, '')) bits += A.indexOf(c).toString(2).padStart(5, '0'); const o = []; for (let i = 0; i + 8 <= bits.length; i += 8) o.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(o); };
export const totp = (k, t = Date.now()) => { const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(Math.floor(t / 30000))); const h = crypto.createHmac('sha1', b32(k)).update(c).digest(); const o = h[19] & 15; return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0'); };
const espera = ms => new Promise(r => setTimeout(r, ms));
const onde = p => { try { const u = new URL(p.url()); return u.hostname + u.pathname; } catch { return '?'; } };
const texto = async p => (await p.locator('body').innerText().catch(() => '')) || '';

async function tentar(p, U, S, K) {
  await p.goto('https://app.contaazul.com/', { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
  if (!/login\./.test(onde(p))) return { ok: /contaazul\.com/.test(onde(p)), etapa: 'já logado' };
  if (await p.locator('iframe[src*="recaptcha"], iframe[src*="hcaptcha"]').count()) return { ok: false, etapa: 'captcha' };
  await p.locator('input[type="email"], input[name*="mail" i], input[type="text"]').first().fill(U);
  if (!await p.locator('input[type="password"]').count()) { await p.getByRole('button', { name: /continuar|próximo|avançar/i }).first().click().catch(() => {}); await p.waitForTimeout(3000); }
  await p.locator('input[type="password"]').first().fill(S);
  await p.getByRole('button', { name: /entrar|acessar|login/i }).first().click().catch(() => {});
  await p.waitForURL(u => !/login\./.test(u.hostname), { timeout: 15000 }).catch(() => {});
  let t = await texto(p);
  if (/login\./.test(onde(p)) && /dois fatores|autenticaç|código/i.test(t)) {
    if (!K) return { ok: false, etapa: 'pediu 2FA e não há CA_TOTP' };
    const resta = 30000 - (Date.now() % 30000); if (resta < 6000) await espera(resta + 500); // não usar código prestes a vencer
    const cod = totp(K), ins = p.locator('input:visible'); const n = await ins.count();
    if (n >= 6) { for (let i = 0; i < 6; i++) await ins.nth(i).fill(cod[i]); } else await ins.first().fill(cod);
    await p.getByRole('button', { name: /autenticar|confirmar|verificar|entrar|continuar/i }).first().click().catch(() => {});
    await p.waitForURL(u => !/login\./.test(u.hostname), { timeout: 20000 }).catch(() => {});
    t = await texto(p);
  }
  if (/login\./.test(onde(p))) return { ok: false, etapa: 'continua na tela de login', msg: (t.match(/(senha|inválid|incorret|código|bloquead|tentativas)[^\n]{0,80}/i) || [''])[0] };
  return { ok: true, etapa: 'entrou' };
}

export async function caEntrar({ log = console.log } = {}) {
  const U = (process.env.CA_USUARIO || '').trim(), S = process.env.CA_SENHA || '', K = (process.env.CA_TOTP || '').trim();
  if (!U || !S) throw new Error('faltam os Secrets CA_USUARIO/CA_SENHA');
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  // O app manda o token em cabeçalho nas chamadas a services.contaazul.com: guardamos para repetir as chamadas.
  const cab = {}; p.on('request', r => { if (!/services\.contaazul\.com/.test(r.url())) return; const h = r.headers(); for (const k of Object.keys(h)) if (/^(authorization|x-[a-z-]+)$/i.test(k) && !/x-requested-with/i.test(k)) cab[k] = h[k]; });
  let r;
  for (let i = 1; i <= 2; i++) { r = await tentar(p, U, S, K); log(`login (tentativa ${i}): ${r.etapa}${r.msg ? ' | ' + r.msg : ''} | ${onde(p)}`); if (r.ok) break; if (/captcha|não há CA_TOTP/.test(r.etapa)) break; await espera(35000); }
  if (!r.ok) { await browser.close(); throw new Error('login não concluído: ' + r.etapa); }
  const api = async (method, url, body) => p.evaluate(async ([m, u, b, h]) => {
    const o = { method: m, credentials: 'include', headers: Object.assign({ Accept: 'application/json' }, h) }; if (b !== undefined) { o.body = JSON.stringify(b); o.headers['Content-Type'] = 'application/json'; }
    const res = await fetch(u, o); const t = await res.text(); let j = null; try { j = JSON.parse(t); } catch {} return { status: res.status, j, t: j ? '' : t.slice(0, 300) };
  }, [method, url, body, cab]);
  const vivo = async () => { await p.goto('https://pro.contaazul.com/#/ca/dashboard', { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {}); return !/login\./.test(onde(p)); };
  const reentrar = async () => { if (await vivo()) return true; const x = await tentar(p, U, S, K); log('relogin:', x.etapa); return x.ok; };
  return { browser, ctx, p, cab, api, vivo, reentrar, onde: () => onde(p), fechar: () => browser.close() };
}
