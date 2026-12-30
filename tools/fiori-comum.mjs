// PREVINE · Fiori da ArcelorMittal: partes comuns do acesso SÓ LEITURA.
// Repositório público: nada aqui imprime usuário, senha, nome, matrícula ou texto de pessoa. Só categorias e contagens.
const DOM = /(^|\.)arcelormittal\.com\.br$/i;
export const URL0 = 'https://sapfiori.arcelormittal.com.br/sap/bc/ui5_ui5/ui2/ushell/shells/abap/Fiorilaunchpad.html?sap-language=PT';
export const credencial = n => { const u = process.env['FIORI_USUARIO_' + n] || '', s = process.env['FIORI_SENHA_' + n] || ''; return { u: u.trim(), s: s.trim(), aparou: u !== u.trim() || s !== s.trim(), falta: [!u.trim() && 'FIORI_USUARIO_' + n, !s.trim() && 'FIORI_SENHA_' + n].filter(Boolean) }; };
export const limpador = c => { const v = [c.u, c.s].filter(Boolean).flatMap(x => [x, encodeURIComponent(x), JSON.stringify(x).slice(1, -1), Buffer.from(x).toString('base64')]); return t => { let r = String(t ?? ''); for (const x of v) r = r.split(x).join('***'); return r; }; };
const seguro = u => { try { const x = new URL(u); return x.protocol === 'https:' && DOM.test(x.hostname); } catch { return false; } };

// Trava de leitura: só passa GET/HEAD, o envio do próprio login e lotes OData sem nenhuma gravação. O resto é cortado antes de sair.
export async function travaLeitura(ctx, cont) {
  await ctx.route('**/*', async rt => {
    const r = rt.request(), m = r.method(), u = r.url();
    if (/^(data|blob):/.test(u)) return rt.continue();
    if (!seguro(u) && (r.isNavigationRequest() || m !== 'GET')) { cont.fora++; return rt.abort(); }
    if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return rt.continue();
    if (m === 'POST' && cont.login === 1 && /sap-system-login/.test(r.postData() || '') && r.isNavigationRequest()) { cont.login = 2; return rt.continue(); }
    if (m === 'POST' && /\/\$batch(\?|$)/.test(u)) { const b = r.postData() || ''; if (b && !/multipart\/mixed;\s*boundary=("?)changeset/i.test(b) && !/^(POST|PUT|PATCH|MERGE|DELETE)\s/mi.test(b)) return rt.continue(); }
    cont.cortadas++; cont.lista.push(m + ' ' + u.replace(/\?.*/, '').replace(/\([^)]*\)/g, '(…)').slice(-90)); return rt.abort();
  });
}

// UMA tentativa. Devolve 'entrou' ou o motivo da parada (nunca o texto da tela).
export async function entrar(p, c, cont) {
  await p.goto(URL0, { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForTimeout(6000);
  if (!seguro(p.url())) return 'site desviou do domínio';
  const f = p.locator('form#LOGIN_FORM'); if (!(await f.count()) || !seguro(await f.evaluate(x => x.action))) return 'tela de entrada diferente';
  const iu = p.locator('#USERNAME_FIELD-inner'), is = p.locator('#PASSWORD_FIELD-inner');
  // aviso só de cookies estritamente necessários ("Ok, Entendi."): os campos ficam travados até ele ser fechado
  const ck = p.locator('#zMsgCookieLGPDBtnId'); if (await ck.isVisible().catch(() => false)) { if (!/somente cookies estritamente necess[aá]rios/i.test(await p.locator('#zMsgCookieLGPDId').innerText())) return 'aviso de cookies diferente'; await ck.click(); await p.waitForTimeout(1500); }
  if (await iu.isDisabled()) return 'campos travados; nada foi enviado';
  await iu.fill(c.u); await is.fill(c.s);
  if ((await iu.inputValue()).toUpperCase() !== c.u.toUpperCase() || (await is.inputValue()) !== c.s) return 'campo não aceitou o valor; nada foi enviado';
  cont.login = 1; await is.press('Enter').catch(() => {}); await p.waitForTimeout(3000);
  if (cont.login === 1) await p.locator('#LOGIN_LINK').click({ timeout: 5000 }).catch(() => {});
  for (let k = 0; k < 14; k++) {
    await p.waitForTimeout(4000); if (!seguro(p.url())) return 'site desviou do domínio';
    const t = (await p.locator('body').innerText().catch(() => '')) || '', naEntrada = await p.locator('#PASSWORD_FIELD-inner').isVisible().catch(() => false);
    const novaSenha = await p.locator('input[type=password]').count().catch(() => 0) > 1 || /nova senha|repetir senha|new password/i.test(t);
    if (novaSenha && !(naEntrada && /Logon/.test(t) && !/nova senha|new password/i.test(t))) return 'pede troca de senha';
    if (/captcha|n[aã]o sou um rob|not a robot/i.test(t)) return 'verificação de robô';
    if (/c[oó]digo de (verifica|acesso|seguran)|token|autenticador|one-time|passcode/i.test(t)) return 'pede código';
    if (naEntrada) { if (k < 2) continue; return cont.login !== 2 ? 'login não foi enviado' : /bloquead|locked/i.test(t) ? 'usuário bloqueado' : /expirad|expired/i.test(t) ? 'senha vencida' : /incorret|inv[aá]lid|n[aã]o (est[aá]|foi) corret|incorrect|repita|falh/i.test(t) ? 'usuário ou senha recusados' : 'voltou para a entrada sem mensagem conhecida'; }
    if (/(aceito|concordo|li e) .{0,40}(termo|pol[ií]tica)/i.test(t)) return 'pede aceite de termos';
    if (await p.evaluate(() => !!(window.sap && sap.ushell && sap.ushell.Container)).catch(() => false)) { await p.waitForTimeout(10000); return 'entrou'; }
  }
  return 'tela desconhecida depois do login';
}
export async function sair(ctx) { try { await ctx.request.get('https://sapfiori.arcelormittal.com.br/sap/public/bc/icf/logoff', { timeout: 20000 }); } catch {} }
