// Conta Azul › Importações (CONTA IA): o robô entra sozinho (ca-login.mjs), lê os documentos e monta o lote pelas regras da rotina (Passo 1b).
// MODO=olhar     só lê: grava o plano em config_priv/contaia_plano (só a conta de serviço lê) e mostra contagens no log.
// MODO=propor    cria/atualiza UM lote pendente em fin_aprov/contaia_<data> (aba Aprovações do Financeiro) com os documentos novos para anexar.
// MODO=executar  anexa ao lançamento (pela própria função do botão "Anexar ao lançamento") só o que está em lote APROVADO, marca como resolvido
//                e fecha o lote; exclui da caixa os repetidos (mesmo fornecedor + valor + mesmo lançamento ou nº de NF; OK geral do Gustavo 12/12). Não cria despesa.
// MODO=propor_sv analisa os SEM VÍNCULO pela API oficial (ca-sv.mjs) e manda um lote separado (fin_aprov/contaia_sv_<data>) para o OK. Em olhar só analisa.
// MODO=diario    executar e depois propor (agendado 07h40 e 13h40). Estado em config_priv/contaia_estado (feitos com a chave, falhas permanentes).
// Se a função da tela não for encontrada (o Conta Azul mudou o código), o robô não executa nada e avisa no log.
// Repositório público: o log só mostra contagens e endereços de API (sem nomes nem valores).
import { analisarSemVinculo, resumoDetalhe } from './ca-sv.mjs';
import admin from 'firebase-admin'; import crypto from 'crypto'; import { caEntrar } from './ca-login.mjs';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore(), MODO = (process.env.MODO || 'olhar').trim().toLowerCase(), LIMITE = +process.env.LIMITE || 100;
const SVC = 'https://services.contaazul.com/conta-ai-inbox/v1', TELA = 'https://pro.contaazul.com/#/ca/conta-ia/captura';
const conta = (a, f) => a.reduce((o, x) => { const k = f(x); o[k] = (o[k] || 0) + 1; return o; }, {});
const molde = u => { try { const x = new URL(u); return x.hostname.replace('.contaazul.com', '') + x.pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id').replace(/\/\d{3,}/g, '/:n'); } catch { return '?'; } };

const ca = await caEntrar();
const vistos = new Set();
ca.p.on('response', async r => { const u = r.url(); if (/conta-ai|conta-ia/i.test(u) && /services\./.test(u)) vistos.add(r.request().method() + ' ' + molde(u)); });
await ca.p.waitForTimeout(4000);
await ca.p.getByText(/^\s*Importações/).first().click({ timeout: 15000 }).catch(e => console.log('menu Importações: não achei'));
await ca.p.waitForLoadState('networkidle').catch(() => {}); await ca.p.waitForTimeout(6000);
if (!/conta-ia/.test(await ca.p.evaluate(() => location.hash))) { await ca.p.evaluate(u => { location.href = u; }, TELA); await ca.p.waitForTimeout(8000); }
console.log('tela:', ca.onde(), '| hash:', (await ca.p.evaluate(() => location.hash)).replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id'));

// 1) Documentos
const r = await ca.api('GET', SVC + '/documents/inbox/entry');
console.log('lista de documentos: status', r.status, r.t ? '| ' + r.t.slice(0, 120).replace(/[\w.-]+@[\w.-]+/g, '…') : '');
const docs = Array.isArray(r.j) ? r.j : (r.j?.items || r.j?.content || r.j?.data || []);
if (r.status !== 200) { console.log('chamadas que a tela fez:', [...vistos].join(' | ') || 'nenhuma'); await ca.fechar(); process.exit(1); }

// 2) Plano pelas regras (Passo 1b da rotina, decisão do Gustavo 04/12/2026)
const itens = [], chaves = new Map();
// Repetido (OK do Gustavo, 12/12): mesmo fornecedor + mesmo valor + (mesmo lançamento OU mesmo número de NF). Fica um; os outros são excluídos da caixa.
// Documentos que o robô já anexou (guardados com a chave) contam como "original".
const estAnt = (await db.doc('config_priv/contaia_estado').get()).data() || { feitos: {} };
for (const [ext, f] of Object.entries(estAnt.feitos || {})) for (const k of [f.chave, f.chaveNF]) if (k && !chaves.has(k)) chaves.set(k, ext);
const detDe = async (d, s) => { const r = await ca.api('GET', `${SVC}/documents/${d.id}/financial/statements/${s.extractionId}`); return r.j?.businessData || {}; };
const lista = [];
for (const d of docs) for (const s of (d.statements || [])) if (!s.isRemoved && !s.isResolved) lista.push([d, s]);
lista.sort((a, b) => (b[1].hasLink - a[1].hasLink) || String(a[0].createdAt).localeCompare(String(b[0].createdAt))); // ligados primeiro, mais antigo primeiro
const hoje = new Date().toISOString().slice(0, 10);
for (const [d, s] of lista) {
  const it = { docId: d.id, extractionId: s.extractionId, titulo: d.title || '', enviadoPor: d.documentSenderName || '', criadoEm: d.createdAt || null,
    tipo: s.documentType || '', fornecedor: s.beneficiaryName || '', valor: s.value ?? null, categoria: s.categoryName || '',
    hasLink: !!s.hasLink, installmentId: s.installmentId || null, eventId: s.eventId || null, pago: !!s.isAcquitted };
  const bd = await detDe(d, s).catch(() => ({}));
  it.nf = String(bd.externalReference || '').replace(/\D/g, '').replace(/^0+/, ''); it.det = resumoDetalhe(bd);
  const F = it.fornecedor.toUpperCase().trim(), kL = s.hasLink && (s.installmentId || s.eventId) ? [F, it.valor, s.installmentId || s.eventId].join('|') : null, kN = it.nf && F && it.valor != null ? [F, it.valor, 'NF' + it.nf].join('|') : null;
  it.chave = kL; it.chaveNF = kN;
  const dup = (kL && chaves.get(kL)) || (kN && chaves.get(kN));
  if (dup) { it.acao = 'duplicado'; it.duplicadoDe = dup; }
  else {
    for (const k of [kL, kN]) if (k) chaves.set(k, s.extractionId);
    if (kL) {
      it.acao = 'anexar';
      // Original já anexado hoje pelo robô antes de ele guardar a chave: o lançamento já tem anexo criado hoje → este é repetido.
      if (s.installmentId && !(estAnt.feitos || {})[s.extractionId]) { const a = await ca.api('GET', `https://services.contaazul.com/attachment-service/v2/attachments?entityId=${s.installmentId}&asc=createdAt`); const L = Array.isArray(a.j) ? a.j : (a.j?.items || a.j?.content || []); const dia = x => { const v = x.createdAt ?? x.createdDate ?? x.created_at ?? x.uploadedAt ?? x.dataCriacao; if (v == null) return ''; const t = typeof v === 'number' ? v : Date.parse(v); return isNaN(t) ? String(v).slice(0, 10) : new Date(t).toISOString().slice(0, 10); };
        if (a.status === 200 && L.some(x => dia(x) === hoje)) { it.acao = 'duplicado'; it.duplicadoDe = 'anexo-de-hoje'; } it.confAnexo = a.status + ':' + L.length + ':' + (L.map(dia).join(',') || Object.keys(a.j || {}).slice(0, 6).join('/')); }
    }
    else if (/nf-?e\b|nfe|product|produto|danfe/i.test(it.tipo) && !/nfs|servi/i.test(it.tipo)) it.acao = 'nfe_pelo_gerar';
    else it.acao = 'avaliar';
  }
  itens.push(it);
}
console.log('conferência de anexos do lançamento (status):', JSON.stringify(conta(itens.filter(x => x.confAnexo), x => x.confAnexo)), '| com nº de NF:', itens.filter(x => x.nf).length);
const ativos = itens.filter(x => !['removido', 'ja_resolvido'].includes(x.acao));
const hash = crypto.createHash('sha1').update(JSON.stringify(ativos.map(x => [x.extractionId, x.acao, x.installmentId, x.valor]))).digest('hex').slice(0, 16);
console.log('documentos:', docs.length, '| extrações:', itens.length, '| pendentes:', ativos.length, '| plano', hash);
console.log('por ação:', JSON.stringify(conta(itens, x => x.acao)));
console.log('por tipo (pendentes):', JSON.stringify(conta(ativos, x => x.tipo || '?')));
console.log('com vínculo (hasLink) nos pendentes:', ativos.filter(x => x.hasLink).length, '| já pagos:', ativos.filter(x => x.pago).length);

// 3a) Abre 1 documento já ligado ao lançamento (só abre, não clica em ação) para a tela carregar o código das ações
const amostra = ativos.find(x => x.acao === 'anexar');
if (amostra && MODO === 'olhar') {
  const det = await ca.api('GET', `${SVC}/documents/${amostra.docId}/financial/statements/${amostra.extractionId}`);
  const chaves = o => o && typeof o === 'object' ? Object.keys(o).map(k => k + (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? '{' + Object.keys(o[k]).join(',') + '}' : '')).join(',') : '';
  console.log('detalhe da extração: status', det.status, '| campos:', chaves(det.j));
  const lin = ca.p.getByText(amostra.titulo || amostra.fornecedor || '§', { exact: false }).first();
  if (amostra.titulo && await lin.count()) { await lin.click().catch(() => {}); await ca.p.waitForLoadState('networkidle').catch(() => {}); await ca.p.waitForTimeout(5000); console.log('abriu o documento:', (await ca.p.evaluate(() => location.hash)).replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id').replace(/\d{4,}/g, ':n')); }
  else console.log('não achei o documento na tela para abrir');
  const bts = await ca.p.locator('button, [role=button], [role=menuitem]').allInnerTexts().catch(() => []);
  console.log('botões visíveis:', [...new Set(bts.map(x => x.trim().replace(/\s+/g, ' ')).filter(x => x && x.length < 40 && !/\d{2}/.test(x)))].join(' | '));
}
console.log('chamadas que a tela fez:', [...vistos].join(' | ') || 'nenhuma');
// 3b) Usa as próprias funções da tela (módulo já carregado): a de "Anexar ao lançamento" e as de parcela.
let ferr = await acharFuncoes();
console.log('funções da tela:', JSON.stringify(ferr));
if (amostra && ferr.parcelas) {
  const t = await ca.p.evaluate(async id => { const r = await window.__ca.parc.getInstallment(id); const a = r?.attachments || []; return { campos: Object.keys(r || {}).join(','), anexos: a.length, campoAnexo: Object.keys(a[0] || {}).join(',') }; }, amostra.installmentId).catch(e => ({ erro: String(e).slice(0, 120) }));
  console.log('parcela da amostra:', JSON.stringify(t));
}
const agora = new Date().toISOString();
await db.doc('config_priv/contaia_plano').set({ geradoEm: agora, hash, contagens: conta(itens, x => x.acao), itens });
await db.doc('config_priv/contaia_endpoints').set({ em: agora, vistos: [...vistos], funcoes: ferr });
console.log('plano gravado (config_priv/contaia_plano)');

// 3c) Sem vínculo: análise pela API oficial (só lê). Em MODO=propor_sv vira um lote separado para o OK do Gustavo.
const sv = ['olhar', 'propor_sv'].includes(MODO) ? await analisarSemVinculo(db, itens, estAnt.feitos || {}).catch(e => { console.log('[sem vínculo] erro:', String(e.message || e).slice(0, 120)); return null; }) : null;
if (sv) await db.doc('config_priv/contaia_sv').set({ geradoEm: agora, ...sv });
if (sv && MODO === 'propor_sv' && sv.itens.length) {
  const R = x => `${x.data ? x.data.split('-').reverse().join('/') : ''} · ${x.tipo || '?'} · ${x.fornecedor || '?'}${x.nf ? ' · NF ' + x.nf : ''} · ${x.valor == null ? 'sem valor' : 'R$ ' + x.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;
  const G = (t, a, f) => a.length ? [t + ` (${a.length}):`, ...a.map(x => '• ' + R(x) + (f ? ' → ' + f(x) : ''))] : [];
  const P = k => sv.itens.filter(x => x.proposta === k);
  const det = [...G('ANEXAR ao lançamento que já existe (mesmo fornecedor e valor)', P('anexar'), x => x.lancamento),
    ...G('CRIAR DESPESA', P('criar'), x => `${x.categoria} · conta ${x.contaNome} · venc. ${x.vencimento.split('-').reverse().join('/')}`),
    ...G('PARA VOCÊ DECIDIR (o robô não mexe)', P('decidir'), x => x.motivo + (x.lancamento ? ' [' + x.lancamento + ']' : ''))].join('\n');
  const ids = [...P('anexar'), ...P('criar')].map(x => x.extractionId), h = crypto.createHash('sha1').update(det).digest('hex').slice(0, 16);
  const lsv = (await db.collection('fin_aprov').where('origem', '==', 'robô ca-contaia sv').get()).docs.map(d => ({ id: d.id, ...d.data() })), pend = lsv.find(l => l.status === 'pendente');
  if (pend?.hash === h) console.log('[sem vínculo] proposta pendente já está igual');
  else {
    const id = pend?.id || 'contaia_sv_' + agora.slice(0, 10);
    await db.doc('fin_aprov/' + id).set({ dia: agora.slice(0, 10), criadoEm: agora, titulo: `CONTA IA: ${P('anexar').length} para anexar e ${P('criar').length} despesa(s) a criar (documentos sem vínculo)`, det, fornecedor: 'Vários',
      valor: [...P('anexar'), ...P('criar')].reduce((s, x) => s + (x.valor || 0), 0), venc: '', categoria: '', motivo: 'Lote (várias ações de uma vez) precisa do seu OK.',
      acao: 'Com o seu OK o robô anexa cada documento ao lançamento indicado ou cria a despesa (fornecedor, categoria e conta indicados) e anexa o documento a ela. Os "para decidir" ficam na caixa. Não paga nada.',
      status: 'pendente', hash: h, ids, propostas: Object.fromEntries([...P('anexar'), ...P('criar')].map(x => [x.extractionId, x])), origem: 'robô ca-contaia sv' });
    console.log('[sem vínculo] proposta gravada em fin_aprov/' + id + ':', ids.length, 'itens com ação');
  }
}

// 4) Proposta para o OK do Gustavo (aba Aprovações do Financeiro)
const brl = v => v == null ? 'sem valor' : 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
const dt = v => { try { return new Date(v).toISOString().slice(0, 10).split('-').reverse().join('/'); } catch { return ''; } };
const ehLote = d => d.origem === 'robô ca-contaia' || d.id === 'contaia_lote';
const lotes = (await db.collection('fin_aprov').get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(ehLote);
const estRef = db.doc('config_priv/contaia_estado'), est = (await estRef.get()).data() || {}; est.feitos ||= {}; est.falhas ||= {};
const naCaixa = new Set(ativos.map(x => x.extractionId));

// 5) Execução: anexa só o que está em lote APROVADO no portal; exclui repetidos (OK geral do Gustavo no chat, 12/12).
if (MODO === 'executar' || MODO === 'diario') {
  const aprov = lotes.filter(l => l.status === 'aprovado'), aprovados = new Set(aprov.flatMap(l => l.ids || []));
  console.log('lotes aprovados aguardando execução:', aprov.length, '| itens:', aprovados.size);
  const fila = ativos.filter(x => x.acao === 'anexar' && !est.feitos[x.extractionId] && !est.falhas[x.extractionId] && aprovados.has(x.extractionId)).slice(0, LIMITE);
  let ok = 0, erro = 0;
  for (const it of fila) {
    let res = await anexar(it);
    if (res.sessao) { if (!(await ca.reentrar())) { console.log('sessão caiu e o relogin falhou: parei'); break; } await ca.p.evaluate(u => { location.href = u; }, TELA); await ca.p.waitForTimeout(8000); ferr = await acharFuncoes(); res = await anexar(it); }
    if (res.ok) { ok++; est.feitos[it.extractionId] = { em: new Date().toISOString(), como: res.como, chave: it.chave, chaveNF: it.chaveNF }; await estRef.set(est); }
    else { erro++; console.log('falhou 1 item:', res.etapa); if (/404/.test(res.etapa)) { est.falhas[it.extractionId] = { em: new Date().toISOString(), etapa: 'lançamento não existe mais (404)' }; await estRef.set(est); } if (erro >= 3) { console.log('3 falhas: parei para não insistir'); break; } }
  }
  // Itens listados como DUPLICADOS num lote aprovado (mesma data, tipo, fornecedor e valor) continuam repetidos mesmo depois que o original sai da caixa.
  const cont = {}; for (const l of aprov.concat(lotes.filter(l => l.status === 'feito'))) ((l.det || '').split(/\n(?=[A-Z])/).find(x => x.startsWith('DUPLICADOS')) || '').split('\n').filter(x => x.startsWith('•')).forEach(x => { const k = x.slice(2).split(' · ').slice(0, 4).join(' · '); cont[k] = (cont[k] || 0) + 1; });
  for (const it of ativos.filter(x => x.acao === 'anexar' && !aprovados.has(x.extractionId))) { const k = [dt(it.criadoEm), it.tipo || '?', it.fornecedor || it.titulo || '?', brl(it.valor)].join(' · '); if (cont[k] > 0) { cont[k]--; it.acao = 'duplicado'; it.duplicadoDe = 'lote-aprovado'; } }
  // Repetido: mesmo fornecedor + valor + (mesmo lançamento OU mesmo nº de NF). Exclui o extra se o original foi anexado, já tinha anexo de hoje, ou continua na caixa (fica um).
  let ex = 0;
  for (const it of ativos.filter(x => x.acao === 'duplicado' && !est.feitos[x.extractionId] && (est.feitos[x.duplicadoDe] || ['anexo-de-hoje', 'lote-aprovado'].includes(x.duplicadoDe) || naCaixa.has(x.duplicadoDe)))) {
    if (erro >= 3 || ex + ok >= LIMITE) break;
    const doc = docs.find(d => d.id === it.docId); if (!doc || (doc.statements || []).length !== 1) { console.log('repetido com mais de uma extração: pulei'); continue; }
    if (!ferr.excluirConfirmado) { console.log('endereço de excluir não confirmado no código da tela: repetidos não excluídos'); break; }
    const d = await ca.api('DELETE', `${SVC}/documents/${it.docId}`);
    if (d.status < 300) { ex++; est.feitos[it.extractionId] = { em: new Date().toISOString(), como: 'excluído (repetido de ' + it.duplicadoDe + ')' }; await estRef.set(est); } else { erro++; console.log('falhou excluir 1 repetido:', d.status); }
  }
  console.log('anexados nesta rodada:', ok, '| repetidos excluídos:', ex, '| falhas:', erro);
  // Fecha os lotes aprovados: cada item anexado, saiu da caixa ou tem falha permanente.
  for (const l of aprov) {
    const ids = l.ids || [], feitos = ids.filter(x => est.feitos[x] || !naCaixa.has(x)).length, fal = ids.filter(x => est.falhas[x] && naCaixa.has(x) && !est.feitos[x]).length, falta = ids.length - feitos - fal;
    await db.doc('fin_aprov/' + l.id).update({ executadoEm: new Date().toISOString(), resultado: `Anexados ${feitos} de ${ids.length}` + (fal ? `; ${fal} com lançamento que não existe mais (decidir na mão)` : '') + (falta ? `; faltam ${falta}` : '') + '.', ...(falta === 0 ? { status: 'feito' } : {}) });
  }
}

// 4) Proposta para o OK do Gustavo (aba Aprovações do Financeiro): só os documentos novos para anexar; um lote pendente por vez.
if (MODO === 'propor' || MODO === 'diario') {
  const jaEmLote = new Set(lotes.filter(l => ['aprovado', 'feito', 'recusado'].includes(l.status)).flatMap(l => l.ids || []));
  const A = ativos.filter(x => x.acao === 'anexar' && !est.feitos[x.extractionId] && !est.falhas[x.extractionId] && !jaEmLote.has(x.extractionId));
  const pend = lotes.find(l => l.status === 'pendente');
  const L = (t, a) => a.length ? [t + ` (${a.length}):`, ...a.map(x => `• ${dt(x.criadoEm)} · ${x.tipo || '?'} · ${x.fornecedor || x.titulo || '?'} · ${brl(x.valor)}${x.categoria ? ' · ' + x.categoria : ''}`)] : [];
  if (!A.length) { console.log('nada novo para anexar: nenhuma proposta'); if (pend) await db.doc('fin_aprov/' + pend.id).update({ status: 'recusado', nota: 'Sem itens: substituído pelo robô.', decididoEm: agora, decididoPor: 'robô' }); }
  else {
    const hA = crypto.createHash('sha1').update(A.map(x => x.extractionId).sort().join(',')).digest('hex').slice(0, 16);
    if (pend && pend.hash === hA) console.log('proposta pendente já está igual: nada alterado');
    else {
      const det = [...L('ANEXAR ao lançamento que o Conta IA já encontrou', A),
        ...L('Para você decidir na tela (o robô não mexe): SEM VÍNCULO — transformar em despesa ou anexar ao "Pago C6"', ativos.filter(x => x.acao === 'avaliar')),
        ...L('NF-e de produto (entra pelo "Gerar" das notas de compra)', ativos.filter(x => x.acao === 'nfe_pelo_gerar'))].join('\n');
      const id = pend?.id || 'contaia_' + agora.slice(0, 10);
      await db.doc('fin_aprov/' + id).set({ dia: agora.slice(0, 10), criadoEm: agora, titulo: `CONTA IA (Importações): anexar ${A.length} documento(s) ao lançamento`, det, fornecedor: 'Vários',
        valor: A.reduce((s, x) => s + (+x.valor || 0), 0), venc: '', categoria: '', motivo: 'Lote (várias ações de uma vez) precisa do seu OK.',
        acao: `O robô anexa os ${A.length} documentos ao lançamento que o Conta IA já encontrou e marca como resolvidos (na próxima rodada, 07h40 ou 13h40). Não cria despesa e não mexe em valores. Repetidos são excluídos da caixa sozinhos (seu OK de 12/12).`,
        status: 'pendente', hash: hA, ids: A.map(x => x.extractionId), origem: 'robô ca-contaia' });
      console.log('proposta gravada em fin_aprov/' + id + ' (aguarda o OK no portal):', A.length, 'para anexar');
    }
  }
}
await ca.fechar();

// Acha, no código da tela já carregado, a função que o botão "Anexar ao lançamento" chama e o módulo de parcelas.
async function acharFuncoes() {
  return ca.p.evaluate(async () => {
    const urls = [...new Set(performance.getEntriesByType('resource').map(e => e.name).filter(u => /\/assets\/(index|InboxView)-[\w-]+\.js$/.test(u)))];
    const w = window.__ca = {}; const out = { modulos: urls.length };
    for (const u of urls) { if (!out.excluirConfirmado) { const t = await (await fetch(u)).text().catch(() => ''); out.excluirConfirmado = /\.remove\(`https:\/\/services\.contaazul\.com\/conta-ai-inbox\/v1\/documents\/\$\{\w+\}`\)/.test(t); }
      let m; try { m = await import(u); } catch { continue; }
      for (const [k, v] of Object.entries(m)) {
        if (typeof v === 'function') { const f = Function.prototype.toString.call(v); if (f.length < 900 && /\{statement:\w+,documentId:\w+,type:\w+,authorizedBankSlipIds:\w+\}/.test(f) && !w.anexar) { w.anexar = v; out.anexar = k; } }
        if (typeof v === 'function' && !w.excluir) { const f = Function.prototype.toString.call(v); if (f.length < 300 && /\.remove\(/.test(f) && /conta-ai-inbox\/v1\/documents\/\$\{\w+\}`\)/.test(f)) { w.excluir = v; out.excluir = k; out.excluirCodigo = f.replace(/\s+/g, ' '); } }
        else if (v && typeof v === 'object' && typeof v.getInstallment === 'function' && typeof v.updateInstallment === 'function' && !w.parc) { w.parc = v; out.parcelas = k; }
      } }
    return out;
  });
}
// Anexar: pela própria função da tela (a mesma do botão "Anexar ao lançamento"), tipo INSTALLMENT (parcela). Confere depois pelo nº de anexos.
async function anexar(it) {
  if (!ferr.anexar) return { ok: false, etapa: 'função da tela não encontrada' };
  const l = await ca.api('GET', SVC + '/documents/inbox/entry'); if (l.status === 401 || l.status === 403) return { ok: false, sessao: true, etapa: 'sessão caiu' }; const d = (Array.isArray(l.j) ? l.j : []).find(x => x.id === it.docId); const st = d?.statements?.find(x => x.extractionId === it.extractionId);
  if (!st) return { ok: false, etapa: 'documento não está mais na lista' };
  if (st.isResolved) return { ok: true, como: 'já estava resolvido' };
  if (!st.hasLink || !st.installmentId) return { ok: false, etapa: 'sem lançamento ligado' };
  const r = await ca.p.evaluate(async ([d, st]) => {
    const P = window.__ca.parc, n = async () => P ? ((await P.getInstallment(st.installmentId))?.attachments || []).length : -1; const antes = await n();
    const statement = { ...st, documentId: d.id, financialLinkFound: true, dateValue: st.documentDate };
    try { await window.__ca.anexar({ statement, documentId: d.id, type: 'INSTALLMENT', authorizedBankSlipIds: d.ddaId ? [d.ddaId] : null }); } catch (e) { return { ok: false, etapa: 'anexar: ' + String(e?.message || e).slice(0, 100) }; }
    const depois = await n();
    return { ok: !P || depois > antes, etapa: P ? `anexos ${antes}→${depois}` : 'anexado (a tela não deu erro)' };
  }, [d, st]);
  if (!r.ok) return r;
  const z = await ca.api('PATCH', `${SVC}/documents/${it.docId}/extractions/${it.extractionId}/resolved`);
  return { ok: true, etapa: r.etapa + ' | resolvido ' + z.status, como: 'tela:' + r.etapa + (z.status < 300 ? '' : ' (marcar resolvido ' + z.status + ')') };
}
