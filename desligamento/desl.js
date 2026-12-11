/* Checklist de desligamento: o RH abre o desligamento e vai marcando cada etapa. O portal mostra o que a pessoa ainda tem
   (cautelas de ferramentas abertas, EPIs entregues) e, no fim, marca o funcionário como desligado no cadastro (com data, tipo e motivo,
   os mesmos campos do cadastro de Ferramentas & EPI). Dados: desligamentos/{funcionarioId}. Gate: módulo Admissão (RH).
   Automático (dez/2026): cada etapa tem um responsável (perfil) e um prazo contado da data da saída; o portal marca sozinho
   "ferramentas" (sem cautela aberta), confere o acesso ao portal do aluno (com botão para desativar), avisa o prazo do ASO demissional e da rescisão,
   mostra a vaga fixa que reabre na conclusão e monta o comunicado para a contabilidade (o RH copia e envia; nada sai sozinho).
   Os avisos no celular de cada responsável saem pelo tools/push.mjs (seção "desligamentos"). */
"use strict";
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = v => v == null ? '' : String(v);
const norm = s => str(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const fmtD = s => { const p = str(s).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : '—'; };
let tt; const toast = (t, k) => { const e = $('#toast'); e.textContent = t; e.className = 'show ' + (k || ''); clearTimeout(tt); tt = setTimeout(() => e.className = '', 3200); };
const sheet = h => { $('#sheet').innerHTML = h; $('#modal').hidden = false; $('#sheet').scrollTop = 0; };
const fechar = () => { V.ver = ''; $('#modal').hidden = true; $('#sheet').innerHTML = ''; render(); };
const DEM_TIPO = ['Pedido de demissão', 'Dispensa sem justa causa', 'Dispensa por justa causa', 'Término do contrato de experiência', 'Término de contrato por prazo determinado', 'Acordo entre as partes', 'Encerramento de contrato PJ', 'Aposentadoria', 'Falecimento', 'Outro'];
const DEM_MOT = ['Desempenho', 'Assiduidade (faltas e atrasos)', 'Comportamento e disciplina', 'Descumprimento de normas de segurança', 'Adaptação à função', 'Redução de quadro', 'Fim de contrato ou obra no cliente', 'Proposta de outra empresa', 'Salário e benefícios', 'Mudança de cidade', 'Motivos pessoais ou familiares', 'Saúde', 'Aposentadoria', 'Outro'];
const AVISO = ['Trabalhado', 'Indenizado', 'Dispensado', 'Não se aplica'];
/* etapas: [chave, texto, ajuda, responsável (perfil), prazo em dias depois da saída ('' = sem prazo), automática] */
const ETAPAS = [
  ['comunicado', 'Comunicado de desligamento entregue e assinado', 'Ou pedido de demissão do funcionário.', 'rh', 0],
  ['aviso', 'Aviso prévio definido e registrado', '', 'rh', 0],
  ['ferramentas', 'Ferramentas devolvidas (cautelas fechadas)', 'O portal marca sozinho quando não há cautela aberta.', 'almox', 0, 1],
  ['epi', 'EPIs devolvidos ou baixados', 'Crachá, uniforme, cinto e o que for de devolução.', 'almox', 0],
  ['demissional', 'Exame demissional (ASO) feito', 'Informe a data e se ficou apto.', 'tst', 10],
  ['contab', 'Documentos enviados à contabilidade (rescisão)', 'Use “Copiar comunicado” abaixo.', 'rh', 1],
  ['acessos', 'Acessos bloqueados', 'Roleta/crachá da ArcelorMittal, RHiD, usuário do portal e grupos. O portal confere o usuário do portal do aluno.', 'admin', 1],
  ['cliente', 'Cliente avisado (desmobilização na ArcelorMittal)', '', 'gerente', 1],
  ['entrevista', 'Entrevista de desligamento feita', 'Ajuda a entender o turnover.', 'rh', ''],
  ['homolog', 'Rescisão paga e assinada', 'Prazo legal: 10 dias da saída (CLT art. 477).', 'rh', 10],
  ['arquivo', 'Documentos arquivados (pasta do funcionário vai para o Arquivo morto)', 'O script do Drive move a pasta para "03 - Desligados" quando o cadastro fica desligado.', 'rh', '']
];
const QUEM = { rh: 'RH', almox: 'Almoxarifado', tst: 'TST', admin: 'Administrador', gerente: 'Gerente / gestão' };
/* ASO demissional (NR-07, 7.5.11): até 10 dias da saída; pode ser dispensado se o último exame tiver menos de 90 dias (grau de risco 3 e 4)
   ou 135 dias (grau 1 e 2). Previne = grau 3 (conferir no PCMSO). */
const ASO_DISPENSA_DIAS = 90;
const addD = (s, n) => { const d = new Date(str(s).slice(0, 10) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const difD = (a, b) => Math.round((Date.parse(str(b).slice(0, 10) + 'T12:00:00Z') - Date.parse(str(a).slice(0, 10) + 'T12:00:00Z')) / 864e5);
/* prazos de um desligamento: etapas não feitas que têm prazo, com a data limite e os dias que faltam (negativo = vencido) */
const prazos = d => !d.data ? [] : ETAPAS.filter(([k, , , , p]) => p !== '' && !(d.etapas || {})[k]).map(([k, t, , q, p]) => { const lim = addD(d.data, p); return { k, t, q, lim, falta: difD(hoje(), lim) }; }).sort((a, b) => a.falta - b.falta);
const badgePrazo = x => x.falta < 0 ? `<span class="badge b-bad">vencido há ${-x.falta} d</span>` : x.falta <= 2 ? `<span class="badge b-warn">${x.falta ? 'vence em ' + x.falta + ' d' : 'vence hoje'}</span>` : `<span class="badge b-mut">até ${fmtD(x.lim)}</span>`;
/* vaga fixa da pessoa: mesma regra do módulo Vagas (função e, se preenchidos, área, subárea e unidade) */
const normV = s => norm(s).replace(/\s+/g, ' ');
const vagaDe = f => D.vagas.filter(v => v.ativa !== false).find(v => normV(f.funcao) && normV(f.funcao) === normV(v.funcao) && (!normV(v.area) || normV(f.area) === normV(v.area)) && (!normV(v.subarea) || normV(f.subarea) === normV(v.subarea)) && (!normV(v.unidade) || !normV(f.unidade) || normV(f.unidade) === normV(v.unidade)));
const PERG = ['O que mais te motivou a sair (ou o que levou ao desligamento)?', 'Como foi a relação com a liderança?', 'Você recebeu os treinamentos e EPIs necessários?', 'O que a Previne pode melhorar?', 'Voltaria a trabalhar na Previne?'];
const D = { func: [], ds: {}, caut: [], ent: [], vagas: [], usu: {} };
const V = { tab: 'and', busca: '' };
let db = null, PODE = false, MEU = '';
const funcBy = id => D.func.find(f => f.id === id) || {};

function render() {
  $$('#seg button').forEach(b => b.classList.toggle('on', b.dataset.tab === V.tab));
  const and = Object.values(D.ds).filter(d => d.status !== 'concluido'), fim = Object.values(D.ds).filter(d => d.status === 'concluido');
  if (V.tab === 'novo') {
    let L = D.func.filter(f => f.ativo !== false && !(D.ds[f.id] && D.ds[f.id].status !== 'concluido'));
    if (V.busca) { const q = norm(V.busca); L = L.filter(f => norm(f.nome).includes(q) || str(f.matricula).includes(q)); }
    L.sort((a, b) => str(a.nome).localeCompare(str(b.nome), 'pt'));
    $('#body').innerHTML = `<div class="card"><div class="ct">Iniciar desligamento</div><input id="busca" placeholder="Buscar funcionário ativo" value="${esc(V.busca)}" style="width:100%;padding:9px;border:1px solid #cfd4dc;border-radius:8px"></div>
      <div class="card">${L.slice(0, 200).map(f => `<div style="display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--line)"><div style="flex:1"><b>${esc(f.nome)}</b><br><span style="font-size:12px;color:var(--muted)">${esc(f.matricula || '')} · ${esc(f.funcao || '')}</span></div>${PODE ? `<button class="btn sm ghost" data-ini="${esc(f.id)}" type="button">Iniciar</button>` : ''}</div>`).join('') || '<p class="cs">Ninguém encontrado.</p>'}</div>`;
    return;
  }
  const L = (V.tab === 'and' ? and : fim).sort((a, b) => str(b.data).localeCompare(str(a.data)));
  const venc = and.filter(d => prazos(d).some(x => x.falta < 0)).length;
  $('#body').innerHTML = `<div class="kpis">${kpiH('Em andamento', and.length)}${kpiH('Concluídos', fim.length)}${kpiH('Com ferramenta em posse', and.filter(d => cautAbertas(d.fid).length).length)}${kpiH('Com prazo vencido', venc)}</div>
    <div class="card">${L.map(d => { const n = ETAPAS.filter(([k]) => (d.etapas || {})[k]).length; const ca = cautAbertas(d.fid).length;
      return `<button data-ver="${esc(d.fid)}" type="button" style="display:flex;gap:10px;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid var(--line);padding:10px 0;cursor:pointer">
        <div style="flex:1"><b>${esc(d.nome)}</b><br><span style="font-size:12px;color:var(--muted)">Saída ${fmtD(d.data)} · ${esc(d.tipo || '—')}${ca ? ` · <b style="color:var(--bad)">${ca} cautela(s) aberta(s)</b>` : ''}${d.status !== 'concluido' && prazos(d).length ? ' · ' + esc(prazos(d)[0].t.split(' (')[0]) + ' ' + badgePrazo(prazos(d)[0]) : ''}</span></div>
        <div style="text-align:right"><b>${n}/${ETAPAS.length}</b><br><span style="font-size:12px;color:var(--muted)">etapas</span></div></button>`; }).join('') || `<p class="cs">${V.tab === 'and' ? 'Nenhum desligamento em andamento.' : 'Nenhum desligamento concluído.'}</p>`}</div>`;
}
const kpiH = (t, n) => `<div class="kpi"><div class="n">${n}</div><div class="t">${t}</div></div>`;
const cautAbertas = fid => D.caut.filter(c => c.funcionarioId === fid && c.status === 'aberta');

function iniciar(fid) {
  const f = funcBy(fid); const inp = 'width:100%;padding:9px;border:1px solid #cfd4dc;border-radius:8px;margin:2px 0 10px';
  sheet(`<div class="top"><h2>Desligamento · ${esc(f.nome)}</h2><button class="btn sm ghost" id="m-x" type="button">Fechar</button></div>
    <label>Data da saída</label><input type="date" id="d-data" value="${hoje()}" style="${inp}">
    <label>Tipo</label><select id="d-tipo" style="${inp}">${DEM_TIPO.map(t => `<option>${t}</option>`).join('')}</select>
    <label>Motivo</label><select id="d-mot" style="${inp}"><option value="">— escolha —</option>${DEM_MOT.map(t => `<option>${t}</option>`).join('')}</select>
    <label>Aviso prévio</label><select id="d-av" style="${inp}">${AVISO.map(t => `<option>${t}</option>`).join('')}</select>
    <label>Observação (só a gestão vê)</label><input id="d-obs" style="${inp}">
    <button class="btn big primary" id="d-ok" type="button">Abrir o checklist</button>`);
  $('#m-x').onclick = fechar;
  $('#d-ok').onclick = async () => { const d = { fid, nome: str(f.nome), matricula: str(f.matricula), funcao: str(f.funcao), data: $('#d-data').value, tipo: $('#d-tipo').value, motivo: $('#d-mot').value, aviso: $('#d-av').value, obs: $('#d-obs').value.trim(), etapas: {}, status: 'andamento', abertoPor: MEU, abertoEm: new Date().toISOString(), unidade: str(f.unidade), area: str(f.area), asoAnterior: str(f.asoData).slice(0, 10) };
    if (!d.data || !d.motivo) return toast('Informe a data e o motivo.', 'bad');
    try { await db.doc('desligamentos/' + fid).set(d); toast('Checklist aberto.', 'ok'); V.tab = 'and'; ver(fid); } catch (e) { toast('Não foi possível salvar (permissão?).', 'bad'); } };
}
function ver(fid) {
  V.ver = fid;
  const d = D.ds[fid] || {}; const f = funcBy(fid); const E = d.etapas = d.etapas || {}; const ca = cautAbertas(fid);
  if (!D.entOk) D.entOk = {}; if (!D.entOk[fid]) { D.entOk[fid] = 1; db.collection('entregas').where('funcionarioId', '==', fid).get().then(q => { D.ent = D.ent.filter(x => x.funcionarioId !== fid).concat(q.docs.map(d => d.data())); render(); }).catch(() => {}); }
  if (!D.usuOk) D.usuOk = {}; if (!D.usuOk[fid]) { D.usuOk[fid] = 1; db.collection('usuarios').where('funcionarioId', '==', fid).get().then(q => { D.usu[fid] = q.docs.map(x => Object.assign({}, x.data(), { uid: x.id })); auto(fid); if (V.ver === fid) ver(fid); }).catch(() => { D.usu[fid] = null; }); }
  const usuAt = (D.usu[fid] || []).filter(u => u.ativo !== false); const vg = vagaDe(f); const pz = d.status === 'concluido' ? [] : prazos(d);
  const asoAnt = str(f.asoData || d.asoAnterior).slice(0, 10); const asoDias = asoAnt && d.data ? difD(asoAnt, d.data) : null;
  const ents = D.ent.filter(x => x.funcionarioId === fid).sort((a, b) => str(b.data).localeCompare(str(a.data))).slice(0, 12);
  const inp = 'width:100%;padding:8px;border:1px solid #cfd4dc;border-radius:8px;margin:2px 0 8px'; const ent = d.entrevista || {};
  sheet(`<div class="top"><h2>${esc(d.nome || f.nome)}</h2><button class="btn sm ghost" id="m-x" type="button">Fechar</button></div>
    <p class="cs" style="margin:0 0 8px">Saída ${fmtD(d.data)} · ${esc(d.tipo)} · ${esc(d.motivo)} · aviso ${esc(d.aviso || '—')}${d.status === 'concluido' ? ` · <b>concluído em ${fmtD(d.concluidoEm)} por ${esc(d.concluidoPor || '')}</b>` : ''}</p>
    <div class="card"><div class="ct">O que a pessoa ainda tem</div>
      ${ca.length ? ca.map(c => `<p style="margin:3px 0"><b style="color:var(--bad)">Cautela ${esc(c.numero)}</b>: ${(c.itens || []).filter(i => !i.devolvido).map(i => esc(i.codigo + ' ' + i.descricao)).join(', ')}</p>`).join('') : '<p class="cs" style="margin:0">Nenhuma cautela de ferramenta aberta. ✅</p>'}
      ${ents.length ? `<p class="cs" style="margin:8px 0 2px">Últimas entregas de EPI:</p>${ents.map(x => `<p style="margin:2px 0;font-size:13px">${fmtD(x.data)} · ${esc((x.itens || []).map(i => i.nome || i.epiNome || '').filter(Boolean).join(', ') || x.numero)}</p>`).join('')}` : ''}</div>
    ${pz.length ? `<div class="card"><div class="ct">Prazos</div>${pz.map(x => `<div style="display:flex;gap:8px;align-items:center;padding:5px 0;border-bottom:1px solid var(--line)"><span style="flex:1">${esc(x.t)} <span style="font-size:12px;color:var(--muted)">· ${esc(QUEM[x.q] || x.q)}</span></span>${badgePrazo(x)}</div>`).join('')}
      ${!E.demissional && asoDias != null ? `<p class="cs" style="margin:8px 0 0">Último ASO em ${fmtD(asoAnt)} (${asoDias} dias antes da saída). ${asoDias >= 0 && asoDias < ASO_DISPENSA_DIAS ? `<b>Menos de ${ASO_DISPENSA_DIAS} dias: o demissional pode ser dispensado (NR-07). Confirme com o médico do trabalho.</b>` : `Mais de ${ASO_DISPENSA_DIAS} dias: o demissional é obrigatório (NR-07).`}</p>` : ''}</div>` : ''}
    <div class="card"><div class="ct">Vaga fixa</div>${vg ? `<p style="margin:0">${esc(vg.nome)}${vg.unidade || vg.area ? ' · ' + esc([vg.unidade, vg.area, vg.subarea].filter(Boolean).join(' · ')) : ''}</p><p class="cs" style="margin:4px 0 0">${d.status === 'concluido' ? 'A vaga ficou aberta para reposição desde ' + fmtD(d.data) + '.' : 'Ao concluir, a vaga fica aberta para reposição e o tempo conta a partir de ' + fmtD(d.data) + '.'}</p>${PODE ? `<div class="actions" style="margin-top:8px"><a class="btn sm ghost" href="../admissao/?vaga=${esc(vg.id)}" style="text-decoration:none">Começar contratação da reposição</a></div>` : ''}` : '<p class="cs" style="margin:0">Nenhuma vaga fixa com a mesma função, área e unidade. A saída conta só no turnover.</p>'}</div>
    <div class="card"><div class="ct">Acesso ao portal do aluno</div>${D.usu[fid] === undefined ? '<p class="cs" style="margin:0">Conferindo…</p>' : D.usu[fid] === null ? '<p class="cs" style="margin:0">Sem permissão para ver os usuários.</p>' : usuAt.length ? `<p style="margin:0">${usuAt.length} acesso(s) ativo(s): ${usuAt.map(u => esc(u.login || u.email || u.nome)).join(', ')}</p>${PODE && d.status !== 'concluido' ? '<div class="actions" style="margin-top:8px"><button class="btn sm danger" id="d-usu" type="button">Desativar acesso ao portal</button></div>' : ''}` : '<p class="cs" style="margin:0">Nenhum acesso ativo ao portal. ✅ (roleta, RHiD e grupos continuam com a etapa “Acessos bloqueados”)</p>'}</div>
    <div class="card"><div class="ct">Comunicado à contabilidade</div><p class="cs" style="margin:0 0 6px">O portal monta o texto; o RH envia pelo e-mail de sempre. Nada é enviado sozinho.</p><textarea id="d-com" rows="7" readonly style="${inp};font-size:13px">${esc(comunicado(d, f))}</textarea><button class="btn sm ghost" id="d-copia" type="button">Copiar comunicado</button></div>
    <div class="card"><div class="ct">Checklist</div>${ETAPAS.map(([k, t, h]) => { const e = E[k]; return `<label style="display:flex;gap:10px;align-items:flex-start;padding:7px 0;border-bottom:1px solid var(--line)"><input type="checkbox" data-et="${k}" ${e ? 'checked' : ''} ${PODE && d.status !== 'concluido' ? '' : 'disabled'} style="margin-top:3px">
      <span style="flex:1">${esc(t)}${h ? `<br><span style="font-size:12px;color:var(--muted)">${esc(h)}</span>` : ''}<br><span style="font-size:12px;color:var(--muted)">${esc(QUEM[ETAPAS.find(x => x[0] === k)[3]] || '')}${ETAPAS.find(x => x[0] === k)[5] ? ' · automática' : ''}</span>${e ? `<br><span style="font-size:12px;color:var(--ok)">✔ ${esc(e.por || '')} em ${fmtD(e.em)}${e.nota ? ' · ' + esc(e.nota) : ''}</span>` : ''}${k === 'ferramentas' && ca.length && !e ? '<br><span style="font-size:12px;color:var(--bad)">Ainda há cautela aberta.</span>' : ''}</span></label>`; }).join('')}</div>
    <div class="card"><div class="ct">Entrevista de desligamento</div>${PERG.map((p, i) => `<label style="font-size:13px">${esc(p)}</label><textarea data-pg="${i}" rows="2" style="${inp}" ${PODE && d.status !== 'concluido' ? '' : 'disabled'}>${esc((ent.r || [])[i] || '')}</textarea>`).join('')}
      ${PODE && d.status !== 'concluido' ? '<button class="btn sm ghost" id="d-ent" type="button">Salvar entrevista</button>' : ''}</div>
    ${PODE && d.status !== 'concluido' ? `<div class="actions"><button class="btn danger" id="d-cancel" type="button">Cancelar desligamento</button><button class="btn primary" id="d-fim" type="button">Concluir e marcar como desligado</button></div>` : ''}`);
  $('#m-x').onclick = fechar;
  $('#d-copia').onclick = () => { const t = $('#d-com'); t.select(); (navigator.clipboard ? navigator.clipboard.writeText(t.value) : Promise.reject()).then(() => toast('Comunicado copiado.', 'ok')).catch(() => { document.execCommand('copy'); toast('Comunicado copiado.', 'ok'); }); };
  if (!PODE || d.status === 'concluido') return;
  const bu = $('#d-usu'); if (bu) bu.onclick = async () => { if (!confirm(`Desativar o acesso de ${d.nome} ao portal do aluno? Dá para reativar depois em Usuários.`)) return;
    try { for (const u of usuAt) await db.doc('usuarios/' + u.uid).update({ ativo: false, desativadoEm: new Date().toISOString(), desativadoPor: MEU, desativadoMotivo: 'desligamento' }); D.usuOk[fid] = 0; toast('Acesso desativado.', 'ok'); ver(fid); } catch (e) { toast('Não foi possível desativar (permissão?).', 'bad'); } };
  $$('[data-et]').forEach(c => c.onchange = async () => { const k = c.dataset.et; let nota = '';
    if (c.checked && k === 'ferramentas' && ca.length && !confirm('Ainda há cautela aberta no Ferramentas & EPI. Marcar mesmo assim?')) { c.checked = false; return; }
    if (c.checked && k === 'demissional') { nota = prompt('Data do exame e resultado (ex.: 05/12/2026, apto).' + (asoDias != null && asoDias >= 0 && asoDias < ASO_DISPENSA_DIAS ? ' Se foi dispensado pelo médico, escreva "dispensado".' : ''), '') || ''; }
    if (c.checked) E[k] = { por: MEU, em: new Date().toISOString(), nota }; else delete E[k];
    try { await db.doc('desligamentos/' + fid).update({ etapas: Object.assign({}, E) }); } catch (e) { toast('Não foi possível salvar.', 'bad'); } });
  $('#d-ent').onclick = async () => { try { await db.doc('desligamentos/' + fid).set({ entrevista: { r: $$('[data-pg]').map(t => t.value.trim()), por: MEU, em: new Date().toISOString() }, etapas: Object.assign(E, { entrevista: E.entrevista || { por: MEU, em: new Date().toISOString() } }) }, { merge: true }); toast('Entrevista salva.', 'ok'); } catch (e) { toast('Não foi possível salvar.', 'bad'); } };
  $('#d-cancel').onclick = async () => { if (!confirm('Cancelar este desligamento? O checklist é apagado e o funcionário continua ativo.')) return; try { await db.doc('desligamentos/' + fid).delete(); toast('Desligamento cancelado.', 'ok'); fechar(); } catch (e) { toast('Não foi possível cancelar.', 'bad'); } };
  $('#d-fim').onclick = async () => {
    const falta = ETAPAS.filter(([k]) => !E[k]).map(([, t]) => t);
    if (!confirm(`${falta.length ? `Faltam ${falta.length} etapa(s):\n- ${falta.join('\n- ')}\n\n` : ''}Concluir e marcar ${d.nome} como desligado no cadastro (saída ${fmtD(d.data)})?${vg ? `\n\nA vaga fixa "${vg.nome}" fica aberta para reposição.` : ''}`)) return;
    try {
      await db.doc('funcionarios/' + fid).update({ ativo: false, demissao: d.data, demissaoTipo: d.tipo, demissaoMotivo: d.motivo, demissaoObs: d.obs || '', situacao: 'Desligado' });
      await db.doc('desligamentos/' + fid).set({ status: 'concluido', concluidoPor: MEU, concluidoEm: new Date().toISOString(), faltaram: falta, vagaId: vg ? vg.id : '', vagaNome: vg ? str(vg.nome) : '' }, { merge: true });
      toast('Desligamento concluído.', 'ok'); fechar();
    } catch (e) { toast('Não foi possível concluir (permissão?).', 'bad'); }
  };
}

/* marca sozinho as etapas que o portal consegue conferir (só quem pode editar grava; nunca desmarca o que alguém marcou) */
const autoFeito = {};
async function auto(fid) {
  const d = D.ds[fid]; if (!PODE || !d || d.status === 'concluido' || !db) return; const E = d.etapas || {}; const novo = {}; const em = new Date().toISOString();
  if (!E.ferramentas && D.cautOk && !cautAbertas(fid).length) novo.ferramentas = { por: 'Portal (automático)', em, nota: 'sem cautela aberta', auto: true };
  const ks = Object.keys(novo).filter(k => !autoFeito[fid + k]); if (!ks.length) return; ks.forEach(k => autoFeito[fid + k] = 1);
  try { await db.doc('desligamentos/' + fid).set({ etapas: Object.assign({}, E, ...ks.map(k => ({ [k]: novo[k] }))) }, { merge: true }); } catch (e) { }
}
/* texto para a contabilidade: só dados da saída (sem salário, sem motivo interno, sem observação da gestão) */
function comunicado(d, f) {
  const L = ['Desligamento de funcionário', '', 'Nome: ' + str(d.nome || f.nome), f.cpf ? 'CPF: ' + str(f.cpf) : null, d.matricula || f.matricula ? 'Matrícula: ' + str(d.matricula || f.matricula) : null, 'Função: ' + str(d.funcao || f.funcao || '—'),
    f.admissao ? 'Admissão: ' + fmtD(f.admissao) : null, 'Data da saída: ' + fmtD(d.data), 'Tipo: ' + str(d.tipo), 'Aviso prévio: ' + str(d.aviso || '—'),
    '', 'Pedimos o cálculo da rescisão e os documentos para assinatura. Prazo de pagamento: ' + fmtD(addD(d.data, 10)) + ' (10 dias da saída).', '', 'PREVINE INSTALAÇÃO E MANUTENÇÃO ELÉTRICA LTDA'];
  return L.filter(x => x !== null).join('\n');
}

document.addEventListener('click', e => {
  const t = e.target.closest('#seg [data-tab]'); if (t) { V.tab = t.dataset.tab; render(); return; }
  const i = e.target.closest('[data-ini]'); if (i) { iniciar(i.dataset.ini); return; }
  const v = e.target.closest('[data-ver]'); if (v) { ver(v.dataset.ver); return; }
  if (e.target.id === 'modal') fechar();
});
let tb; document.addEventListener('input', e => { if (e.target.id === 'busca') { clearTimeout(tb); tb = setTimeout(() => { V.busca = e.target.value; render(); const n = $('#busca'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); } });
(async () => {
  db = await claude.use('db'); const F = window.__FB || {}; MEU = F.nome || ''; PODE = F.papelGeral === 'admin' || ['rh', 'admin', 'gestao', 'gerente'].includes(F.papel) || ['gestao', 'gerente'].includes(F.papelGeral);
  const reabre = () => { render(); if (V.ver && !$('#modal').hidden && $('#sheet [data-et]') && !(document.activeElement && /TEXTAREA|INPUT/.test(document.activeElement.tagName) && document.activeElement.type !== 'checkbox')) ver(V.ver); };
  db.cached('funcionarios', L => { D.func = L; render(); }, () => toast('Sem permissão para ver os funcionários.', 'bad'));
  db.collection('desligamentos').onSnapshot(s => { D.ds = {}; s.docs.forEach(d => D.ds[d.id] = Object.assign({}, d.data(), { fid: d.id })); Object.keys(D.ds).forEach(auto); reabre(); }, () => {});
  db.collection('cautelas').where('status', '==', 'aberta').onSnapshot(s => { D.caut = s.docs.map(d => d.data()); D.cautOk = true; Object.keys(D.ds).forEach(auto); render(); }, () => {});
  db.collection('vagas').onSnapshot(s => { D.vagas = s.docs.map(d => Object.assign({}, d.data(), { id: d.id })); render(); }, () => {});
  D.ent = [];
  const c = $('#conn'); c.textContent = 'Online'; c.className = 'conn ok'; render();
})();
