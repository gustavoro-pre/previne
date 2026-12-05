/* Solicitações: pedidos que chegam por e-mail em sistemas@ (ou digitados aqui) para o RHiD e a Alocação.
   solicitacoes/{id} = { sigla, grupo ('legal'|'empresa'), pessoas:[{fid,nome}], dataIni, dataFim, horas ('dia todo' ou 'HH:MM-HH:MM'), motivo, om, horarioNovo,
   remetente, origem ('email'|'manual'), status ('pendente'|'aprovado'|'recusado'|'lancado'|'erro'), criadoPor, criadoEm, aprovPor, aprovEm, recusaMotivo, resultado, erro }.
   O robô lê 'aprovado', lança no RHiD/Alocação e grava 'lancado' ou 'erro' com o motivo. Aprovam: config/solicitacoes { empresa:[e-mails], legal:[e-mails] }
   (sem a lista: administrador, gestão e gerente). */
"use strict";
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = v => v == null ? '' : String(v);
const norm = s => str(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const hoje = () => new Date().toISOString().slice(0, 10);
const fmtD = s => { const p = str(s).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : '—'; };
let tt; const toast = (t, k) => { const e = $('#toast'); e.textContent = t; e.className = 'show ' + (k || ''); clearTimeout(tt); tt = setTimeout(() => e.className = '', 3200); };
const sheet = h => { $('#sheet').innerHTML = h; $('#modal').hidden = false; };
const fechar = () => { $('#modal').hidden = true; $('#sheet').innerHTML = ''; render(); };

/* siglas: grupo 'legal' (Gustavo, Thiago e Josilaine) ou 'empresa' (Gustavo e Thiago) */
const SIGLAS = {
  ATM: ['Atestado médico', 'legal'], LUT: ['Luto', 'legal'], CJG: ['Casamento', 'legal'], DOA: ['Doação de sangue', 'legal'], JUR: ['Convocação judicial/júri', 'legal'], VES: ['Vestibular', 'legal'], SAU: ['Consulta/exame agendado', 'legal'], ATA: ['Acompanhamento de familiar', 'legal'],
  INSS: ['Afastamento INSS', 'legal'], FER: ['Férias', 'legal'],
  ACL: ['Abono do cliente (troca de horário, folga…)', 'empresa'], THR: ['Troca de horário', 'empresa'], CRA: ['Atraso por crachá', 'empresa'], OUT: ['Outro abono', 'empresa'],
  PREV: ['Preventiva do dia (incluir na OM)', 'empresa'], OM: ['Incluir na OM por período', 'empresa'], OMFIXA: ['Trocar a OM fixa', 'empresa']
};
const STAT = { pendente: ['Aguardando de acordo', 'b-warn'], aprovado: ['Aprovada, a lançar', 'b-info'], lancado: ['Lançada', 'b-ok'], erro: ['Erro ao lançar', 'b-bad'], recusado: ['Recusada', 'b-mut'] };
const D = { func: [], sol: [], cfg: {} };
const V = { tab: 'pend', busca: '' };
let db = null, F = {}, PODE = false;
const ativos = () => D.func.filter(f => f.ativo !== false).sort((a, b) => str(a.nome).localeCompare(str(b.nome), 'pt'));
const emailMeu = () => norm(F.email);
const podeAprovar = grupo => { const L = (D.cfg[grupo] || []).map(norm); return L.length ? L.includes(emailMeu()) : ['admin', 'gestao', 'gerente'].includes(F.papelGeral || F.papel); };
const meu = () => F.nome || F.email || '';
const periodo = x => x.dataFim && x.dataFim !== x.dataIni ? fmtD(x.dataIni) + ' a ' + fmtD(x.dataFim) : fmtD(x.dataIni);
const nomes = x => (x.pessoas || []).map(p => str(p.nome).split(' ').slice(0, 2).join(' ')).join(', ') || '—';

function card(x) {
  const [tit, grp] = SIGLAS[x.sigla] || [x.sigla, 'empresa']; const [st, cor] = STAT[x.status] || [x.status, 'b-mut'];
  const det = [x.horas && x.horas !== 'dia todo' ? x.horas : (x.horas || ''), x.om ? 'OM ' + x.om : '', x.horarioNovo ? 'novo horário ' + x.horarioNovo : '', x.motivo].filter(Boolean).map(esc).join(' · ');
  const pode = x.status === 'pendente' && podeAprovar(grp);
  return `<div class="item" style="display:block"><div style="display:flex;gap:8px"><div class="main"><div class="t1">${esc(x.sigla)} · ${esc(tit)} <span class="badge ${cor}">${st}</span></div>
    <div class="t2">${esc(nomes(x))} · ${periodo(x)}${det ? ' · ' + det : ''}</div>
    <div class="t2">${x.origem === 'email' ? 'E-mail de ' + esc(x.remetente || '?') : 'Digitada por ' + esc(x.criadoPor || '?')} · ${fmtD(x.criadoEm)}${x.aprovPor ? ' · de acordo: ' + esc(x.aprovPor) + ' em ' + fmtD(x.aprovEm) : ''}${x.recusaMotivo ? ' · motivo da recusa: ' + esc(x.recusaMotivo) : ''}</div>
    ${x.erro ? `<div class="t2" style="color:var(--bad)">${esc(x.erro)}</div>` : ''}${x.resultado ? `<div class="t2">${esc(x.resultado)}</div>` : ''}
    <div class="t2">Aprovam: ${grp === 'legal' ? 'Gustavo, Thiago ou Josilaine' : 'Gustavo ou Thiago'}</div></div></div>
    ${pode ? `<div class="actions" style="margin-top:8px;display:flex;gap:8px"><button class="btn primary sm" data-ok="${esc(x.id)}">De acordo</button><button class="btn danger sm" data-no="${esc(x.id)}">Recusar</button></div>` : ''}</div>`;
}
function render() {
  $$('#seg button').forEach(b => b.classList.toggle('on', b.dataset.tab === V.tab));
  const q = norm(V.busca); const L = D.sol.filter(x => !q || norm(nomes(x) + ' ' + x.sigla + ' ' + x.om + ' ' + x.motivo).includes(q));
  const por = f => L.filter(f).sort((a, b) => str(b.criadoEm).localeCompare(str(a.criadoEm)));
  const pend = por(x => x.status === 'pendente'), fila = por(x => x.status === 'aprovado' || x.status === 'erro'), hist = por(x => ['lancado', 'recusado'].includes(x.status));
  const n = D.sol.filter(x => x.status === 'pendente').length; $('#seg [data-tab="pend"]').textContent = n ? `Aguardando de acordo (${n})` : 'Aguardando de acordo';
  const lista = V.tab === 'pend' ? pend : V.tab === 'fila' ? fila : hist.slice(0, 150);
  $('#body').innerHTML = `<div class="head"><h2>${V.tab === 'pend' ? 'Aguardando de acordo' : V.tab === 'fila' ? 'Aprovadas, a lançar' : 'Histórico'}</h2>${PODE ? '<button class="btn primary" id="nova">+ Nova solicitação</button>' : ''}</div>
    <input id="busca" placeholder="Buscar por nome, sigla, OM ou motivo" value="${esc(V.busca)}" style="margin-bottom:10px">
    ${lista.length ? lista.map(card).join('') : '<div class="empty">Nada por aqui.</div>'}
    <p class="note">Os pedidos de e-mail entram aqui sozinhos. Depois do de acordo, o robô lança no RHiD ou na Alocação e a situação muda para "Lançada" ou "Erro" com o motivo.</p>`;
}
function nova() {
  const ps = ativos();
  sheet(`<div class="top"><h2>Nova solicitação</h2><button class="btn sm ghost" id="m-x">Fechar</button></div>
    <label>Sigla</label><select id="s-sig">${Object.entries(SIGLAS).map(([k, v]) => `<option value="${k}">${k} · ${esc(v[0])}</option>`).join('')}</select>
    <label style="margin-top:8px;display:block">Pessoas (uma por linha, nome completo ou matrícula)</label><textarea id="s-pes" rows="4" list="s-l"></textarea>
    <div style="display:flex;gap:8px;margin-top:8px"><div style="flex:1"><label>De</label><input id="s-di" type="date" value="${hoje()}"></div><div style="flex:1"><label>Até (opcional)</label><input id="s-df" type="date"></div></div>
    <label style="margin-top:8px;display:block">Dia todo ou horas (ex.: dia todo, 07:00-11:00)</label><input id="s-h" value="dia todo">
    <label style="margin-top:8px;display:block">OM (preventiva, OM ou OM fixa)</label><input id="s-om" inputmode="numeric">
    <label style="margin-top:8px;display:block">Novo horário (troca de horário, ex.: 16:00-24:00)</label><input id="s-hn">
    <label style="margin-top:8px;display:block">Motivo</label><input id="s-mot">
    <button class="btn big primary" id="s-ok" style="margin-top:12px">Salvar (vai para o de acordo)</button>`);
  $('#m-x').onclick = fechar;
  $('#s-ok').onclick = async () => {
    const sig = $('#s-sig').value, linhas = $('#s-pes').value.split('\n').map(x => x.trim()).filter(Boolean), pessoas = [], faltam = [];
    linhas.forEach(l => { const c = ps.filter(f => str(f.matricula) === l || norm(f.nome) === norm(l)); if (c.length === 1) pessoas.push({ fid: c[0].id, nome: c[0].nome }); else faltam.push(l); });
    if (!pessoas.length || faltam.length) return toast(faltam.length ? 'Não achei ou há repetido: ' + faltam.join('; ') : 'Informe as pessoas.', 'bad');
    const di = $('#s-di').value; if (!di) return toast('Informe o dia.', 'bad');
    const x = { sigla: sig, grupo: SIGLAS[sig][1], pessoas, dataIni: di, dataFim: $('#s-df').value || di, horas: $('#s-h').value.trim(), motivo: $('#s-mot').value.trim(), om: $('#s-om').value.replace(/\D/g, ''), horarioNovo: $('#s-hn').value.trim(),
      origem: 'manual', status: 'pendente', criadoPor: meu(), criadoEm: new Date().toISOString() };
    try { const r = await db.collection('solicitacoes').add(x); D.sol.push(Object.assign({ id: r.id }, x)); toast('Solicitação salva. Aguarda o de acordo.', 'ok'); fechar(); } catch (e) { toast('Não foi possível salvar.', 'bad'); }
  };
}
document.addEventListener('click', async e => {
  const t = e.target.closest('#seg [data-tab]'); if (t) { V.tab = t.dataset.tab; render(); return; }
  if (e.target.closest('#nova')) { nova(); return; }
  const ok = e.target.closest('[data-ok]'), no = e.target.closest('[data-no]');
  if (ok || no) { const x = D.sol.find(s => s.id === (ok || no).dataset[ok ? 'ok' : 'no']); if (!x || x.status !== 'pendente') return;
    if (!podeAprovar((SIGLAS[x.sigla] || [0, 'empresa'])[1])) return toast('Você não está na lista de quem dá o de acordo neste tipo.', 'bad');
    let u; if (ok) u = { status: 'aprovado', aprovPor: meu(), aprovEm: new Date().toISOString() }; else { const m = prompt('Motivo da recusa:', ''); if (m == null) return; u = { status: 'recusado', recusaMotivo: m.trim(), aprovPor: meu(), aprovEm: new Date().toISOString() }; }
    try { await db.doc('solicitacoes/' + x.id).update(u); Object.assign(x, u); toast(ok ? 'De acordo registrado. O robô lança em seguida.' : 'Solicitação recusada.', 'ok'); render(); } catch (er) { toast('Não foi possível salvar.', 'bad'); } return; }
  if (e.target.id === 'modal') fechar();
});
let tb; document.addEventListener('input', e => { if (e.target.id === 'busca') { clearTimeout(tb); tb = setTimeout(() => { V.busca = e.target.value; render(); const i = $('#busca'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); } });
(async () => {
  db = await claude.use('db'); F = window.__FB || {}; PODE = ['admin', 'gerente', 'gestao', 'rh'].includes(F.papel);
  db.cached('funcionarios', L => { D.func = L; render(); }, () => toast('Sem permissão para ver os funcionários.', 'bad'));
  db.doc('config/solicitacoes').onSnapshot(s => { D.cfg = s.exists ? s.data() : {}; render(); }, () => {});
  db.collection('solicitacoes').onSnapshot(s => { D.sol = s.docs.map(d => Object.assign({ id: d.id }, d.data())); render(); }, () => toast('Sem permissão para ver as solicitações.', 'bad'));
  const c = $('#conn'); c.textContent = 'Online'; c.className = 'conn ok'; render();
})();
