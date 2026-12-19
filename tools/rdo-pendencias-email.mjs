// PREVINE · Portal RDO: e-mail diário de pendências para a analista da Previne (pedido do Gustavo 19/12: "Isso", ligar seg a sex às 06h30).
// Da sistemas@ para o endereço do arquivo restrito rdo-pendencias-email.json (cópia para o destinatário do resumo das 6h).
// Uma linha por pendência com código fixo (P-001 pendência, R-001 poucas horas na roleta) e a planilha anexa.
// Ela responde com os códigos: RESOLVIDO (ponto ou cadastro acertado), FALTA ou FOLGA. O robô lê só as respostas desse endereço,
// guarda as marcas e, nos RESOLVIDO, relê o RHiD e a catraca na rodada seguinte com as regras de sempre (horário escrito no e-mail nunca é usado).
// MODO: enviar (lê as respostas e envia) | respostas (só lê as respostas) | previa (monta e grava no Drive, não envia).
// Repositório público: o log mostra só contagens; nomes, e-mails e OMs ficam no Drive restrito.
import { salvarRestrito, lerRestrito } from './rdo-comum.mjs';
import { RH, CAD, GU, ORDEM, classe, chave, codigo as cod0 } from './rdo-pendencias-comum.mjs';
const MODO = process.env.MODO || 'previa';
const F = s => JSON.parse(s || 'null');
const ler = async (n, def) => F(await lerRestrito(n)) ?? def;
const salvar = (n, o) => salvarRestrito(n, JSON.stringify(o, null, 1));
const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const addDia = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const br = d => d ? d.slice(8, 10) + '/' + d.slice(5, 7) : '';
const brA = d => d ? d.split('-').reverse().join('/') : '';
const tit = n => String(n || '').toLowerCase().split(/\s+/).map(w => ['da', 'de', 'do', 'dos', 'das', 'e'].includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
const dow = d => new Date(Date.parse(d + 'T12:00:00Z')).getUTCDay();
const U = process.env.SISTEMAS_SMTP_USUARIO, S = process.env.SISTEMAS_SMTP_SENHA;

const cfg = await ler('rdo-pendencias-email.json', {});
const para = String(cfg.para || '').trim();
const excl = new Set(cfg.excluirPns || []);
const E = await ler('rdo-pendencias-estado.json', { codigos: {}, prox: { P: 1, R: 1 }, marcas: {}, lidas: [], reler: [] });
const codigo = (tipo, ch) => cod0(E, tipo, ch, hoje);

// 1) respostas da analista (só do endereço configurado, só códigos e as palavras RESOLVIDO / FALTA / FOLGA)
async function lerRespostas() {
  if (!U || !S || !para) return { lidas: 0, marcas: 0, erro: (!U || !S ? 'sem segredos' : '') + (!para ? ' sem destinatário' : '') };
  const { ImapFlow } = await import('imapflow');
  let erro = null;
  for (const host of [process.env.SISTEMAS_IMAP_HOST, 'imappro.zoho.com', 'imap.zoho.com'].filter(Boolean)) {
    const c = new ImapFlow({ host, port: 993, secure: true, auth: { user: U, pass: S }, logger: false });
    try {
      await c.connect(); const lock = await c.getMailboxLock('INBOX'); let lidas = 0, marcas = 0;
      try {
        const desde = new Date(Date.now() - 10 * 864e5);
        const uids = await c.search({ from: para, since: desde, subject: 'Pendências Portal RDO' }) || [];
        for (const uid of uids) {
          const m = await c.fetchOne(uid, { envelope: true, source: true }); const id = m.envelope.messageId || String(uid);
          const de = ((m.envelope.from || [])[0] || {}).address || '';
          if (de.toLowerCase() !== para.toLowerCase() || E.lidas.includes(id)) continue;
          const { simpleParser } = await import('mailparser'); const p = await simpleParser(m.source);
          // só o texto dela, antes da parte citada
          const txt = String(p.text || '').split(/\n(?:>|Em .{5,80}escreveu|On .{5,80}wrote|-{3,}\s*Original|De:\s)/)[0].toUpperCase();
          const re = /\b(RESOLVIDO|RESOLVIDA|RESOLVIDOS|FALTA|FOLGA|OK)\b((?:[^A-Z]|\bE\b)*(?:\b[PR]-\d{3}\b(?:[^A-Z]|\bE\b)*)+)/g; let x;
          while ((x = re.exec(txt))) {
            const marca = /^RESOLV/.test(x[1]) ? 'RESOLVIDO' : x[1];
            if (marca === 'OK' && !/R-/.test(x[2])) continue;
            for (const cod of x[2].match(/\b[PR]-\d{3}\b/g) || []) { E.marcas[cod] = { marca, em: hoje }; marcas++; }
          }
          E.lidas.push(id); lidas++;
        }
      } finally { lock.release(); }
      await c.logout(); E.lidas = E.lidas.slice(-200); return { lidas, marcas };
    } catch (e) { erro = e; try { await c.logout(); } catch {} if (!/auth|login|credential|AUTHENTICATIONFAILED/i.test(String(e.message))) break; }
  }
  return { lidas: 0, marcas: 0, erro: String(erro && erro.message || erro).slice(0, 120) };
}
const resp = await lerRespostas();

// 2) monta as listas
const P = await ler('rdo-diario-pendencias.json', { itens: [] });
const H = await ler('rdo-diario-lancados.json', { itens: [] });
const base = await ler('rdo-poucas-horas-base.json', { itens: [] });
const fechado = cod => E.marcas[cod] && /FALTA|FOLGA/.test(E.marcas[cod].marca);
const linhas = []; const cadas = new Map();
for (const x of P.itens || []) {
  if (excl.has(x.pn)) continue;
  const [q, oque, fazer] = classe(x);
  if (q === CAD) { const k = chave(x); const g = cadas.get(k) || { x, q, oque, fazer, datas: [], valor: 0 }; g.datas.push(x.data); g.valor += +x.esperado || 0; cadas.set(k, g); continue; }
  const cd = codigo('P', chave(x)); if (fechado(cd.c)) continue;
  linhas.push({ cod: cd.c, desde: cd.desde, q, nome: tit(x.nome), mat: x.mat, om: x.om, datas: [x.data], oque, fazer, valor: +x.esperado || null, pn: x.pn });
}
for (const [k, g] of cadas) {
  const cd = codigo('P', k); if (fechado(cd.c)) continue; const ds = [...new Set(g.datas)].sort();
  linhas.push({ cod: cd.c, desde: cd.desde, q: g.q, nome: tit(g.x.nome), mat: g.x.mat, om: g.x.om, datas: ds, oque: g.oque, fazer: g.fazer, valor: g.valor || null, pn: g.x.pn });
}
linhas.sort((a, b) => ORDEM[a.q] - ORDEM[b.q] || a.nome.localeCompare(b.nome) || a.datas[0].localeCompare(b.datas[0]));
// cadastro vencido ou vencendo (lido no cálculo do portal pela rodada): aviso antes de o portal recusar
const CV = await ler('rdo-diario-cadastro.json', { pessoas: [] });
const comPendCad = new Set(linhas.filter(l => l.q === CAD).map(l => l.pn));
const avisos = (CV.pessoas || []).filter(v => !excl.has(v.pn) && !comPendCad.has(v.pn)).map(v => ({ ...v, cod: codigo('P', 'V|' + v.pn).c })).filter(v => !fechado(v.cod))
  .sort((a, b) => String(a.nome).localeCompare(String(b.nome)));
// possível interjornada (a rodada marca; o Gustavo decide se relança desde as 07h com a justificativa)
const IJ = await ler('rdo-diario-interjornada.json', { itens: [] });
const inter = (IJ.itens || []).filter(x => !excl.has(x.pn) && x.data >= addDia(hoje, -35)).map(x => ({ ...x, cod: codigo('P', `I|${x.pn}|${x.data}`).c }))
  .filter(x => !E.marcas[x.cod]).sort((a, b) => a.data.localeCompare(b.data));
// poucas horas na roleta: dias de seg a sex já lançados com menos de 540 min, sem hora extra, nos últimos 35 dias
const pouco = new Map();
for (const x of (base.itens || []).concat((H.itens || []).filter(h => h.rds && !h.restricao && +h.min < 540 && dow(h.data) >= 1 && dow(h.data) <= 5)
  .map(h => ({ pn: h.pn, nome: h.nome, om: h.om, data: h.data, horario: `${h.ini}–${h.fim}`, min: +h.min, rds: h.rds, valor: h.valor })))) {
  if (excl.has(x.pn) || x.data < addDia(hoje, -35)) continue;
  const cd = codigo('R', `R|${x.pn}|${x.data}`); if (E.marcas[cd.c]) continue;
  const k = x.pn + '|' + x.data; const a = pouco.get(k);
  if (a) { if (!a.rds.includes(x.rds)) { a.min += x.min; a.rds += ', ' + x.rds; a.horario += ' e ' + x.horario; a.valor += +x.valor || 0; } }
  else pouco.set(k, { cod: cd.c, nome: tit(x.nome), om: x.om, data: x.data, horario: x.horario, min: x.min, rds: x.rds, valor: +x.valor || 0 });
}
const R = [...pouco.values()].filter(r => r.min < 540).sort((a, b) => a.nome.localeCompare(b.nome) || a.data.localeCompare(b.data));
// pedidos de releitura para a rodada (RESOLVIDO): o rdo-diario relê RHiD e catraca desses dias
E.reler = linhas.filter(l => E.marcas[l.cod] && E.marcas[l.cod].marca === 'RESOLVIDO').flatMap(l => l.datas.map(d => ({ pn: l.pn, data: d })));

// 3) texto e planilha
const novas = linhas.filter(l => l.desde === hoje).length;
const segunda = dow(hoje) === 1;
const assunto = `Pendências Portal RDO ${br(hoje)}: ${linhas.length} em aberto${novas ? `, ${novas} novas` : ''}`;
const grupos = [RH, CAD, GU].map(q => [q, linhas.filter(l => l.q === q)]).filter(g => g[1].length);
const dTxt = l => l.datas.length > 1 ? `${l.datas.length} dias: ${l.datas.map(br).join(', ')}` : br(l.datas[0]);
const marcaTxt = l => E.marcas[l.cod] && E.marcas[l.cod].marca === 'RESOLVIDO' ? ` (marcado como resolvido em ${br(E.marcas[l.cod].em)}; o robô ainda não conseguiu lançar)` : '';
const corpo = [
  'Olá, Jaiane,', '',
  `Seguem as pendências do Portal RDO que o robô não conseguiu lançar${segunda ? ', incluindo sábado e domingo' : ''}. A planilha anexa tem os detalhes de cada linha.`, '',
  'Para responder, use os códigos e uma destas palavras:', 'RESOLVIDO (ponto ou cadastro acertado), FALTA ou FOLGA. Para os códigos R, responda OK.', 'Exemplo: RESOLVIDO P-004, P-007. FALTA P-010. OK R-003.', '',
  'O robô confere de novo o RHiD, a roleta e o portal antes de lançar. O que continuar aberto volta no e-mail de amanhã.', '',
  ...grupos.flatMap(([q, ls]) => [`${q.toUpperCase()} (${ls.length})`, ...ls.map(l => `${l.cod} · ${l.nome} · ${dTxt(l)} · ${l.oque}${marcaTxt(l)}`), '']),
  ...(inter.length ? [`POSSÍVEL INTERJORNADA (${inter.length}) · o Gustavo decide se lança desde as 07h`, ...inter.map(x => `${x.cod} · ${tit(x.nome)} · ${br(x.data)} · saiu às ${x.saida.slice(11)} de ${br(x.saida.slice(0, 10))} e entrou às ${x.entrada.slice(11)}`), ''] : []),
  ...(avisos.length ? [`CADASTRO VENCIDO OU VENCENDO (${avisos.length}) · atualizar antes que o portal recuse o lançamento`, ...avisos.map(v => `${v.cod} · ${tit(v.nome)} · ${v.itens.map(i => `${i.Descricao} ${i.situacao === 'vencido' ? 'vencido em ' + brA(i.Data) : i.situacao === 'pendente' ? 'com pendência no cadastro do portal' : 'vence em ' + brA(i.Data)}`).join('; ')}`), ''] : []),
  ...(R.length ? [`POUCAS HORAS NA ROLETA (${R.length} dias já lançados com menos de 540 min)`, 'Conferir com o encarregado se a pessoa saiu mais cedo ou se a catraca falhou. Responda OK com o código quando estiver conferido.',
    ...R.map(r => `${r.cod} · ${r.nome} · ${br(r.data)} · ${r.horario} · ${r.min} min`), ''] : []),
  'Obrigado,', 'Robô do Portal RDO (Previne)'].join('\n');
const ExcelJS = (await import('exceljs')).default; const wb = new ExcelJS.Workbook();
const aba = (nome, cab, ls, larg, moeda) => { const ws = wb.addWorksheet(nome); const h = ws.addRow(cab); h.font = { bold: true, color: { argb: 'FFFFFFFF' } }; h.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
  for (const l of ls) ws.addRow(l); cab.forEach((_, j) => { ws.getColumn(j + 1).width = larg[j] || 14; ws.getColumn(j + 1).alignment = { wrapText: true, vertical: 'top' }; });
  if (moeda) ws.getColumn(moeda).numFmt = '"R$" #,##0.00'; ws.views = [{ state: 'frozen', ySplit: 1 }]; ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cab.length } }; };
aba('Leia-me', ['Pendências do Portal RDO para a Previne resolver'], [[`Gerado em ${brA(hoje)}.`],
  ['Aba Pendências: dias que o robô não conseguiu lançar. Cada linha tem um código fixo (P-001...). A coluna "Quem resolve" diz se é ponto no RHiD, cadastro no portal ou decisão do Gustavo.'],
  ['Aba Poucas horas na roleta: dias já lançados com menos de 540 minutos (seg a sex, sem hora extra). Conferir com o encarregado se a pessoa saiu mais cedo ou se a catraca falhou.'],
  ['Como responder: responda o e-mail com os códigos e uma destas palavras: RESOLVIDO (ponto ou cadastro acertado), FALTA ou FOLGA. Para os códigos R, responda OK.'],
  ['Exemplo: RESOLVIDO P-004, P-007. FALTA P-010. OK R-003.'],
  ['O robô confere de novo o RHiD, a roleta e o portal antes de lançar. Horário escrito no e-mail não é usado.'],
  ['O que não for resolvido volta no e-mail do dia seguinte, junto com as pendências novas.']], [150]);
aba('Pendências', ['Código', 'Quem resolve', 'Funcionário', 'Matrícula', 'OM', 'Data', 'O que aconteceu', 'O que fazer', 'Valor esperado (R$)', 'Aberta desde', 'Marcação'],
  linhas.map(l => [l.cod, l.q, l.nome, l.mat, l.om, dTxt(l), l.oque, l.fazer, l.valor, brA(l.desde), E.marcas[l.cod] ? `${E.marcas[l.cod].marca} em ${br(E.marcas[l.cod].em)}` : '']), [8, 18, 34, 10, 14, 22, 46, 46, 14, 12, 18], 9);
aba('Possível interjornada', ['Código', 'Funcionário', 'OM', 'Data', 'Saída no dia anterior', 'Entrada', 'Saída', 'Descanso (h)', 'O que fazer'],
  inter.map(x => [x.cod, tit(x.nome), x.om, brA(x.data), `${x.saida.slice(11)} de ${br(x.saida.slice(0, 10))}`, x.entrada.slice(11), x.fim.slice(11), Math.round(x.descanso / 6) / 10, 'O Gustavo decide se lança desde as 07h com a justificativa de interjornada.']), [8, 34, 14, 12, 18, 9, 9, 11, 50]);
aba('Cadastro vencendo', ['Código', 'Funcionário', 'Matrícula', 'OM', 'O que vence', 'O que fazer'],
  avisos.map(v => [v.cod, tit(v.nome), v.mat, v.om, v.itens.map(i => `${i.Descricao} ${i.situacao === 'vencido' ? 'vencido em ' + brA(i.Data) : i.situacao === 'pendente' ? 'com pendência no cadastro do portal' : 'vence em ' + brA(i.Data)}`).join('; '), 'Atualizar no cadastro do portal. Responder RESOLVIDO com o código.']), [8, 34, 10, 14, 50, 40]);
aba('Poucas horas na roleta', ['Código', 'Funcionário', 'OM', 'Data', 'Horário lançado', 'Minutos', 'Faltam p/ 540', 'RDS', 'Valor (R$)'],
  R.map(r => [r.cod, r.nome, r.om, brA(r.data), r.horario, r.min, 540 - r.min, r.rds, Math.round(r.valor * 100) / 100]), [8, 34, 14, 12, 26, 9, 11, 30, 12], 9);
const xlsx = Buffer.from(await wb.xlsx.writeBuffer());
const anexo = `Pendencias RDO ${hoje}.xlsx`;
await salvar('rdo-pendencias-estado.json', E);
await salvarRestrito(`previa-pendencias-email-${hoje}.txt`, `Assunto: ${assunto}\n\n${corpo}`, 'text/plain');
await salvarRestrito(anexo, xlsx, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
console.log(`[pendências] respostas lidas ${resp.lidas} · marcas ${resp.marcas}${resp.erro ? ' · leitura das respostas falhou' : ''} · pendências ${linhas.length} (novas ${novas}) · interjornada ${inter.length} · cadastro vencendo ${avisos.length} · poucas horas ${R.length} · reler ${E.reler.length}`);
if (resp.erro) console.log(`::warning title=Pendências RDO::Não consegui ler as respostas na caixa da sistemas@ (IMAP). ${/auth|login|credential/i.test(resp.erro) ? 'Acesso recusado: confira se o IMAP está ativo na conta.' : 'Erro: ' + resp.erro.replace(/[\w.+-]+@[\w.-]+/g, '<e-mail>')}`);

// 4) envio (só no modo enviar, só de seg a sex)
if (MODO !== 'enviar') process.exit(0);
if (dow(hoje) === 0 || dow(hoje) === 6) { console.log('fim de semana: não envia'); process.exit(0); }
if (!U || !S) { console.log('::warning title=Pendências RDO::Segredos SISTEMAS_SMTP_USUARIO / SISTEMAS_SMTP_SENHA ausentes: e-mail NÃO enviado.'); process.exit(0); }
if (!/^[^@\s,;]+@[^@\s,;]+$/.test(para)) { console.log('::warning title=Pendências RDO::Destinatário não configurado: e-mail NÃO enviado.'); process.exit(0); }
if (E.enviadoEm === hoje) { console.log('já enviado hoje'); process.exit(0); }
let cc = ''; try { const r = F(await (async () => { const { google } = await import('googleapis'); const sa = F(process.env.FIREBASE_SA || '{}');
  const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] }); const drive = google.drive({ version: 'v3', auth }); const RAIZ = '0ACuRCZbhwVvDUk9PVA';
  const id = (await drive.files.list({ q: `name='_resumo_email.json' and '${RAIZ}' in parents and trashed=false`, corpora: 'drive', driveId: RAIZ, includeItemsFromAllDrives: true, supportsAllDrives: true, fields: 'files(id)' })).data.files[0]?.id;
  return id ? JSON.stringify((await drive.files.get({ fileId: id, alt: 'media', supportsAllDrives: true }, { responseType: 'json' })).data) : 'null'; })()); cc = String((r || {}).para || '').trim(); } catch {}
if (!/^[^@\s,;]+@[^@\s,;]+$/.test(cc)) cc = '';
const nodemailer = (await import('nodemailer')).default;
const msg = { from: `PREVINE Sistemas <${U}>`, to: para, ...(cc ? { cc } : {}), subject: assunto, text: corpo, attachments: [{ filename: anexo, content: xlsx }] };
let ok = null, erro = null;
for (const host of [process.env.SISTEMAS_SMTP_HOST, 'smtppro.zoho.com', 'smtp.zoho.com'].filter(Boolean)) {
  try { ok = await nodemailer.createTransport({ host, port: 465, secure: true, auth: { user: U, pass: S } }).sendMail(msg); break; } catch (e) { erro = e; if (!/auth|535|invalid/i.test(String(e.message))) break; } }
if (!ok) { console.log('::error title=Pendências RDO::e-mail não saiu: ' + String(erro && erro.message || erro).slice(0, 80)); process.exit(1); }
E.enviadoEm = hoje; await salvar('rdo-pendencias-estado.json', E);
console.log(`e-mail enviado · ${linhas.length} pendências · ${R.length} poucas horas`);
