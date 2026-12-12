// Robô de login do RHiD (somente leitura). Usa os Secrets RHID_USUARIO e RHID_SENHA.
// Uso nos outros robôs:
//   import { loginRhid } from './rhid-login.mjs';
//   const rh = await loginRhid();              // { token, dominio, via, api(caminho), ctx, page, fechar() }
//   const dados = await rh.api('apuracao_ponto?dataIni=2026-12-01&dataFinal=2026-12-10&idPerson=33');
//   await rh.fechar();
// Ordem: 1) API direta (api.svc/login) sem navegador; 2) se falhar, entra pela tela (SSO Control iD) e pega o domínio.
// Opção { navegador: true } força abrir a tela (para robôs que precisam da sessão da interface, ex.: person.svc).
// Nunca imprime usuário, senha, token nem domínio.
// Rodando direto (node rhid-login.mjs) faz o autoteste e grava o resultado em GITHUB_STEP_SUMMARY.
const BASE = 'https://www.rhid.com.br/v2';

async function apiLogin(request, U, S, dominio) {
  const r = await request.post(`${BASE}/api.svc/login`, { data: { email: U, password: S, domain: dominio ?? null, system: 'rhid' } });
  let j = null; try { j = JSON.parse(await r.text()); if (typeof j === 'string') j = JSON.parse(j); } catch {}
  return { status: r.status(), token: j && (j.accessToken || j.token || j.access_token) || null };
}

export async function loginRhid(opc = {}) {
  const U = process.env.RHID_USUARIO, S = process.env.RHID_SENHA;
  if (!U || !S) throw new Error('Secrets RHID_USUARIO/RHID_SENHA não encontrados.');
  const { chromium, request } = await import('playwright');
  let dominio = process.env.RHID_DOMINIO || null, token = null, via = null, b = null, ctx = null, page = null, tentativas = [];

  // 1) API direta, sem navegador
  if (!opc.navegador) {
    const rq = await request.newContext();
    for (let t = 0; t < 2 && !token; t++) { const r = await apiLogin(rq, U, S, dominio); tentativas.push('api:' + r.status); token = r.token; if (!token) await new Promise(z => setTimeout(z, 1500)); }
    if (token) { via = 'api'; ctx = rq; } else await rq.dispose();
  }

  // 2) Tela de login (SSO), captura o domínio e pede o token
  if (!token) {
    b = await chromium.launch(); ctx = await b.newContext({ locale: 'pt-BR' }); page = await ctx.newPage(); let ssoBody = null;
    page.on('request', r => { if (/\/api\/auth\/login/.test(r.url()) && r.method() === 'POST' && !ssoBody) ssoBody = r.postData(); });
    for (let t = 0; t < 2; t++) {
      await page.goto(`${BASE}/#/login`, { waitUntil: 'networkidle', timeout: 60000 });
      if (await page.locator('iframe[src*="recaptcha"], .g-recaptcha').count()) tentativas.push('captcha');
      await page.locator('input[type="email"], input[type="text"]').first().fill(U);
      await page.locator('input[type="password"]').first().fill(S);
      await page.getByRole('button', { name: /entrar/i }).click();
      try { await page.waitForURL(u => !/#\/login/.test(String(u)), { timeout: 20000 }); } catch {}
      await page.waitForTimeout(2000);
      if (!/#\/login/.test(page.url())) break;
      tentativas.push('tela:recusou');
    }
    const entrou = !/#\/login/.test(page.url());
    if (!entrou) {
      const txt = (await page.locator('body').innerText().catch(() => '')).match(/(senha|usuário|inválid|incorret|código|verifica|captcha|bloquead)[^\n]{0,80}/i);
      await b.close(); throw new Error('RHiD recusou o login pela tela' + (txt ? ': ' + txt[0] : '') + ' [' + tentativas.join(',') + ']');
    }
    try { dominio = dominio || JSON.parse(ssoBody || '{}').domain || null; } catch {}
    const r = await apiLogin(ctx.request, U, S, dominio); tentativas.push('api-dominio:' + r.status); token = r.token; via = 'tela';
  }

  const api = async (caminho, { metodo = 'GET', dados } = {}) => {
    const url = /^https?:/.test(caminho) ? caminho : `${BASE}/api.svc/${caminho.replace(/^\//, '')}`;
    for (let t = 0; t < 3; t++) {
      const r = await (ctx.request || ctx).fetch(url, { method: metodo, data: dados, headers: token ? { Authorization: 'Bearer ' + token } : {} });
      if (r.status() === 200) { let j = await r.text(); try { j = JSON.parse(j); if (typeof j === 'string') j = JSON.parse(j); } catch {} return j; }
      if (r.status() === 401 || r.status() === 403) throw new Error(`RHiD ${r.status()} em ${url.replace(BASE, '')}`);
      await new Promise(z => setTimeout(z, 800 * (t + 1)));
    }
    return null;
  };
  const fechar = async () => { if (b) await b.close(); else if (ctx && ctx.dispose) await ctx.dispose(); };
  return { token, dominio, via, tentativas, api, ctx, page, browser: b, fechar };
}

// Autoteste
if (import.meta.url === `file://${process.argv[1]}`) {
  const linhas = []; const log = s => { console.log(s); linhas.push(s); };
  if (process.env.FORCAR_TELA === '1') log('Modo: tela de login (navegador)');
  let rh = null, ok = false;
  try {
    rh = await loginRhid({ navegador: process.env.FORCAR_TELA === '1' });
    log(`Login: OK | via: ${rh.via} | token: ${rh.token ? 'sim' : 'não'} | domínio: ${rh.dominio ? 'encontrado' : 'não usado'} | tentativas: ${rh.tentativas.join(', ') || '-'}`);
    const hoje = new Date().toISOString().slice(0, 10);
    const ap = rh.token ? await rh.api(`apuracao_ponto?dataIni=${hoje}&dataFinal=${hoje}&idPerson=${process.env.PID_RHID || '33'}`).catch(e => ({ erro: e.message })) : null;
    log(`Chamada de teste à API (apuração de 1 dia): ${ap == null ? 'sem resposta' : ap.erro ? ap.erro : 'respondeu'}`);
    ok = !!rh.token;
  } catch (e) { log('Login: FALHOU | ' + e.message); }
  if (rh) await rh.fechar();
  if (process.env.GITHUB_STEP_SUMMARY) { const fs = await import('fs'); fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '### RHiD – robô de login\n\n' + linhas.map(l => '- ' + l).join('\n') + '\n'); }
  process.exit(ok ? 0 : 1);
}
