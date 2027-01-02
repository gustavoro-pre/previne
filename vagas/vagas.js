/* Vagas fixas: quadro de vagas (nome, quantidade, unidade, área, subárea), vagas abertas e tempo de reposição.
   vagas/{id}     = { nome, funcao, qtd, unidade, area, subarea, ativa, criadoEm, fechadaEm }
   vagas_sal/{id} = { salario }  (separado: só quem vê salários lê e grava)
   Ocupantes e reposição são calculados a partir do cadastro de funcionários (admissão/demissão), sem digitar nada:
   cada saída abre uma vaga; a próxima entrada na mesma função/área fecha a mais antiga. */
"use strict";
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = v => v == null ? '' : String(v);
const norm = s => str(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const dd = d => Date.parse(str(d).slice(0, 10) + 'T12:00:00Z');
const dias = (a, b) => Math.round((dd(b) - dd(a)) / 864e5);
const fmtD = s => { const p = str(s).slice(0, 10).split('-'); return p.length === 3 && p[0].length === 4 ? p[2] + '/' + p[1] + '/' + p[0] : '—'; };
const brl = n => 'R$ ' + (+n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
let tt; const toast = (t, k) => { const e = $('#toast'); e.textContent = t; e.className = 'show ' + (k || ''); clearTimeout(tt); tt = setTimeout(() => e.className = '', 3200); };
const sheet = h => { $('#sheet').innerHTML = h; $('#modal').hidden = false; $('#sheet').scrollTop = 0; };
const fechar = () => { $('#modal').hidden = true; $('#sheet').innerHTML = ''; render(); };
const kpi = (t, n, k) => `<div class="kpi ${k || ''}"><div class="n">${n}</div><div class="t">${t}</div></div>`;
const inp = 'width:100%;padding:9px;border:1px solid #cfd4dc;border-radius:8px;margin:2px 0 10px';
const D = { v: [], sal: {}, func: [], adm: [] }; const V = { tab: 'vagas', busca: '' }; let db = null, MEU = '', PODE = false, VESAL = false;
const NAO = ['Desistiu', 'Em admissão'];
const gente = () => D.func.filter(f => !NAO.includes(f.situacao) && str(f.nome));
const casa = (v, f) => norm(f.funcao) === norm(v.funcao) && (!norm(v.area) || norm(f.area) === norm(v.area)) && (!norm(v.subarea) || norm(f.subarea) === norm(v.subarea)) && (!norm(v.unidade) || !norm(f.unidade) || norm(f.unidade) === norm(v.unidade));
/* Linha do tempo da vaga: saídas e entradas; cada saída é reposta pela próxima entrada que ainda não repôs ninguém. */
function calc(v) {
  const g = gente().filter(f => casa(v, f)); const ocup = g.filter(f => f.ativo !== false);
  const ev = []; g.forEach(f => { if (f.demissao && f.ativo === false) ev.push({ t: 'sai', d: str(f.demissao).slice(0, 10), nome: f.nome }); if (f.admissao) ev.push({ t: 'entra', d: str(f.admissao).slice(0, 10), nome: f.nome }); });
  const desde = v.criadoEm ? str(v.criadoEm).slice(0, 10) : '2000-01-01';
  const sais = ev.filter(e => e.t === 'sai' && e.d >= desde).sort((a, b) => a.d.localeCompare(b.d)); const entras = ev.filter(e => e.t === 'entra').sort((a, b) => a.d.localeCompare(b.d));
  const usado = new Set(); const rep = [];
  sais.forEach(s => { const i = entras.findIndex((e, k) => !usado.has(k) && e.d >= s.d); if (i >= 0) { usado.add(i); rep.push({ saiu: s.nome, saida: s.d, entrou: entras[i].nome, entrada: entras[i].d, dias: dias(s.d, entras[i].d), aberta: false }); } else rep.push({ saiu: s.nome, saida: s.d, dias: dias(s.d, hoje()), aberta: true }); });
  const falta = Math.max(0, (+v.qtd || 0) - ocup.length);
  const abertas = rep.filter(r => r.aberta).sort((a, b) => b.dias - a.dias).slice(0, falta);
  const semSaida = Math.max(0, falta - abertas.length); /* vaga vazia sem saída registrada (vaga nova) */
  return { ocup, falta, abertas, semSaida, rep: rep.filter(r => !r.aberta), maisAntiga: abertas.length ? abertas[0].dias : 0 };
}
const emContr = v => D.adm.filter(a => a.vagaId === v.id && a.status === 'aberto');
const media = L => L.length ? Math.round(L.reduce((s, x) => s + x.dias, 0) / L.length) : null;
function render() {
  $$('#seg button').forEach(b => b.classList.toggle('on', b.dataset.tab === V.tab));
  const ativas = D.v.filter(v => v.ativa !== false), fech = D.v.filter(v => v.ativa === false);
  const C = ativas.map(v => ({ v, c: calc(v) }));
  const tot = C.reduce((s, x) => s + (+x.v.qtd || 0), 0), oc = C.reduce((s, x) => s + x.c.ocup.length, 0), ab = C.reduce((s, x) => s + x.c.falta, 0);
  const todasRep = C.flatMap(x => x.c.rep.map(r => Object.assign({ vaga: x.v.nome }, r))); const m = media(todasRep);
  const velha = C.reduce((s, x) => Math.max(s, x.c.maisAntiga), 0);
  let corpo = '';
  if (V.tab === 'vagas') {
    const L = C.filter(x => !V.busca || norm([x.v.nome, x.v.funcao, x.v.area, x.v.subarea, x.v.unidade].join(' ')).includes(norm(V.busca))).sort((a, b) => b.c.falta - a.c.falta || str(a.v.nome).localeCompare(str(b.v.nome), 'pt'));
    corpo = `<div class="card"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><input id="busca" placeholder="Buscar vaga, função, área ou unidade" value="${esc(V.busca)}" style="flex:1;min-width:180px;padding:9px;border:1px solid #cfd4dc;border-radius:8px">${PODE ? '<button class="btn primary" id="novo" type="button">+ Nova vaga</button>' : ''}<button class="btn ghost" id="exp" type="button">Exportar</button></div></div>
    <div class="card">${L.length ? L.map(({ v, c }) => `<button data-v="${esc(v.id)}" type="button" style="display:flex;gap:8px;align-items:center;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid var(--line);padding:9px 0;cursor:pointer"><div style="flex:1"><div><b>${esc(v.nome)}</b></div><div class="t2" style="font-size:12px;color:var(--muted)">${esc([v.pedidoCad ? 'Pedido ' + v.pedidoCad : '', v.unidade, v.area, v.subarea].filter(Boolean).join(' · ') || 'sem unidade/área')}${VESAL && D.sal[v.id] ? ' · ' + brl(D.sal[v.id].salario) : ''}</div></div><div style="text-align:right;white-space:nowrap"><div>${c.ocup.length}/${+v.qtd || 0} ocupadas</div>${c.falta ? `<span class="badge b-bad">${c.falta} aberta(s)${c.maisAntiga ? ' · há ' + c.maisAntiga + ' d' : ''}</span>` : '<span class="badge b-ok">Completa</span>'}${emContr(v).length ? ` <span class="badge b-info">${emContr(v).length} em contratação</span>` : ''}</div></button>`).join('') : '<p class="cs">Nenhuma vaga cadastrada. Use “+ Nova vaga”.</p>'}</div>`;
  } else if (V.tab === 'rep') {
    const ab2 = C.flatMap(x => x.c.abertas.map(r => Object.assign({ vaga: x.v.nome }, r))).sort((a, b) => b.dias - a.dias);
    corpo = `<div class="card"><div class="ct">Vagas abertas agora (contando desde a saída)</div>${ab2.length ? ab2.map(r => `<div style="padding:7px 0;border-bottom:1px solid var(--line)"><b>${esc(r.vaga)}</b> · saiu ${esc(r.saiu)} em ${fmtD(r.saida)} <span class="badge ${r.dias > 30 ? 'b-bad' : 'b-warn'}" style="float:right">${r.dias} dias</span></div>`).join('') : '<p class="cs">Nenhuma vaga aberta com saída registrada.</p>'}${C.some(x => x.c.semSaida) ? `<p class="cs">${C.reduce((s, x) => s + x.c.semSaida, 0)} vaga(s) vazia(s) sem saída registrada (vagas novas): o tempo conta a partir da saída ou da criação.</p>` : ''}</div>
    <div class="card"><div style="display:flex;gap:8px;align-items:center"><div class="ct" style="flex:1">Reposições concluídas</div><button class="btn ghost sm" id="exp" type="button">Exportar</button></div>${todasRep.length ? todasRep.sort((a, b) => b.entrada.localeCompare(a.entrada)).map(r => `<div style="padding:7px 0;border-bottom:1px solid var(--line)"><b>${esc(r.vaga)}</b> · ${esc(r.saiu)} (${fmtD(r.saida)}) → ${esc(r.entrou)} (${fmtD(r.entrada)}) <span class="badge b-info" style="float:right">${r.dias} dias</span></div>`).join('') : '<p class="cs">Ainda não há reposições concluídas (só contam saídas depois do cadastro da vaga).</p>'}</div>`;
  } else {
    corpo = `<div class="card">${fech.length ? fech.map(v => `<button data-v="${esc(v.id)}" type="button" style="display:flex;gap:8px;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid var(--line);padding:9px 0;cursor:pointer"><div style="flex:1"><b>${esc(v.nome)}</b><div class="t2" style="font-size:12px;color:var(--muted)">${esc([v.unidade, v.area, v.subarea].filter(Boolean).join(' · '))}</div></div><span class="badge b-mut">Fechada ${fmtD(v.fechadaEm)}</span></button>`).join('') : '<p class="cs">Nenhuma vaga fechada.</p>'}</div>`;
  }
  $('#body').innerHTML = `<div class="kpis">${kpiAbre(kpi('Vagas fixas (posições)', tot), () => ['Soma das posições das vagas ativas.', C.filter(x => +x.v.qtd).map(x => [x.v.nome, kpiAbre.j(x.v.unidade, x.v.area, x.v.subarea), +x.v.qtd])])}${kpiAbre(kpi('Ocupadas', oc), () => ['Ativos na função e na área de cada vaga.', C.flatMap(x => x.c.ocup.map(f => kpiAbre.p(f, x.v.nome)))])}${kpiAbre(kpi('Abertas', ab, ab ? 'bad' : ''), () => ['Posições menos pessoas, em cada vaga.', C.filter(x => x.c.falta).map(x => [x.v.nome, kpiAbre.j(x.v.unidade, x.v.area, x.v.subarea, 'de ' + kpiAbre.s(+x.v.qtd || 0, 'posição', 'posições')), x.c.falta])])}${kpiAbre(kpi('Mais antiga aberta (dias)', velha || '—', velha > 30 ? 'bad' : ''), () => ['Dias desde a saída de quem deixou a vaga.', C.flatMap(x => x.c.abertas.map(r => ({ v: x.v, r }))).sort((a, b) => b.r.dias - a.r.dias).map(({ v, r }) => [v.nome, `Saiu ${r.saiu} em ${fmtD(r.saida)}`, kpiAbre.s(r.dias, 'dia', 'dias')])])}${kpiAbre(kpi('Reposição média (dias)', m == null ? '—' : m), () => ['Média de dias entre a saída e a entrada de quem repôs.', todasRep.slice().sort((a, b) => b.dias - a.dias).map(r => [r.vaga, `${r.saiu} (${fmtD(r.saida)}) → ${r.entrou} (${fmtD(r.entrada)})`, kpiAbre.s(r.dias, 'dia', 'dias')])])}</div>` + corpo;
  const bu = $('#busca'); if (bu) bu.oninput = () => { clearTimeout(bu._t); bu._t = setTimeout(() => { V.busca = bu.value; render(); const n = $('#busca'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 250); };
  const nv = $('#novo'); if (nv) nv.onclick = () => form();
  const ex = $('#exp'); if (ex) ex.onclick = () => V.tab === 'rep'
    ? PrevRel.escolher({ modelo: 'rel_painel', titulo: 'Reposição de vagas fixas', cols: [{ t: 'Vaga' }, { t: 'Saiu' }, { t: 'Data da saída', tipo: 'data' }, { t: 'Entrou' }, { t: 'Data da entrada', tipo: 'data' }, { t: 'Dias para repor', tipo: 'int' }], linhas: todasRep.map(r => [r.vaga, r.saiu, r.saida, r.entrou, r.entrada, r.dias]), filtros: '', arquivo: 'Reposicao de vagas' })
    : PrevRel.escolher({ modelo: 'rel_painel', titulo: 'Vagas fixas', cols: [{ t: 'Vaga' }, { t: 'Unidade' }, { t: 'Área' }, { t: 'Subárea' }, { t: 'Quantidade', tipo: 'int' }, { t: 'Ocupadas', tipo: 'int' }, { t: 'Abertas', tipo: 'int' }, { t: 'Dias da mais antiga', tipo: 'int' }].concat(VESAL ? [{ t: 'Salário' }] : []), linhas: C.map(({ v, c }) => [v.nome, v.unidade, v.area, v.subarea, +v.qtd || 0, c.ocup.length, c.falta, c.maisAntiga || ''].concat(VESAL ? [D.sal[v.id] ? brl(D.sal[v.id].salario) : ''] : [])), filtros: '', arquivo: 'Vagas fixas' });
}
function form(id) {
  const v = D.v.find(x => x.id === id) || {}; const funcs = [...new Set(D.func.map(f => str(f.funcao).trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt'));
  const un = [...new Set(D.func.map(f => str(f.unidade).trim()).filter(Boolean))].sort(), ar = [...new Set(D.func.map(f => str(f.area).trim()).filter(Boolean))].sort(), sb = [...new Set(D.func.map(f => str(f.subarea).trim()).filter(Boolean))].sort();
  sheet(`<div class="top"><h2>${id ? 'Editar vaga' : 'Nova vaga fixa'}</h2><button class="btn sm ghost" id="m-x" type="button">Fechar</button></div>
    <datalist id="dl-f">${funcs.map(x => `<option value="${esc(x)}">`).join('')}</datalist><datalist id="dl-u">${un.map(x => `<option value="${esc(x)}">`).join('')}</datalist><datalist id="dl-a">${ar.map(x => `<option value="${esc(x)}">`).join('')}</datalist><datalist id="dl-s">${sb.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    <label>Nome da vaga (função)</label><input id="v-fn" list="dl-f" value="${esc(v.funcao || v.nome || '')}" style="${inp}">
    <div style="display:flex;gap:10px"><div style="flex:1"><label>Quantidade</label><input type="number" min="1" id="v-q" value="${esc(v.qtd || 1)}" style="${inp}"></div><div style="flex:2"><label>Unidade</label><input id="v-u" list="dl-u" value="${esc(v.unidade || '')}" style="${inp}"></div></div>
    <label>Cadastro / pedido (Fiori)</label><input id="v-ped" list="dl-p" value="${esc(v.pedidoCad || '')}" placeholder="Pedido em que a vaga será cadastrada" style="${inp}"><datalist id="dl-p">${[...new Set(D.func.map(f => str(f.pedidoCad).trim()).concat(D.v.map(x => str(x.pedidoCad).trim())).filter(Boolean))].sort().map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    <label>Área</label><input id="v-a" list="dl-a" value="${esc(v.area || '')}" style="${inp}">
    <label>Subárea</label><input id="v-s" list="dl-s" value="${esc(v.subarea || '')}" style="${inp}">
    ${VESAL ? `<label>Salário (R$)</label><input id="v-sal" type="number" step="0.01" value="${esc((D.sal[id] || {}).salario || '')}" style="${inp}">` : ''}
    <p class="cs">Quem ocupa a vaga é calculado pelo cadastro de funcionários: mesma função e, se preenchidos, mesma área, subárea e unidade.</p>
    <button class="btn big primary" id="v-ok" type="button">Salvar</button>`);
  $('#m-x').onclick = fechar;
  $('#v-ok').onclick = async () => {
    const fn = $('#v-fn').value.trim(), q = Math.max(1, +$('#v-q').value || 1); if (!fn) return toast('Informe o nome da vaga.', 'bad');
    const o = { nome: fn, funcao: fn, qtd: q, unidade: $('#v-u').value.trim(), area: $('#v-a').value.trim(), subarea: $('#v-s').value.trim(), pedidoCad: $('#v-ped').value.trim(), ativa: true };
    try { const ref = id ? db.doc('vagas/' + id) : db.collection('vagas').doc(); if (id) await ref.update(o); else await ref.set(Object.assign(o, { criadoEm: hoje(), criadoPor: MEU }));
      if (VESAL && $('#v-sal') && $('#v-sal').value !== '') await db.doc('vagas_sal/' + ref.id).set({ salario: +$('#v-sal').value || 0 });
      toast('Vaga salva.', 'ok'); fechar(); } catch (e) { toast('Não foi possível salvar (publique as regras vagas e vagas_sal).', 'bad'); }
  };
}
function ver(id) {
  const v = D.v.find(x => x.id === id); if (!v) return; const c = calc(v); const ativa = v.ativa !== false;
  sheet(`<div class="top"><h2>${esc(v.nome)}</h2><button class="btn sm ghost" id="m-x" type="button">Fechar</button></div>
    <div class="card"><p style="margin:0">${esc([v.unidade, v.area, v.subarea].filter(Boolean).join(' · ') || 'Sem unidade/área')}${v.pedidoCad ? '<br>Cadastro / pedido (Fiori): <b>' + esc(v.pedidoCad) + '</b>' : ''}<br>${c.ocup.length} de ${+v.qtd || 0} ocupadas${c.falta ? ` · <b style="color:var(--bad)">${c.falta} aberta(s)</b>` : ' · completa'}${VESAL && D.sal[id] ? '<br>Salário: ' + brl(D.sal[id].salario) : ''}${v.criadoEm ? '<br>Cadastrada em ' + fmtD(v.criadoEm) : ''}${!ativa ? '<br><b>Fechada em ' + fmtD(v.fechadaEm) + '</b>' : ''}</p></div>
    <div class="card"><div class="ct">Quem ocupa</div>${c.ocup.length ? c.ocup.map(f => `<div style="padding:5px 0;border-bottom:1px solid var(--line)">${esc(f.nome)} <span class="t2" style="color:var(--muted);font-size:12px">· desde ${fmtD(f.admissao)}</span></div>`).join('') : '<p class="cs">Ninguém.</p>'}</div>
    <div class="card"><div class="ct">Reposição</div>${c.abertas.map(r => `<div style="padding:5px 0;border-bottom:1px solid var(--line)">Aberta: saiu ${esc(r.saiu)} em ${fmtD(r.saida)} <span class="badge b-bad" style="float:right">${r.dias} dias</span></div>`).join('')}${c.rep.map(r => `<div style="padding:5px 0;border-bottom:1px solid var(--line)">${esc(r.saiu)} → ${esc(r.entrou)} <span class="badge b-info" style="float:right">${r.dias} dias</span></div>`).join('')}${!c.abertas.length && !c.rep.length ? '<p class="cs">Sem saídas registradas depois do cadastro da vaga.</p>' : ''}</div>
    ${emContr(v).length ? `<div class="card"><div class="ct">Em contratação</div>${emContr(v).map(a => `<div style="padding:5px 0;border-bottom:1px solid var(--line)">${esc(a.nome)} <span class="t2" style="color:var(--muted);font-size:12px">· aberta em ${fmtD(str(a.abertoEm).slice(0, 10))}</span> <a href="../admissao/?a=${esc(a.id)}" style="float:right">abrir</a></div>`).join('')}</div>` : ''}
    ${PODE ? `<div class="actions">${ativa && c.falta > emContr(v).length ? `<a class="btn sm primary" href="../admissao/?vaga=${esc(id)}" style="text-decoration:none">Começar contratação</a>` : ''}<button class="btn sm primary" id="v-ed" type="button">Editar</button><button class="btn sm ghost" id="v-fe" type="button">${ativa ? 'Fechar vaga' : 'Reabrir vaga'}</button><button class="btn sm danger" id="v-del" type="button">Excluir</button></div>` : ''}`);
  $('#m-x').onclick = fechar; const ref = db.doc('vagas/' + id);
  const ed = $('#v-ed'); if (ed) ed.onclick = () => form(id);
  const fe = $('#v-fe'); if (fe) fe.onclick = async () => { if (ativa && !confirm('Fechar a vaga "' + v.nome + '"? Ela sai do quadro e dos indicadores.')) return; try { await ref.update(ativa ? { ativa: false, fechadaEm: hoje() } : { ativa: true, fechadaEm: '' }); toast(ativa ? 'Vaga fechada.' : 'Vaga reaberta.', 'ok'); fechar(); } catch (e) { toast('Não foi possível salvar.', 'bad'); } };
  const del = $('#v-del'); if (del) del.onclick = async () => { if (!confirm('Excluir definitivamente a vaga "' + v.nome + '"? Prefira "Fechar vaga" para manter o histórico.')) return; try { await ref.delete(); try { await db.doc('vagas_sal/' + id).delete(); } catch (e) { } fechar(); } catch (e) { toast('Não foi possível excluir.', 'bad'); } };
}
document.addEventListener('click', e => {
  const t = e.target.closest('#seg [data-tab]'); if (t) { V.tab = t.dataset.tab; render(); return; }
  const a = e.target.closest('[data-v]'); if (a) { ver(a.dataset.v); return; }
  if (e.target.id === 'modal') fechar();
});
(async () => {
  db = await claude.use('db'); const F = window.__FB || {}; MEU = F.nome || ''; PODE = ['admin', 'gerente', 'gestao', 'rh'].includes(F.papelGeral); VESAL = !!(F.perfil && F.perfil.verSalarios === true);
  db.collection('vagas').onSnapshot(s => { D.v = s.docs.map(d => Object.assign({}, d.data(), { id: d.id })); render(); }, () => toast('Sem permissão (publique a regra vagas no Firestore).', 'bad'));
  if (VESAL) db.collection('vagas_sal').onSnapshot(s => { D.sal = {}; s.docs.forEach(d => D.sal[d.id] = d.data()); render(); }, () => {});
  db.collection('admissoes').onSnapshot(s => { D.adm = s.docs.map(d => Object.assign({}, d.data(), { id: d.id })); render(); }, () => {});
  db.cached('funcionarios', L => { D.func = L; render(); }, () => {});
  const c = $('#conn'); c.textContent = 'Online'; c.className = 'conn ok'; render();
})();
