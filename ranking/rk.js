/* Ranking por funcionário, em três listas separadas: faltas, atrasos e atestados. Nunca somadas numa nota só.
   Dado: freq_rank/AAAA, gravado pelo robô do RHiD (repositório privado). Só lê quem tem a permissão 'Vê ranking' no cadastro de usuário:
   quem barra é a regra do Firestore, não esta tela. Perfil (administrador, gestão, gerente, RH) não basta.
   Atestado: só quantidade e dias. Motivo, CID e documento não existem neste dado. */
"use strict";
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = v => v == null ? '' : String(v), fmtD = s => { const p = str(s).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : '—'; }, dm = s => str(s).slice(8, 10) + '/' + str(s).slice(5, 7);
const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'], mesNome = m => MES[+m.slice(5) - 1] + ' de ' + m.slice(0, 4), mesC = m => MES[+m.slice(5) - 1].slice(0, 3) + '/' + m.slice(2, 4);
const pl = (n, a, b) => n + ' ' + (n === 1 ? a : b), pct = v => (Math.round(v * 1000) / 10).toLocaleString('pt-BR') + '%', hmin = m => m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + String(m % 60).padStart(2, '0') : '');
const C = ['pv', 'fa', 'fc', 'av', 'la', 'lm', 'ad', 'an'], MIN = 30; /* mínimo de dias para entrar na ordem por percentual */
const D = { p: [], ate: '', em: '', meses: [] }; const V = { tab: 'fa', per: '', area: '', fun: '', quem: 'A', ord: { fa: 'n', la: 'n', at: 'n' }, tudo: false }; let db = null;
const ABA = {
  fa: { t: 'Quem mais falta', un: ['falta', 'faltas'], n: o => o.fa, k: ['pelo número', 'pelo % dos dias'], b: o => o.pv ? o.fa / o.pv : 0, base: o => o.pv, val: (o, x) => x ? pct(o.fa / o.pv) : o.fa, sub: (o, x) => x ? pl(o.fa, 'falta', 'faltas') : o.pv ? pct(o.fa / o.pv) + ' dos dias' : '',
    como: t => `Falta é o dia de escala sem ponto, sem passagem na roleta e sem justificativa no RHiD. Quem não veio no primeiro período e trabalhou o resto do dia também conta como uma falta. Atestado, férias, INSS, folga e abono não contam. Dez dias de escala seguidos ou mais ficam à parte, mais abaixo.` },
  la: { t: 'Quem mais se atrasa', un: ['atraso', 'atrasos'], n: o => o.la, k: ['pelo número', 'pelo % dos dias'], b: o => o.av ? o.la / o.av : 0, base: o => o.av, val: (o, x) => x ? pct(o.la / o.av) : o.la, sub: (o, x) => (x ? pl(o.la, 'atraso', 'atrasos') : o.av ? pct(o.la / o.av) + ' dos dias' : '') + '<br>média ' + Math.round(o.lm / o.la) + ' min',
    como: t => `Atraso é a entrada na roleta mais de ${t} minutos depois do início da escala do RHiD, até 2 horas. Sem roleta no dia, vale o atraso do RHiD. Não conta quando cinco ou mais pessoas chegam no mesmo minuto (ônibus ou fila) nem quando a pessoa entra mais tarde para cumprir as 11 horas de descanso.` },
  at: { t: 'Quem mais dá atestado', un: ['atestado', 'atestados'], n: o => o.an, k: ['pela quantidade', 'pelos dias'], b: o => o.ad, base: () => MIN, val: (o, x) => x ? pl(o.ad, 'dia', 'dias') : o.an, sub: (o, x) => x ? pl(o.an, 'atestado', 'atestados') : pl(o.ad, 'dia', 'dias'),
    como: t => `Atestado é ausência justificada e não é falta. Aqui aparecem só a quantidade e os dias de escala, sem motivo e sem CID. Dias seguidos lançados no RHiD contam como um atestado. INSS e afastamentos de 15 dias ou mais ficam à parte, mais abaixo.` }
};
const PQ = { antes: 'antes do primeiro dia de trabalho na roleta', pedido: 'abono pedido e ainda não lançado', roleta: 'passou na roleta nesse dia', ponte: 'feriado ou ponte para a maioria', troca: 'trabalhou na folga do dia ao lado' };
let tt; const toast = (t, k) => { const e = $('#toast'); e.textContent = t; e.className = 'show ' + (k || ''); clearTimeout(tt); tt = setTimeout(() => e.className = '', 3200); };
const meses = () => V.per === 'ano' ? D.meses : V.per === 'tri' ? D.meses.slice(-3) : [V.per];
const soma = (p, M) => { const o = {}; C.forEach((c, i) => o[c] = M.reduce((a, m) => a + ((p.m[m] || [])[i] || 0), 0)); return o; };
const perNome = () => V.per === 'ano' ? 'ano de ' + D.meses[D.meses.length - 1].slice(0, 4) : V.per === 'tri' ? 'últimos 3 meses' : mesNome(V.per);
const filtra = () => D.p.filter(p => p.s === V.quem && (!V.area || p.a === V.area) && (!V.fun || p.u === V.fun));
function lista() {
  const A = ABA[V.tab], M = meses(), x = V.ord[V.tab] === 'p';
  const L = filtra().map(p => ({ p, o: soma(p, M) })).filter(r => A.n(r.o) > 0 && (!x || A.base(r.o) >= MIN)); const v = r => x ? A.b(r.o) : A.n(r.o), v2 = r => V.tab === 'la' ? r.o.lm : A.b(r.o);
  L.sort((a, b) => v(b) - v(a) || (x ? A.n(b.o) - A.n(a.o) : v2(b) - v2(a)) || a.p.n.localeCompare(b.p.n, 'pt')); let pos = 0, ant = null; L.forEach((r, i) => { const w = v(r); if (w !== ant) { pos = i + 1; ant = w; } r.pos = pos; r.v = w; }); return { L, x, M, A };
}
const sel = (id, rot, ops, at) => `<div><label for="${id}">${rot}</label><select id="${id}">${ops.map(([v, t]) => `<option value="${esc(v)}" ${v === at ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`;
const quem = p => `<div class="nm">${esc(p.n)}</div><div class="t2">${esc([p.u, p.a].filter(Boolean).join(' · '))}</div>`;
/* casos que não entram no ranking e alguém precisa olhar */
function conferir(M) {
  const F = filtra(), no = d => M.includes(str(d).slice(0, 7)), cruza = (a, b) => M.some(m => a.slice(0, 7) <= m && b.slice(0, 7) >= m), bl = (t, ex, R) => R.length ? `<details class="cf"><summary>${t} (${R.length})</summary><div><p class="t2" style="margin:0 0 6px">${ex}</p>${R.join('')}</div></details>` : '';
  const ln = (p, tx) => `<div class="cfr">${quem(p)}<div style="font-size:14px;margin-top:3px">${tx}</div></div>`;
  if (V.tab === 'fa') {
    const S = F.flatMap(p => p.G.filter(g => cruza(g.a, g.b)).map(g => ({ p, g }))).sort((a, b) => b.g.n - a.g.n);
    const N = F.map(p => ({ p, c: p.C.filter(c => no(c[0])) })).filter(r => r.c.length).sort((a, b) => b.c.length - a.c.length);
    return bl('Sumiços: 10 dias de escala seguidos ou mais', 'Costumam ser abandono, afastamento não lançado ou saída que não foi baixada. Não contam no ranking.', S.map(({ p, g }) => ln(p, `${g.n} dias de escala, de ${fmtD(g.a)} a ${fmtD(g.b)}. ${g.v ? 'Voltou em ' + fmtD(g.v) + '.' : p.s === 'A' ? '<b style="color:var(--bad)">Não voltou e segue ativo no cadastro.</b>' : 'Não voltou.'}`)))
      + bl('Faltas a conferir', 'O RHiD marca falta, mas há sinal de que pode não ser. Não contam no ranking.', N.map(({ p, c }) => { const g = {}; c.forEach(([d, k]) => (g[k] = g[k] || []).push(dm(d))); return ln(p, Object.entries(g).map(([k, L]) => `${L.join(', ')}: ${PQ[k] || k}`).join('<br>')); }));
  }
  if (V.tab === 'la') {
    const R = F.map(p => ({ p, m: p.R ? p.R.m.filter(m => M.includes(m)) : [] })).filter(r => r.m.length).sort((a, b) => b.p.R.n - a.p.R.n);
    return bl('Chega quase sempre depois: conferir a escala', 'Em 60% dos dias ou mais a pessoa entra depois do horário do RHiD. Ou a escala está errada, ou é atraso de todo dia. Esses meses não contam no ranking.', R.map(({ p, m }) => ln(p, `Escala do RHiD às ${esc(p.R.e)}${p.R.h ? `, costuma entrar às ${esc(p.R.h)}` : ''}. Meses: ${m.map(mesC).join(', ')}.${p.R.xy ? ' Turno XY: o horário do RHiD não serve.' : ''}`)));
  }
  const Z = F.flatMap(p => p.Z.filter(z => cruza(z[1], z[2])).map(z => ({ p, z }))).sort((a, b) => a.p.n.localeCompare(b.p.n, 'pt') || a.z[1].localeCompare(b.z[1]));
  return bl('INSS e afastamentos longos', 'Afastamento de 15 dias ou mais, ou que virou INSS. Não conta no ranking.', Z.map(({ p, z }) => ln(p, `${z[0] === 'in' ? 'INSS' : 'Atestado longo'} de ${fmtD(z[1])} ${z[2] >= D.ate ? 'em diante: ainda afastado em ' + fmtD(D.ate) : 'a ' + fmtD(z[2])}.`)));
}
function render() {
  $$('#seg button').forEach(b => b.classList.toggle('on', b.dataset.tab === V.tab));
  const { L, x, M, A } = lista(); const un = k => [...new Set(D.p.filter(p => p.s === V.quem).map(p => p[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt')).map(v => [v, v]); const T = L.reduce((a, r) => a + A.n(r.o), 0), mx = L.length ? L[0].v : 1, vis = V.tudo ? L : L.slice(0, 20);
  const par = M.includes(D.ate.slice(0, 7)) ? `O ponto vai até ${fmtD(D.ate)}, e faltas recentes ainda podem ser justificadas.` : '';
  const kB = () => ['Soma de ' + A.un[1] + ' no período e no filtro escolhidos.', L.map(r => [r.p.n, kpiAbre.j(r.p.u, r.p.a), A.n(r.o)])];
  $('#body').innerHTML = `<div class="card" style="padding-top:4px"><div class="flt">${sel('f-per', 'Período', [['ano', 'Ano de ' + D.ate.slice(0, 4)], ['tri', 'Últimos 3 meses'], ...D.meses.slice().reverse().map(m => [m, mesNome(m)])], V.per)}${sel('f-area', 'Área', [['', 'Todas as áreas'], ...un('a')], V.area)}${sel('f-fun', 'Função', [['', 'Todas as funções'], ...un('u')], V.fun)}${sel('f-quem', 'Quem', [['A', 'Ativos'], ['D', 'Desligados']], V.quem)}</div></div>
    <div class="kp3">${kpiAbre(`<div class="kpi"><div class="n">${T.toLocaleString('pt-BR')}</div><div class="t">${A.un[1]}</div></div>`, kB)}${kpiAbre(`<div class="kpi"><div class="n">${L.length}</div><div class="t">${L.length === 1 ? 'pessoa' : 'pessoas'}</div></div>`, kB)}${kpiAbre(`<div class="kpi"><div class="n">${D.ate ? dm(D.ate) : '—'}</div><div class="t">ponto até</div></div>`, () => ['Último dia de ponto lido do RHiD. O que veio depois ainda não entrou na conta.', null])}</div>
    <div class="card"><div class="head" style="margin:0 0 4px"><p class="ct" style="margin:0;margin-right:auto;font-weight:600">${A.t}</p><button class="btn sm ghost" id="exp" type="button">Exportar</button></div>
    <div class="chips" style="margin:6px 0 4px">${A.k.map((t, i) => `<button type="button" class="chip ${(i ? 'p' : 'n') === V.ord[V.tab] ? 'on' : ''}" data-ord="${i ? 'p' : 'n'}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
    ${x && V.tab !== 'at' ? `<p class="t2" style="margin:4px 0">Só quem tem ${MIN} dias ou mais no período.</p>` : ''}
    ${vis.map(r => `<button type="button" class="rl" data-k="${r.p.k}"><div class="ps">${r.pos}</div><div class="mn">${quem(r.p)}${r.p.rep ? '<span class="badge b-warn" style="margin-top:3px">Veio para o reparo</span>' : ''}<div class="br"><i style="width:${Math.max(3, r.v / mx * 100)}%"></i></div></div><div class="vl"><b>${A.val(r.o, x)}</b><div>${A.sub(r.o, x)}</div></div></button>`).join('') || `<div class="empty">Ninguém com ${A.un[0]} neste filtro.</div>`}
    ${L.length > 20 ? `<button type="button" class="btn ghost sm" id="mais" style="margin-top:10px;width:100%">${V.tudo ? 'Mostrar só os 20 primeiros' : 'Ver todos (' + L.length + ')'}</button>` : ''}</div>
    ${conferir(M)}<div class="termo"><b>Como é contado.</b> ${A.como(D.tol)} ${par} Ficam fora das três listas: gestão, PJ, consultores e as pessoas retiradas do absenteísmo.</div>`;
  [['#f-per', 'per'], ['#f-area', 'area'], ['#f-fun', 'fun'], ['#f-quem', 'quem']].forEach(([q, k]) => $(q).onchange = e => { V[k] = e.target.value; if (k === 'quem') V.area = V.fun = ''; V.tudo = false; render(); });
  $$('[data-ord]').forEach(b => b.onclick = () => { V.ord[V.tab] = b.dataset.ord; render(); }); $$('.rl').forEach(b => b.onclick = () => pessoa(b.dataset.k)); if ($('#mais')) $('#mais').onclick = () => { V.tudo = !V.tudo; render(); }; $('#exp').onclick = exportar;
}
function pessoa(k) {
  const p = D.p.find(q => String(q.k) === String(k)), M = meses(), A = ABA[V.tab]; if (!p) return; const no = d => M.includes(d.slice(0, 7)), T = soma(p, M);
  const cab = { fa: ['Faltas', 'Dias previstos', '% dos dias'], la: ['Atrasos', 'Dias avaliados', 'Média'], at: ['Atestados', 'Dias'] }[V.tab], cel = o => V.tab === 'fa' ? [o.fa, o.pv, o.pv ? pct(o.fa / o.pv) : '—'] : V.tab === 'la' ? [o.la, o.av, o.la ? Math.round(o.lm / o.la) + ' min' : '—'] : [o.an, o.ad];
  const tr = (t, o, b) => `<tr><td>${b ? `<b>${t}</b>` : t}</td>${cel(o).map(v => `<td class="n">${b ? `<b>${v}</b>` : v}</td>`).join('')}</tr>`;
  const F = p.F.filter(f => no(f[0])), E = p.E.filter(e => no(e[0])); const dias = V.tab === 'fa' && F.length ? `<p class="lbl" style="margin:14px 0 4px">Dias de falta</p><p style="margin:0">${F.map(f => dm(f[0]) + (f[1] ? ' (só o primeiro período)' : '')).join(', ')}</p>` : V.tab === 'la' && E.length ? `<p class="lbl" style="margin:14px 0 4px">Dias de atraso</p><p style="margin:0">${E.map(e => `${dm(e[0])}: ${hmin(e[1])}${e[2] ? '*' : ''}`).join(', ')}</p>${E.some(e => e[2]) ? '<p class="t2" style="margin:4px 0 0">* só pelo RHiD, sem roleta nesse dia</p>' : ''}` : '';
  $('#sheet').innerHTML = `<div class="head" style="margin-bottom:8px"><h2 style="font-size:18px">${esc(p.n)}</h2><button class="x" id="fx" type="button" aria-label="Fechar">×</button></div><p class="t2" style="margin:0 0 10px">${esc([p.u, p.a, p.s === 'A' ? 'ativo' : 'desligado'].filter(Boolean).join(' · '))}</p>
    <div style="overflow:auto"><table class="tb" style="width:100%;border-collapse:collapse"><thead><tr><th style="text-align:left">Mês</th>${cab.map(c => `<th class="n">${c}</th>`).join('')}</tr></thead><tbody>${M.filter(m => p.m[m]).map(m => tr(mesC(m), soma(p, [m]))).join('')}${M.length > 1 ? tr('Total', T, 1) : ''}</tbody></table></div>${dias}`;
  $('#modal').hidden = false; $('#sheet').scrollTop = 0; $('#fx').onclick = fechar;
}
const fechar = () => { $('#modal').hidden = true; $('#sheet').innerHTML = ''; };
function exportar() {
  if (!window.PrevRel) return toast('Relatório indisponível.', 'bad'); const { L, A } = lista(); const cols = { fa: ['Faltas', 'Dias previstos', '% dos dias'], la: ['Atrasos', 'Dias avaliados', '% dos dias', 'Média (min)'], at: ['Atestados', 'Dias de atestado'] }[V.tab];
  const v = o => V.tab === 'fa' ? [o.fa, o.pv, o.pv ? pct(o.fa / o.pv) : ''] : V.tab === 'la' ? [o.la, o.av, o.av ? pct(o.la / o.av) : '', Math.round(o.lm / o.la)] : [o.an, o.ad];
  PrevRel.escolher({ modelo: 'rel_painel', titulo: A.t, cols: ['Posição', 'Funcionário', 'Função', 'Área', ...cols].map(t => ({ t })), linhas: L.map(r => [r.pos, r.p.n, r.p.u, r.p.a, ...v(r.o)]), filtros: [perNome(), V.quem === 'A' ? 'ativos' : 'desligados', V.area, V.fun].filter(Boolean).join(' · '), arquivo: A.t });
  reg('exportou: ' + A.t);
}
const reg = t => { const F = window.__FB; if (F && F.logAcesso) F.logAcesso('Ranking de faltas, atrasos e atestados', t); };
const aviso = t => { $('#seg').hidden = true; $('#body').innerHTML = `<div class="card">${t}</div>`; };
(async () => {
  db = await claude.use('db'); const F = window.__FB || {}, c = $('#conn'); const on = () => { c.textContent = 'Online'; c.className = 'conn ok'; };
  if (!(F.perfil && F.perfil.verRanking === true)) { on(); return aviso('Esta tela é restrita. Só entra quem tem a permissão "Vê ranking", dada pelo nome no cadastro de usuários.'); }
  try {
    const a = new Date().getFullYear(); let d = null; for (const y of [a, a - 1]) { const s = await db.doc('freq_rank/' + y).get(); if (s.exists) { d = s.data(); break; } }
    if (!d) { on(); return aviso('Ainda não há dados do ranking. Eles entram na próxima leitura do RHiD.'); }
    const FU = {}; (await db.collection('funcionarios').get()).docs.forEach(x => FU[x.id] = x.data());
    D.ate = d.ate; D.em = d.em; D.tol = d.tol || 15; D.p = (d.p || []).map(p => { const f = FU[p.f] || {}; const m = {}; Object.entries(p.m).forEach(([k, v]) => m[d.ano + '-' + k] = v); const ls = k => (p[k] || []).map(t => t.split('|')); return Object.assign({ G: [] }, p, { F: ls('F'), C: ls('C'), E: ls('E').map(e => [e[0], +e[1], e[2]]), Z: ls('Z') }, { n: str(f.nome || p.n || 'Sem nome').replace(/\s+/g, ' ').trim(), u: str(f.funcao || p.u).trim(), a: str(p.a || f.area).trim(), m, rep: !!(window.REPARO && f.nome && REPARO.eh(f) && !REPARO.efetivacao(f)) }); });
    D.meses = [...new Set(D.p.flatMap(p => Object.keys(p.m)))].sort(); V.per = 'ano';
    on(); render(); reg('abriu'); $$('#seg button').forEach(b => b.onclick = () => { V.tab = b.dataset.tab; V.tudo = false; render(); }); $('#modal').onclick = e => { if (e.target.id === 'modal') fechar(); };
  } catch (e) { on(); aviso(e && /permission/.test(str(e.code) + str(e.message)) ? 'Sem permissão para ver o ranking.' : 'Não foi possível carregar. Verifique a internet e tente de novo.'); }
})();
