// PREVINE · Portal RDO: rascunho do de acordo dos dias lançados pelo horário previsto (abono do cliente / home office).
// Pedido do Gustavo 20/12: "Esse e-mail tem que ficar no rascunho pra mim enviar" · "Sim, na sistemas@".
// O robô NUNCA envia este e-mail: só grava a mensagem na pasta Rascunhos da sistemas@ (IMAP APPEND), com o e-mail/PDF da área anexo.
// Sem os segredos da sistemas@, grava o .eml na pasta restrita do Drive e tenta os Rascunhos na próxima rodada.
// Repositório público: o log mostra só contagens.
import { salvarRestrito, lerRestrito, lerDrivePorId } from './rdo-comum.mjs';
const F = s => JSON.parse(s || 'null');
const ler = async (n, def) => F(await lerRestrito(n)) ?? def;
const U = process.env.SISTEMAS_SMTP_USUARIO, S = process.env.SISTEMAS_SMTP_SENHA;
const br = d => (d || '').slice(0, 10).split('-').reverse().join('/');
const hojeBR = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);

const AC = await ler('rdo-diario-de-acordo.json', { itens: [] });
const EST = await ler('rdo-abono-rascunho-estado.json', { feitos: {} });
const CFG = await ler('rdo-abono-email.json', {});
const pend = (AC.itens || []).filter(f => f.abono && f.rds && !EST.feitos[f.rds]);
if (!pend.length) { console.log('[abono] nenhum dia novo para o rascunho do de acordo'); process.exit(0); }

const qual = f => f.abono.sigla === 'HOF' ? 'home office' : 'abono do cliente';
pend.sort((a, b) => (a.nome || '').localeCompare(b.nome || '') || a.data.localeCompare(b.data));
const linhas = pend.map(f => `- ${f.nome} (matrícula ${f.mat}, OM ${f.om}): ${br(f.data)}, ${f.ini} às ${f.fim}, ${qual(f)}` +
  `${f.abono.autorizado_por ? ' autorizado por ' + f.abono.autorizado_por : ''}${f.abono.de_acordo_em ? ' (e-mail de ' + br(f.abono.de_acordo_em) + ')' : ''}. RDS ${f.rds}.`);
const tipos = [...new Set(pend.map(qual))];
const texto = ['Prezados,', '',
  `Seguem os apontamentos lançados pelo horário previsto, com restrição, referentes a ${tipos.join(' e ')} autorizado pela área, para o de acordo:`, '',
  ...linhas, '', 'Em anexo, o e-mail da área com a autorização.', '', 'Atenciosamente,', 'Gustavo'].join('\n');

// anexos: PDF do de acordo gravado pelo robô de documentos e, se houver, o e-mail original da área (lido na caixa da sistemas@)
const anexos = []; const vistos = new Set(); let semAnexo = 0;
for (const f of pend) {
  const id = f.abono.pdf_drive_id; if (!id) { semAnexo++; continue; } if (vistos.has(id)) continue; vistos.add(id);
  const a = await lerDrivePorId(id); if (a) anexos.push({ filename: f.abono.pdf_nome || a.nome || `de-acordo-${f.pn}-${f.data}.pdf`, content: a.buf, contentType: a.mime || 'application/pdf' }); else semAnexo++;
}
let imap = null;
async function conectar() {
  if (!U || !S) return null; const { ImapFlow } = await import('imapflow');
  for (const host of [process.env.SISTEMAS_IMAP_HOST, 'imappro.zoho.com', 'imap.zoho.com'].filter(Boolean)) {
    const c = new ImapFlow({ host, port: 993, secure: true, auth: { user: U, pass: S }, logger: false });
    try { await c.connect(); return c; } catch (e) { if (!/auth|login|credential/i.test(String(e.message))) break; }
  }
  return null;
}
imap = await conectar();
if (imap) {
  const ids = [...new Set(pend.map(f => f.abono.email_origem_id).filter(x => /^<?[^\s<>@]+@[^\s<>]+>?$/.test(x || '')))];
  for (const mid of ids) {
    try { const lk = await imap.getMailboxLock('INBOX'); try {
      const uids = await imap.search({ header: { 'message-id': mid.replace(/^<|>$/g, '') } }, { uid: true });
      if (uids && uids.length) { const m = await imap.fetchOne(String(uids[0]), { source: true }, { uid: true }); if (m && m.source) anexos.push({ filename: 'email-da-area.eml', content: m.source, contentType: 'message/rfc822' }); }
    } finally { lk.release(); } } catch {}
  }
}
const MailComposer = (await import('nodemailer/lib/mail-composer/index.js')).default;
const msg = { from: U || 'sistemas@previneeletrica.com.br', to: CFG.para || 'medicaoamsf@arcelormittal.com', cc: CFG.cc || 'adm@previneeletrica.com.br',
  subject: `De acordo - apontamentos pelo horário previsto (${tipos.join(' / ')})`, text: texto, attachments: anexos, date: new Date() };
const raw = await new MailComposer(msg).compile().build();

let onde = null;
if (imap) {
  try {
    const caixas = await imap.list(); const dr = caixas.find(b => b.specialUse === '\\Drafts') || caixas.find(b => /^(drafts|rascunhos)$/i.test(b.name));
    if (dr) { await imap.append(dr.path, raw, ['\\Draft', '\\Seen']); onde = 'Rascunhos da sistemas@'; }
  } catch (e) { console.log('::warning title=Rascunho do de acordo::Não consegui gravar nos Rascunhos da sistemas@: ' + String(e.message || e).replace(/[\w.+-]+@[\w.-]+/g, '<e-mail>').slice(0, 120)); }
  try { await imap.logout(); } catch {}
}
if (onde) {
  for (const f of pend) EST.feitos[f.rds] = { em: hojeBR, onde };
  EST.ultimo = { em: new Date().toISOString(), n: pend.length, anexos: anexos.length };
} else {
  // sem acesso à caixa: deixa o .eml na pasta restrita (sempre com todos os dias que ainda não foram para os Rascunhos)
  await salvarRestrito('Rascunho de acordo abono e home office (robo).eml', raw, 'message/rfc822');
  onde = 'pasta restrita do Drive (.eml)';
  if (!U || !S) console.log('::warning title=Rascunho do de acordo::Segredos da sistemas@ ausentes: rascunho gravado só no Drive (.eml), não nos Rascunhos.');
}
EST.pendenteDrive = onde.startsWith('pasta') ? pend.map(f => f.rds) : [];
await salvarRestrito('rdo-abono-rascunho-estado.json', JSON.stringify(EST, null, 1));
console.log(`[abono] rascunho do de acordo com ${pend.length} dia(s), ${anexos.length} anexo(s)${semAnexo ? `, ${semAnexo} sem PDF da área` : ''}: ${onde}. Nada foi enviado.`);
