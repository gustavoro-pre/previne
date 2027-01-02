/* Resumo financeiro: o que a rotina diária do Conta Azul (Claude, ~9h) fez e o que precisa do OK do Gustavo.
   fin_resumo/{AAAA-MM-DD} = { data, criadoEm, feito: [{ t, n, valor, det }], lancados: [{ fornecedor, desc, valor, venc, categoria, origem }],
                               vencHoje: [...], prox7: [...], vencidos: [...], alertas: [{ t, det, nivel }], obs, pushEnviado }
   fin_aprov/{id} = { criadoEm, dia, titulo, det, fornecedor, valor, venc, categoria, motivo, acao,
                      status: 'pendente' | 'aprovado' | 'recusado' | 'feito', decididoPor, decididoEm, nota, executadoEm, resultado }
   A rotina grava pelo portal (window.__finGravar / __finDecididos / __finMarcar) com o login de quem está no navegador.
   Só Administrador, Gestão e Gerente.
   Aba Matriz RDO: lê rdo_matriz (ver matriz.js). */
"use strict";
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = v => v == null ? '' : String(v);
const fmtD = s => { const p = str(s).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : '—'; };
const brl = v => (+v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const soma = L => (L || []).reduce((a, x) => a + (+x.valor || 0), 0);
const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
let tt; const toast = (t, k) => { const e = $('#toast'); e.textContent = t; e.className = 'show ' + (k || ''); clearTimeout(tt); tt = setTimeout(() => e.className = '', 3200); };
const kpi = (t, n, k) => `<div class="kpi ${k || ''}"><div class="n">${n}</div><div class="t">${t}</div></div>`;
const D = { res: [], ap: [] }; const V = { tab: 'hoje', dia: '' }; let db = null, MEU = '';

function tabela(L, cols) {
  if (!L || !L.length) return '<p class="cs" style="margin:6px 0">Nada.</p>';
  return `<div style="overflow:auto"><table class="tb"><thead><tr>${cols.map(c => `<th style="text-align:${c[2] || 'left'}">${c[0]}</th>`).join('')}</tr></thead><tbody>${L.map(x => `<tr>${cols.map(c => `<td style="text-align:${c[2] || 'left'}">${c[1](x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
const colsConta = [['Vencimento', x => fmtD(x.venc)], ['Fornecedor', x => esc(x.fornecedor)], ['Descrição', x => esc(x.desc || '')], ['Valor', x => brl(x.valor), 'right'], ['Situação', x => esc(x.situacao || '')]];

function render() {
  $$('#seg button').forEach(b => { b.classList.toggle('on', b.dataset.tab === V.tab); if (b.dataset.tab === 'aprov') { const n = D.ap.filter(a => a.status === 'pendente').length; b.textContent = 'Aprovações' + (n ? ' (' + n + ')' : ''); } });
  ({ hoje: rHoje, aprov: rAprov, hist: rHist, mat: rMat })[V.tab]();
}
function rHoje() {
  const R = D.res.slice().sort((a, b) => str(b.id).localeCompare(str(a.id))); const r = (V.dia && R.find(x => x.id === V.dia)) || R[0];
  const pend = D.ap.filter(a => a.status === 'pendente');
  if (!r) { $('#body').innerHTML = `<div class="card"><div class="ct">Ainda não há resumo</div><p class="cs">A rotina diária do Conta Azul grava aqui o que fez (notas geradas, boletos lançados, arquivos no Drive, combustível), o que vence e o que precisa do seu OK.</p></div>`; return; }
  $('#body').innerHTML = `<div class="card"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><div class="ct" style="margin-right:auto">Resumo de ${fmtD(r.id)}</div>
      <select id="dia" style="padding:8px;border:1px solid #cfd4dc;border-radius:8px">${R.slice(0, 60).map(x => `<option value="${x.id}" ${x.id === r.id ? 'selected' : ''}>${fmtD(x.id)}</option>`).join('')}</select></div>
      ${r.obs ? `<p class="cs" style="margin-top:8px">${esc(r.obs)}</p>` : ''}</div>
    <div class="kpis k5">${kpiAbre(kpi('Vence hoje', brl(soma(r.vencHoje)), (r.vencHoje || []).length ? 'warn' : ''), () => ['Contas do Conta Azul com vencimento em ' + fmtD(r.id) + '.', (r.vencHoje || []).slice().sort((a, b) => (+b.valor || 0) - (+a.valor || 0)).map(x => [x.fornecedor || 'Sem fornecedor', kpiAbre.j(x.desc, x.venc && 'vence ' + fmtD(x.venc), x.situacao), brl(x.valor)])])}${kpiAbre(kpi('Próximos 7 dias', brl(soma(r.prox7))), () => ['Contas que vencem nos 7 dias seguintes.', (r.prox7 || []).slice().sort((a, b) => (+b.valor || 0) - (+a.valor || 0)).map(x => [x.fornecedor || 'Sem fornecedor', kpiAbre.j(x.desc, x.venc && 'vence ' + fmtD(x.venc), x.situacao), brl(x.valor)])])}${kpiAbre(kpi('Vencido', brl(soma(r.vencidos)), (r.vencidos || []).length ? 'bad' : ''), () => ['Contas vencidas e sem baixa.', (r.vencidos || []).slice().sort((a, b) => (+b.valor || 0) - (+a.valor || 0)).map(x => [x.fornecedor || 'Sem fornecedor', kpiAbre.j(x.desc, x.venc && 'vence ' + fmtD(x.venc), x.situacao), brl(x.valor)])])}${kpiAbre(kpi('Lançado hoje', brl(soma(r.lancados))), () => ['O que a rotina lançou no Conta Azul nesse dia.', (r.lancados || []).slice().sort((a, b) => (+b.valor || 0) - (+a.valor || 0)).map(x => [x.fornecedor || 'Sem fornecedor', kpiAbre.j(x.desc, x.venc && 'vence ' + fmtD(x.venc), x.situacao), brl(x.valor)])])}${kpiAbre(kpi('Aguardando seu OK', pend.length, pend.length ? 'warn' : ''), () => ['Itens que esperam a sua decisão na aba Aprovações.', pend.map(a => [a.titulo || a.fornecedor, kpiAbre.j(a.fornecedor, a.det, a.venc && 'vence ' + fmtD(a.venc)), a.valor ? brl(a.valor) : ''])])}</div>
    ${pend.length ? `<div class="card" style="border-color:var(--warn)"><div class="ct">⚠️ ${pend.length} ${pend.length === 1 ? 'item precisa' : 'itens precisam'} do seu OK</div><button class="btn sm accent" id="irAp" type="button" style="margin-top:6px">Ver aprovações</button></div>` : ''}
    ${(r.alertas || []).length ? `<div class="card"><div class="ct">Alertas</div>${r.alertas.map(a => `<p style="margin:6px 0"><b style="color:${a.nivel === 'alto' ? 'var(--bad)' : 'var(--warn)'}">●</b> <b>${esc(a.t)}</b>${a.det ? ' — ' + esc(a.det) : ''}</p>`).join('')}</div>` : ''}
    <div class="card"><div class="ct">O que a rotina fez</div>${(r.feito || []).map(f => `<p style="margin:6px 0">✓ <b>${esc(f.t)}</b>${f.n != null ? ': ' + esc(f.n) : ''}${f.valor ? ' · ' + brl(f.valor) : ''}${f.det ? `<br><span class="cs">${esc(f.det)}</span>` : ''}</p>`).join('') || '<p class="cs">Nada registrado.</p>'}</div>
    <div class="card"><div class="ct">Lançado no Conta Azul</div>${tabela(r.lancados, [['Vencimento', x => fmtD(x.venc)], ['Fornecedor', x => esc(x.fornecedor)], ['Descrição', x => esc(x.desc || '')], ['Categoria', x => esc(x.categoria || '')], ['Valor', x => brl(x.valor), 'right']])}</div>
    <div class="card"><div class="ct">Vence hoje</div>${tabela(r.vencHoje, colsConta)}</div>
    <div class="card"><div class="ct">Vencido</div>${tabela(r.vencidos, colsConta)}</div>
    <div class="card"><div class="ct">Próximos 7 dias</div>${tabela(r.prox7, colsConta)}</div>`;
  $('#dia').onchange = e => { V.dia = e.target.value; render(); }; if ($('#irAp')) $('#irAp').onclick = () => { V.tab = 'aprov'; render(); };
}
function cardAp(a, botoes) {
  const st = { pendente: ['Aguardando seu OK', 'var(--warn)'], aprovado: ['Aprovado — a rotina executa no próximo dia', 'var(--info)'], recusado: ['Recusado', 'var(--bad)'], feito: ['Executado', 'var(--ok)'] }[a.status] || [a.status, 'var(--muted)'];
  return `<div class="card" data-ap="${esc(a.id)}"><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:baseline"><b>${esc(a.titulo)}</b><b style="margin-left:auto">${a.valor ? brl(a.valor) : ''}</b></div>
    <div class="cs" style="margin:4px 0">${[a.fornecedor, a.venc ? 'venc. ' + fmtD(a.venc) : '', a.categoria].filter(Boolean).map(esc).join(' · ')}</div>
    ${a.det ? `<p style="margin:4px 0;font-size:14px">${esc(a.det)}</p>` : ''}${a.motivo ? `<p style="margin:4px 0;font-size:13px"><b>Por que precisa do seu OK:</b> ${esc(a.motivo)}</p>` : ''}
    ${a.acao ? `<p style="margin:4px 0;font-size:13px"><b>O que vou fazer se aprovar:</b> ${esc(a.acao)}</p>` : ''}
    <p style="margin:6px 0 0;font-size:12px;color:${st[1]}"><b>${st[0]}</b>${a.decididoPor ? ' · ' + esc(a.decididoPor) + ' em ' + fmtD(a.decididoEm) : ''}${a.nota ? ' · "' + esc(a.nota) + '"' : ''}${a.resultado ? ' · ' + esc(a.resultado) : ''}</p>
    ${botoes ? `<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><input class="an" placeholder="Observação (opcional)" style="flex:1;min-width:160px;padding:8px;border:1px solid #cfd4dc;border-radius:8px"><button class="btn sm primary ok" type="button">Aprovar</button><button class="btn sm danger no" type="button">Recusar</button></div>` : ''}</div>`;
}
function rAprov() {
  const P = D.ap.filter(a => a.status === 'pendente').sort((a, b) => str(a.criadoEm).localeCompare(str(b.criadoEm)));
  const O = D.ap.filter(a => a.status !== 'pendente').sort((a, b) => str(b.decididoEm || b.criadoEm).localeCompare(str(a.decididoEm || a.criadoEm))).slice(0, 40);
  $('#body').innerHTML = `<div class="card"><div class="ct">Aguardando seu OK</div><p class="cs">O que é recorrente (fornecedor conhecido, categoria de sempre, valor parecido) a rotina lança sozinha. O que é novo ou estranho fica aqui. Aprovado, ela executa na próxima rodada.</p></div>
    ${P.map(a => cardAp(a, true)).join('') || '<div class="card" style="color:var(--muted)">Nada aguardando. 👍</div>'}
    ${O.length ? '<h3>Decididos</h3>' + O.map(a => cardAp(a, false)).join('') : ''}`;
  $$('[data-ap]').forEach(c => { const go = async st => { const a = D.ap.find(x => x.id === c.dataset.ap); const up = { status: st, decididoPor: MEU, decididoEm: new Date().toISOString(), nota: (c.querySelector('.an') || {}).value || '' };
      await db.doc('fin_aprov/' + a.id).update(up); Object.assign(a, up); toast(st === 'aprovado' ? 'Aprovado' : 'Recusado', 'ok'); render(); };
    const ok = c.querySelector('.ok'), no = c.querySelector('.no'); if (ok) ok.onclick = () => go('aprovado'); if (no) no.onclick = () => go('recusado'); });
}
function rHist() {
  const R = D.res.slice().sort((a, b) => str(b.id).localeCompare(str(a.id)));
  $('#body').innerHTML = `<div class="card"><div class="ct">Rodadas da rotina</div>${tabela(R, [['Dia', x => `<button class="link" data-d="${x.id}">${fmtD(x.id)}</button>`], ['Lançado', x => brl(soma(x.lancados)), 'right'], ['Lançamentos', x => (x.lancados || []).length, 'right'], ['Alertas', x => (x.alertas || []).length, 'right'], ['Vencido no dia', x => brl(soma(x.vencidos)), 'right']])}</div>`;
  $$('[data-d]').forEach(b => b.onclick = () => { V.dia = b.dataset.d; V.tab = 'hoje'; render(); });
}

/* Matriz do Portal RDO (financeiro/matriz.js): rdo_matriz/{AAAA-MM}, gravado pelo robô de lançamento */
const RM = { meses: null, docs: {}, mes: '' };
async function rMat() {
  if (!RM.meses) {
    $('#body').innerHTML = '<div class="card cs">Carregando a matriz…</div>';
    try { const s = await db.collection('rdo_matriz').get(); s.docs.forEach(d => { RM.docs[d.id] = Object.assign({}, d.data(), { mes: d.id }); }); }
    catch (e) { toast('Sem acesso à matriz', 'bad'); }
    RM.meses = Object.keys(RM.docs).sort().reverse(); RM.mes = RM.meses[0] || ''; window.__rdoMeses = RM.meses;
    if (V.tab !== 'mat') return;
  }
  if (!RM.mes || !window.RDOMAT) { $('#body').innerHTML = `<div class="card"><div class="ct">Ainda não há matriz</div><p class="cs">O robô de lançamento do Portal RDO grava aqui, toda manhã depois de lançar, a matriz do mês: cada funcionário e OM, dia a dia, com o esperado pela escala, o lançado sem e com restrição, e a comparação com o ponto do RHiD.</p></div>`; return; }
  window.RDOMAT.render($('#body'), RM.docs[RM.mes]);
}
window.__rdoTrocarMes = m => { RM.mes = m; render(); };

/* usado pela rotina diária (Claude) com o login de quem está no navegador */
window.__finGravar = async (resumo, aprovs) => {
  const dia = str(resumo && resumo.data) || hoje(); const d = Object.assign({}, resumo, { data: dia, criadoEm: new Date().toISOString(), criadoPor: MEU, pushEnviado: false });
  await db.doc('fin_resumo/' + dia).set(d); let n = 0;
  for (const a of aprovs || []) { const id = str(a.id) || (dia + '_' + Math.random().toString(36).slice(2, 8)); const ex = D.ap.find(x => x.id === id); if (ex) continue;
    const doc = Object.assign({}, a, { dia, criadoEm: new Date().toISOString(), status: 'pendente' }); delete doc.id; await db.doc('fin_aprov/' + id).set(doc); D.ap.push(Object.assign({ id }, doc)); n++; }
  const i = D.res.findIndex(x => x.id === dia); if (i >= 0) D.res[i] = Object.assign({ id: dia }, d); else D.res.push(Object.assign({ id: dia }, d)); render(); return { dia, aprovNovos: n };
};
window.__finDecididos = async () => (await db.collection('fin_aprov').get()).docs.map(d => Object.assign({ id: d.id }, d.data())).filter(a => a.status === 'aprovado');
window.__finPendentes = async () => (await db.collection('fin_aprov').get()).docs.map(d => Object.assign({ id: d.id }, d.data())).filter(a => a.status === 'pendente');
window.__finMarcar = async (id, resultado, status) => { const up = { executadoEm: new Date().toISOString(), resultado: str(resultado), status: status || 'feito' }; await db.doc('fin_aprov/' + id).update(up); const a = D.ap.find(x => x.id === id); if (a) Object.assign(a, up); render(); return true; };

(async () => {
  db = await claude.use('db'); const u = await claude.use('user'); MEU = (u && (u.nome || u.email)) || '';
  const pega = async (c, k) => { try { D[k] = (await db.collection(c).get()).docs.map(d => Object.assign({}, d.data(), { id: d.id })); } catch (e) { D[k] = []; toast('Sem acesso a ' + c, 'bad'); } };
  await Promise.all([pega('fin_resumo', 'res'), pega('fin_aprov', 'ap')]);
  const c = $('#conn'); c.textContent = 'Online'; c.className = 'conn ok';
  $$('#seg button').forEach(b => b.onclick = () => { V.tab = b.dataset.tab; render(); });
  if (location.hash === '#aprov') V.tab = 'aprov'; if (location.hash === '#matriz') V.tab = 'mat';
  render();
})();
