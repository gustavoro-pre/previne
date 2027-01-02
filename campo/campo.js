/* Registros de campo (SST): DDS com assinatura dos participantes no celular, inspeções com checklist
   (item não conforme vira ocorrência "condição insegura") e observações comportamentais.
   campo/{id} = { tipo: 'dds'|'insp'|'obs', data, hora, local, resp, tema/modelo, conteudo, itens:[{t, st:'C'|'NC'|'NA', nota}], parts:[{fid, nome, sig}], fotos:[], numero } */
"use strict";
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = v => v == null ? '' : String(v);
const norm = s => str(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const fmtD = s => { const p = str(s).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : '—'; };
let tt; const toast = (t, k) => { const e = $('#toast'); e.textContent = t; e.className = 'show ' + (k || ''); clearTimeout(tt); tt = setTimeout(() => e.className = '', 3200); };
const sheet = h => { $('#sheet').innerHTML = h; $('#modal').hidden = false; $('#sheet').scrollTop = 0; };
const fechar = () => { $('#modal').hidden = true; $('#sheet').innerHTML = ''; render(); };
const kpi = (t, n, k) => `<div class="kpi ${k || ''}"><div class="n">${n}</div><div class="t">${t}</div></div>`;
const MODELOS = {
  'EPI em uso': ['Capacete com jugular', 'Óculos de segurança', 'Protetor auricular', 'Luvas adequadas à tarefa', 'Calçado de segurança', 'Uniforme / vestimenta (NR-10 quando aplicável)', 'Cinto e talabarte (altura)', 'EPI em bom estado e com CA válido'],
  'Ferramentas e equipamentos': ['Ferramentas isoladas íntegras (NR-10)', 'Ferramentas manuais sem defeito', 'Extensões e cabos sem emenda', 'Equipamentos com inspeção em dia', 'Ferramentas identificadas (código)', 'Guarda e transporte corretos'],
  'Trabalho em altura': ['Permissão de trabalho emitida', 'Ponto de ancoragem adequado', 'Andaime/plataforma liberado', 'Área isolada e sinalizada', 'Trabalhadores com NR-35 e ASO apto', 'Resgate previsto'],
  'Bloqueio e etiquetagem (LOTO)': ['Energias identificadas', 'Cadeado e etiqueta pessoal de cada executante', 'Teste de ausência de energia', 'Liberação e desbloqueio registrados'],
  'Organização e limpeza (5S)': ['Área limpa e organizada', 'Rotas de fuga desobstruídas', 'Resíduos separados e destinados', 'Extintores acessíveis e sinalizados'],
  'Veículos': ['Documentação em dia', 'Pneus e freios', 'Cinto de segurança', 'Kit de emergência e extintor', 'Motorista habilitado']
};
/* checklists, análise e relatório das auditorias: campo/aud.js (usado também em Subir documentos) */
const AUD = window.AUDIT.MODELOS, TAUD = window.AUDIT.TAUD;
const D = { reg: [], func: [] }; const V = { tab: 'dds' }; let db = null, MEU = '', UID = '', PODE = false;
function reduzir(file) { return new Promise((ok, err) => { const fr = new FileReader(); fr.onerror = err; fr.onload = () => { const im = new Image(); im.onerror = err; im.onload = () => { const k = Math.min(1, 900 / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); ok(c.toDataURL('image/jpeg', 0.7)); }; im.src = fr.result; }; fr.readAsDataURL(file); }); }
/* assinatura no dedo */
function padAss(cv) { const x = cv.getContext('2d'); let des = false, vazio = true; x.lineWidth = 2.4; x.lineCap = 'round'; x.strokeStyle = '#111';
  const pos = e => { const r = cv.getBoundingClientRect(); const t = e.touches ? e.touches[0] : e; return [(t.clientX - r.left) * cv.width / r.width, (t.clientY - r.top) * cv.height / r.height]; };
  const ini = e => { e.preventDefault(); des = true; vazio = false; const [a, b] = pos(e); x.beginPath(); x.moveTo(a, b); }, mov = e => { if (!des) return; e.preventDefault(); const [a, b] = pos(e); x.lineTo(a, b); x.stroke(); }, fim = () => des = false;
  cv.addEventListener('mousedown', ini); cv.addEventListener('mousemove', mov); window.addEventListener('mouseup', fim); cv.addEventListener('touchstart', ini, { passive: false }); cv.addEventListener('touchmove', mov, { passive: false }); cv.addEventListener('touchend', fim);
  return { limpar: () => { x.clearRect(0, 0, cv.width, cv.height); vazio = true; }, vazio: () => vazio, dado: () => cv.toDataURL('image/png') }; }

function render() {
  $$('#seg button').forEach(b => b.classList.toggle('on', b.dataset.tab === V.tab));
  const L = D.reg.filter(r => r.tipo === V.tab).sort((a, b) => str(b.data + b.hora).localeCompare(str(a.data + a.hora)));
  const mes = hoje().slice(0, 7); const noMes = L.filter(r => str(r.data).startsWith(mes));
  const ttl = { dds: 'Diálogos diários de segurança', insp: 'Inspeções de segurança', obs: 'Observações comportamentais', aud: 'Auditorias de piso e cruzadas' }[V.tab];
  const confDe = r => { const I = (r.itens || []).filter(i => i.st !== 'NA'); return I.length ? Math.round(I.filter(i => i.st === 'C').length / I.length * 100) : null; };
  const kp = V.tab === 'dds' ? kpi('DDS no mês', noMes.length) + kpi('Participações no mês', noMes.reduce((a, r) => a + (r.parts || []).length, 0))
    : V.tab === 'insp' ? kpi('Inspeções no mês', noMes.length) + kpi('Itens não conformes no mês', noMes.reduce((a, r) => a + (r.itens || []).filter(i => i.st === 'NC').length, 0), 'warn') + kpi('Conformidade', (() => { const I = noMes.flatMap(r => (r.itens || []).filter(i => i.st !== 'NA')); return I.length ? Math.round(I.filter(i => i.st === 'C').length / I.length * 100) + '%' : '—'; })())
    : V.tab === 'aud' ? kpi('Auditorias no mês', noMes.length) + kpi('Cruzadas no mês', noMes.filter(r => r.tipoAud === 'cruzada').length) + kpi('Não conformidades no mês', noMes.reduce((a, r) => a + (r.itens || []).filter(i => i.st === 'NC').length, 0), 'warn') + kpi('Conformidade', (() => { const I = noMes.flatMap(r => (r.itens || []).filter(i => i.st !== 'NA')); return I.length ? Math.round(I.filter(i => i.st === 'C').length / I.length * 100) + '%' : '—'; })())
    : kpi('Observações no mês', noMes.length) + kpi('Comportamentos de risco', noMes.filter(r => r.classe === 'risco').length, 'warn') + kpi('Comportamentos seguros', noMes.filter(r => r.classe === 'seguro').length);
  $('#body').innerHTML = `<div class="kpis">${kp}</div><div class="card"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><div class="ct" style="flex:1;margin:0">${ttl}</div><button class="btn primary" id="novo" type="button">+ Registrar</button><button class="btn sm ghost" id="exp" type="button">Exportar</button></div></div>
    <div class="card">${L.map(r => `<button data-reg="${esc(r.id)}" type="button" style="display:block;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid var(--line);padding:9px 0;cursor:pointer"><b>${esc(r.numero)}</b> · ${esc(r.tema || r.modelo || (r.classe === 'risco' ? 'Comportamento de risco' : 'Comportamento seguro'))}<br><span style="font-size:12px;color:var(--muted)">${fmtD(r.data)} ${esc(r.hora || '')} · ${esc(r.local || '—')} · ${esc(r.resp || '')}${r.tipo === 'dds' ? ' · ' + (r.parts || []).length + ' participante(s)' : ''}${r.tipo === 'insp' ? ' · ' + (r.itens || []).filter(i => i.st === 'NC').length + ' não conforme(s)' : ''}${r.tipo === 'aud' ? ' · ' + (TAUD[r.tipoAud] || '') + ' · ' + (r.auditados || []).map(a => a.nome).join(', ') + ' · ' + (confDe(r) ?? '—') + '% conforme' : ''}</span></button>`).join('') || '<p class="cs">Nenhum registro ainda.</p>'}</div>`;
  $('#novo').onclick = () => novo(V.tab);
  $('#exp').onclick = () => PrevRel.escolher({ modelo: 'rel_painel', titulo: ttl, cols: V.tab === 'aud' ? [{ t: 'Número' }, { t: 'Data', tipo: 'data' }, { t: 'Tipo' }, { t: 'Área auditada' }, { t: 'Tema' }, { t: 'Supervisor' }, { t: 'Encarregado' }, { t: 'TST' }, { t: 'Auditados' }, { t: 'Não conformes', tipo: 'num' }, { t: 'Conformidade %', tipo: 'num' }]
      : [{ t: 'Número' }, { t: 'Data', tipo: 'data' }, { t: 'Local' }, { t: 'Responsável' }, { t: 'Tema / modelo' }, { t: V.tab === 'dds' ? 'Participantes' : V.tab === 'insp' ? 'Não conformes' : 'Classificação' }],
    linhas: V.tab === 'aud' ? L.map(r => [r.numero, r.data, TAUD[r.tipoAud] || '', r.local, r.modelo, (r.equipe || {}).sup || '', (r.equipe || {}).enc || '', (r.equipe || {}).tst || '', (r.auditados || []).map(a => a.nome).join(', '), (r.itens || []).filter(i => i.st === 'NC').length, confDe(r)])
      : L.map(r => [r.numero, r.data, r.local, r.resp, r.tema || r.modelo || r.descricao, V.tab === 'dds' ? (r.parts || []).length : V.tab === 'insp' ? (r.itens || []).filter(i => i.st === 'NC').length : (r.classe === 'risco' ? 'Risco' : 'Seguro')]), filtros: 'Todos', arquivo: ttl });
}
const inp = 'width:100%;padding:9px;border:1px solid #cfd4dc;border-radius:8px;margin:2px 0 10px';
function novo(tipo) {
  const base = `<div style="display:flex;gap:10px"><div style="flex:1"><label>Data</label><input type="date" id="c-data" value="${hoje()}" style="${inp}"></div><div style="flex:1"><label>Hora</label><input type="time" id="c-hora" value="${new Date().toTimeString().slice(0, 5)}" style="${inp}"></div></div>
    <label>Local / área</label><input id="c-loc" style="${inp}"><label>Responsável</label><input id="c-resp" value="${esc(MEU)}" style="${inp}"><datalist id="dl-f">${D.func.filter(f => f.ativo !== false).map(f => `<option value="${esc(f.nome)}">`).join('')}</datalist>`;
  const corpo = tipo === 'dds' ? `<label>Tema</label><input id="c-tema" style="${inp}"><label>O que foi falado</label><textarea id="c-cont" rows="3" style="${inp}"></textarea>
      <div class="card" style="margin:0"><div class="ct">Participantes (cada um assina no celular)</div><div id="c-parts"></div>
      <input id="c-pn" list="dl-f" placeholder="Nome do participante" style="${inp}"><canvas id="c-sig" width="600" height="180" style="width:100%;height:120px;border:1px dashed #9aa3b2;border-radius:8px;background:#fff;touch-action:none"></canvas>
      <div class="actions"><button class="btn sm ghost" id="c-lim" type="button">Limpar</button><button class="btn sm primary" id="c-add" type="button">Adicionar assinatura</button></div></div>`
    : tipo === 'aud' ? `<label>Tipo de auditoria</label><select id="c-ta" style="${inp}"><option value="piso">Auditoria de piso (em nível)</option><option value="cruzada">Auditoria cruzada (equipe de outra área)</option></select>
      <div id="c-orig" hidden><label>Área de origem da equipe auditora</label><input id="c-ao" placeholder="Ex.: Aciaria audita a Trefilaria" style="${inp}"></div>
      <div class="card" style="margin:0 0 10px"><div class="ct">Equipe auditora</div><label>Supervisor</label><input id="c-sup" list="dl-f" style="${inp}"><label>Encarregado</label><input id="c-enc" list="dl-f" style="${inp}"><label>TST</label><input id="c-tst" list="dl-f" style="${inp}"><p class="cs" style="margin:0">TST e pelo menos o supervisor ou o encarregado.</p></div>
      <div class="card" style="margin:0 0 10px"><div class="ct">Auditados (a conformidade entra na nota deles)</div><div id="c-auds"></div><div style="display:flex;gap:6px"><input id="c-an" list="dl-f" placeholder="Nome do funcionário auditado" style="${inp};flex:1"><button class="btn sm primary" id="c-aadd" type="button" style="margin:2px 0 10px">Adicionar</button></div></div>
      <label>Tema (checklist SSTSF ST DD 0042)</label><select id="c-mod" style="${inp}">${Object.keys(AUD).map(m => `<option>${m}</option>`).join('')}</select><div id="c-itens"></div>`
    : tipo === 'insp' ? `<label>Modelo de checklist</label><select id="c-mod" style="${inp}">${Object.keys(MODELOS).map(m => `<option>${m}</option>`).join('')}</select><div id="c-itens"></div>`
    : `<label>Classificação</label><select id="c-cl" style="${inp}"><option value="risco">Comportamento de risco</option><option value="seguro">Comportamento seguro</option></select><label>O que foi observado</label><textarea id="c-desc" rows="3" style="${inp}"></textarea><label>Orientação dada</label><input id="c-ori" style="${inp}"><label>Pessoa observada (opcional)</label><input id="c-pes" list="dl-f" style="${inp}">`;
  sheet(`<div class="top"><h2>${({ dds: 'Novo DDS', insp: 'Nova inspeção', obs: 'Nova observação', aud: 'Nova auditoria' })[tipo]}</h2><button class="btn sm ghost" id="m-x" type="button">Fechar</button></div>${base}${corpo}
    <label>Fotos (até 3)</label><input type="file" id="c-fot" accept="image/*" multiple style="${inp}"><div id="c-fv" style="display:flex;gap:6px;flex-wrap:wrap"></div>
    <button class="btn big primary" id="c-ok" type="button" style="margin-top:10px">Salvar</button>`);
  $('#m-x').onclick = fechar; let fotos = []; const parts = [];
  $('#c-fot').onchange = async e => { for (const f of [...e.target.files].slice(0, 3)) fotos.push(await reduzir(f)); fotos = fotos.slice(-3); $('#c-fv').innerHTML = fotos.map(f => `<img src="${f}" style="width:70px;height:70px;object-fit:cover;border-radius:6px">`).join(''); };
  if (tipo === 'dds') { const pad = padAss($('#c-sig')); const lista = () => $('#c-parts').innerHTML = parts.map((p, i) => `<div style="display:flex;align-items:center;gap:8px;padding:4px 0"><img src="${p.sig}" style="height:34px;background:#fff;border:1px solid var(--line);border-radius:4px"><span style="flex:1">${i + 1}. ${esc(p.nome)}</span></div>`).join('');
    $('#c-lim').onclick = () => pad.limpar();
    $('#c-add').onclick = () => { const n = $('#c-pn').value.trim(); if (!n) return toast('Escreva o nome.', 'bad'); if (pad.vazio()) return toast('Falta a assinatura.', 'bad'); const f = D.func.find(x => norm(x.nome) === norm(n)); parts.push({ fid: f ? f.id : '', nome: f ? f.nome : n, sig: pad.dado() }); pad.limpar(); $('#c-pn').value = ''; lista(); }; }
  const auds = [];
  if (tipo === 'aud') {
    $('#c-ta').onchange = () => { $('#c-orig').hidden = $('#c-ta').value !== 'cruzada'; };
    const lista = () => $('#c-auds').innerHTML = auds.map((a, i) => `<div style="display:flex;align-items:center;gap:8px;padding:4px 0"><span style="flex:1">${i + 1}. ${esc(a.nome)}${a.fid ? '' : ' <span class="badge b-warn">sem cadastro</span>'}</span><button class="btn sm ghost" data-arm="${i}" type="button">×</button></div>`).join('') || '<p class="cs" style="margin:0 0 6px">Nenhum ainda.</p>';
    lista(); $('#c-auds').onclick = e => { const b = e.target.closest('[data-arm]'); if (b) { auds.splice(+b.dataset.arm, 1); lista(); } };
    $('#c-aadd').onclick = () => { const n = $('#c-an').value.trim(); if (!n) return; const f = D.func.find(x => norm(x.nome) === norm(n)); if (auds.some(a => norm(a.nome) === norm(f ? f.nome : n))) return; auds.push({ fid: f ? f.id : '', nome: f ? f.nome : n, funcao: f ? str(f.funcao) : '' }); $('#c-an').value = ''; lista(); };
    const itens = () => { const m = AUD[$('#c-mod').value] || []; $('#c-itens').innerHTML = m.map((t, i) => `<div style="border-bottom:1px solid var(--line);padding:6px 0"><div>${i + 1}. ${esc(t)}</div><div style="display:flex;gap:6px;margin-top:4px">${['C', 'NC', 'NA'].map(s => `<label style="display:flex;gap:4px;align-items:center;font-size:13px"><input type="radio" name="it${i}" value="${s}" ${s === 'C' ? 'checked' : ''}> ${({ C: 'Conforme', NC: 'Não conforme', NA: 'Não aplica' })[s]}</label>`).join('')}</div>
      <div data-pa="${i}" hidden><input data-nota="${i}" placeholder="O quê: ação para corrigir" style="${inp};margin-top:4px"><div style="display:flex;gap:6px"><input data-quem="${i}" list="dl-f" placeholder="Quem" style="${inp};flex:2"><input type="date" data-quando="${i}" style="${inp};flex:1"></div></div></div>`).join('');
      $('#c-itens').onchange = e => { const r = e.target.closest('input[type=radio]'); if (!r) return; const i = r.name.slice(2); const b = document.querySelector(`[data-pa="${i}"]`); if (b) b.hidden = r.value !== 'NC'; }; };
    $('#c-mod').onchange = itens; itens(); }
  if (tipo === 'insp') { const itens = () => { const m = MODELOS[$('#c-mod').value] || []; $('#c-itens').innerHTML = m.map((t, i) => `<div style="border-bottom:1px solid var(--line);padding:6px 0"><div>${esc(t)}</div><div style="display:flex;gap:6px;margin-top:4px">${['C', 'NC', 'NA'].map(s => `<label style="display:flex;gap:4px;align-items:center;font-size:13px"><input type="radio" name="it${i}" value="${s}" ${s === 'C' ? 'checked' : ''}> ${({ C: 'Conforme', NC: 'Não conforme', NA: 'N/A' })[s]}</label>`).join('')}</div><input data-nota="${i}" placeholder="Observação (obrigatória se não conforme)" style="${inp};margin-top:4px"></div>`).join(''); };
    $('#c-mod').onchange = itens; itens(); }
  $('#c-ok').onclick = async () => {
    const d = { tipo, data: $('#c-data').value, hora: $('#c-hora').value, local: $('#c-loc').value.trim(), resp: $('#c-resp').value.trim(), fotos, criadoPor: MEU, criadoUid: UID, criadoEm: new Date().toISOString() };
    d.numero = ({ dds: 'DDS', insp: 'INS', obs: 'OBS', aud: 'AUD' })[tipo] + '-' + d.data.replace(/-/g, '') + '-' + String(Math.floor(Math.random() * 1e4)).padStart(4, '0');
    if (tipo === 'dds') { d.tema = $('#c-tema').value.trim(); d.conteudo = $('#c-cont').value.trim(); d.parts = parts; if (!d.tema) return toast('Informe o tema.', 'bad'); if (!parts.length) return toast('Colete ao menos uma assinatura.', 'bad'); }
    if (tipo === 'insp') { d.modelo = $('#c-mod').value; d.itens = (MODELOS[d.modelo] || []).map((t, i) => ({ t, st: (document.querySelector(`input[name="it${i}"]:checked`) || {}).value || 'C', nota: $(`[data-nota="${i}"]`).value.trim() }));
      if (d.itens.some(i => i.st === 'NC' && !i.nota)) return toast('Descreva os itens não conformes.', 'bad'); }
    if (tipo === 'aud') { d.tipoAud = $('#c-ta').value; d.areaOrigem = d.tipoAud === 'cruzada' ? $('#c-ao').value.trim() : ''; d.modelo = $('#c-mod').value; d.fonte = 'SSTSF ST DD 0042 Rev.10';
      d.equipe = { sup: $('#c-sup').value.trim(), enc: $('#c-enc').value.trim(), tst: $('#c-tst').value.trim() }; d.auditados = auds; d.auditadosIds = auds.map(a => a.fid).filter(Boolean);
      d.itens = (AUD[d.modelo] || []).map((t, i) => ({ t, st: (document.querySelector(`input[name="it${i}"]:checked`) || {}).value || 'C', nota: $(`[data-nota="${i}"]`).value.trim(), quem: $(`[data-quem="${i}"]`).value.trim(), quando: $(`[data-quando="${i}"]`).value }));
      const I = d.itens.filter(i => i.st !== 'NA'); d.conformidade = I.length ? Math.round(I.filter(i => i.st === 'C').length / I.length * 100) : null;
      if (!d.local) return toast('Informe a área auditada.', 'bad'); if (!d.equipe.tst) return toast('Informe o TST da equipe.', 'bad'); if (!d.equipe.sup && !d.equipe.enc) return toast('Informe o supervisor ou o encarregado.', 'bad');
      if (d.tipoAud === 'cruzada' && !d.areaOrigem) return toast('Informe a área de origem da equipe (auditoria cruzada).', 'bad'); if (!auds.length) return toast('Adicione pelo menos um auditado.', 'bad');
      if (d.itens.some(i => i.st === 'NC' && (!i.nota || !i.quem || !i.quando))) return toast('Preencha o plano de ação (o quê, quem e quando) dos itens não conformes.', 'bad');
      d.resp = [d.equipe.sup, d.equipe.enc, d.equipe.tst].filter(Boolean).join(' / '); }
    if (tipo === 'obs') { d.classe = $('#c-cl').value; d.descricao = $('#c-desc').value.trim(); d.orientacao = $('#c-ori').value.trim(); d.pessoa = $('#c-pes').value.trim(); if (!d.descricao) return toast('Descreva o que foi observado.', 'bad'); }
    const b = $('#c-ok'); b.disabled = true;
    try {
      await db.collection('campo').doc().set(d);
      // item não conforme vira ocorrência para o TST tratar
      const nc = tipo === 'insp' || tipo === 'aud' ? d.itens.filter(i => i.st === 'NC') : [];
      for (const i of nc) await db.collection('ocorrencias').doc().set({ tipo: 'condicao', data: d.data, hora: d.hora, titulo: i.t + (tipo === 'aud' ? ' (' + (TAUD[d.tipoAud] || 'auditoria').toLowerCase() + ' ' : ' (inspeção ') + d.numero + ')', descricao: i.nota, local: d.local, envolvidos: tipo === 'aud' ? d.auditados.map(a => a.nome) : [], gravidade: '', imediata: '', fotos: [], numero: 'OC-' + d.data.slice(0, 4) + '-' + String(Math.floor(Math.random() * 1e5)).padStart(5, '0'), status: 'aberta', acoes: tipo === 'aud' ? [{ id: Math.random().toString(36).slice(2, 9), o: i.nota, resp: i.quem, prazo: i.quando, status: 'pendente' }] : [], origem: d.numero, criadoPor: MEU, criadoUid: UID, criadoEm: new Date().toISOString() });
      if (tipo === 'obs' && d.classe === 'risco') await db.collection('ocorrencias').doc().set({ tipo: 'condicao', data: d.data, hora: d.hora, titulo: 'Comportamento de risco (observação ' + d.numero + ')', descricao: d.descricao + (d.orientacao ? '\nOrientação: ' + d.orientacao : ''), local: d.local, envolvidos: d.pessoa ? [d.pessoa] : [], fotos: [], numero: 'OC-' + d.data.slice(0, 4) + '-' + String(Math.floor(Math.random() * 1e5)).padStart(5, '0'), status: 'aberta', acoes: [], origem: d.numero, criadoPor: MEU, criadoUid: UID, criadoEm: new Date().toISOString() });
      toast('Registrado' + (nc.length ? ` (${nc.length} não conformidade(s) enviada(s) para Ocorrências)` : '') + '.', 'ok'); fechar();
    } catch (e) { b.disabled = false; toast('Não foi possível salvar (permissão ou fotos grandes).', 'bad'); }
  };
}
/* papel enviado em Subir documentos: fica em pdocfiles, em partes */
async function abrirPapel(a) { toast('Abrindo…'); try { let b = ''; for (let i = 0; i < (a.partes || 1); i++) b += (await db.doc(`pdocfiles/${a.id}/p/${i}`).get()).data().d; const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); const url = URL.createObjectURL(new Blob([u], { type: a.tipo })), k = document.createElement('a'); k.href = url; k.target = '_blank'; k.click(); setTimeout(() => URL.revokeObjectURL(url), 6e4); } catch (e) { toast('O seu perfil não abre este papel, ou faltou internet.', 'bad'); } }
function ver(id) {
  const r = D.reg.find(x => x.id === id); if (!r) return;
  sheet(`<div class="top"><h2>${esc(r.numero)}</h2><button class="btn sm ghost" id="m-x" type="button">Fechar</button></div>
    <p class="cs" style="margin:0 0 8px">${fmtD(r.data)} ${esc(r.hora || '')} · ${esc(r.local || '—')} · responsável ${esc(r.resp || '—')}</p>
    ${r.tipo === 'dds' ? `<div class="card"><b>${esc(r.tema)}</b><p style="white-space:pre-wrap">${esc(r.conteudo || '')}</p></div><div class="card"><div class="ct">Participantes (${(r.parts || []).length})</div>${(r.parts || []).map((p, i) => `<div style="display:flex;align-items:center;gap:8px;padding:4px 0;border-bottom:1px solid var(--line)"><span style="flex:1">${i + 1}. ${esc(p.nome)}</span>${p.sig ? `<img src="${p.sig}" style="height:34px;background:#fff">` : '<span class="cs" style="margin:0">assinou no papel</span>'}</div>`).join('')}</div>` : ''}
    ${r.arqPapel ? `<div class="card"><div class="ct">Papel assinado</div><p class="cs" style="margin:0 0 8px">Entrou por Subir documentos. O original está guardado.</p><button class="btn sm primary" id="c-papel" type="button">Abrir o papel</button></div>` : ''}
    ${r.tipo === 'insp' ? `<div class="card"><div class="ct">${esc(r.modelo)}</div>${(r.itens || []).map(i => `<div style="display:flex;gap:8px;padding:4px 0;border-bottom:1px solid var(--line)"><span style="flex:1">${esc(i.t)}${i.nota ? `<br><span style="font-size:12px;color:var(--muted)">${esc(i.nota)}</span>` : ''}</span><span class="badge ${i.st === 'C' ? 'b-ok' : i.st === 'NC' ? 'b-bad' : 'b-mut'}">${({ C: 'Conforme', NC: 'Não conforme', NA: 'N/A' })[i.st]}</span></div>`).join('')}</div>` : ''}
    ${r.tipo === 'aud' ? `<div class="card"><b>${esc(TAUD[r.tipoAud] || 'Auditoria')}</b> · ${esc(r.modelo)} · <b>${r.conformidade ?? '—'}% conforme</b><p class="cs" style="margin:4px 0">Equipe: supervisor ${esc((r.equipe || {}).sup || '—')} · encarregado ${esc((r.equipe || {}).enc || '—')} · TST ${esc((r.equipe || {}).tst || '—')}${r.areaOrigem ? ' · área de origem ' + esc(r.areaOrigem) : ''}<br>Auditados: ${esc((r.auditados || []).map(a => a.nome).join(', '))}<br>Base: ${esc(r.fonte || '')}</p></div>
      ${(r.analise || {}).texto ? `<div class="card"><div class="ct">Análise</div><p style="white-space:pre-wrap;margin:0">${esc(r.analise.texto)}</p><p class="cs" style="margin:6px 0 0">Aprovada por ${esc(r.analise.por)} em ${fmtD(r.analise.em)}</p></div>` : ''}<div class="actions"><button class="btn sm ghost" id="c-rel" type="button">Relatório em PDF</button></div>
      <div class="card">${(r.itens || []).map((i, n) => `<div style="display:flex;gap:8px;padding:4px 0;border-bottom:1px solid var(--line)"><span style="flex:1">${n + 1}. ${esc(i.t)}${i.nota ? `<br><span style="font-size:12px;color:var(--muted)">Ação: ${esc(i.nota)} · ${esc(i.quem || '')} · ${fmtD(i.quando)}</span>` : ''}</span><span class="badge ${i.st === 'C' ? 'b-ok' : i.st === 'NC' ? 'b-bad' : 'b-mut'}">${({ C: 'Conforme', NC: 'Não conforme', NA: 'Não aplica' })[i.st]}</span></div>`).join('')}</div>` : ''}
    ${r.tipo === 'obs' ? `<div class="card"><b>${r.classe === 'risco' ? 'Comportamento de risco' : 'Comportamento seguro'}</b><p style="white-space:pre-wrap">${esc(r.descricao || '')}</p>${r.orientacao ? `<p class="cs">Orientação: ${esc(r.orientacao)}</p>` : ''}${r.pessoa ? `<p class="cs">Pessoa: ${esc(r.pessoa)}</p>` : ''}</div>` : ''}
    ${(r.fotos || []).length ? `<div style="display:flex;gap:6px;flex-wrap:wrap">${r.fotos.map(f => `<a href="${f}" target="_blank" rel="noopener"><img src="${f}" style="width:90px;height:90px;object-fit:cover;border-radius:6px"></a>`).join('')}</div>` : ''}
    ${PODE ? '<div class="actions"><button class="btn danger" id="c-del" type="button">Excluir</button></div>' : ''}`);
  if ($('#c-papel')) $('#c-papel').onclick = () => abrirPapel(r.arqPapel); if ($('#c-rel')) $('#c-rel').onclick = () => { toast('Gerando…'); window.AUDIT.relatorio(r, window.AUDIT.analisar(r, D.reg, [], hoje())).catch(() => toast('Sem internet para gerar o PDF.', 'bad')); };
  $('#m-x').onclick = fechar; const del = $('#c-del'); if (del) del.onclick = async () => { if (!confirm('Excluir o registro ' + r.numero + '?')) return; try { await db.doc('campo/' + id).delete(); fechar(); } catch (e) { toast('Não foi possível excluir.', 'bad'); } };
}
document.addEventListener('click', e => {
  const t = e.target.closest('#seg [data-tab]'); if (t) { V.tab = t.dataset.tab; render(); return; }
  const r = e.target.closest('[data-reg]'); if (r) { ver(r.dataset.reg); return; }
  if (e.target.id === 'modal') fechar();
});
(async () => {
  db = await claude.use('db'); const F = window.__FB || {}; MEU = F.nome || ''; UID = F.uid || ''; PODE = ['admin', 'gerente', 'gestao', 'tst'].includes(F.papelGeral);
  db.collection('campo').onSnapshot(s => { D.reg = s.docs.map(d => Object.assign({}, d.data(), { id: d.id })); render(); }, () => toast('Sem permissão (publique as regras do Firestore).', 'bad'));
  db.cached('funcionarios', L => { D.func = L; }, () => {});
  const c = $('#conn'); c.textContent = 'Online'; c.className = 'conn ok'; render();
})();
