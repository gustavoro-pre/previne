/* Início do portal: o que espera por quem entrou, os atalhos do perfil e o menu com todas as telas liberadas.
   Desenhado por cima de index.html, que guarda a lista de módulos (MODS, EXTRA, GRUPOS), as permissões (modsDisp, papelMod), o termo e os usuários.
   O início antigo continua em ?antigo=1 (fica escolhido no aparelho até voltar por ?antigo=0). As pendências são calculadas em pendencias.js. */
(() => {
if (!window.NOVO) return;
const { $, $$, esc, str, norm, pl, ic, ini, tag, busca, chips, sec, vazio, aviso, abrir, fechar, menus, fmtD } = window.UI, P = window.PEND;
/* quando o painel novo substituir de vez o da direção, trocar para true: o antigo sai do menu e o endereço dele continua abrindo */
const PAINEL_UNICO = false;

/* ---------- menu: cada tela uma vez, com nome do dia a dia. [endereço, nome, para que serve, ícone, módulo que libera (se for outro), condição] ---------- */
const GES = ['admin', 'gerente', 'gestao'], CAUT = ['almox', ...GES], MENU = [
  ['dia', 'Dia a dia', [
    ['#pend', 'Pendências', 'O que espera por você', 'sino', '', d => d.papel !== 'almox'], ['balcao/#pend', 'Pendências', 'Assinaturas, CA, estoque e devoluções', 'sino', 'balcao/', d => d.papel === 'almox'],
    ['balcao/#entregar', 'Entregar EPI', 'Pessoa, itens e assinatura', 'epi', 'balcao/'], ['ferramentas/#retirada', 'Retirar ferramenta', 'Empréstimo com assinatura', 'ent', 'ferramentas/', d => CAUT.includes(d.papel)], ['ferramentas/#devolucao', 'Devolver ferramenta', 'O que está com as pessoas', 'volta', 'ferramentas/', d => CAUT.includes(d.papel)], ['balcao/#estoque', 'Estoque de EPI', 'Itens, CA, mínimo e contagem', 'caixa', 'balcao/'], ['assinaturas/#hist', 'Assinaturas e histórico', 'O que você enviou e o que já foi assinado', 'rel'], ['aluno/', 'Meus cursos e assinaturas', 'Seus cursos, padrões, EPI e documentos', 'cap', '', d => d.aluno === true]]],
  ['rh', 'Pessoas e RH', [
    ['pessoas/', 'Pessoas', 'Cadastro e ficha de cada um', 'gente'], ['admissao/', 'Admissão', 'Quem está entrando e em que passo', 'mais'], ['desligamento/', 'Desligamento', 'Checklist de saída', 'volta'], ['vagas/', 'Vagas fixas', 'Posições abertas e reposição', 'func'], ['pasta/', 'Pasta do funcionário', 'Documentos de cada pessoa', 'pasta'], ['avaliacao/', 'Avaliação de desempenho', 'Experiência e avaliação anual', 'ok'], ['apadrinhamento/', 'Apadrinhamento', 'Novato com padrinho', 'gente'], ['cadastro/', 'Celular, e-mail e termo', 'Quem confirmou e quem falta', 'cel'], ['indicadores/', 'Indicadores de pessoas', 'Folha, horas, turnover e faltas', 'graf'], ['ranking/', 'Ranking de faltas e atrasos', 'Acesso restrito, dado pelo nome', 'graf']]],
  ['sst', 'Segurança do trabalho', [
    ['treinamentos/', 'Treinamentos', 'NRs, cursos, turmas e padrões', 'cap'], ['campo/', 'DDS, inspeções e auditorias', 'Fazer no celular, com assinatura', 'esc'], ['ocorrencias/', 'Ocorrências e ações', 'Acidente, quase-acidente e risco', 'sino'], ['matriz/', 'Matriz por função', 'O que cada função exige', 'func'], ['carteirinhas/', 'Carteirinhas', 'Etiqueta de bloqueio e CRC', 'qr'], ['compras/', 'Previsão de compra de EPI', 'Quanto comprar e para quando', 'compra'], ['ferramentas/', 'Ferramentas e EPI, tela completa', 'Cadastros, notas, kits e relatórios', 'aj']]],
  ['op', 'Operação e contratos', [
    ['alocacao/', 'Alocação e medição', 'OM do dia, roleta e ponto', 'cal'], ['pedidos/', 'Pedidos e medições', 'Boletins, notas e saldo a medir', 'rel'], ['propostas/', 'Propostas', 'Orçamento técnico e comercial', 'doc'], ['financeiro/', 'Resumo financeiro', 'O que vence e o que precisa do seu ok', 'din'], ['frota/', 'Frota e combustível', 'Consumo, gasto e preventivas', 'carro']]],
  ['ges', 'Gestão e documentos', [
    ['painel/', 'Painel da gestão', 'Indicadores de cada área, com filtros', 'graf'], ['documentos/', 'Documentação', 'Procedimentos, laudos e contratos', 'doc'], ['legais/', 'Requisitos legais e licenças', 'O que vence na empresa', 'esc'], ...(PAINEL_UNICO ? [] : [['direcao/', 'Resumo do mês em PDF', 'O antigo Painel da direção, para a análise crítica', 'rel']]), ['inventario/', 'Arquivos do Drive', 'Andamento da organização das pastas', 'pasta'], ['acessos/', 'Registro de acessos', 'Quem viu dados restritos', 'rel'], ['?usuarios=1', 'Usuários e acessos', 'Quem entra e o que cada um vê', 'gente', '', d => ['admin', 'gestao'].includes(d.papel)], ['aluno/', 'Portal do aluno', 'A entrada dos funcionários', 'cap', '', d => d.aluno !== true]]]
];
const DEGRUPO = { rh: 'rh', sst: 'sst', op: 'op', fin: 'op', com: 'op', doc: 'ges', ges: 'ges', aluno: 'ges' };
/* por perfil: ordem dos grupos, os dois atalhos do meio da barra do celular e os quatro botões grandes. Só aparece o que está liberado; o próximo da lista entra no lugar */
const PERFIL = {
  ges: { ordem: ['dia', 'rh', 'sst', 'op', 'ges'], barra: ['pessoas/', 'painel/'], botoes: ['painel/', 'pessoas/', 'balcao/#entregar', 'admissao/', 'documentos/', 'pedidos/'] },
  rh: { ordem: ['rh', 'dia', 'ges', 'sst', 'op'], barra: ['pessoas/', 'admissao/'], botoes: ['pessoas/', 'admissao/', 'desligamento/', 'pasta/', 'treinamentos/'] },
  tst: { ordem: ['dia', 'sst', 'rh', 'ges', 'op'], barra: ['balcao/#entregar', 'treinamentos/'], botoes: ['balcao/#entregar', 'treinamentos/', 'campo/', 'ocorrencias/'] },
  almox: { ordem: ['dia', 'sst', 'rh', 'ges', 'op'], barra: ['balcao/#entregar', 'balcao/#estoque'], botoes: ['balcao/#entregar', 'ferramentas/#retirada', 'ferramentas/#devolucao', 'balcao/#estoque'] },
  superv: { ordem: ['dia', 'sst', 'op', 'rh', 'ges'], barra: ['campo/', 'ocorrencias/'], botoes: ['campo/', 'ocorrencias/', 'pessoas/', 'alocacao/'] },
  outro: { ordem: ['dia', 'op', 'ges', 'sst', 'rh'], barra: [], botoes: ['alocacao/', 'propostas/', 'documentos/', 'treinamentos/', 'indicadores/'] }
};
const CURTO = { 'balcao/#entregar': 'Entregar', 'balcao/#estoque': 'Estoque', 'painel/': 'Painel', 'campo/': 'Auditar', 'ocorrencias/': 'Ocorrências', 'alocacao/': 'Alocação', 'documentos/': 'Documentos', 'indicadores/': 'Indicadores' };
const S = { v: 'inicio', q: '', f: 'tudo', eu: null, D: {}, mim: null, area: {}, erro: new Set(), menu: [] };
let db = null, d = null, conf = null;
const rhAdm = () => papelMod(d, 'admissao') === 'rh' || d.papel === 'rh', chave = () => PERFIL[d.papel] ? d.papel : GES.includes(d.papel) ? 'ges' : rhAdm() ? 'rh' : 'outro';
function montaMenu() {
  const disp = modsDisp(d), tem = h => disp.some(m => m.href === h), usado = new Set(['balcao/', 'assinaturas/']), G = {};
  MENU.forEach(([id, t, L]) => { G[id] = { id, t, L: L.filter(([h, , , , m, c]) => { const b = m || h; usado.add(b); return (/^[#?]|^assinaturas/.test(b) || tem(b)) && (!c || c(d)); }).map(([h, n, s, i]) => ({ h, n, s, i, novo: h === 'aluno/' && d.aluno !== true })) }; });
  /* módulo novo que ainda não está no mapa acima: entra no grupo onde index.html o colocou */
  disp.filter(m => !usado.has(m.href) && !(m.href === 'direcao/')).forEach(m => { const g = GRUPOS.find(x => x.hrefs.includes(m.href)); G[DEGRUPO[g && g.id] || 'ges'].L.push({ h: m.href, n: m.nome, s: str(m.desc).split(/[:.]/)[0], i: 'doc' }); });
  S.menu = conf.ordem.map(k => G[k]).filter(g => g.L.length);
}
const telas = () => S.menu.flatMap(g => g.L), tela = h => telas().find(x => x.h === h), alvo = x => x.novo ? ' target="_blank" rel="noopener"' : '';
const pega = (L, n, fora = []) => { const o = L.map(tela).filter(Boolean); telas().forEach(x => { if (!/^[#?]/.test(x.h) && !/^assinaturas|#pend/.test(x.h) && !o.includes(x) && L === conf.barra) o.push(x); }); return o.filter(x => !fora.includes(x.h)).slice(0, n); };
const recente = () => { try { return JSON.parse(localStorage.getItem('inicioRec|' + S.eu.uid) || '[]'); } catch (e) { return []; } };
const lembra = h => { try { localStorage.setItem('inicioRec|' + S.eu.uid, JSON.stringify([h, ...recente().filter(x => x !== h)].slice(0, 8))); } catch (e) {} };

/* ---------- leitura: o que é da pessoa primeiro; depois as áreas que ela cuida ou acompanha ---------- */
const FOTO = new Set(['funcionarios', 'treinamentos', 'trein_tipos', 'trein_ext', 'matriculas', 'entregas', 'ferramentas', 'cautelas', 'epis', 'kits']);
const COL = { func: 'funcionarios', av: 'avaliacoes', tt: 'trein_tipos', tr: 'treinamentos', ext: 'trein_ext', oc: 'ocorrencias', campo: 'campo', lic: 'licencas', docs: 'docs', ped: 'pedidos', ent: 'entregas', caut: 'cautelas', epis: 'epis', kits: 'kits', ferr: 'ferramentas', sep: 'epi_separacao', matr: 'matriculas', cursos: 'cursos', admis: 'admissoes', adm: 'admissoes', aut: 'autorizacoes', dec: 'decisoes', matriz: 'matriz_funcao' };
const lista = s => s.docs.map(x => Object.assign({}, x.data(), { id: x.id }));
let lido = {};
/* escuta uma vez e para: se o aparelho leu há pouco, só vem o que mudou */
const umaVez = q => new Promise((ok, no) => { let u = null, fim = false; let ult = null; const t = setTimeout(() => { if (fim) return; fim = true; ult ? ok(ult) : no({ code: 'demorou' }); }, 12000); u = q.onSnapshot(s => { if (fim) return; ult = lista(s); if ((s.metadata && s.metadata.fromCache && navigator.onLine)) return; fim = true; clearTimeout(t); ok(ult); setTimeout(() => u && u(), 0); }, e => { if (!fim) { fim = true; clearTimeout(t); no(e); } }); });
const ler = k => { const c = COL[k] || k; if (!lido[c]) lido[c] = (k === 'ca' ? fetch('ca.json').then(r => r.ok ? r.json() : null).catch(() => null)
  : k === 'trein' ? umaVez(db.collection('treinamentos').where('termino', '>=', new Date(Date.now() - 180 * 864e5).toISOString().slice(0, 10)))
  : k === 'envios' ? umaVez(db.collection('envios_contab').where('status', '==', 'aprovacao'))
  : FOTO.has(c) ? db.cachedGet(c) : umaVez(db.collection(c))).then(L => Array.isArray(L) ? L.filter(x => x.teste !== true) : L).catch(e => { console.warn(c, e && e.code); if (!/permission|revoked|invalid_argument/.test(str(e && e.code))) S.erro.add(c); return null; });
  return lido[c]; };
async function carrega() {
  lido = {}; S.erro = new Set(); const D = {}, p = d.papel, tem = m => temModulo(d, m), chefe = ['admin', 'gerente'].includes(p), K = [];
  const le = (...L) => Promise.all(L.map(async k => { D[k] = await ler(k); }));
  if (tem('treinamentos')) { K.push(le('trein')); if (GES.includes(p)) K.push(le('matr', 'cursos')); } if (tem('documentos')) K.push(le('docs')); if (chefe) K.push(le('aut', 'dec')); if (p === 'admin') K.push(le('matriz'));
  if (tem('admissao')) K.push((async () => { if (chefe) await le('admis'); let a = []; try { const c = await db.doc('config/admissao').get(); a = str((c.data() || {}).aprovEmails).toLowerCase().split(/[,;\s]+/).filter(Boolean); } catch (e) {} D.aprov = a; if (S.eu.email && a.includes(S.eu.email)) await le('envios'); })());
  if (GES.includes(p) || p === 'tst') K.push(le('func', 'campo'));
  /* supervisão: só a própria ficha, para a meta de auditorias; o cadastro dos outros não é lido aqui */
  if (p === 'superv' && d.funcionarioId) K.push((async () => { try { const f = await db.doc('funcionarios/' + d.funcionarioId).get(); D.func1 = f.exists ? [Object.assign({}, f.data(), { id: f.id })] : null; } catch (e) { S.erro.add('ficha'); } await le('campo'); })());
  await Promise.all(K); S.mim = [...P.assinar(D, S.eu), ...P.minhasAud(D.func1 ? Object.assign({}, D, { func: D.func1 }) : D, S.eu)]; pinta();
  for (const a of S.pf.ve) { await Promise.all(P.LE[a].map(async k => { if (!(k in D)) D[k] = (k === 'ped' && !GES.includes(p)) || (['av', 'adm'].includes(k) && !GES.includes(p) && !rhAdm()) ? null : await ler(k); })); try { S.area[a] = P.area(a, D); } catch (e) { console.error(e); S.erro.add(a); S.area[a] = []; } pinta(); }
  if (!D.func && tela('pessoas/')) D.func = await ler('func'); S.D = D; S.ok = true; S.em = Date.now(); pinta(); const c = $('#conn'); c.textContent = S.erro.size ? 'Conexão ruim' : 'Online'; c.className = 'conn ' + (S.erro.size ? 'warn' : 'ok');
}
const minhas = () => [...(S.mim || []), ...S.pf.dono.flatMap(a => S.area[a] || [])], dasAreas = () => S.pf.ve.filter(a => !S.pf.dono.includes(a));

/* ---------- desenho ---------- */
const TIC = { cert: 'cap', doc: 'doc', adm: 'gente', aut: 'esc', mat: 'func', pra: 'cap', aud: 'esc' };
const ABERTAS = []; /* as que têm lista para abrir, pela ordem em que foram desenhadas */
const linhaPend = x => { const i = x.ic || TIC[x.tipo] || 'sino', corpo = `<span class="ico">${ic(i)}</span><span class="m"><b>${esc(x.t)}</b><small${x.k === 'bad' ? ' class="ruim"' : ''}>${esc(x.s || x.det || '')}</small></span><span class="b s">${esc(x.bt)}</span>`;
  if (x.L) return `<button class="row pr" type="button" data-lista="${ABERTAS.push(x) - 1}">${corpo}</button>`; return `<a class="row pr" href="${esc(x.href)}">${corpo}</a>`; };
const cart = L => `<div class="card">${L.map(linhaPend).join('')}</div>`;
const faltou = () => S.ok && S.erro.size ? `<div class="alerta" style="margin-top:12px">Uma parte da lista não carregou agora. Pode faltar pendência aqui.<br><button class="linkb" type="button" data-denovo>Tentar de novo</button></div>` : '';
const naArea = a => S.area[a] ? S.area[a].length : null;
function achados(q) {
  const w = norm(q).split(/\s+/).filter(Boolean), bate = t => { const n = ' ' + norm(t); return w.every(x => n.includes(' ' + x)); }, T = telas().filter(x => bate(x.n + ' ' + x.s)).slice(0, 6), pes = tela('pessoas/'), F = pes && S.D.func ? S.D.func.filter(f => str(f.nome) && bate([f.nome, f.matricula, f.funcao].join(' '))).sort((a, b) => (a.ativo === false) - (b.ativo === false) || str(a.nome).localeCompare(str(b.nome), 'pt')) : [];
  return (T.length ? `<div class="card">${T.map(linhaMenu).join('')}</div>` : '') + (F.length ? `<div class="card" style="margin-top:10px">${F.slice(0, 8).map(f => `<a class="row" href="pessoas/?f=${encodeURIComponent(f.id)}"><span class="ini">${esc(ini(f.nome))}</span><span class="m"><b>${esc(f.nome)}</b><small>${esc([f.funcao, f.area].filter(Boolean).join(', '))}</small></span>${f.ativo === false ? tag('Desligado') : ''}</a>`).join('')}</div>${F.length > 8 ? `<p class="nota">Mais ${F.length - 8}. Escreva o sobrenome para achar logo.</p>` : ''}` : '') || `<div class="card">${vazio(pes && !S.D.func && !S.ok ? 'Procurando…' : 'Nada com esse nome.')}</div>`;
}
const linhaMenu = x => `<a class="row" href="${esc(x.h)}"${alvo(x)} data-tela="${esc(x.h)}"><span class="ico">${ic(x.i)}</span><span class="m"><b>${esc(x.n)}</b><small>${esc(x.s)}</small></span>${ic('seta')}</a>`;
const T = {
  inicio: { tit: () => 'Olá, ' + str(S.eu.nome).split(' ')[0], html() {
    const M = minhas(), R = dasAreas(), pes = !!tela('pessoas/'), bot = pega(conf.botoes, 4), rec = recente().map(tela).filter(x => x && !bot.includes(x)).slice(0, 4);
    return `${busca(pes ? 'Achar uma pessoa ou uma tela' : 'Achar uma tela', 'q', { v: S.q })}<div id="res" style="margin-top:10px">${S.q.trim() ? achados(S.q) : ''}</div>
      <div class="painel" id="resto" ${S.q.trim() ? 'hidden' : ''}>${sec('Esperando você', S.mim ? tag(M.length || 'Nada', M.length ? 'bad' : 'ok') : '', `${M.length ? cart(M.slice(0, 5)) : `<div class="card">${vazio(S.mim ? 'Tudo em dia.' : 'Procurando o que falta…')}</div>`}${M.length > 5 ? `<button class="b g" type="button" style="margin-top:10px" data-v="pend">Ver as ${M.length}</button>` : ''}${faltou()}`)}
      ${sec('Ir direto', '', `<div class="acoes dois2">${bot.map(x => `<a href="${esc(x.h)}" data-tela="${esc(x.h)}"><span class="ico">${ic(x.i)}</span>${esc(x.n)}</a>`).join('')}</div>${rec.length ? `<p class="nota" style="margin:14px 0 6px">Abertas por último</p><div class="rec">${rec.map(x => `<a class="b s" href="${esc(x.h)}" data-tela="${esc(x.h)}">${esc(x.n)}</a>`).join('')}</div>` : ''}`)}
      ${R.length ? `<div class="tudo">${sec('Falta resolver nas áreas', '', `<div class="nums areas">${R.map(a => { const n = naArea(a), r = (S.area[a] || []).some(x => x.k === 'bad'); return `<button type="button" data-v="pend" data-fil="${a}" class="${r ? 'bad' : ''}"><b>${n == null ? '…' : n}</b>${esc(P.AREAS[a])}</button>`; }).join('')}</div>`)}</div>` : ''}</div>`; },
    res: () => { $('#resto').hidden = !!S.q.trim(); return S.q.trim() ? achados(S.q) : ''; } },
  pend: { tit: () => 'Pendências', html() {
    const M = minhas(), R = dasAreas(), C0 = [['tudo', 'Tudo'], ['mim', 'Esperando você ' + M.length], ...R.map(a => [a, P.AREAS[a] + (naArea(a) == null ? '' : ' ' + naArea(a))])], f = C0.some(x => x[0] === S.f) ? S.f : 'tudo', q = k => f === 'tudo' || f === k, carr = `<div class="card">${vazio('Carregando…')}</div>`;
    return `${R.length ? chips(C0, 'f', f) : ''}${faltou()}${q('mim') ? sec('Esperando você', '', S.mim ? (M.length ? cart(M) : `<div class="card">${vazio('Tudo em dia.')}</div>`) : carr) : ''}${R.filter(q).map(a => sec(esc(P.AREAS[a]), '', S.area[a] ? (S.area[a].length ? cart(S.area[a]) : `<div class="card">${vazio('Nada faltando.')}</div>`) : carr)).join('')}
      <p class="nota"><a href="assinaturas/#env">O que você enviou e ainda espera outra pessoa</a></p>`; } },
  menu: { tit: () => 'Menu', html() { return `${busca('Achar uma tela', 'q', { v: S.q })}<div id="res">${this.corpo()}</div>`; },
    corpo() { const q = norm(S.q), ok = x => !q || norm(x.n + ' ' + x.s).includes(q), G = S.menu.map(g => ({ g, L: g.L.filter(ok) })).filter(x => x.L.length);
      return (G.map(({ g, L }) => `<section class="area" id="g-${g.id}"><h2>${g.t}</h2><div class="card">${L.map(linhaMenu).join('')}</div></section>`).join('') ? `<div class="mcol">${G.map(({ g, L }) => `<section class="area" id="g-${g.id}"><h2>${g.t}</h2><div class="card">${L.map(linhaMenu).join('')}</div></section>`).join('')}</div>` : `<div class="card" style="margin-top:12px">${vazio('Nenhuma tela com esse nome.')}</div>`) + `<p class="nota" style="margin-top:20px"><a href="?antigo=1">Usar o início antigo</a></p>`; }, res() { return this.corpo(); } }
};
const INI = () => ({ k: 'inicio', nome: 'Início', ic: 'casa', ...(d.papel === 'almox' ? { href: 'balcao/' } : {}) }), PEND_H = () => d.papel === 'almox' ? { href: 'balcao/#pend' } : { n: minhas().length };
const item = x => ({ k: x.h, nome: CURTO[x.h] || x.n, ic: x.i, href: x.h });
const BAIXO = () => { const b = pega(conf.barra, 2).map(item); return [INI(), ...b.slice(0, 1), { k: 'pend', nome: 'Pendências', ic: 'sino', ...PEND_H() }, ...b.slice(1), { k: 'menu', nome: 'Menu', ic: 'menu' }]; };
const LADO = () => [INI(), { k: 'pend', nome: 'Pendências', ic: 'sino', ...PEND_H() }, ...pega([...new Set([...conf.barra, ...conf.botoes])], 5).map(item), { k: 'menu', nome: 'Menu', ic: 'menu' }];
function moldura() { $('#tit').textContent = T[S.v].tit(); menus(LADO(), BAIXO(), S.v); }
function desenha() { const a = document.activeElement, id = a && a.id && $('#tela').contains(a) ? a.id : '', s = id ? a.selectionStart : null; ABERTAS.length = 0; moldura(); $('#tela').innerHTML = T[S.v].html(); $('#avisos').hidden = S.v === 'pend'; const c = $('#tela .chips .on'); if (c) c.parentElement.scrollLeft = c.offsetLeft - 40; const n = id && document.getElementById(id); if (n) { n.focus({ preventScroll: true }); try { n.setSelectionRange(s, s); } catch (e) {} } }
/* dentro da lista, só vira atalho o que o perfil abre */
const abreOk = h => { const b = str(h).split(/[?#]/)[0]; return b === 'assinaturas/' || modsDisp(d).some(m => m.href === b); };
let espera = false; function pinta() { const j = $('#jan'); if (j && !j.hidden) { espera = true; return moldura(); } espera = false; desenha(); }
function abreLista(x) {
  abrir(x.t, `<p class="nota" style="margin:0 0 10px">${esc(x.s)}</p><div class="card">${x.L.slice(0, 200).map(([n, s, h]) => h && abreOk(h) ? `<a class="row" href="${esc(h)}"><span class="m"><b>${esc(n)}</b><small>${esc(s)}</small></span>${ic('seta')}</a>` : `<div class="row"><span class="m"><b>${esc(n)}</b><small>${esc(s)}</small></span></div>`).join('')}</div>${x.L.length > 200 ? `<p class="nota">E mais ${x.L.length - 200}.</p>` : ''}${abreOk(x.href) ? `<a class="b p g" style="margin-top:12px" href="${esc(x.href)}">Abrir ${esc((telas().find(t => t.h === x.href) || telas().find(t => t.h === x.href.split(/[?#]/)[0]) || { n: 'a tela' }).n)}</a>` : ''}`, () => { if (espera) pinta(); });
}
function ir(v, f) { S.v = T[v] ? v : 'inicio'; S.q = ''; S.f = f || 'tudo'; fechar(); if (location.hash.slice(1) !== S.v) history.pushState(null, '', location.pathname + '#' + S.v); desenha(); scrollTo(0, 0); }
/* endereços antigos continuam valendo: #g=rh abre o menu na parte do RH; ?areas=1 abre o menu */
function rota() { const h = location.hash.slice(1), g = (h.match(/^g=(\w+)/) || [])[1]; S.v = g ? 'menu' : T[h] ? h : /[?&]areas=1/.test(location.search) ? 'menu' : 'inicio'; return g && DEGRUPO[g]; }
addEventListener('popstate', () => { if (!db) return; fechar(); const g = rota(); S.q = ''; desenha(); const el = g && $('#g-' + g); el ? el.scrollIntoView() : scrollTo(0, 0); });
document.addEventListener('click', e => { if (!db) return; const t = e.target.closest('[data-tela]'); if (t) lembra(t.dataset.tela); const a = e.target.closest('a[href^="#"]'); if (a && T[a.getAttribute('href').slice(1)]) { e.preventDefault(); return ir(a.getAttribute('href').slice(1)); }
  const b = e.target.closest('button'); if (!b) return; const s = b.dataset; if (s.v) return ir(s.v, s.fil); if (s.f) { S.f = s.f; return desenha(); } if (s.lista) return abreLista(ABERTAS[+s.lista]); if ('denovo' in s) { S.ok = false; S.mim = null; S.area = {}; desenha(); carrega(); } });
document.addEventListener('input', e => { if (e.target.id !== 'q' || !T[S.v].res) return; S.q = e.target.value; $('#res').innerHTML = T[S.v].res(); });
document.addEventListener('keydown', e => { if (e.key !== 'Enter' || e.target.id !== 'q' || !S.q.trim()) return; const a = $('#res a.row'); if (a) { e.target.blur(); a.click(); } });
/* voltou para o Início depois de resolver algo: lê de novo */
const volta = () => { if (S.ok && document.visibilityState === 'visible' && Date.now() - S.em > 20000) { S.ok = false; carrega(); } };
document.addEventListener('visibilitychange', volta); addEventListener('pageshow', e => { if (e.persisted && S.ok) { S.ok = false; carrega(); } });

(async () => {
  db = await window.claude.use('db'); const F = window.__FB; d = F.perfil || {}; S.eu = { nome: str(F.nome), email: str(F.email).toLowerCase(), uid: F.uid, papel: d.papel, tem: m => temModulo(d, m) };
  /* quem é do almoxarifado começa no balcão; em Menu, Todas as áreas do app, volta para cá (?areas=1) */
  if (d.papel === 'almox' && !location.hash && !/[?&]areas=1/.test(location.search)) return location.replace('balcao/');
  conf = PERFIL[chave()]; S.pf = P.perfil(d.papel, rhAdm()); montaMenu(); const g = rota(); if (d.papel === 'almox' && S.v !== 'menu') return location.replace('balcao/' + (S.v === 'pend' ? '#pend' : '')); desenha(); const el = g && $('#g-' + g); if (el) el.scrollIntoView();
  pedirTermo(db); renderPush(); if (d.papel !== 'almox') carrega(); else { S.mim = []; if (tela('pessoas/')) S.D.func = await ler('func'); S.ok = true; S.em = Infinity; const c = $('#conn'); c.textContent = 'Online'; c.className = 'conn ok'; }
})();
})();
