// PREVINE · Resumo diário das 6h (pedido do Gustavo 17/12). Um e-mail só, da sistemas@previneeletrica.com.br (SISTEMAS_SMTP_USUARIO / SISTEMAS_SMTP_SENHA, Zoho, porta 465)
// para o destinatário guardado no Drive compartilhado restrito (_resumo_email.json ou _concil_email.json: {"para": "..."}), nunca no repositório.
// Sem os Secrets ou sem destinatário: não envia (grava a prévia no Drive restrito). Só este resumo sai sem ok prévio; qualquer outro e-mail continua precisando do ok do Gustavo.
// Blocos: rodadas das 5h (aviso se falhou ou não rodou), notas fiscais, Portal RDO, faturamento por contrato/OM/funcionário (planilha anexa), atestados, conciliação, RHiD.
// MODO=teste: envia na hora, assunto com [TESTE]. MODO=previa: não envia. Log público: só contagens.
import admin from 'firebase-admin'; import nodemailer from 'nodemailer'; import ExcelJS from 'exceljs'; import { google } from 'googleapis';
import { salvarRestrito } from './rdo-comum.mjs';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const MODO = process.env.MODO || 'diario';
// espera até 06h00 (Brasília) no envio agendado
if (MODO === 'diario') { const alvo = new Date(); alvo.setUTCHours(9, 0, 0, 0); const falta = alvo - Date.now(); if (falta > 0 && falta < 20 * 60e3) await new Promise(r => setTimeout(r, falta)); }
const agora = new Date(), hoje = new Date(agora - 3 * 3600e3).toISOString().slice(0, 10);
const ontem = new Date(Date.parse(hoje + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
const br = d => String(d || '').slice(0, 10).split('-').reverse().join('/');
const hBR = iso => iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
const brl = v => (+v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const h2 = v => (+v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const ler = async p => ((await db.doc(p).get()).data() || null);
const nk = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
const T = []; const avisos = []; const cont = {};
const bloco = (titulo, linhas) => { T.push('', '■ ' + titulo.toUpperCase(), ...linhas); };

// 0) rodadas das 5h
const rod = (await ler('config/rodadas')) || {};
const ESPERADAS = [['roleta-drive', 'Roletas (04h40)'], ['medicao-drive', 'Medição portalRDO (04h45)'], ['ca-contaia', 'Conta Azul – CONTA IA (05h01)'], ['rdo-auto', 'Portal RDO – simulação (05h03)'], ['ca-concil', 'Conciliação bancária (05h06)']];
const lRod = [];
for (const [k, t] of ESPERADAS) { const r = rod[k]; const hojeRodou = r && (agora - Date.parse(r.em)) < 8 * 3600e3;
  const s = !r ? 'nunca registrou' : !hojeRodou ? `não rodou hoje (última: ${hBR(r.em)})` : r.status === 'ok' ? `ok (${hBR(r.em)})` : `FALHOU (${hBR(r.em)})`;
  if (!/^ok/.test(s)) avisos.push(`${t}: ${s}`); lRod.push(`- ${t}: ${s}`); }
bloco('Rodadas da madrugada', lRod);

// 1) notas fiscais
{ const L = []; const est = (await ler('config_priv/contaia_estado')) || {}; const ult = (await ler('config_priv/resumo_ult')) || {};
  const feitos = Object.keys(est.feitos || {}).length, sv = Object.keys(est.svFeitos || {}).length;
  cont.contaiaFeitos = feitos; cont.svFeitos = sv;
  L.push(`- CONTA IA (documentos anexados aos lançamentos pelo robô): ${ult.contaiaFeitos != null ? Math.max(0, feitos - ult.contaiaFeitos) + ' desde o último resumo' : 'primeira contagem'} (total ${feitos})${(typeof est.falhas === 'number' ? est.falhas : Object.keys(est.falhas || {}).length) ? ` · ${typeof est.falhas === 'number' ? est.falhas : Object.keys(est.falhas).length} documento(s) com falha` : ''}`);
  if (ult.svFeitos != null && sv - ult.svFeitos > 0) L.push(`- Sem vínculo anexados/criados: ${sv - ult.svFeitos}`);
  const nf = (await ler('config_priv/nfe_gerar_res')) || {}; const rec = Object.values(nf.notas || {}).filter(n => agora - Date.parse(n.quando || 0) < 26 * 3600e3);
  L.push(`- NF-e de compra geradas pelo robô (24 h): ${rec.filter(n => n.status === 'gerada').length}${rec.some(n => n.status === 'falha') ? ` · com erro: ${rec.filter(n => n.status === 'falha').length}` : ''}`);
  const pend = (await db.collection('fin_aprov').where('status', '==', 'pendente').get()).docs.map(d => d.data());
  L.push(`- Aguardando seu OK em Financeiro › Aprovações: ${pend.length}${pend.length ? ' — ' + pend.slice(0, 8).map(p => p.titulo || '(sem título)').join('; ') : ''}`);
  const ca = await ler('config_priv/resumo_ca');
  if (!ca || agora - Date.parse(ca.em) > 6 * 3600e3) { L.push('- NFS-e do mês à ArcelorMittal: sem dados (a leitura do Conta Azul não rodou hoje)'); avisos.push('Leitura do Conta Azul para o resumo não rodou'); }
  else {
    L.push(ca.nfse ? `- NFS-e emitidas pelo próprio Conta Azul à ArcelorMittal no mês: ${ca.nfse.arcelor} nota(s), ${brl(ca.nfse.valorArcelor)}${Object.keys(ca.nfse.status || {}).length ? ' (' + Object.entries(ca.nfse.status).map(([k, n]) => k + ' ' + n).join(', ') + ')' : ''}` : '- NFS-e emitidas pelo Conta Azul: a API não respondeu');
    if (ca.receber) { const r = ca.receber;
      L.push(`- NFS à ArcelorMittal lançadas no Conta Azul com competência no mês: ${r.arcelor}${r.nfs?.length ? ' (NFS ' + r.nfs.join(', ') + ')' : ''} · ${brl(r.valor)} · recebido ${brl(r.recebido)} · em aberto ${brl(r.emAberto)}`);
      Object.entries(r.porUnidade || {}).forEach(([k, v]) => L.push(`    · ${k}: ${brl(v)}`));
      if (r.vencido?.n) L.push(`- ArcelorMittal vencido e não recebido (12 meses): ${r.vencido.n} parcela(s), ${brl(r.vencido.valor)}`); }
    ca.erros.forEach(e => L.push('- erro: ' + e)); }
  bloco('Notas fiscais', L); }

// 2) Portal RDO + 3) faturamento (med_mes do mês)
const mes = ontem.slice(0, 7);
const MM = (await db.collection('med_mes').where('mes', '==', mes).get()).docs.map(d => d.data());
const ls = (await db.collection('med_lista').get()).docs.filter(d => d.id <= mes).sort((a, b) => b.id.localeCompare(a.id))[0];
const LI = ls ? ls.data().pessoas || {} : {};
const contrato = li => { const t = nk([li?.unidade, li?.area, li?.subarea].join(' ')); return /TREFIL/.test(t) ? '4300 Trefilaria' : /RESEND/.test(t) ? '4200 Resende' : /BARRA|\bBM\b/.test(t) ? '4100 Barra Mansa' : 'sem contrato na lista'; };
{ const L = []; const mi = await ler('config/medicao_imp');
  let n = 0, comHE = 0, semHE = 0, comRh = 0, geRh = 0, comRol = 0, geRol = 0, rep = 0;
  for (const p of MM) { const x = (p.dias || {})[ontem.slice(8, 10)]; if (!x || !x.med) continue; const m = x.med; if (m.nRep) rep++; if (!m.n) continue; n++;
    (m.he1 || m.he2 || m.he3) ? comHE++ : semHE++;
    if (x.pto && x.pto.h) { comRh++; if (m.h + 0.01 >= x.pto.h) geRh++; } if (x.rol && x.rol.h) { comRol++; if (m.h + 0.01 >= x.rol.h) geRol++; } }
  L.push(`- Lançado no portal em ${br(ontem)}: ${n} pessoa(s) · com HE ${comHE} · sem HE ${semHE}${rep ? ` · ${rep} com reprovação` : ''}`);
  L.push(comRh ? `- Medido ≥ RHiD: ${Math.round(100 * geRh / comRh)}% (${geRh} de ${comRh})` : '- Medido ≥ RHiD: sem dados do RHiD (o ponto ainda não entra automático)');
  if (comRol) L.push(`- Medido ≥ roleta: ${Math.round(100 * geRol / comRol)}% (${geRol} de ${comRol})`);
  let ultDia = ''; for (const p of MM) for (const [dd, x] of Object.entries(p.dias || {})) if (x.med && mes + '-' + dd > ultDia) ultDia = mes + '-' + dd;
  L.push(`- Dados do portalRDO lidos do Drive em ${hBR(mi?.ultima)}; último dia com medição em ${br(mes + '-01').slice(3)}: ${ultDia ? br(ultDia) : 'nenhum'} (só entra o que foi exportado para o Drive)`);
  if (!ultDia || ultDia < ontem) avisos.push(`Medição do portalRDO desatualizada (último dia: ${ultDia ? br(ultDia) : 'nenhum no mês'})`);
  const ra = await ler('config/rdo_auto');
  if (ra?.montagem && agora - Date.parse(ra.montagem.em) < 8 * 3600e3) { const m = ra.montagem;
    L.push(`- Robô (simulação, nada gravado): pendentes dos últimos 7 dias ${m.pendentes} (com HE ${m.comHE}, sem HE ${m.semHE}) · rascunhos de de acordo ${m.rascunhos} (no Drive restrito, não enviados)`);
    Object.entries(m.motivos || {}).forEach(([k, v]) => L.push(`    · ${k}: ${v}`));
    if (!m.lista) { L.push('    · SEM a lista de ativos com OM no portal (med_lista vazia): o robô não tem quem apontar'); avisos.push('Portal RDO: falta a lista de funcionários com OM do mês'); }
    if (!m.roletaNaJanela) { L.push('    · SEM roleta dos últimos 7 dias no portal: o robô não tem os horários'); avisos.push('Portal RDO: roleta dos últimos 7 dias não chegou'); }
    if (m.semContrato) L.push(`    · ${m.semContrato} pessoa(s) da lista sem contrato identificado pela unidade`); }
  if (ra?.ultima && ra.ultima.dia === hoje) { for (const [mt, s] of Object.entries(ra.ultima.sim || {})) L.push(`- Simulação ${mt}: ${s.calculados ?? 0} de ${s.itens} calculados pelo portal${s.comRestricaoCatraca ? `, ${s.comRestricaoCatraca} com restrição de catraca` : ''}${s.semResultado ? ' · SEM RESULTADO' : ''}${s.erros && Object.keys(s.erros).length ? ' · erros: ' + Object.entries(s.erros).map(([k, v]) => k + ' ' + v).join(', ') : ''}`);
    L.push(`- Manhãs seguidas sem erro: ${ra.manhasOkSeguidas || 0} de 3 (lançar continua DESLIGADO até você liberar)`); if (!ra.ultima.ok) avisos.push('Simulação do Portal RDO com erro'); }
  else L.push('- Simulação do robô: não rodou hoje');
  bloco('Portal RDO', L); }
const wb = new ExcelJS.Workbook();
{ const L = []; const C = {}, O = {}, F = {};
  for (const p of MM) { const li = LI[p.pn]; const ct = contrato(li);
    for (const [dd, x] of Object.entries(p.dias || {})) { const m = x.med; if (!m) continue; const d = mes + '-' + dd; if (d > ontem) continue;
      const c = C[ct] = C[ct] || { h: 0, val: 0, rep: 0, pessoas: new Set() }; c.h += m.h; c.val += m.val; c.rep += m.valRep || 0; c.pessoas.add(p.pn);
      const f = F[p.pn] = F[p.pn] || { nome: p.nome || li?.nome || '', pn: p.pn, ct, h: 0, val: 0, rep: 0, dias: 0 }; f.h += m.h; f.val += m.val; f.rep += m.valRep || 0; if (m.n) f.dias++;
      const th = Object.values(m.oms || {}).reduce((s, v) => s + v, 0);
      for (const [om, h] of Object.entries(m.oms || {})) { const o = O[om] = O[om] || { om, ct, h: 0, val: 0, pessoas: new Set() }; o.h += h; o.val += th ? m.val * h / th : 0; o.pessoas.add(p.pn); } } }
  const ord = ['4200 Resende', '4300 Trefilaria', '4100 Barra Mansa'];
  for (const k of [...ord, ...Object.keys(C).filter(k => !ord.includes(k))]) { const c = C[k];
    L.push(c ? `- ${k}: ${brl(c.val)} · ${h2(c.h)} h · ${c.pessoas.size} pessoa(s)${c.rep ? ` · reprovado ${brl(c.rep)}` : ''}` : `- ${k}: sem medição no mês`); }
  L.push(`- Total ${br(mes + '-01').slice(3)} até ${br(ontem)}: ${brl(Object.values(C).reduce((s, c) => s + c.val, 0))}`);
  const top = Object.values(O).sort((a, b) => b.val - a.val).slice(0, 10);
  if (top.length) { L.push('- Maiores OMs do mês:'); top.forEach(o => L.push(`    · OM ${o.om} (${o.ct.split(' ')[0]}): ${brl(o.val)} · ${h2(o.h)} h · ${o.pessoas.size} pessoa(s)`)); }
  L.push('- Por OM e por funcionário: planilha anexa.');
  const aba = (nome, cols, rows) => { const ws = wb.addWorksheet(nome); ws.columns = cols.map(([header, key, width, numFmt]) => ({ header, key, width, style: numFmt ? { numFmt } : {} })); rows.forEach(r => ws.addRow(r)); ws.getRow(1).font = { bold: true }; ws.views = [{ state: 'frozen', ySplit: 1 }]; };
  const R$ = '"R$" #,##0.00', HH = '#,##0.0';
  aba('Contratos', [['Contrato', 'ct', 22], ['Valor medido', 'val', 16, R$], ['Horas', 'h', 10, HH], ['Pessoas', 'n', 9], ['Valor reprovado', 'rep', 16, R$]], Object.entries(C).map(([ct, c]) => ({ ct, val: c.val, h: c.h, n: c.pessoas.size, rep: c.rep })));
  aba('OMs', [['OM', 'om', 16], ['Contrato', 'ct', 20], ['Valor medido (rateado pelas horas)', 'val', 18, R$], ['Horas', 'h', 10, HH], ['Pessoas', 'n', 9]], Object.values(O).sort((a, b) => b.val - a.val).map(o => ({ ...o, n: o.pessoas.size })));
  aba('Funcionários', [['Nome', 'nome', 36], ['PN', 'pn', 12], ['Contrato', 'ct', 20], ['Dias lançados', 'dias', 9], ['Horas', 'h', 10, HH], ['Valor medido', 'val', 16, R$], ['Valor reprovado', 'rep', 16, R$]], Object.values(F).sort((a, b) => b.val - a.val));
  cont.faturamentoPessoas = Object.keys(F).length;
  bloco(`Faturamento por contrato (medição do portalRDO, ${br(mes + '-01').slice(3)})`, L); }

// 4) atestados
{ const a = await ler('config/rhid_documentos');
  bloco('Atestados', a && Array.isArray(a.atestados) ? [`- ${a.atestados.length} atestado(s) recebido(s) (lido em ${hBR(a.em)})`, ...a.atestados.slice(0, 30).map(x => `    · ${x.nome || '?'} — ${br(x.data)}${x.dias ? ', ' + x.dias + ' dia(s)' : ''}`)] : ['- sem dados (o robô rhid-documentos ainda não existe)']); }

// 5) conciliação
{ const a = await ler('fin_aprov/concil_pendentes'), u = await ler('config/concil_ultima'); const L = [];
  if (!a || !u) L.push('- sem dados');
  else { const pes = a.pessoal || {};
    Object.entries(u.rodada || {}).forEach(([k, t]) => L.push(`- ${k}: ${t.conciliados} conciliado(s) na última rodada (${hBR(u.em)})${t.erros ? `, ${t.erros} erro(s)` : ''}; ${t.pendentes ?? '?'} pendente(s) no Conta Azul`));
    L.push(`- Pendências acumuladas para você decidir: ${u.decidir}`);
    Object.entries(u.porConta || {}).forEach(([k, n]) => L.push(`    · ${k}: ${n}${pes[k] != null ? ` (${pes[k]} são pagamentos a pessoas: só na planilha restrita)` : ''}`));
    L.push(`- Planilha restrita (coluna "Decisão do Gustavo"): ${a.link || ''}`, '- Lista completa (sem pagamentos a pessoas): Financeiro › Aprovações › "Conciliação".'); }
  bloco('Conciliação bancária', L); }

// 6) RHiD
{ const r = await ler('config/rhid_pendentes');
  bloco('RHiD', r && r.dias != null ? [`- Dias pendentes de tratamento: ${r.dias}${r.pessoas != null ? ` (${r.pessoas} pessoa(s))` : ''} · lido em ${hBR(r.em)}`] : ['- sem dados (a leitura automática dos dias pendentes do RHiD ainda não existe)']); }

const corpo = [`Resumo diário PREVINE — ${br(hoje)}`, '', avisos.length ? '⚠ ATENÇÃO:\n' + avisos.map(a => '- ' + a).join('\n') : 'Todas as rodadas da madrugada terminaram sem erro.', ...T, '', '—', 'E-mail automático do portal (sistemas@previneeletrica.com.br). Só este resumo sai sem ok prévio.'].join('\n');
const xlsx = Buffer.from(await wb.xlsx.writeBuffer());
const NOMEX = `Faturamento por contrato, OM e funcionário - ${hoje}.xlsx`;
await salvarRestrito(`resumo-diario-${hoje}.txt`, corpo, 'text/plain').catch(() => {});
const U = process.env.SISTEMAS_SMTP_USUARIO, S = process.env.SISTEMAS_SMTP_SENHA;
const fim = async (o) => { await db.doc('config/resumo_diario').set({ em: new Date().toISOString(), modo: MODO, avisos: avisos.length, ...o }, { merge: true }); };
if (MODO === 'previa') { await fim({ enviado: false, motivo: 'prévia' }); console.log(`[resumo] prévia gravada no Drive restrito · avisos ${avisos.length} · linhas ${corpo.split('\n').length}`); process.exit(0); }
if (!U || !S) { await fim({ enviado: false, motivo: 'segredos ausentes' }); console.log('::warning title=Resumo diário::Segredos SISTEMAS_SMTP_USUARIO / SISTEMAS_SMTP_SENHA não configurados: e-mail NÃO enviado (prévia no Drive restrito).'); process.exit(0); }
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] });
const drive = google.drive({ version: 'v3', auth }); const RAIZ = '0ACuRCZbhwVvDUk9PVA'; let para = '';
for (const n of ['_resumo_email.json', '_concil_email.json']) {
  const id = (await drive.files.list({ q: `name='${n}' and '${RAIZ}' in parents and trashed=false`, corpora: 'drive', driveId: RAIZ, includeItemsFromAllDrives: true, supportsAllDrives: true, fields: 'files(id)' })).data.files[0]?.id;
  if (id) { para = String((await drive.files.get({ fileId: id, alt: 'media', supportsAllDrives: true }, { responseType: 'json' })).data?.para || '').trim(); break; } }
if (!/^[^@\s,;]+@[^@\s,;]+$/.test(para)) { await fim({ enviado: false, motivo: 'sem destinatário' }); console.log('::warning title=Resumo diário::Destinatário não configurado (um endereço só): e-mail NÃO enviado.'); process.exit(0); }
const msg = { from: `PREVINE Sistemas <${U}>`, to: para, subject: `${MODO === 'teste' ? '[TESTE] ' : ''}${avisos.length ? '⚠ ' : ''}Resumo diário ${br(hoje)}${avisos.length ? ` — ${avisos.length} aviso(s)` : ''}`, text: corpo, attachments: [{ filename: NOMEX, content: xlsx }] };
let r, erro;
for (const host of [process.env.SISTEMAS_SMTP_HOST, 'smtppro.zoho.com', 'smtp.zoho.com'].filter(Boolean)) {
  try { r = await nodemailer.createTransport({ host, port: 465, secure: true, auth: { user: U, pass: S } }).sendMail(msg); break; } catch (e) { erro = e; if (!/auth|535|invalid/i.test(String(e.message))) break; } }
if (!r) { await fim({ enviado: false, motivo: 'falha no envio' }); console.log('::error title=Resumo diário::envio recusado pelo servidor:', String(erro?.responseCode || erro?.code || '').slice(0, 20)); process.exit(1); }
await fim({ enviado: true, aceitos: r.accepted.length, recusados: r.rejected.length });
await db.doc('config_priv/resumo_ult').set({ em: new Date().toISOString(), ...cont }, { merge: true });
console.log(`[resumo] ${MODO} · enviado · aceitos ${r.accepted.length} · recusados ${r.rejected.length} · avisos ${avisos.length} · pessoas na planilha ${cont.faturamentoPessoas}`);
