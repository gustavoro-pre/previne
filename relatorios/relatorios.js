/* Relatórios num lugar só: escolher, filtrar, conferir na tela e baixar em Excel ou PDF com o cabeçalho da Previne (rel.js).
   A lista e as contas de cada relatório estão em lista.js. Só aparece o que a pessoa já pode ver na tela de origem; as regras do banco continuam valendo.
   Endereço: #<id do relatório>. ?q= busca e ?per= período servem para outra tela mandar a pessoa já filtrada. */
(() => {
const { $, $$, esc, str, norm, hoje, maisDias, fmtD, pl, ic, tag, busca, chips, vazio, aviso, abrir, fechar, menus } = window.UI, { R, T, G } = window.RELS, C = window.CONTAS;
const S = { r: null, g: '', q: '', f: {}, max: 60, D: {}, erro: '', L: null }; let db = null, p = null, yl = 0;

/* ---------- quem vê o quê: o mesmo acesso das telas de origem (index.html, MODS e EXTRA) ---------- */
const MOD = { 'treinamentos/': 'treinamentos', 'matriz/': 'treinamentos', 'alocacao/': 'alocacao' };
const GES = ['admin', 'gerente', 'gestao'], LER_PES = [...GES, 'rh', 'tst', 'almox'];
function quem(F) {
  const d = F.perfil || {}, papel = d.papel || 'nenhum', mod = m => F.papelEm(m) !== 'nenhum', rh = F.papelEm('admissao') === 'rh' || GES.includes(papel) || papel === 'rh';
  return { in: (...L) => L.includes(papel), mod, rh, sal: d.verSalarios === true, rank: d.verRanking === true, custo: [...GES, 'tst', 'rh'].includes(papel), edita: ['admin', 'gestao', 'editor'].includes(F.papelEm('documentos')),
    pag: h => h === 'pessoas/' ? LER_PES.includes(papel) || rh : MOD[h] ? mod(MOD[h]) : mod('ferramentas') && F.podePagina(papel, h) };
}
const meus = () => R.filter(r => r.ok(p)), telas = () => T.filter(t => t[4](p));
const colunas = r => typeof r.cols === 'function' ? r.cols(p) : r.cols;

/* ---------- leitura: cada coleção uma vez; se uma falhar, o relatório não sai pela metade ---------- */
const COL = { func: 'funcionarios', adm: 'admissoes', av: 'avaliacoes', advert: 'advertencias', vagas: 'vagas', tt: 'trein_tipos', tr: 'treinamentos', ext: 'trein_ext', pad: 'padroes', preg: 'padrao_reg', oc: 'ocorrencias', campo: 'campo', apad: 'apadrinhamento', ent: 'entregas', caut: 'cautelas', kits: 'kits', epis: 'epis', ferr: 'ferramentas', ped: 'pedidos', ab: 'abastecimentos', man: 'manutencoes', vei: 'veiculos', docs: 'docs', areas: 'areas', lic: 'licencas', leg: 'legais', folha: 'folha' };
const FOTO = new Set(['funcionarios', 'treinamentos', 'trein_tipos', 'trein_ext', 'entregas', 'ferramentas', 'cautelas', 'epis', 'kits', 'padrao_reg', 'folha']);
const umaVez = q => new Promise((ok, no) => { let u = null, fim = false; const t = setTimeout(() => { if (!fim) { fim = true; u && u(); no({ code: 'unavailable' }); } }, 15000);
  u = q.onSnapshot(s => { if (fim || (s.metadata.fromCache && navigator.onLine)) return; fim = true; clearTimeout(t); ok(s.docs.map(x => Object.assign({}, x.data(), { id: x.id }))); setTimeout(() => u && u(), 0); }, e => { if (!fim) { fim = true; clearTimeout(t); no(e); } }); });
const lido = {}, ler = k => lido[k] || (lido[k] = (k === 'ca' ? fetch('../ca.json').then(r => r.ok ? r.json() : null).catch(() => null)
  : k === 'docs' && !p.edita ? umaVez(db.collection('docs').where('restrito', '==', false)) : FOTO.has(COL[k]) ? db.cachedGet(COL[k]) : umaVez(db.collection(COL[k])))
  .then(v => { S.D[k] = Array.isArray(v) ? v.filter(x => x.teste !== true) : v; }).catch(e => { delete lido[k]; throw e; }));
async function carrega() {
  const r = S.r; S.L = null; S.erro = ''; pinta();
  /* "?" no fim: só lê quem pode (quem saiu e só aparece na folha entra na conta do turnover, como no Painel da gestão) */
  const K = r.le.filter(k => !k.endsWith('?') || (k === 'folha?' && p.sal)).map(k => k.replace('?', ''));
  try { await Promise.all(K.map(ler)); if (S.r !== r) return; S.em = new Date(); const c = $('#conn'); c.textContent = 'Online'; c.className = 'conn ok'; conta(); }
  catch (e) { console.warn('relatório', r.id, e); if (S.r !== r) return; S.erro = /permission|invalid_argument|revoked/.test(str(e && e.code)) ? 'O seu acesso não abre estes dados.' : 'Não deu para carregar tudo agora. Sem os dados completos o relatório não sai.'; }
  pinta();
}

/* ---------- filtros ---------- */
const PER = { mes: 'Este mês', ant: 'Mês passado', tri: 'Últimos 3 meses', ano: 'Este ano', anop: 'Ano passado', tudo: 'Tudo', livre: 'Escolher datas' };
function faixa(f) {
  const h = hoje(), m = h.slice(0, 7), M = n => C.meses(n + 1, h)[0], a = +h.slice(0, 4);
  return f.per === 'mes' ? [m + '-01', C.fimMes(m)] : f.per === 'ant' ? [M(1) + '-01', C.fimMes(M(1))] : f.per === 'tri' ? [M(2) + '-01', C.fimMes(m)] : f.per === 'ano' ? [a + '-01-01', a + '-12-31'] : f.per === 'anop' ? [a - 1 + '-01-01', a - 1 + '-12-31'] : f.per === 'livre' ? [f.de || '2000-01-01', f.ate || '2100-12-31'] : ['2000-01-01', '2100-12-31'];
}
const mesesDe = ([a, b]) => { const L = [], h = hoje(); let x = a < '2010-01-01' ? '2010-01' : a.slice(0, 7); const fim = (b > h ? h : b).slice(0, 7); while (x <= fim && L.length < 260) { L.push(x); x = C.mais(C.fimMes(x), 1).slice(0, 7); } return L; };
const sitDe = r => r.sit && (r.sit.op.find(o => o[0] === S.f.sit) || r.sit.op[0]);
function conta() {
  const r = S.r, fx = faixa(S.f); let L = r.linhas(S.D, { meses: mesesDe(fx) }, p); S.todas = L;
  if (r.data != null && S.f.per !== 'tudo') L = L.filter(l => l[r.data] && l[r.data] >= fx[0] && l[r.data] <= fx[1]);
  const A = r.area != null ? [...new Set(S.todas.map(l => l[r.area]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt')) : []; S.areas = A; if (S.f.area && !A.includes(S.f.area)) A.unshift(S.f.area);
  if (S.f.area) L = L.filter(l => l[r.area] === S.f.area); if (r.sit) L = L.filter(sitDe(r)[2]);
  const w = norm(S.f.q).split(/\s+/).filter(Boolean); if (w.length) L = L.filter(l => { const t = norm(l.map(x => x == null ? '' : x).join(' ')); return w.every(x => t.includes(x)); }); S.L = L;
}
const filtroTxt = () => { const r = S.r, f = S.f, fx = faixa(f); return [r.per ? (f.per === 'tudo' ? 'Período: todo' : 'Período: ' + (fx[0] < '2000-01-02' ? 'até ' : fmtD(fx[0])) + (fx[1] > '2100' ? ' em diante' : (fx[0] < '2000-01-02' ? '' : ' a ') + fmtD(fx[1]))) : 'Posição em ' + fmtD(hoje()), f.area && 'Área: ' + f.area, r.sit && 'Situação: ' + sitDe(r)[1], f.q.trim() && 'Busca: ' + f.q.trim()].filter(Boolean).join(' · '); };

/* ---------- baixar ---------- */
const celular = () => { try { return matchMedia('(pointer:coarse)').matches && !!navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] }); } catch (e) { return false; } };
const guarda = (blob, nome) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); aviso('Arquivo baixado.'); };
/* no celular o arquivo pronto pode ir direto para o WhatsApp ou e-mail, pelo menu de compartilhar do aparelho */
function entrega(blob, nome) {
  if (!celular()) return guarda(blob, nome);
  abrir('Arquivo pronto', `<p class="nota" style="margin:0 0 14px">${esc(nome)}</p><div style="display:grid;gap:10px"><button class="b p" type="button" id="ar-env">Enviar por WhatsApp ou e-mail</button><button class="b" type="button" id="ar-gua">Guardar no aparelho</button></div>`);
  $('#ar-gua').onclick = () => { fechar(); guarda(blob, nome); };
  $('#ar-env').onclick = () => navigator.share({ files: [new File([blob], nome, { type: blob.type })] }).then(fechar, e => { if (e && e.name === 'AbortError') return; fechar(); guarda(blob, nome); });
}
async function gera(formato, b) {
  const r = S.r, L = S.L; if (!L || !L.length) return aviso('Não há linhas para baixar com estes filtros.', { mal: 1 }); const t = b.textContent; $$('[data-fmt]').forEach(x => { x.disabled = true; }); b.textContent = 'Gerando…';
  try { await window.PrevRel.exportar({ modelo: r.modelo, titulo: r.n, arquivo: r.n.normalize('NFD').replace(/[\u0300-\u036f()]/g, ''), cols: colunas(r).map(([t, tipo, fora], i) => ({ t, soma: !fora, tipo: tipo || 'txt', w: largura(t, tipo, L, i), wrap: !tipo })), linhas: L, filtros: filtroTxt(), totais: !!r.soma, formato, entregar: entrega }); }
  catch (e) { console.error(e); aviso(navigator.onLine ? 'Não deu para gerar o arquivo. Tente de novo.' : 'Sem internet não dá para gerar o arquivo.', { mal: 1 }); }
  $$('[data-fmt]').forEach(x => { x.disabled = false; }); b.textContent = t;
}
const largura = (t, tipo, L, i) => tipo === 'data' ? 12 : tipo === 'brl' ? 15 : tipo ? 12 : Math.min(44, Math.max(10, t.length + 3, ...L.slice(0, 300).map(l => str(l[i]).length + 2)));

/* ---------- desenho ---------- */
const val = (v, t) => v == null || v === '' ? '' : t === 'data' ? fmtD(v) : t === 'brl' ? (+v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : t === 'int' || t === 'num' ? (+v).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : str(v);
const numero = t => ['int', 'num', 'brl'].includes(t), RUIM = /^(vencid[oa]|atrasada|nunca fez|falta (assinar|epi)|passou da data|abaixo do m[íi]nimo|em aberto|aberta)$/i, AVI = /^(vence em|falta (a nota|o de acordo|o n[úu]mero)|sem data)/i;
const marca = v => { const t = str(v); return RUIM.test(t) ? tag(esc(t), 'bad') : AVI.test(t) ? tag(esc(t), 'warn') : esc(t); };
const ICO = { rh: 'gente', sst: 'cap', epi: 'epi', op: 'cal', doc: 'pasta' };
const rec = () => { try { return JSON.parse(localStorage.getItem('relRec|' + S.uid) || '[]'); } catch (e) { return []; } }, lembra = id => { try { localStorage.setItem('relRec|' + S.uid, JSON.stringify([id, ...rec().filter(x => x !== id)].slice(0, 4))); } catch (e) {} };
const linR = r => `<a class="row" href="#${r.id}"><span class="ico">${ic(ICO[r.g])}</span><span class="m"><b>${esc(r.n)}</b><small>${esc(r.s)}</small></span>${ic('seta')}</a>`;
const linT = t => `<a class="row" href="../${esc(t[3])}"><span class="ico">${ic(ICO[t[0]])}</span><span class="m"><b>${esc(t[1])}</b><small>${esc(t[2])}, em outra tela</small></span>${ic('seta')}</a>`;
function corpoLista() {
  const w = norm(S.q).split(/\s+/).filter(Boolean), bate = (...x) => { const t = norm(x.join(' ')); return w.every(y => t.includes(y)); }, A = meus().filter(r => bate(r.n, r.s, G[r.g], colunas(r).map(c => c[0]).join(' '))), B = telas().filter(t => bate(t[1], t[2], G[t[0]])), gs = Object.keys(G).filter(g => !S.g || S.g === g || w.length);
  const ult = !w.length && !S.g ? rec().map(id => meus().find(r => r.id === id)).filter(Boolean) : [];
  const H = gs.map(g => [g, A.filter(r => r.g === g), B.filter(t => t[0] === g)]).filter(x => x[1].length + x[2].length);
  return (ult.length ? `<section class="area"><h2>Abertos por último</h2><div class="card">${ult.map(linR).join('')}</div></section>` : '') + (H.length ? `<div class="mcol">${H.map(([g, a, b]) => `<section class="area"><h2>${G[g]}</h2><div class="card">${a.map(linR).join('')}${b.map(linT).join('')}</div></section>`).join('')}</div>` : `<div class="card" style="margin-top:14px">${vazio('Nenhum relatório com esse nome.')}</div>`);
}
function lista() {
  const gs = [...new Set([...meus().map(r => r.g), ...telas().map(t => t[0])])], n = Object.keys(G).filter(g => gs.includes(g)); if (!gs.length) return `<div class="card">${vazio('Nenhum relatório liberado para o seu acesso.')}</div>`;
  return `${busca('Achar um relatório', 'q', { v: S.q })}${n.length > 1 ? chips([['', 'Todos'], ...n.map(g => [g, G[g]])], 'g', S.q.trim() ? null : S.g) : ''}<div id="res">${corpoLista()}</div>`;
}
const op = (L, v) => L.map(([k, n]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(n)}</option>`).join('');
function resultado() {
  const r = S.r, K = colunas(r), L = S.L;
  if (S.erro) return `<div class="card">${vazio(esc(S.erro))}</div><button class="b g" type="button" style="margin-top:10px" data-denovo>Tentar de novo</button>`; if (!L) return `<div class="card">${vazio('Carregando os dados…')}</div>`;
  const soma = r.soma ? K.map(([t, k, fora], i) => numero(k) && i && !fora ? [t, k, L.reduce((a, l) => a + (+l[i] || 0), 0)] : null) : [], ult = K.length - 1, tit = r.tit || 0, sub = r.sub || [1, 2, 3];
  const destaque = soma.filter(Boolean).filter(x => x[1] === 'brl').slice(0, 3);
  const cab = `<div class="res"><h2>${pl(L.length, 'linha', 'linhas')}</h2>${destaque.length ? `<p class="nota">${destaque.map(x => esc(x[0]) + ': <b>' + val(x[2], 'brl') + '</b>').join(' &nbsp; ')}</p>` : ''}</div>`;
  if (!L.length) return cab + `<div class="card">${vazio(S.todas.length ? 'Nada com estes filtros. Mude o período ou a situação.' : 'Ainda não há registros.')}</div>`;
  const V = L.slice(0, S.max);
  return cab + `<div class="card cartoes">${V.map((l, n) => `<button class="row" type="button" data-l="${n}"><span class="m"><b>${esc(val(l[tit], K[tit][1]) || 'Sem nome')}</b><small>${sub.filter(i => i < K.length && l[i] != null && l[i] !== '').map(i => K[i][0] !== 'Data' && (numero(K[i][1]) || K[i][1] === 'data') ? `${esc(K[i][0])}: ${esc(val(l[i], K[i][1]))}` : K[i][1] ? esc(val(l[i], K[i][1])) : marca(l[i])).join(' &nbsp; ')}</small></span>${ic('seta')}</button>`).join('')}</div>
    <div class="tab" tabindex="0" role="region" aria-label="${esc(r.n)}"><table><thead><tr>${K.map(([t, k]) => `<th class="${numero(k) ? 'n' : ''}">${esc(t)}</th>`).join('')}</tr></thead><tbody>${V.map(l => `<tr>${K.map(([, k], i) => `<td class="${numero(k) ? 'n' : k === 'data' ? 'd' : ''}">${k ? esc(val(l[i], k)) : marca(l[i])}</td>`).join('')}</tr>`).join('')}</tbody>${r.soma ? `<tfoot><tr>${K.map(([, k], i) => `<td class="${numero(k) ? 'n' : ''}">${i ? soma[i] ? esc(val(soma[i][2], k)) : '' : 'Total'}</td>`).join('')}</tr></tfoot>` : ''}</table></div>
    ${L.length > S.max ? `<button class="b g" type="button" style="margin-top:10px" data-mais>Mostrar mais ${Math.min(200, L.length - S.max)}</button>` : ''}`;
}
const baixar = () => `<div class="pe"><div class="m"><b>Baixar</b></div><button class="b" type="button" data-fmt="pdf" ${S.L && S.L.length ? '' : 'disabled'}>PDF</button><button class="b p" type="button" data-fmt="xlsx" ${S.L && S.L.length ? '' : 'disabled'}>Excel</button></div>`;
function relatorio() {
  const r = S.r, f = S.f;
  return `<p class="nota" style="margin:0 0 12px">${esc(r.s)}.</p>${busca('Nome, item ou palavra', 'fq', { v: f.q })}
    <div class="fil">${r.per ? `<label class="camp">Período<select id="f-per">${op(Object.entries(PER).filter(([k]) => !(r.meses && k === 'tudo')), f.per)}</select></label>` : ''}${f.per === 'livre' ? `<label class="camp">De<input type="date" id="f-de" value="${esc(f.de)}"></label><label class="camp">Até<input type="date" id="f-ate" value="${esc(f.ate)}"></label>` : ''}
    ${r.sit ? `<label class="camp">Situação<select id="f-sit">${op(r.sit.op, f.sit)}</select></label>` : ''}${r.area != null ? `<label class="camp">Área<select id="f-area">${op([['', 'Todas'], ...(S.areas || []).map(a => [a, a])], f.area)}</select></label>` : ''}</div>
    <div id="saida">${resultado()}</div><div id="rodape">${baixar()}</div>${r.tela ? `<p class="nota orig"><a href="../${esc(r.tela)}">Ver na tela de origem</a></p>` : ''}`;
}
const INI = () => p.in('almox') ? '../balcao/' : '../', LADO = () => [{ k: 'ini', nome: 'Início', ic: 'casa', href: INI() }, { k: 'pend', nome: 'Pendências', ic: 'sino', href: p.in('almox') ? '../balcao/#pend' : '../#pend' }, { k: 'rel', nome: 'Relatórios', ic: 'doc', href: './' }, { k: 'menu', nome: 'Menu', ic: 'menu', href: '../?areas=1' }];
function pinta() { const a = document.activeElement, id = a && a.id && $('#tela').contains(a) ? a.id : '', s = id && a.type === 'search' ? a.selectionStart : null; $('#tit').textContent = S.r ? S.r.n : 'Relatórios'; document.title = (S.r ? S.r.n + ' · ' : '') + 'Relatórios · PREVINE'; $('#volta').hidden = !S.r; $('#volta').innerHTML = ic('volta'); menus(LADO(), LADO(), 'rel'); $('#tela').innerHTML = S.r ? relatorio() : lista(); const n = id && document.getElementById(id); if (n) { n.focus({ preventScroll: true }); if (s != null) n.setSelectionRange(s, s); } }
const muda = () => { S.max = 60; if (S.L || S.todas) { conta(); } };

/* ---------- rota e toques ---------- */
function rota() {
  const id = location.hash.slice(1), r = meus().find(x => x.id === id); fechar(); if (!r) { S.r = null; S.L = null; if (id) history.replaceState(null, '', location.pathname); pinta(); return scrollTo(0, yl); }
  if (S.r === r) return; if (!S.r) yl = scrollY; const u = new URLSearchParams(location.search); S.r = r; S.todas = null; S.areas = []; S.max = 60; S.f = { per: PER[u.get('per')] ? u.get('per') : r.per || 'tudo', de: maisDias(-30), ate: hoje(), area: '', sit: r.sit ? r.sit.pad : '', q: u.get('q') || '' }; lembra(r.id); scrollTo(0, 0); carrega();
}
addEventListener('hashchange', () => db && rota());
document.addEventListener('click', e => {
  if (!db) return; const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (b.id === 'volta') { location.hash = ''; return; } if ('g' in d) { S.g = d.g; S.q = ''; return pinta(); } if ('denovo' in d) return carrega(); if ('mais' in d) { S.max += 200; $('#saida').innerHTML = resultado(); return; } if (d.fmt) return gera(d.fmt, b);
  if (d.l) { const l = S.L[+d.l], K = colunas(S.r); abrir(val(l[S.r.tit || 0], K[S.r.tit || 0][1]) || S.r.n, `<div class="card pad"><div class="dl">${K.map(([t, k], i) => l[i] == null || l[i] === '' ? '' : `<div><small>${esc(t)}</small><b>${esc(val(l[i], k))}</b></div>`).join('')}</div></div>`); }
});
let tq = 0; document.addEventListener('input', e => { const i = e.target; if (i.id === 'q') { S.q = i.value; $('#res').innerHTML = corpoLista(); $$('.chips button').forEach(b => b.classList.toggle('on', !S.q.trim() && b.dataset.g === S.g)); }
  if (i.id === 'fq') { S.f.q = i.value; clearTimeout(tq); tq = setTimeout(() => { if (!S.r || !S.todas) return; muda(); $('#saida').innerHTML = resultado(); $('#rodape').innerHTML = baixar(); }, 200); } });
document.addEventListener('change', e => { const k = { 'f-per': 'per', 'f-de': 'de', 'f-ate': 'ate', 'f-sit': 'sit', 'f-area': 'area' }[e.target.id]; if (!k) return; S.f[k] = e.target.value; if (S.todas) muda(); pinta(); });
document.addEventListener('keydown', e => { if (e.key !== 'Enter') return; if (e.target.id === 'q' && S.q.trim()) { const a = $('#res a.row'); if (a) { e.target.blur(); a.click(); } } });

(async () => { db = await window.claude.use('db'); const F = window.__FB; S.uid = F.uid; p = quem(F); const c = $('#conn'); c.textContent = 'Online'; c.className = 'conn ok'; rota(); })();
})();
