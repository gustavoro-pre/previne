// Envia UM e-mail pelo Zoho (SMTP) com anexos tirados da pasta restrita do Drive.
// Lote restrito lote-email-*.json: {"para":"a@x","cc":"b@y","assunto":"...","texto":"...","anexos":[{"arquivo":"folha-x.pdf","nome":"Nome que aparece.pdf"}]}
// MODO=teste (padrão): manda só para o próprio remetente (ZOHO_SMTP_USUARIO), ignorando para/cc do lote.
// MODO=enviar: manda para para/cc do lote. Só é disparado com o ok do usuário.
// O log público mostra só contagens e tamanhos; endereços, texto e anexos não aparecem.
import nodemailer from 'nodemailer';
import { lerRestrito, lerRestritoBuffer, salvarRestrito } from './rdo-comum.mjs';
const U = process.env.ZOHO_SMTP_USUARIO, S = process.env.ZOHO_SMTP_SENHA;
const HOST = process.env.ZOHO_SMTP_HOST || 'smtppro.zoho.com';
const MODO = process.env.MODO === 'enviar' ? 'enviar' : 'teste';
const LOTE = /^lote-email[\w.-]*\.json$/.test(process.env.LOTE || '') ? process.env.LOTE : null;
if (!U || !S) { console.log('Segredos ZOHO_SMTP_USUARIO / ZOHO_SMTP_SENHA não configurados.'); process.exit(1); }
if (!LOTE) { console.log('Lote inválido (precisa ser lote-email-*.json).'); process.exit(1); }
const lote = JSON.parse((await lerRestrito(LOTE)) || 'null');
if (!lote || !lote.assunto || !lote.texto) { console.log('Lote vazio ou sem assunto/texto.'); process.exit(1); }
const anexos = [];
for (const a of lote.anexos || []) {
  const buf = await lerRestritoBuffer(a.arquivo);
  if (!buf) { console.log('Anexo não encontrado na pasta restrita (índice ' + anexos.length + ').'); process.exit(1); }
  anexos.push({ filename: a.nome || a.arquivo, content: buf });
}
const msg = { from: U, subject: lote.assunto, text: lote.texto, attachments: anexos };
if (MODO === 'teste') { msg.to = U; msg.subject = '[TESTE] ' + lote.assunto; }
else { if (!lote.para) { console.log('Lote sem destinatário.'); process.exit(1); } msg.to = lote.para; if (lote.cc) msg.cc = lote.cc; }
const t = nodemailer.createTransport({ host: HOST, port: 465, secure: true, auth: { user: U, pass: S } });
const r = await t.sendMail(msg);
const res = { modo: MODO, lote: LOTE, enviadoEm: new Date().toISOString(), para: msg.to, cc: msg.cc || '', assunto: msg.subject, anexos: anexos.map(a => ({ nome: a.filename, bytes: a.content.length })), messageId: r.messageId, aceitos: r.accepted, recusados: r.rejected };
await salvarRestrito(LOTE.replace(/\.json$/, '-resultado.json'), JSON.stringify(res, null, 2));
console.log(`E-mail ${MODO}: ${anexos.length} anexo(s), ${anexos.reduce((s, a) => s + a.content.length, 0)} bytes, aceitos ${r.accepted.length}, recusados ${r.rejected.length}.`);
