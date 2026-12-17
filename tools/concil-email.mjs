// E-mail diário da conciliação (pedido do Gustavo 17/12: "O resumo todo dia e todas pendências acumuladas").
// Sai pelo Zoho (ZOHO_SMTP_*). Destinatário único, guardado no Drive compartilhado restrito (_concil_email.json: {"para": "..."}), nunca no repositório.
// Conteúdo: resumo da última rodada + lista acumulada (a mesma de Financeiro › Aprovações, sem pagamentos a pessoas) + contagem de pagamentos a pessoas e o link da planilha restrita.
// MODO=teste: assunto com [TESTE]. Log público: só contagens.
import admin from 'firebase-admin'; import nodemailer from 'nodemailer'; import { google } from 'googleapis';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const U = process.env.ZOHO_SMTP_USUARIO, S = process.env.ZOHO_SMTP_SENHA, HOST = process.env.ZOHO_SMTP_HOST || 'smtppro.zoho.com';
if (!U || !S) { console.log('Segredos ZOHO_SMTP_USUARIO / ZOHO_SMTP_SENHA não configurados.'); process.exit(1); }
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] });
const drive = google.drive({ version: 'v3', auth }); const PASTA = '0ACuRCZbhwVvDUk9PVA';
const idCfg = (await drive.files.list({ q: `name='_concil_email.json' and '${PASTA}' in parents and trashed=false`, corpora: 'drive', driveId: PASTA, includeItemsFromAllDrives: true, supportsAllDrives: true, fields: 'files(id)' })).data.files[0]?.id;
const cfg = idCfg ? (await drive.files.get({ fileId: idCfg, alt: 'media', supportsAllDrives: true }, { responseType: 'json' })).data : null;
const para = String(cfg?.para || '').trim();
if (!/^[^@\s,;]+@[^@\s,;]+$/.test(para)) { console.log('Destinatário não configurado (um único endereço em _concil_email.json).'); process.exit(1); }
const a = (await db.doc('fin_aprov/concil_pendentes').get()).data(), u = (await db.doc('config/concil_ultima').get()).data();
if (!a || !u) { console.log('Sem lista de conciliação ainda.'); process.exit(1); }
const pes = a.pessoal || {};
const hoje = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const linhas = [
  `Conciliação bancária no Conta Azul — ${hoje}`, '',
  'RESUMO DA ÚLTIMA RODADA',
  ...Object.entries(u.rodada || {}).map(([k, t]) => `- ${k}: ${t.conciliados} conciliado(s) agora${t.erros ? `, ${t.erros} erro(s)` : ''}; ${t.pendentes ?? '?'} pendente(s) no Conta Azul`),
  '', `PENDÊNCIAS ACUMULADAS PARA VOCÊ DECIDIR: ${u.decidir}`,
  ...Object.entries(u.porConta || {}).map(([k, n]) => `- ${k}: ${n}${pes[k] != null ? ` (dos quais ${pes[k]} são pagamentos a pessoas: só na planilha restrita)` : ''}`),
  '', `Planilha restrita (inclui os pagamentos a pessoas; coluna "Decisão do Gustavo"): ${a.link || ''}`,
  'No portal: Financeiro › Aprovações › "Conciliação".', '',
  'Regra do robô: concilia sozinho, às 07h46 e 13h46, só o que já tem lançamento e casa com clareza (valor igual, data a até 10 dias, mesmo favorecido, um para um). Não cria lançamento.',
  '', '==================== LISTA (sem pagamentos a pessoas) ====================', '',
  String(a.det || '').replace(/^Última rodada[^\n]*\n\n/, '')];
const teste = process.env.MODO === 'teste';
const t = nodemailer.createTransport({ host: HOST, port: 465, secure: true, auth: { user: U, pass: S } });
const r = await t.sendMail({ from: U, to: para, subject: `${teste ? '[TESTE] ' : ''}Conciliação ${hoje}: ${u.decidir} pendência(s) para decidir`, text: linhas.join('\n') });
await db.doc('config_priv/concil_email_ult').set({ em: new Date().toISOString(), modo: teste ? 'teste' : 'diario', aceitos: r.accepted.length, recusados: r.rejected.length, messageId: r.messageId });
console.log(`[e-mail conciliação] ${teste ? 'teste' : 'diário'} | linhas ${linhas.join('\n').split('\n').length} | aceitos ${r.accepted.length} | recusados ${r.rejected.length}`);
