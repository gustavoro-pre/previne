// CONTA IA — documentos SEM VÍNCULO (o Conta IA não achou lançamento). Análise pela API oficial (api-v2), sem mexer em nada.
// Para cada documento: (1) já existe conta a pagar do mesmo fornecedor, mesmo valor e data próxima → "anexar a esse lançamento";
// (2) fornecedor conhecido, categoria do histórico, valor até R$ 5.000, mês corrente → "criar despesa" (conta Bradesco; engenheiros PJ → Inter);
// (3) o resto → "decidir" com o motivo. Regras = Passo 1b da rotina financeira. Log: só contagens (repositório público).
import { caToken, caGet } from './ca.mjs';

const BRADESCO = '3752e3ea-6abb-410f-a2da-6bb818ba9ce5';
const PJ = /\b(TFS|SANTIAGO REIS|HARBACHE|PROMAK)\b/;
const LIMITE_VALOR = 5000;
const sem = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
const RUIDO = new Set(['LTDA', 'EIRELI', 'EPP', 'SA', 'S/A', 'ME', 'MEI', 'CIA', 'COMERCIO', 'COM', 'DE', 'DA', 'DO', 'DOS', 'DAS', 'E', 'IND', 'INDUSTRIA', 'SERVICOS', 'SERV', 'LTDA.', 'EM', 'PARA', 'AUTO', 'POSTO', 'POSTOS', 'MERCADO', 'SUPERMERCADO', 'SUPERMERCADOS', 'FARMACIA', 'DROGARIA', 'MATERIAL', 'MATERIAIS', 'CASA', 'LOJA', 'RESTAURANTE', 'LANCHONETE', 'PADARIA', 'ENGENHARIA', 'ENG', 'COMBUSTIVEIS', 'COMERCIAL', 'DISTRIBUIDORA', 'BRASIL', 'GRUPO', 'NOVA', 'NOVO', 'SAO', 'SANTA', 'SANTO']);
const tokens = s => sem(s).replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(t => t.length >= 3 && !RUIDO.has(t));
export const mesmoNome = (a, b) => { const A = tokens(a), B = new Set(tokens(b)); if (!A.length || !B.size) return false; if (B.has(A[0])) return true; const c = A.filter(t => B.has(t)).length; return c >= Math.min(2, A.length) || c / A.length >= 0.5; };
const dia = v => { if (v == null || v === '') return null; const t = typeof v === 'number' ? v : Date.parse(String(v).length === 10 ? v + 'T12:00:00' : v); return isNaN(t) ? null : new Date(t).toISOString().slice(0, 10); };
const somaDias = (d, n) => new Date(Date.parse(d + 'T12:00:00') + n * 864e5).toISOString().slice(0, 10);
const difDias = (a, b) => Math.abs(Date.parse(a + 'T12:00:00') - Date.parse(b + 'T12:00:00')) / 864e5;
const num = v => v == null || v === '' ? null : +v;

// Dados úteis do detalhe da extração (businessData) — só o que a análise usa.
export function resumoDetalhe(b = {}) {
  const parc = (Array.isArray(b.installments) ? b.installments : []).map(p => ({ venc: dia(p.dueDate ?? p.expirationDate ?? p.date ?? p.dueDateValue), valor: num(p.value ?? p.amount ?? p.grossValue) }));
  const cat = (Array.isArray(b.categoryRatio) ? b.categoryRatio : []).map(c => ({ id: c.categoryId ?? c.id ?? null, nome: c.categoryName ?? c.name ?? '', valor: num(c.value ?? c.amount) }));
  return { competencia: dia(b.competenceDate), parcelas: parc, cnpj: String(b.negotiatorDocument || '').replace(/\D/g, ''), negociadorId: b.negotiatorId || null,
    negociador: b.negotiatorName || '', descricao: b.description || '', obs: String(b.observation || '').slice(0, 500), tipoFin: b.financialType || b.type || '', categorias: cat, linhaDigitavel: !!b.digitableLine,
    campos: { parcela: Object.keys((b.installments || [])[0] || {}).join(','), categoria: Object.keys((b.categoryRatio || [])[0] || {}).join(',') } };
}

const espera = ms => new Promise(r => setTimeout(r, ms));
// Busca paginada de contas a pagar; espera e tenta de novo se a API pedir calma (429).
export async function contasAPagar(tk, de, ate, log) {
  const out = [];
  for (let p = 1; p < 100; p++) {
    let r; for (let t = 0; t < 4; t++) { r = await caGet(tk, `/v1/financeiro/eventos-financeiros/contas-a-pagar/buscar?pagina=${p}&tamanho_pagina=100&data_vencimento_de=${de}&data_vencimento_ate=${ate}`); if (r.status !== 429 && r.status < 500) break; await espera(3000 * (t + 1)); }
    if (r.status !== 200) { log('busca contas a pagar (página ' + p + '):', r.status); break; }
    const L = r.j.itens || []; out.push(...L); if (!L.length || out.length >= (r.j.itens_totais || 0)) break; await espera(300);
  }
  return out;
}
export async function analisarSemVinculo(db, itens, feitos = {}) {
  const log = (...a) => console.log('[sem vínculo]', ...a);
  if (!process.env.CA_CLIENT_ID) { log('sem CA_CLIENT_ID: análise pulada'); return null; }
  const tk = await caToken(db);
  // 0) As parcelas que a caixa do Conta IA usa são as mesmas da API oficial? (necessário para anexar a um lançamento achado aqui)
  const ids = [...new Set(itens.filter(x => x.acao === 'anexar').map(x => x.installmentId).concat(Object.values(feitos).map(f => String(f.chave || '').split('|')[2])).filter(x => /^[0-9a-f-]{36}$/i.test(x || '')))].slice(0, 3);
  const conf = []; for (const id of ids) conf.push((await caGet(tk, '/v1/financeiro/eventos-financeiros/parcelas/' + id)).status);
  const idsIguais = conf.includes(200);
  log('parcelas da caixa encontradas na API oficial:', conf.join(',') || 'nenhuma para testar', '→', idsIguais ? 'mesmos ids' : 'NÃO confirmado');

  const sv = itens.filter(x => x.acao === 'avaliar' || x.acao === 'nfe_pelo_gerar');
  if (!sv.length) return { idsIguais, itens: [] };
  const datas = sv.flatMap(x => [x.det?.competencia, ...(x.det?.parcelas || []).map(p => p.venc), dia(x.criadoEm)]).filter(Boolean).sort();
  const hoje = new Date().toISOString().slice(0, 10);
  // 1) Contas a pagar na janela (vencimento de 120 dias antes do documento mais antigo até 60 dias depois do mais novo; máx. 365 dias por busca)
  const de = somaDias(datas[0] || hoje, -120), ate = [somaDias(datas[datas.length - 1] || hoje, 60), somaDias(de, 364)].sort()[0];
  const contas = await contasAPagar(tk, de, ate, log);
  // Histórico de categoria: um ano para trás
  const hist = []; const hDe = somaDias(hoje, -364);
  hist.push(...await contasAPagar(tk, hDe, somaDias(hDe, 364), log));
  log('contas a pagar na janela:', contas.length, '| histórico 12 meses:', hist.length);
  const cf = await caGet(tk, '/v1/conta-financeira?pagina=1&tamanho_pagina=50'); const inter = (cf.j.itens || []).find(c => /INTER/.test(sem(c.nome)) && /CORRENTE/.test(sem(c.nome + ' ' + (c.tipo || ''))));

  const out = [];
  for (const it of sv) {
    const d = it.det || {}, valor = num(it.valor), ref = d.parcelas?.[0]?.venc || d.competencia || dia(it.criadoEm) || hoje;
    const nome = it.fornecedor || d.negociador || '';
    const r = { extractionId: it.extractionId, docId: it.docId, tipo: it.tipo, fornecedor: nome, cnpj: d.cnpj, valor, data: ref, nf: it.nf || '' };
    // (1) lançamento que já existe
    const cand = valor == null ? [] : contas.filter(c => Math.abs((+c.total || 0) - valor) < 0.011 && difDias(c.data_vencimento, ref) <= 60 && mesmoNome(nome, c.fornecedor?.nome || ''));
    const agrup = valor == null ? [] : contas.filter(c => /PAGO C6|EXTRATO C6/.test(sem(c.descricao)) && mesmoNome(nome, c.fornecedor?.nome || c.descricao || '') && difDias(c.data_vencimento, ref) <= 45);
    // fornecedor e categoria pelo histórico
    const doForn = hist.concat(contas).filter(c => mesmoNome(nome, c.fornecedor?.nome || ''));
    const fornId = d.negociadorId || doForn[0]?.fornecedor?.id || null;
    const cats = {}; for (const c of doForn) for (const k of (c.categorias || [])) if (!/desconto/i.test(k.nome)) cats[k.id] = cats[k.id] || { id: k.id, nome: k.nome, n: 0 }, cats[k.id].n++;
    const cat = Object.values(cats).sort((a, b) => b.n - a.n)[0] || (d.categorias?.[0]?.id ? { id: d.categorias[0].id, nome: d.categorias[0].nome, n: 0, daNota: true } : null);
    const pj = PJ.test(sem(nome));
    // NF-e de produto: a compra gerada vira "Compra de produto N (NFe <número>-<série>)". Acha pelo número da nota (+ fornecedor).
    if (it.acao === 'nfe_pelo_gerar') {
      if (!it.nf) { const txt = [it.titulo, d.descricao, d.obs].join(' '), k = (txt.replace(/[\s.\/-]/g, '').match(/\d{44}/) || [])[0];
        it.nf = k ? String(+k.slice(25, 34)) : ((txt.match(/\bN(?:F-?e|º|o\.?|úmero)\s*[:º°]?\s*0*(\d{3,9})\b/i) || [])[1] || ''); r.nf = it.nf; r.nfDe = k ? 'chave' : it.nf ? 'texto' : 'nenhum';
        if (!it.nf) r.forma = String(it.titulo || '').replace(/[A-Za-zÀ-ú]+/g, 'a').replace(/\d/g, '9').slice(0, 60); }
      const rx = it.nf ? new RegExp('NF-?e\\s*0*' + it.nf + '(?!\\d)', 'i') : null;
      const todas = hist.concat(contas).filter((c, i, a) => a.findIndex(y => y.id === c.id) === i);
      let L = rx ? todas.filter(c => rx.test(c.descricao || '') && (mesmoNome(nome, c.fornecedor?.nome || '') || !nome)) : [];
      if (!L.length && valor > 0 && nome) { // sem número: compra do mesmo fornecedor cujo total (parcela única ou soma das parcelas) = valor da nota
        const grupos = {}; for (const c of todas) if (/compra de produto|NF-?e/i.test(c.descricao || '') && mesmoNome(nome, c.fornecedor?.nome || '')) (grupos[c.descricao] ||= []).push(c);
        const ok = Object.values(grupos).filter(g => Math.abs(g.reduce((t, c) => t + (+c.total || 0), 0) - valor) < 0.011 || g.some(c => Math.abs((+c.total || 0) - valor) < 0.011));
        if (ok.length === 1) { L = ok[0]; r.nfDe = 'fornecedor+valor'; } else if (ok.length > 1) r.motivoNfe = ok.length + ' compras do mesmo fornecedor com esse valor'; }
      if (L.length) { L.sort((a, b) => String(a.data_vencimento).localeCompare(String(b.data_vencimento)));
        Object.assign(r, { proposta: 'anexar', parcelaId: L[0].id, lancamento: `${L[0].descricao || ''} · venc. ${L[0].data_vencimento} · ${L[0].status_traduzido || L[0].status || ''}${L.length > 1 ? ` (1ª de ${L.length} parcelas)` : ''}`, podeExecutar: idsIguais, nfe: true }); }
      else Object.assign(r, { proposta: 'decidir', motivo: r.motivoNfe || (it.nf ? 'NF-e sem compra gerada no Conta Azul (Gerar nas notas de compra ou importar o XML)' : 'NF-e sem número e sem compra do mesmo fornecedor e valor'), nfe: true });
      out.push(r); continue;
    }
    if (cand.length === 1) Object.assign(r, { proposta: 'anexar', parcelaId: cand[0].id, lancamento: `${cand[0].descricao || ''} · venc. ${cand[0].data_vencimento} · ${cand[0].status_traduzido || cand[0].status || ''}`, podeExecutar: idsIguais });
    else if (cand.length > 1) Object.assign(r, { proposta: 'decidir', motivo: `${cand.length} lançamentos com o mesmo fornecedor e valor` });
    else if (agrup.length === 1) Object.assign(r, { proposta: 'anexar', agrupado: true, parcelaId: agrup[0].id, lancamento: `lançamento agrupado do extrato: ${agrup[0].descricao || ''} · venc. ${agrup[0].data_vencimento} · R$ ${agrup[0].total}`, podeExecutar: idsIguais });
    else if (agrup.length) Object.assign(r, { proposta: 'decidir', motivo: `mês já conciliado pelo extrato ("Pago C6"), ${agrup.length} lançamentos agrupados possíveis: escolher um`, lancamento: agrup.slice(0, 2).map(c => `${c.descricao} · ${c.data_vencimento} · R$ ${c.total}`).join(' | ') });
    else if (valor == null || !(valor > 0)) Object.assign(r, { proposta: 'decidir', motivo: 'documento sem valor' });
    else if (valor > LIMITE_VALOR) Object.assign(r, { proposta: 'decidir', motivo: 'valor acima de R$ 5.000' });
    else if (!fornId) Object.assign(r, { proposta: 'decidir', motivo: 'fornecedor novo (não está no Conta Azul)' });
    else if (!cat) Object.assign(r, { proposta: 'decidir', motivo: 'fornecedor sem histórico de categoria' });
    else if (ref.slice(0, 7) < hoje.slice(0, 7) && !pj) Object.assign(r, { proposta: 'decidir', motivo: `documento de ${ref.slice(5, 7)}/${ref.slice(0, 4)} (mês anterior): conferir se já entrou pelo extrato` });
    else Object.assign(r, { proposta: 'criar', fornecedorId: fornId, categoriaId: cat.id, categoria: cat.nome + (cat.daNota ? ' (sugerida pelo Conta IA)' : ''),
      conta: pj ? (inter?.id || null) : BRADESCO, contaNome: pj ? (inter?.nome || 'Inter - Conta Corrente (não achei)') : 'Bradesco', competencia: d.competencia || ref, vencimento: ref,
      descricao: [it.tipo === 'SERVICE_INVOICE' ? 'NFS' : it.tipo === 'FISCAL_RECEIPT' ? 'Cupom' : 'Documento', it.nf ? 'nº ' + it.nf : '', '-', nome].filter(Boolean).join(' ').slice(0, 120) });
    out.push(r);
  }
  const conta = (a, f) => a.reduce((o, x) => { const k = f(x); o[k] = (o[k] || 0) + 1; return o; }, {});
  log('propostas:', JSON.stringify(conta(out, x => (x.nfe ? 'nfe_' : '') + x.proposta)), '| motivos (decidir):', JSON.stringify(conta(out.filter(x => x.motivo), x => x.motivo.replace(/\d+/g, 'n').slice(0, 40))));
  log('NF-e: número achado por', JSON.stringify(conta(out.filter(x => x.nfe), x => x.nfDe || 'campo')), '| formato do nome dos sem número:', JSON.stringify(out.filter(x => x.nfe && !x.nf).map(x => x.forma)));
  log('formato do detalhe:', JSON.stringify(conta(sv, x => (x.det?.campos?.parcela || '-') + ' / ' + (x.det?.campos?.categoria || '-'))));
  return { idsIguais, itens: out, interAchado: !!inter };
}
