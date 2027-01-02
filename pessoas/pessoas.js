/* Pessoas: a lista única de quem trabalha, está entrando, está saindo ou já saiu, e a ficha de cada um.
   Usa o MESMO cadastro de sempre (coleção funcionarios, mesmos campos): tudo que já lê o cadastro continua igual.
   Cada grupo da ficha se edita sozinho e grava só o que mudou, para duas pessoas não se apagarem.
   Admissão, desligamento, documentos e entrega de EPI continuam nas telas deles; daqui se chega já com a pessoa aberta.
   O que cada perfil vê aqui é arrumação da tela. Quem pode ler o cadastro no banco é decidido nas regras do Firestore. */
(() => {
const { $, $$, esc, str, norm, hoje, maisDias, dias, fmtD, pl, ic, ini, tag, busca, chips, sec, vazio, aviso, erro, abrir, fechar, menus } = window.UI;
const S = { func: [], areas: [], ent: [], epis: [], caut: [], tr: [], adm: [], des: {}, kits: [], ok: {}, v: 'pessoas', f: 'ativos', ar: '', fx: {}, q: '', p: '', aba: 'resumo', ed: null, max: 100, papel: '', mod: {} };
let db = null;
const pode = (...p) => p.includes(S.papel), RH = () => pode('admin', 'gerente', 'gestao', 'rh') || S.mod.admissao === 'rh', SEG = () => pode('tst'), ALM = () => pode('almox');
const soDig = v => str(v).replace(/\D/g, ''), cpfF = v => { const d = soDig(v); return d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : str(v); };
const pessoa = id => S.func.find(f => f.id === id), um = (L, k) => [...new Set(L.map(x => str(x[k]).trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt'));

/* ---------- situação de cada um ---------- */
const emAdm = f => f.ativo === false && /^em admiss/i.test(str(f.situacao)), desistiu = f => /^desistiu/i.test(str(f.situacao));
const saindo = f => f.ativo !== false && S.des[f.id] && S.des[f.id].status !== 'concluido';
const est = f => emAdm(f) ? 'entrando' : f.ativo === false ? 'sairam' : saindo(f) ? 'saindo' : 'ativos';
const TAM = f => [['Camisa', str(f.tamCamisa || f.tamRoupa)], ['Calça', str(f.tamCalca)], ['Calçado', str(f.tamCalcado)]];
/* o que falta no cadastro, só do que o perfil cuida */
function falta(f) {
  if (f.ativo === false) return []; const L = [], t = TAM(f).filter(x => !x[1]).map(x => x[0].toLowerCase());
  if (RH()) { [['matricula', 'matrícula'], ['funcao', 'função'], ['area', 'área'], ['admissao', 'data de admissão'], ['cpf', 'CPF'], ['telefone', 'celular'], ['email', 'e-mail']].forEach(([k, n]) => { if (!str(f[k]).trim()) L.push(n); }); }
  if (t.length) L.push(t.length === 3 ? 'tamanhos' : 'tamanho de ' + t.join(' e de ')); return L;
}
const GR = { ativos: 'Ativos', entrando: 'Em admissão', saindo: 'Em saída', sairam: 'Desligados', falta: 'Falta dado' };
/* quem está em admissão e ainda não tem cadastro aparece pela própria admissão */
const soAdm = () => S.adm.filter(a => a.status === 'aberto' && !(a.funcionarioId && pessoa(a.funcionarioId)) && !S.func.some(f => f.admissaoId === a.id));
function grupo(g) {
  const L = S.func.filter(f => g === 'falta' ? est(f) !== 'sairam' && falta(f).length : g === 'ativos' ? ['ativos', 'saindo'].includes(est(f)) : est(f) === g);
  return (g === 'entrando' ? L.concat(soAdm().map(a => ({ id: 'adm:' + a.id, adm: a, nome: str(a.nome) || 'Sem nome ainda', funcao: a.funcao, area: a.area, unidade: a.unidade, ativo: false, situacao: 'Em admissão' }))) : L);
}
const bate = (f, q) => { const t = norm([f.nome, f.matricula, f.funcao, f.area, f.subarea, f.unidade].join(' ')), d = soDig(q); return norm(q).split(/\s+/).every(w => t.includes(w)) || (RH() && d.length >= 4 && (soDig(f.cpf).includes(d) || soDig(f.matCliente).includes(d))); };
/* filtros além da área: [nome, opções, teste]. Só aparece o que o perfil já vê na ficha */
const FILTROS = {
  funcao: ['Função', () => um(S.func.filter(f => f.ativo !== false), 'funcao').map(x => [x, x]), (f, v) => norm(f.funcao) === norm(v)],
  unidade: ['Unidade', () => um(S.func, 'unidade').map(x => [x, x]), (f, v) => norm(f.unidade) === norm(v)],
  sit: ['Situação', () => [['Afastado', 'Afastado'], ['Férias', 'De férias']], (f, v) => norm(f.situacao) === norm(v)],
  vinc: ['Vínculo', () => RH() ? [['CLT', 'CLT'], ['PJ', 'PJ']] : [], (f, v) => (f.vinculo === 'PJ' ? 'PJ' : 'CLT') === v],
  fixo: ['Fixo ou móvel', () => RH() ? [['fixo', 'Fixo'], ['spot', 'Móvel (spot)'], ['-', 'A definir']] : [], (f, v) => (str(f.fixoSpot) || '-') === v],
  mais: ['Mostrar só quem', () => [...(!pode('rh') ? [['ferr', 'Está com ferramenta']] : []), ['altura', 'Trabalha em altura'], ['quente', 'Faz trabalho a quente'], ...(RH() ? [['semmat', 'Não tem matrícula na ArcelorMittal'], ['reparo', 'Veio para reparo']] : [])], (f, v) => v === 'ferr' ? ferrDe(f).length > 0 : v === 'semmat' ? !soDig(f.matCliente) : v === 'reparo' ? !!str(f.reparo).trim() && !f.efetivadoEm : !!f[v]]
};
const passa = f => Object.keys(S.fx).every(k => !S.fx[k] || FILTROS[k][2](f, S.fx[k])), nFx = () => Object.values(S.fx).filter(Boolean).length;
const nomeFx = () => [S.ar && 'Área: ' + S.ar, ...Object.keys(S.fx).filter(k => S.fx[k]).map(k => FILTROS[k][0] + ': ' + ((FILTROS[k][1]().find(x => x[0] === S.fx[k]) || [])[1] || S.fx[k])), S.q.trim() && 'Busca: ' + S.q.trim()].filter(Boolean).join(' · ');
function filtros() {
  abrir('Filtros', `<form id="ffx">${Object.entries(FILTROS).map(([k, [n, o]]) => { const L = o(); return L.length ? `<label class="camp">${n}<select data-fx="${k}"><option value="">Todos</option>${L.map(([a, b]) => `<option value="${esc(a)}" ${S.fx[k] === a ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></label>` : ''; }).join('')}<div class="acoes2" style="margin-top:18px"><button class="b p" type="button" data-fxok>Mostrar</button><button class="b" type="button" data-fxlimpa>Limpar</button></div></form>`);
}
const porNome = (a, b) => str(a.nome).localeCompare(str(b.nome), 'pt');
/* com busca, procura em todos os grupos: ninguém precisa saber se a pessoa já saiu */
function lista() { const q = S.q.trim(), L = (q ? ['ativos', 'entrando', 'sairam'].flatMap(grupo) : grupo(S.f)).filter(f => (!S.ar || norm(f.area) === norm(S.ar)) && passa(f) && (!q || bate(f, q))); return S.f === 'sairam' && !q ? L.sort((a, b) => str(b.demissao).localeCompare(str(a.demissao)) || porNome(a, b)) : L.sort(porNome); }
const tagEst = f => desistiu(f) ? tag('Desistiu') : { entrando: tag('Em admissão', 'az'), saindo: tag('Em saída', 'warn'), sairam: tag('Desligado') }[est(f)] || (/f[ée]rias|afastad/i.test(str(f.situacao)) ? tag(esc(f.situacao), 'az') : '');
const linha = f => { const x = S.f === 'falta' && !S.q.trim() ? falta(f) : []; return `<button class="row ${S.p === f.id ? 'on' : ''}" type="button" data-p="${esc(f.id)}"><span class="ini">${esc(ini(f.nome))}</span><span class="m"><b>${esc(f.nome)}</b><small>${esc([f.funcao || 'Sem função', f.area].filter(Boolean).join(' · '))}</small>${x.length ? `<small class="ruim">Falta ${esc(x.join(', '))}</small>` : est(f) === 'sairam' && f.demissao ? `<small>Saiu em ${fmtD(f.demissao)}</small>` : ''}</span>${tagEst(f)}</button>`; };

/* ---------- EPI, ferramenta e treinamento da pessoa ---------- */
const norK = k => [k.funcao].concat(Array.isArray(k.funcoesAlt) ? k.funcoesAlt : []).map(norm).filter(Boolean);
function episDe(f) { const m = {}; S.ent.filter(e => e.funcionarioId === f.id && !str(e.id).startsWith('hist_')).forEach(e => { if (!m[e.epiId] || str(m[e.epiId].data) < str(e.data)) m[e.epiId] = e; });
  const k = new Set(S.kits.filter(x => (!x.adicional && norm(f.funcao) && norK(x).includes(norm(f.funcao))) || (x.adicional && f[x.adicional])).flatMap(x => (x.epis || []).map(y => y.epiId)));
  const L = Object.values(m).map(e => ({ nome: e.epiNome, e, venc: !!str(e.proximaTroca) && e.proximaTroca < hoje() })); k.forEach(id => { const p = S.epis.find(x => x.id === id); if (!m[id] && p) L.push({ nome: p.nome, e: null }); });
  return L.sort((a, b) => (b.venc ? 2 : b.e ? 0 : 1) - (a.venc ? 2 : a.e ? 0 : 1) || str(a.nome).localeCompare(str(b.nome), 'pt')); }
const ferrDe = f => S.caut.filter(c => c.funcionarioId === f.id && c.status === 'aberta').flatMap(c => (c.itens || []).filter(i => i && !i.devolvido && !i.devolvidoEm).map(i => ({ i, c, atraso: !!str(c.previsaoDevolucao) && c.previsaoDevolucao < hoje() })));
function treinDe(f) { const m = {}; S.tr.filter(r => r.funcionarioId === f.id).forEach(r => { const k = r.tipoId || norm(r.norma + r.tipoNome); if (!m[k] || str(m[k].inicio) < str(r.inicio)) m[k] = r; }); const st = r => str(r.inicio) > hoje() ? 'agendado' : !r.validade ? 'sem' : r.validade < hoje() ? 'vencido' : r.validade <= maisDias(60) ? 'vence' : 'ok';
  return Object.values(m).map(r => ({ r, st: st(r) })).sort((a, b) => ['vencido', 'vence', 'agendado', 'ok', 'sem'].indexOf(a.st) - ['vencido', 'vence', 'agendado', 'ok', 'sem'].indexOf(b.st) || str(a.r.norma).localeCompare(str(b.r.norma), 'pt')); }

/* ---------- grupos da ficha: cada um com os seus campos ---------- */
const T_CAM = ['PP', 'P', 'M', 'G', 'GG', 'XG', 'EXG', 'XGG', 'G1', 'G2', 'G3', 'G4'], T_CAL = Array.from({ length: 15 }, (_, i) => String(34 + i * 2)), T_PE = Array.from({ length: 16 }, (_, i) => String(33 + i));
const SITS = ['Trabalhando', 'Afastado', 'Férias'], LETRAS = { TURNO: ['A', 'B', 'C', 'D'], XY: ['XY-A', 'XY-B'] }, NIVEL = { '': 'Pelo cargo', PNM: 'Take Care', SUP: 'Take Care e Safety', PNS: 'Safety' }, FIXO = { '': 'A definir', fixo: 'Fixo', spot: 'Móvel (spot)' };
const DEM_TIPO = ['Pedido de demissão', 'Dispensa sem justa causa', 'Dispensa por justa causa', 'Término do contrato de experiência', 'Término de contrato por prazo determinado', 'Acordo entre as partes', 'Encerramento de contrato PJ', 'Aposentadoria', 'Falecimento', 'Outro'], DEM_MOT = ['Desempenho', 'Assiduidade (faltas e atrasos)', 'Comportamento e disciplina', 'Descumprimento de normas de segurança', 'Adaptação à função', 'Redução de quadro', 'Fim de contrato ou obra no cliente', 'Proposta de outra empresa', 'Salário e benefícios', 'Mudança de cidade', 'Motivos pessoais ou familiares', 'Saúde', 'Aposentadoria', 'Outro'];
const op = L => L.map(x => [x, x]), sn = v => v ? 'Sim' : 'Não';
/* [campo, nome, tipo, opções, como mostrar] */
const GRUPOS = {
  trab: { nome: 'Trabalho', quem: () => RH(), campos: [['nome', 'Nome completo', 'txt'], ['matricula', 'Matrícula', 'num'], ['funcao', 'Função', 'lista'], ['cargo', 'Cargo', 'lista'], ['areaId', 'Área', 'area', null, f => f.area], ['subareaId', 'Subárea', 'sub', null, f => f.subarea], ['unidade', 'Unidade', 'lista'], ['admissao', 'Admissão', 'data'], ['situacao', 'Situação', 'sel', () => op(SITS)], ['vinculo', 'Vínculo', 'sel', () => [['CLT', 'CLT'], ['PJ', 'PJ']]], ['fixoSpot', 'Fixo ou móvel', 'sel', () => Object.entries(FIXO), f => FIXO[str(f.fixoSpot)] || f.fixoSpot], ['horario', 'Horário', 'sel', () => [['', 'Não informado'], ...op(['ADM', 'TURNO', 'SAZONAL', 'XY'])]], ['horarioLetra', 'Letra do turno', 'letra']] },
  contato: { nome: 'Contato', quem: () => RH(), campos: [['telefone', 'Celular (WhatsApp)', 'tel'], ['email', 'E-mail', 'mail']] },
  pes: { nome: 'Dados pessoais', quem: () => RH(), campos: [['cpf', 'CPF', 'cpf', null, f => cpfF(f.cpf)], ['nascimento', 'Nascimento', 'data'], ['sexo', 'Sexo', 'sel', () => [['', 'Não informado'], ...op(['Masculino', 'Feminino'])]]] },
  cli: { nome: 'Na ArcelorMittal', quem: () => RH(), campos: [['matCliente', 'Matrícula na ArcelorMittal', 'num'], ['pedidoCad', 'Pedido em que está alocado', 'lista'], ['nivelAM', 'Take Care ou Safety', 'sel', () => Object.entries(NIVEL), f => NIVEL[str(f.nivelAM)] || f.nivelAM], ['reparo', 'Veio para reparo (RG)? Qual', 'lista'], ['efetivadoEm', 'Efetivado em', 'data']] },
  tam: { nome: 'Tamanhos', quem: () => RH() || SEG() || ALM(), campos: [['tamCamisa', 'Camisa', 'sel', () => [['', 'Não informado'], ...op(T_CAM)], f => f.tamCamisa || f.tamRoupa], ['tamCalca', 'Calça', 'sel', () => [['', 'Não informado'], ...op(T_CAL)]], ['tamCalcado', 'Calçado', 'sel', () => [['', 'Não informado'], ...op(T_PE)]]] },
  sai: { nome: 'Saída', quem: () => RH(), campos: [['demissao', 'Data', 'data'], ['demissaoTipo', 'Tipo', 'sel', () => [['', 'Não informado'], ...op(DEM_TIPO)]], ['demissaoMotivo', 'Motivo', 'sel', () => [['', 'Não informado'], ...op(DEM_MOT)]], ['recontratar', 'Recontrataria', 'sel', () => [['', 'Não informado'], ['sim', 'Sim'], ['nao', 'Não']]], ['demissaoObs', 'Observação', 'txt']] },
  seg: { nome: 'Trabalho com risco', quem: () => RH() || SEG(), campos: [['altura', 'Trabalha em altura (NR-35)', 'sim', null, f => sn(f.altura)], ['quente', 'Trabalho a quente (NR-34)', 'sim', null, f => sn(f.quente)]] }
};
const val = (f, c) => c[4] ? str(c[4](f)) : c[2] === 'data' ? (f[c[0]] ? fmtD(f[c[0]]) : '') : str(f[c[0]]);
const dl = L => `<div class="dl">${L.map(([n, v, k]) => `<div><small>${esc(n)}</small><b${v ? '' : ' class="nada"'}>${v ? esc(v) : k || 'Falta'}</b></div>`).join('')}</div>`;
const SEM = { subareaId: 1, horarioLetra: 1, reparo: 1, efetivadoEm: 1, nivelAM: 1, pedidoCad: 1, sexo: 1, horario: 1, cargo: 1 }; /* vazio aqui não é falta */
function bloco(f, k) { const g = GRUPOS[k]; const L = g.campos.filter(c => !['horarioLetra', 'efetivadoEm', 'reparo'].includes(c[0]) || f[c[0]]).filter(c => c[0] !== 'nome').map(c => [c[1], val(f, c), SEM[c[0]] ? 'Não informado' : '']);
  return `<div class="blo"><div class="h"><h3>${g.nome}</h3>${g.quem() ? `<button class="b s" type="button" data-ed="${k}">Editar</button>` : ''}</div>${dl(L)}${k === 'contato' ? confirma(f) : ''}</div>`; }
const confirma = f => { const c = f.contato || {}, d = v => { const x = v && v.toDate ? v.toDate() : v ? new Date(v) : null; return x && !isNaN(x) ? x.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : ''; }, t = d(c.telEm), e = d(c.emailEm); return `<p class="nota">${t && e ? `A própria pessoa confirmou os dois em ${t === e ? t : t + ' e ' + e}.` : t || e ? `A pessoa confirmou só o ${t ? 'celular' : 'e-mail'}, em ${t || e}.` : 'A pessoa ainda não confirmou no aplicativo.'}</p>`; };

/* ---------- ficha ---------- */
const ABAS = () => [['resumo', 'Resumo'], ['vida', 'Vida na empresa'], ...(RH() ? [['dados', 'Dados']] : []), ...(!pode('rh') ? [['epi', 'EPI e ferramentas']] : []), ...(!ALM() ? [['trein', 'Treinamentos'], ['docs', 'Documentos']] : [])];
const ponto = (t, s, k, aba) => `<${aba ? `button type="button" data-aba="${aba}"` : 'div'} class="row"><span class="m"><b>${t}</b>${s ? `<small>${s}</small>` : ''}</span>${k}${aba ? ic('seta') : ''}</${aba ? 'button' : 'div'}>`;
const temInd = () => { const d = (window.__FB || {}).perfil || {}, m = (d.modulos || {}).indicadores; return ['admin', 'gestao'].includes(d.papel) || (m ? m !== 'nenhum' : d.papel === 'gerente'); };
const C = {
  vida: f => window.VIDA.html(f, S, () => { if (!S.ed && S.p === f.id && S.aba === 'vida') pinta(); }),
  resumo(f) { const P = [], F = falta(f), e = est(f), d = S.des[f.id];
    if (e === 'saindo') { const n = Object.keys(d.etapas || {}).length; P.push(`<a class="row" href="../desligamento/?f=${encodeURIComponent(f.id)}"><span class="m"><b>Desligamento em andamento</b><small>Saída em ${fmtD(d.data)} · ${n ? pl(n, 'etapa feita', 'etapas feitas') : 'nenhuma etapa feita'}</small></span>${tag('Continuar', 'warn')}${ic('seta')}</a>`); }
    if (F.length) P.push(ponto('Falta no cadastro', esc(F.join(', ')), tag(F.length, 'bad'), RH() ? 'dados' : ''));
    if (e !== 'sairam') { if (!pode('rh') && S.ok.ent) { const v = episDe(f).filter(x => x.venc); if (v.length) P.push(ponto('EPI para trocar', esc(v.map(x => x.nome).join(', ')), tag(v.length, 'bad'), 'epi')); }
      if (!ALM() && S.ok.tr) { const L = treinDe(f), v = L.filter(x => x.st === 'vencido'), b = L.filter(x => x.st === 'vence'); if (v.length) P.push(ponto('Treinamento vencido', esc(v.map(x => x.r.norma || x.r.tipoNome).join(', ')), tag(v.length, 'bad'), 'trein')); if (b.length) P.push(ponto('Treinamento vencendo', esc(b.map(x => (x.r.norma || x.r.tipoNome) + ' em ' + fmtD(x.r.validade)).join(', ')), tag(b.length, 'warn'), 'trein')); } }
    const at = pode('rh') ? [] : ferrDe(f); if (at.length) { const n = at.filter(x => x.atraso).length; P.push(ponto('Ferramenta com a pessoa', esc(at.map(x => x.i.descricao || x.i.codigo).join(', ')), n ? tag(pl(n, 'atrasada', 'atrasadas'), 'bad') : tag(at.length, 'az'), 'epi')); }
    return `${P.length ? sec(e === 'sairam' ? 'Ainda em aberto' : 'Para resolver', '', `<div class="card">${P.join('')}</div>`) : e === 'ativos' ? `<div class="sec"><div class="card pad"><b class="bom">Tudo em dia</b></div></div>` : ''}
      ${sec('No dia a dia', GRUPOS.tam.quem() && e !== 'sairam' ? '<button class="b s" type="button" data-ed="tam">Corrigir tamanhos</button>' : '', `<div class="card pad">${dl([['Função', f.funcao], ['Área', [f.area, f.subarea].filter(Boolean).join(', ')], ['Unidade', f.unidade, 'Não informado'], ...TAM(f).map(x => [...x, e === 'sairam' ? 'Não informado' : ''])])}</div>`)}
      ${e === 'sairam' && RH() ? sec('Saída', '<button class="b s" type="button" data-ed="sai">Editar</button>', `<div class="card pad">${dl([['Data', f.demissao ? fmtD(f.demissao) : ''], ['Tipo', f.demissaoTipo], ['Motivo', f.demissaoMotivo], ['Recontrataria', { sim: 'Sim', nao: 'Não' }[f.recontratar], 'Não informado'], ['Observação', f.demissaoObs, 'Nenhuma']])}</div>`) : ''}`; },
  dados(f) { return `<div class="sec"><div class="card pad blocos">${['trab', 'contato', 'pes', 'cli', 'tam', 'seg'].map(k => bloco(f, k)).join('')}</div></div>
    <div class="acoes2">${est(f) === 'ativos' ? `<a class="b" href="../desligamento/?f=${encodeURIComponent(f.id)}">Iniciar desligamento</a>` : ''}${est(f) === 'sairam' && !desistiu(f) ? '<button class="b" type="button" data-voltou>Voltou a trabalhar aqui</button>' : ''}<button class="b" type="button" data-exclui>Excluir cadastro</button></div>`; },
  epi(f) { if (!S.ok.ent) return vazio('Carregando…'); const L = episDe(f), F = ferrDe(f), e = est(f); return `${sec('EPI', e !== 'sairam' && pode('admin', 'gerente', 'gestao', 'almox', 'tst') ? `<a class="b p s" href="../balcao/?p=${encodeURIComponent(f.id)}#entregar">Entregar EPI</a>` : '', `<div class="card">${L.map(x => `<div class="row"><span class="m"><b>${esc(x.nome)}</b><small>${x.e ? 'Entregue em ' + fmtD(x.e.data) + (x.e.tamanho ? ' · tamanho ' + esc(x.e.tamanho) : '') + (x.e.assinStatus === 'pendente' ? ' · falta assinar' : '') : 'Está na lista da função'}</small></span>${x.venc ? tag('Trocar', 'bad') : x.e ? (x.e.proximaTroca ? tag('Até ' + fmtD(x.e.proximaTroca), 'ok') : tag('Entregue')) : tag('Não recebeu', 'warn')}</div>`).join('') || vazio('Nenhuma entrega registrada.')}</div>`)}
    ${sec('Ferramentas', '', `<div class="card">${F.map(x => `<div class="row"><span class="m"><b>${esc(x.i.descricao || x.i.codigo)}</b><small>${esc(x.i.codigo)} · desde ${fmtD(x.c.retiradaEm)}</small></span>${x.atraso ? tag('Atrasada', 'bad') : tag('Devolve em ' + fmtD(x.c.previsaoDevolucao), 'az')}</div>`).join('') || vazio('Nenhuma ferramenta com a pessoa.')}</div>`)}${window.PAPEIS.epi(f, S)}${ALM() ? window.PAPEIS.docs(f, S, {}) : ''}`; },
  trein(f) { if (!S.ok.tr) return vazio('Carregando…'); const L = treinDe(f); return sec('Treinamentos', tag(L.length), `<div class="card">${L.map(({ r, st }) => `<div class="row"><span class="m"><b>${esc([r.norma, r.tipoNome].filter(Boolean).join(' · '))}</b><small>Feito em ${fmtD(r.termino || r.inicio)}${r.cargaHoraria ? ' · ' + esc(r.cargaHoraria) + ' h' : ''}</small></span>${{ vencido: tag('Venceu em ' + fmtD(r.validade), 'bad'), vence: tag('Vence em ' + fmtD(r.validade), 'warn'), ok: tag('Até ' + fmtD(r.validade), 'ok'), agendado: tag('Agendado', 'az'), sem: tag('Sem validade') }[st]}</div>`).join('') || vazio('Nenhum treinamento registrado.')}</div>`) + `<div class="acoes2"><a class="b" href="../treinamentos/?func=${encodeURIComponent(f.id)}">Agendar ou lançar treinamento</a></div>`; },
  docs(f) { const i = encodeURIComponent(f.id), L = [...(pode('admin', 'gestao', 'gerente', 'rh', 'tst') ? [['Pasta da pessoa', RH() ? 'Contrato, exames, certificados e fichas' : 'Certificados, fichas e exames que o seu perfil vê', `../pasta/?f=${i}`]] : []), ['Carteirinha e etiqueta de bloqueio', 'Ver e imprimir', '../carteirinhas/'], ...(window.__FB && (window.__FB.perfil || {}).verSalarios === true && temInd() ? [['Folha e contracheques', 'Mês a mês, com os contracheques para baixar', `../indicadores/?pessoa=${i}`]] : [])]; return sec('Documentos', '', `<div class="card">${L.map(x => `<a class="row" href="${x[2]}"><span class="ico">${ic('doc')}</span><span class="m"><b>${x[0]}</b><small>${x[1]}</small></span>${ic('seta')}</a>`).join('')}</div>`) + window.PAPEIS.docs(f, S, { dossie: !ALM() }); }
};
function ficha(f) {
  if (f.adm) { const a = f.adm; return cab(f, 'ainda sem cadastro') + sec('Admissão em andamento', '', `<div class="card pad">${dl([['Aberta em', fmtD(a.abertoEm || a.criadoEm)], ['Área', [a.area, a.subarea].filter(Boolean).join(', ')], ['Unidade', a.unidade, 'Não informado']])}<a class="b p g" style="margin-top:16px" href="../admissao/?a=${encodeURIComponent(a.id)}">Abrir a admissão</a></div>`); }
  const L = ABAS(); if (!L.some(x => x[0] === S.aba)) S.aba = 'resumo'; const a = emAdm(f) && S.adm.find(x => x.funcionarioId === f.id || x.id === f.admissaoId);
  return cab(f) + (a && RH() ? `<a class="b p g" style="margin-top:12px" href="../admissao/?a=${encodeURIComponent(a.id)}">Abrir a admissão</a>` : '') + chips(L, 'aba', S.aba) + C[S.aba](f);
}
const cab = (f, sub) => `<div class="card"><div class="row" style="padding:14px 16px"><span class="ini" style="width:56px;height:56px;font-size:19px">${esc(ini(f.nome))}</span><span class="m"><h1 style="font-size:21px">${esc(f.nome)}</h1><small>${esc([f.funcao || 'Sem função', sub || (f.matricula ? 'matrícula ' + f.matricula : 'sem matrícula')].join(' · '))}</small></span>${tagEst(f)}</div></div>`;

/* ---------- editar um grupo ---------- */
function campo(f, c) {
  const [k, n, t, o] = c, v = str(k === 'tamCamisa' ? f.tamCamisa || f.tamRoupa : k === 'cpf' ? cpfF(f.cpf) : k === 'areaId' ? areaDe(f).id || '' : f[k]), id = 'e-' + k, env = x => `<label class="camp" id="c-${k}">${esc(n)}${x}</label>`;
  const sel = L => env(`<select id="${id}" data-c="${k}">${L.map(([a, b]) => `<option value="${esc(a)}" ${a === v ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>`);
  if (t === 'sel') { const L = o(); return sel(v && !L.some(x => x[0] === v) ? [...L, [v, v]] : !v && L[0][0] !== '' ? [['', 'Não informado'], ...L] : L); }
  if (t === 'area') return sel([['', str(f.area) && !areaDe(f).id ? f.area + ' (fora da lista)' : 'Escolha a área'], ...S.areas.map(a => [a.id, a.nome])]);
  if (t === 'sub') return env(`<select id="${id}" data-c="${k}"></select>`); if (t === 'letra') return env(`<select id="${id}" data-c="${k}"></select>`);
  if (t === 'sim') return `<label class="camp sim"><input type="checkbox" id="${id}" data-c="${k}" ${f[k] ? 'checked' : ''}><span>${esc(n)}</span></label>`;
  const at = { data: 'type="date"', tel: 'type="tel" inputmode="tel" placeholder="(24) 90000-0000"', mail: 'type="email" inputmode="email" autocapitalize="off"', cpf: 'inputmode="numeric" placeholder="000.000.000-00"', num: 'inputmode="numeric"', lista: `list="l-${k}"` }[t] || '';
  return env(`<input id="${id}" data-c="${k}" ${at} value="${esc(v)}" autocomplete="off">${t === 'lista' ? `<datalist id="l-${k}">${um(S.func, k).map(x => `<option value="${esc(x)}">`).join('')}</datalist>` : ''}`);
}
const areaDe = f => S.areas.find(a => a.id === f.areaId) || (!f.areaId && S.areas.find(a => norm(a.nome) === norm(f.area) && norm(f.area))) || {};
function editar(k) {
  const f = S.p && pessoa(S.p), g = GRUPOS[k]; if (!f || !g || !g.quem()) return; S.ed = { k, id: f.id, antes: Object.assign({}, f) };
  abrir(g.nome, `<p class="nota" style="margin:0">${esc(f.nome)}</p><form id="form" novalidate>${g.campos.map(c => campo(f, c)).join('')}<p class="ruim" id="e-erro" role="alert" hidden></p><button class="b p g" style="margin-top:18px">Salvar</button></form>`, () => { S.ed = null; desenha(); }); amarra();
}
/* campos que dependem de outro: subárea da área, letra do horário, efetivação do reparo */
function amarra() {
  const f = S.ed ? S.ed.antes : {}, ar = $('#e-areaId'), su = $('#e-subareaId'), ho = $('#e-horario'), le = $('#e-horarioLetra'), re = $('#e-reparo');
  if (ar && su) { const d = () => { const a = S.areas.find(x => x.id === ar.value), L = (a && a.subs) || []; su.innerHTML = `<option value="">${L.length ? 'Nenhuma' : 'A área não tem subárea'}</option>` + L.map(s => `<option value="${esc(s.id)}" ${s.id === f.subareaId ? 'selected' : ''}>${esc(s.nome)}</option>`).join(''); su.disabled = !L.length; }; ar.onchange = d; d(); }
  if (ho && le) { const d = () => { const L = LETRAS[ho.value] || []; $('#c-horarioLetra').hidden = !L.length; le.innerHTML = L.map(x => `<option ${x === f.horarioLetra ? 'selected' : ''}>${x}</option>`).join(''); }; ho.onchange = d; d(); }
  if (re) { const d = () => { $('#c-efetivadoEm').hidden = !re.value.trim(); }; re.oninput = d; d(); }
}
const mailOk = v => /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[A-Za-z]{2,}$/.test(v), celOk = v => /^(55)?[1-9]\d9\d{8}$/.test(soDig(v));
function cpfOk(v) { const d = soDig(v); if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false; const dv = n => { let s = 0; for (let i = 0; i < n; i++) s += +d[i] * (n + 1 - i); return (s * 10) % 11 % 10; }; return dv(9) === +d[9] && dv(10) === +d[10]; }
/* lê o formulário e devolve { dados } ou { erro, campo }; só valida o que mudou, para um dado antigo não travar o resto */
function ler(f) {
  const d = {}; $$('#form [data-c]').forEach(i => { d[i.dataset.c] = i.type === 'checkbox' ? i.checked : i.value.trim().replace(/\s+/g, ' '); }); const mudou = k => k in d && str(d[k]) !== str(f[k]), no = (campo, erro) => ({ campo, erro }), outro = t => S.func.find(x => x.id !== f.id && t(x));
  if ('nome' in d && !d.nome) return no('nome', 'Escreva o nome.');
  if (mudou('matricula') && d.matricula) { const x = outro(y => norm(y.matricula) === norm(d.matricula)); if (x) return no('matricula', 'Essa matrícula já é de ' + x.nome + '.'); }
  if ('cpf' in d) { d.cpf = d.cpf ? cpfF(d.cpf) : ''; if (d.cpf && soDig(d.cpf) !== soDig(f.cpf)) { if (!cpfOk(d.cpf)) return no('cpf', 'Confira o CPF: algum número está errado.'); const x = outro(y => soDig(y.cpf) === soDig(d.cpf)); if (x) return no('cpf', 'Esse CPF já é de ' + x.nome + '.'); } }
  if ('matCliente' in d) { d.matCliente = soDig(d.matCliente); if (d.matCliente && d.matCliente !== soDig(f.matCliente)) { const x = outro(y => soDig(y.matCliente) === d.matCliente); if (x) return no('matCliente', 'Essa matrícula da ArcelorMittal já é de ' + x.nome + '.'); } }
  if (mudou('telefone') && d.telefone && !celOk(d.telefone)) return no('telefone', 'Celular com DDD, 11 números. Ex.: (24) 90000-0000.'); if (mudou('email') && d.email && !mailOk(d.email)) return no('email', 'Confira o e-mail.');
  if ('demissao' in d && (!d.demissao || (f.admissao && d.demissao < f.admissao))) return no('demissao', d.demissao ? 'A saída é antes da admissão. Confira a data.' : 'Escolha a data da saída.');
  for (const k of ['admissao', 'nascimento', 'efetivadoEm', 'demissao']) if (d[k] && (d[k] < '1930-01-01' || (k === 'nascimento' && d[k] > hoje()))) return no(k, 'Confira a data.');
  if ('areaId' in d) { const a = S.areas.find(x => x.id === d.areaId), s = a && (a.subs || []).find(x => x.id === d.subareaId), ant = Array.isArray(f.subareas) ? f.subareas.filter(x => x !== (f.subareaId || '')) : [];
    if (!a) { delete d.areaId; delete d.subareaId; } else { d.area = str(a.nome); d.subareaId = s ? s.id : ''; d.subarea = s ? str(s.nome) : ''; if (d.subareaId !== str(f.subareaId)) d.subareas = s ? [...new Set([s.id, ...ant])] : ant; } }
  if ('horario' in d) d.horarioLetra = LETRAS[d.horario] ? d.horarioLetra : ''; if ('reparo' in d && !d.reparo) d.efetivadoEm = ''; if (d.efetivadoEm && f.admissao && d.efetivadoEm < f.admissao) return no('efetivadoEm', 'A efetivação é antes da admissão. Confira a data.');
  if ('tamCamisa' in d) d.tamRoupa = d.tamCamisa;
  const o = {}; Object.keys(d).forEach(k => { const v = d[k], a = f[k]; if (Array.isArray(v) ? JSON.stringify(v) !== JSON.stringify(a || []) : typeof v === 'boolean' ? v !== !!a : k === 'cpf' ? soDig(v) !== soDig(a) : v !== str(a)) o[k] = v; }); return { dados: o };
}
async function salvar() {
  const e = S.ed; if (!e) return; const f = e.antes, r = ler(f), m = $('#e-erro'); if (r.erro) { m.textContent = r.erro; m.hidden = false; const i = $('#e-' + r.campo); if (i) { i.classList.add('falta'); i.focus(); } return; }
  const o = r.dados, ks = Object.keys(o); if (!ks.length) { fechar(); return aviso('Nada mudou.'); }
  /* alguém mexeu no mesmo campo com a janela aberta: avisa em vez de gravar por cima */
  const ag = pessoa(e.id) || {}, cho = ks.filter(k => JSON.stringify(ag[k] ?? '') !== JSON.stringify(f[k] ?? '')); if (cho.length && !e.viu) { e.viu = 1; e.antes = Object.assign({}, ag); m.textContent = 'Outra pessoa acabou de mudar este cadastro. Confira e toque em Salvar de novo para valer o que está aqui.'; m.hidden = false; return; }
  const volta = {}; ks.forEach(k => { volta[k] = f[k] === undefined ? (typeof o[k] === 'boolean' ? false : Array.isArray(o[k]) ? [] : '') : f[k]; }); const p = db.doc('funcionarios/' + e.id).update(o), id = e.id; fechar();
  const ok = () => aviso('Cadastro salvo.', { acao: () => db.doc('funcionarios/' + id).update(volta).then(() => aviso('Voltou como estava.')).catch(erro) }); if (navigator.onLine) p.then(ok).catch(erro); else { p.catch(erro); aviso('Sem internet: está guardado no aparelho e sobe quando a internet voltar.'); }
}
/* pessoa que já trabalha aqui e ainda não está no cadastro */
function nova() { S.ed = { k: 'nova', antes: {} }; abrir('Quem é a pessoa?', `<div class="card"><a class="row" href="../admissao/?nova=1"><span class="ico">${ic('mais')}</span><span class="m"><b>Está sendo contratada</b><small>Abre a admissão. A pessoa manda os documentos pelo link</small></span>${ic('seta')}</a><button class="row" type="button" data-ja><span class="ico">${ic('gente')}</span><span class="m"><b>Já trabalha aqui</b><small>Só falta entrar no cadastro</small></span>${ic('seta')}</button></div>`, () => { S.ed = null; }); }
function novaForm() { const C4 = ['nome', 'matricula', 'funcao', 'areaId', 'subareaId', 'admissao'].map(k => GRUPOS.trab.campos.find(c => c[0] === k)); abrir('Já trabalha aqui', `<form id="form" novalidate>${[...C4, GRUPOS.pes.campos[0], GRUPOS.contato.campos[0]].map(c => campo({}, c)).join('')}<p class="ruim" id="e-erro" role="alert" hidden></p><button class="b p g" style="margin-top:18px">Cadastrar</button></form>`, () => { S.ed = null; }); S.ed = { k: 'nova', antes: {} }; amarra(); }
async function cadastrar() {
  const r = ler({ id: '' }), m = $('#e-erro'), o = r.dados || {}; const x = !r.erro && S.func.find(f => norm(f.nome) === norm(o.nome) && (!o.cpf || !f.cpf || soDig(f.cpf) === soDig(o.cpf))); let e = r.erro || (!o.funcao ? 'Escolha a função.' : !o.areaId ? 'Escolha a área.' : x ? `${x.nome} já está no cadastro${x.ativo === false ? ', como desligado' : ''}.` : '');
  if (e) { m.textContent = e; m.hidden = false; return; } const id = db.novoId('funcionarios'), p = db.doc('funcionarios/' + id).set(Object.assign({ ativo: true, situacao: 'Trabalhando', vinculo: 'CLT', criadoEm: new Date().toISOString() }, o)); fechar(); abre(id); if (navigator.onLine) p.then(() => aviso('Pessoa cadastrada.')).catch(erro); else p.catch(erro);
}
const exporta = () => window.PAPEIS.baixar(lista(), { RH: RH(), ALM: ALM(), titulo: S.q.trim() ? 'Pessoas' : GR[S.f], filtros: nomeFx(), falta, est, treinDe: S.ok.tr ? treinDe : null, ferrDe: pode('rh') ? null : ferrDe });

/* ---------- telas ---------- */
const largo = () => innerWidth >= 700;
function resL() { if (!S.ok.func) return vazio('Carregando as pessoas…'); const L = lista(); return `<div class="card">${L.slice(0, S.max).map(linha).join('') || vazio(S.q.trim() ? 'Ninguém com esse nome, função ou área.' : S.f === 'falta' ? 'Nenhum cadastro com dado faltando.' : 'Ninguém aqui.')}</div>${L.length > S.max ? `<button class="b g" type="button" style="margin-top:10px" data-maisp>Mostrar mais ${Math.min(100, L.length - S.max)}</button>` : ''}`; }
const T = {
  pessoas: { tit: () => S.p && !largo() ? 'Ficha' : 'Pessoas', volta: () => S.p && !largo(), html() {
    const f = S.p && achaF(S.p), n = k => S.ok.func ? ' ' + grupo(k).length : '', G = ['ativos', 'entrando', ...(RH() ? ['saindo'] : []), 'sairam', 'falta'], A = um(S.func.filter(x => x.ativo !== false), 'area');
    return `<div class="dois ${f ? 'ab' : ''}"><div class="lst"><div style="display:flex;gap:10px"><div style="flex:1">${busca('Nome, função ou área', 'q', { v: S.q })}</div>${RH() ? `<button class="b p" type="button" style="min-height:56px;width:56px;padding:0" data-nova aria-label="Nova pessoa">${ic('mais')}</button>` : ''}</div>
      ${chips(G.map(k => [k, GR[k] + n(k)]), 'f', S.q.trim() ? '' : S.f)}<div class="fila"><select id="ar" aria-label="Área"><option value="">Todas as áreas</option>${A.map(a => `<option ${a === S.ar ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select><button class="b s" type="button" data-filtros>Filtros${nFx() ? ' (' + nFx() + ')' : ''}</button><button class="b s" type="button" data-exp>Baixar</button></div><div id="res">${resL()}</div></div>
      <div class="det">${f ? ficha(f) : `<div class="card vazio" style="padding:80px 20px">${S.p && !S.ok.func ? 'Carregando…' : 'Escolha uma pessoa na lista.'}</div>`}</div></div>`; }, res: resL },
  menu: { tit: () => 'Menu', html() { const g = (t, L) => L.length ? `<h2>${t}</h2><div class="card">${L.map(([n, s, i, h]) => `<a class="row" href="${h}"><span class="ico">${ic(i)}</span><span class="m"><b>${n}</b><small>${s}</small></span>${ic('seta')}</a>`).join('')}</div>` : '';
    return `<div class="area">${g('Entrada e saída', RH() ? [['Admissões', 'Quem está entrando e em que passo', 'mais', '../admissao/'], ['Desligamentos', 'Checklist de saída', 'volta', '../desligamento/'], ['Vagas fixas', 'Posições e reposição', 'func', '../vagas/']] : [])}
      ${g('Cadastro', RH() ? [['Celular, e-mail e termo', 'Quem confirmou e quem falta', 'sino', '../cadastro/'], ['Importar planilha', 'Cadastrar ou atualizar muitos de uma vez', 'ent', '../ferramentas/?tarefa=importar#cadastros'], ['Pasta do funcionário', 'Documentos de cada pessoa', 'pasta', '../pasta/']] : [])}
      ${g('Imprimir para várias pessoas', [['Ficha de EPI, OS e termo', 'Num PDF só, para todos ou para a lista que você filtrou', 'doc', '../ferramentas/?tarefa=documentos#cadastros'], ['Crachás com QR', 'Etiquetas para imprimir, 21 por folha', 'qr', '../ferramentas/?tarefa=crachas#cadastros']])}
      ${g('Mais', [...(!pode('rh') ? [['Balcão de EPI', 'Entregar, estoque e pendências', 'epi', '../balcao/']] : []), ['Todas as áreas do app', 'O que mais está liberado para você', 'casa', '../?areas=1']])}</div>`; } }
};
const achaF = id => pessoa(id) || (str(id).startsWith('adm:') && grupo('entrando').find(f => f.id === id)) || null;
const LADO = () => [{ k: 'ini', nome: 'Início', ic: 'casa', href: pode('almox') ? '../balcao/' : '../' }, { k: 'pessoas', nome: 'Pessoas', ic: 'gente' }, ...(RH() ? [{ k: 'adm', nome: 'Admissões', ic: 'mais', href: '../admissao/' }, { k: 'des', nome: 'Saídas', ic: 'volta', href: '../desligamento/' }] : [{ k: 'bal', nome: 'Entregar EPI', ic: 'epi', href: '../balcao/#entregar' }]), { k: 'menu', nome: 'Menu', ic: 'menu' }];
function moldura() { const t = T[S.v]; $('#tit').textContent = t.tit(); $('#volta').hidden = !(t.volta && t.volta()); menus(LADO(), LADO(), S.v); }
let rol = 0; function desenha() { const a = document.activeElement, id = a && a.id && $('#tela').contains(a) ? a.id : '', sel = id && a.selectionStart != null ? a.selectionStart : null, lr = $('.lst #res .card'), y = lr ? lr.scrollTop : rol; moldura(); $('#tela').innerHTML = T[S.v].html(); const l2 = $('.lst #res .card'); if (l2) { l2.scrollTop = y; rol = y; }
  const c = $('.det .chips .on'); if (c) c.scrollIntoView({ block: 'nearest', inline: 'center' }); const n = id && document.getElementById(id); if (n) { n.focus({ preventScroll: true }); try { if (sel != null) n.setSelectionRange(sel, sel); } catch (e) {} } }
let sujo = false; function pinta() { const a = document.activeElement; if (a && $('#tela').contains(a) && /^(INPUT|SELECT)$/.test(a.tagName)) { sujo = true; if (a.id === 'q' && $('#res')) $('#res').innerHTML = resL(); return; } sujo = false; desenha(); }
document.addEventListener('focusout', () => setTimeout(() => { if (sujo && !S.ed) pinta(); }, 60));
let yl = 0; const rota = () => location.hash.slice(1), poe = h => { if (rota() !== h) history.pushState(null, '', '#' + h); };
function abre(id, aba) { if (!S.p) yl = scrollY; S.v = 'pessoas'; S.p = id; S.aba = aba || (largo() ? S.aba : 'resumo'); poe('p=' + id); desenha(); if (!largo()) scrollTo(0, 0); }
function ir(v) { S.v = T[v] ? v : 'pessoas'; S.p = ''; poe(S.v); fechar(); desenha(); scrollTo(0, 0); }
function dahash() { const h = rota(), m = /^p=(.+)$/.exec(h); S.v = T[h] ? h : 'pessoas'; S.p = m ? decodeURIComponent(m[1]) : ''; }
addEventListener('popstate', () => { const tinha = S.p; fechar(); dahash(); if (!db) return; desenha(); if (tinha && !S.p && !largo()) scrollTo(0, yl); });
document.addEventListener('click', ev => { const b = ev.target.closest('button'); if (!b || b.disabled || !db) return; const d = b.dataset;
  if (b.id === 'volta') { S.p = ''; poe('pessoas'); desenha(); return scrollTo(0, yl); } if (d.v) return ir(d.v); if (d.p) return abre(d.p); if (d.f) { S.f = d.f; S.q = ''; S.max = 100; rol = 0; if (!largo()) S.p = ''; return desenha(); } if (d.aba) { S.aba = d.aba; return desenha(); }
  if (d.ed) return editar(d.ed); if ('nova' in d) return nova(); if ('ja' in d) return novaForm(); if ('maisp' in d) { S.max += 100; return desenha(); } if ('exp' in d) return exporta(); if ('filtros' in d) return filtros();
  if ('fxok' in d || 'fxlimpa' in d) { S.fx = {}; if ('fxok' in d) $$('#ffx [data-fx]').forEach(s => { if (s.value) S.fx[s.dataset.fx] = s.value; }); S.max = 100; fechar(); return desenha(); }
  if ('voltou' in d) return voltou(); if ('exclui' in d) return excluir(); });
/* a lista que está na tela vai junto para as tarefas em lote */
document.addEventListener('click', ev => { const a = ev.target.closest('a[href*="tarefa="]'); if (a) try { sessionStorage.setItem('pessoasLista', JSON.stringify({ ids: lista().filter(f => !f.adm).map(f => f.id) })); } catch (e) {} }, true);
function confirmar(tit, txt, bot, fn) { abrir(tit, `<p style="margin:0 0 16px">${txt}</p><div class="acoes2"><button class="b p" type="button" id="cf-sim">${bot}</button><button class="b" type="button" id="cf-nao">Cancelar</button></div>`); $('#cf-nao').onclick = fechar; $('#cf-sim').onclick = () => { fechar(); fn(); }; }
function voltou() { const f = pessoa(S.p); if (!f || !RH()) return; const antes = {}; ['ativo', 'situacao', 'demissao', 'demissaoTipo', 'demissaoMotivo', 'demissaoObs', 'recontratar'].forEach(k => { antes[k] = f[k] === undefined ? '' : f[k]; });
  confirmar('Voltou a trabalhar aqui?', `${esc(f.nome)} volta para os ativos, e os dados da saída anterior são apagados do cadastro. Confira depois a data de admissão e o vínculo.`, 'Voltar para os ativos', () => db.doc('funcionarios/' + f.id).update({ ativo: true, situacao: 'Trabalhando', demissao: '', demissaoTipo: '', demissaoMotivo: '', demissaoObs: '', recontratar: '' }).then(() => aviso('Está entre os ativos.', { acao: () => db.doc('funcionarios/' + f.id).update(antes).then(() => aviso('Voltou como estava.')).catch(erro) })).catch(erro)); }
function excluir() { const f = pessoa(S.p); if (!f || !RH()) return; const n = ferrDe(f).length; if (n) return aviso('Está com ' + pl(n, 'ferramenta', 'ferramentas') + '. Devolva antes de excluir.', { mal: 1 });
  confirmar('Excluir o cadastro?', `Use só para cadastro feito por engano. Quem saiu da empresa fica em Desligados, com o histórico. ${esc(f.nome)} vai para a lixeira e pode ser restaurado.`, 'Excluir', () => db.doc('funcionarios/' + f.id).delete().then(() => { S.p = ''; poe('pessoas'); desenha(); aviso('Cadastro na lixeira.'); }).catch(erro)); }
document.addEventListener('input', ev => { if (ev.target.id === 'q') { S.q = ev.target.value; S.max = 100; $('#res').innerHTML = resL(); $$('.lst .chips button').forEach(b => b.classList.toggle('on', !S.q.trim() && b.dataset.f === S.f)); } if (ev.target.classList.contains('falta')) { ev.target.classList.remove('falta'); const m = $('#e-erro'); if (m) m.hidden = true; } });
document.addEventListener('change', ev => { if (ev.target.id === 'ar') { S.ar = ev.target.value; S.max = 100; ev.target.blur(); desenha(); } });
document.addEventListener('submit', ev => { ev.preventDefault(); if (S.ed && S.ed.k === 'nova') cadastrar(); else salvar(); });
document.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.id === 'q') { const b = $('#res [data-p]'); if (b && S.q.trim()) { ev.target.blur(); b.click(); } } });
let lg = largo(); addEventListener('resize', () => { if (lg !== largo() && db) { lg = largo(); desenha(); } });

/* ---------- início ---------- */
(async () => {
  $('#volta').innerHTML = ic('vt'); db = await window.claude.use('db'); const F = window.__FB; S.papel = F.papelGeral; S.mod = (F.perfil || {}).modulos || {};
  if (!RH() && !SEG() && !ALM()) { $('#tit').textContent = 'Pessoas'; $('#tela').innerHTML = '<div class="card pad"><p>O seu perfil não vê o cadastro de pessoas.</p><a class="b p" style="margin-top:12px" href="../?areas=1">Ver as minhas áreas</a></div>'; return; }
  const u = new URLSearchParams(location.search), q = u.get('f'); if (q) { history.replaceState(null, '', location.pathname + '#p=' + q); if (u.get('aba')) S.aba = u.get('aba'); } dahash(); if (u.get('nova') && RH()) { history.replaceState(null, '', location.pathname); setTimeout(nova, 300); }
  let t = 0; const sched = () => { clearTimeout(t); t = setTimeout(() => { if (!S.ed) pinta(); }, 120); }; const vivo = i => { if (!i.pronto || i.fromCache) return; const c = $('#conn'); c.textContent = 'Online'; c.className = 'conn ok'; };
  [['func', 'funcionarios'], ...(!pode('rh') ? [['epis', 'epis'], ['ent', 'entregas'], ['caut', 'cautelas'], ['kits', 'kits']] : []), ...(!ALM() ? [['tr', 'treinamentos']] : [])].forEach(([k, c]) => db.cached(c, (L, i) => { S[k] = L.filter(x => x.teste !== true); S.ok[k] = true; vivo(i); sched(); }, e => { S.ok[k] = true; console.warn(c, e); if (k === 'func') { const x = $('#conn'); x.textContent = 'Erro de conexão'; x.className = 'conn err'; } sched(); }));
  db.collection('areas').onSnapshot(s => { S.areas = s.docs.map(d => Object.assign({}, d.data(), { id: d.id })).sort(porNome); sched(); }, () => {});
  if (RH()) { db.collection('desligamentos').onSnapshot(s => { S.des = {}; s.docs.forEach(d => { S.des[d.id] = d.data(); }); sched(); }, e => console.warn('desligamentos', e)); db.collection('admissoes').where('status', '==', 'aberto').onSnapshot(s => { S.adm = s.docs.map(d => Object.assign({}, d.data(), { id: d.id })); sched(); }, e => console.warn('admissoes', e)); }
  desenha();
})();
})();
