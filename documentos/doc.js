/* Módulo Documentação: lista mestra de documentos com código, tipo, área, cliente, responsável,
   revisão, aprovação, validade e histórico de revisões. Arquivos guardados no banco, em partes. */
"use strict";
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = v => v == null ? '' : String(v);
const norm = s => str(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const z2 = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + z2(d.getMonth() + 1) + '-' + z2(d.getDate());
const hoje = () => ymd(new Date());
const addDias = n => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
const addMeses = (s, n) => { const d = new Date((s || hoje()) + 'T12:00:00'); d.setMonth(d.getMonth() + n); return ymd(d); };
const fmtD = s => { s = str(s).slice(0, 10); const p = s.split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : '—'; };
const fmtTam = b => b > 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const revTxt = n => 'Rev. ' + z2(+n || 0);
const extDe = n => (str(n).split('.').pop() || '').toLowerCase().slice(0, 4);
let tt; const toast = (t, k) => { const e = $('#toast'); e.textContent = t; e.className = 'show ' + (k || ''); clearTimeout(tt); tt = setTimeout(() => e.className = '', 3200); };
const kpi = (t, n, k, f) => `<button class="kpi ${k || ''}" ${f ? `data-kf="${f}"` : ''} style="border:0;text-align:left;cursor:${f ? 'pointer' : 'default'}"><div class="n">${n}</div><div class="t">${t}</div></button>`;

const TIPOS_PADRAO = [
  ['Manual / política', 'MAN'], ['Procedimento de gestão', 'PG'], ['Procedimento operacional', 'PO'], ['Instrução de trabalho', 'IT'], ['Formulário / modelo', 'FOR'],
  ['Registro', 'REG'], ['Material de treinamento', 'MT'], ['Plano / programa', 'PL'], ['APR padrão', 'APR'], ['Plano de rigging / içamento', 'PR'], ['Laudo / relatório técnico', 'LT'], ['ART', 'ART'],
  ['PGR / inventário de riscos', 'PGR'], ['PCMSO', 'PCM'], ['Certificado / licença', 'CL'], ['Contrato / aditivo', 'CT'], ['Proposta comercial', 'PC'],
  ['Desenho / diagrama', 'DE'], ['Norma de cliente', 'NC'], ['Outro', 'OU']];
/* processos do Sistema de Gestão Integrado (ISO 9001, 14001 e 45001): a sigla entra no código */
const PROCS_PADRAO = [['SGI', 'Sistema de Gestão Integrado'], ['QUA', 'Qualidade (ISO 9001)'], ['AMB', 'Meio Ambiente (ISO 14001)'], ['SST', 'Saúde e Segurança (ISO 45001)'],
  ['MNT', 'Manutenção'], ['OPE', 'Operação / execução'], ['RH', 'Recursos Humanos'], ['ADM', 'Administrativo e financeiro'], ['COM', 'Comercial'], ['SUP', 'Suprimentos e compras']];
const STATUS = { vigente: ['Vigente', 'b-ok'], aprovacao: ['Aguardando aprovação', 'b-warn'], revisao: ['Em revisão', 'b-warn'], rascunho: ['Rascunho', 'b-mut'], obsoleto: ['Obsoleto', 'b-bad'] };
/* modelos que o próprio portal gera: o código e a revisão aprovados aqui saem no cabeçalho do PDF */
const MODELOS_PORTAL = [['', 'Não é modelo do portal'], ['os', 'OS de segurança'], ['ficha', 'Ficha de controle de EPI'], ['termoepi', 'Termo de EPI (admissão)'], ['lista', 'Lista de presença'], ['certificado', 'Certificado de treinamento'], ['carta', 'Carta-convite'], ['lgpd', 'Termo LGPD'], ['fichacad', 'Ficha cadastral de admissão'], ['rel_funcionarios', 'Relatório: relação de funcionários'], ['rel_folha', 'Relatório: folha, horas e remuneração'], ['rel_absenteismo', 'Relatório: absenteísmo'], ['rel_cautelas', 'Relatório: cautelas de ferramentas'], ['rel_ocorrencias', 'Relatório: ocorrências com ferramentas'], ['rel_entregas_epi', 'Relatório: entregas de EPI'], ['rel_ficha_epi', 'Relatório: histórico de EPI do funcionário'], ['rel_matriz_trein', 'Relatório: matriz de treinamentos'], ['rel_deacordo', 'Relatório: de acordo dos certificados'], ['rel_lista_mestra', 'Relatório: lista mestra de documentos'], ['rel_deslocamentos', 'Relatório: deslocamentos (alocação em OM)'], ['rel_indicador', 'Relatório: base de indicador'], ['relatorio', 'Relatório: outros']];
const MAX = 15 * 1048576, PARTE = 700000;

const D = { docs: [], areas: [], cfg: {}, funcoes: [] };
const V = { tab: 'docs', busca: '', tipo: '', area: '', cliente: '', status: 'ativos', venc: '', ordem: 'codigo', vinc: '' };
let db = null, EDITA = false, ADMIN = false, MEU = '', ABERTO = '', ESPERA = '', EMDET = '', APROVS = [];

const tipos = () => (D.cfg.tipos && D.cfg.tipos.length ? D.cfg.tipos : TIPOS_PADRAO.map(([nome, pref]) => ({ nome, pref })));
const prefixoEmp = () => str(D.cfg.prefixo || '');
const procs = () => (D.cfg.procs && D.cfg.procs.length ? D.cfg.procs : PROCS_PADRAO.map(([sigla, nome]) => ({ sigla, nome })));
const eu = n => norm(n) && norm(n) === norm(MEU);
/* padrão: quem elaborou não revisa nem aprova, nem sendo administrador. Revisar é só de quem foi indicado; aprovar, do indicado ou de um administrador que também esteja na lista de quem aprova */
const podeAprovar = d => { if (!(d && d.pend)) return false; const p = d.pend, dele = eu(p.aprovador); if (!d.padrao) return dele || ADMIN; if (Compara.mesmoNome(MEU, p.elaborador)) return false; return p.etapa === 'verificacao' ? dele : (dele || ADMIN) && Compara.naLista(Compara.papeis(D.cfg).aprova, MEU); };
const elab = p => (p && p.elaborador) || (p && p.por) || ''; const podeDevolver = d => podeAprovar(d) || !!(d && d.padrao && d.pend && ADMIN);
const areaNome = id => (D.areas.find(a => a.id === id) || {}).nome || '';
const docBy = id => D.docs.find(d => d.id === id);
/* vínculos opcionais do documento (áreas, subáreas e funções): só para achar e organizar; não cria treinamento */
const subNomeDoc = sid => { for (const a of D.areas) { const s = (a.subs || []).find(x => x.id === sid); if (s) return a.nome + ' → ' + s.nome; } return ''; };
const vincDe = d => { const v = (d && d.vinc) || {}; return { areaIds: v.areaIds || [], subIds: v.subIds || [], funcoes: v.funcoes || [] }; };
const vincTxt = d => { const v = vincDe(d); return [].concat(v.areaIds.map(areaNome), v.subIds.map(subNomeDoc), v.funcoes).filter(Boolean); };
const vincOk = d => { if (!V.vinc) return true; const v = vincDe(d); if (V.vinc === 'sem') return !v.areaIds.length && !v.subIds.length && !v.funcoes.length;
  const k = V.vinc.slice(2); return V.vinc[0] === 'a' ? v.areaIds.includes(k) || D.areas.some(a => a.id === k && (a.subs || []).some(s => v.subIds.includes(s.id))) : V.vinc[0] === 's' ? v.subIds.includes(k) : v.funcoes.some(f => norm(f) === norm(k)); };
const sitVal = d => !d.validade ? '' : d.validade < hoje() ? 'vencido' : d.validade <= addDias(30) ? 'vence' : 'ok';
const vencBadge = d => { const s = sitVal(d); return d.status === 'obsoleto' || !s ? '' : s === 'vencido' ? '<span class="badge b-bad">Revisão vencida</span>' : s === 'vence' ? '<span class="badge b-warn">Revisar em breve</span>' : ''; };
/* padrão enviado em Subir padrão (padrao.html): enquanto o robô monta a máscara, e as duas etapas do de acordo (quem revisa, depois quem aprova) */
const naMascara = d => ['fila', 'rodando'].includes((d.mascara || {}).st), mascBadge = d => naMascara(d) ? `<span class="badge b-info">${revTxt(d.mascara.rev)} passando para a máscara</span>` : (d.mascara || {}).st === 'erro' ? '<span class="badge b-bad">Não passou para a máscara</span>' : '', etapaV = p => !!p && p.etapa === 'verificacao';
const stBadge = d => { const s = STATUS[d.status] || STATUS.vigente; return mascBadge(d) + (d.padrao && d.rev == null && !d.pend && mascBadge(d) ? '' : `<span class="badge ${s[1]}">${s[0]}</span>`) + (d.pend && d.status !== 'aprovacao' ? `<span class="badge b-warn">${revTxt(d.pend.rev)} aguardando aprovação</span>` : '') + (d.pend && d.pend.recusa ? '<span class="badge b-bad">Recusada: corrigir</span>' : ''); };
const clientes = () => [...new Set(D.docs.map(d => str(d.cliente).trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt'));
const sugerirCodigo = (tipo, proc) => { const t = tipos().find(x => x.nome === tipo) || {}; const base = (prefixoEmp() ? prefixoEmp() + '-' : '') + (t.pref || 'DOC') + '-' + (proc || 'SGI') + '-';
  const n = D.docs.map(d => str(d.codigo)).filter(c => c.startsWith(base)).map(c => parseInt(c.slice(base.length), 10) || 0); return base + String(Math.max(0, ...n) + 1).padStart(3, '0'); };

/* ---------- duas pessoas no mesmo documento ----------
   Só grava se ninguém mudou o documento depois que esta tela foi aberta. Se mudou, avisa quem foi e não troca nada. */
class Mudou extends Error {}
async function gravarDoc(d, up) {
  up = Object.assign({}, up, { atualizadoPor: MEU }); Object.keys(up).forEach(k => up[k] === undefined && delete up[k]);
  const ref = db.doc('docs/' + d.id);
  await db.runTransaction(async tx => { const s = await tx.get(ref); if (!s.exists) throw new Mudou('Este documento não existe mais.'); const a = s.data();
    if (str(a.atualizadoEm) !== str(d.atualizadoEm)) throw new Mudou(`${a.atualizadoPor || 'Outra pessoa'} mudou este documento enquanto você editava. Nada foi gravado: feche, abra de novo e refaça a sua mudança.`);
    tx.update(ref, up); }).catch(e => { if (/mudou este documento|não existe mais/.test(e.message)) throw new Mudou(e.message); throw e; });
}
const falhou = (e, txt) => toast(e instanceof Mudou ? e.message : txt, 'bad');

/* ---------- arquivos em partes ---------- */
const b64De = f => new Promise((ok, err) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = err; r.readAsDataURL(f); });
async function sha256(f) { try { const h = await crypto.subtle.digest('SHA-256', await f.arrayBuffer()); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join(''); } catch (e) { return ''; } }
async function gravarArquivo(f, extra, prog) {
  const b64 = await b64De(f), partes = Math.ceil(b64.length / PARTE) || 1, sha = await sha256(f);
  const r = db.collection('docfiles').doc(); const id = r.id;
  await r.set(Object.assign({ nome: f.name, tipo: f.type || '', tam: f.size, partes, sha, em: new Date().toISOString(), por: MEU, completo: false }, extra));
  for (let i = 0; i < partes; i++) { await db.doc(`docfiles/${id}/p/${i}`).set({ i, d: b64.slice(i * PARTE, (i + 1) * PARTE) }); prog && prog((i + 1) / partes); }
  await db.doc('docfiles/' + id).update({ completo: true });
  return { id, nome: f.name, tipo: f.type || '', tam: f.size, sha };
}
async function baixar(arq) {
  if (!arq || !arq.id) return toast('Sem arquivo anexado.', 'bad');
  toast('Baixando ' + arq.nome + '…');
  try {
    const m = await db.doc('docfiles/' + arq.id).get(); if (!m.exists) throw new Error('não encontrado');
    let b64 = ''; for (let i = 0; i < (m.data().partes || 1); i++) { const p = await db.doc(`docfiles/${arq.id}/p/${i}`).get(); if (!p.exists) throw new Error('incompleto'); b64 += p.data().d; }
    const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([u8], { type: arq.tipo || 'application/octet-stream' }));
    const a = document.createElement('a'); a.href = url; a.download = arq.nome || 'documento'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) { toast('Não foi possível baixar o arquivo. Verifique a conexão.', 'bad'); }
}

/* ---------- dados ---------- */
function ouvir() {
  const q = EDITA ? db.collection('docs') : db.collection('docs').where('restrito', '==', false);
  q.onSnapshot(s => { D.docs = s.docs.map(d => Object.assign({}, d.data(), { id: d.id })); if (ESPERA && docBy(ESPERA)) { const i = ESPERA; ESPERA = ''; detalhe(i); } else if (EMDET && docBy(EMDET)) detalhe(EMDET); render(); }, () => toast('Sem permissão para ler os documentos.', 'bad'));
  db.collection('areas').onSnapshot(s => { D.areas = s.docs.map(d => Object.assign({}, d.data(), { id: d.id })).sort((a, b) => str(a.nome).localeCompare(str(b.nome), 'pt')); }, () => {});
  db.doc('config/documentos').onSnapshot(s => { D.cfg = s.exists ? s.data() : {}; if (EMDET && (docBy(EMDET) || {}).padrao) detalhe(EMDET); render(); }, () => {});
  /* funções para os vínculos: as da matriz por função e as das vagas fixas */
  const FN = {}; const juntaFn = () => { const m = new Map(); Object.values(FN).flat().forEach(f => { f = str(f).trim(); if (f && !m.has(norm(f))) m.set(norm(f), f); }); D.funcoes = [...m.values()].sort((a, b) => a.localeCompare(b, 'pt')); };
  ['matriz_funcao', 'vagas'].forEach(c => db.collection(c).onSnapshot(s => { FN[c] = s.docs.map(x => x.data().funcao); juntaFn(); }, () => {}));
}

/* ---------- lista ---------- */
function filtrados() {
  const b = norm(V.busca);
  return D.docs.filter(d => (V.status === 'ativos' ? d.status !== 'obsoleto' : !V.status || d.status === V.status)
    && (!V.tipo || d.tipo === V.tipo) && (!V.area || d.areaId === V.area) && (!V.cliente || d.cliente === V.cliente)
    && (!V.venc || (V.venc === 'vencido' ? sitVal(d) === 'vencido' && d.status !== 'obsoleto' : V.venc === 'vence' ? sitVal(d) === 'vence' && d.status !== 'obsoleto' : true))
    && vincOk(d)
    && (!b || norm([d.codigo, d.titulo, d.tipo, d.cliente, d.responsavel, areaNome(d.areaId), (d.tags || []).join(' '), d.descricao, vincTxt(d).join(' ')].join(' ')).includes(b)))
    .sort((x, y) => V.ordem === 'titulo' ? str(x.titulo).localeCompare(str(y.titulo), 'pt') : V.ordem === 'recentes' ? str(y.atualizadoEm).localeCompare(str(x.atualizadoEm)) : V.ordem === 'validade' ? str(x.validade || '9999').localeCompare(str(y.validade || '9999')) : str(x.codigo).localeCompare(str(y.codigo), 'pt', { numeric: true }));
}
const linha = d => `<div class="drow" data-open="${esc(d.id)}"><div class="ext ${esc(extDe((d.arquivo || {}).nome))}">${esc(extDe((d.arquivo || {}).nome).toUpperCase() || '—')}</div>
  <div class="main"><div><span class="dcod">${esc(d.codigo)}</span> · <b>${esc(d.titulo)}</b></div>
  <div class="note">${esc([d.tipo, areaNome(d.areaId), d.cliente].filter(Boolean).join(' · '))}</div>
  <div class="note">${d.rev == null && (d.pend || d.mascara) ? revTxt((d.pend || d.mascara).rev) + (d.pend ? ' (em aprovação)' : ' (ainda sem aprovação)') : revTxt(d.rev) + ' de ' + fmtD(d.dataRev)}${d.procSigla ? ' · ' + esc(d.procSigla) : ''}${d.validade ? ' · revisar até ' + fmtD(d.validade) : ''}${d.responsavel ? ' · resp.: ' + esc(d.responsavel) : ''}</div>
  <div class="tags">${stBadge(d)}${vencBadge(d)}${d.restrito ? '<span class="badge b-mut">🔒 Restrito</span>' : ''}${(d.tags || []).map(t => `<span class="tag">${esc(t)}</span>`).join('')}${(L => L.length ? `<span class="tag" style="background:var(--info-bg);color:var(--info)" title="${esc(L.join(' · '))}">🔗 ${esc(L.slice(0, 3).join(' · '))}${L.length > 3 ? ' +' + (L.length - 3) : ''}</span>` : '')(vincTxt(d))}</div></div>
  ${(d.arquivo || {}).id ? `<button class="btn sm ghost" data-dl="${esc(d.id)}" title="Baixar a revisão atual">⬇</button>` : ''}</div>`;

function tDocs() {
  const A = D.docs.filter(d => d.status !== 'obsoleto'), L = filtrados();
  const venc = A.filter(d => sitVal(d) === 'vencido').length, breve = A.filter(d => sitVal(d) === 'vence').length;
  const opt = (arr, sel, todos) => `<option value="">${todos}</option>` + arr.map(([v, t]) => `<option value="${esc(v)}" ${sel === v ? 'selected' : ''}>${esc(t)}</option>`).join('');
  $('#body').innerHTML = `<div class="kpis" style="margin-bottom:12px">${kpi('Vigentes', A.filter(d => d.status === 'vigente').length, 'ok', 'vigente')}${kpi('Aguardando aprovação', A.filter(d => d.pend).length, A.some(d => d.pend) ? 'warn' : '', 'aprovacao')}${kpi('Em revisão', A.filter(d => d.status === 'revisao').length, 'warn', 'revisao')}${kpi('Revisão vencida', venc, venc ? 'bad' : '', 'vencido')}${kpi('Revisar em 30 dias', breve, breve ? 'warn' : '', 'vence')}${kpi('Rascunhos', A.filter(d => d.status === 'rascunho').length, '', 'rascunho')}${kpi('Obsoletos', D.docs.length - A.length, '', 'obsoleto')}</div>
    <div class="top2"><input type="search" id="f-b" placeholder="Buscar por código, título, cliente, palavra-chave…" value="${esc(V.busca)}">${ADMIN ? '<button class="btn ghost" id="lote" title="Vários documentos já aprovados de uma vez (um arquivo = um documento)">Importar já aprovados</button>' : ''}${EDITA ? '<a class="btn accent" style="text-decoration:none" href="padrao.html">Subir padrão</a>' : ''}${EDITA ? '<button class="btn primary" id="novo">+ Novo documento</button>' : ''}</div>
    <div class="top2"><select id="f-t">${opt(tipos().map(t => [t.nome, t.nome]), V.tipo, 'Todos os tipos')}</select><select id="f-a">${opt(D.areas.map(a => [a.id, a.nome]), V.area, 'Todas as áreas')}</select>
      <select id="f-c">${opt(clientes().map(c => [c, c]), V.cliente, 'Todos os clientes')}</select>
      <select id="f-vi" title="Vínculo com área, subárea ou função">${opt([['sem', 'Sem vínculo']].concat(D.areas.flatMap(a => [['a:' + a.id, 'Área: ' + a.nome]].concat((a.subs || []).map(s => ['s:' + s.id, 'Subárea: ' + a.nome + ' → ' + s.nome]))), D.funcoes.map(f => ['f:' + f, 'Função: ' + f])), V.vinc, 'Qualquer vínculo')}</select>
      <select id="f-s"><option value="ativos" ${V.status === 'ativos' ? 'selected' : ''}>Sem os obsoletos</option><option value="" ${!V.status ? 'selected' : ''}>Todas as situações</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${V.status === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select>
      <select id="f-v"><option value="">Qualquer validade</option><option value="vencido" ${V.venc === 'vencido' ? 'selected' : ''}>Revisão vencida</option><option value="vence" ${V.venc === 'vence' ? 'selected' : ''}>Revisar em 30 dias</option></select>
      <select id="f-o">${[['codigo', 'Ordem: código'], ['titulo', 'Ordem: título'], ['recentes', 'Atualizados recentemente'], ['validade', 'Próximos a revisar']].map(([v, t]) => `<option value="${v}" ${V.ordem === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <button class="btn sm ghost" id="limpar">Limpar filtros</button><button class="btn sm ghost" id="exp">Exportar lista mestra</button></div>
    <div class="card" style="padding:2px 14px"><p class="note" style="margin:8px 0 0">${L.length} documento(s)</p>${L.map(linha).join('') || `<div class="empty" style="margin:10px 0">${D.docs.length ? 'Nenhum documento com esses filtros.' : EDITA ? 'Nenhum documento ainda. Toque em "+ Novo documento" para anexar o primeiro.' : 'Nenhum documento liberado para você.'}</div>`}</div>`;
  const re = () => { const p = $('#f-b').selectionStart; tDocs(); const b = $('#f-b'); b.focus(); b.setSelectionRange(p, p); };
  $('#f-b').oninput = e => { V.busca = e.target.value; re(); };
  [['#f-t', 'tipo'], ['#f-a', 'area'], ['#f-c', 'cliente'], ['#f-vi', 'vinc'], ['#f-s', 'status'], ['#f-v', 'venc'], ['#f-o', 'ordem']].forEach(([s, k]) => $(s).onchange = e => { V[k] = e.target.value; tDocs(); });
  $('#limpar').onclick = () => { Object.assign(V, { busca: '', tipo: '', area: '', cliente: '', status: 'ativos', venc: '', vinc: '' }); tDocs(); };
  $('#exp').onclick = () => exportar(L);
  if ($('#novo')) $('#novo').onclick = () => form();
  if ($('#lote')) $('#lote').onclick = () => importarLote();
  $$('[data-kf]').forEach(b => b.onclick = () => { const f = b.dataset.kf; if (f === 'aprovacao') { V.tab = 'aprov'; return render(); } if (f === 'vencido' || f === 'vence') Object.assign(V, { venc: f, status: 'ativos' }); else Object.assign(V, { status: f, venc: '' }); tDocs(); });
}
function tRev() {
  const A = D.docs.filter(d => d.status !== 'obsoleto');
  const grupo = (t, L, vazio) => `<h3>${t} (${L.length})</h3><div class="card" style="padding:2px 14px">${L.map(linha).join('') || `<p class="note">${vazio}</p>`}</div>`;
  const porVal = (a, b) => str(a.validade).localeCompare(str(b.validade));
  $('#body').innerHTML = `<p class="note">Documentos que precisam de atenção: revisão vencida, revisão nos próximos 60 dias, em revisão ou ainda em rascunho.</p>
    ${grupo('Revisão vencida', A.filter(d => sitVal(d) === 'vencido').sort(porVal), 'Nenhum documento com revisão vencida.')}
    ${grupo('Revisar nos próximos 60 dias', A.filter(d => d.validade && d.validade >= hoje() && d.validade <= addDias(60)).sort(porVal), 'Nada para os próximos 60 dias.')}
    ${grupo('Em revisão', A.filter(d => d.status === 'revisao'), 'Nenhum documento em revisão.')}
    ${grupo('Rascunhos (ainda não aprovados)', A.filter(d => d.status === 'rascunho'), 'Nenhum rascunho.')}`;
}
function tAprov() {
  const P = D.docs.filter(d => d.pend), meus = P.filter(d => eu(d.pend.aprovador)), outros = P.filter(d => !eu(d.pend.aprovador));
  const lin = (d, ck) => `<div class="drow" data-open="${esc(d.id)}">${ck && !d.pend.recusa ? `<input type="checkbox" class="lote" data-id="${esc(d.id)}" ${((d.pend.conferencia || {}).avisos || []).length ? '' : 'checked'} style="width:22px;height:22px;flex:none;margin-right:4px">` : ''}<div class="ext ${esc(extDe(((d.pend || {}).arquivo || {}).nome))}">${esc(extDe(((d.pend || {}).arquivo || {}).nome).toUpperCase() || '—')}</div>
    <div class="main"><div><span class="dcod">${esc(d.codigo)}</span> · <b>${esc(d.titulo)}</b></div>
    <div class="note">${revTxt(d.pend.rev)} · enviada por ${esc(d.pend.por || '—')} em ${fmtD(d.pend.data)} · ${etapaV(d.pend) ? 'revisa' : 'aprovador'}: <b>${esc(d.pend.aprovador || '—')}</b>${etapaV(d.pend) ? ', depois ' + esc(d.pend.final) + ' aprova' : ''}</div>
    <div class="note">${esc(d.pend.motivo || '')}</div>${((d.pend.conferencia || {}).avisos || []).length ? '<div class="note" style="color:var(--warn)">Tem aviso da máscara para conferir: abra antes.</div>' : ''}${d.pend.recusa ? `<div class="note" style="color:var(--bad)">Recusada por ${esc(d.pend.recusa.por)}: ${esc(d.pend.recusa.motivo)}</div>` : ''}</div></div>`;
  $('#body').innerHTML = `<p class="note">Todo documento novo e toda nova revisão só valem depois de aprovados por quem foi indicado como aprovador. Enquanto isso, a revisão anterior continua vigente.</p>
    <h3>Aguardando a sua aprovação (${meus.length})</h3>${meus.some(d => !d.pend.recusa) ? `<div class="top2" style="align-items:center"><label style="display:flex;gap:6px;align-items:center;color:var(--ink)"><input type="checkbox" id="lote-all" checked style="width:20px;height:20px"> Marcar todos</label><button class="btn primary" id="lote-go">Aprovar selecionados</button></div><p class="note">Confira os arquivos antes (toque no documento e em Ver). Os desmarcados continuam aguardando.</p>` : ''}<div class="card" style="padding:2px 14px">${meus.map(d => lin(d, true)).join('') || '<p class="note">Nada aguardando você.</p>'}</div>
    <h3>Aguardando outros aprovadores (${outros.length})</h3><div class="card" style="padding:2px 14px">${outros.map(d => lin(d, ADMIN)).join('') || '<p class="note">Nenhum.</p>'}</div>`;
  $$('#body .lote').forEach(c => c.onclick = e => e.stopPropagation());
  const all = $('#lote-all'); if (all) all.onchange = () => $$('#body .lote').forEach(c => c.checked = all.checked);
  const go = $('#lote-go'); if (go) go.onclick = async () => {
    const ids = $$('#body .lote').filter(c => c.checked).map(c => c.dataset.id); if (!ids.length) return toast('Marque pelo menos um documento.', 'bad');
    const nv = ids.filter(i => etapaV((docBy(i) || {}).pend)).length, na = ids.length - nv; if (!confirm([na && `Aprovar ${na} documento(s)? Cada um passa a ser a revisão vigente e recebe o carimbo de aprovação.`, nv && `Dar o de acordo em ${nv} padrão(ões) que você revisa? Eles seguem para quem aprova.`].filter(Boolean).join('\n\n'))) return;
    go.disabled = true; let ok = 0, falhas = [];
    for (const id of ids) { const d = docBy(id); go.textContent = `Aprovando ${ok + falhas.length + 1} de ${ids.length}…`; try { if (d && await aprovar(d, true)) ok++; } catch (e) { falhas.push(d ? d.codigo : id); } }
    toast(nv ? `${ok} com o seu de acordo.` : `${ok} aprovado(s).` + (falhas.length ? ' Não foi possível: ' + falhas.join(', ') : ''), falhas.length ? 'bad' : 'ok'); render();
  };
}
/* quem elabora e quem aprova padrão: um nome por linha, igual ao do cadastro. Técnico de segurança entra sozinho, pelo cargo */
const linhasDe = id => [...new Map(($(id) ? $(id).value : '').split('\n').map(x => x.trim().replace(/\s+/g, ' ')).filter(Boolean).map(x => [norm(x), x])).values()];
const lerPapeis = () => $('#c-ela') && !$('#c-ela').readOnly ? { elabora: linhasDe('#c-ela'), revisa: ((D.cfg || {}).papeis || {}).revisa || [], aprova: linhasDe('#c-apr') } : (D.cfg || {}).papeis || {};
function cfgPapeis() {
  const P = Compara.papeis(D.cfg, D.func || [], D.usu || []), c = (D.cfg || {}).papeis || {}, ro = ['admin', 'gestao'].includes((window.__FB || {}).papel) ? '' : 'readonly', st = x => `<div class="note" style="display:flex;justify-content:space-between;gap:10px"><span>${esc(x.n)}</span><span style="color:var(${x.acesso ? '--ok' : '--warn'})">${x.acesso ? 'pode assinar' : x.usuario ? 'sem acesso à Documentação' : 'sem usuário no app'}</span></div>`;
  return `<p class="ct">Quem elabora, revisa e aprova padrão</p><p class="cs">Técnico de segurança entra sozinho, pelo cargo, em elaborar e revisar. Quem elaborou não revisa nem aprova o mesmo padrão.</p>
    <div class="grid2"><div><label for="c-ela">Elabora, além dos técnicos (um nome por linha)</label><textarea id="c-ela" rows="6" ${ro}>${esc((c.elabora || []).join('\n'))}</textarea></div><div><label for="c-apr">Aprova (um nome por linha)</label><textarea id="c-apr" rows="6" ${ro}>${esc((c.aprova || []).join('\n'))}</textarea></div></div>
    ${D.func ? `<label>Revisa: técnicos de segurança ativos</label>${P.revisa.map(st).join('') || '<p class="note">Nenhum técnico de segurança ativo no cadastro.</p>'}<label>Aprova</label>${P.aprova.map(st).join('') || '<p class="note">Ninguém definido.</p>'}` : '<p class="note">Lendo o cadastro…</p>'}`;
}
let lendoF = false; function lerFunc() { if (D.func || lendoF) return; lendoF = true; db.collection('funcionarios').get().then(s => { D.func = s.docs.map(x => x.data()); const el = $('#c-pap'); if (el) { const P = lerPapeis(); D.cfg = Object.assign({}, D.cfg, { papeis: P }); el.innerHTML = cfgPapeis(); } }).catch(() => { lendoF = false; }); }
function tCfg() {
  lerFunc();
  if (!EDITA) { V.tab = 'docs'; return render(); }
  const T = tipos();
  $('#body').innerHTML = `<div class="card"><p class="ct">Código dos documentos</p><p class="cs">O código segue a norma: TIPO-PROCESSO-NÚMERO, por exemplo PG-SGI-001 (procedimento de gestão), IT-MNT-005 (instrução de trabalho) ou FOR-SST-010 (formulário). O número é sequencial dentro de cada tipo e processo.</p>
    <label for="c-pre">Prefixo da empresa (opcional, vai antes de tudo)</label><input id="c-pre" value="${esc(prefixoEmp())}" maxlength="8" style="max-width:160px" placeholder="vazio">
    <label for="c-per">Prazo padrão para revisão (meses)</label><input id="c-per" type="number" min="0" max="120" value="${esc(D.cfg.periodo ?? 24)}" style="max-width:160px"><p class="note">Usado para sugerir a data da próxima revisão. Deixe 0 para não sugerir.</p></div>
    <div class="card"><p class="ct">Tipos de documento e siglas</p><div id="c-tipos">${T.map((t, i) => `<div class="grid2" data-ti="${i}"><div><input class="c-tn" value="${esc(t.nome)}" placeholder="Tipo"></div><div style="display:flex;gap:6px"><input class="c-tp" value="${esc(t.pref)}" placeholder="Sigla" maxlength="5"><button class="btn sm danger" data-rmt="${i}">×</button></div></div>`).join('')}</div>
    <button class="btn sm ghost" id="c-add" style="margin-top:8px">+ Tipo</button></div>
    <div class="card"><p class="ct">Processos do SGI e siglas</p><div id="c-procs">${procs().map((p, i) => `<div class="grid2" data-pi="${i}"><div><input class="c-pn" value="${esc(p.nome)}" placeholder="Processo"></div><div style="display:flex;gap:6px"><input class="c-ps" value="${esc(p.sigla)}" placeholder="Sigla" maxlength="5"><button class="btn sm danger" data-rmp="${i}">×</button></div></div>`).join('')}</div>
    <button class="btn sm ghost" id="c-addp" style="margin-top:8px">+ Processo</button></div>
    <div class="card" id="c-pap">${cfgPapeis()}</div>
    <div class="actions"><button class="btn primary" id="c-sv">Salvar configurações</button></div>`;
  const lerP = () => $$('#c-procs [data-pi]').map(r => ({ nome: r.querySelector('.c-pn').value.trim(), sigla: r.querySelector('.c-ps').value.trim().toUpperCase() })).filter(p => p.nome && p.sigla);
  const ler = () => $$('#c-tipos [data-ti]').map(r => ({ nome: r.querySelector('.c-tn').value.trim(), pref: r.querySelector('.c-tp').value.trim().toUpperCase() })).filter(t => t.nome);
  $('#c-add').onclick = () => { D.cfg = Object.assign({}, D.cfg, { papeis: lerPapeis(), tipos: ler().concat([{ nome: '', pref: '' }]), procs: lerP() }); tCfg(); };
  $('#c-addp').onclick = () => { D.cfg = Object.assign({}, D.cfg, { papeis: lerPapeis(), tipos: ler(), procs: lerP().concat([{ nome: 'Novo processo', sigla: 'NOV' }]) }); tCfg(); };
  $$('[data-rmp]').forEach(b => b.onclick = () => { const L = lerP(); L.splice(+b.dataset.rmp, 1); D.cfg = Object.assign({}, D.cfg, { papeis: lerPapeis(), tipos: ler(), procs: L }); tCfg(); });
  $$('[data-rmt]').forEach(b => b.onclick = () => { const L = ler(); L.splice(+b.dataset.rmt, 1); D.cfg = Object.assign({}, D.cfg, { papeis: lerPapeis(), tipos: L }); tCfg(); });
  $('#c-sv').onclick = async () => { const L = ler(); if (!L.length) return toast('Cadastre pelo menos um tipo.', 'bad');
    try { await db.doc('config/documentos').set({ prefixo: $('#c-pre').value.trim().toUpperCase(), periodo: +$('#c-per').value || 0, tipos: L, procs: lerP(), papeis: lerPapeis() }); toast('Configurações salvas.', 'ok'); } catch (e) { toast('Não foi possível salvar.', 'bad'); } };
}
function render() {
  if (ABERTO) return;
  $$('#seg [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === V.tab)); $('#tab-cfg').hidden = !EDITA;
  const nm = D.docs.filter(d => d.pend && eu(d.pend.aprovador) && !d.pend.recusa).length; const ta = $('#tab-aprov'); if (ta) ta.innerHTML = 'Aprovações' + (nm ? ` <span class="badge b-bad" style="margin-left:4px">${nm}</span>` : '');
  ({ docs: tDocs, aprov: tAprov, rev: tRev, cfg: tCfg })[V.tab]();
}

/* ---------- detalhe ---------- */
const sheet = h => { $('#sheet').innerHTML = h; $('#modal').hidden = false; };
const fechar = () => { $('#modal').hidden = true; $('#sheet').innerHTML = ''; ABERTO = ''; ESPERA = ''; EMDET = ''; render(); };
function detalhe(id) {
  const d = docBy(id); if (!d) { ESPERA = id; ABERTO = id; return sheet('<p class="note">Carregando…</p>'); } ABERTO = id; EMDET = id;
  const H = (d.hist || []).slice().sort((a, b) => (+b.rev || 0) - (+a.rev || 0));
  const a = d.arquivo || {};
  sheet(`<div class="bt" style="align-items:flex-start"><div><span class="dcod">${esc(d.codigo)}</span><h2 style="margin:2px 0 6px">${esc(d.titulo)}</h2><div class="tags">${stBadge(d)}${vencBadge(d)}${d.restrito ? '<span class="badge b-mut">🔒 Restrito</span>' : ''}</div></div><button class="btn sm ghost" id="x">Fechar</button></div>
    <div class="meta"><div><b>Revisão</b>${d.rev == null ? 'ainda não aprovada' : revTxt(d.rev) + ' · ' + fmtD(d.dataRev)}</div><div><b>Processo</b>${esc(d.procSigla ? d.procSigla + ' · ' + ((procs().find(p => p.sigla === d.procSigla) || {}).nome || '') : '—')}</div><div><b>Próxima revisão</b>${d.validade ? fmtD(d.validade) : '—'}</div><div><b>Tipo</b>${esc(d.tipo || '—')}</div><div><b>Área</b>${esc(areaNome(d.areaId) || '—')}</div>
      <div><b>Cliente / contrato</b>${esc(d.cliente || '—')}</div><div><b>Responsável</b>${esc(d.responsavel || '—')}</div><div><b>Elaborado por</b>${esc(d.elaborador || '—')}</div>${d.verificador ? `<div><b>Verificado por</b>${esc(d.verificador)}</div>` : ''}<div><b>Aprovado por</b>${esc(d.aprovador || '—')}${d.aprovadoEm ? ' em ' + fmtD(d.aprovadoEm) : ''}</div>${d.modeloPortal ? `<div><b>Modelo do portal</b>${esc((MODELOS_PORTAL.find(m => m[0] === d.modeloPortal) || [])[1] || '')}</div>` : ''}</div>
    ${d.descricao ? `<p style="margin:6px 0 10px">${esc(d.descricao)}</p>` : ''}${(d.tags || []).length ? `<div class="tags" style="margin-bottom:10px">${d.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : ''}
    ${(v => (v.areaIds.length || v.subIds.length || v.funcoes.length) ? `<div class="meta" style="margin-bottom:10px">${v.areaIds.length ? `<div><b>Áreas vinculadas</b>${esc(v.areaIds.map(areaNome).filter(Boolean).join(', ') || '—')}</div>` : ''}${v.subIds.length ? `<div><b>Subáreas vinculadas</b>${esc(v.subIds.map(subNomeDoc).filter(Boolean).join(', ') || '—')}</div>` : ''}${v.funcoes.length ? `<div><b>Funções vinculadas</b>${esc(v.funcoes.join(', '))}</div>` : ''}</div>` : EDITA ? '<p class="note">Sem vínculo com área, subárea ou função (opcional; dá para ligar em "Editar dados").</p>' : '')(vincDe(d))}
    ${naMascara(d) ? `<div class="card"><p class="ct">${revTxt(d.mascara.rev)} passando para a máscara da Previne</p><div class="note">Enviada por <b>${esc(d.mascara.por || '—')}</b> em ${fmtD(d.mascara.data)}. O robô monta em até 1 hora, das 5h às 23h, e manda para ${esc(d.mascara.verificador || d.mascara.aprovador || '—')}.${d.rev == null ? '' : ' A revisão atual continua valendo.'}</div></div>` : (d.mascara || {}).st === 'erro' ? `<div class="card" style="border-color:var(--bad)"><p class="ct">A máscara não saiu</p><div class="note">${esc(d.mascara.erro || '')}</div>${EDITA ? '<div class="actions"><a class="btn primary" style="text-decoration:none;text-align:center" href="padrao.html">Subir de novo</a></div>' : ''}</div>` : ''}
    ${d.pend ? `<div class="card" style="border-color:var(--warn)"><p class="ct">${d.rev == null ? 'Emissão' : 'Nova revisão'} aguardando ${etapaV(d.pend) ? 'quem revisa' : 'aprovação'} · ${revTxt(d.pend.rev)}</p>
      <div class="note">Enviada por <b>${esc(d.pend.por || '—')}</b> em ${fmtD(d.pend.data)}${d.pend.elaborador && d.pend.elaborador !== d.pend.por ? ` · elaborada por <b>${esc(d.pend.elaborador)}</b>` : ''} · ${etapaV(d.pend) ? `quem revisa: <b>${esc(d.pend.aprovador || '—')}</b>, depois aprova: <b>${esc(d.pend.final || '—')}</b>` : `aprovador indicado: <b>${esc(d.pend.aprovador || '—')}</b>`}</div>${d.pend.verificadoPor ? `<div class="note">Verificado por <b>${esc(d.pend.verificadoPor)}</b> em ${fmtD(d.pend.verificadoEm)}</div>` : ''}<div class="note">${esc(d.pend.motivo || '')}</div>
      ${(c => c ? `${c.texto != null ? `<div class="note">Conferência do robô: ${String(c.texto).replace('.', ',')}% do texto do original${c.figuras ? ` e ${c.figuras.mascara} de ${c.figuras.original} figuras` : ''} · ${c.paginas} páginas</div>` : ''}${(c.avisos || []).map(t => `<div class="note" style="color:var(--warn)">⚠ ${esc(t)}</div>`).join('')}` : '')(d.pend.conferencia)}
      ${d.pend.recusa ? `<div class="note" style="color:var(--bad)">Recusada por ${esc(d.pend.recusa.por)} em ${fmtD(d.pend.recusa.em)}: ${esc(d.pend.recusa.motivo)}. Corrija e envie de novo em "${d.padrao ? 'Subir padrão' : 'Nova revisão'}".</div>` : ''}
      ${(d.pend.arquivo || {}).id ? `<div class="hrow"><div class="ext ${esc(extDe(d.pend.arquivo.nome))}">${esc(extDe(d.pend.arquivo.nome).toUpperCase())}</div><div class="main"><b>${esc(d.pend.arquivo.nome)}</b></div><button class="btn sm ghost" data-dlp="arquivo">Ver</button></div>` : ''}${[['word', 'Word na máscara'], ['original', 'Arquivo original enviado']].filter(x => (d.pend[x[0]] || {}).id && EDITA).map(x => `<div class="hrow"><div class="ext ${esc(extDe(d.pend[x[0]].nome))}">${esc(extDe(d.pend[x[0]].nome).toUpperCase())}</div><div class="main"><b>${x[1]}</b><div class="note">${esc(d.pend[x[0]].nome)}</div></div><button class="btn sm ghost" data-dlp="${x[0]}">Baixar</button></div>`).join('')}
      ${!d.pend.recusa && podeDevolver(d) ? '<div class="actions"><button class="btn ghost" id="recusar">Recusar</button>' + (podeAprovar(d) ? '<button class="btn primary" id="aprovar">' + (etapaV(d.pend) ? 'Dar o de acordo' : 'Aprovar') + '</button>' : '') + '</div>' : ''}${!d.pend.recusa && !podeAprovar(d) ? `<p class="note">${d.padrao && Compara.mesmoNome(MEU, d.pend.elaborador) ? `Você elaborou este padrão, então não pode ${etapaV(d.pend) ? 'revisar' : 'aprovar'}. ` : ''}Esperando ${esc(d.pend.aprovador)} ${etapaV(d.pend) ? 'revisar' : 'aprovar'}${d.padrao ? (D.usu && Compara.semAcesso(d.pend.aprovador, D.usu) ? ', que ' + Compara.semAcesso(d.pend.aprovador, D.usu) + '. Libere o acesso em Gestão › Usuários, ou recuse para escolher outra pessoa' : '') : ' (ou um administrador)'}.</p>` : ''}</div>` : ''}
    <div class="card"><p class="ct">Arquivo da revisão atual</p>${a.id ? `<div class="hrow"><div class="ext ${esc(extDe(a.nome))}">${esc(extDe(a.nome).toUpperCase())}</div><div class="main"><b>${esc(a.nome)}</b><div class="note">${fmtTam(a.tam || 0)}${a.sha ? ' · código de integridade ' + esc(a.sha.slice(0, 12)) : ''}</div></div><button class="btn sm primary" data-dla="atual">Baixar</button></div>` : '<p class="note">Nenhum arquivo anexado.</p>'}</div>
    <div class="card"><p class="ct">Histórico de revisões</p>${H.map((h, i) => `<div class="hrow"><div class="main"><b>${revTxt(h.rev)}</b> · ${fmtD(h.data)}${h.rev === d.rev && i === 0 && !h.obsoletaEm ? ' <span class="badge b-ok">atual</span>' : ''}<div class="note">${esc(h.motivo || '')}</div><div class="note">${esc([h.por && 'por ' + h.por, h.verificador && 'verificado por ' + h.verificador, h.aprovador && 'aprovado por ' + h.aprovador].filter(Boolean).join(' · '))}</div></div>${EDITA && h.arquivo && h.arquivo.id ? `<button class="btn sm ghost" data-dlh="${i}">⬇</button>${h.word && h.word.id ? `<button class="btn sm ghost" data-dlw="${i}" title="Word desta revisão, para editar">Word</button>` : ''}` : ''}</div>`).join('') || '<p class="note">Sem histórico.</p>'}</div>
    ${EDITA ? `<div class="actions"><button class="btn accent" id="nrev">Nova revisão</button><button class="btn ghost" id="ed">Editar dados</button>
      ${d.status === 'vigente' ? '<button class="btn ghost" id="emrev">Marcar em revisão</button>' : ''}
      ${d.status !== 'obsoleto' ? '<button class="btn danger" id="obs">Tornar obsoleto</button>' : '<button class="btn ghost" id="reat">Reativar</button>'}</div>` : ''}`);
  $('#x').onclick = fechar;
  $$('[data-dla]').forEach(b => b.onclick = () => baixar(a));
  $$('[data-dlh]').forEach(b => b.onclick = () => baixar(H[+b.dataset.dlh].arquivo));
  $$('[data-dlw]').forEach(b => b.onclick = () => baixar(H[+b.dataset.dlw].word));
  $$('[data-dlp]').forEach(b => b.onclick = () => baixar(d.pend[b.dataset.dlp]));
  if ($('#aprovar')) $('#aprovar').onclick = () => aprovar(d);
  if (!EDITA) return;
  $('#nrev').onclick = () => d.padrao ? location.href = 'padrao.html' : form(d, true);
  $('#ed').onclick = () => form(d, false);
  const mud = async (st, txt) => { try { await gravarDoc(d, { status: st, atualizadoEm: new Date().toISOString() }); toast(txt, 'ok'); } catch (e) { falhou(e, 'Não foi possível alterar.'); } };
  if ($('#emrev')) $('#emrev').onclick = () => mud('revisao', 'Documento marcado como em revisão.');
  if ($('#recusar')) $('#recusar').onclick = async () => { const m = prompt('O que precisa ser corrigido?'); if (!m || !m.trim()) return;
    try { await gravarDoc(d, { pend: Object.assign({}, d.pend, { recusa: { por: MEU, em: new Date().toISOString(), motivo: m.trim() } }), atualizadoEm: new Date().toISOString() }); toast('Revisão recusada. Quem elaborou vai ver o motivo.', 'ok'); } catch (e) { falhou(e, 'Não foi possível recusar.'); } };
  let armado = false;
  if ($('#obs')) $('#obs').onclick = () => { if (!armado) { armado = true; $('#obs').textContent = 'Confirmar: tornar obsoleto'; return; } mud('obsoleto', 'Documento marcado como obsoleto. Ele continua no histórico.'); };
  if ($('#reat')) $('#reat').onclick = () => mud('vigente', 'Documento reativado.');
}

/* ---------- aprovação ---------- */
async function lerArquivo(arq) {
  const m = await db.doc('docfiles/' + arq.id).get(); if (!m.exists) throw new Error('arquivo não encontrado');
  let b64 = ''; for (let i = 0; i < (m.data().partes || 1); i++) { const p = await db.doc(`docfiles/${arq.id}/p/${i}`).get(); if (!p.exists) throw new Error('arquivo incompleto'); b64 += p.data().d; }
  const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return u8;
}
async function pdfLib() { if (window.PDFLib) return window.PDFLib; await new Promise((ok, err) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js'; s.onload = ok; s.onerror = err; document.head.appendChild(s); }); return window.PDFLib; }
/* PDF aprovado: carimbo de controle no rodapé de cada página + folha de controle no final */
async function carimbar(u8, d, p, quando) {
  const { PDFDocument, StandardFonts, rgb } = await pdfLib();
  const pdf = await PDFDocument.load(u8, { ignoreEncryption: true }); const f = await pdf.embedFont(StandardFonts.Helvetica), fb = await pdf.embedFont(StandardFonts.HelveticaBold);
  const lim = t => String(t == null ? '' : t).normalize('NFC').replace(/[–—]/g, '-').replace(/[^\u0000-ÿ]/g, '');
  const lin = lim(`${d.codigo} · ${revTxt(p.rev)} de ${fmtD(p.data)} · Elaborado: ${elab(p)}${p.verificadoPor ? ' · Verificado: ' + p.verificadoPor : ''} · Aprovado: ${MEU} em ${fmtD(quando)} · Cópia controlada: confira a revisão vigente no portal`);
  pdf.getPages().forEach(pg => { const w = pg.getWidth(); pg.drawRectangle({ x: 20, y: 5, width: w - 40, height: 11, color: rgb(1, 1, 1), opacity: 0.85 }); pg.drawText(lin, { x: 24, y: 8, size: 6.2, font: f, color: rgb(0.08, 0.13, 0.24), maxWidth: w - 48 }); });
  const pg = pdf.addPage([595.28, 841.89]); let y = 780; const T = (t, x, s, b, c) => pg.drawText(lim(t), { x, y, size: s || 10, font: b ? fb : f, color: c || rgb(0.1, 0.1, 0.1), maxWidth: 520 - (x - 40) });
  T('PREVINE INSTALAÇÃO E MANUTENÇÃO ELÉTRICA LTDA · CNPJ 03.052.261/0001-43', 40, 9, true, rgb(0.08, 0.13, 0.24)); y -= 22;
  T('FOLHA DE CONTROLE DO DOCUMENTO', 40, 15, true, rgb(0.12, 0.31, 0.61)); y -= 30;
  [['Código', d.codigo], ['Título', d.titulo], ['Tipo / processo', [d.tipo, d.procSigla].filter(Boolean).join(' · ')], ['Revisão', revTxt(p.rev) + ' de ' + fmtD(p.data)], ['O que mudou', p.motivo || '-'], ['Elaborado por', elab(p) + ' em ' + fmtD(p.enviadoEm || p.em)], ...(p.verificadoPor ? [['Verificado por', p.verificadoPor + ' em ' + fmtD(p.verificadoEm) + ' (de acordo no portal)']] : []), ['Aprovado por', MEU + ' em ' + fmtD(quando) + ' (aprovação eletrônica no portal)'], ['Próxima revisão até', d.validade ? fmtD(d.validade) : '-']]
    .forEach(([k, v]) => { T(k, 40, 10, true); T(v, 170, 10); y -= 22; });
  y -= 8; T('Histórico de revisões', 40, 11, true); y -= 18;
  (d.hist || []).slice().sort((a, b) => (+a.rev || 0) - (+b.rev || 0)).concat([{ rev: p.rev, data: p.data, motivo: p.motivo, por: elab(p), aprovador: MEU }]).forEach(h => { if (y < 60) return; T(`${revTxt(h.rev)} · ${fmtD(h.data)} · ${h.motivo || ''} · elab.: ${h.por || '-'} · aprov.: ${h.aprovador || '-'}`, 40, 8.5); y -= 14; });
  return await pdf.save();
}
async function aprovar(d, lote) {
  const p = d.pend; if (!p) return; if (!podeAprovar(d)) return toast(d.padrao && Compara.mesmoNome(MEU, p.elaborador) ? 'Quem elaborou não pode revisar nem aprovar.' : 'Só quem foi indicado pode fazer isso.', 'bad');
  if (etapaV(p)) { /* primeiro de acordo: quem verifica libera para quem aprova; nada passa a valer ainda */
    if (!lote && !confirm(`Dar o de acordo no ${d.codigo} ${revTxt(p.rev)}? Ele segue para ${p.final} aprovar.`)) return; const bv = $('#aprovar'); if (bv) bv.disabled = true; const em = new Date().toISOString();
    try { await gravarDoc(d, { pend: Object.assign({}, p, { etapa: 'aprovacao', aprovador: p.final, verificadoPor: MEU, verificadoEm: em, em }), atualizadoEm: em }); if (!lote) toast(`De acordo dado. Agora falta ${p.final} aprovar.`, 'ok'); return true; } catch (e) { if (lote) throw e; falhou(e, 'Não foi possível gravar. Tente de novo.'); if (bv) bv.disabled = false; return; } }
  if (!lote && !confirm(`Aprovar ${d.codigo} ${revTxt(p.rev)}? Ela passa a ser a revisão vigente${d.rev != null ? ' e a ' + revTxt(d.rev) + ' fica obsoleta' : ''}.`)) return;
  const b = $('#aprovar'); if (b) { b.disabled = true; b.textContent = 'Aprovando…'; }
  const agora = new Date().toISOString();
  try {
    let arq = p.arquivo || null;
    /* PDF: grava uma cópia carimbada (código, revisão, elaborado e aprovado) como arquivo da revisão */
    if (arq && arq.id && /pdf$/i.test(arq.tipo || arq.nome || '')) {
      try { const u8 = await carimbar(await lerArquivo(arq), d, p, agora); const nome = String(arq.nome).replace(/\.pdf$/i, '') + ` - ${revTxt(p.rev)} aprovada.pdf`;
        arq = Object.assign(await gravarArquivo(new File([u8], nome, { type: 'application/pdf' }), { docId: d.id, rev: p.rev, restrito: !!d.restrito }), { original: p.arquivo }); }
      catch (e) { console.warn('carimbo', e); }
    }
    const H = (d.hist || []).map(h => !h.obsoletaEm ? Object.assign({}, h, { obsoletaEm: p.data }) : h);
    H.push({ rev: p.rev, data: p.data, motivo: p.motivo, por: elab(p), ...(elab(p) !== p.por ? { enviadoPor: p.por } : {}), aprovador: MEU, aprovadoEm: agora, arquivo: arq, em: p.enviadoEm || p.em, ...(p.verificadoPor ? { verificador: p.verificadoPor } : {}), ...(p.word ? { word: p.word } : {}), ...(p.original ? { fonte: p.original } : {}) });
    await gravarDoc(d, { rev: p.rev, dataRev: p.data, arquivo: arq, hist: H, status: 'vigente', ...(p.dados || {}), ...(p.verificadoPor ? { verificador: p.verificadoPor } : {}), elaborador: elab(p), aprovador: MEU, aprovadoEm: agora, atualizadoEm: agora, pend: null });
    if (d.modeloPortal) await db.doc('config/modelos').set({ [d.modeloPortal]: { codigo: d.codigo, rev: p.rev, data: p.data, aprovador: MEU, elaborador: p.por } }, { merge: true }).catch(e => console.warn(e));
    if (!lote) toast(`${d.codigo} ${revTxt(p.rev)} aprovada e vigente.`, 'ok'); return true;
  } catch (e) { console.error(e); if (lote) throw e; falhou(e, 'Não foi possível aprovar. Tente de novo.'); if (b) { b.disabled = false; b.textContent = 'Aprovar'; } }
}

/* ---------- novo, editar, nova revisão ---------- */
function form(d, novaRev) {
  const novo = !d; d = d || {}; ABERTO = d.id || 'novo'; EMDET = '';
  const per = +(D.cfg.periodo ?? 24);
  const prox = novo || novaRev ? (per ? addMeses(hoje(), per) : '') : d.validade || '';
  const tit = novo ? 'Novo documento' : novaRev ? `Nova revisão: ${esc(d.codigo)} (${revTxt((+d.rev || 0) + 1)})` : 'Editar dados de ' + esc(d.codigo);
  const meta = !novaRev;
  sheet(`<div class="bt"><h2 style="margin:0">${tit}</h2><button class="btn sm ghost" id="x">Cancelar</button></div>
    ${meta ? `<div class="grid2"><div><label class="req" for="d-tp">Tipo</label><select id="d-tp">${tipos().map(t => `<option ${d.tipo === t.nome ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}</select></div>
      <div><label class="req" for="d-pc">Processo (SGI)</label><select id="d-pc">${procs().map(p => `<option value="${esc(p.sigla)}" ${d.procSigla === p.sigla ? 'selected' : ''}>${esc(p.sigla)} · ${esc(p.nome)}</option>`).join('')}</select></div></div>
    <div class="grid2"><div><label class="req" for="d-cod">Código</label><input id="d-cod" value="${esc(d.codigo || '')}"></div>
      <div><label for="d-mp">É modelo gerado pelo portal?</label><select id="d-mp">${MODELOS_PORTAL.map(([v, t]) => `<option value="${v}" ${str(d.modeloPortal) === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div></div>
    <label class="req" for="d-tit">Título</label><input id="d-tit" value="${esc(d.titulo || '')}" placeholder="Ex.: Procedimento de bloqueio e etiquetagem (LOTO)">
    <div class="grid2"><div><label for="d-ar">Área</label><select id="d-ar"><option value="">—</option>${D.areas.map(a => `<option value="${esc(a.id)}" ${d.areaId === a.id ? 'selected' : ''}>${esc(a.nome)}</option>`).join('')}</select></div>
      <div><label for="d-cl">Cliente / contrato</label><input id="d-cl" list="d-cls" value="${esc(d.cliente || '')}" placeholder="Ex.: ArcelorMittal Resende"><datalist id="d-cls">${clientes().map(c => `<option value="${esc(c)}">`).join('')}</datalist></div></div>
    <div class="grid2"><div><label for="d-rs">Responsável pelo documento</label><input id="d-rs" value="${esc(d.responsavel || '')}"></div><div><label for="d-el">Elaborado por</label><input id="d-el" value="${esc(novo ? MEU : d.elaborador || '')}" ${novo ? 'readonly' : ''}></div></div>
    <label for="d-ds">Descrição</label><textarea id="d-ds" rows="2">${esc(d.descricao || '')}</textarea>
    <label for="d-tg">Palavras-chave (separe por vírgula)</label><input id="d-tg" value="${esc((d.tags || []).join(', '))}" placeholder="Ex.: NR-10, subestação, bloqueio">
    <label for="d-vf">Verificado por</label><input id="d-vf" value="${esc(d.verificador || '')}" placeholder="Opcional">
    ${(v => { const fns = [...new Map(D.funcoes.concat(v.funcoes).map(f => [norm(f), f])).values()].sort((a, b) => a.localeCompare(b, 'pt'));
      return `<details class="card" style="margin-top:12px;padding:10px 14px" ${v.areaIds.length || v.subIds.length || v.funcoes.length ? 'open' : ''}><summary style="cursor:pointer;font-weight:600">Vínculos (opcional): áreas, subáreas e funções</summary>
      <p class="note">Não é obrigatório e não cria treinamento. Serve para achar o documento por área, subárea ou função.</p>
      <label>Áreas e subáreas</label><div class="pick">${D.areas.map(a => `<label><input type="checkbox" class="v-a" value="${esc(a.id)}" ${v.areaIds.includes(a.id) ? 'checked' : ''}> <b>${esc(a.nome)}</b> <span class="t2">(área inteira)</span></label>` + (a.subs || []).map(s => `<label style="padding-left:36px"><input type="checkbox" class="v-s" value="${esc(s.id)}" ${v.subIds.includes(s.id) ? 'checked' : ''}> ${esc(s.nome)}</label>`).join('')).join('') || '<p class="note" style="padding:8px 12px;margin:0">Nenhuma área cadastrada.</p>'}</div>
      <label>Funções</label><div class="pick">${fns.map(f => `<label><input type="checkbox" class="v-f" value="${esc(f)}" ${v.funcoes.some(x => norm(x) === norm(f)) ? 'checked' : ''}> ${esc(f)}</label>`).join('') || '<p class="note" style="padding:8px 12px;margin:0">Nenhuma função na matriz ou nas vagas.</p>'}</div>
      <input id="d-vfn" placeholder="Outra função (separe por vírgula)" style="margin-top:6px"></details>`; })(vincDe(d))}
    <label style="display:flex;gap:8px;align-items:center;color:var(--ink)"><input type="checkbox" id="d-rt" style="width:auto" ${d.restrito ? 'checked' : ''}> Restrito: só quem edita documentos pode ver e baixar</label>` : ''}
    ${novo || novaRev ? `<div class="grid2"><div><label class="req" for="d-rev">Número da revisão</label><input id="d-rev" type="number" min="0" value="${novo ? 0 : (+d.rev || 0) + 1}"></div><div><label class="req" for="d-dr">Data da revisão</label><input id="d-dr" type="date" value="${hoje()}"></div></div>
      <label class="${novo ? '' : 'req'}" for="d-mt">${novo ? 'Observação da emissão' : 'O que mudou nesta revisão'}</label><input id="d-mt" value="${novo ? 'Emissão inicial' : ''}" placeholder="${novo ? '' : 'Ex.: inclusão da etapa de teste de partida'}">` : ''}
    <div class="grid2"><div><label for="d-val">Próxima revisão até</label><input id="d-val" type="date" value="${esc(prox)}"></div>
      ${novo || novaRev ? `<div><label class="req" for="d-ap">Quem aprova</label><select id="d-ap"><option value="">Escolha…</option>${APROVS.map(n => `<option ${norm(n) === norm(d.aprovador || (d.pend || {}).aprovador) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>` : '<div></div>'}</div>
    ${novo || novaRev ? `<p class="note">Elaborado por <b>${esc(MEU)}</b>. O documento ${novo ? '' : '(esta revisão) '}só fica vigente depois que o aprovador der o OK${novo ? '' : '; até lá a revisão atual continua valendo'}.</p>
      <label class="${novo ? '' : 'req'}">Arquivo ${novaRev ? 'da nova revisão' : ''}</label><div class="drop" id="drop"><input type="file" id="d-arq" hidden><b>Toque para escolher o arquivo</b><div class="note">PDF, Word, Excel, imagem, DWG… até 15 MB</div></div><div id="d-prog" class="note"></div>` : ''}
    <div class="actions"><button class="btn primary" id="sv">${novo ? 'Salvar documento' : novaRev ? 'Publicar nova revisão' : 'Salvar alterações'}</button></div>`);
  $('#x').onclick = () => d.id ? detalhe(d.id) : fechar();
  if (meta) { const ajusta = () => { const c = $('#d-cod'); if (novo && (!c.value || c.dataset.auto === '1')) { c.value = sugerirCodigo($('#d-tp').value, $('#d-pc').value); c.dataset.auto = '1'; } }; $('#d-tp').onchange = ajusta; $('#d-pc').onchange = ajusta; $('#d-cod').oninput = e => e.target.dataset.auto = '0'; ajusta(); }
  let ARQ = null;
  if ($('#drop')) { const dz = $('#drop'), inp = $('#d-arq');
    const pega = f => { if (!f) return; if (f.size > MAX) return toast('Arquivo maior que 15 MB. Reduza ou divida o arquivo.', 'bad'); ARQ = f; dz.innerHTML = `<b>${esc(f.name)}</b><div class="note">${fmtTam(f.size)} · toque para trocar</div>`; dz.appendChild(inp); };
    dz.onclick = e => { if (e.target !== inp) inp.click(); }; inp.onchange = () => pega(inp.files[0]);
    dz.ondragover = e => { e.preventDefault(); dz.classList.add('on'); }; dz.ondragleave = () => dz.classList.remove('on'); dz.ondrop = e => { e.preventDefault(); dz.classList.remove('on'); pega(e.dataTransfer.files[0]); }; }
  $('#sv').onclick = async () => {
    const agora = new Date().toISOString(); const up = {};
    if (meta) {
      Object.assign(up, { tipo: $('#d-tp').value, procSigla: $('#d-pc').value, modeloPortal: $('#d-mp').value, codigo: $('#d-cod').value.trim().toUpperCase(), titulo: $('#d-tit').value.trim(), areaId: $('#d-ar').value, cliente: $('#d-cl').value.trim(), responsavel: $('#d-rs').value.trim(), elaborador: $('#d-el').value.trim(), descricao: $('#d-ds').value.trim(), tags: $('#d-tg').value.split(',').map(s => s.trim()).filter(Boolean), restrito: $('#d-rt').checked });
      const fx = $$('.v-f').filter(c => c.checked).map(c => c.value).concat($('#d-vfn').value.split(',').map(s => s.trim()).filter(Boolean).map(s => D.funcoes.find(f => norm(f) === norm(s)) || s));
      up.vinc = { areaIds: $$('.v-a').filter(c => c.checked).map(c => c.value), subIds: $$('.v-s').filter(c => c.checked).map(c => c.value), funcoes: [...new Map(fx.map(f => [norm(f), f])).values()] };
      up.verificador = $('#d-vf').value.trim();
      if (!up.codigo || !up.titulo) return toast('Preencha código e título.', 'bad');
      if (D.docs.some(x => x.id !== d.id && norm(x.codigo) === norm(up.codigo))) return toast('Já existe um documento com esse código.', 'bad');
    }
    up.validade = $('#d-val').value; up.atualizadoEm = agora;
    if (novo || novaRev) {
      const rev = +$('#d-rev').value, dr = $('#d-dr').value, mt = $('#d-mt').value.trim(), ap = $('#d-ap').value.trim();
      if (!ap) return toast('Escolha quem aprova.', 'bad');
      if (novo && !ARQ) return toast('Anexe o arquivo do documento.', 'bad');
      if (!dr || isNaN(rev) || rev < 0) return toast('Informe número e data da revisão.', 'bad');
      if (novaRev && rev <= (+d.rev || 0)) return toast(`A nova revisão precisa ser maior que ${revTxt(d.rev)}.`, 'bad');
      if (novaRev && !mt) return toast('Descreva o que mudou nesta revisão.', 'bad');
      if (novaRev && !ARQ) return toast('Anexe o arquivo da nova revisão.', 'bad');
      if (up.validade && up.validade < dr) return toast('A próxima revisão não pode ser antes da data da revisão.', 'bad');
      const b = $('#sv'); b.disabled = true; b.textContent = 'Enviando…';
      try {
        const ref = novo ? db.collection('docs').doc() : db.doc('docs/' + d.id);
        let arq = null; if (ARQ) arq = await gravarArquivo(ARQ, { docId: ref.id, rev, restrito: novo ? up.restrito : !!d.restrito }, p => $('#d-prog').textContent = `Enviando… ${Math.round(p * 100)}%`);
        /* fica pendente: só vira a revisão atual quando o aprovador der o OK */
        up.pend = { rev, data: dr, motivo: mt || (novo ? 'Emissão inicial' : ''), por: MEU, aprovador: ap, arquivo: arq, em: agora };
        if (novo) Object.assign(up, { criadoEm: agora, criadoPor: MEU, elaborador: MEU, status: 'aprovacao', rev: null, hist: [], arquivo: null });
        const base = Object.assign({}, novo ? {} : d, up); delete base.id; Object.keys(base).forEach(k => base[k] === undefined && delete base[k]);
        if (novo) { base.atualizadoPor = MEU; await ref.set(base); } else await gravarDoc(d, up);
        toast(novo ? 'Documento enviado para aprovação de ' + ap + '.' : `${revTxt(rev)} enviada para aprovação de ${ap}.`, 'ok'); const dd = docBy(ref.id); if (dd && dd.pend && dd.pend.em === agora) detalhe(ref.id); else { ESPERA = ''; EMDET = ref.id; ABERTO = ref.id; if (dd) Object.assign(dd, base); detalhe(ref.id); }
      } catch (e) { console.error(e); falhou(e, 'Não foi possível salvar. Verifique a conexão e tente de novo.'); b.disabled = false; b.textContent = 'Tentar de novo'; }
    } else {
      try { await gravarDoc(d, up);
        if (meta && up.restrito !== !!d.restrito) for (const h of (d.hist || [])) if (h.arquivo && h.arquivo.id) await db.doc('docfiles/' + h.arquivo.id).update({ restrito: up.restrito }).catch(() => {});
        toast('Dados atualizados.', 'ok'); Object.assign(docBy(d.id) || {}, up); detalhe(d.id); } catch (e) { falhou(e, 'Não foi possível salvar.'); }
    }
  };
}

/* ---------- importar documentos já aprovados fora do portal (um arquivo = um documento, vigente) ---------- */
const NOME_LOTE = /^([A-Z]{2,5}-[A-Z]{2,5}-\d{2,4})\s+-\s+(.+?)\s+-\s+Rev\.?\s*(\d{1,3})\.pdf$/i;
async function pdfjs() {
  if (!window.pdfjsLib) await new Promise((ok, err) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js'; s.onload = ok; s.onerror = err; document.head.appendChild(s); });
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js'; return window.pdfjsLib;
}
/* rodapé/cabeçalho do modelo padrão: "Rev. 000 de 12/12/2026" e "Elaborado por X · Verificado por Y · Aprovado por Z" */
async function lerRodape(f) {
  try {
    const L = await pdfjs(); const pdf = await L.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise; let t = '';
    for (let i = 1; i <= Math.min(pdf.numPages, 3); i++) { const c = await (await pdf.getPage(i)).getTextContent(); t += c.items.map(x => x.str + (x.hasEOL ? '\n' : ' ')).join('') + '\n'; }
    t = t.replace(/[ \t]+/g, ' '); const sep = '\\s*[·•|–-]\\s*';
    const m = t.match(new RegExp('Elaborado por\\s+(.+?)' + sep + 'Verificado por\\s+(.+?)' + sep + 'Aprovado por\\s+([^\\n·•|]+)', 'i'));
    const r = t.match(/Rev\.?\s*(\d{1,3})\s+de\s+(\d{2})\/(\d{2})\/(\d{4})/i);
    const limpa = s => str(s).replace(/\s+PREVINE.*$/i, '').trim();
    return { elab: m ? limpa(m[1]) : '', verif: m ? limpa(m[2]) : '', aprov: m ? limpa(m[3]) : '', rev: r ? +r[1] : null, data: r ? `${r[4]}-${r[3]}-${r[2]}` : '' };
  } catch (e) { console.warn('leitura do PDF', e); return {}; }
}
function importarLote() {
  if (!ADMIN) return toast('Só administrador importa documentos já aprovados.', 'bad');
  ABERTO = 'lote'; EMDET = '';
  const T = tipos(), tp0 = (T.find(t => /formul/i.test(t.nome)) || T[0] || {}).nome, per = +(D.cfg.periodo ?? 24);
  let L = [], lendo = false;
  sheet(`<div class="bt"><h2 style="margin:0">Importar documentos já aprovados</h2><button class="btn sm ghost" id="x">Cancelar</button></div>
    <p class="note">Para documentos aprovados fora do portal (ex.: os checklists). <b>Cada arquivo vira um documento separado</b>, já vigente, com o PDF original sem página a mais, para cada um abrir e imprimir só o que precisar.
      Nome do arquivo: <b>CÓDIGO - TÍTULO - Rev000.pdf</b>. Quem elaborou, verificou e aprovou e a data saem do próprio PDF; se não der para ler, valem os campos abaixo.
      Ficam de fora: arquivo fora desse padrão de nome (por exemplo, um PDF com todos juntos) e código que já existe no portal.</p>
    <div class="grid2"><div><label class="req" for="l-tp">Tipo</label><select id="l-tp">${T.map(t => `<option ${t.nome === tp0 ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}</select></div>
      <div><label class="req" for="l-pc">Processo (SGI)</label><select id="l-pc">${procs().map(p => `<option value="${esc(p.sigla)}" ${p.sigla === 'SST' ? 'selected' : ''}>${esc(p.sigla)} · ${esc(p.nome)}</option>`).join('')}</select></div></div>
    <div class="grid2"><div><label for="l-pre">Texto antes do título</label><input id="l-pre" value="Checklist – "></div><div><label for="l-tg">Palavras-chave (separe por vírgula)</label><input id="l-tg" value="checklist, inspeção"></div></div>
    <p class="note" style="margin:14px 0 0"><b>Só se o PDF não trouxer essas informações:</b></p>
    <div class="grid3"><div><label for="l-el">Elaborado por</label><input id="l-el" value="${esc(MEU)}"></div><div><label for="l-vf">Verificado por</label><input id="l-vf"></div><div><label for="l-ap">Aprovado por</label><input id="l-ap" value="${esc(MEU)}"></div></div>
    <label for="l-dt">Data da revisão e da aprovação</label><input id="l-dt" type="date" value="${hoje()}" style="max-width:200px">
    <div class="drop" id="drop" style="margin-top:12px"><input type="file" id="l-arq" multiple accept="application/pdf,.pdf" hidden><b>Toque para escolher os PDFs</b><div class="note">Pode escolher vários de uma vez · até 15 MB cada</div></div>
    <div id="l-prev"></div>
    <div class="actions"><button class="btn primary" id="l-go" disabled>Importar</button></div>`);
  $('#x').onclick = fechar;
  const fin = x => ({ codigo: x.cod, titulo: ($('#l-pre').value + x.tit).replace(/\s+/g, ' ').trim(), rev: x.rev, data: (x.pdf || {}).data || $('#l-dt').value,
    elab: (x.pdf || {}).elab || $('#l-el').value.trim(), verif: (x.pdf || {}).verif || $('#l-vf').value.trim(), aprov: (x.pdf || {}).aprov || $('#l-ap').value.trim() });
  const situar = () => { const vistos = new Set(); L.forEach(x => {
    x.ok = false;
    if (!x.cod) x.mot = 'Nome fora do padrão: não entra';
    else if (x.f.size > MAX) x.mot = 'Maior que 15 MB';
    else if (D.docs.some(d => norm(d.codigo) === norm(x.cod))) x.mot = 'Já existe no portal: pulado';
    else if (vistos.has(norm(x.cod))) x.mot = 'Repetido na seleção: pulado';
    else if (x.pdf && x.pdf.rev != null && x.pdf.rev !== x.rev) x.mot = `Revisão do nome (${x.rev}) diferente da do PDF (${x.pdf.rev}): conferir`;
    else { x.ok = true; x.mot = 'Importar'; }
    if (x.cod) vistos.add(norm(x.cod)); }); };
  const desenha = () => { situar(); const ok = L.filter(x => x.ok), fora = L.length - ok.length;
    $('#l-prev').innerHTML = !L.length ? '' : `<p class="note" style="margin:12px 0 4px">${lendo ? 'Lendo os PDFs…' : `<b>${ok.length}</b> para importar${fora ? ` · <b>${fora}</b> fica(m) de fora` : ''}`}</p>
      <div class="tbwrap"><table class="tb"><tr><th>Código</th><th>Título</th><th>Rev.</th><th>Data</th><th>Elaborado / verificado / aprovado</th><th>Situação</th></tr>
      ${L.map(x => { const v = fin(x); return `<tr style="${x.ok ? '' : 'opacity:.6'}"><td class="dcod">${esc(x.cod || '—')}</td><td>${esc(x.cod ? v.titulo : x.f.name)}</td><td>${x.cod ? revTxt(x.rev) : ''}</td><td>${x.cod ? fmtD(v.data) : ''}</td>
        <td>${x.cod ? esc([v.elab, v.verif, v.aprov].map(s => s || '—').join(' / ')) + (x.pdf && x.pdf.aprov ? '' : ' <span class="badge b-warn">dos campos</span>') : ''}</td><td><span class="badge ${x.ok ? 'b-ok' : 'b-mut'}">${esc(x.mot)}</span></td></tr>`; }).join('')}</table></div>`;
    $('#l-go').disabled = lendo || !ok.length; $('#l-go').textContent = ok.length ? `Importar ${ok.length} documento(s)` : 'Importar'; };
  ['#l-pre', '#l-el', '#l-vf', '#l-ap', '#l-dt'].forEach(s => $(s).oninput = desenha);
  const pega = async fs => { if (!fs || !fs.length) return; lendo = true;
    L = [...fs].sort((a, b) => a.name.localeCompare(b.name, 'pt', { numeric: true })).map(f => { const m = f.name.normalize('NFC').match(NOME_LOTE); return { f, cod: m ? m[1].toUpperCase() : '', tit: m ? m[2] : '', rev: m ? +m[3] : 0, pdf: null }; });
    $('#drop').querySelector('b').textContent = `${L.length} arquivo(s) escolhido(s) · toque para trocar`; desenha();
    for (let i = 0; i < L.length; i++) { if (!L[i].cod) continue; $('#l-prev').querySelector('p').textContent = `Lendo os PDFs… ${i + 1} de ${L.length}`; L[i].pdf = await lerRodape(L[i].f); }
    lendo = false; desenha(); };
  const dz = $('#drop'), inp = $('#l-arq');
  dz.onclick = e => { if (e.target !== inp && !lendo) inp.click(); }; inp.onchange = () => pega(inp.files);
  dz.ondragover = e => { e.preventDefault(); dz.classList.add('on'); }; dz.ondragleave = () => dz.classList.remove('on'); dz.ondrop = e => { e.preventDefault(); dz.classList.remove('on'); if (!lendo) pega(e.dataTransfer.files); };
  $('#l-go').onclick = async () => {
    situar(); const ok = L.filter(x => x.ok); if (!ok.length) return;
    const falta = ok.filter(x => { const v = fin(x); return !v.aprov || !v.data || !v.titulo; }); if (falta.length) return toast('Falta aprovador, data ou título em: ' + falta.map(x => x.cod).join(', '), 'bad');
    const aps = [...new Set(ok.map(x => fin(x).aprov))].join(', ');
    if (!confirm(`Importar ${ok.length} documento(s) já vigentes, aprovados por ${aps}? Cada arquivo vira um documento separado. Nada existente é alterado.`)) return;
    const b = $('#l-go'); b.disabled = true; const tp = $('#l-tp').value, pc = $('#l-pc').value, tags = $('#l-tg').value.split(',').map(s => s.trim()).filter(Boolean);
    let feitos = 0; const falhas = [];
    for (const x of ok) {
      b.textContent = `Importando ${feitos + falhas.length + 1} de ${ok.length}…`;
      if (D.docs.some(d => norm(d.codigo) === norm(x.cod))) { falhas.push(x.cod + ' (já existe)'); continue; }
      try {
        const v = fin(x), agora = new Date().toISOString(), aprovEm = v.data + 'T12:00:00', ref = db.collection('docs').doc();
        const arq = await gravarArquivo(x.f, { docId: ref.id, rev: v.rev, restrito: false });
        const mot = `Emissão aprovada fora do portal em ${fmtD(v.data)}; importada por ${MEU} em ${fmtD(hoje())}`;
        await ref.set({ codigo: v.codigo, titulo: v.titulo, tipo: tp, procSigla: pc, modeloPortal: '', areaId: '', cliente: '', responsavel: '', descricao: '', tags, restrito: false,
          vinc: { areaIds: [], subIds: [], funcoes: [] }, rev: v.rev, dataRev: v.data, validade: per ? addMeses(v.data, per) : '', status: 'vigente', arquivo: arq,
          elaborador: v.elab, verificador: v.verif, aprovador: v.aprov, aprovadoEm: aprovEm,
          hist: [{ rev: v.rev, data: v.data, motivo: mot, por: v.elab, verificador: v.verif, aprovador: v.aprov, aprovadoEm: aprovEm, arquivo: arq, em: agora }],
          pend: null, criadoEm: agora, criadoPor: MEU, atualizadoEm: agora, origem: 'importacao', importadoPor: MEU, importadoEm: agora });
        feitos++;
      } catch (e) { console.error(e); falhas.push(x.cod); }
    }
    toast(`${feitos} documento(s) importado(s).` + (falhas.length ? ' Não foi possível: ' + falhas.join(', ') : ''), falhas.length ? 'bad' : 'ok');
    if (falhas.length) { b.disabled = false; b.textContent = 'Tentar os que faltaram'; desenha(); } else fechar();
  };
}

/* ---------- lista mestra (Excel) ---------- */
function exportar(L) {
  const cab = ['Código', 'Título', 'Tipo', 'Processo', 'Área', 'Cliente / contrato', 'Revisão', 'Data da revisão', 'Próxima revisão', 'Situação', 'Responsável', 'Elaborado por', 'Aprovado por', 'Restrito', 'Arquivo', 'Palavras-chave', 'Verificado por', 'Vínculos (áreas, subáreas, funções)'];
  const cel = v => `"${str(v).replace(/"/g, '""')}"`;
  const linhas = L.map(d => [d.codigo, d.titulo, d.tipo, d.procSigla, areaNome(d.areaId), d.cliente, revTxt(d.rev), fmtD(d.dataRev), d.validade ? fmtD(d.validade) : '', (STATUS[d.status] || [''])[0] + (d.pend ? ' (' + revTxt(d.pend.rev) + ' em aprovação)' : ''), d.responsavel, d.elaborador, str(d.aprovador) + (d.aprovadoEm ? ' em ' + fmtD(d.aprovadoEm) : ''), d.restrito ? 'Sim' : 'Não', (d.arquivo || {}).nome, (d.tags || []).join(', '), d.verificador, vincTxt(d).join('; ')].map(cel).join(';'));
  if (window.PrevRel) return PrevRel.escolher(Object.assign(PrevRel.deMatriz([cab].concat(L.map(d => [d.codigo, d.titulo, d.tipo, d.procSigla, areaNome(d.areaId), d.cliente, revTxt(d.rev), str(d.dataRev).slice(0, 10), str(d.validade || '').slice(0, 10), (STATUS[d.status] || [''])[0] + (d.pend ? ' (' + revTxt(d.pend.rev) + ' em aprovação)' : ''), d.responsavel, d.elaborador, str(d.aprovador), d.restrito ? 'Sim' : 'Não', '', (d.tags || []).join(', '), str(d.verificador), vincTxt(d).join('; ')]))), { modelo: 'rel_lista_mestra', titulo: 'Lista mestra de documentos', arquivo: 'Lista mestra de documentos' }));
  const blob = new Blob(['﻿' + [cab.map(cel).join(';')].concat(linhas).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `Lista mestra de documentos ${hoje()}.csv`; document.body.appendChild(a); a.click(); a.remove();
}

/* ---------- eventos ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('#seg [data-tab]'); if (t) { V.tab = t.dataset.tab; render(); window.scrollTo(0, 0); return; }
  const dl = e.target.closest('[data-dl]'); if (dl) { e.stopPropagation(); const d = docBy(dl.dataset.dl); if (d) baixar(d.arquivo); return; }
  const o = e.target.closest('[data-open]'); if (o && !e.target.closest('.sheet')) { detalhe(o.dataset.open); return; }
  if (e.target.id === 'modal') fechar();
});

(async () => {
  db = await claude.use('db');
  const F = window.__FB || {}; EDITA = ['admin', 'gestao', 'editor'].includes(F.papel); ADMIN = ((F.perfil || {}).papel || F.papel) === 'admin'; MEU = F.nome || '';
  if (/aprov/.test(location.hash)) V.tab = 'aprov'; const qd = /^#doc=([\w-]+)$/.exec(location.hash); if (qd) ESPERA = qd[1]; /* vem de Subir padrão */
  db.collection('usuarios').where('papel', 'in', ['admin', 'gestao', 'gerente', 'tst', 'rh', 'almox', 'superv']).onSnapshot(s => { D.usu = s.docs.map(x => x.data()); APROVS = [...new Set(s.docs.map(x => x.data()).filter(u => u.ativo !== false && (['admin', 'gestao', 'gerente'].includes(u.papel) || ((u.modulos || {}).documentos === 'editor'))).map(u => str(u.nome).trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt')); }, () => {});
  db.doc('config/empresa').onSnapshot(s => { const e = s.exists ? s.data() : {}; if (/^data:image\/(png|jpeg);base64,/.test(str(e.logo))) { const l = $('header .logo'); l.classList.add('img'); l.innerHTML = `<img src="${e.logo}" alt="Logo">`; } }, () => {});
  const c = $('#conn'); c.textContent = 'Online'; c.className = 'conn ok';
  ouvir(); render();
})();
