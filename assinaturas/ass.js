/* Assinaturas: junta num lugar só tudo que pede assinatura, de acordo, aprovação ou autorização.
   Não cria coleção nova: lê as que já existem em cada módulo e manda para a tela certa para assinar.
   - Para mim: certificados (de acordo de instrutor/RT/TST), documentos em aprovação, contratações (envio à contabilidade),
     pedidos de EPI/ferramenta fora do previsto, matriz por função revisada (Administrador).
   - Enviados por mim: o que eu pedi e em que pé está.
   - Histórico: o que já foi assinado/aprovado, com data, quem e nº de verificação quando houver. */
"use strict";
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = v => v == null ? '' : String(v);
const nr = v => str(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
const fmtDH = s => { if (!s) return '—'; if (/^\d{4}-\d{2}-\d{2}$/.test(str(s))) { const p = str(s).split('-'); return p[2] + '/' + p[1] + '/' + p[0]; } const d = new Date(s); if (isNaN(d)) { const p = str(s).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : str(s); } return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
let tt; const toast = (t, k) => { const e = $('#toast'); e.textContent = t; e.className = 'show ' + (k || ''); clearTimeout(tt); tt = setTimeout(() => e.className = '', 3200); };
const kpi = (t, n, k) => `<div class="kpi ${k || ''}"><div class="n">${n}</div><div class="t">${t}</div></div>`;
const V = { tab: (location.hash.slice(1) || 'mim'), busca: '' };
const S = { mim: [], env: [], hist: [], carregado: false };
let db = null, F = {}, EU = '', UID = '', EMAIL = '', PAPEL = '';

/* perfil efetivo no módulo (mesma regra do fb.js / portal) */
function papelMod(d, id) {
  if (!d) return 'nenhum'; if (d.papel === 'admin') return 'admin'; if (d.papel === 'funcionario') return 'nenhum';
  if (id === 'ferramentas') return d.papel || 'nenhum';
  const m = (d.modulos || {})[id]; if (m) return m;
  if (d.papel === 'gestao') return 'gestao';
  if (id === 'treinamentos') return ({ gerente: 'gestor', tst: 'tst', rh: 'rh' })[d.papel] || 'nenhum';
  if (id === 'admissao') return ['rh', 'gerente'].includes(d.papel) ? 'rh' : 'nenhum';
  if (id === 'documentos') return d.papel === 'gerente' ? 'editor' : ['tst', 'rh'].includes(d.papel) ? 'consulta' : 'nenhum';
  return 'nenhum';
}
const tem = id => papelMod(F.perfil, id) !== 'nenhum';
const get = async c => { try { return (await db.collection(c).get()).docs.map(d => Object.assign({}, d.data(), { id: d.id })); } catch (e) { return null; } };

/* item: { tipo, titulo, det, quem, em, href, st, ver } */
const TIPOS = { cert: ['🎓', 'De acordo em certificado'], doc: ['📁', 'Aprovação de documento'], adm: ['🪪', 'Envio da admissão à contabilidade'], aut: ['🧰', 'Autorização de EPI / ferramenta'], mat: ['🧩', 'Matriz por função'], pra: ['🦺', 'Confirmar prática presencial'] };
async function carregar() {
  const mim = [], env = [], hist = []; const ADM = PAPEL === 'admin';
  const k = EU.replace(/[^a-z0-9]+/g, '_');
  const jobs = [];
  // certificados: de acordo do instrutor / RT / TST
  if (tem('treinamentos')) jobs.push((async () => {
    let T = null; try { T = (await db.collection('treinamentos').where('termino', '>=', new Date(Date.now() - 180 * 864e5).toISOString().slice(0, 10)).get()).docs.map(d => Object.assign({}, d.data(), { id: d.id })); } catch (e) {} if (T) {
      const P = T.filter(r => !((r.origem === 'ead' || r.assinPortal) && !(r.assinAluno && r.assinAluno.img)) && [r.instrutor, r.rt, r.tst].some(n => nr(n) === EU) && !((r.aprov || {})[k]));
      if (P.length) mim.push({ tipo: 'cert', titulo: P.length + (P.length === 1 ? ' certificado aguardando' : ' certificados aguardando') + ' o seu de acordo', det: [...new Set(P.map(r => str(r.tipoNome)))].slice(0, 4).join(', ') + (P.length > 1 ? ' · ' + P.slice(0, 3).map(r => str(r.nome).split(' ')[0]).join(', ') + (P.length > 3 ? '…' : '') : ' · ' + str(P[0].nome)), em: P.map(r => str(r.termino || r.inicio)).sort().pop(), href: '../treinamentos/#aprov', n: P.length });
    }
    const L = await get('aprov_lotes'); if (L) L.filter(l => ADM || l.uid === UID || nr(l.nome) === EU).forEach(l => hist.push({ tipo: 'cert', titulo: 'De acordo em ' + (l.qtd || (l.itens || []).length) + ' certificado(s)', det: [...new Set((l.itens || []).map(x => str(x.treinamento)))].slice(0, 3).join(', '), quem: l.nome, em: l.em, ver: str(l.hashLote).slice(0, 12).toUpperCase(), href: '../treinamentos/#aprov' }));
  })());
  // prática presencial: teoria do EaD concluída e prática ainda não confirmada (só quem aprova: admin, gerente, gestor)
  if (tem('treinamentos') && ['admin', 'gerente', 'gestao'].includes(PAPEL)) jobs.push((async () => {
    const [M, C] = await Promise.all([get('matriculas'), get('cursos')]); if (!M || !C) return;
    const cp = {}; C.filter(c => c.pratica).forEach(c => cp[c.id] = c);
    const hoje = new Date().toISOString().slice(0, 10);
    M.filter(m => cp[m.cursoId] && m.concluidoEm && !m.praticaOk && !(m.praticaNegadaEm && m.praticaNegadaEm > new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10))).forEach(m => mim.push({ tipo: 'pra', mid: m.id, titulo: 'Houve a prática de ' + str(cp[m.cursoId].nome).split(' · ')[0] + '? ' + str(m.nome), det: 'Teoria concluída em ' + fmtDH(m.concluidoEm) + ' · só depois do seu de acordo sai o certificado', em: m.concluidoEm, acoes: [['pra-ok', 'De acordo: houve a prática', 'primary'], ['pra-nao', 'Ainda não houve', 'ghost']] }));
    M.filter(m => cp[m.cursoId] && m.praticaOk && (ADM || nr(m.praticaNome) === EU)).forEach(m => hist.push({ tipo: 'pra', titulo: 'Prática confirmada: ' + str(cp[m.cursoId].nome).split(' · ')[0] + ' – ' + str(m.nome), det: 'Prática presencial', quem: m.praticaNome || '', em: m.praticaEm, href: '../treinamentos/#cursos' }));
  })());
  // documentos da Documentação
  if (tem('documentos')) jobs.push((async () => {
    const D = await get('docs'); if (!D) return;
    D.filter(d => d.pend && !d.pend.recusa && nr(d.pend.aprovador) === EU).forEach(d => mim.push({ tipo: 'doc', titulo: [d.codigo, d.titulo].filter(Boolean).join(' – '), det: 'Rev. ' + str(d.pend.rev) + ' · enviada por ' + str(d.pend.por || '—'), em: d.pend.data, href: '../documentos/#aprov' }));
    D.filter(d => d.pend && nr(d.pend.por) === EU).forEach(d => env.push({ tipo: 'doc', titulo: [d.codigo, d.titulo].filter(Boolean).join(' – '), det: 'Rev. ' + str(d.pend.rev) + ' · aprovador: ' + str(d.pend.aprovador || '—'), em: d.pend.data, st: d.pend.recusa ? ['Recusado', 'b-bad'] : ['Aguardando', 'b-warn'], href: '../documentos/#aprov' }));
    D.forEach(d => (d.hist || []).concat(d.aprovadoEm ? [{ rev: d.rev, aprovador: d.aprovador, aprovadoEm: d.aprovadoEm, por: d.elaborador }] : []).forEach(h => {
      if (!h.aprovadoEm || !h.aprovador) return; if (!(ADM || nr(h.aprovador) === EU || nr(h.por) === EU)) return;
      const key = d.id + '|' + h.rev; if (hist.some(x => x.key === key)) return;
      hist.push({ key, tipo: 'doc', titulo: [d.codigo, d.titulo].filter(Boolean).join(' – ') + ' · Rev. ' + str(h.rev), det: 'Elaborado por ' + str(h.por || '—'), quem: h.aprovador, em: h.aprovadoEm, href: '../documentos/' });
    }));
  })());
  // contratações: envio à contabilidade (de acordo de quem está em config/admissao.aprovEmails)
  if (tem('admissao')) jobs.push((async () => {
    let ap = []; try { const c = await db.doc('config/admissao').get(); ap = str((c.data() || {}).aprovEmails).toLowerCase().split(/[,;\s]+/).filter(Boolean); } catch (e) {}
    // documentos da admissão já assinados pelo candidato e que faltam a assinatura da empresa (admin/gerente)
    if (['admin', 'gerente'].includes(PAPEL)) { const AD = await get('admissoes'); if (AD) AD.forEach(x => { const as = (x.cand || {}).assin || {}, em = x.assinEmp || {};
      Object.entries(x.assinar || {}).forEach(([id, d]) => { const c = as[id]; if (!c || !d || c.hash !== d.hash) return; const e = em[id];
        const tit = id === 'osepi' ? 'OS, ficha e termo de EPI' : str(d.titulo || 'Documento');
        if (!e || e.hash !== d.hash) mim.push({ tipo: 'adm', titulo: 'De acordo da empresa: ' + tit, det: str(x.nome) + ' · o funcionário assinou em ' + fmtDH(c.em), em: c.em, href: '../admissao/?deacordo=1' });
        else hist.push({ tipo: 'adm', titulo: tit + ' – ' + str(x.nome), det: 'Assinado pela empresa', quem: e.por, em: e.em, href: '../admissao/?a=' + x.id }); }); }); }
    const E = await get('envios_contab'); if (!E) return;
    if (EMAIL && ap.includes(EMAIL)) E.filter(x => x.status === 'aprovacao').forEach(x => mim.push({ tipo: 'adm', titulo: 'Contratação de ' + str(x.nome), det: 'Pedido por ' + str(x.por || '—') + (x.dataAdmissao ? ' · admissão ' + fmtDH(x.dataAdmissao) : ''), em: x.criadoEm, href: '../admissao/?aprov=' + x.id }));
    const ST = { aprovacao: ['Aguardando de acordo', 'b-warn'], agendado: ['Aprovado, agendado', 'b-ok'], enviado: ['Enviado', 'b-ok'], erro: ['Erro no envio', 'b-bad'], cancelado: ['Cancelado', 'b-mut'] };
    E.filter(x => nr(x.por) === EU).forEach(x => env.push({ tipo: 'adm', titulo: 'Contratação de ' + str(x.nome), det: x.aprovadoPor ? 'De acordo de ' + str(x.aprovadoPor) : 'Para: ' + str(x.para || 'contabilidade'), em: x.criadoEm, st: ST[x.status] || [str(x.status), 'b-mut'], href: '../admissao/?aprov=' + x.id }));
    E.filter(x => x.aprovadoEm && (ADM || nr(x.aprovadoPor) === EU || nr(x.por) === EU)).forEach(x => hist.push({ tipo: 'adm', titulo: 'Contratação de ' + str(x.nome), det: 'Envio à contabilidade pedido por ' + str(x.por || '—'), quem: x.aprovadoPor, em: x.aprovadoEm, href: '../admissao/?aprov=' + x.id }));
  })());
  // EPI / ferramenta fora do previsto
  jobs.push((async () => {
    const [A, Dc] = await Promise.all([get('autorizacoes'), get('decisoes')]); if (!A) return;
    const dec = {}; (Dc || []).forEach(d => dec[d.id] = d); const nome = a => (a.epiNome || a.tipoFerr || 'item') + (a.qtd > 1 ? ' (' + a.qtd + ')' : '') + ' para ' + str(a.funcionarioNome);
    if (['admin', 'gerente'].includes(PAPEL)) A.filter(a => !dec[a.id]).forEach(a => mim.push({ tipo: 'aut', titulo: nome(a), det: str(a.motivo || (a.excecao ? 'Fora da lista do kit' : 'Fora do previsto')), em: a.em, href: '../ferramentas/#painel' }));
    A.filter(a => a.solicitadoPor && a.solicitadoPor === UID).forEach(a => { const d = dec[a.id]; env.push({ tipo: 'aut', titulo: nome(a), det: str(a.motivo || ''), em: a.em, st: !d ? ['Aguardando', 'b-warn'] : d.status === 'aprovada' ? ['Autorizado', 'b-ok'] : ['Negado', 'b-bad'], href: '../ferramentas/#painel' }); });
    if (['admin', 'gerente'].includes(PAPEL) || A.some(a => a.solicitadoPor === UID)) A.filter(a => dec[a.id] && (ADM || dec[a.id].por === UID || a.solicitadoPor === UID)).forEach(a => { const d = dec[a.id]; hist.push({ tipo: 'aut', titulo: nome(a), det: d.status === 'aprovada' ? 'Autorizado' : 'Negado', quem: d.por === UID ? F.nome : (d.porNome || 'Gerência'), em: d.em, href: '../ferramentas/#painel' }); });
  })());
  // matriz por função revisada esperando o Administrador
  if (PAPEL === 'admin') jobs.push((async () => {
    const M = await get('matriz_funcao'); if (!M) return;
    M.filter(m => m.status === 'revisada').forEach(m => mim.push({ tipo: 'mat', titulo: 'Matriz de ' + str(m.funcao || m.id), det: 'Revisada por ' + str(m.revisadoPor || '—'), em: m.revisadoEm, href: '../matriz/' }));
    M.filter(m => m.status === 'aprovada').forEach(m => hist.push({ tipo: 'mat', titulo: 'Matriz de ' + str(m.funcao || m.id), det: 'Revisada por ' + str(m.revisadoPor || '—'), quem: m.aprovadoPor, em: m.aprovadoEm, href: '../matriz/' }));
  })());
  await Promise.all(jobs);
  const ord = L => L.sort((a, b) => str(b.em).localeCompare(str(a.em)));
  S.mim = ord(mim); S.env = ord(env); S.hist = ord(hist); S.carregado = true; render();
}
function linha(x, aba) {
  const [ic, tp] = TIPOS[x.tipo] || ['📝', ''];
  if (x.acoes && aba === 'mim') return `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:10px 0;border-bottom:1px solid var(--line)"><div style="font-size:20px;width:28px;text-align:center">${ic}</div>
    <div style="flex:1;min-width:200px"><div style="font-size:12px;color:var(--muted)">${esc(tp)}</div><b>${esc(x.titulo)}</b><div style="font-size:12px;color:var(--muted)">${esc(x.det || '')}${x.em ? ' · ' + fmtDH(x.em) : ''}</div></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap">${x.acoes.map(([a, r, c]) => `<button class="btn sm ${c}" data-acao="${a}" data-mid="${esc(x.mid)}" type="button">${esc(r)}</button>`).join('')}</div></div>`;
  return `<a href="${esc(x.href)}" style="display:flex;gap:10px;align-items:center;padding:10px 0;border-bottom:1px solid var(--line);text-decoration:none;color:inherit">
    <div style="font-size:20px;width:28px;text-align:center">${ic}</div>
    <div style="flex:1;min-width:0"><div style="font-size:12px;color:var(--muted)">${esc(tp)}</div><b>${esc(x.titulo)}</b>
      <div style="font-size:12px;color:var(--muted)">${esc(x.det || '')}${aba === 'hist' ? ' · ' + (x.quem ? 'por ' + esc(x.quem) + ' · ' : '') + fmtDH(x.em) + (x.ver ? ' · nº ' + esc(x.ver) : '') : x.em ? ' · ' + fmtDH(x.em) : ''}</div></div>
    ${x.st ? `<span class="badge ${x.st[1]}">${esc(x.st[0])}</span>` : aba === 'mim' ? '<span class="btn sm primary">Assinar</span>' : ''}</a>`;
}
function render() {
  $$('#seg button').forEach(b => b.classList.toggle('on', b.dataset.tab === V.tab));
  if (!S.carregado) { $('#body').innerHTML = '<div class="card">Carregando…</div>'; return; }
  const nMim = S.mim.reduce((a, x) => a + (x.n || 1), 0), nEnv = S.env.filter(x => x.st && /Aguard/.test(x.st[0])).length;
  const L = S[V.tab].filter(x => !V.busca || nr(x.titulo + ' ' + x.det + ' ' + (x.quem || '')).includes(nr(V.busca)));
  const vazio = { mim: 'Nenhuma assinatura pendente para você. 👍', env: 'Você não tem pedidos de assinatura em andamento.', hist: 'Nada assinado ainda.' }[V.tab];
  $('#body').innerHTML = `<div class="kpis">${kpiAbre(kpi('Esperando você', nMim, nMim ? 'warn' : ''), () => ['O que falta você assinar ou aprovar.', S.mim.map(x => [x.titulo, kpiAbre.j((TIPOS[x.tipo] || ['', ''])[1], x.det), x.em ? fmtDH(x.em) : (x.st || [''])[0], x.acoes ? '' : x.href])])}${kpiAbre(kpi('Enviados por você aguardando', nEnv), () => ['Pedidos seus que outra pessoa ainda não assinou.', S.env.filter(x => x.st && /Aguard/.test(x.st[0])).map(x => [x.titulo, kpiAbre.j((TIPOS[x.tipo] || ['', ''])[1], x.det), x.em ? fmtDH(x.em) : (x.st || [''])[0], x.href])])}${kpiAbre(kpi('No histórico', S.hist.length), () => ['O que já foi assinado e você pode ver.', S.hist.map(x => [x.titulo, kpiAbre.j((TIPOS[x.tipo] || ['', ''])[1], x.det), x.em ? fmtDH(x.em) : (x.st || [''])[0], x.href])])}</div>
    <div class="card">${V.tab !== 'mim' ? `<input id="busca" placeholder="Buscar" value="${esc(V.busca)}" style="width:100%;padding:9px;border:1px solid #cfd4dc;border-radius:8px;margin-bottom:6px">` : ''}
    ${L.slice(0, 300).map(x => linha(x, V.tab)).join('') || `<p class="cs" style="margin:6px 0">${vazio}</p>`}
    ${V.tab === 'hist' && L.length ? '<div class="actions"><button class="btn sm ghost" id="exp" type="button">Exportar histórico</button></div>' : ''}</div>
    <p class="cs">Os documentos dos funcionários (termo e ficha de EPI, OS, listas de presença, LGPD) são assinados no Portal do Aluno e ficam na ficha de cada um.</p>`;
  const b = $('#busca'); if (b) b.oninput = () => { clearTimeout(b._t); b._t = setTimeout(() => { V.busca = b.value; render(); const n = $('#busca'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); };
  const ex = $('#exp'); if (ex) ex.onclick = () => PrevRel.escolher({ modelo: 'rel_painel', titulo: 'Histórico de assinaturas e aprovações', cols: [{ t: 'Tipo' }, { t: 'Assunto' }, { t: 'Detalhe' }, { t: 'Assinado / aprovado por' }, { t: 'Data e hora' }, { t: 'Nº de verificação' }],
    linhas: L.map(x => [(TIPOS[x.tipo] || ['', ''])[1], x.titulo, x.det, x.quem || '', fmtDH(x.em), x.ver || '']), filtros: V.busca || 'Tudo', arquivo: 'Historico de assinaturas' });
}
/* de acordo da prática: emite o certificado do curso EaD já com a assinatura de quem deu o de acordo (instrutor / RT / TST do certificado).
   Mesmo cálculo de hash do módulo Treinamentos (certCanon), para o de acordo valer lá também. */
const dig = v => str(v).replace(/\D/g, '');
const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(x => x.toString(16).padStart(2, '0')).join('');
const canon = r => ['PREVINE-CERT-v1', r.codigo, r.nome, dig(r.cpf), r.tipoNome, r.norma, +r.cargaHoraria || 0, r.inicio, r.termino, r.validade, r.instrutor, r.instrutorQualif, r.rt, r.rtQualif, r.tst, r.tstRegistro, str(r.conteudo).replace(/\s+/g, ' ').trim()].map(str).join('|');
const addM = (d, n) => { const x = new Date(str(d).slice(0, 10) + 'T12:00:00'); x.setMonth(x.getMonth() + n); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
async function praticaOk(mid) {
  const dd = async p => { const s = await db.doc(p).get(); return s.exists ? s.data() : null; };
  const m = await dd('matriculas/' + mid); if (!m) throw new Error('matrícula não encontrada');
  const cu = await dd('cursos/' + m.cursoId), em = new Date().toISOString(), hoje = em.slice(0, 10), nome = str(F.nome), k = nr(nome).replace(/[^a-z0-9]+/g, '_');
  let certId = m.certId || '';
  if (!certId && cu) {
    const [t, f, e] = await Promise.all([dd('trein_tipos/' + cu.tipoId), dd('funcionarios/' + m.funcionarioId), dd('config/empresa')]);
    if (t && f) {
      const E = e || {}, pad = cu.instrPadrao !== false && !!str(E.instrutorNome), termino = hoje, inicio = str(m.inicioCert || m.inicioEm || m.liberadoEm || termino).slice(0, 10), tf = str(m.terminoCert || termino).slice(0, 10);
      const r = { turma: 'EAD-' + m.cursoId.slice(0, 6).toUpperCase(), origem: 'ead', cursoId: m.cursoId, funcionarioId: m.funcionarioId, nome: str(f.nome).trim(), matricula: str(f.matricula), cpf: str(f.cpf), funcao: str(f.funcao), tipoId: cu.tipoId, tipoNome: str(t.nome), norma: str(t.norma), cargaHoraria: +cu.cargaHoraria || 0, conteudo: str(t.conteudo),
        inicio, termino: tf, validade: +t.validadeMeses ? addM(tf, +t.validadeMeses) : '', local: 'Portal do Aluno + prática presencial', instrutor: pad ? str(E.instrutorNome) : str(cu.instrutor), instrutorQualif: pad ? str(E.instrutorQualif) : str(cu.instrutorQualif), rt: pad ? str(E.instrutorNome) : str(cu.instrutor), rtQualif: pad ? str(E.instrutorQualif) : str(cu.instrutorQualif), tst: str(E.tstNome), tstRegistro: str(E.tstRegistro),
        codigo: 'E' + tf.replace(/-/g, '').slice(2) + '-' + mid.slice(-6).toUpperCase(), criadoEm: em, por: UID, assinAluno: m.assinCert || null };
      // quem dá o de acordo entre os aprovadores do certificado (o seu nome aparece como instrutor / RT / TST)
      const papeis = []; const add = (n, p) => { if (str(n).trim() && !papeis.some(x => nr(x.n) === nr(n))) papeis.push({ n: str(n).trim(), p }); };
      add(r.instrutor, nr(r.rt) === nr(r.instrutor) ? 'Instrutor e Responsável Técnico' : 'Instrutor'); if (nr(r.rt) !== nr(r.instrutor)) add(r.rt, 'Responsável Técnico'); add(r.tst, 'Técnico de Segurança do Trabalho');
      const meu = papeis.find(x => nr(x.n) === EU);
      if (meu) {
        const h = await sha(canon(r)); const item = { id: 'ead_' + mid, codigo: r.codigo, participante: r.nome, cpf: str(r.cpf), treinamento: r.tipoNome, carga: r.cargaHoraria, inicio: r.inicio, termino: r.termino, validade: r.validade, papel: meu.p, hash: h };
        const hashLote = await sha(JSON.stringify({ nome, uid: UID, em, itens: [[item.id, h]] })); const lref = db.collection('aprov_lotes').doc();
        await lref.set({ nome, uid: UID, em, ua: navigator.userAgent, qtd: 1, itens: [item], hashLote, origem: 'prática presencial' });
        r.aprov = { [k]: { nome, papel: meu.p, uid: UID, em, hash: h, lote: lref.id } };
      }
      await db.doc('treinamentos/ead_' + mid).set(r); certId = 'ead_' + mid;
    }
  }
  await db.doc('matriculas/' + mid).update(Object.assign({ praticaOk: true, praticaEm: hoje, praticaPor: UID, praticaNome: nome, praticaAcordo: { nome, uid: UID, em, ua: navigator.userAgent } }, certId ? { certId } : {}));
  return !!certId;
}
document.addEventListener('click', async e => { const bt = e.target.closest('[data-acao]'); if (!bt) return; const id = bt.dataset.mid, hoje = new Date().toISOString().slice(0, 10); bt.disabled = true;
  try {
    if (bt.dataset.acao === 'pra-ok') { const ok = await praticaOk(id); toast(ok ? 'De acordo registrado. Certificado emitido com a sua assinatura.' : 'De acordo da prática registrado.', 'ok'); }
    else if (bt.dataset.acao === 'pra-nao') { await db.doc('matriculas/' + id).update({ praticaNegadaEm: hoje, praticaNegadaPor: str(F.nome) }); toast('Anotado: a prática ainda não houve. Pergunto de novo em 7 dias.', 'ok'); }
    carregar();
  } catch (er) { bt.disabled = false; toast('Não foi possível registrar (permissão?).', 'bad'); } });
document.addEventListener('click', e => { const t = e.target.closest('#seg [data-tab]'); if (t) { V.tab = t.dataset.tab; V.busca = ''; history.replaceState(null, '', '#' + V.tab); render(); } });
(async () => {
  db = await claude.use('db'); F = window.__FB || {}; EU = nr(F.nome); UID = F.uid || ''; EMAIL = str(F.email || (F.user || {}).email).toLowerCase(); PAPEL = (F.perfil || {}).papel || F.papelGeral || '';
  if (!['mim', 'env', 'hist'].includes(V.tab)) V.tab = 'mim';
  render(); const c = $('#conn'); c.textContent = 'Online'; c.className = 'conn ok';
  await carregar();
  setInterval(() => { if (document.visibilityState === 'visible') carregar(); }, 300000);
})();
