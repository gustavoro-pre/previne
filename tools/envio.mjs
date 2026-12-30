// PREVINE · Envio de mensagem para uma pessoa, separado de quem decide o que mandar. Um canal = { nome, ligado, destino(funcionario), pronto(), enviar({ para, assunto, texto }), espera() }.
// Hoje: e-mail da sistemas@ (Secrets SISTEMAS_SMTP_USUARIO / SISTEMAS_SMTP_SENHA; sem eles, ligado = false e nada sai). Outro canal (WhatsApp) entra em CANAIS com as mesmas funções; quem usa não muda.
// enviar devolve: 'ok' · 'destino' (o endereço não recebe: não repetir hoje) · 'fora' (serviço fora do ar ou senha recusada: parar a rodada)
export const emailOk = v => { const e = String(v ?? '').trim().toLowerCase(); return /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[a-z]{2,}$/.test(e) ? e : ''; };
export function canalEmail(env = process.env, criar = async o => (await import('nodemailer')).default.createTransport(o)) {
  const U = env.SISTEMAS_SMTP_USUARIO, S = env.SISTEMAS_SMTP_SENHA; let t = null;
  return { nome: 'email', ligado: !!(U && S), destino: f => emailOk(f.email), max: 60, espera: () => new Promise(r => setTimeout(r, 3000 + Math.random() * 3000)),
    async pronto() { if (!U || !S) return false; for (const host of [env.SISTEMAS_SMTP_HOST, 'smtppro.zoho.com', 'smtp.zoho.com'].filter(Boolean)) { try { const x = await criar({ host, port: 465, secure: true, auth: { user: U, pass: S } }); await x.verify(); t = x; return true; } catch (_) {} } return false; },
    async enviar({ para, assunto, texto }) { if (!t) return 'fora'; try { await t.sendMail({ from: { name: 'PREVINE', address: U }, to: para, subject: assunto, text: texto }); return 'ok'; }
      catch (e) { return e && (e.code === 'EENVELOPE' || (e.responseCode >= 550 && e.responseCode <= 553)) ? 'destino' : 'fora'; } } };
}
export const CANAIS = { email: canalEmail };
