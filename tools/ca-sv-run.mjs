// CONTA IA — SEM VÍNCULO: lê o plano que o robô da tela gravou (config_priv/contaia_plano) e analisa pela API oficial (ca-sv.mjs).
// Roda na fila "conta-azul" (a mesma da rotina financeira), porque cada renovação troca a chave da API.
// MODO=executar/diario: cria no Conta Azul as despesas dos lotes APROVADOS (uma vez só; o robô da tela anexa o documento na rodada seguinte).
// MODO=olhar: só grava a análise em config_priv/contaia_sv. MODO=propor_sv: também manda o lote para o OK no portal (fin_aprov/contaia_sv_<data>).
import admin from 'firebase-admin'; import crypto from 'crypto'; import { analisarSemVinculo } from './ca-sv.mjs'; import { caToken, caGet, caPost } from './ca.mjs';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore(), MODO = (process.env.MODO || 'olhar').trim().toLowerCase(), agora = new Date().toISOString();
const plano = (await db.doc('config_priv/contaia_plano').get()).data() || {}, est = (await db.doc('config_priv/contaia_estado').get()).data() || {};
if (['executar', 'diario'].includes(MODO)) { await criarAprovadas(); process.exit(0); }
if (Date.now() - Date.parse(plano.geradoEm || 0) > 3 * 3600e3) { console.log('plano da caixa com mais de 3 h: rode antes o robô da tela'); process.exit(0); }
const sv = await analisarSemVinculo(db, plano.itens || [], est.feitos || {}).catch(e => { console.log('[sem vínculo] erro:', String(e.message || e).slice(0, 120)); return null; });
if (sv) await db.doc('config_priv/contaia_sv').set({ geradoEm: agora, ...sv });
if (sv && MODO === 'propor_sv' && sv.itens.length) {
  const R = x => `${x.data ? x.data.split('-').reverse().join('/') : ''} · ${x.tipo || '?'} · ${x.fornecedor || '?'}${x.nf ? ' · NF ' + x.nf : ''} · ${x.valor == null ? 'sem valor' : 'R$ ' + x.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;
  const G = (t, a, f) => a.length ? [t + ` (${a.length}):`, ...a.map(x => '• ' + R(x) + (f ? ' → ' + f(x) : ''))] : [];
  const lsv = (await db.collection('fin_aprov').where('origem', '==', 'robô ca-contaia sv').get()).docs.map(d => ({ id: d.id, ...d.data() })), pend = lsv.find(l => l.status === 'pendente');
  const jaDecididos = new Set(lsv.filter(l => l.status !== 'pendente').flatMap(l => Object.keys(l.propostas || {})));
  const P = k => sv.itens.filter(x => x.proposta === k && !jaDecididos.has(x.extractionId));
  const det = [...G('ANEXAR ao lançamento que já existe (mesmo fornecedor e valor, ou mesmo nº da NF-e)', P('anexar'), x => x.lancamento),
    ...G('CRIAR DESPESA', P('criar'), x => `${x.categoria} · conta ${x.contaNome} · venc. ${x.vencimento.split('-').reverse().join('/')}`),
    ...G('PARA VOCÊ DECIDIR (o robô não mexe; resolva na tela Importações do Conta Azul)', P('decidir'), x => x.motivo + (x.lancamento ? ' [' + x.lancamento + ']' : '')),
    ...G('LANÇAMENTO NÃO EXISTE MAIS (o Conta IA ligou a um lançamento apagado: decidir na tela)', (plano.itens || []).filter(x => x.acao === 'anexar' && est.falhas?.[x.extractionId]).map(x => ({ ...x, data: String(x.criadoEm || '').slice(0, 10) })))].join('\n');
  const ids = [...P('anexar'), ...P('criar')].map(x => x.extractionId), h = crypto.createHash('sha1').update(det).digest('hex').slice(0, 16);
  if (!ids.length && !P('decidir').length) console.log('[sem vínculo] nada na caixa');
  else if (pend?.hash === h) console.log('[sem vínculo] proposta pendente já está igual');
  else {
    const id = pend?.id || 'contaia_sv_' + agora.slice(0, 16).replace(/[-:T]/g, '');
    await db.doc('fin_aprov/' + id).set({ dia: agora.slice(0, 10), criadoEm: agora, titulo: ids.length ? `CONTA IA: ${P('anexar').length} para anexar e ${P('criar').length} despesa(s) a criar; ${P('decidir').length} para você decidir` : `CONTA IA: ${P('decidir').length} documento(s) da caixa para você decidir (nada a executar)`, det, fornecedor: 'Vários',
      valor: [...P('anexar'), ...P('criar')].reduce((s, x) => s + (x.valor || 0), 0), venc: '', categoria: '', motivo: ids.length ? 'Lote (várias ações de uma vez) precisa do seu OK.' : 'Só a lista: o robô não achou ação segura para estes.',
      acao: !ids.length ? 'Nada será executado. Resolva cada um na tela Importações do Conta Azul (ou me diga o que fazer com cada grupo) e marque como aprovado/visto aqui.' : 'Com o seu OK o robô anexa cada documento ao lançamento indicado ou cria a despesa (fornecedor, categoria e conta indicados) e anexa o documento a ela. Os "para decidir" ficam na caixa. Não paga nada.',
      status: 'pendente', hash: h, ids, propostas: Object.fromEntries([...P('anexar'), ...P('criar')].map(x => [x.extractionId, x])), origem: 'robô ca-contaia sv' });
    console.log('[sem vínculo] proposta gravada em fin_aprov/' + id + ':', ids.length, 'itens com ação');
  }
}


// Cria as despesas aprovadas (proposta 'criar'). Marca "criando" ANTES de enviar: se cair no meio, não cria de novo (fica para conferir na mão).
async function criarAprovadas() {
  const lotes = (await db.collection('fin_aprov').where('origem', '==', 'robô ca-contaia sv').get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(l => l.status === 'aprovado');
  const estRef = db.doc('config_priv/contaia_estado'), e = (await estRef.get()).data() || {}; e.svCriados ||= {};
  const fila = lotes.flatMap(l => Object.values(l.propostas || {})).filter(x => x.proposta === 'criar' && !e.svCriados[x.extractionId]);
  console.log('[criar] lotes aprovados:', lotes.length, '| despesas a criar:', fila.length);
  if (!fila.length) return;
  const tk = await caToken(db); let ok = 0, erro = 0;
  for (const x of fila) {
    if (!x.fornecedorId || !x.categoriaId || !x.conta || !(x.valor > 0)) { e.svCriados[x.extractionId] = { em: agora, erro: 'dados incompletos' }; erro++; continue; }
    e.svCriados[x.extractionId] = { em: agora, situacao: 'criando' }; await estRef.set(e);
    const desc = x.descricao || ('Documento - ' + x.fornecedor);
    const corpo = { conta_financeira: x.conta, data_competencia: x.competencia || x.vencimento, descricao: desc, id_fornecedor: x.fornecedorId, valor: x.valor,
      rateio: [{ id_categoria: x.categoriaId, valor: x.valor }], observacao: 'Lançado pelo robô (CONTA IA, documento sem vínculo) com o OK do Gustavo.',
      condicao_pagamento: { parcelas: [{ conta_financeira: x.conta, data_vencimento: x.vencimento, descricao: desc, detalhe_valor: { valor_bruto: x.valor } }] } };
    const r = await caPost(tk, '/v1/financeiro/eventos-financeiros/contas-a-pagar', corpo);
    console.log('[criar] 1 despesa: status', r.status, '| resposta (campos):', Object.keys(r.j || {}).join(','));
    if (r.status >= 300) { e.svCriados[x.extractionId] = { em: agora, erro: 'status ' + r.status + ' ' + String(r.t || '').slice(0, 200) }; erro++; await estRef.set(e); if (erro >= 3) break; continue; }
    const evId = r.j.id || r.j.id_evento || r.j.evento?.id || null; let parcelaId = null;
    for (let t = 0; t < 5 && !parcelaId; t++) {
      if (evId) { const p = await caGet(tk, `/v1/financeiro/eventos-financeiros/${evId}/parcelas`); const L = Array.isArray(p.j) ? p.j : (p.j.itens || []); parcelaId = L[0]?.id || null; }
      if (!parcelaId) { const b = await caGet(tk, `/v1/financeiro/eventos-financeiros/contas-a-pagar/buscar?pagina=1&tamanho_pagina=100&data_vencimento_de=${x.vencimento}&data_vencimento_ate=${x.vencimento}`); parcelaId = (b.j.itens || []).find(c => Math.abs((+c.total || 0) - x.valor) < 0.011 && c.descricao === desc && c.fornecedor?.id === x.fornecedorId)?.id || null; }
      if (!parcelaId) await new Promise(r => setTimeout(r, 4000));
    }
    e.svCriados[x.extractionId] = { em: agora, situacao: parcelaId ? 'criada' : 'criada (parcela não achada: conferir)', eventoId: evId, parcelaId }; ok++; await estRef.set(e);
  }
  console.log('[criar] criadas:', ok, '| erros:', erro);
}
