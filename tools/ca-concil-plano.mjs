// Conta Azul › plano da conciliação (C6 e Inter). Lê as pendências que ca-concil.mjs (MODO=lista) guardou no Drive restrito
// e as parcelas em aberto pela API oficial. Regras do Gustavo (16/12): concilia só o que casar com clareza
// (mesmo valor, data próxima, mesmo favorecido, um para um); o resto vai para a lista de decisão com a categoria sugerida. Não cria lançamento.
// Log público: só contagens. O plano completo vai para o Drive restrito (_concil_plano_<conta>.json).
import admin from 'firebase-admin'; import { google } from 'googleapis'; import { Readable } from 'node:stream'; import crypto from 'node:crypto';
import { caToken, caGet } from './ca.mjs';
const sa = JSON.parse(process.env.FIREBASE_SA);
admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] });
const drive = google.drive({ version: 'v3', auth }); const PASTA = '0ACuRCZbhwVvDUk9PVA';
const acharArq = async nm => (await drive.files.list({ q: `name='${nm}' and '${PASTA}' in parents and trashed=false`, corpora: 'drive', driveId: PASTA, includeItemsFromAllDrives: true, supportsAllDrives: true, fields: 'files(id)' })).data.files[0]?.id || null;
// contas com conciliação pendente: índice gravado por ca-concil.mjs (MODO=lista)
const IDX = (await drive.files.get({ fileId: await acharArq('_concil_contas.json'), alt: 'media', supportsAllDrives: true }, { responseType: 'json' })).data;
const CONTAS = Object.fromEntries(await Promise.all(IDX.map(async c => [c.slug, { arq: await acharArq(`_concil_pendentes_${c.slug}.json`), id: c.id, nome: c.nome }])));
const rotulo = k => k === 'c6' ? 'C6' : k === 'inter' ? 'Inter' : (CONTAS[k]?.nome || k);
const espera = ms => new Promise(r => setTimeout(r, ms));
const sem = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
const PARADA = new Set('DA DE DO DOS DAS E LTDA ME MEI EPP SA S/A EIRELI PIX TED DOC ENVIADO RECEBIDO RECEBIDA TRANSF TRANSFERENCIA PAGAMENTO PAGTO PAG BOLETO CONTA COMPRA DEBITO CREDITO TARIFA BANCO BCO INTERNET SISPAG CIA COMERCIO SERVICOS SERVICO LTDA. INSTALACAO MANUTENCAO ELETRICA PREVINE'.split(' '));
const toks = s => sem(s).replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(t => t.length >= 3 && !PARADA.has(t) && !/^\d+$/.test(t));
const dig = s => String(s || '').replace(/\D/g, '');
function mesmoNome(desc, nome, doc) {
  const d = dig(doc); if (d.length >= 11 && dig(desc).includes(d)) return true;
  const a = new Set(toks(desc)), b = toks(nome); if (!b.length) return false;
  const com = b.filter(t => a.has(t)).length;
  return com >= 2 || (com >= 1 && b.length === 1);
}
const dias = (a, b) => Math.abs((new Date(a.slice(0, 10)) - new Date(b.slice(0, 10))) / 864e5);
const tk = await caToken(db);
async function buscar(tipo) {
  const out = []; const meses = []; for (let a = 2025, m = 10; a < 2027 || m <= 2; m++) { if (m > 12) { m = 1; a++; } meses.push([a, m]); if (a === 2027 && m === 2) break; }
  for (const [a, m] of meses) { const de = `${a}-${String(m).padStart(2, '0')}-01`, ate = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
    for (let p = 1; p < 100; p++) {
      let r; for (let t = 0; t < 4; t++) { r = await caGet(tk, `/v1/financeiro/eventos-financeiros/contas-a-${tipo}/buscar?pagina=${p}&tamanho_pagina=100&data_vencimento_de=${de}&data_vencimento_ate=${ate}`); if (r.status !== 429 && r.status < 500) break; await espera(3000 * (t + 1)); }
      if (r.status !== 200) { console.log('busca', tipo, de, 'página', p, ':', r.status, JSON.stringify(r.j).slice(0, 200)); break; }
      const l = r.j.itens || []; out.push(...l); if (l.length < 100) break;
    } }
  return out;
}
const pagar = await buscar('pagar'), receber = await buscar('receber');
const st = {}; for (const x of pagar.concat(receber)) st[x.status] = (st[x.status] || 0) + 1;
console.log('parcelas lidas: a pagar', pagar.length, '| a receber', receber.length, '| status:', JSON.stringify(st));
console.log('campos da parcela:', Object.keys(pagar[0] || {}).join(','));
const aberta = x => !/ACQUITTED|QUITADO|PAGO|RECEBIDO|CANCEL|LOST|PERDID/i.test(x.status || '');
const abertoP = pagar.filter(aberta), abertoR = receber.filter(aberta);
const resumo = {};
for (const [nome, cfg] of Object.entries(CONTAS)) {
  const L = (await drive.files.get({ fileId: cfg.arq, alt: 'media', supportsAllDrives: true }, { responseType: 'json' })).data;
  const plano = []; const usoParcela = {};
  for (const x of L) {
    const s = x.bankStatement || {}; const v = +s.value || 0; const av = Math.abs(v);
    const r = { stId: s.id, data: s.date?.slice(0, 10), desc: s.description, valor: v, matchType: x.matchType, catSug: x.recommendedCategory?.name || null, catSugId: x.recommendedCategory?.uuid || null, favSug: x.recommendedNegotiator?.name || null };
    if (nome === 'c6' && Math.abs(av - 56434) < 0.01 && r.data === '2026-11-13') { plano.push({ ...r, acao: 'fora', motivo: 'Pago C6 de 56.434,00 de 13/11: fica de fora (pedido do Gustavo)' }); continue; }
    if (x.matchType === 'TRANSFER') { plano.push({ ...r, acao: 'decidir', motivo: 'Conta Azul indica transferência entre contas' }); continue; }
    // 1) sugestão do próprio Conta Azul
    const sug = (x.matches || []).filter(m => Math.abs((m.valueComposition?.netValue ?? m.valueComposition?.grossValue ?? 0) - av) < 0.011 && dias(m.date, s.date) <= 10 && mesmoNome(s.description, m.negotiatorName, m.negotiatorDocument));
    // 2) parcelas em aberto da mesma conta (API oficial)
    const base = v < 0 ? abertoP : abertoR;
    const cand = base.filter(p => Math.abs((+p.nao_pago || +p.total || 0) - av) < 0.011 && dias(p.data_vencimento, s.date) <= 10 && mesmoNome(s.description, p.fornecedor?.nome || p.cliente?.nome || '', p.fornecedor?.documento || p.cliente?.documento || ''));
    const ids = new Set([...sug.map(m => m.installmentId), ...cand.map(p => p.id)]);
    if (ids.size === 1) { const pid = [...ids][0]; const m = sug[0]; const p = cand[0];
      Object.assign(r, { acao: 'conciliar', parcelaId: pid, via: m ? 'sugestão do Conta Azul' : 'busca na API', lancamento: m ? `${m.note || ''} · ${m.negotiatorName || ''} · ${m.date?.slice(0, 10)}` : `${p.descricao || ''} · ${p.fornecedor?.nome || p.cliente?.nome || ''} · venc. ${p.data_vencimento}`, contaDaParcela: p?.conta_financeira?.id || null });
      (usoParcela[pid] ||= []).push(r);
    } else if (ids.size > 1) Object.assign(r, { acao: 'decidir', motivo: `${ids.size} lançamentos possíveis com o mesmo valor e favorecido` });
    else { const qv = base.filter(p => Math.abs((+p.nao_pago || +p.total || 0) - av) < 0.011 && dias(p.data_vencimento, s.date) <= 10).length;
      Object.assign(r, { acao: 'decidir', motivo: (x.matches || []).length ? 'sugestão do Conta Azul com valor, data ou favorecido diferente' : qv ? `${qv} lançamento(s) com o mesmo valor, mas favorecido diferente` : 'nenhum lançamento em aberto que case' }); }
    plano.push(r);
  }
  // um para um: a mesma parcela não pode servir a dois movimentos
  for (const [pid, rs] of Object.entries(usoParcela)) if (rs.length > 1) for (const r of rs) Object.assign(r, { acao: 'decidir', motivo: `mesmo lançamento casa com ${rs.length} movimentos`, parcelaId: undefined });
  const c = {}; for (const r of plano) c[r.acao + (r.via ? ' (' + r.via + ')' : '')] = (c[r.acao + (r.via ? ' (' + r.via + ')' : '')] || 0) + 1;
  const m = {}; for (const r of plano.filter(r => r.acao === 'decidir')) m[r.motivo.replace(/^\d+/, 'N')] = (m[r.motivo.replace(/^\d+/, 'N')] || 0) + 1;
  const ds = plano.map(r => r.data).sort();
  console.log(`\n== ${nome}: ${plano.length} pendências | período ${ds[0]} → ${ds.at(-1)} |`, JSON.stringify(c)); console.log('   motivos:', JSON.stringify(m));
  console.log('   conciliar com parcela de outra conta:', plano.filter(r => r.acao === 'conciliar' && r.contaDaParcela && r.contaDaParcela !== cfg.id).length);
  resumo[nome] = { total: plano.length, de: ds[0], ate: ds.at(-1), ...c };
  const nm = `_concil_plano_${nome}.json`; const media = { mimeType: 'application/json', body: Readable.from(Buffer.from(JSON.stringify(plano))) };
  const ex = (await drive.files.list({ q: `name='${nm}' and '${PASTA}' in parents and trashed=false`, corpora: 'drive', driveId: PASTA, includeItemsFromAllDrives: true, supportsAllDrives: true, fields: 'files(id)' })).data.files;
  const f = ex.length ? await drive.files.update({ fileId: ex[0].id, media, supportsAllDrives: true, fields: 'id' }) : await drive.files.create({ requestBody: { name: nm, parents: [PASTA] }, media, supportsAllDrives: true, fields: 'id' });
  console.log('   plano no Drive:', f.data.id);
}
await db.doc('config_priv/concil_plano').set({ em: new Date().toISOString(), resumo });
if (process.env.MODO === 'propor') {
  // Lista para o Gustavo decidir. Pagamentos a pessoas (nome de funcionário, salário, férias, rescisão, pró-labore) NÃO vão para o portal
  // (fin_aprov é visto por gestão/gerente): ficam só na planilha restrita do Drive compartilhado.
  const nomes = (await db.collection('funcionarios').select('nome').get()).docs.map(d => toks(d.data().nome || '')).filter(t => t.length >= 2);
  const pessoal = r => /SAL[AÁ]RIO|F[EÉ]RIAS|RESCIS|PR[OÓ]-?LABORE|13|D[EÉ]CIMO|ADIANTAMENTO/i.test(sem(r.catSug || '')) || nomes.some(n => { const a = new Set(toks(r.desc)); return n.filter(t => a.has(t)).length >= 2; });
  const brl = v => (v < 0 ? '-' : '') + 'R$ ' + Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const linhas = [['Conta', 'Data', 'Descrição no banco', 'Valor', 'Categoria sugerida', 'Motivo', 'Decisão do Gustavo']];
  // guarda o que o Gustavo já escreveu na coluna "Decisão do Gustavo" (a planilha é refeita a cada rodada)
  const nm = 'Conciliação C6 e Inter - para decidir (restrito)', idPl = await acharArq(nm), dec = {};
  if (idPl) { try { const t = (await drive.files.export({ fileId: idPl, mimeType: 'text/csv' }, { responseType: 'text' })).data;
    const linhaCsv = l => { const o = []; let c = '', q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (q) { if (ch === '"' && l[i + 1] === '"') { c += '"'; i++; } else if (ch === '"') q = false; else c += ch; } else if (ch === '"') q = true; else if (ch === ',') { o.push(c); c = ''; } else c += ch; } o.push(c); return o; };
    for (const l of String(t).split(/\r?\n/).slice(1)) { const x = linhaCsv(l); if (x[6]) dec[x.slice(0, 4).join('|')] = x[6]; } } catch (e) { console.log('não li as decisões anteriores:', e.message.slice(0, 80)); } }
  console.log('decisões já escritas na planilha:', Object.keys(dec).length);
  const det = [], tot = {};
  for (const nome of Object.keys(CONTAS)) {
    const L = (await drive.files.get({ fileId: (await drive.files.list({ q: `name='_concil_plano_${nome}.json' and '${PASTA}' in parents and trashed=false`, corpora: 'drive', driveId: PASTA, includeItemsFromAllDrives: true, supportsAllDrives: true, fields: 'files(id)' })).data.files[0].id, alt: 'media', supportsAllDrives: true }, { responseType: 'json' })).data;
    const D = L.map(r => r.acao === 'conciliar' ? { ...r, acao: 'decidir', motivo: 'casa por valor, data e favorecido, mas o robô não confirmou o lançamento na busca da tela (conferir)' } : r);
    for (const r of D) { const l = [rotulo(nome).toUpperCase(), r.data.split('-').reverse().join('/'), r.desc, String(r.valor).replace('.', ',')]; linhas.push([...l, r.catSug || '', r.motivo || '', dec[l.join('|')] || '']); }
    const pub = D.filter(r => !pessoal(r) && r.acao === 'decidir'), pes = D.filter(r => pessoal(r) && r.acao === 'decidir');
    tot[nome] = { decidir: D.filter(r => r.acao === 'decidir').length, fora: D.filter(r => r.acao === 'fora').length, pessoal: pes.length };
    const porCat = {}; for (const r of pub) (porCat[r.catSug || 'sem sugestão'] ||= []).push(r);
    det.push(`===== ${rotulo(nome).toUpperCase()}: ${tot[nome].decidir} movimento(s) para decidir (${pes.length} são pagamentos a pessoas: só na planilha restrita) =====`);
    for (const [c, rs] of Object.entries(porCat).sort((a, b) => b[1].length - a[1].length)) {
      det.push(`\n— Categoria sugerida: ${c} (${rs.length})`);
      for (const r of rs.sort((a, b) => a.data.localeCompare(b.data))) det.push(`${r.data.split('-').reverse().join('/')} · ${brl(r.valor)} · ${String(r.desc || '').slice(0, 70)} · ${r.motivo}`);
    }
    det.push('');
  }
  const csv = linhas.map(l => l.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(';')).join('\n');
  const media = { mimeType: 'text/csv', body: Readable.from(Buffer.from(csv)) };
  const f = idPl ? await drive.files.update({ fileId: idPl, media, supportsAllDrives: true, fields: 'id' }) : await drive.files.create({ requestBody: { name: nm, parents: [PASTA], mimeType: 'application/vnd.google-apps.spreadsheet' }, media, supportsAllDrives: true, fields: 'id' });
  const link = 'https://docs.google.com/spreadsheets/d/' + f.data.id;
  const agora = new Date().toISOString(), id = 'concil_pendentes';
  const td = Object.values(tot).reduce((a, t) => a + t.decidir, 0), porConta = Object.entries(tot).map(([k, t]) => `${rotulo(k)} ${t.decidir}`).join(', ');
  // resumo da última rodada automática (ca-concil.mjs MODO=executar)
  const rod = (await db.doc('config_priv/concil_rodada').get()).data();
  const hora = rod ? new Date(rod.em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  const cab = rod ? `Última rodada (${hora}): ` + Object.entries(rod.contas || {}).map(([k, t]) => `${rotulo(k)}: ${t.conciliados} conciliado(s)${t.erros ? `, ${t.erros} erro(s)` : ''}, ${t.pendentes ?? '?'} pendente(s)`).join(' · ') : '';
  const corpoDet = det.join('\n'), h = crypto.createHash('sha1').update(corpoDet).digest('hex').slice(0, 16);
  const ant = (await db.doc('fin_aprov/' + id).get()).data();
  const mudou = !ant || ant.hash !== h;
  await db.doc('fin_aprov/' + id).set({ ...(ant || {}), dia: agora.slice(0, 10), criadoEm: mudou ? agora : (ant.criadoEm || agora), atualizadoEm: agora,
    titulo: `Conciliação: ${td} movimento(s) sem lançamento claro (${porConta}) para você decidir`,
    det: (cab ? cab + '\n\n' : '') + corpoDet, hash: h, pessoal: Object.fromEntries(Object.entries(tot).map(([k, t]) => [rotulo(k), t.pessoal])), fornecedor: 'Vários', valor: 0, venc: '', categoria: '', origem: 'robô conciliação',
    motivo: 'Não casaram com clareza (sem lançamento, favorecido diferente ou mais de uma opção). Pela regra combinada, o robô não cria lançamento. O robô concilia sozinho às 07h41 e 13h41 o que casa com clareza.',
    acao: `Nada será feito sem a sua decisão. Os pagamentos a pessoas (salários, férias, rescisões) não aparecem aqui: estão na planilha restrita do Drive compartilhado (${link}), que guarda a coluna "Decisão do Gustavo" entre as rodadas. Diga o que fazer por categoria ou por movimento.`,
    status: mudou || !ant?.status ? (td ? 'pendente' : 'feito') : ant.status, link });
  // a lista avulsa de 16/12 foi substituída por esta, que é atualizada a cada rodada
  const velho = db.doc('fin_aprov/concil_2026-12-16'); const v = (await velho.get()).data();
  if (v && v.status === 'pendente') await velho.set({ ...v, status: 'feito', obs: 'Substituída pela lista "Conciliação" atualizada a cada rodada (fin_aprov/concil_pendentes).' });
  await db.doc('config/concil_ultima').set({ em: agora, decidir: td, porConta: Object.fromEntries(Object.entries(tot).map(([k, t]) => [rotulo(k), t.decidir])), rodada: rod ? Object.fromEntries(Object.entries(rod.contas || {}).map(([k, t]) => [rotulo(k), { conciliados: t.conciliados, erros: t.erros, pendentes: t.pendentes ?? null }])) : null });
  console.log('[propor] fin_aprov/' + id, '|', JSON.stringify(tot), '| mudou:', mudou, '| planilha restrita atualizada');
}
