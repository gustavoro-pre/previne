/* Módulo Treinamentos do portal PREVINE.
   Roda sobre o mesmo app de Ferramentas & EPI (funcionários, tipos, turmas, certificados, admissão)
   e acrescenta: painel e matriz de treinamentos, treinamentos externos com anexo, áreas e alocação,
   padrões operacionais (revisões, lista anexada, assinatura no app, portal do aluno), cursos EaD e acesso do funcionário. */
"use strict";

/* ================= estado do módulo ================= */
const T = { areas: [], pad: [], preg: [], ext: [], cursos: [], mat: [], ready: {} };
const ALUNO_URL = new URL('../aluno/', location.href).href;
const TIPOS_EXT = ['Integração ArcelorMittal', 'Bloqueio e etiquetagem (LOTO)', 'Permissão de trabalho', 'Ponte rolante', 'Direção defensiva', 'Brigada de emergência', 'Primeiros socorros'];
const PAPEIS_T = {
  admin: ['Administrador', 'Tudo'],
  gestao: ['Gestão', 'Tudo no módulo Treinamentos'],
  gestor: ['Gestor de treinamentos', 'Tudo no módulo: tipos, turmas, externos, áreas, padrões, cursos e acessos do aluno'],
  tst: ['TST', 'Turmas, externos, padrões, cursos, áreas e funcionários'],
  rh: ['RH', 'Admissão, turmas, externos, padrões, cursos, áreas e funcionários'],
  instrutor: ['Instrutor', 'Turmas, padrões (listas e assinaturas) e cursos'],
  consulta: ['Consulta', 'Vê tudo, não altera nada']
};
const podeT = (...ps) => ['admin', 'gestao', 'gestor'].includes(papelAtual()) || ps.includes(papelAtual());

/* ================= cabeçalho e navegação ================= */
document.title = 'Treinamentos · PREVINE';
$('.htitle').textContent = 'Treinamentos';
$('.hsub').textContent = 'NRs, padrões e cursos';
$('header .logo').innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#3a2a00" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/></svg>';
$('header .logo').dataset.svg = $('header .logo').innerHTML;
VIEWS.splice(0, VIEWS.length, 'painel', 'matriz', 'niveis', 'turmas', 'padroes', 'cursos', 'aprov', 'cadastros');
SUBS.splice(0, SUBS.length, 'funcionarios', 'areas', 'tipos', 'empresa');
Object.keys(ACESSO).forEach(k => delete ACESSO[k]);
Object.assign(ACESSO, {
  admin: { views: '*', subs: '*' }, gestao: { views: '*', subs: '*' }, gestor: { views: '*', subs: '*' },
  tst: { views: '*', subs: ['funcionarios', 'areas', 'tipos'] }, rh: { views: '*', subs: ['funcionarios', 'areas', 'tipos'] },
  instrutor: { views: ['painel', 'matriz', 'niveis', 'turmas', 'padroes', 'cursos', 'aprov', 'cadastros'], subs: ['funcionarios', 'tipos'] },
  consulta: { views: '*', subs: ['funcionarios', 'areas', 'tipos'] }, none: { views: ['painel'], subs: [] }
});
const _guardWrite = guardWrite;
guardWrite = function () { if (papelAtual() === 'consulta') { toast('Seu perfil neste módulo é somente consulta.', 'bad'); return false; } return _guardWrite(); };

const IC = {
  painel: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  matriz: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
  turmas: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  padroes: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M9 15l2 2 4-4"/>',
  cursos: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="m10 8 5 2.5-5 2.5z"/><path d="M8 21h8"/>',
  cadastros: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  niveis: '<path d="M4 20h4v-6H4zM10 20h4V10h-4zM16 20h4V4h-4z"/>',
  aprov: '<path d="M9 12l2 2 4-4"/><path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z"/>'
};
const NOMES_V = { painel: 'Painel', matriz: 'Matriz', niveis: 'Take Care / Safety', turmas: 'Turmas', padroes: 'Padrões', cursos: 'Cursos EaD', aprov: 'De acordo', cadastros: 'Cadastros' };
$('.tabs .in').innerHTML = VIEWS.map(v => `<button data-v="${v}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${IC[v]}</svg>${NOMES_V[v]}</button>`).join('');
$$('.tabs button').forEach(b => b.onclick = () => go(b.dataset.v));

/* telas */
$('#v-painel').innerHTML = `<div id="tp-onb"></div><div class="kpis" id="tp-kpis"></div>
  <div id="tp-venc-w"><h3>NRs vencidas ou vencendo (60 dias)</h3><div id="tp-venc" class="list"></div></div>
  <div id="tp-ag-w"><h3>Agendados nos próximos 15 dias</h3><div id="tp-ag" class="list"></div></div>
  <div id="tp-pr-w"><h3>Cursos on-line aguardando a etapa prática</h3><div id="tp-pr" class="list"></div></div>
  <div id="tp-pd-w"><h3>Padrões operacionais com pendência</h3><div id="tp-pd" class="list"></div></div>
  <div id="tp-tc-w"><h3>Take Care e Safety sem certificado</h3><div id="tp-tc" class="list"></div></div>
  <div id="tp-ex-w"><h3>Treinamentos externos vencidos ou vencendo</h3><div id="tp-ex" class="list"></div></div>`;
const secao = (id, html) => { const s = document.createElement('section'); s.id = 'v-' + id; s.className = 'view'; s.hidden = true; s.innerHTML = html; $('main').appendChild(s); return s; };
secao('matriz', `<div class="head"><h2>Matriz de treinamentos</h2><button class="btn ghost" id="mx-csv" type="button">Exportar (Excel)</button></div>
  <div class="filters"><select id="mx-area"></select><select id="mx-fun"></select><input id="mx-q" placeholder="Buscar funcionário" style="width:auto;flex:1;min-width:160px;padding:7px 10px"></div>
  <div class="chips" id="mx-ch"></div>
  <p class="note" style="margin-top:0">✓ em dia · ! vence em 60 dias · ✗ vencido · <b>falta</b> obrigatório para a função e não feito · 📅 agendado. Toque na célula para abrir.</p>
  <div class="card" style="padding:6px"><div class="tbwrap" style="margin:0" id="mx-body"></div></div>`);
secao('niveis', `<div class="head"><h2>Take Care e Safety · nível de cada funcionário</h2><button class="btn ghost" id="nv-csv" type="button">Exportar (Excel)</button><button class="btn primary" id="nv-new" type="button">+ Registrar nível</button></div>
  <p class="note" style="margin-top:0">Take Care e Safety têm os níveis 1, 2 e 3 e não vencem: aqui fica o maior nível que cada funcionário ativo já fez e o próximo que falta. Só o <b>fixo</b> precisa; o <b>móvel</b> (spot) não. Operacional, técnicos, assistentes e encarregados fazem o Take Care; engenheiros, analistas, coordenadores e gerentes fazem o Safety; supervisor faz os dois. Para mudar fixo ou móvel, ou qual dos dois a pessoa faz, abra o cadastro dela. "Nível não lido" = o certificado veio das pastas antigas sem o nível escrito; escolha o nível na lista para corrigir. Conclusão sem certificado fica como pendência até alguém anexar o arquivo.</p>
  <p class="note" id="nv-falta" style="margin-top:0"></p>
  <p class="note" id="nv-pend" style="margin-top:0"></p>
  <div class="filters"><input id="nv-q" placeholder="Buscar funcionário, função ou área" style="width:auto;flex:1;min-width:160px;padding:7px 10px"></div>
  <div class="chips" id="nv-ch"></div>
  <div class="card" style="padding:6px"><div class="tbwrap" style="margin:0" id="nv-body"></div></div>`);
const vt = secao('turmas', `<div id="tu-host"></div>
  <div class="head" style="margin-top:22px"><h2>Treinamentos externos</h2><button class="btn primary" id="ex-new" type="button">+ Externo</button></div>
  <p class="note" style="margin-top:0">Treinamentos dados pela ArcelorMittal ou por terceiros, com o certificado anexado. Entram na matriz e nos alertas de vencimento.</p>
  <input id="ex-q" placeholder="Buscar participante, treinamento, entidade" autocomplete="off"><div class="chips" id="ex-ch"></div><div id="ex-list" class="list"></div>`);
const subT = $('#sub-trein'); subT.classList.remove('sub'); subT.hidden = false; $('#tu-host').appendChild(subT);
secao('padroes', `<div class="head"><h2>Padrões e checklists</h2><button class="btn accent" id="pd-links" type="button">Enviar para assinar</button><button class="btn ghost" id="pd-exp" type="button">Exportar situação</button><button class="btn ghost" id="pd-chk" type="button">Trazer checklists da Documentação</button><button class="btn ghost" id="pd-ficha" type="button">Ficha de presença em branco</button><a class="btn primary" href="../documentos/padrao.html" id="pd-subir" style="text-decoration:none">Subir padrão</a><button class="btn ghost" id="pd-new" type="button">+ Cadastrar à mão</button></div>
  <div class="kpis k5" id="pd-kpis" style="margin-bottom:12px"></div>
  <div class="filters"><select id="pd-area"></select><input id="pd-q" placeholder="Buscar código ou título" style="width:auto;flex:1;min-width:160px;padding:7px 10px"></div>
  <div id="pd-list"></div>`);
secao('cursos', `<div class="head"><h2>Cursos on-line (EaD)</h2><button class="btn ghost" id="cu-link" type="button">Link do portal do aluno</button><button class="btn primary" id="cu-new" type="button">+ Novo curso</button></div>
  <p class="note" style="margin-top:0">O funcionário entra no portal do aluno com a matrícula e a senha, vê os materiais por módulo, faz a prova e, aprovado, recebe o certificado. Parte prática continua presencial.</p>
  <div id="cu-list" class="list"></div>`);
/* cadastros: funcionários, áreas, tipos, empresa */
$('#c-seg').innerHTML = '<button data-sub="funcionarios" class="on">Funcionários</button><button data-sub="areas">Áreas</button><button data-sub="tipos">Tipos de treinamento</button><button data-sub="empresa">Empresa</button>';
(() => {
  const a = document.createElement('div'); a.id = 'sub-areas'; a.className = 'sub'; a.hidden = true;
  a.innerHTML = `<div class="head"><h2>Áreas e subáreas</h2><button class="btn primary" id="ar-new" type="button">+ Nova área</button></div>
    <p class="note" style="margin-top:0">Ex.: Aciaria → Refratário. Os padrões operacionais ficam ligados às subáreas, e só quem está alocado nelas precisa deles.</p><div id="ar-list"></div>`;
  const t = document.createElement('div'); t.id = 'sub-tipos'; t.className = 'sub'; t.hidden = true;
  t.innerHTML = `<div class="head"><h2>Tipos de treinamento</h2><button class="btn ghost" id="ti-mod" type="button">Modelos de NR</button><button class="btn primary" id="ti-new" type="button">+ Novo tipo</button></div>
    <p class="note" style="margin-top:0">Norma, carga horária, validade e conteúdo programático vão no certificado. Em cada tipo você marca para quais funções ele é obrigatório na admissão.</p><div id="ti-list" class="list"></div>`;
  const ref = $('#sub-empresa'); ref.parentNode.insertBefore(a, ref); ref.parentNode.insertBefore(t, ref);
})();
$('#ti-new').onclick = () => openTipo(null);
$('#ti-mod').onclick = () => openTipos();

/* ================= render ================= */
renderCad = function () { renderFunc(); renderEmp(); tAreas(); tTipos(); };
render = function (now) {
  aplicarPapel(); if (!pode(current())) { location.hash = 'painel'; return; }
  renderPainel(); renderCad(); renderTrein(); tExternos();
  const v = current();
  if (v === 'matriz') tMatriz(); if (v === 'niveis') tNiveis(); if (v === 'padroes') tPadroes(); if (v === 'cursos') tCursos(); if (v === 'aprov') tAprov();
  apBadge();
  tAutoCert();
};
let tRT = null; const tSched = () => { clearTimeout(tRT); tRT = setTimeout(() => render(), 150); };
const _aplicar = aplicarPapel;
aplicarPapel = function () {
  _aplicar();
  const w = papelAtual() !== 'consulta';
  ['#pd-new', '#pd-subir', '#nv-new', '#cu-new', '#ex-new', '#ar-new', '#ti-new', '#ti-mod', '#t-new', '#u-new', '#u-imp'].forEach(s => { const b = $(s); if (b) b.hidden = !w || (['#ar-new'].includes(s) && !podeT('rh', 'tst')) || (['#ti-new', '#ti-mod', '#u-new', '#u-imp'].includes(s) && !podeT('rh', 'tst')); });
  ['#u-qr', '#u-docs', '#t-tipos'].forEach(s => { const b = $(s); if (b) b.hidden = true; });
};

/* ================= utilidades ================= */
const funcAtivos = () => S.func.filter(f => f.ativo !== false).sort((a, b) => str(a.nome).localeCompare(str(b.nome), 'pt'));
const funcDe = id => S.func.find(f => f.id === id);
const subsDe = f => Array.isArray(f && f.subareas) ? f.subareas : [];
function subInfo(sid) { for (const a of T.areas) { const s = (a.subs || []).find(x => x.id === sid); if (s) return { area: a, sub: s }; } return null; }
const subNome = sid => { const i = subInfo(sid); return i ? i.area.nome + ' → ' + i.sub.nome : '(subárea removida)'; };
const novoId = () => Math.random().toString(36).slice(2, 10);
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
function selFuncs(titulo, marcados, cb, opts) {
  opts = opts || {}; const sel = new Set(marcados || []);
  const L = (opts.lista || funcAtivos());
  openModal(mtop(esc(titulo)) + `<div class="card"><input id="sf-q" placeholder="Buscar nome, matrícula, função" autocomplete="off">
    <div class="filters" style="margin:8px 0 0"><select id="sf-fun"><option value="">Todas as funções</option>${[...new Set(L.map(f => str(f.funcao)).filter(Boolean))].sort().map(x => `<option>${esc(x)}</option>`).join('')}</select>
    <select id="sf-sub"><option value="">Todas as subáreas</option>${T.areas.flatMap(a => (a.subs || []).map(s => `<option value="${esc(s.id)}">${esc(a.nome + ' → ' + s.nome)}</option>`)).join('')}</select>
    <button class="btn sm ghost" id="sf-all" type="button">Marcar os filtrados</button><button class="btn sm ghost" id="sf-none" type="button">Desmarcar todos</button></div>
    <div class="note" id="sf-n" style="margin-top:8px"></div><div id="sf-list" style="margin-top:6px;max-height:48vh;overflow:auto"></div></div>
    ${opts.extra || ''}
    <div class="actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn primary" id="sf-ok">${esc(opts.ok || 'Confirmar')}</button></div>`);
  const filt = () => { const q = norm($('#sf-q').value), fu = $('#sf-fun').value, su = $('#sf-sub').value; return L.filter(f => (!q || matchFunc(f, q)) && (!fu || str(f.funcao) === fu) && (!su || subsDe(f).includes(su))); };
  const draw = () => { const F = filt(); $('#sf-n').textContent = `${sel.size} selecionado(s) · ${F.length} na lista`;
    $('#sf-list').innerHTML = F.map(f => `<label style="display:flex;gap:10px;align-items:center;color:inherit;font-size:15px;margin:0;padding:8px 2px;border-bottom:1px solid var(--line)"><input type="checkbox" data-sf="${esc(f.id)}" ${sel.has(f.id) ? 'checked' : ''}><span><b>${esc(f.nome)}</b><div class="note">${esc([f.matricula, f.funcao].filter(Boolean).join(' · '))}${opts.info ? ' ' + opts.info(f) : ''}</div></span></label>`).join('') || '<div class="empty">Ninguém com esses filtros.</div>'; };
  $('#sf-list').addEventListener('change', e => { const c = e.target.closest('[data-sf]'); if (!c) return; if (c.checked) sel.add(c.dataset.sf); else sel.delete(c.dataset.sf); $('#sf-n').textContent = `${sel.size} selecionado(s)`; });
  ['#sf-q', '#sf-fun', '#sf-sub'].forEach(s => $(s).addEventListener('input', draw));
  $('#sf-all').onclick = () => { filt().forEach(f => sel.add(f.id)); draw(); };
  $('#sf-none').onclick = () => { sel.clear(); draw(); };
  $('#sf-ok').onclick = () => cb([...sel]);
  draw();
}


/* ================= De acordo: instrutor, responsável técnico e TST aprovam cada certificado antes de a assinatura sair ================= */
secao('aprov', `<div class="head"><h2>De acordo nos certificados</h2><button class="btn ghost" id="ap-hist" type="button">Registro de aprovações</button></div>
  <p class="note" style="margin-top:-4px">A sua assinatura só sai no certificado depois do seu de acordo. Cada de acordo gera um termo (PDF) e uma planilha com o código de verificação (hash SHA-256) de cada certificado, para controle.</p>
  <div id="ap-body"></div>`);
let APSEL = new Set(), AP_HASH = {};
const apChave = nome => norm(nome).replace(/[^a-z0-9]+/g, '_');
const euNome = () => str((window.__FB || {}).nome || '');
async function apHashes(L) { for (const r of L) if (!AP_HASH[r.id] || AP_HASH[r.id].k !== certCanon(r)) AP_HASH[r.id] = { k: certCanon(r), h: await certHash(r) }; }
function apBadge() { const eu = norm(euNome()); const n = eu ? S.tr.filter(r => certPronto(r) && certAprovadores(r).some(a => norm(a.nome) === eu && !aprovDe(r, a.nome))).length : 0; const b = $('.tabs button[data-v=aprov]'); if (!b) return; let s = b.querySelector('.bn'); if (!n) { if (s) s.remove(); return; } if (!s) { s = document.createElement('span'); s.className = 'bn'; s.style.cssText = 'background:#c62828;color:#fff;border-radius:999px;font-size:11px;font-weight:700;padding:1px 7px;margin-left:4px'; b.appendChild(s); } s.textContent = n; }
function apPendentes() {
  const eu = norm(euNome()); const L = []; const outros = {};
  S.tr.filter(certPronto).forEach(r => certAprovadores(r).forEach(a => { const ap = aprovDe(r, a.nome); const valido = ap && AP_HASH[r.id] && ap.hash === AP_HASH[r.id].h; if (valido) return;
    if (norm(a.nome) === eu) L.push({ r, papel: a.papel, mudou: !!ap }); else outros[a.nome] = (outros[a.nome] || 0) + 1; }));
  return { L: L.sort((x, y) => str(y.r.termino).localeCompare(str(x.r.termino)) || str(x.r.nome).localeCompare(str(y.r.nome), 'pt')), outros };
}
async function tAprov() {
  await apHashes(S.tr); const { L, outros } = apPendentes(); APSEL = new Set([...APSEL].filter(id => L.some(x => x.r.id === id)));
  const temAssin = norm(euNome()) === norm((S.emp || {}).instrutorNome) ? !!(S.emp || {}).instrutorAssin : norm(euNome()) === norm((S.emp || {}).tstNome) ? !!(S.emp || {}).tstAssin : true;
  $('#ap-body').innerHTML = `<div class="card"><p class="ct">Aguardando o seu de acordo (${L.length})</p><p class="cs">Você: <b>${esc(euNome())}</b>. Aparecem aqui os certificados em que você é instrutor, responsável técnico ou TST.</p>
    ${!temAssin ? '<p class="note" style="color:var(--bad)">Sua imagem de assinatura ainda não está cadastrada em Cadastros → Empresa.</p>' : ''}
    ${L.length ? `<label style="display:flex;gap:8px;align-items:center;color:inherit;margin:6px 0"><input type="checkbox" id="ap-all"> Selecionar todos</label>
    <div class="list">${L.map(({ r, papel, mudou }) => `<div class="item" style="cursor:default"><input type="checkbox" data-aps="${esc(r.id)}" ${APSEL.has(r.id) ? 'checked' : ''} style="width:22px;height:22px;flex:none"><div class="main"><div class="t1">${esc(r.nome)}${r.cpf ? ' · CPF ' + esc(r.cpf) : ''}</div><div class="t2">${esc(r.tipoNome)} · ${num(r.cargaHoraria)}h · ${fmtD(r.inicio)}${r.inicio !== r.termino ? ' a ' + fmtD(r.termino) : ''} · ${esc(papel)}</div>${mudou ? '<div class="t2" style="color:var(--warn)">Os dados mudaram depois do seu de acordo anterior: confira de novo.</div>' : ''}${r.assinAluno ? '' : '<div class="t2" style="color:var(--warn)">Participante ainda não assinou.</div>'}</div><button class="btn sm ghost" data-apv="${esc(r.id)}" type="button">Ver</button></div>`).join('')}</div>
    <div class="actions"><button class="btn primary" id="ap-ok" type="button" ${APSEL.size ? '' : 'disabled'}>Dar de acordo (${APSEL.size})</button></div>` : '<div class="empty">Nada pendente para você.</div>'}</div>
    ${Object.keys(outros).length ? `<div class="card"><p class="ct">Pendentes com outras pessoas</p>${Object.entries(outros).map(([n, q]) => `<div class="bt" style="padding:4px 0"><span>${esc(n)}</span><b>${q}</b></div>`).join('')}<p class="note">Cada pessoa precisa entrar com o próprio usuário para dar o de acordo. O nome do usuário precisa ser igual ao que sai no certificado.</p></div>` : ''}`;
  if ($('#ap-all')) $('#ap-all').onchange = e => { APSEL = e.target.checked ? new Set(L.map(x => x.r.id)) : new Set(); tAprov(); };
  $$('#ap-body [data-aps]').forEach(c => c.onchange = () => { c.checked ? APSEL.add(c.dataset.aps) : APSEL.delete(c.dataset.aps); $('#ap-ok').disabled = !APSEL.size; $('#ap-ok').textContent = `Dar de acordo (${APSEL.size})`; });
  $$('#ap-body [data-apv]').forEach(b => b.onclick = () => { const r = S.tr.find(x => x.id === b.dataset.apv); if (r) gerarCertificados([r], 'certificado_' + norm(r.nome).replace(/[^a-z0-9]+/g, '_') + '.pdf'); });
  if ($('#ap-ok')) $('#ap-ok').onclick = () => apConfirmar(L.filter(x => APSEL.has(x.r.id)));
  $('#ap-hist').onclick = apHistorico;
}
function apConfirmar(itens) {
  if (!itens.length) return;
  openModal(mtop('Confirmar de acordo') + `<div class="card"><p>Eu, <b>${esc(euNome())}</b>, declaro que conferi e estou de acordo com <b>${itens.length}</b> certificado(s), e autorizo a inclusão da minha assinatura neles.</p>
    <p class="note">Será registrado: data e hora, seu usuário, o aparelho e o código de verificação (hash SHA-256) de cada certificado. Se algum dado do certificado mudar depois, este de acordo deixa de valer.</p>
    <div class="list" style="max-height:220px;overflow:auto">${itens.map(({ r }) => `<div class="t2" style="padding:3px 0">${esc(r.nome)} · ${esc(r.tipoNome)}</div>`).join('')}</div></div>
    <div class="actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn primary" id="ap-go">Confirmo o de acordo</button></div>`);
  $('#ap-go').onclick = async () => {
    if (!guardWrite()) return; const b = $('#ap-go'); b.disabled = true; b.textContent = 'Registrando…';
    try {
      const em = new Date().toISOString(), ua = navigator.userAgent, uid = (window.__FB || {}).uid || '', nome = euNome(), k = apChave(nome);
      const lista = [];
      for (const { r, papel } of itens) { const h = await certHash(r); lista.push({ id: r.id, codigo: str(r.codigo), participante: str(r.nome), cpf: str(r.cpf), treinamento: str(r.tipoNome), carga: num(r.cargaHoraria), inicio: r.inicio, termino: r.termino, validade: str(r.validade), papel, hash: h }); }
      const hashLote = await sha256Hex(JSON.stringify({ nome, uid, em, itens: lista.map(x => [x.id, x.hash]) }));
      const lref = db.collection('aprov_lotes').doc(); const lote = { nome, uid, em, ua, qtd: lista.length, itens: lista, hashLote };
      await lref.set(lote);
      for (const x of lista) await db.doc('treinamentos/' + x.id).update({ ['aprov.' + k]: { nome, papel: x.papel, uid, em, hash: x.hash, lote: lref.id } });
      closeModal(); APSEL = new Set(); toast(`De acordo registrado em ${lista.length} certificado(s).`, 'ok');
      await apTermo(Object.assign({ id: lref.id }, lote)); apPlanilha(Object.assign({ id: lref.id }, lote));
    } catch (e) { console.warn(e); toast('Não foi possível registrar. Tente de novo.', 'bad'); b.disabled = false; b.textContent = 'Confirmo o de acordo'; }
  };
}
/* termo de aprovação: documento à parte, só para controle */
async function apTermo(l) {
  try { await loadPDF(); } catch (_) { return toast('Sem conexão para gerar o PDF.', 'bad'); }
  const P = PDFW(); const doc = P.doc; const e = S.emp || {};
  P.header('TERMO DE DE ACORDO', 'Assinatura de certificados de treinamento');
  P.box([['Responsável', l.nome], ['Data e hora', fmtDT(l.em)], ['Certificados', String(l.qtd)], ['Lote', l.id], ['Usuário', l.uid]]);
  P.text(`Declaro que conferi os certificados abaixo e estou de acordo com a inclusão da minha assinatura neles. Cada certificado é identificado pelo código de verificação SHA-256 calculado sobre os seus dados (participante, CPF, treinamento, carga horária, período, validade, instrutor, responsável técnico, TST e conteúdo programático). Qualquer alteração posterior nesses dados invalida este de acordo para o certificado alterado.`, { size: 9 });
  const cols = [['Nº', 8], ['Participante / CPF', 52], ['Treinamento', 50], ['Período', 30], ['Código de verificação', 46]];
  const th = () => { P.need(8); doc.setFillColor(20, 33, 61); doc.rect(P.L, P.y, P.W, 6.5, 'F'); P.font(7.5, true, [255, 255, 255]); let x = P.L; cols.forEach(([t, w]) => { doc.text(t, x + 1.2, P.y + 4.4); x += w; }); P.y += 6.5; };
  th();
  l.itens.forEach((it, i) => { if (P.need(13)) th(); let x = P.L; P.font(7.5);
    const cel = [[String(i + 1)], [it.participante, it.cpf ? 'CPF ' + it.cpf : ''], doc.splitTextToSize(it.treinamento + ' · ' + it.carga + 'h', 48).slice(0, 2), [fmtD(it.inicio) + (it.inicio !== it.termino ? ' a' : ''), it.inicio !== it.termino ? fmtD(it.termino) : ''], [it.hash.slice(0, 32), it.hash.slice(32)]];
    cel.forEach((ls, j) => { ls.forEach((t, q) => { P.font(j === 4 ? 6.3 : 7.5, false, j === 4 ? [60, 66, 80] : [30, 33, 40]); doc.text(doc.splitTextToSize(str(t), cols[j][1] - 2)[0] || '', x + 1.2, P.y + 4 + q * 3.6); }); x += cols[j][1]; });
    doc.setDrawColor(210); doc.setLineWidth(0.15); doc.line(P.L, P.y + 11, P.R, P.y + 11); P.y += 11; });
  P.y += 4; P.text('Código do lote (SHA-256): ' + l.hashLote, { size: 8 });
  P.text('Aparelho: ' + str(l.ua).slice(0, 160), { size: 7, color: [110, 116, 128] });
  P.text('Registro eletrônico nos termos da MP 2.200-2/2001, art. 10, § 2º. Documento de controle interno; não acompanha o certificado entregue ao participante.', { size: 7, color: [110, 116, 128] });
  const dl = await use('downloads'); if (dl) try { await dl.save({ filename: `Termo de de acordo - ${l.nome} - ${l.em.slice(0, 10)}.pdf`, data: doc.output('blob') }); } catch (_) {}
}
function apPlanilha(l) {
  const cab = ['Lote', 'Responsável', 'Data e hora', 'Papel', 'Código do certificado', 'Participante', 'CPF', 'Treinamento', 'Carga horária', 'Início', 'Término', 'Validade', 'Código de verificação (SHA-256)', 'Código do lote (SHA-256)'];
  const cel = v => `"${str(v).replace(/"/g, '""')}"`;
  const linhas = l.itens.map(it => [l.id, l.nome, fmtDT(l.em), it.papel, it.codigo, it.participante, it.cpf, it.treinamento, it.carga, fmtD(it.inicio), fmtD(it.termino), fmtD(it.validade), it.hash, l.hashLote].map(cel).join(';'));
  if (window.PrevRel) return saveCSV('deacordo.csv', [cab].concat(l.itens.map(it => [l.id, l.nome, fmtDT(l.em), it.papel, it.codigo, it.participante, it.cpf, it.treinamento, it.carga, it.inicio, it.termino, it.validade, it.hash, l.hashLote])), { filtros: 'Responsável: ' + l.nome + ' · ' + fmtDT(l.em) });
  const blob = new Blob(['﻿' + [cab.map(cel).join(';')].concat(linhas).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  use('downloads').then(dl => dl && dl.save({ filename: `De acordo - ${l.nome} - ${l.em.slice(0, 10)}.csv`, data: blob })).catch(() => {});
}
async function apHistorico() {
  let L = []; try { L = (await db.collection('aprov_lotes').get()).docs.map(d => Object.assign({ id: d.id }, d.data())).sort((a, b) => str(b.em).localeCompare(str(a.em))); } catch (e) { return toast('Não foi possível carregar o registro.', 'bad'); }
  openModal(mtop('Registro de aprovações') + `<div class="card">${L.length ? L.map(l => `<div class="item" style="cursor:default"><div class="main"><div class="t1">${esc(l.nome)} · ${num(l.qtd)} certificado(s)</div><div class="t2">${fmtDT(l.em)} · lote ${esc(l.hashLote.slice(0, 12).toUpperCase())}</div></div><button class="btn sm ghost" data-apt="${esc(l.id)}">Termo</button><button class="btn sm ghost" data-app="${esc(l.id)}">Planilha</button></div>`).join('') : '<div class="empty">Nenhum de acordo registrado ainda.</div>'}
    ${L.length ? '<div class="actions"><button class="btn ghost" id="ap-all-csv">Planilha com todos</button></div>' : ''}</div>`);
  $$('[data-apt]').forEach(b => b.onclick = () => apTermo(L.find(x => x.id === b.dataset.apt)));
  $$('[data-app]').forEach(b => b.onclick = () => apPlanilha(L.find(x => x.id === b.dataset.app)));
  if ($('#ap-all-csv')) $('#ap-all-csv').onclick = () => { const cab = ['Lote', 'Responsável', 'Data e hora', 'Papel', 'Código do certificado', 'Participante', 'CPF', 'Treinamento', 'Carga horária', 'Início', 'Término', 'Validade', 'Código de verificação (SHA-256)', 'Código do lote (SHA-256)']; const cel = v => `"${str(v).replace(/"/g, '""')}"`;
    const linhas = []; L.forEach(l => l.itens.forEach(it => linhas.push([l.id, l.nome, fmtDT(l.em), it.papel, it.codigo, it.participante, it.cpf, it.treinamento, it.carga, fmtD(it.inicio), fmtD(it.termino), fmtD(it.validade), it.hash, l.hashLote].map(cel).join(';'))));
    if (window.PrevRel) { const R = []; L.forEach(l => l.itens.forEach(it => R.push([l.id, l.nome, fmtDT(l.em), it.papel, it.codigo, it.participante, it.cpf, it.treinamento, it.carga, it.inicio, it.termino, it.validade, it.hash, l.hashLote]))); return saveCSV('deacordo.csv', [cab].concat(R)); }
    use('downloads').then(dl => dl && dl.save({ filename: `Registro de de acordo - ${todayStr()}.csv`, data: new Blob(['﻿' + [cab.map(cel).join(';')].concat(linhas).join('\r\n')], { type: 'text/csv;charset=utf-8' }) })).catch(() => {}); };
}
/* ================= arquivos (anexos guardados no banco, em partes) ================= */
const PARTE = 700000, MAX_ARQ = 12 * 1024 * 1024;
function lerComoDataURL(file) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(file); }); }
async function comprimirImagem(file) {
  const url = await lerComoDataURL(file); const img = new Image(); await new Promise((r, j) => { img.onload = r; img.onerror = j; img.src = url; });
  const k = Math.min(1, 1800 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.82);
}
async function salvarArquivo(file, ref) {
  if (!file) return null;
  if (file.size > MAX_ARQ) throw { userMsg: `Arquivo muito grande (${(file.size / 1048576).toFixed(1)} MB). O limite é 12 MB: reduza o PDF ou envie em partes.` };
  const img = /^image\//.test(file.type);
  const url = img ? await comprimirImagem(file) : await lerComoDataURL(file);
  const b64 = url.slice(url.indexOf(',') + 1); const tipo = img ? 'image/jpeg' : (file.type || 'application/pdf');
  const partes = Math.max(1, Math.ceil(b64.length / PARTE));
  const r = db.collection('arquivos').doc(); const id = r.id;
  for (let i = 0; i < partes; i++) { await db.doc(`arquivos/${id}/p/${i}`).set({ i, d: b64.slice(i * PARTE, (i + 1) * PARTE) }); }
  await r.set({ nome: str(file.name) || 'arquivo', tipo, tam: Math.round(b64.length * 0.75), partes, ref: ref || '', criadoEm: new Date().toISOString(), por: S.uid || '' });
  return id;
}
async function lerArquivo(id) {
  const m = await db.doc('arquivos/' + id).get(); if (!m.exists) throw { userMsg: 'Arquivo não encontrado.' };
  const meta = m.data(); let b64 = '';
  for (let i = 0; i < num(meta.partes); i++) { const p = await db.doc(`arquivos/${id}/p/${i}`).get(); if (!p.exists) throw { userMsg: 'Arquivo incompleto (ainda enviando?). Tente de novo em instantes.' }; b64 += p.data().d; }
  const bin = atob(b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return { blob: new Blob([u8], { type: meta.tipo || 'application/octet-stream' }), meta };
}
async function abrirArquivo(id) {
  if (!id) return toast('Sem arquivo anexado.', 'bad');
  const w = window.open('', '_blank'); if (w) w.document.write('<p style="font:16px system-ui;padding:20px">Abrindo o arquivo…</p>');
  try {
    const { blob, meta } = await lerArquivo(id); const url = URL.createObjectURL(blob);
    if (w && !w.closed) w.location.href = url;
    else { const dl = await use('downloads'); if (dl) await dl.save({ filename: meta.nome, data: blob }); }
    setTimeout(() => URL.revokeObjectURL(url), 120000);
  } catch (e) { if (w) w.close(); handleErr(e); }
}
document.addEventListener('click', e => { const b = e.target.closest('[data-arq]'); if (b) { e.preventDefault(); abrirArquivo(b.dataset.arq); } });
const arqBtn = (id, txt) => id ? `<button class="btn sm ghost" data-arq="${esc(id)}" type="button">${txt || 'Abrir anexo'}</button>` : '';
const fileInput = (id, aceita) => `<input type="file" id="${id}" accept="${aceita || 'application/pdf,image/*'}" style="padding:8px">`;

/* ================= dados ================= */
(async () => {
  const d = await use('db'); if (!d) return;
  const asObj = x => Object.assign({}, x.data() || {}, { id: x.id });
  [['areas', 'areas'], ['pad', 'padroes'], ['preg', 'padrao_reg'], ['ext', 'trein_ext'], ['cursos', 'cursos'], ['mat', 'matriculas']].forEach(([k, c]) =>
    d.collection(c).onSnapshot(s => { T[k] = s.docs.map(asObj); T.ready[k] = true; tSched(); }, e => { console.warn(c, e); T.ready[k] = true; }));
  window.addEventListener('fb-users', tSched);
})();

/* ================= situação de NRs por pessoa ================= */
function grupos() {
  const m = new Map();
  S.tt.forEach(t => { const k = t.norma ? 'N:' + norm(t.norma) : 'T:' + t.id; if (!m.has(k)) m.set(k, { k, nome: t.norma || t.nome, tipos: [] }); m.get(k).tipos.push(t); });
  return [...m.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt', { numeric: true }));
}
function obrigatorio(g, f) { return g.tipos.some(t => obrigPara(t, f)); }
function ultimoDe(fid, gk) {
  const feito = r => str(r.inicio) <= todayStr();
  return S.tr.filter(r => r.funcionarioId === fid && grupoKey(r) === gk).sort((a, b) => (feito(b) - feito(a)) || str(b.termino).localeCompare(str(a.termino)))[0];
}
const extState = x => { const v = str(x.validade); if (!v) return 'ok'; if (v < todayStr()) return 'vencido'; if (v <= addDays(60)) return 'vence'; return 'ok'; };
const extBadge = x => { const st = extState(x); return !x.validade ? '<span class="badge b-mut">Sem validade</span>' : st === 'vencido' ? `<span class="badge b-bad">Vencido ${fmtD(x.validade)}</span>` : st === 'vence' ? `<span class="badge b-warn">Vence ${fmtD(x.validade)}</span>` : `<span class="badge b-ok">Válido até ${fmtD(x.validade)}</span>`; };
function extAtuais() { const last = {}; T.ext.forEach(x => { const k = x.funcionarioId + '|' + norm(x.tipo); if (!last[k] || str(last[k].termino) < str(x.termino)) last[k] = x; }); const at = new Set(funcAtivos().map(f => f.id)); return Object.values(last).filter(x => at.has(x.funcionarioId)); }

/* ================= padrões: quem precisa e situação ================= */
function precisa(p, f) {
  if (!f || f.ativo === false || p.ativo === false) return false;
  if ((p.exc || []).includes(f.id)) return false;
  if ((p.inc || []).includes(f.id)) return true;
  const ss = subsDe(f); return (p.subIds || []).some(s => ss.includes(s));
}
function regsPessoa(p, fid) { return T.preg.filter(r => r.padraoId === p.id && r.funcionarioId === fid).sort((a, b) => str(b.data).localeCompare(str(a.data))); }
function padState(p, fid) {
  const L = regsPessoa(p, fid); const atual = L.find(r => str(r.rev) === str(p.rev));
  if (atual) { if (num(p.reciclMeses) && addMonths(str(atual.data).slice(0, 10), num(p.reciclMeses)) < todayStr()) return { st: 'recicl', r: atual }; return { st: 'ok', r: atual }; }
  if (L.length) return { st: 'rev', r: L[0] };
  return { st: 'pend', r: null };
}
const PST = { ok: ['Treinado', 'b-ok'], rev: ['Revisão desatualizada', 'b-warn'], recicl: ['Reciclagem vencida', 'b-warn'], pend: ['Pendente', 'b-bad'] };
const padBadge = s => `<span class="badge ${PST[s][1]}">${PST[s][0]}</span>`;
function padResumo(p) { const L = funcAtivos().filter(f => precisa(p, f)); const st = L.map(f => ({ f, s: padState(p, f.id) })); return { L: st, ok: st.filter(x => x.s.st === 'ok').length, n: st.length }; }

/* ================= painel ================= */
renderPainel = function () {
  const st = treinStatus(); const venc = st.filter(x => x.st === 'vencido'), vence = st.filter(x => x.st === 'vence');
  const fs = funcAtivos(); const G = grupos();
  let req = 0, okq = 0; fs.forEach(f => G.forEach(g => { if (!obrigatorio(g, f)) return; req++; const u = ultimoDe(f.id, g.k); if (u && ['ok', 'vence'].includes(trState(u))) okq++; }));
  const ag = S.tr.filter(r => trState(r) === 'agendado' && str(r.inicio) <= addDays(15)).sort((a, b) => str(a.inicio).localeCompare(str(b.inicio)));
  const prat = T.mat.filter(m => m.concluidoEm && !m.praticaOk && (T.cursos.find(c => c.id === m.cursoId) || {}).pratica);
  const andamento = T.mat.filter(m => !m.concluidoEm).length;
  const PD = T.pad.filter(p => p.ativo !== false).map(p => Object.assign({ p }, padResumo(p))).filter(x => x.ok < x.n).sort((a, b) => (b.n - b.ok) - (a.n - a.ok));
  const pendPad = PD.reduce((a, x) => a + x.n - x.ok, 0);
  const ex = extAtuais().filter(x => extState(x) !== 'ok').sort((a, b) => str(a.validade).localeCompare(str(b.validade)));
  $('#tp-kpis').innerHTML = kpiAbre(kpi('Funcionários ativos', fs.length), () => ['Ativos no cadastro.', fs.map(f => kpiAbre.p(f))]) + kpiAbre(kpi('NRs obrigatórias em dia', req ? pct(okq, req) + '%' : '—', req && okq < req ? 'warn' : 'ok', req ? `${okq} de ${req}` : 'marque as obrigatórias nos tipos'), () => [`${okq} em dia ÷ ${req} exigidas pela função de cada pessoa. Abaixo, o que falta ou venceu.`, fs.flatMap(f => G.filter(g => { if (!obrigatorio(g, f)) return false; const u = ultimoDe(f.id, g.k); return !(u && ['ok', 'vence'].includes(trState(u))); }).map(g => { const u = ultimoDe(f.id, g.k); return kpiAbre.p(f, u && trState(u) === 'vencido' ? 'Venceu ' + fmtD(u.validade) : 'Falta', g.nome); }))])
    + kpiAbre(kpi('Vencidos', venc.length, venc.length ? 'bad' : ''), () => ['Último treinamento de cada norma, com a validade já passada.', venc.map(x => kpiAbre.p({ id: x.r.funcionarioId, nome: x.r.nome }, fmtD(x.r.validade), x.r.tipoNome))]) + kpiAbre(kpi('Vencem em 60 dias', vence.length, vence.length ? 'warn' : ''), () => ['Último treinamento de cada norma, com validade nos próximos 60 dias.', vence.map(x => kpiAbre.p({ id: x.r.funcionarioId, nome: x.r.nome }, fmtD(x.r.validade), x.r.tipoNome))])
    + kpiAbre(kpi('Padrões pendentes', pendPad, pendPad ? 'warn' : '', 'pessoa × padrão'), () => ['Cada pessoa conta uma vez para cada padrão que ainda não fez.', PD.map(x => [kpiAbre.j(x.p.codigo, x.p.titulo || x.p.nome), `${x.ok} de ${x.n} em dia`, kpiAbre.s(x.n - x.ok, 'pessoa', 'pessoas')])]) + kpiAbre(kpi('Cursos on-line em andamento', andamento, 'info', prat.length ? prat.length + ' aguardando prática' : ''), () => ['Cursos do portal começados e ainda não terminados.', T.mat.filter(m => !m.concluidoEm).map(m => kpiAbre.p({ id: m.funcionarioId, nome: m.nome || (S.func.find(f => f.id === m.funcionarioId) || {}).nome }, '', (T.cursos.find(c => c.id === m.cursoId) || {}).titulo || (T.cursos.find(c => c.id === m.cursoId) || {}).nome || ''))]);
  $('#tp-onb').innerHTML = (S.ready.func && !S.tt.length) ? `<div class="card onb"><b>Primeiros passos</b><p>1. Cadastre os tipos de treinamento (há modelos de NR prontos). 2. Crie as áreas e subáreas e aloque as pessoas. 3. Cadastre os padrões operacionais e os cursos on-line.</p>
    <button class="btn accent" data-go="cadastros" data-sub="tipos">Tipos de treinamento</button><button class="btn accent" data-go="cadastros" data-sub="areas">Áreas</button></div>` : '';
  const vl = venc.concat(vence);
  $('#tp-venc-w').classList.toggle('hidden', !vl.length);
  $('#tp-venc').innerHTML = vl.slice(0, 25).map(x => `<button class="item ${x.st === 'vencido' ? 'late' : ''}" data-trein="${esc(x.r.id)}"><div class="main"><div class="t1">${esc(x.r.nome)}</div><div class="t2">${esc(x.r.tipoNome)} · concluído ${fmtD(x.r.termino)}</div></div><div class="side">${trBadge(x.r)}</div></button>`).join('') + (vl.length > 25 ? `<div class="note">+${vl.length - 25} na Matriz.</div>` : '');
  $('#tp-ag-w').classList.toggle('hidden', !ag.length);
  $('#tp-ag').innerHTML = ag.map(trRow).join('');
  $('#tp-pr-w').classList.toggle('hidden', !prat.length);
  $('#tp-pr').innerHTML = prat.map(m => { const c = T.cursos.find(x => x.id === m.cursoId) || {}; return `<button class="item" data-curso="${esc(c.id)}"><div class="main"><div class="t1">${esc(m.nome)}</div><div class="t2">${esc(c.nome)} · teoria concluída em ${fmtD(m.concluidoEm)}</div></div><div class="side"><span class="badge b-info">Falta a prática</span></div></button>`; }).join('');
  $('#tp-pd-w').classList.toggle('hidden', !PD.length);
  $('#tp-pd').innerHTML = PD.slice(0, 12).map(x => `<button class="item" data-padrao="${esc(x.p.id)}"><div class="main"><div class="t1"><span class="code">${esc(x.p.codigo)}</span> ${esc(x.p.titulo)}</div><div class="t2">Rev. ${esc(x.p.rev)} · ${esc((x.p.subIds || []).map(subNome).join(', '))}</div></div><div class="side"><span class="badge b-warn">${x.n - x.ok} pendente(s)</span><span class="note">${x.ok}/${x.n} treinados</span></div></button>`).join('');
  const sc = nvSemCert(); $('#tp-tc-w').classList.toggle('hidden', !sc.n);
  $('#tp-tc').innerHTML = sc.n ? `<button class="item" id="tp-tc-go" type="button"><div class="main"><div class="t1">${sc.n} ${sc.n === 1 ? 'conclusão' : 'conclusões'} sem certificado, de ${sc.p} ${sc.p === 1 ? 'pessoa' : 'pessoas'}</div><div class="t2">${esc(sc.txt)}</div></div><div class="side"><span class="badge b-warn">Ver lista</span></div></button>` : '';
  if (sc.n) $('#tp-tc-go').onclick = () => { NVF.ch = 'semcert'; NVF.q = ''; $('#nv-q').value = ''; go('niveis'); };
  $('#tp-ex-w').classList.toggle('hidden', !ex.length);
  $('#tp-ex').innerHTML = ex.slice(0, 15).map(extRow).join('');
};

/* ================= matriz ================= */
const MX = { area: '', fun: '', ch: 'todos' };
function tMatriz() {
  const subs = T.areas.flatMap(a => [{ v: 'a:' + a.id, t: a.nome }].concat((a.subs || []).map(s => ({ v: 's:' + s.id, t: '   ' + a.nome + ' → ' + s.nome }))));
  $('#mx-area').innerHTML = `<option value="">Todas as áreas</option>` + subs.map(o => `<option value="${esc(o.v)}" ${MX.area === o.v ? 'selected' : ''}>${esc(o.t)}</option>`).join('');
  $('#mx-fun').innerHTML = `<option value="">Todas as funções</option>` + funcoesTodas().map(x => `<option ${MX.fun === x ? 'selected' : ''}>${esc(x)}</option>`).join('');
  $('#mx-ch').innerHTML = [['todos', 'Todos'], ['pend', 'Com pendência']].map(([k, t]) => `<button class="chip ${MX.ch === k ? 'on' : ''}" data-mxch="${k}">${t}</button>`).join('');
  const { cols, rows } = mxDados();
  if (!rows.length) { $('#mx-body').innerHTML = `<div class="empty">${S.func.length ? 'Ninguém com esses filtros.' : 'Cadastre os funcionários.'}</div>`; return; }
  const cell = c => c.t === 'ok' ? `<span class="badge b-ok">✓</span>` : c.t === 'vence' ? `<span class="badge b-warn">!</span>` : c.t === 'vencido' ? `<span class="badge b-bad">✗</span>` : c.t === 'falta' ? `<span class="badge b-bad">falta</span>` : c.t === 'agendado' ? `<span class="badge b-info">📅</span>` : c.t === 'pad' ? `<span class="badge ${c.ok === c.n ? 'b-ok' : 'b-warn'}">${c.ok}/${c.n}</span>` : '<span class="note">·</span>';
  $('#mx-body').innerHTML = `<table class="mx"><thead><tr><th>Funcionário</th>${cols.map(c => `<th title="${esc(c.titulo)}">${esc(c.nome)}</th>`).join('')}</tr></thead><tbody>${rows.slice(0, 400).map(r => `<tr><td><button class="link" data-ofunc="${esc(r.f.id)}" style="padding:0;text-align:left">${esc(r.f.nome)}</button><div class="note">${esc(r.f.funcao || '')}</div></td>${r.cells.map((c, i) => `<td><button class="link" style="padding:2px" data-mxc="${esc(r.f.id)}|${i}">${cell(c)}</button></td>`).join('')}</tr>`).join('')}</tbody></table>${rows.length > 400 ? `<p class="note">Mostrando 400 de ${rows.length}. Use os filtros.</p>` : ''}`;
}
function mxDados() {
  const G = grupos(); const EXT = [...new Set(T.ext.map(x => str(x.tipo).trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt'));
  const temPad = T.pad.some(p => p.ativo !== false);
  const cols = G.map(g => ({ k: 'g', g, nome: g.nome, titulo: g.tipos.map(t => t.nome).join(' / ') })).concat(EXT.map(e => ({ k: 'e', e, nome: e.length > 14 ? e.slice(0, 13) + '…' : e, titulo: e + ' (externo)' }))).concat(temPad ? [{ k: 'p', nome: 'Padrões', titulo: 'Padrões operacionais treinados / necessários' }] : []);
  const q = norm($('#mx-q').value);
  let F = funcAtivos().filter(f => (!q || matchFunc(f, q)) && (!MX.fun || str(f.funcao) === MX.fun));
  if (MX.area) { const [k, id] = MX.area.split(':'); const ids = k === 'a' ? ((T.areas.find(a => a.id === id) || {}).subs || []).map(s => s.id) : [id]; F = F.filter(f => subsDe(f).some(s => ids.includes(s))); }
  const ex = extAtuais();
  const rows = F.map(f => ({ f, cells: cols.map(c => {
    if (c.k === 'g') { const u = ultimoDe(f.id, c.g.k); if (u) return { t: trState(u), r: u }; return { t: obrigatorio(c.g, f) ? 'falta' : '' }; }
    if (c.k === 'e') { const x = ex.find(y => y.funcionarioId === f.id && norm(y.tipo) === norm(c.e)); return x ? { t: extState(x), x } : { t: '' }; }
    const L = T.pad.filter(p => p.ativo !== false && precisa(p, f)); return { t: L.length ? 'pad' : '', ok: L.filter(p => padState(p, f.id).st === 'ok').length, n: L.length };
  }) }));
  const pend = r => r.cells.some(c => ['vencido', 'falta'].includes(c.t) || (c.t === 'pad' && c.ok < c.n));
  return { cols, rows: MX.ch === 'pend' ? rows.filter(pend) : rows };
}
$('#mx-area').onchange = e => { MX.area = e.target.value; tMatriz(); };
$('#mx-fun').onchange = e => { MX.fun = e.target.value; tMatriz(); };
$('#mx-q').addEventListener('input', () => tMatriz());
$('#mx-ch').addEventListener('click', e => { const b = e.target.closest('[data-mxch]'); if (b) { MX.ch = b.dataset.mxch; tMatriz(); } });
$('#mx-body').addEventListener('click', e => {
  const b = e.target.closest('[data-mxc]'); if (!b) return; const [fid, i] = b.dataset.mxc.split('|'); const { cols, rows } = mxDados();
  const r = rows.find(x => x.f.id === fid); if (!r) return; const c = r.cells[+i], col = cols[+i];
  if (c.r) return openTreino(c.r.id); if (c.x) return openExt(c.x.id);
  if (col.k === 'p') return openFunc(fid);
  if (col.k === 'g' && podeT('rh', 'tst')) return openPlano(fid);
  if (col.k === 'e' && podeT('rh', 'tst', 'instrutor')) return openExt(null, fid, col.e);
});
$('#mx-csv').onclick = () => { const { cols, rows } = mxDados(); const tx = c => ({ ok: 'Em dia', vence: 'Vence em 60 dias', vencido: 'Vencido', falta: 'Falta (obrigatório)', agendado: 'Agendado' }[c.t] || (c.t === 'pad' ? `${c.ok}/${c.n}` : ''));
  saveCSV('matriz_treinamentos_' + todayStr() + '.csv', [['Funcionário', 'Matrícula', 'Função', 'Subáreas'].concat(cols.map(c => c.titulo))].concat(rows.map(r => [r.f.nome, r.f.matricula, r.f.funcao, subsDe(r.f).map(subNome).join('; ')].concat(r.cells.map(c => tx(c) + (c.r && c.r.validade ? ' até ' + fmtD(c.r.validade) : c.x && c.x.validade ? ' até ' + fmtD(c.x.validade) : '')))))); };

/* ================= externos ================= */
let exF = 'atual';
function extRow(x) { return `<button class="item ${extState(x) === 'vencido' ? 'late' : ''}" data-ext="${esc(x.id)}"><div class="main"><div class="t1">${esc(x.nome)}</div><div class="t2">${esc(x.tipo)} · ${esc(x.entidade || '—')} · ${fmtD(x.termino || x.inicio)}${num(x.cargaHoraria) ? ' · ' + num(x.cargaHoraria) + 'h' : ''}</div></div><div class="side">${extBadge(x)}${x.arquivoId ? '<span class="note">📎 anexo</span>' : ''}</div></button>`; }
function tExternos() {
  $('#ex-ch').innerHTML = [['atual', 'Situação atual'], ['vencido', 'Vencidos'], ['vence', 'Vencem em 60 dias'], ['todos', 'Histórico completo']].map(([k, t]) => `<button class="chip ${exF === k ? 'on' : ''}" data-exch="${k}">${t}</button>`).join('');
  const q = norm($('#ex-q').value);
  let L = exF === 'todos' ? T.ext.slice() : extAtuais().filter(x => exF === 'atual' || extState(x) === exF);
  if (q) L = L.filter(x => norm([x.nome, x.tipo, x.entidade, x.matricula].join(' ')).includes(q));
  L.sort((a, b) => exF === 'todos' ? str(b.termino).localeCompare(str(a.termino)) : str(a.validade || '9').localeCompare(str(b.validade || '9')));
  $('#ex-list').innerHTML = L.length ? L.slice(0, 300).map(extRow).join('') : `<div class="empty">${T.ext.length ? 'Nada encontrado.' : 'Nenhum treinamento externo lançado. Toque em “+ Externo” e anexe o certificado.'}</div>`;
}
$('#ex-q').addEventListener('input', tExternos);
$('#ex-ch').addEventListener('click', e => { const b = e.target.closest('[data-exch]'); if (b) { exF = b.dataset.exch; tExternos(); } });
$('#ex-new').onclick = () => openExt(null);
document.addEventListener('click', e => { const b = e.target.closest('[data-ext]'); if (b) openExt(b.dataset.ext); });
document.addEventListener('click', e => { const b = e.target.closest('[data-ofunc]'); if (b) openFunc(b.dataset.ofunc); });
function openExt(id, fid, tipo) {
  const x = id ? T.ext.find(y => y.id === id) : null; if (id && !x) return;
  let P = x ? [x.funcionarioId] : (fid ? [fid] : []);
  const v = k => esc(x ? x[k] : '');
  const tiposAll = [...new Set(TIPOS_EXT.concat(T.ext.map(y => str(y.tipo).trim())).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt'));
  const ro = papelAtual() === 'consulta';
  openModal(mtop(x ? 'Treinamento externo' : 'Lançar treinamento externo') + `<div class="card">
    <span class="lbl">Participante${x ? '' : 's'}</span><div id="ex-parts"></div>
    ${x ? '' : '<input id="ex-pq" placeholder="Adicionar: nome ou matrícula" autocomplete="off" style="margin-top:6px"><div id="ex-pres" class="results"></div>'}
    <label for="ex-t">Treinamento *</label><input id="ex-t" list="ex-tl" value="${x ? v('tipo') : esc(tipo || '')}" placeholder="Ex.: Integração ArcelorMittal"><datalist id="ex-tl">${tiposAll.map(t => `<option value="${esc(t)}">`).join('')}</datalist>
    <div class="grid2"><div><label for="ex-e">Entidade / quem ministrou</label><input id="ex-e" value="${x ? v('entidade') : 'ArcelorMittal'}"></div><div><label for="ex-ch2">Carga horária (h)</label><input id="ex-ch2" type="number" min="0" value="${x ? num(x.cargaHoraria) || '' : ''}"></div></div>
    <div class="grid3"><div><label for="ex-i">Início</label><input type="date" id="ex-i" value="${x ? v('inicio') : todayStr()}"></div><div><label for="ex-f">Término *</label><input type="date" id="ex-f" value="${x ? v('termino') : todayStr()}"></div><div><label for="ex-vm">Validade (meses)</label><input id="ex-vm" type="number" min="0" value="${x ? num(x.validadeMeses) || '' : ''}" placeholder="0 = sem validade"></div></div>
    <label for="ex-v">Válido até</label><input type="date" id="ex-v" value="${x ? v('validade') : ''}">
    <label>Certificado / lista (PDF ou foto)</label>${x && x.arquivoId ? `<div style="margin-bottom:6px">${arqBtn(x.arquivoId, 'Abrir certificado anexado')} <span class="note">Escolha outro arquivo abaixo para substituir.</span></div>` : ''}${ro ? '' : fileInput('ex-a')}
    ${!x ? '<p class="note">Com vários participantes, o mesmo arquivo (ex.: lista assinada) fica anexado em todos.</p>' : ''}
    <label for="ex-o">Observação</label><textarea id="ex-o" rows="2">${v('obs')}</textarea></div>
    <div class="actions">${x && !ro ? '<button class="btn danger" id="ex-del">Excluir</button>' : ''}<button class="btn ghost" data-close>${ro ? 'Fechar' : 'Cancelar'}</button>${ro ? '' : '<button class="btn primary" id="ex-save">Salvar</button>'}</div>`);
  const drawP = () => { $('#ex-parts').innerHTML = P.length ? P.map(i => `<span class="badge b-info" style="margin:2px;font-size:13px">${esc((funcDe(i) || {}).nome || (x && x.nome) || '?')}${x ? '' : ` <button class="link" type="button" data-exrm="${esc(i)}" style="padding:0 2px" aria-label="Remover">×</button>`}</span>`).join('') : '<span class="note">Nenhum participante.</span>'; };
  drawP();
  const pq = $('#ex-pq');
  if (pq) {
    pq.addEventListener('input', () => { const q = norm(pq.value); $('#ex-pres').innerHTML = q.length < 2 ? '' : funcAtivos().filter(f => !P.includes(f.id) && matchFunc(f, q)).slice(0, 6).map(f => `<button class="res" type="button" data-exad="${esc(f.id)}"><span><b>${esc(f.nome)}</b> <span class="note">${esc([f.matricula, f.funcao].filter(Boolean).join(' · '))}</span></span><span class="badge b-info">Adicionar</span></button>`).join(''); });
    $('#ex-pres').addEventListener('click', e => { const b = e.target.closest('[data-exad]'); if (b) { P.push(b.dataset.exad); pq.value = ''; $('#ex-pres').innerHTML = ''; drawP(); pq.focus(); } });
    $('#ex-parts').addEventListener('click', e => { const b = e.target.closest('[data-exrm]'); if (b) { P = P.filter(i => i !== b.dataset.exrm); drawP(); } });
  }
  const calcV = () => { const m = num($('#ex-vm').value), f = $('#ex-f').value; if (m && f) $('#ex-v').value = addMonths(f, m); };
  $('#ex-vm').addEventListener('input', calcV); $('#ex-f').addEventListener('change', calcV);
  const del = $('#ex-del'); if (del) armDelete(del, () => db.doc('trein_ext/' + x.id).delete());
  const sv = $('#ex-save'); if (sv) sv.onclick = async () => {
    if (!guardWrite()) return;
    const d = { tipo: $('#ex-t').value.trim(), entidade: $('#ex-e').value.trim(), cargaHoraria: num($('#ex-ch2').value), inicio: $('#ex-i').value, termino: $('#ex-f').value, validadeMeses: num($('#ex-vm').value), validade: $('#ex-v').value, obs: $('#ex-o').value.trim() };
    if (!P.length) return toast('Adicione o(s) participante(s).', 'bad');
    if (!d.tipo || !d.termino) return toast('Informe o treinamento e a data de término.', 'bad');
    if (d.validade && d.validade < d.termino) return toast('A validade não pode ser antes do término.', 'bad');
    const file = $('#ex-a') && $('#ex-a').files[0];
    sv.disabled = true; sv.textContent = file ? 'Enviando anexo…' : 'Salvando…';
    try {
      const arq = file ? await salvarArquivo(file, 'externo') : null;
      if (x) await db.doc('trein_ext/' + x.id).update(Object.assign(d, arq ? { arquivoId: arq, arquivoNome: file.name } : {}));
      else for (const fid2 of P) { const f = funcDe(fid2) || {}; await db.collection('trein_ext').doc().set(Object.assign({ funcionarioId: fid2, nome: str(f.nome), matricula: str(f.matricula), funcao: str(f.funcao), arquivoId: arq || '', arquivoNome: file ? file.name : '', criadoEm: new Date().toISOString(), por: S.uid || '' }, d)); await sleep(40); }
      closeModal(); toast(x ? 'Atualizado.' : `${P.length} lançamento(s) salvo(s).`, 'ok');
    } catch (e) { handleErr(e); sv.disabled = false; sv.textContent = 'Salvar'; }
  };
}

/* ================= áreas ================= */
function tAreas() {
  if (!$('#ar-list')) return;
  const L = T.areas.slice().sort((a, b) => str(a.nome).localeCompare(str(b.nome), 'pt'));
  const cont = sid => funcAtivos().filter(f => subsDe(f).includes(sid)).length;
  $('#ar-list').innerHTML = L.length ? L.map(a => `<div class="card"><div class="head" style="margin:0 0 6px"><h3 style="margin:0;margin-right:auto;text-transform:none;letter-spacing:0;font-size:17px;color:var(--ink)">${esc(a.nome)}</h3>${podeT('rh', 'tst') ? `<button class="btn sm ghost" data-ared="${esc(a.id)}">Editar</button>` : ''}</div>
    ${(a.subs || []).length ? (a.subs || []).map(s => `<div class="ritem"><div class="main"><b>${esc(s.nome)}</b><div class="note">${cont(s.id)} funcionário(s) · ${T.pad.filter(p => (p.subIds || []).includes(s.id) && p.ativo !== false).length} padrão(ões)</div></div>${podeT('rh', 'tst') ? `<button class="btn sm ghost" data-aloc="${esc(s.id)}">Alocar pessoas</button>` : ''}</div>`).join('') : '<p class="note">Sem subáreas.</p>'}</div>`).join('')
    : '<div class="empty">Nenhuma área cadastrada. Ex.: Aciaria, com as subáreas Refratário e Lingotamento.</div>';
}
$('#ar-new').onclick = () => openArea(null);
document.addEventListener('click', e => { const a = e.target.closest('[data-ared]'); if (a) return openArea(a.dataset.ared); const b = e.target.closest('[data-aloc]'); if (b) alocar(b.dataset.aloc); });
function openArea(id) {
  const a = id ? T.areas.find(x => x.id === id) : null; const subs = a ? (a.subs || []).map(s => Object.assign({}, s)) : [{ id: novoId(), nome: '' }];
  const usado = sid => T.pad.some(p => (p.subIds || []).includes(sid)) || S.func.some(f => subsDe(f).includes(sid));
  openModal(mtop(a ? 'Área' : 'Nova área') + `<div class="card"><label for="ar-n">Nome da área *</label><input id="ar-n" value="${esc(a ? a.nome : '')}" placeholder="Ex.: Aciaria">
    <span class="lbl" style="margin-top:14px">Subáreas</span><div id="ar-subs"></div><button class="btn sm ghost" id="ar-add" type="button" style="margin-top:6px">+ Subárea</button>
    <p class="note">Uma subárea com pessoas ou padrões ligados não pode ser removida; renomear pode.</p></div>
    <div class="actions">${a && !(a.subs || []).some(s => usado(s.id)) ? '<button class="btn danger" id="ar-del">Excluir área</button>' : ''}<button class="btn ghost" data-close>Cancelar</button><button class="btn primary" id="ar-save">Salvar</button></div>`);
  const draw = () => { $('#ar-subs').innerHTML = subs.map((s, i) => `<div class="srow" style="margin-top:6px"><input data-arsn="${i}" value="${esc(s.nome)}" placeholder="Ex.: Refratário">${usado(s.id) ? '' : `<button class="qbtn" type="button" data-arsx="${i}" aria-label="Remover">×</button>`}</div>`).join(''); };
  draw();
  $('#ar-subs').addEventListener('input', e => { const i = e.target.dataset.arsn; if (i != null) subs[+i].nome = e.target.value; });
  $('#ar-subs').addEventListener('click', e => { const b = e.target.closest('[data-arsx]'); if (b) { subs.splice(+b.dataset.arsx, 1); draw(); } });
  $('#ar-add').onclick = () => { subs.push({ id: novoId(), nome: '' }); draw(); $$('#ar-subs input').slice(-1)[0].focus(); };
  const del = $('#ar-del'); if (del) armDelete(del, () => db.doc('areas/' + a.id).delete());
  $('#ar-save').onclick = async () => {
    if (!guardWrite()) return;
    const nome = $('#ar-n').value.trim(); const L = subs.map(s => ({ id: s.id, nome: s.nome.trim() })).filter(s => s.nome);
    if (!nome) return toast('Informe o nome da área.', 'bad');
    if (T.areas.some(x => norm(x.nome) === norm(nome) && (!a || x.id !== a.id))) return toast('Já existe área com esse nome.', 'bad');
    try { if (a) await db.doc('areas/' + a.id).update({ nome, subs: L }); else await db.collection('areas').doc().set({ nome, subs: L, criadoEm: new Date().toISOString() }); closeModal(); toast('Área salva.', 'ok'); } catch (e) { handleErr(e); }
  };
}
function alocar(sid) {
  const atuais = funcAtivos().filter(f => subsDe(f).includes(sid)).map(f => f.id);
  selFuncs('Quem trabalha em ' + subNome(sid), atuais, async ids => {
    if (!guardWrite()) return;
    const novo = new Set(ids); const mud = funcAtivos().filter(f => novo.has(f.id) !== atuais.includes(f.id));
    const b = $('#sf-ok'); b.disabled = true; b.textContent = 'Salvando…';
    try { for (const f of mud) { const s = new Set(subsDe(f)); if (novo.has(f.id)) s.add(sid); else s.delete(sid); await db.doc('funcionarios/' + f.id).update({ subareas: [...s] }); await sleep(30); }
      closeModal(); toast(mud.length ? `${mud.length} alteração(ões) de alocação.` : 'Nada mudou.', 'ok'); } catch (e) { handleErr(e); b.disabled = false; b.textContent = 'Salvar alocação'; }
  }, { ok: 'Salvar alocação', info: f => subsDe(f).filter(s => s !== sid).length ? '· também em ' + subsDe(f).filter(s => s !== sid).map(subNome).join(', ') : '' });
}

/* ================= tipos (lista em Cadastros) ================= */
function tTipos() {
  if (!$('#ti-list')) return;
  const L = S.tt.slice().sort((a, b) => str(a.nome).localeCompare(str(b.nome), 'pt'));
  $('#ti-list').innerHTML = L.length ? L.map(t => `<button class="item" data-tti="${esc(t.id)}"><div class="main"><div class="t1">${esc(t.nome)}</div><div class="t2">${esc(t.norma || '—')} · ${num(t.cargaHoraria)}h · ${num(t.validadeMeses) ? 'validade ' + num(t.validadeMeses) + ' meses' : 'sem validade'}${(t.obrig || []).length ? ' · obrigatório para ' + (t.obrig || []).map(esc).join(', ') : ''}</div></div></button>`).join('') : '<div class="empty">Nenhum tipo cadastrado. Use “Modelos de NR” para começar.</div>';
}
document.addEventListener('click', e => { const b = e.target.closest('[data-tti]'); if (b) openTipo(b.dataset.tti); });

/* ================= ficha do funcionário: áreas, padrões, externos, cursos e acesso do aluno ================= */
function alunoDe(fid) { const U = (window.__FB && window.__FB.users()) || {}; const k = Object.keys(U).find(id => (U[id].papel === 'funcionario' || U[id].aluno === true) && U[id].funcionarioId === fid && U[id].ativo !== false); return k ? Object.assign({ uid: k }, U[k]) : null; }
function funcExtraHtml(f) {
  const PADS = T.pad.filter(p => p.ativo !== false && precisa(p, f)).map(p => ({ p, s: padState(p, f.id) }));
  const EX = T.ext.filter(x => x.funcionarioId === f.id).sort((a, b) => str(b.termino).localeCompare(str(a.termino)));
  const MT = T.mat.filter(m => m.funcionarioId === f.id); const al = alunoDe(f.id);
  return `<h3>Áreas de trabalho</h3><div class="card"><div>${subsDe(f).length ? subsDe(f).map(s => `<span class="badge b-info" style="margin:2px">${esc(subNome(s))}</span>`).join('') : '<span class="note">Não alocado em nenhuma subárea.</span>'}</div>${podeT('rh', 'tst') && T.areas.length ? '<button class="btn sm ghost" id="fx-sub" type="button" style="margin-top:8px">Alterar áreas</button>' : ''}</div>
    <h3>Padrões operacionais (${PADS.filter(x => x.s.st === 'ok').length}/${PADS.length})</h3><div class="list">${PADS.length ? PADS.map(x => `<button class="item" data-padrao="${esc(x.p.id)}"><div class="main"><div class="t1"><span class="code">${esc(x.p.codigo)}</span> ${esc(x.p.titulo)}</div><div class="t2">Rev. atual ${esc(x.p.rev)}${x.s.r ? ` · assinou rev. ${esc(x.s.r.rev)} em ${fmtD(str(x.s.r.data).slice(0, 10))}` : ''}</div></div><div class="side">${padBadge(x.s.st)}</div></button>`).join('') : '<div class="empty">Nenhum padrão para as áreas desta pessoa.</div>'}</div>
    <div class="head" style="margin:22px 0 8px"><h3 style="margin:0;margin-right:auto">Treinamentos externos</h3>${podeT('rh', 'tst', 'instrutor') ? '<button class="btn sm ghost" id="fx-ext" type="button">+ Externo</button>' : ''}</div><div class="list">${EX.length ? EX.map(extRow).join('') : '<div class="empty">Nenhum.</div>'}</div>
    <h3>Portal do aluno</h3><div class="card">${al ? `<p style="margin:0">Acesso criado · entra com o CPF ou a matrícula <b>${esc(f.matricula)}</b>${al.trocarSenha ? ' · <span class="badge b-warn">ainda não entrou</span>' : ' · <span class="badge b-ok">já entrou</span>'}</p>` : '<p class="note" style="margin:0">Sem acesso ao portal do aluno.</p>'}
    ${MT.length ? '<div style="margin-top:8px">' + MT.map(m => { const c = T.cursos.find(x => x.id === m.cursoId) || {}; return `<div class="ritem"><div class="main"><b>${esc(c.nome || 'Curso removido')}</b><div class="note">${matStatus(m, c)}</div></div><button class="btn sm ghost" data-curso="${esc(c.id)}">Ver curso</button></div>`; }).join('') + '</div>' : ''}
    ${podeT('rh', 'tst') ? `<div class="actions">${al && al.aluno === true && al.papel !== 'funcionario' ? '<span class="note" style="align-self:center">É da equipe e usa uma senha só. A nova é gerada em Gestão, em Usuários.</span>' : `<button class="btn ${al ? 'ghost' : 'accent'}" id="fx-al" type="button">${al ? 'Gerar nova senha' : 'Criar acesso ao portal do aluno'}</button>`}${T.cursos.length ? '<button class="btn ghost" id="fx-lib" type="button">Liberar curso</button>' : ''}</div>` : ''}</div>`;
}
function funcExtraBind(f) {
  const s = $('#fx-sub'); if (s) s.onclick = () => escolherSubs(f);
  const e = $('#fx-ext'); if (e) e.onclick = () => openExt(null, f.id);
  const a = $('#fx-al'); if (a) a.onclick = () => criarAcessoAluno(f);
  const l = $('#fx-lib'); if (l) l.onclick = () => { const opts = T.cursos.filter(c => c.ativo !== false); openModal(mtop('Liberar curso para ' + esc(f.nome)) + `<div class="list">${opts.map(c => `<button class="item" data-libc="${esc(c.id)}"><div class="main"><div class="t1">${esc(c.nome)}</div><div class="t2">${(c.mods || []).length} módulo(s) · ${num(c.cargaHoraria)}h</div></div></button>`).join('')}</div>`);
    $$('#sheet [data-libc]').forEach(b => b.onclick = () => liberarPara(T.cursos.find(c => c.id === b.dataset.libc), [f.id])); };
}
function escolherSubs(f) {
  const atual = new Set(subsDe(f));
  openModal(mtop('Áreas de ' + esc(f.nome)) + `<div class="card">${T.areas.map(a => `<span class="lbl" style="margin-top:8px">${esc(a.nome)}</span>${(a.subs || []).map(s => `<label style="display:flex;gap:10px;align-items:center;color:inherit;font-size:15px;margin:4px 0"><input type="checkbox" data-esb="${esc(s.id)}" ${atual.has(s.id) ? 'checked' : ''}> ${esc(s.nome)}</label>`).join('')}`).join('')}</div>
    <div class="actions"><button class="btn ghost" id="esb-back" type="button">Voltar</button><button class="btn primary" id="esb-ok">Salvar</button></div>`);
  $('#esb-back').onclick = () => openFunc(f.id);
  $('#esb-ok').onclick = async () => { if (!guardWrite()) return; const L = $$('#sheet [data-esb]').filter(c => c.checked).map(c => c.dataset.esb);
    try { const sid = L.includes(f.subareaId) ? f.subareaId : (L[0] || ''); const inf = sid ? subInfo(sid) : null; await db.doc('funcionarios/' + f.id).update({ subareas: L, subareaId: sid, subarea: inf ? str(inf.sub.nome) : '', areaId: inf ? inf.area.id : (f.areaId || ''), area: inf ? str(inf.area.nome) : str(f.area) }); toast('Áreas salvas.', 'ok'); setTimeout(() => openFunc(f.id), 300); } catch (e) { handleErr(e); } };
}
async function criarAcessoAluno(f) {
  if (!guardWrite()) return;
  const chave = norm(f.matricula).replace(/[^a-z0-9]/g, '');
  if (!chave) return toast('Cadastre a matrícula do funcionário: ela é o login do portal do aluno.', 'bad');
  if (S.func.some(x => x.id !== f.id && norm(x.matricula).replace(/[^a-z0-9]/g, '') === chave)) return toast('Outra pessoa tem a mesma matrícula. Corrija antes de criar o acesso.', 'bad');
  if (!window.__FB || !window.__FB.criarAluno) return toast('Disponível só no app publicado.', 'bad');
  const b = $('#fx-al'); b.disabled = true; b.textContent = 'Criando…';
  try {
    const r = await window.__FB.criarAluno({ funcionarioId: f.id, nome: str(f.nome), chave, cpfInicial: true });
    const lg = r.porCpf ? 'o seu CPF' : str(f.matricula), sn = r.porCpf ? 'os 5 primeiros números do seu CPF' : r.senha;
    const msg = `Olá, ${str(f.nome).split(' ')[0]}! Seu acesso aos treinamentos da ${str((S.emp || {}).nome) || 'empresa'}:\n${ALUNO_URL}\nEntre com: ${lg}\nSenha da primeira vez: ${sn}\nEm seguida você cria a sua senha.`;
    openModal(mtop('Acesso do aluno criado') + `<div class="card"><p style="margin-top:0">Envie para <b>${esc(f.nome)}</b>. ${r.porCpf ? 'Em seguida a pessoa cria a senha dela.' : 'A senha provisória aparece só agora.'}</p>
      <dl class="kv"><dt>Link</dt><dd>${esc(ALUNO_URL)}</dd><dt>Entra com</dt><dd><b>${esc(lg)}</b></dd><dt>Senha da primeira vez</dt><dd><b>${esc(sn)}</b></dd></dl></div>
      <div class="actions"><button class="btn ghost" id="al-cp" type="button">Copiar mensagem</button><a class="btn accent" style="text-align:center;text-decoration:none" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(msg)}">Enviar por WhatsApp</a><button class="btn primary" id="al-ok" type="button">Concluído</button></div>`);
    $('#al-cp').onclick = () => navigator.clipboard.writeText(msg).then(() => toast('Mensagem copiada.', 'ok'), () => toast('Não foi possível copiar.', 'bad'));
    $('#al-ok').onclick = () => openFunc(f.id);
  } catch (e) { toast((e && e.message) || 'Não foi possível criar o acesso.', 'bad'); b.disabled = false; b.textContent = 'Criar acesso ao portal do aluno'; }
}

/* ================= padrões operacionais ================= */
const PDF = { area: '' };
function tPadroes() {
  const L0 = T.pad.filter(p => p.ativo !== false);
  $('#pd-area').innerHTML = '<option value="">Todas as áreas</option>' + T.areas.map(a => `<option value="${esc(a.id)}" ${PDF.area === a.id ? 'selected' : ''}>${esc(a.nome)}</option>`).join('') + `<option value="_inat" ${PDF.area === '_inat' ? 'selected' : ''}>Padrões desativados</option>`;
  const R = L0.map(p => Object.assign({ p }, padResumo(p))); const tot = R.reduce((a, x) => a + x.n, 0), ok = R.reduce((a, x) => a + x.ok, 0);
  $('#pd-kpis').innerHTML = kpiAbre(kpi('Padrões ativos', L0.length), () => ['Padrões operacionais em uso.', R.map(x => [kpiAbre.j(x.p.codigo, x.p.titulo || x.p.nome), x.p.rev != null ? 'Revisão ' + x.p.rev : '', kpiAbre.s(x.n, 'pessoa', 'pessoas')])]) + kpiAbre(kpi('Treinamentos em dia', tot ? pct(ok, tot) + '%' : '—', tot && ok < tot ? 'warn' : 'ok', `${ok} de ${tot}`), () => [`${ok} em dia ÷ ${tot} necessários, somando cada pessoa em cada padrão.`, R.filter(x => x.n).sort((a, b) => a.ok / a.n - b.ok / b.n).map(x => [kpiAbre.j(x.p.codigo, x.p.titulo || x.p.nome), `${x.ok} de ${x.n}`, pct(x.ok, x.n) + '%'])]) + kpiAbre(kpi('Pendentes', tot - ok, tot - ok ? 'bad' : ''), () => ['Pessoas que ainda precisam fazer cada padrão.', R.filter(x => x.n > x.ok).sort((a, b) => (b.n - b.ok) - (a.n - a.ok)).map(x => [kpiAbre.j(x.p.codigo, x.p.titulo || x.p.nome), `${x.ok} de ${x.n} em dia`, kpiAbre.s(x.n - x.ok, 'pessoa', 'pessoas')])]) + kpiAbre(kpi('Áreas', T.areas.length), () => ['Áreas do cadastro.', T.areas.map(a => [a.nome, (a.subs || []).map(s => s.nome).join(', '), kpiAbre.s(L0.filter(p => (p.subIds || []).some(i => (a.subs || []).some(s => s.id === i))).length, 'padrão', 'padrões')])]) + kpiAbre(kpi('Com prova', L0.filter(p => p.quiz && (p.quiz.qs || []).length).length), () => ['Padrões com perguntas para a pessoa responder.', L0.filter(p => p.quiz && (p.quiz.qs || []).length).map(p => [kpiAbre.j(p.codigo, p.titulo || p.nome), '', kpiAbre.s(p.quiz.qs.length, 'pergunta', 'perguntas')])]);
  const q = norm($('#pd-q').value);
  let L = PDF.area === '_inat' ? T.pad.filter(p => p.ativo === false) : L0;
  if (PDF.area && PDF.area !== '_inat') { const ids = ((T.areas.find(a => a.id === PDF.area) || {}).subs || []).map(s => s.id); L = L.filter(p => p.areaId === PDF.area || (p.subIds || []).some(s => ids.includes(s))); }
  if (q) L = L.filter(p => norm(p.codigo + ' ' + p.titulo).includes(q));
  if (!L.length) { $('#pd-list').innerHTML = `<div class="empty">${T.pad.length ? 'Nada encontrado.' : (T.areas.length ? 'Nenhum padrão cadastrado. Toque em “+ Novo padrão” e anexe o PDF.' : 'Crie primeiro as áreas e subáreas em Cadastros → Áreas.')}</div>`; return; }
  const porArea = {}; L.forEach(p => { const k = p.tipo === 'checklist' ? '_chk' : p.areaId || '_'; (porArea[k] = porArea[k] || []).push(p); });
  $('#pd-list').innerHTML = Object.keys(porArea).sort((a, b) => str((T.areas.find(x => x.id === a) || {}).nome || 'zzz').localeCompare(str((T.areas.find(x => x.id === b) || {}).nome || 'zzz'), 'pt')).map(k => `<h3>${esc(k === '_chk' ? 'Checklists' : (T.areas.find(a => a.id === k) || {}).nome || 'Sem área')}</h3><div class="list">${porArea[k].sort((a, b) => str(a.codigo).localeCompare(str(b.codigo), 'pt', { numeric: true })).map(p => { const r = padResumo(p);
    return `<button class="item" data-padrao="${esc(p.id)}"><div class="main"><div class="t1"><span class="code">${esc(p.codigo)}</span> ${esc(p.titulo)}</div><div class="t2">Rev. ${esc(p.rev)} de ${fmtD(p.revData)} · ${esc((p.subIds || []).map(s => (subInfo(s) || { sub: { nome: '?' } }).sub.nome).join(', ') || 'sem subárea')}${p.quiz && (p.quiz.qs || []).length ? ' · com prova' : ''}</div></div><div class="side"><span class="badge ${r.ok === r.n ? 'b-ok' : 'b-warn'}">${r.ok}/${r.n} treinados</span></div></button>`; }).join('')}</div>`).join('');
}
$('#pd-area').onchange = e => { PDF.area = e.target.value; tPadroes(); };
$('#pd-q').addEventListener('input', tPadroes);
$('#pd-new').onclick = () => editPadrao(null);
{ const fb = $('#pd-ficha'); if (fb) fb.onclick = () => fichaPresenca({}); }
{ const bl = $('#pd-links'); if (bl) bl.onclick = () => openLinksPendentes(); }
{ const be = $('#pd-exp'); if (be) be.onclick = () => exportPadroes(T.pad.filter(p => p.ativo !== false)); }
{ const bc = $('#pd-chk'); if (bc) bc.onclick = () => importarChecklists(); }
document.addEventListener('click', e => { const b = e.target.closest('[data-padrao]'); if (b) openPadrao(b.dataset.padrao); });

/* prova: texto simples → questões. Formato:
   1) Pergunta?
   a) opção
   *b) opção correta */
function parseQuiz(txt) {
  const qs = []; let q = null; const erros = [];
  str(txt).split('\n').map(l => l.trim()).filter(Boolean).forEach((l, n) => {
    const op = l.match(/^(\*)?\s*([a-hA-H])\s*[).:-]\s*(.+)$/);
    const pq = l.match(/^\d+\s*[).:-]\s*(.+)$/);
    if (pq && !op) { q = { p: pq[1].trim(), o: [], c: -1 }; qs.push(q); return; }
    if (op && q) { if (op[1]) q.c = q.o.length; q.o.push(op[3].trim()); return; }
    if (q && !q.o.length) { q.p += ' ' + l; return; }
    erros.push(`Linha ${n + 1} não entendida: “${l.slice(0, 40)}”`);
  });
  qs.forEach((x, i) => { if (x.o.length < 2) erros.push(`Questão ${i + 1}: precisa de ao menos 2 opções.`); if (x.c < 0) erros.push(`Questão ${i + 1}: marque a correta com * antes da letra.`); });
  return { qs, erros };
}
const quizTexto = qz => (qz && qz.qs || []).map((x, i) => `${i + 1}) ${x.p}\n` + x.o.map((o, j) => `${j === x.c ? '*' : ''}${'abcdefgh'[j]}) ${o}`).join('\n')).join('\n\n');
const QUIZ_AJUDA = `<p class="note">Escreva assim (a correta leva * antes da letra):<br><span class="code">1) Qual EPI é obrigatório?</span><br><span class="code">a) Boné</span><br><span class="code">*b) Capacete</span><br><span class="code">c) Nenhum</span></p>`;

function editPadrao(id) {
  const p = id ? T.pad.find(x => x.id === id) : null; if (id && !p) return;
  const v = k => esc(p ? p[k] : '');
  openModal(mtop(p ? 'Editar padrão ou checklist' : 'Novo padrão ou checklist') + `<div class="card">
    <label for="pe-tp">Tipo</label><select id="pe-tp"><option value="padrao">Padrão operacional (vai para quem está nas subáreas)</option><option value="checklist" ${p && p.tipo === 'checklist' ? 'selected' : ''}>Checklist / formulário (vai para quem você escolher)</option></select>
    <div class="grid2"><div><label for="pe-c">Código *</label><input id="pe-c" value="${v('codigo')}" placeholder="Ex.: PO-ACI-REF-012"></div><div><label for="pe-a">Área *</label><select id="pe-a"><option value="">Escolha…</option>${T.areas.map(a => `<option value="${esc(a.id)}" ${p && p.areaId === a.id ? 'selected' : ''}>${esc(a.nome)}</option>`).join('')}</select></div></div>
    <label for="pe-t">Título *</label><input id="pe-t" value="${v('titulo')}" placeholder="Ex.: Troca de válvula gaveta">
    <span class="lbl" style="margin-top:12px" id="pe-sl">Subáreas que precisam deste padrão *</span><div id="pe-subs" class="note">Escolha a área.</div>
    ${p ? '' : `<div class="grid2"><div><label for="pe-r">Revisão *</label><input id="pe-r" value="00"></div><div><label for="pe-rd">Data da revisão</label><input type="date" id="pe-rd" value="${todayStr()}"></div></div><label>PDF do padrão *</label>${fileInput('pe-f', 'application/pdf,image/*')}`}
    <label for="pe-m">Reciclagem (meses)</label><input id="pe-m" type="number" min="0" value="${p ? num(p.reciclMeses) || '' : ''}" placeholder="0 = só quando sair revisão nova"></div>
    <div class="card"><span class="lbl">Prova (opcional)</span>${QUIZ_AJUDA}<textarea id="pe-q" rows="8" placeholder="Deixe em branco para não ter prova">${esc(quizTexto(p && p.quiz))}</textarea>
    <div class="grid2"><div><label for="pe-qm">Nota mínima (%)</label><input id="pe-qm" type="number" min="1" max="100" value="${p && p.quiz ? num(p.quiz.min) : 70}"></div></div></div>
    <div class="actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn primary" id="pe-save">Salvar</button></div>`);
  const drawSubs = () => { const a = T.areas.find(x => x.id === $('#pe-a').value); $('#pe-subs').innerHTML = a ? ((a.subs || []).map(s => `<label style="display:flex;gap:10px;align-items:center;color:inherit;font-size:15px;margin:4px 0"><input type="checkbox" data-pes="${esc(s.id)}" ${p && (p.subIds || []).includes(s.id) ? 'checked' : ''}> ${esc(s.nome)}</label>`).join('') || 'A área não tem subáreas.') : 'Escolha a área.'; };
  $('#pe-a').onchange = drawSubs; drawSubs();
  const drawTipo = () => { const ck = $('#pe-tp').value === 'checklist'; $('#pe-sl').textContent = ck ? 'Subáreas (opcional: quem estiver nelas recebe; os outros você inclui com “+ Incluir pessoa”)' : 'Subáreas que precisam deste padrão *'; };
  $('#pe-tp').onchange = drawTipo; drawTipo();
  $('#pe-save').onclick = async () => {
    if (!guardWrite()) return;
    const d = { tipo: $('#pe-tp').value === 'checklist' ? 'checklist' : 'padrao', codigo: $('#pe-c').value.trim(), titulo: $('#pe-t').value.trim(), areaId: $('#pe-a').value, subIds: $$('#sheet [data-pes]').filter(c => c.checked).map(c => c.dataset.pes), reciclMeses: num($('#pe-m').value) };
    const qt = $('#pe-q').value.trim(); if (qt) { const r = parseQuiz(qt); if (r.erros.length) return toast(r.erros[0], 'bad'); d.quiz = { qs: r.qs, min: Math.min(100, Math.max(1, num($('#pe-qm').value) || 70)) }; } else d.quiz = null;
    if (!d.codigo || !d.titulo) return toast('Preencha código e título.', 'bad');
    if (d.tipo === 'padrao' && !d.areaId) return toast('Escolha a área do padrão.', 'bad');
    if (d.tipo === 'padrao' && !d.subIds.length) return toast('Marque ao menos uma subárea.', 'bad');
    if (T.pad.some(x => norm(x.codigo) === norm(d.codigo) && (!p || x.id !== p.id))) return toast('Já existe padrão com esse código.', 'bad');
    const file = $('#pe-f') && $('#pe-f').files[0];
    if (!p && !file) return toast('Anexe o PDF do padrão.', 'bad');
    const b = $('#pe-save'); b.disabled = true; b.textContent = file ? 'Enviando PDF…' : 'Salvando…';
    try {
      if (p) await db.doc('padroes/' + p.id).update(d);
      else { const arq = await salvarArquivo(file, 'padrao'); await db.collection('padroes').doc().set(Object.assign(d, { rev: $('#pe-r').value.trim() || '00', revData: $('#pe-rd').value || todayStr(), arquivoId: arq, arquivoNome: file.name, hist: [], inc: [], exc: [], ativo: true, criadoEm: new Date().toISOString(), por: S.uid || '' })); }
      closeModal(); toast('Padrão salvo.', 'ok');
    } catch (e) { handleErr(e); b.disabled = false; b.textContent = 'Salvar'; }
  };
}
function openPadrao(id) {
  const p = T.pad.find(x => x.id === id); if (!p) return;
  const r = padResumo(p); const grp = k => r.L.filter(x => x.s.st === k || (k === 'rev' && x.s.st === 'recicl'));
  const w = papelAtual() !== 'consulta';
  const linha = x => `<div class="ritem"><div class="main"><button class="link" data-ofunc="${esc(x.f.id)}" style="padding:0;text-align:left">${esc(x.f.nome)}</button><div class="note">${esc(x.f.funcao || '')}${x.s.r ? ` · rev. ${esc(x.s.r.rev)} em ${fmtD(str(x.s.r.data).slice(0, 10))} · ${({ lista: 'lista anexada', app: 'assinou no app', ead: 'portal do aluno' })[x.s.r.forma] || ''}${x.s.r.nota != null && x.s.r.nota !== '' ? ' · nota ' + num(x.s.r.nota) + '%' : ''}` : ''}</div></div>${x.s.r && x.s.r.arquivoId ? arqBtn(x.s.r.arquivoId, 'Lista') : ''}${w && x.s.st === 'pend' && !(p.inc || []).includes(x.f.id) ? `<button class="btn sm ghost" data-pexc="${esc(x.f.id)}" title="Esta pessoa não precisa deste padrão">Não se aplica</button>` : ''}${w && (p.inc || []).includes(x.f.id) ? `<button class="btn sm ghost" data-pinr="${esc(x.f.id)}">Remover</button>` : ''}</div>`;
  openModal(mtop(`<span class="code">${esc(p.codigo)}</span> ${esc(p.titulo)}`) + `<div class="card"><dl class="kv"><dt>Revisão</dt><dd><b>${esc(p.rev)}</b> de ${fmtD(p.revData)}</dd><dt>Área</dt><dd>${esc((T.areas.find(a => a.id === p.areaId) || {}).nome || '—')}</dd><dt>Subáreas</dt><dd>${esc((p.subIds || []).map(subNome).join(', '))}</dd>
    <dt>Reciclagem</dt><dd>${num(p.reciclMeses) ? 'a cada ' + num(p.reciclMeses) + ' meses' : 'quando sair revisão nova'}</dd><dt>Prova</dt><dd>${p.quiz && (p.quiz.qs || []).length ? `${p.quiz.qs.length} questões · mínimo ${num(p.quiz.min)}%` : 'sem prova'}</dd><dt>Situação</dt><dd>${r.ok}/${r.n} treinados na revisão atual</dd></dl>
    <div class="actions">${arqBtn(p.arquivoId, 'Abrir PDF (rev. ' + esc(p.rev) + ')')}${(p.hist || []).map(h => arqBtn(h.arquivoId, 'Rev. ' + esc(h.rev))).join('')}</div></div>
    ${w ? `<div class="actions" style="margin-top:0"><button class="btn primary" id="pp-links" type="button">Enviar para assinar (${r.ok}/${r.n} assinaram)</button><button class="btn accent" id="pp-app" type="button">Assinar no app</button><button class="btn ghost" id="pp-lista" type="button">Lançar lista assinada</button></div>
    <div class="actions" style="margin-top:6px"><button class="btn ghost" id="pp-pdf" type="button">Lista de presença (PDF)</button><button class="btn ghost" id="pp-ficha" type="button">Ficha de presença para o treinamento</button><button class="btn ghost" id="pp-inc" type="button">+ Incluir pessoa</button><button class="btn ghost" id="pp-rev" type="button">Nova revisão</button><button class="btn ghost" id="pp-ed" type="button">Editar</button><button class="btn ghost" id="pp-exp" type="button">Exportar lista</button></div>` : `<div class="actions" style="margin-top:0"><button class="btn ghost" id="pp-pdf" type="button">Lista de presença (PDF)</button><button class="btn ghost" id="pp-exp" type="button">Exportar lista</button></div>`}
    <h3>Pendentes (${grp('pend').length})</h3><div class="card" style="padding:4px 12px">${grp('pend').map(linha).join('') || '<p class="note">Ninguém.</p>'}</div>
    <h3>Revisão desatualizada ou reciclagem vencida (${grp('rev').length})</h3><div class="card" style="padding:4px 12px">${grp('rev').map(linha).join('') || '<p class="note">Ninguém.</p>'}</div>
    <h3>Treinados na revisão ${esc(p.rev)} (${grp('ok').length})</h3><div class="card" style="padding:4px 12px">${grp('ok').map(linha).join('') || '<p class="note">Ninguém ainda.</p>'}</div>
    ${(p.exc || []).length ? `<p class="note">Não se aplica a: ${(p.exc || []).map(i => esc((funcDe(i) || {}).nome || '?')).join(', ')}${w ? ' · <button class="link" id="pp-exc0" type="button">desfazer</button>' : ''}</p>` : ''}
    ${w ? `<div class="actions"><button class="btn danger" id="pp-at" type="button">${p.ativo === false ? 'Reativar padrão' : 'Desativar padrão'}</button></div>` : ''}`);
  $('#pp-pdf').onclick = () => pdfListaPadrao(p);
  { const bx = $('#pp-exp'); if (bx) bx.onclick = () => exportPadroes([p]); }
  { const bl = $('#pp-links'); if (bl) bl.onclick = () => openLinksPadrao(p.id); }
  { const fb = $('#pp-ficha'); if (fb) fb.onclick = () => fichaPresenca({ padrao: p, pend: grp('pend').concat(grp('rev')).map(x => x.f) }); }
  if (!w) return;
  $('#pp-ed').onclick = () => editPadrao(p.id);
  $('#pp-rev').onclick = () => novaRevisao(p);
  $('#pp-lista').onclick = () => lancarLista(p);
  $('#pp-app').onclick = () => assinarNoApp(p);
  $('#pp-inc').onclick = () => selFuncs('Incluir no padrão ' + p.codigo, [], async ids => { if (!guardWrite()) return; try { await db.doc('padroes/' + p.id).update({ inc: [...new Set((p.inc || []).concat(ids))], exc: (p.exc || []).filter(i => !ids.includes(i)) }); toast('Incluído(s).', 'ok'); setTimeout(() => openPadrao(p.id), 300); } catch (e) { handleErr(e); } }, { ok: 'Incluir', lista: funcAtivos().filter(f => !precisa(p, f)) });
  const pe = async (campo, val) => { if (!guardWrite()) return; try { await db.doc('padroes/' + p.id).update({ [campo]: val }); setTimeout(() => openPadrao(p.id), 250); } catch (e) { handleErr(e); } };
  $$('#sheet [data-pexc]').forEach(b => b.onclick = () => pe('exc', [...new Set((p.exc || []).concat(b.dataset.pexc))]));
  $$('#sheet [data-pinr]').forEach(b => b.onclick = () => pe('inc', (p.inc || []).filter(i => i !== b.dataset.pinr)));
  const e0 = $('#pp-exc0'); if (e0) e0.onclick = () => pe('exc', []);
  let armed = false; $('#pp-at').onclick = () => { if (p.ativo !== false && !armed) { armed = true; $('#pp-at').textContent = 'Toque de novo para desativar'; return; } pe('ativo', p.ativo === false); };
}
/* ---------- enviar padrões para assinar pelo portal do aluno (igual aos links das turmas de NR) ----------
   Por padrão: um link por pessoa que precisa dele; o link abre o padrão direto (#p=). Pendentes de todos os padrões: um link por pessoa que abre o início do portal. */
const padNomeLink = p => `${str(p.codigo)} ${str(p.titulo)} (rev. ${str(p.rev)})`;
/* checklists FOR-SST da Documentação → padrões tipo 'checklist' (PDF vigente copiado para arquivos/, que o portal do aluno lê). Não cria vínculo com subárea: as pessoas entram por “+ Incluir pessoa”. */
async function importarChecklists() {
  if (!guardWrite()) return;
  let docs = []; try { docs = (await db.collection('docs').get()).docs.map(d => Object.assign({ id: d.id }, d.data())); } catch (e) { return toast('Sem acesso aos documentos da Documentação com este usuário.', 'bad'); }
  const ja = new Set(T.pad.map(p => norm(p.codigo)));
  const L = docs.filter(d => /^FOR-SST-\d+/i.test(str(d.codigo)) && d.status === 'vigente' && d.arquivo && d.arquivo.id && !ja.has(norm(d.codigo))).sort((a, b) => str(a.codigo).localeCompare(str(b.codigo), 'pt', { numeric: true }));
  if (!L.length) return toast('Nenhum checklist FOR-SST vigente novo na Documentação (os que já estão aqui ficam de fora).', 'ok');
  openModal(mtop('Trazer checklists da Documentação') + `<div class="card"><p style="margin:0">${L.length} checklist(s) vigente(s) ainda não estão em Padrões:</p><p class="note">${L.map(d => esc(d.codigo)).join(', ')}</p>
    <p class="note">Cada um vira um item “Checklist” com o PDF da revisão vigente. Depois abra cada checklist e use “+ Incluir pessoa” para escolher quem deve ler e assinar.</p></div>
    <div class="actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn primary" id="ic-go">Trazer ${L.length}</button></div>`);
  $('#ic-go').onclick = async () => { const b = $('#ic-go'); b.disabled = true; let ok = 0; const erros = [];
    for (const [i, d] of L.entries()) { b.textContent = `Copiando ${i + 1} de ${L.length}…`;
      try { const m = await db.doc('docfiles/' + d.arquivo.id).get(); if (!m.exists) throw 0; const md = m.data(); let b64 = '';
        for (let k = 0; k < num(md.partes || 1); k++) { const pp = await db.doc(`docfiles/${d.arquivo.id}/p/${k}`).get(); if (!pp.exists) throw 0; b64 += pp.data().d; }
        const partes = Math.max(1, Math.ceil(b64.length / PARTE)); const r = db.collection('arquivos').doc();
        for (let k = 0; k < partes; k++) await db.doc(`arquivos/${r.id}/p/${k}`).set({ i: k, d: b64.slice(k * PARTE, (k + 1) * PARTE) });
        await r.set({ nome: str(d.arquivo.nome) || d.codigo + '.pdf', tipo: d.arquivo.tipo || 'application/pdf', tam: Math.round(b64.length * 0.75), partes, ref: 'padrao', criadoEm: new Date().toISOString(), por: S.uid || '' });
        await db.collection('padroes').doc().set({ tipo: 'checklist', codigo: str(d.codigo), titulo: str(d.titulo), areaId: '', subIds: [], reciclMeses: 0, quiz: null, rev: str(d.rev || '00'), revData: str(d.dataRev || d.data || todayStr()).slice(0, 10), arquivoId: r.id, arquivoNome: str(d.arquivo.nome), docId: d.id, hist: [], inc: [], exc: [], ativo: true, criadoEm: new Date().toISOString(), por: S.uid || '' });
        ok++; } catch (e) { erros.push(d.codigo); } }
    closeModal(); toast(`${ok} checklist(s) trazido(s).` + (erros.length ? ` Falharam: ${erros.join(', ')}.` : ''), erros.length ? 'bad' : 'ok'); };
}
function openLinksPadrao(pid) {
  const p = T.pad.find(x => x.id === pid); if (!p) return;
  const itens = padResumo(p).L.map(x => ({ kind: 'p', rotulo: p.tipo === 'checklist' ? 'Checklist' : 'Padrão operacional', id: p.id + '_' + x.f.id, alvoId: p.id, funcionarioId: x.f.id, nome: x.f.nome, matricula: x.f.matricula, tipoNome: padNomeLink(p), prova: !!(p.quiz && (p.quiz.qs || []).length), inicio: '', termino: '', feito: x.s.st === 'ok',
    st: x.s.st === 'ok' ? `<span class="badge b-ok">Assinou ${fmtD(str(x.s.r.data).slice(0, 10))}</span>` : padBadge(x.s.st) })).sort((a, b) => Number(a.feito) - Number(b.feito) || str(a.nome).localeCompare(str(b.nome), 'pt'));
  return openLinksLista({ itens, reabrir: () => openLinksPadrao(pid), semLista: true, feitoTxt: 'assinaram a revisão ' + esc(p.rev), vazio: p.tipo === 'checklist' ? 'Ninguém escolhido para este checklist: use “+ Incluir pessoa”.' : 'Ninguém precisa deste padrão: confira as subáreas ou use “+ Incluir pessoa”.',
    texto: 'Cada pessoa abre o link no celular, lê ' + (p.tipo === 'checklist' ? 'o checklist' : 'o padrão') + (p.quiz && (p.quiz.qs || []).length ? ', faz a prova' : '') + ' e assina com o dedo. A assinatura entra sozinha nesta lista.' });
}
function openLinksPendentes() {
  const ativos = T.pad.filter(p => p.ativo !== false); const por = {};
  ativos.forEach(p => funcAtivos().filter(f => precisa(p, f)).forEach(f => { const st = padState(p, f.id).st; if (st !== 'ok') (por[f.id] = por[f.id] || { f, L: [] }).L.push(p); }));
  const itens = Object.values(por).map(x => ({ kind: 'g', id: 'g_' + x.f.id, alvoId: '', funcionarioId: x.f.id, nome: x.f.nome, matricula: x.f.matricula, tipoNome: x.L.length === 1 ? '1 padrão ou checklist' : x.L.length + ' padrões e checklists', inicio: '', termino: '', feito: false,
    st: `<span class="badge b-bad">${x.L.length} pendente(s)</span> <span class="note">${esc(x.L.map(p => p.codigo).join(', '))}</span>` })).sort((a, b) => str(a.nome).localeCompare(str(b.nome), 'pt'));
  return openLinksLista({ itens, titulo: 'Padrões operacionais pendentes', reabrir: () => openLinksPendentes(), semLista: true, feitoTxt: 'sem pendência', vazio: 'Ninguém com padrão pendente. 👍',
    texto: 'Lista de quem tem padrão para assinar. O link abre o portal do aluno, onde a pessoa vê todos os padrões que faltam, lê e assina cada um.' });
}
function exportPadroes(L) {
  const rows = [['Código', 'Padrão', 'Revisão', 'Funcionário', 'Matrícula', 'Função', 'Subáreas', 'Situação', 'Revisão assinada', 'Data da assinatura', 'Forma', 'Nota (%)']];
  const FORMA = { lista: 'Lista assinada', app: 'Assinou no app', ead: 'Portal do aluno' };
  L.slice().sort((a, b) => str(a.codigo).localeCompare(str(b.codigo), 'pt', { numeric: true })).forEach(p => padResumo(p).L.sort((a, b) => str(a.f.nome).localeCompare(str(b.f.nome), 'pt')).forEach(x => rows.push([p.codigo, p.titulo, p.rev, x.f.nome, x.f.matricula || '', x.f.funcao || '', subsDe(x.f).map(subNome).join('; '), PST[x.s.st][0], x.s.r ? x.s.r.rev : '', x.s.r ? fmtD(str(x.s.r.data).slice(0, 10)) : '', x.s.r ? FORMA[x.s.r.forma] || '' : '', x.s.r && x.s.r.nota != null && x.s.r.nota !== '' ? num(x.s.r.nota) : ''])));
  if (rows.length === 1) return toast('Nenhuma pessoa precisa desses padrões ainda: confira as subáreas.', 'bad');
  saveCSV((L.length === 1 ? 'padrao_' + norm(L[0].codigo).replace(/[^a-z0-9]+/g, '_') : 'padroes_situacao') + '_' + todayStr() + '.csv', rows, { filtros: L.length === 1 ? padNomeLink(L[0]) : 'Todos os padrões ativos' });
}
function novaRevisao(p) {
  openModal(mtop('Nova revisão · ' + esc(p.codigo)) + `<div class="card"><p class="note" style="margin-top:0">Quem assinou a revisão ${esc(p.rev)} passa a <b>Revisão desatualizada</b> e o padrão volta para a lista de pendências dessas pessoas.</p>
    <div class="grid2"><div><label for="nr-r">Nova revisão *</label><input id="nr-r" value="${esc(String(num(p.rev) + 1).padStart(2, '0'))}"></div><div><label for="nr-d">Data *</label><input type="date" id="nr-d" value="${todayStr()}"></div></div>
    <label>PDF da nova revisão *</label>${fileInput('nr-f', 'application/pdf,image/*')}</div>
    <div class="actions"><button class="btn ghost" id="nr-back" type="button">Voltar</button><button class="btn primary" id="nr-ok">Publicar revisão</button></div>`);
  $('#nr-back').onclick = () => openPadrao(p.id);
  $('#nr-ok').onclick = async () => {
    if (!guardWrite()) return; const rev = $('#nr-r').value.trim(), file = $('#nr-f').files[0];
    if (!rev || !file) return toast('Informe a revisão e anexe o PDF.', 'bad');
    if (str(rev) === str(p.rev)) return toast('A revisão nova precisa ser diferente da atual.', 'bad');
    const b = $('#nr-ok'); b.disabled = true; b.textContent = 'Enviando PDF…';
    try { const arq = await salvarArquivo(file, 'padrao'); await db.doc('padroes/' + p.id).update({ rev, revData: $('#nr-d').value || todayStr(), arquivoId: arq, arquivoNome: file.name, hist: (p.hist || []).concat([{ rev: p.rev, revData: p.revData, arquivoId: p.arquivoId }]) });
      toast('Revisão publicada.', 'ok'); setTimeout(() => openPadrao(p.id), 300); } catch (e) { handleErr(e); b.disabled = false; b.textContent = 'Publicar revisão'; }
  };
}
function lancarLista(p) {
  const r = padResumo(p); const pend = r.L.filter(x => x.s.st !== 'ok').map(x => x.f.id);
  selFuncs('Quem está na lista assinada', pend, ids => {
    if (!ids.length) return toast('Marque quem está na lista.', 'bad');
    openModal(mtop('Lista assinada · ' + esc(p.codigo)) + `<div class="card"><p style="margin-top:0">${ids.length} pessoa(s) · revisão <b>${esc(p.rev)}</b></p>
      <div class="grid2"><div><label for="ll-d">Data do treinamento *</label><input type="date" id="ll-d" value="${todayStr()}"></div><div><label for="ll-i">Instrutor / quem aplicou</label><input id="ll-i"></div></div>
      <label>Lista assinada escaneada (PDF ou foto) *</label>${fileInput('ll-f')}</div>
      <div class="actions"><button class="btn ghost" id="ll-back" type="button">Voltar</button><button class="btn primary" id="ll-ok">Salvar</button></div>`);
    $('#ll-back').onclick = () => openPadrao(p.id);
    $('#ll-ok').onclick = async () => {
      if (!guardWrite()) return; const file = $('#ll-f').files[0], data = $('#ll-d').value;
      if (!file || !data) return toast('Informe a data e anexe a lista.', 'bad');
      const b = $('#ll-ok'); b.disabled = true; b.textContent = 'Enviando lista…';
      try { const arq = await salvarArquivo(file, 'lista_padrao');
        for (const fid of ids) { const f = funcDe(fid) || {}; await db.collection('padrao_reg').doc().set({ padraoId: p.id, codigo: p.codigo, rev: p.rev, funcionarioId: fid, nome: str(f.nome), data, forma: 'lista', arquivoId: arq, instrutor: $('#ll-i').value.trim(), em: new Date().toISOString(), por: S.uid || '' }); await sleep(30); }
        toast(`${ids.length} registro(s) salvos.`, 'ok'); setTimeout(() => openPadrao(p.id), 300); } catch (e) { handleErr(e); b.disabled = false; b.textContent = 'Salvar'; }
    };
  }, { ok: 'Continuar' });
}
function assinarNoApp(p) {
  const r = padResumo(p); const pend = r.L.filter(x => x.s.st !== 'ok').map(x => x.f.id);
  selFuncs('Quem vai assinar agora', pend, ids => {
    if (!ids.length) return toast('Marque quem vai assinar.', 'bad');
    const fila = ids.map(funcDe).filter(Boolean); let i = 0; let instr = ''; let feitos = 0;
    const tela = () => {
      const f = fila[i];
      openModal(mtop(`Assinatura ${i + 1} de ${fila.length}`) + `<div class="card"><p style="margin:0 0 4px"><b style="font-size:18px">${esc(f.nome)}</b></p><p class="note" style="margin:0">${esc([f.matricula, f.funcao].filter(Boolean).join(' · '))}</p>
        ${i === 0 ? `<label for="sa-i">Instrutor / quem aplicou</label><input id="sa-i" value="${esc(instr)}">` : ''}
        <p class="termo" style="margin-top:12px">Declaro que recebi o treinamento do padrão operacional <b>${esc(p.codigo)} · ${esc(p.titulo)}</b>, revisão ${esc(p.rev)}, entendi o conteúdo e me comprometo a cumpri-lo.</p>
        <div class="padwrap"><canvas id="padP"></canvas><span class="padhint">Assine aqui com o dedo</span><button class="link" id="padP-clear" type="button">Limpar</button></div></div>
        <div class="actions"><button class="btn ghost" id="sa-skip" type="button">Pular</button><button class="btn primary" id="sa-ok">Confirmar assinatura</button></div>`);
      const pad = Pad($('#padP')); requestAnimationFrame(() => pad.resize()); $('#padP-clear').onclick = () => pad.clear();
      const prox = () => { i++; if (i < fila.length) tela(); else { closeModal(); toast(`${feitos} assinatura(s) registrada(s).`, 'ok'); setTimeout(() => openPadrao(p.id), 300); } };
      $('#sa-skip').onclick = prox;
      $('#sa-ok').onclick = async () => {
        if (!guardWrite()) return; if ($('#sa-i')) instr = $('#sa-i').value.trim();
        if (pad.isEmpty()) return toast('Falta a assinatura.', 'bad');
        const b = $('#sa-ok'); b.disabled = true;
        try { await db.collection('padrao_reg').doc().set({ padraoId: p.id, codigo: p.codigo, rev: p.rev, funcionarioId: f.id, nome: str(f.nome), data: new Date().toISOString(), forma: 'app', ass: pad.toData(), instrutor: instr, em: new Date().toISOString(), por: S.uid || '' }); feitos++; prox(); }
        catch (e) { handleErr(e); b.disabled = false; }
      };
    };
    tela();
  }, { ok: 'Começar assinaturas' });
}
/* Ficha de presença (treinamento de padrão, palestra, reunião, DDS…) no modelo FOR-SST-002, com número de verificação.
   O número e os dados ficam em listas_presenca/{numero}; depois a ficha assinada é lançada em "Lançar lista assinada". */
function fichaPresenca(o) {
  o = o || {}; const p = o.padrao; const hj = todayStr();
  const inp = 'style="width:100%"';
  openModal(mtop('Ficha de presença' + (p ? ' · ' + esc(p.codigo) : '')) + `<div class="card">
    <label>Tipo de evento</label><select id="fp-tipo" ${inp}>${['Treinamento', 'Palestra', 'Reunião', 'DDS', 'Outros'].map(t => `<option>${t}</option>`).join('')}</select>
    <label>Título</label><input id="fp-tit" ${inp} value="${esc(p ? `${p.codigo} rev. ${p.rev} – ${p.titulo}` : '')}">
    <div class="grid2"><div><label>Data</label><input type="date" id="fp-data" value="${hj}"></div><div><label>Carga horária (h)</label><input id="fp-ch" inputmode="decimal" value="${esc(p && num(p.cargaHoraria) ? num(p.cargaHoraria) : '')}"></div></div>
    <div class="grid2"><div><label>Início</label><input type="time" id="fp-hi" value="07:30"></div><div><label>Término</label><input type="time" id="fp-hf" value=""></div></div>
    <label>Local</label><input id="fp-loc" ${inp}>
    <label>Instrutor / responsável</label><input id="fp-ins" ${inp} value="${esc((window.__FB || {}).nome || '')}">
    <label>Conteúdo</label><textarea id="fp-cont" rows="3" ${inp}>${esc(p ? `Leitura e explicação do padrão operacional ${p.codigo} (revisão ${p.rev}): ${p.titulo}.` : '')}</textarea>
    ${o.pend && o.pend.length ? `<label class="chk"><input type="checkbox" id="fp-pend" checked> Já preencher com os ${o.pend.length} pendente(s) deste padrão</label>` : ''}
    <label>Linhas em branco a mais</label><input id="fp-extra" type="number" min="0" max="60" value="${o.pend && o.pend.length ? 5 : 20}">
    <div class="actions"><button class="btn ghost" data-close type="button">Cancelar</button><button class="btn primary" id="fp-ok" type="button">Gerar PDF</button></div></div>`);
  $('#fp-ok').onclick = async () => {
    const d = { tipo: $('#fp-tipo').value, titulo: $('#fp-tit').value.trim(), data: $('#fp-data').value, hi: $('#fp-hi').value, hf: $('#fp-hf').value, carga: $('#fp-ch').value.trim(), local: $('#fp-loc').value.trim(), instrutor: $('#fp-ins').value.trim(), conteudo: $('#fp-cont').value.trim(),
      padraoId: p ? p.id : '', rev: p ? str(p.rev) : '' };
    if (!d.titulo || !d.data) return toast('Informe o título e a data.', 'bad');
    const usaPend = $('#fp-pend') && $('#fp-pend').checked; const extra = Math.max(0, Math.min(60, +$('#fp-extra').value || 0));
    d.participantes = usaPend ? o.pend.slice().sort((a, b) => str(a.nome).localeCompare(str(b.nome), 'pt')).map(f => ({ fid: f.id, nome: str(f.nome), matricula: str(f.matricula), funcao: str(f.funcao) })) : [];
    const b = $('#fp-ok'); b.disabled = true; b.textContent = 'Gerando…';
    try {
      await loadPDF();
      const hash = await sha256Hex(JSON.stringify([d.tipo, d.titulo, d.data, d.hi, d.hf, d.carga, d.local, d.instrutor, d.conteudo, d.participantes.map(x => x.fid)]));
      const numero = 'LP-' + d.data.replace(/-/g, '') + '-' + hash.slice(0, 6).toUpperCase();
      try { if (db) await db.doc('listas_presenca/' + numero).set(Object.assign({}, d, { numero, hash, criadoEm: new Date().toISOString(), por: str((window.__FB || {}).nome) })); } catch (e) { /* sem permissão: gera mesmo assim */ }
      const P = PDFW(); const doc = P.doc;
      const mc = modeloCab('lista', '', '', d.tipo + (p ? ' de padrão operacional' : '')); P.ctlProx = mc.ctl || ''; P.header('FICHA DE PRESENÇA', mc.cod ? mc.sub : d.tipo, mc.cod);
      P.box([['Evento', d.tipo], ['Data', fmtD(d.data)], ['Título', d.titulo], ['Horário', (d.hi || '__:__') + ' às ' + (d.hf || '__:__')], ['Local', d.local || '—'], ['Carga horária', d.carga ? d.carga + ' h' : '—'], ['Instrutor', d.instrutor || '—'], ['Nº de verificação', numero]]);
      P.section(1, 'Conteúdo'); P.text(d.conteudo || '—', { size: 9 });
      P.text('Declaro que participei do evento acima, recebi as orientações sobre o conteúdo apresentado e me comprometo a cumpri-las.', { size: 8.5, color: [70, 76, 90] });
      P.section(2, 'Participantes');
      const cols = [['Nº', 9], ['Matrícula', 22], ['Nome completo', 66], ['Função', 33], ['Assinatura', 50]];
      const linhas = d.participantes.map(x => [x.matricula, x.nome, x.funcao]); for (let i = 0; i < extra; i++) linhas.push(['', '', '']);
      P.table(cols, linhas.map((r, i) => [String(i + 1)].concat(r).concat([''])), { size: 8.5, minH: 9, noZebra: true });
      P.sign([d.instrutor ? d.instrutor + ' · Instrutor' : 'Instrutor / responsável', 'Técnico de Segurança do Trabalho']);
      P.text(`Nº de verificação ${numero} · registrado no Portal PREVINE em ${fmtDT(new Date().toISOString())} · SHA-256 ${hash.slice(0, 32)}…`, { size: 7, color: [120, 126, 140] });
      P.footer(numero + ' · ' + d.titulo.slice(0, 60));
      await salvarPDF(P, 'ficha_presenca_' + numero + '.pdf', 1); closeModal(); toast('Ficha ' + numero + ' gerada. Depois de assinada, lance em "Lançar lista assinada".', 'ok');
    } catch (e) { handleErr(e); b.disabled = false; b.textContent = 'Gerar PDF'; }
  };
}
async function pdfListaPadrao(p) {
  toast('Gerando lista…'); try { await loadPDF(); } catch (_) { return toast('Sem conexão para gerar o PDF.', 'bad'); }
  const P = PDFW(); const regs = T.preg.filter(r => r.padraoId === p.id && str(r.rev) === str(p.rev)).sort((a, b) => str(a.nome).localeCompare(str(b.nome), 'pt'));
  const ult = {}; regs.forEach(r => { if (!ult[r.funcionarioId] || str(ult[r.funcionarioId].data) < str(r.data)) ult[r.funcionarioId] = r; });
  P.header('LISTA DE PRESENÇA', 'Padrão operacional');
  P.box([['Padrão', p.codigo], ['Revisão', p.rev + ' de ' + fmtD(p.revData)], ['Título', p.titulo], ['Subáreas', (p.subIds || []).map(x => subNome(x).replace('→', '-')).join(', ')]]);
  P.y += 2; const doc = P.doc; const L = P.L, W = P.W; const cols = [8, 70, 26, 24, 52];
  const hdr = () => { P.font(8, true); let x = L; ['#', 'Nome', 'Matrícula', 'Data', 'Assinatura / forma'].forEach((h, k) => { doc.text(h, x + 1, P.y + 4); x += cols[k]; }); P.y += 6; doc.setDrawColor(200); doc.line(L, P.y, L + W, P.y); };
  hdr();
  Object.values(ult).forEach((r, k) => {
    if (P.need(16)) hdr(); const f = funcDe(r.funcionarioId) || {}; let x = L; P.font(8.5);
    [String(k + 1), str(r.nome), str(f.matricula), fmtD(str(r.data).slice(0, 10))].forEach((t, j) => { doc.text(doc.splitTextToSize(t, cols[j] - 2)[0] || '', x + 1, P.y + 6); x += cols[j]; });
    if (r.ass && safeImg(r.ass)) { try { doc.addImage(r.ass, 'PNG', x + 1, P.y + 0.8, 36, 12.75); } catch (_) {} }
    else { P.font(8, false, [90, 96, 110]); doc.text(({ lista: 'Lista física anexada', ead: 'Portal do aluno' })[r.forma] || '', x + 1, P.y + 6); }
    P.y += 15; doc.setDrawColor(225); doc.line(L, P.y, L + W, P.y);
  });
  if (!Object.keys(ult).length) P.text('Ninguém treinado nesta revisão ainda.');
  P.footer(`${p.codigo} rev. ${p.rev} · gerado em ${fmtDT(new Date().toISOString())}`);
  salvarPDF(P, 'lista_' + norm(p.codigo).replace(/[^a-z0-9]+/g, '_') + '_rev' + norm(p.rev) + '.pdf', 1);
}

/* ================= cursos EaD ================= */
function matStatus(m, c) {
  const mods = (c && c.mods) || []; const okm = mods.filter(md => ((m.prog || {})[md.id] || {}).ok).length;
  const h = Math.round(num(m.tempo) / 360) / 10;
  if (m.certId) return `<span class="badge b-ok">Certificado emitido</span> · ${h}h de estudo`;
  if (m.concluidoEm) return c && c.pratica && !m.praticaOk ? `<span class="badge b-info">Teoria concluída · falta a prática</span> · ${h}h` : `<span class="badge b-ok">Concluído</span> · ${h}h`;
  const travado = mods.some(md => { const pr = (m.prog || {})[md.id] || {}; return !pr.ok && md.quiz && num(md.quiz.tent) && num(pr.tent) >= num(md.quiz.tent); });
  if (travado) return `<span class="badge b-bad">Reprovado: sem tentativas</span> · ${okm}/${mods.length} módulos`;
  return `${m.inicioEm ? `<span class="badge b-warn">Em andamento</span> · ${okm}/${mods.length} módulos · ${h}h` : '<span class="badge b-mut">Não começou</span>'}${m.prazo ? ' · prazo ' + fmtD(m.prazo) : ''}`;
}
function tCursos() {
  const L = T.cursos.slice().sort((a, b) => (a.ativo === false) - (b.ativo === false) || str(a.nome).localeCompare(str(b.nome), 'pt'));
  $('#cu-list').innerHTML = L.length ? L.map(c => { const M = T.mat.filter(m => m.cursoId === c.id); const con = M.filter(m => m.concluidoEm).length; const pr = M.filter(m => m.concluidoEm && c.pratica && !m.praticaOk).length;
    return `<button class="item" data-curso="${esc(c.id)}"><div class="main"><div class="t1">${esc(c.nome)}</div><div class="t2">${(c.mods || []).length} módulo(s) · ${num(c.cargaHoraria)}h${c.pratica ? ' · com prática presencial' : ''}${c.ativo === false ? ' · desativado' : ''}</div></div><div class="side"><span class="badge b-info">${M.length} liberado(s)</span><span class="note">${con} concluído(s)${pr ? ' · ' + pr + ' aguardando prática' : ''}</span></div></button>`; }).join('')
    : '<div class="empty">Nenhum curso. Toque em “+ Novo curso”: divida em módulos, anexe PDFs ou vídeos do YouTube e escreva a prova de cada módulo.</div>';
}
$('#cu-new').onclick = () => editCurso(null);
$('#cu-link').onclick = () => {
  openModal(mtop('Portal do aluno') + `<div class="card"><p style="margin-top:0">O funcionário entra por este link com a <b>matrícula</b> e a senha. O acesso é criado na ficha do funcionário (Cadastros → Funcionários → Portal do aluno).</p><p><span class="code">${esc(ALUNO_URL)}</span></p></div><div class="actions"><button class="btn primary" id="cl-cp">Copiar link</button></div>`);
  $('#cl-cp').onclick = () => navigator.clipboard.writeText(ALUNO_URL).then(() => toast('Link copiado.', 'ok'), () => toast('Não foi possível copiar.', 'bad'));
};
document.addEventListener('click', e => { const b = e.target.closest('[data-curso]'); if (b && b.dataset.curso) openCurso(b.dataset.curso); });

const ytId = u => { const m = str(u).match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/); return m ? m[1] : ''; };
let CU = null;
/* assinatura escaneada: recorta, deixa o fundo branco transparente e reduz */
async function assinaturaPng(file) {
  const url = await lerComoDataURL(file); const img = new Image(); await new Promise((r, j) => { img.onload = r; img.onerror = j; img.src = url; });
  const k = Math.min(1, 700 / img.width); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); const x = c.getContext('2d'); x.drawImage(img, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data; let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
  for (let i = 0; i < p.length; i += 4) { const l = 0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2]; if (l > 170) p[i + 3] = 0; else { p[i] = p[i + 1] = p[i + 2] = Math.min(l, 60); const q = i / 4, px = q % c.width, py = Math.floor(q / c.width); if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py; } }
  x.putImageData(d, 0, 0); if (x1 <= x0) throw new Error('vazia');
  const o = document.createElement('canvas'); o.width = x1 - x0 + 8; o.height = y1 - y0 + 8; o.getContext('2d').drawImage(c, x0 - 4, y0 - 4, o.width, o.height, 0, 0, o.width, o.height); return o.toDataURL('image/png');
}
function editCurso(id) {
  const c = id ? T.cursos.find(x => x.id === id) : null; if (id && !c) return;
  if (!S.tt.length) { toast('Cadastre os tipos de treinamento primeiro: o curso usa o tipo para emitir o certificado.', 'bad'); return; }
  CU = { c, mods: c ? JSON.parse(JSON.stringify(c.mods || [])) : [{ id: novoId(), titulo: 'Módulo 1', mats: [], quiz: null, quizTxt: '', min: 60, tent: 3 }], files: {} };
  CU.mods.forEach(m => { m.quizTxt = quizTexto(m.quiz); m.min = 60; m.tent = m.quiz ? num(m.quiz.tent) : 3; });
  const v = k => esc(c ? c[k] : '');
  openModal(mtop(c ? 'Editar curso' : 'Novo curso on-line') + `<div class="card">
    <label for="ce-n">Nome do curso *</label><input id="ce-n" value="${v('nome')}" placeholder="Ex.: NR-10 Básico (teoria EaD)">
    <label for="ce-t">Tipo de treinamento (vai no certificado) *</label><select id="ce-t"><option value="">Escolha…</option>${S.tt.slice().sort((a, b) => str(a.nome).localeCompare(str(b.nome), 'pt')).map(t => `<option value="${esc(t.id)}" ${c && c.tipoId === t.id ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}</select>
    <div class="grid3"><div><label for="ce-ch">Carga horária (h) *</label><input id="ce-ch" type="number" min="1" value="${c ? num(c.cargaHoraria) : ''}"></div><div><label for="ce-mh">Tempo mínimo de estudo (h)</label><input id="ce-mh" type="number" min="0" step="0.5" value="${c ? num(c.minHoras) : ''}" placeholder="0 = não exige"></div><div><label for="ce-pz">Prazo (dias)</label><input id="ce-pz" type="number" min="0" value="${c ? num(c.prazoDias) || '' : ''}" placeholder="opcional"></div></div>
    <label style="display:flex;gap:8px;align-items:center;color:inherit;font-size:15px;margin-top:12px"><input type="checkbox" id="ce-pr" ${c && c.pratica ? 'checked' : ''}> Tem parte prática presencial (o certificado só sai depois que ela for marcada)</label>
    <label style="display:flex;gap:8px;align-items:center;color:inherit;font-size:15px;margin-top:12px"><input type="checkbox" id="ce-alt" ${c && c.instrPadrao === false ? 'checked' : ''}> Alterar instrutor / responsável técnico deste curso</label><p class="note" id="ce-padr" style="margin:2px 0 0">Se não marcar, o certificado sai com o padrão da empresa: ${esc((S.emp || {}).instrutorNome || '(preencha em Cadastros → Empresa)')}${(S.emp || {}).instrutorQualif ? ' · ' + esc(S.emp.instrutorQualif) : ''}, e TST ${esc((S.emp || {}).tstNome || '—')}.</p>
    <div id="ce-altbox" ${c && c.instrPadrao === false ? '' : 'style="display:none"'}>
    <div class="grid2"><div><label for="ce-in">Instrutor / responsável técnico *</label><input id="ce-in" value="${v('instrutor')}"></div><div><label for="ce-iq">Qualificação *</label><input id="ce-iq" value="${v('instrutorQualif')}" placeholder="Ex.: Eng. Eletricista · CREA 000000"></div></div>
    <label>Assinatura do instrutor (sai sozinha nos certificados)</label><div style="display:flex;gap:10px;align-items:center"><div id="ce-sigv" style="width:180px;height:60px;border:1px dashed #ccd;border-radius:8px;display:grid;place-items:center;background:#fff">${c && ((S.cursoSig || {})[c.id] || c.instrutorAssin) ? `<img src="${(S.cursoSig || {})[c.id] || c.instrutorAssin}" style="max-width:170px;max-height:54px">` : '<span class="note">sem imagem</span>'}</div><input type="file" id="ce-sig" accept="image/*" style="padding:8px;flex:1"></div>
    <p class="note" style="margin-top:2px">Foto da assinatura em papel branco, bem recortada. O fundo branco fica transparente.</p></div>
    <label for="ce-d">Descrição para o aluno</label><textarea id="ce-d" rows="2">${v('descricao')}</textarea></div>
    <div id="ce-mods"></div><button class="btn ghost" id="ce-addm" type="button" style="width:100%">+ Módulo</button>
    <div class="actions">${c ? `<button class="btn danger" id="ce-at" type="button">${c.ativo === false ? 'Reativar' : 'Desativar'}</button>` : ''}<button class="btn ghost" data-close>Cancelar</button><button class="btn primary" id="ce-save">Salvar curso</button></div>`);
  $('#ce-t').onchange = () => { const t = S.tt.find(x => x.id === $('#ce-t').value); if (t && !$('#ce-ch').value) $('#ce-ch').value = num(t.cargaHoraria); if (t && !$('#ce-n').value) $('#ce-n').value = t.nome; };
  const draw = () => {
    $('#ce-mods').innerHTML = CU.mods.map((m, i) => `<div class="card" data-cm="${i}"><div class="head" style="margin:0 0 6px"><span class="lbl" style="margin:0;margin-right:auto">Módulo ${i + 1}</span>${i > 0 ? `<button class="btn sm ghost" data-cmup="${i}" type="button">↑</button>` : ''}${CU.mods.length > 1 ? `<button class="btn sm danger" data-cmdel="${i}" type="button">Remover</button>` : ''}</div>
      <label>Título do módulo *</label><input data-cmt="${i}" value="${esc(m.titulo)}">
      <span class="lbl" style="margin-top:12px">Materiais (o aluno precisa ver todos)</span>
      ${(m.mats || []).map((x, j) => `<div class="erow"><div class="ehead"><div class="main"><b>${esc(x.titulo || '(sem título)')}</b><div class="note">${({ pdf: 'PDF', video: 'Vídeo (YouTube)', texto: 'Texto', link: 'Link' })[x.tipo]}${x.tipo === 'pdf' ? (x.arquivoId ? ' · anexado' : CU.files[x.id] ? ' · ' + esc(CU.files[x.id].name) + ' (será enviado)' : ' · <b style="color:var(--bad)">falta o arquivo</b>') : ''} · mínimo ${num(x.minMin) || 0} min</div></div><button class="x" type="button" data-cmxd="${i}|${j}" aria-label="Remover">×</button></div>
        <div class="grid2"><div><label>Título</label><input data-cmxt="${i}|${j}" value="${esc(x.titulo)}"></div><div><label>Tempo mínimo (min)</label><input type="number" min="0" data-cmxm="${i}|${j}" value="${num(x.minMin) || ''}"></div></div>
        ${x.tipo === 'video' || x.tipo === 'link' ? `<label>${x.tipo === 'video' ? 'Link do YouTube' : 'Endereço (https://…)'}</label><input data-cmxu="${i}|${j}" value="${esc(x.url)}" placeholder="https://…">${x.tipo === 'video' && x.url && !ytId(x.url) ? '<p class="note" style="color:var(--bad)">Não reconheci o link do YouTube.</p>' : ''}` : ''}
        ${x.tipo === 'texto' ? `<label>Texto</label><textarea rows="5" data-cmxx="${i}|${j}">${esc(x.texto)}</textarea>` : ''}
        ${x.tipo === 'pdf' ? `<label>${x.arquivoId ? 'Trocar o PDF' : 'Arquivo PDF'}</label><input type="file" accept="application/pdf" data-cmxf="${i}|${j}" style="padding:8px">${x.arquivoId ? ' ' + arqBtn(x.arquivoId, 'Abrir atual') : ''}` : ''}</div>`).join('')}
      <div class="actions" style="margin-top:8px"><button class="btn sm ghost" data-cmadd="${i}|pdf" type="button">+ PDF</button><button class="btn sm ghost" data-cmadd="${i}|video" type="button">+ Vídeo</button><button class="btn sm ghost" data-cmadd="${i}|texto" type="button">+ Texto</button><button class="btn sm ghost" data-cmadd="${i}|link" type="button">+ Link</button></div>
      <span class="lbl" style="margin-top:14px">Prova do módulo</span>${i === 0 ? QUIZ_AJUDA : ''}<textarea rows="6" data-cmq="${i}" placeholder="Em branco = módulo sem prova">${esc(m.quizTxt)}</textarea>
      <div class="grid2"><div><label>Nota mínima (%)</label><input type="number" min="1" max="100" data-cmqm="${i}" value="60" disabled title="Padrão da empresa: 60%"></div><div><label>Tentativas</label><input type="number" min="1" data-cmqt="${i}" value="${num(m.tent) || 3}"></div></div></div>`).join('');
  };
  draw();
  const ij = s => s.split('|').map(Number);
  const box = $('#ce-mods');
  box.addEventListener('input', e => { const t = e.target, d = t.dataset;
    if (d.cmt != null) CU.mods[+d.cmt].titulo = t.value;
    if (d.cmq != null) CU.mods[+d.cmq].quizTxt = t.value; if (d.cmqm != null) CU.mods[+d.cmqm].min = num(t.value); if (d.cmqt != null) CU.mods[+d.cmqt].tent = num(t.value);
    if (d.cmxt) { const [i, j] = ij(d.cmxt); CU.mods[i].mats[j].titulo = t.value; } if (d.cmxm) { const [i, j] = ij(d.cmxm); CU.mods[i].mats[j].minMin = num(t.value); }
    if (d.cmxu) { const [i, j] = ij(d.cmxu); CU.mods[i].mats[j].url = t.value.trim(); } if (d.cmxx) { const [i, j] = ij(d.cmxx); CU.mods[i].mats[j].texto = t.value; } });
  box.addEventListener('change', e => { const d = e.target.dataset; if (d.cmxf) { const [i, j] = ij(d.cmxf); const f = e.target.files[0]; const x = CU.mods[i].mats[j]; if (f) { CU.files[x.id] = f; if (!x.titulo) x.titulo = f.name.replace(/\.pdf$/i, ''); } draw(); } if (d.cmxu) draw(); });
  box.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.cmadd) { const [i, tp] = d.cmadd.split('|'); CU.mods[+i].mats.push({ id: novoId(), tipo: tp, titulo: '', minMin: tp === 'video' ? 0 : 5 }); draw(); }
    if (d.cmxd) { const [i, j] = ij(d.cmxd); CU.mods[i].mats.splice(j, 1); draw(); }
    if (d.cmdel != null) { CU.mods.splice(+d.cmdel, 1); draw(); }
    if (d.cmup != null) { const i = +d.cmup; [CU.mods[i - 1], CU.mods[i]] = [CU.mods[i], CU.mods[i - 1]]; draw(); } });
  $('#ce-addm').onclick = () => { CU.mods.push({ id: novoId(), titulo: 'Módulo ' + (CU.mods.length + 1), mats: [], quiz: null, quizTxt: '', min: 60, tent: 3 }); draw(); };
  const at = $('#ce-at'); if (at) at.onclick = async () => { if (!guardWrite()) return; try { await db.doc('cursos/' + c.id).update({ ativo: c.ativo === false }); closeModal(); toast('Feito.', 'ok'); } catch (e) { handleErr(e); } };
  $('#ce-alt').onchange = ev => { $('#ce-altbox').style.display = ev.target.checked ? '' : 'none'; $('#ce-padr').style.display = ev.target.checked ? 'none' : ''; }; if ($('#ce-alt').checked) $('#ce-padr').style.display = 'none';
  $('#ce-sig').onchange = async () => { const f = $('#ce-sig').files[0]; if (!f) return; try { CU.sig = await assinaturaPng(f); $('#ce-sigv').innerHTML = `<img src="${CU.sig}" style="max-width:170px;max-height:54px">`; } catch (e) { toast('Não foi possível ler a imagem.', 'bad'); } };
  $('#ce-save').onclick = async () => {
    if (!guardWrite()) return;
    const sigCurso = CU.sig !== undefined ? CU.sig : str((c && (S.cursoSig || {})[c.id]) || (c && c.instrutorAssin)); const d = { instrutorAssin: '', nome: $('#ce-n').value.trim(), tipoId: $('#ce-t').value, cargaHoraria: num($('#ce-ch').value), minHoras: num($('#ce-mh').value), prazoDias: num($('#ce-pz').value), pratica: $('#ce-pr').checked, instrutor: $('#ce-in').value.trim(), instrutorQualif: $('#ce-iq').value.trim(), descricao: $('#ce-d').value.trim() };
    if (!d.nome || !d.tipoId || !d.cargaHoraria) return toast('Preencha nome, tipo de treinamento e carga horária.', 'bad');
    d.instrPadrao = !$('#ce-alt').checked;
    if (!d.instrPadrao && (!d.instrutor || !d.instrutorQualif)) return toast('Informe o instrutor/responsável técnico e a qualificação (vão no certificado).', 'bad');
    if (d.instrPadrao && !str((S.emp || {}).instrutorNome)) return toast('Preencha o instrutor padrão em Cadastros → Empresa, ou marque "Alterar instrutor".', 'bad');
    for (const [i, m] of CU.mods.entries()) {
      if (!str(m.titulo).trim()) return toast(`Módulo ${i + 1}: falta o título.`, 'bad');
      if (!(m.mats || []).length) return toast(`Módulo ${i + 1}: adicione ao menos um material.`, 'bad');
      for (const x of m.mats) { if (!str(x.titulo).trim()) return toast(`Módulo ${i + 1}: dê um título a cada material.`, 'bad'); if (x.tipo === 'pdf' && !x.arquivoId && !CU.files[x.id]) return toast(`Módulo ${i + 1}: escolha o arquivo do PDF “${x.titulo}”.`, 'bad'); if (x.tipo === 'video' && !ytId(x.url)) return toast(`Módulo ${i + 1}: link do YouTube inválido em “${x.titulo}”.`, 'bad'); if (x.tipo === 'link' && !/^https:\/\//.test(str(x.url))) return toast(`Módulo ${i + 1}: o link precisa começar com https://`, 'bad'); }
      if (str(m.quizTxt).trim()) { const r = parseQuiz(m.quizTxt); if (r.erros.length) return toast(`Módulo ${i + 1}: ${r.erros[0]}`, 'bad'); }
    }
    const b = $('#ce-save'); b.disabled = true;
    try {
      const nf = Object.keys(CU.files).length; let k = 0;
      for (const m of CU.mods) for (const x of m.mats) if (x.tipo === 'pdf' && CU.files[x.id]) { k++; b.textContent = `Enviando PDF ${k} de ${nf}…`; x.arquivoId = await salvarArquivo(CU.files[x.id], 'curso'); delete CU.files[x.id]; }
      b.textContent = 'Salvando…';
      d.mods = CU.mods.map(m => { const r = str(m.quizTxt).trim() ? parseQuiz(m.quizTxt) : null; return { id: m.id, titulo: str(m.titulo).trim(), mats: m.mats.map(x => ({ id: x.id, tipo: x.tipo, titulo: str(x.titulo).trim(), minMin: num(x.minMin), url: str(x.url), texto: str(x.texto), arquivoId: str(x.arquivoId) })), quiz: r ? { qs: r.qs, min: Math.min(100, Math.max(1, num(m.min) || 70)), tent: Math.max(1, num(m.tent) || 3) } : null }; });
      let cid = c && c.id; if (c) await db.doc('cursos/' + c.id).update(d); else { const ref = db.collection('cursos').doc(); cid = ref.id; await ref.set(Object.assign(d, { ativo: true, criadoEm: new Date().toISOString(), por: S.uid || '' })); }
      await db.doc('cursos_priv/' + cid).set({ instrutorAssin: sigCurso });
      closeModal(); toast('Curso salvo.', 'ok');
    } catch (e) { handleErr(e); b.disabled = false; b.textContent = 'Salvar curso'; }
  };
}
function openCurso(id) {
  const c = T.cursos.find(x => x.id === id); if (!c) return;
  const M = T.mat.filter(m => m.cursoId === c.id).sort((a, b) => str(a.nome).localeCompare(str(b.nome), 'pt'));
  const w = papelAtual() !== 'consulta'; const t = S.tt.find(x => x.id === c.tipoId);
  const notas = m => (c.mods || []).map(md => { const pr = (m.prog || {})[md.id] || {}; return pr.nota != null ? num(pr.nota) + '%' : '—'; }).join(' · ');
  openModal(mtop(esc(c.nome)) + `<div class="card"><dl class="kv"><dt>Certificado</dt><dd>${esc(t ? t.nome : 'tipo removido!')}</dd><dt>Carga horária</dt><dd>${num(c.cargaHoraria)}h${num(c.minHoras) ? ` · exige ${num(c.minHoras)}h de estudo registradas` : ''}</dd><dt>Prática</dt><dd>${c.pratica ? 'presencial, marcada aqui' : 'não tem'}</dd><dt>Instrutor / RT</dt><dd>${esc(c.instrutor)} · ${esc(c.instrutorQualif)}</dd>
    <dt>Módulos</dt><dd>${(c.mods || []).map((m, i) => `${i + 1}. ${esc(m.titulo)} <span class="note">(${(m.mats || []).length} materiais${m.quiz ? `, prova ${m.quiz.qs.length} questões, mín. 60%` : ''})</span>`).join('<br>')}</dd></dl>
    ${w ? `<div class="actions"><button class="btn ghost" id="co-ed" type="button">Editar curso</button><button class="btn accent" id="co-lib" type="button">Liberar para funcionários</button>${M.some(m => !m.certId) ? `<button class="btn ghost" id="co-links" type="button">Links dos alunos (${M.filter(m => !m.certId).length} em andamento)</button>` : ''}</div>` : ''}</div>
    <h3>Alunos (${M.length})</h3><div class="card" style="padding:4px 12px">${M.length ? M.map(m => `<div class="ritem" style="flex-wrap:wrap"><div class="main"><button class="link" data-ofunc="${esc(m.funcionarioId)}" style="padding:0;text-align:left">${esc(m.nome)}</button><div class="note">${matStatus(m, c)}</div><div class="note">Notas: ${notas(m)}${alunoDe(m.funcionarioId) ? '' : ' · <b style="color:var(--bad)">sem acesso ao portal</b>'}</div></div>
      ${w ? `${m.concluidoEm && c.pratica && !m.praticaOk ? `<button class="btn sm primary" data-mpr="${esc(m.id)}">Prática feita</button>` : ''}${(c.mods || []).some(md => { const pr = (m.prog || {})[md.id] || {}; return !pr.ok && num(pr.tent) > 0; }) ? `<button class="btn sm ghost" data-mrt="${esc(m.id)}">Nova tentativa</button>` : ''}${m.certId ? `<button class="btn sm ghost" data-trein="${esc(m.certId)}">Certificado</button>` : ''}${!m.inicioEm ? `<button class="btn sm danger" data-mrm="${esc(m.id)}">Remover</button>` : ''}` : ''}</div>`).join('') : '<p class="note">Ninguém liberado ainda.</p>'}</div>`);
  if (!w) return;
  $('#co-ed').onclick = () => editCurso(c.id);
  if ($('#co-links')) $('#co-links').onclick = () => { const ab = () => openLinksLista({ chave: '', itens: T.mat.filter(m => m.cursoId === c.id && !m.certId).map(itemDeMat).sort((a, b) => str(a.nome).localeCompare(str(b.nome), 'pt')), ead: true, reabrir: () => ab() }); ab(); };
  $('#co-lib').onclick = () => selFuncs('Liberar “' + c.nome + '”', [], ids => liberarPara(c, ids), { ok: 'Liberar', lista: funcAtivos().filter(f => !M.some(m => m.funcionarioId === f.id)), info: f => alunoDe(f.id) ? '' : '· <b>sem acesso ao portal</b>' });
  $$('#sheet [data-mpr]').forEach(b => b.onclick = async () => { if (!guardWrite()) return; try { await db.doc('matriculas/' + b.dataset.mpr).update({ praticaOk: true, praticaEm: todayStr(), praticaPor: S.uid || '', praticaNome: euNome() }); toast('Prática registrada. O certificado é gerado em seguida.', 'ok'); setTimeout(() => openCurso(c.id), 600); } catch (e) { handleErr(e); } });
  $$('#sheet [data-mrt]').forEach(b => b.onclick = async () => { if (!guardWrite()) return; const m = M.find(x => x.id === b.dataset.mrt); const prog = JSON.parse(JSON.stringify(m.prog || {})); Object.values(prog).forEach(p => { if (!p.ok) p.tent = 0; });
    try { await db.doc('matriculas/' + m.id).update({ prog }); toast('Tentativas liberadas.', 'ok'); setTimeout(() => openCurso(c.id), 400); } catch (e) { handleErr(e); } });
  $$('#sheet [data-mrm]').forEach(b => { let armed = false; b.onclick = async () => { if (!armed) { armed = true; b.textContent = 'Confirmar'; return; } if (!guardWrite()) return; try { await db.doc('matriculas/' + b.dataset.mrm).delete(); setTimeout(() => openCurso(c.id), 300); } catch (e) { handleErr(e); } }; });
}
async function liberarPara(c, ids) {
  if (!guardWrite()) return; if (!ids.length) return toast('Escolha ao menos um funcionário.', 'bad');
  const ja = new Set(T.mat.filter(m => m.cursoId === c.id).map(m => m.funcionarioId)); const novos = ids.filter(i => !ja.has(i));
  try { for (const fid of novos) { const f = funcDe(fid) || {}; await db.doc('matriculas/' + c.id + '_' + fid).set({ cursoId: c.id, funcionarioId: fid, nome: str(f.nome), matricula: str(f.matricula), liberadoEm: todayStr(), prazo: num(c.prazoDias) ? addDays(num(c.prazoDias)) : '', prog: {}, tempo: 0, por: S.uid || '' }); await sleep(30); }
    const sem = novos.filter(i => !alunoDe(i)).length;
    toast(`${novos.length} liberado(s).${sem ? ` ${sem} ainda sem acesso ao portal: crie na ficha do funcionário.` : ''}`, sem ? 'bad' : 'ok'); setTimeout(() => openCurso(c.id), 400);
  } catch (e) { handleErr(e); }
}
/* certificado do EaD: quando a teoria (e a prática, se houver) termina, vira um registro de treinamento com certificado */
const tCertFeito = new Set();
async function tAutoCert() {
  if (!db || !podeT('rh', 'tst', 'instrutor') || S.canWrite === false || !T.ready.mat || !T.ready.cursos || !S.ready.func) return;
  /* o aluno assinou o certificado depois que ele foi gerado: leva a assinatura para o registro */
  for (const m of T.mat) { if (!m.certId || !m.assinCert || tCertFeito.has('as' + m.id)) continue; const r = S.tr.find(x => x.id === m.certId); if (!r || (r.assinAluno && r.assinAluno.em === m.assinCert.em)) continue;
    tCertFeito.add('as' + m.id); db.doc('treinamentos/' + m.certId).update({ assinAluno: m.assinCert }).catch(e => console.warn('assin cert', e)); }
  for (const m of T.mat) {
    const c = T.cursos.find(x => x.id === m.cursoId); if (!c || m.certId || !m.concluidoEm || (c.pratica && !m.praticaOk) || tCertFeito.has(m.id)) continue;
    const t = S.tt.find(x => x.id === c.tipoId); const f = funcDe(m.funcionarioId); if (!t || !f) continue;
    tCertFeito.add(m.id);
    const termino = str(m.terminoCert || m.praticaEm || m.concluidoEm).slice(0, 10), inicio = str(m.inicioCert || m.inicioEm || m.liberadoEm || termino).slice(0, 10); const id = 'ead_' + m.id; const e = S.emp || {}; const pad = c.instrPadrao !== false && !!str(e.instrutorNome);
    try {
      await db.doc('treinamentos/' + id).set({ turma: 'EAD-' + c.id.slice(0, 6).toUpperCase(), origem: 'ead', cursoId: c.id, funcionarioId: f.id, nome: str(f.nome).trim(), matricula: str(f.matricula), cpf: str(f.cpf), funcao: str(f.funcao), tipoId: t.id, tipoNome: str(t.nome), norma: str(t.norma), cargaHoraria: num(c.cargaHoraria), conteudo: str(t.conteudo),
        inicio, termino, validade: addMonths(termino, num(t.validadeMeses)), local: 'Portal do Aluno' + (c.pratica ? ' + prática presencial' : ''), instrutor: pad ? str(e.instrutorNome) : str(c.instrutor), instrutorQualif: pad ? str(e.instrutorQualif) : str(c.instrutorQualif), rt: pad ? str(e.instrutorNome) : str(c.instrutor), rtQualif: pad ? str(e.instrutorQualif) : str(c.instrutorQualif), tst: str(e.tstNome), tstRegistro: str(e.tstRegistro),
        codigo: 'E' + termino.replace(/-/g, '').slice(2) + '-' + m.id.slice(-6).toUpperCase(), criadoEm: new Date().toISOString(), por: S.uid || '',
        assinAluno: m.assinCert || null });
      await db.doc('matriculas/' + m.id).update({ certId: id });
    } catch (er) { console.warn('cert ead', er); }
  }
}


/* ================= Take Care / Safety: nível por funcionário ================= */
const NV = { tc: { id: 'takecare', nome: 'Take Care', max: 3 }, sf: { id: 'safety', nome: 'Safety', max: 3 } };
const NVF = { q: '', ch: 'todos' };
function nvDe(fid, k) {
  const L = S.tr.filter(r => r.funcionarioId === fid && r.tipoId === NV[k].id && !r.desconsiderar);
  const com = L.filter(r => +r.nivel > 0).sort((a, b) => (+b.nivel - +a.nivel) || str(b.termino).localeCompare(str(a.termino)));
  return { max: com.length ? +com[0].nivel : 0, data: com.length ? com[0].termino : '', semNivel: L.filter(r => !(+r.nivel > 0)), todos: L };
}
/* pendência de certificado: cada nível concluído sem certificado. Planilha de controle e folha de ponto ligadas ao registro não valem como certificado. */
function nvCert(r) {
  if (r.arquivoId) return true;
  const a = r.arquivoDrive || {};
  return !!a.id && !/\.(xlsx?|xlsm|csv)$/i.test(str(a.nome).trim()) && !/\/ PONTO( |$)/.test(str(a.caminho));
}
function nvNiveis(todos) {
  const M = {}; todos.filter(r => +r.nivel > 0).forEach(r => (M[+r.nivel] = M[+r.nivel] || []).push(r));
  return Object.keys(M).map(Number).sort((a, b) => a - b).map(n => { const c = M[n].find(nvCert); return { n, ok: !!c, r: c || M[n].find(r => r.termino) || M[n][0] }; });
}
function nvSemCert() {
  const c = {}, pes = new Set(); let n = 0;
  nvDados().forEach(d => ['tc', 'sf'].forEach(k => nvNiveis(d[k].todos).filter(x => !x.ok).forEach(x => { n++; pes.add(d.f.id); const t = NV[k].nome + ' ' + x.n; c[t] = (c[t] || 0) + 1; })));
  return { n, p: pes.size, txt: Object.keys(c).sort((a, b) => (/^Safety/.test(a) - /^Safety/.test(b)) || a.localeCompare(b)).map(t => t + ': ' + c[t]).join(' · ') };
}
function nvVerCert(r) {
  if (r.arquivoId) return abrirArquivo(r.arquivoId);
  window.open('https://drive.google.com/file/d/' + encodeURIComponent(r.arquivoDrive.id) + '/view', '_blank', 'noopener');
}
function nvAnexar(r) {
  if (!guardWrite()) return;
  openModal(mtop('Anexar certificado') + `<div class="card"><b>${esc(r.nome)}</b><div class="note">${esc(NV[r.tipoId === 'takecare' ? 'tc' : 'sf'].nome + ' ' + r.nivel)} · ${r.termino ? 'concluído em ' + fmtD(r.termino) : 'sem data'}${r.fonte ? '<br>Origem: ' + esc(r.fonte) : ''}</div>
    <label>Certificado (PDF ou foto)</label>${fileInput('nvc-a')}
    <div class="row" style="margin-top:12px"><button class="btn primary" id="nvc-ok" type="button">Salvar</button></div></div>`);
  $('#nvc-ok').onclick = async () => { const fl = $('#nvc-a').files && $('#nvc-a').files[0]; if (!fl) return toast('Escolha o arquivo do certificado.', 'bad');
    if (!/^(application\/pdf|image\/)/.test(fl.type)) return toast('O certificado precisa ser um PDF ou uma foto.', 'bad');
    const b = $('#nvc-ok'); b.disabled = true; b.textContent = 'Salvando…';
    try { const d = { arquivoId: await salvarArquivo(fl, 'treinamentos/' + r.id), arquivoNome: str(fl.name), certificadoPor: euNome(), certificadoEm: new Date().toISOString() };
      await db.collection('treinamentos').doc(r.id).set(d, { merge: true }); const l = S.tr.find(x => x.id === r.id); if (l) Object.assign(l, d);
      closeModal(); toast('Certificado anexado.', 'ok'); tNiveis(); } catch (e) { b.disabled = false; b.textContent = 'Salvar'; handleErr(e); } };
}
/* quem falta: o menor nível que o funcionário ativo ainda não tem (0 = completo). Registro com nível não lido não conta como feito. */
function nvProx(x, k) { const tem = new Set(x.todos.map(r => +r.nivel)); for (let n = 1; n <= NV[k].max; n++) if (!tem.has(n)) return n; return 0; }
/* quem precisa: só o fixo. Take Care ou Safety sai do cargo, como no controle da ArcelorMittal; a escolha feita no cadastro (nivelAM) vale mais que o cargo. */
function nvNivel(f) {
  if (['PNM', 'SUP', 'PNS'].includes(f.nivelAM)) return f.nivelAM;
  const c = str(f.funcao || f.cargo).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
  return /SUPERVISOR/.test(c) ? 'SUP' : /ENGENHEIR|^ANALISTA|COORDENADOR|GERENTE|DIRETOR/.test(c) ? 'PNS' : /CONSULTOR/.test(c) || !c ? '' : 'PNM';
}
function nvReq(f) {
  if (f.fixoSpot === 'spot') return { q: 'movel' };
  if (f.fixoSpot !== 'fixo') return { q: 'definir' };
  const n = nvNivel(f); return n ? { q: 'ok', tc: n !== 'PNS', sf: n !== 'PNM' } : { q: 'nivel' };
}
const NV_NAO = { movel: 'Não precisa', definir: 'Definir fixo ou móvel', nivel: 'A confirmar', ok: 'Não precisa' };
const nvFalta = (d, k) => d.req[k] ? nvProx(d[k], k) : -1; /* -1 = não é cobrado */
const nvPodeCad = () => podeT('tst', 'rh');
function nvDados() {
  return funcAtivos().map(f => ({ f, req: nvReq(f), tc: nvDe(f.id, 'tc'), sf: nvDe(f.id, 'sf') }));
}
function nvCel(d, k) {
  const x = d[k], px = nvFalta(d, k);
  const sel = x.semNivel.map(r => `<select data-nvset="${esc(r.id)}" style="padding:3px 6px;font-size:12px;width:auto"><option value="">Nível não lido</option>${[1, 2, 3].slice(0, NV[k].max).map(n => `<option value="${n}">Nível ${n}</option>`).join('')}</select>`).join(' ');
  const base = x.max ? `<span class="badge ${x.max === NV[k].max ? 'b-ok' : 'b-info'}">Nível ${x.max}</span>${x.data ? ' <span class="note">' + fmtD(x.data) + '</span>' : ''}` : '';
  const falta = px > 0 ? ` <span class="badge b-bad">Falta fazer o ${px}</span>` : px < 0 ? ` <span class="badge b-mut">${NV_NAO[d.req.q]}</span>` : '';
  const w = papelAtual() !== 'consulta', cert = nvNiveis(x.todos).map(y => y.ok ? `<button class="link" data-nvver="${esc(y.r.id)}" type="button" style="padding:0;font-size:12px">Certificado do ${y.n}</button>`
    : w ? `<button class="badge b-warn" data-nvanx="${esc(y.r.id)}" type="button" style="border:0;cursor:pointer">Falta o certificado do ${y.n} · anexar</button>` : `<span class="badge b-warn">Falta o certificado do ${y.n}</span>`).join(' ');
  return base + falta + (sel ? ' ' + sel : '') + (cert ? `<div style="margin-top:5px;display:flex;flex-wrap:wrap;gap:5px 8px;align-items:center">${cert}</div>` : '');
}
function nvPessoa(d) {
  const f = d.f, w = nvPodeCad(), fx = { fixo: 'Fixo', spot: 'Móvel' }[f.fixoSpot];
  const nome = w ? `<button class="link" data-nvfu="${esc(f.id)}" type="button" style="padding:0;text-align:left;font-weight:700">${esc(f.nome)}</button>` : `<b>${esc(f.nome)}</b>`;
  const tag = fx ? `<span class="badge ${f.fixoSpot === 'fixo' ? 'b-info' : 'b-mut'}">${fx}</span>` : w ? `<select data-nvfx="${esc(f.id)}" aria-label="Fixo ou móvel" style="padding:3px 6px;font-size:12px;width:auto"><option value="">Fixo ou móvel?</option><option value="fixo">Fixo</option><option value="spot">Móvel</option></select>` : '';
  return `${nome}<div class="note">${[f.funcao, f.area, f.matricula].filter(Boolean).map(esc).join(' · ')}</div>${tag}`;
}
function tNiveis() {
  const D = nvDados(), semCert = d => ['tc', 'sf'].some(k => nvNiveis(d[k].todos).some(x => !x.ok)), sc = nvSemCert();
  $('#nv-pend').innerHTML = sc.n ? `<b>${sc.n} ${sc.n === 1 ? 'certificado' : 'certificados'} para anexar, de ${sc.p} ${sc.p === 1 ? 'pessoa' : 'pessoas'}.</b> ${esc(sc.txt)}` : 'Nenhuma conclusão sem certificado.';
  const FL = { todos: () => true, semcert: semCert, naolido: d => d.tc.semNivel.length || d.sf.semNivel.length, temsf: d => d.sf.todos.length > 0,
    fixo: d => d.f.fixoSpot === 'fixo', movel: d => d.req.q === 'movel', definir: d => d.req.q === 'definir', nivel: d => d.req.q === 'nivel' };
  ['tc', 'sf'].forEach(k => { [1, 2, 3].forEach(n => FL[k + n] = d => nvFalta(d, k) === n); FL[k + 'ok'] = d => nvFalta(d, k) === 0; });
  const cnt = {}; Object.keys(FL).forEach(x => cnt[x] = D.filter(FL[x]).length);
  const lin = k => `<b>${NV[k].nome}:</b> falta o 1 para ${cnt[k + 1]}, o 2 para ${cnt[k + 2]} e o 3 para ${cnt[k + 3]}. Com os três: ${cnt[k + 'ok']}.`;
  $('#nv-falta').innerHTML = `${lin('tc')}<br>${lin('sf')}<br>De ${D.length} ativos: ${cnt.fixo} fixos, ${cnt.movel} móveis e ${cnt.definir} a definir, que ainda não são cobrados.${cnt.nivel ? ` ${cnt.nivel === 1 ? 'Falta confirmar 1 fixo' : 'Falta confirmar ' + cnt.nivel + ' fixos'}: Take Care ou Safety.` : ''}`;
  const CH = [['todos', 'Todos'], ['tc1', 'Falta o Take Care 1'], ['tc2', 'Falta o Take Care 2'], ['tc3', 'Falta o Take Care 3'], ['tcok', 'Take Care completo'], ['sf1', 'Falta o Safety 1'], ['sf2', 'Falta o Safety 2'], ['sf3', 'Falta o Safety 3'], ['sfok', 'Safety completo'],
    ['fixo', 'Fixo'], ['movel', 'Móvel'], ['definir', 'Fixo ou móvel a definir'], ['nivel', 'Take Care ou Safety a confirmar'], ['semcert', 'Falta certificado'], ['naolido', 'Nível não lido'], ['temsf', 'Já fez Safety']];
  $('#nv-ch').innerHTML = CH.map(([k, t]) => `<button class="chip ${NVF.ch === k ? 'on' : ''}" data-nvch="${k}" type="button">${t} (${cnt[k]})</button>`).join('');
  const q = norm(NVF.q);
  const F = FL[NVF.ch] || FL.todos;
  const L = D.filter(F).filter(d => !q || norm(d.f.nome + ' ' + d.f.funcao + ' ' + d.f.matricula + ' ' + str(d.f.area)).includes(q));
  $('#nv-body').innerHTML = L.length ? `<table class="tb"><thead><tr><th>Funcionário</th><th>Take Care</th><th>Safety</th></tr></thead><tbody>${L.map(d => `<tr><td>${nvPessoa(d)}</td><td>${nvCel(d, 'tc')}</td><td>${nvCel(d, 'sf')}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Ninguém neste filtro.</div>';
  $$('#nv-ch [data-nvch]').forEach(b => b.onclick = () => { NVF.ch = b.dataset.nvch; tNiveis(); });
  $$('#nv-body [data-nvfu]').forEach(b => b.onclick = () => openFunc(b.dataset.nvfu));
  $$('#nv-body [data-nvfx]').forEach(sl => sl.onchange = async () => { if (!sl.value || !guardWrite()) return; const f = funcDe(sl.dataset.nvfx); if (!f) return;
    try { await db.doc('funcionarios/' + f.id).update({ fixoSpot: sl.value }); f.fixoSpot = sl.value; toast('Salvo no cadastro.', 'ok'); tNiveis(); } catch (e) { sl.value = ''; handleErr(e); } });
  $$('#nv-body [data-nvver]').forEach(b => b.onclick = () => { const r = S.tr.find(x => x.id === b.dataset.nvver); if (r) nvVerCert(r); });
  $$('#nv-body [data-nvanx]').forEach(b => b.onclick = () => { const r = S.tr.find(x => x.id === b.dataset.nvanx); if (r) nvAnexar(r); });
  $$('#nv-body [data-nvset]').forEach(sl => sl.onchange = async () => { if (!sl.value || !guardWrite()) return; const r = S.tr.find(x => x.id === sl.dataset.nvset); if (!r) return;
    const k = r.tipoId === 'takecare' ? 'tc' : 'sf';
    try { await db.collection('treinamentos').doc(r.id).set({ nivel: +sl.value, tipoNome: NV[k].nome + ' ' + sl.value, nivelPor: euNome(), nivelEm: new Date().toISOString() }, { merge: true }); r.nivel = +sl.value; toast('Nível salvo.', 'ok'); tNiveis(); } catch (e) { toast('Não foi possível salvar.', 'bad'); } });
}
$('#nv-q').oninput = e => { NVF.q = e.target.value; tNiveis(); };
$('#nv-csv').onclick = () => { const rows = [['Funcionário', 'Matrícula', 'Função', 'Fixo ou móvel', 'Take Care (maior nível)', 'Data Take Care', 'Take Care sem nível lido', 'Safety (maior nível)', 'Data Safety', 'Safety sem nível lido', 'Próximo Take Care a fazer', 'Próximo Safety a fazer', 'Falta o certificado de']];
  const px = (d, k) => { const n = nvFalta(d, k); return n < 0 ? NV_NAO[d.req.q] : n || 'Completo'; };
  nvDados().forEach(d => rows.push([d.f.nome, d.f.matricula, d.f.funcao, { fixo: 'Fixo', spot: 'Móvel' }[d.f.fixoSpot] || 'A definir', d.tc.max || (d.tc.todos.length ? '' : 'Não fez'), fmtD(d.tc.data), d.tc.semNivel.length || '', d.sf.max || (d.sf.todos.length ? '' : 'Não fez'), fmtD(d.sf.data), d.sf.semNivel.length || '', px(d, 'tc'), px(d, 'sf'), ['tc', 'sf'].flatMap(k => nvNiveis(d[k].todos).filter(x => !x.ok).map(x => NV[k].nome + ' ' + x.n)).join(', ')]));
  saveCSV('take_care_safety_' + todayStr() + '.csv', rows); };
$('#nv-new').onclick = () => { if (!guardWrite()) return;
  openModal(mtop('Registrar nível de Take Care / Safety') + `<div class="card"><label>Funcionário</label><select id="nvn-f">${funcAtivos().map(f => `<option value="${esc(f.id)}">${esc(f.nome)}</option>`).join('')}</select>
    <label>Treinamento</label><select id="nvn-t"><option value="tc">Take Care</option><option value="sf">Safety</option></select>
    <label>Nível</label><select id="nvn-n"><option>1</option><option>2</option><option>3</option></select>
    <label>Data</label><input type="date" id="nvn-d" value="${todayStr()}">
    <label>Certificado (opcional)</label>${fileInput('nvn-a')}
    <div class="row" style="margin-top:12px"><button class="btn primary" id="nvn-ok" type="button">Salvar</button></div></div>`);
  const ajusta = () => { const k = $('#nvn-t').value; $$('#nvn-n option').forEach(o => o.hidden = +o.value > NV[k].max); if (+$('#nvn-n').value > NV[k].max) $('#nvn-n').value = '1'; };
  $('#nvn-t').onchange = ajusta; ajusta();
  $('#nvn-ok').onclick = async () => { const f = funcDe($('#nvn-f').value), k = $('#nvn-t').value, n = +$('#nvn-n').value, d = $('#nvn-d').value; if (!f || !d) return toast('Preencha funcionário e data.', 'bad');
    const b = $('#nvn-ok'); b.disabled = true; b.textContent = 'Salvando…';
    try { const ref = db.collection('treinamentos').doc(); let arquivoId = '';
      const fl = $('#nvn-a').files && $('#nvn-a').files[0]; if (fl) arquivoId = await salvarArquivo(fl, 'treinamentos/' + ref.id);
      await ref.set({ origem: 'manual', funcionarioId: f.id, nome: str(f.nome).trim(), matricula: str(f.matricula), cpf: str(f.cpf), funcao: str(f.funcao), tipoId: NV[k].id, tipoNome: NV[k].nome + ' ' + n, norma: k === 'tc' ? 'TAKE CARE' : 'SAFETY', nivel: n,
        inicio: d, termino: d, validade: '', cargaHoraria: 0, arquivoId, criadoEm: new Date().toISOString(), por: euNome() });
      closeModal(); toast('Nível registrado.', 'ok'); tNiveis(); } catch (e) { console.warn(e); toast('Não foi possível salvar.', 'bad'); b.disabled = false; b.textContent = 'Salvar'; } };
};
