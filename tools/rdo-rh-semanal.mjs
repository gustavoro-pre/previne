// PREVINE · E-mail semanal para o RH (pedido do Gustavo 19/12: "Sair toda segunda"), da sistemas@ para o endereço do arquivo restrito
// rdo-rh-email.json, com cópia para o destinatário do resumo das 6h. Duas listas na planilha anexa:
//  1) dias lançados no Portal RDO pela catraca que o RHiD mostra como falta (relidos no RHiD antes de enviar; o que o RH acertou sai);
//  2) saídas da usina para descontar (roleta, regra da Medição): almoço (11h–14h) que passou de 1 h e outra saída que passou de 15 min,
//     só o que passou da tolerância. Cada saída vai uma vez só.
// MODO: preparar (monta o lote de leitura do RHiD) | previa (monta e grava no Drive) | enviar.
// Repositório público: o log mostra só contagens; nomes e e-mails ficam no Drive restrito.
import { salvarRestrito, lerRestrito } from './rdo-comum.mjs';
const MODO = process.env.MODO || 'previa';
const F = s => JSON.parse(s || 'null');
const ler = async (n, def) => F(await lerRestrito(n)) ?? def;
const salvar = (n, o) => salvarRestrito(n, JSON.stringify(o, null, 1));
const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const addDia = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const brA = d => d ? d.split('-').reverse().join('/') : '';
const tit = n => String(n || '').toLowerCase().split(/\s+/).map(w => ['da', 'de', 'do', 'dos', 'das', 'e'].includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
const hm = m => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
const RHF = await ler('rdo-diario-rh-falta.json', { itens: [] });

if (MODO === 'preparar') {
  const por = new Map(); for (const x of RHF.itens || []) { const a = por.get(x.pn) || { busca: x.nome, nomeCompleto: true, pn: x.pn, de: x.data, ate: x.data }; if (x.data < a.de) a.de = x.data; if (x.data > a.ate) a.ate = x.data; por.set(x.pn, a); }
  await salvar('lote-rhid-rhsem.json', { enxuto: true, pessoas: [...por.values()] });
  console.log(`[rh] lote do RHiD: ${por.size} pessoa(s)`); process.exit(0);
}

// 1) dias lançados sem ponto: o que o RHiD agora mostra trabalhado sai da lista
const rh = await ler('res-rhid-rhsem.json', null); const fresco = rh && Date.now() - Date.parse(rh.geradoEm || rh.gerado || 0) < 6 * 3600e3;
const dias = new Map(); if (fresco) for (const q of rh.pessoas || []) if (q.pn && (q.achados || []).length === 1) for (const d of q.dias || []) dias.set(q.pn + '|' + d.data, d);
const temPonto = d => d && !((d.extras || {}).faltaDiaInteiro) && (d.batidas || []).some(b => !b.oculto && /^[ES]$/.test(b.tipo)) && !/falta/i.test(JSON.stringify(d.extras || {}));
let acertados = 0;
const faltas = (RHF.itens || []).filter(x => { if (!fresco) return true; const ok = temPonto(dias.get(x.pn + '|' + x.data)); if (ok) acertados++; return !ok; });
if (fresco) await salvar('rdo-diario-rh-falta.json', { geradoEm: new Date().toISOString(), itens: faltas });

// 2) saídas da usina (roleta na Medição): só o que passou da tolerância, cada saída uma vez
const E = await ler('rdo-rh-estado.json', { enviadas: {} });
// só quem é lançado no Portal RDO (lista do robô); fica de fora quem foi tirado (ex.: a analista) e quem não é apontado (sócios, indiretos)
const PES = new Set(((await ler('rdo-diario-pessoas.json', { pessoas: [] })).pessoas || []).map(p => String(p.pn)));
const FORA = new Set((await ler('rdo-pendencias-email.json', {})).excluirPns || []);
// Gustavo, 28/12 ("Importar e segurar"): desconto de 01/12 em diante só entra na lista depois que ele conferir (med_cfg/desc_rh: segura = 1º dia segurado, ok = { "pn|data": true })
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); const descontos = []; let segurados = 0;
if (sa.project_id) {
  const admin = (await import('firebase-admin')).default; admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
  const SEG = (await db.doc('med_cfg/desc_rh').get()).data() || {}; const segura = SEG.segura || '2026-12-01', liberado = SEG.ok || {};
  const meses = [...new Set([hoje.slice(0, 7), addDia(hoje, -35).slice(0, 7)])];
  for (const mes of meses) for (const doc of (await db.collection('med_mes').where('mes', '==', mes).get()).docs) {
    const o = doc.data();
    for (const [dd, x] of Object.entries(o.dias || {})) {
      const r = x && x.rol; const data = mes + '-' + dd; if (!r || !(+r.desc > 0) || data >= hoje || data < addDia(hoje, -35)) continue;
      if (!PES.has(String(o.pn)) || FORA.has(String(o.pn))) continue;
      const k = `${o.pn}|${data}`; if (E.enviadas[k]) continue;
      if (data >= segura && liberado[k] !== true) { segurados++; continue; }
      const sai = (r.sai || []).filter(s => +s.desc > 0);
      descontos.push({ k, pn: o.pn, nome: o.nome || '', data, saidas: sai.map(s => `${s.s}–${s.e} (${s.min} min${s.alm ? ', almoço' : ''})`).join('; '), desc: +r.desc });
    }
  }
}
descontos.sort((a, b) => String(a.nome).localeCompare(String(b.nome)) || a.data.localeCompare(b.data));

// 3) texto e planilha
const totDesc = descontos.reduce((s, x) => s + x.desc, 0);
const assunto = `Ponto RHiD da semana: ${faltas.length} dia(s) lançados sem ponto e ${descontos.length} saída(s) para descontar`;
const corpo = ['Olá,', '',
  `Seguem as conferências da semana do Portal RDO (planilha anexa):`, '',
  `1) ${faltas.length} dia(s) em que o funcionário passou na catraca da ArcelorMittal e o dia foi lançado no Portal RDO, mas o RHiD mostra falta ou não tem batida. Peço que confiram o ponto desses dias e acertem as batidas, ou confirmem a falta, antes do fechamento da folha.${fresco ? ` ${acertados} dia(s) da lista anterior já foram acertados e saíram.` : ''}`, '',
  `2) ${descontos.length} dia(s) com saída da usina no meio da jornada para descontar, somando ${hm(totDesc)}. Entra só o que passou da tolerância: no almoço (entre 11h e 14h), o que passou de 1 hora; nas outras saídas, o que passou de 15 minutos. Antes de descontar, confiram com o encarregado se a saída não foi a serviço ou para outra unidade.`, '',
  'O que for acertado sai da lista da semana seguinte.', '', 'Obrigado,', 'Robô do Portal RDO (Previne)'].join('\n');
const ExcelJS = (await import('exceljs')).default; const wb = new ExcelJS.Workbook();
const aba = (nome, cab, ls, larg) => { const ws = wb.addWorksheet(nome); const h = ws.addRow(cab); h.font = { bold: true, color: { argb: 'FFFFFFFF' } }; h.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
  for (const l of ls) ws.addRow(l); cab.forEach((_, j) => { ws.getColumn(j + 1).width = larg[j] || 14; ws.getColumn(j + 1).alignment = { wrapText: true, vertical: 'top' }; }); ws.views = [{ state: 'frozen', ySplit: 1 }]; ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cab.length } }; };
aba('Lançados sem ponto', ['Funcionário', 'OM', 'Data', 'Horário na catraca (lançado)', 'RDS', 'O que fazer'],
  faltas.map(x => [tit(x.nome), x.om, brA(x.data), x.catraca, x.rds, 'Acertar o ponto no RHiD ou confirmar a falta']), [36, 14, 12, 18, 16, 44]);
aba('Saídas para descontar', ['Funcionário', 'Matrícula', 'Data', 'Saídas da usina', 'Minutos para descontar', 'Horas para descontar'],
  descontos.map(x => [tit(x.nome), x.pn, brA(x.data), x.saidas, x.desc, hm(x.desc)]), [36, 12, 12, 60, 14, 14]);
const xlsx = Buffer.from(await wb.xlsx.writeBuffer()); const anexo = `Ponto RHiD da semana ${hoje}.xlsx`;
await salvarRestrito(`previa-rh-semanal-${hoje}.txt`, `Assunto: ${assunto}\n\n${corpo}`, 'text/plain');
await salvarRestrito(anexo, xlsx, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
console.log(`[rh] dias sem ponto ${faltas.length} (acertados ${acertados}${fresco ? '' : ', RHiD não relido'}) · saídas para descontar ${descontos.length} · seguradas até o Gustavo conferir ${segurados}`);
if (MODO !== 'enviar') process.exit(0);

const U = process.env.SISTEMAS_SMTP_USUARIO, S = process.env.SISTEMAS_SMTP_SENHA;
const para = String((await ler('rdo-rh-email.json', {})).para || '').trim();
if (!U || !S) { console.log('::warning title=E-mail ao RH::Segredos SISTEMAS_SMTP_USUARIO / SISTEMAS_SMTP_SENHA ausentes: e-mail NÃO enviado.'); process.exit(0); }
if (!/^[^@\s,;]+@[^@\s,;]+$/.test(para)) { console.log('::warning title=E-mail ao RH::Destinatário não configurado: e-mail NÃO enviado.'); process.exit(0); }
if (E.enviadoEm === hoje) { console.log('já enviado hoje'); process.exit(0); }
let cc = ''; try { const r = await ler('_resumo_email.json', null); cc = String((r || {}).para || '').trim(); } catch {}
if (!cc) try { const { google } = await import('googleapis'); const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] });
  const drive = google.drive({ version: 'v3', auth }); const RAIZ = '0ACuRCZbhwVvDUk9PVA';
  const id = (await drive.files.list({ q: `name='_resumo_email.json' and '${RAIZ}' in parents and trashed=false`, corpora: 'drive', driveId: RAIZ, includeItemsFromAllDrives: true, supportsAllDrives: true, fields: 'files(id)' })).data.files[0]?.id;
  if (id) cc = String(((await drive.files.get({ fileId: id, alt: 'media', supportsAllDrives: true }, { responseType: 'json' })).data || {}).para || '').trim(); } catch {}
if (!/^[^@\s,;]+@[^@\s,;]+$/.test(cc)) cc = '';
const nodemailer = (await import('nodemailer')).default;
const msg = { from: `PREVINE Sistemas <${U}>`, to: para, ...(cc ? { cc } : {}), subject: assunto, text: corpo, attachments: [{ filename: anexo, content: xlsx }] };
let ok = null, erro = null;
for (const host of [process.env.SISTEMAS_SMTP_HOST, 'smtppro.zoho.com', 'smtp.zoho.com'].filter(Boolean)) {
  try { ok = await nodemailer.createTransport({ host, port: 465, secure: true, auth: { user: U, pass: S } }).sendMail(msg); break; } catch (e) { erro = e; if (!/auth|535|invalid/i.test(String(e.message))) break; } }
if (!ok) { console.log('::error title=E-mail ao RH::não saiu: ' + String(erro && erro.message || erro).slice(0, 80)); process.exit(1); }
for (const x of descontos) E.enviadas[x.k] = hoje;
E.enviadoEm = hoje; await salvar('rdo-rh-estado.json', E);
console.log(`e-mail ao RH enviado · ${faltas.length} dias sem ponto · ${descontos.length} saídas`);
