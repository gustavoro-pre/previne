/* Matriz de lançamentos do Portal RDO (aba do Resumo financeiro).
   Lê rdo_matriz/{AAAA-MM}, gravado pelo robô de lançamento toda manhã depois de lançar (tools/rdo-matriz-gravar.mjs).
   rdo_matriz/{mes} = { mes, dadosAte, geradoEm, fonte, feriados: { dia: nome },
     estados: { COD: { txt, cor, fonte, nome, desc } },
     pessoas: [{ login, cod, nome, om, escala, d: { dia: { e, n, s, r, esp, med, pago } } }],
     dias: { dia: { s, r, esp, falta, menor } },
     erros: [{ g, nome, cod, login, om, dias: ['dd/mm'], motivo, fazer, quem }], errosGrupos: [{ g, titulo, tipo: 'portal' | 'dado' }], errosFonte }
   erros = o que não dá para lançar, da planilha única de pendências que o robô atualiza toda manhã.
   e = estado do dia (OK lançado e medido >= pago no RHiD; MP/RP medido menor que o pago; R com restrição; X falta lançar; SR sem registro;
       FT falta; AB abono; AJ ausência justificada (atestado, INSS, férias, folga, do RHiD); AB também para home office; FG folga; FER feriado; NM fora por regra; DS desligado; NL ainda não conferido; FUT dia que não chegou; OKN noite lançada no dia anterior)
   s = R$ lançado sem restrição, r = R$ com restrição, esp = R$ esperado pela escala, med = minutos medidos, pago = minutos pagos pelo ponto.
   Só leitura no portal. Mesmo acesso do Resumo financeiro (Administrador, Gestão e Gerente). */
"use strict";
(() => {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const brl = v => (+v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const mil = v => v ? ((+v || 0) / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '';
  const SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const LOGIN = { '4200': '4200 Siderurgia', '4300': '4300 Trefilaria' };
  const LANCADO = ['OK', 'OKN', 'MP', 'RP', 'R'];
  const ORDEM_LEG = ['OK', 'MP', 'R', 'RP', 'X', 'SR', 'FT', 'AB', 'AJ', 'FG', 'FER', 'NM', 'DS', 'NL', 'FUT'];
  const F = { login: '', busca: '', pend: false, sub: 'mat' };
  let DOC = null, EL = null;

  const css = `
  .rm-wrap{overflow:auto;max-height:70vh;border:1px solid var(--line);border-radius:10px;background:#fff}
  table.rm{border-collapse:separate;border-spacing:0;font-size:12px}
  .rm th,.rm td{border-bottom:1px solid var(--line);border-right:1px solid #eef0f3;padding:0;text-align:center;white-space:nowrap}
  .rm thead th{position:sticky;top:0;z-index:3;background:#f8f9fb;font-weight:600;color:var(--muted);padding:4px 2px}
  .rm thead th.we{background:#e9ebef}.rm thead th.fe{background:#d6e6f5}
  .rm .nm{position:sticky;left:0;z-index:2;background:#fff;text-align:left;padding:4px 8px;min-width:190px;max-width:230px;overflow:hidden;text-overflow:ellipsis}
  .rm thead .nm{z-index:4;background:#f8f9fb}
  .rm .nm small{display:block;color:var(--muted);font-family:"IBM Plex Mono",monospace;font-size:11px}
  .rm td.c{width:26px;min-width:26px;height:30px;font-weight:600;cursor:pointer}
  .rm td.c:hover{outline:2px solid var(--ink);outline-offset:-2px}
  .rm td.t{padding:4px 8px;text-align:right;font-variant-numeric:tabular-nums}
  .rm tr.grp td{background:var(--ink);color:#fff;text-align:left;padding:5px 8px;font-weight:600;position:sticky;left:0}
  .rm tfoot td{background:#f8f9fb;font-variant-numeric:tabular-nums;font-size:11px;padding:4px 2px}
  .rm tfoot td.nm{background:#f8f9fb;font-weight:600;font-size:12px}
  .rm-leg{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--muted);margin-top:10px}
  .rm-leg span{display:inline-flex;align-items:center;gap:6px}
  .rm-eg td{background:var(--mut-bg);font-weight:600;padding:8px 6px}
  .rm-eg td small{font-weight:400;color:var(--muted);margin-left:6px}
  .rm-dias{font-family:"IBM Plex Mono",monospace;font-size:12px;white-space:normal}
  .rm-leg i{display:inline-grid;place-items:center;min-width:22px;height:18px;border-radius:4px;font-style:normal;font-weight:700;font-size:11px;border:1px solid rgba(0,0,0,.08)}`;

  function estilo() { if (document.getElementById('rm-css')) return; const s = document.createElement('style'); s.id = 'rm-css'; s.textContent = css; document.head.appendChild(s); }
  const dt = (mes, d) => new Date(+mes.slice(0, 4), +mes.slice(5, 7) - 1, +d);
  const ndias = mes => new Date(+mes.slice(0, 4), +mes.slice(5, 7), 0).getDate();
  const est = c => (DOC.estados || {})[c] || { txt: c, cor: '#fff', fonte: '#000', nome: c, desc: '' };

  function somaPessoa(P) {
    let s = 0, r = 0, esp = 0, falta = 0, menor = 0;
    for (const c of Object.values(P.d || {})) { s += +c.s || 0; r += +c.r || 0; esp += +c.esp || 0; if (c.e === 'X') falta++; if (c.e === 'MP' || c.e === 'RP') menor++; }
    return { s, r, esp, falta, menor };
  }
  function filtradas() {
    const b = F.busca.trim().toLowerCase();
    return (DOC.pessoas || []).filter(P => (!F.login || P.login === F.login) && (!b || (P.nome + ' ' + P.om + ' ' + P.cod).toLowerCase().includes(b))
      && (!F.pend || Object.values(P.d || {}).some(c => ['X', 'SR', 'MP', 'RP', 'R'].includes(c.e))));
  }

  function subTabs() {
    const d = DOC.pend ? (DOC.pend.linhas || []).length : (DOC.erros || []).reduce((a, e) => a + (e.dias || []).length, 0);
    const nh = ((DOC.he || {}).itens || []).length, nf = (DOC.fora || []).length;
    const T = [['mat', 'Matriz'], ['err', 'Erros para lançar' + (d ? ' (' + d + ' dias)' : '')], ['em', 'Esperado x medido'], ['he', 'Conferência de HE' + (nh ? ' (' + nh + ')' : '')], ['fora', 'Tempo fora da roleta' + (nf ? ' (' + nf + ')' : '')]];
    return `<div class="seg" style="margin-bottom:12px;flex-wrap:wrap">${T.map(([k, t]) => `<button type="button" data-sub="${k}" class="${F.sub === k ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  }
  function ligaSub() { EL.querySelectorAll('[data-sub]').forEach(b => b.onclick = () => { F.sub = b.dataset.sub; render(); }); }

  /* Erros para lançar: a planilha única de pendências inteira (o robô atualiza toda manhã), agrupada por motivo */
  const GRP = [
    ['contrato', 'Contrato do cadastro diferente do contrato da OM', 'portal', 'Cadastro (RH)', m => /contrato do cadastro/.test(m)],
    ['trein', 'Restrição de treinamento ou habilidade no cadastro', 'portal', 'Cadastro (RH e Segurança)', m => /treinamento|habilidade/.test(m)],
    ['cad', 'Cadastro a alterar (OM certa ainda não liberada)', 'portal', 'Gustavo', m => /altera[çc][ãa]o do cadastro|cadastro a alterar/.test(m)],
    ['pn', 'Sem PN no cadastro: não dá para consultar a catraca', 'portal', 'Cadastro (RH)', (m, f) => /sem pn/.test(m + ' ' + f)],
    ['recusa', 'O portal recusou no lançamento', 'portal', 'Gustavo', m => /portal n[ãa]o lan[çc]ou|portal recusa/.test(m)],
    ['restr', 'Deu restrição: decidir se lança', 'portal', 'Gustavo', m => /deu restri[çc][ãa]o/.test(m)],
    ['ponta', 'Catraca com só uma ponta', 'dado', 'Robô, na próxima leitura do ponto', m => /ponta|s[óo] a entrada|s[óo] entrada|s[óo] com a sa[íi]da|dia curto/.test(m)],
    ['sexta', 'Catraca sem registro em 11/12', 'dado', 'Robô, na próxima roleta', m => /sexta 11\/12/.test(m)],
    ['semnada', 'Sem catraca e sem ponto', 'dado', 'RH, no ponto', m => /sem catraca e sem (batida|ponto)/.test(m)],
    ['semcat', 'Sem catraca, ponto ainda não atualizado', 'dado', 'Robô, na próxima leitura do ponto', m => /sem registro na catraca/.test(m)],
    ['outro', 'Outros motivos', 'dado', '', () => true]];
  const grp = x => { const m = String(x.motivo || '').toLowerCase(), f = String(x.oQueFalta || '').toLowerCase(); return GRP.find(g => g[4](m, f)); };
  const dBr = d => /^\d{4}-\d\d-\d\d/.test(String(d || '')) ? String(d).slice(8, 10) + '/' + String(d).slice(5, 7) : String(d || '');
  function renderErros() {
    if (!DOC.pend) return renderErrosAntigo();
    const PD = DOC.pend, cod = {}; (DOC.pessoas || []).forEach(p => { cod[p.nome] = p.cod; });
    const ok = x => passa({ nome: x.nome, om: x.om, login: x.mat });
    const L = (PD.linhas || []).filter(ok).map(x => Object.assign({ _g: grp(x) }, x)).sort((a, b) => GRP.indexOf(a._g) - GRP.indexOf(b._g) || String(a.nome).localeCompare(String(b.nome)) || String(a.data).localeCompare(String(b.data)));
    const tot = L.reduce((a, x) => a + (+x.esperado || 0), 0);
    const cab = '<tr><th>Funcionário</th><th>Matrícula</th><th>OM</th><th>Data</th><th>Catraca</th><th>Ponto (RHiD)</th><th>Motivo</th><th>O que falta</th><th class="n">Esperado</th><th>Quem resolve</th></tr>';
    const lin = x => `<tr><td>${esc(x.nome)}</td><td class="n">${esc(cod[x.nome] || '')}<br><span class="t2">${esc(x.mat)}</span></td><td><span class="code">${esc(x.om)}</span></td><td>${esc(dBr(x.data))}</td><td>${esc(x.cat || '–')}</td><td>${esc(x.ponto || '–')}</td><td>${esc(x.motivo)}</td><td>${esc(x.oQueFalta || '')}</td><td class="n">${x.esperado ? brl(+x.esperado) : '–'}</td><td>${esc(x._g ? x._g[3] : '')}</td></tr>`;
    let corpo = '';
    for (const [tipo, tt] of [['portal', 'O portal recusa ou o cadastro impede'], ['dado', 'Falta dado da catraca ou do ponto']]) {
      const S = L.filter(x => x._g[2] === tipo); if (!S.length) continue;
      corpo += `<h3>${tt} · ${S.length} ${S.length === 1 ? 'dia' : 'dias'}</h3><div class="tbwrap"><table class="tb"><thead>${cab}</thead><tbody>`;
      for (const g of GRP.filter(g => g[2] === tipo)) { const G = S.filter(x => x._g === g); if (!G.length) continue;
        const e = G.reduce((a, x) => a + (+x.esperado || 0), 0);
        corpo += `<tr class="rm-eg"><td colspan="10">${esc(g[1])}<small>${new Set(G.map(x => x.nome)).size} ${new Set(G.map(x => x.nome)).size === 1 ? 'pessoa' : 'pessoas'}, ${G.length} ${G.length === 1 ? 'dia' : 'dias'}${e ? ', esperado ' + brl(e) : ''}</small></td></tr>` + G.map(lin).join(''); }
      corpo += '</tbody></table></div>';
    }
    const FA = (PD.falta || []).filter(ok);
    if (FA.length) corpo += `<h3>Falta ou abono no ponto (não lançar) · ${FA.length} ${FA.length === 1 ? 'dia' : 'dias'}</h3><div class="tbwrap"><table class="tb"><thead><tr><th>Funcionário</th><th>Matrícula</th><th>OM</th><th>Data</th><th>Catraca</th><th>Ponto (RHiD)</th><th>Motivo</th><th>O que falta</th></tr></thead><tbody>` +
      FA.map(x => `<tr><td>${esc(x.nome)}</td><td class="n">${esc(cod[x.nome] || '')}<br><span class="t2">${esc(x.mat)}</span></td><td><span class="code">${esc(x.om)}</span></td><td>${esc(dBr(x.data))}</td><td>${esc(x.cat || '–')}</td><td>${esc(x.ponto || '–')}</td><td>${esc(x.motivo)}</td><td>${esc(x.oQueFalta || '')}</td></tr>`).join('') + '</tbody></table></div>';
    const FR = PD.foraRegra || [];
    if (FR.length && !F.login && !F.busca) corpo += `<h3>Fora por regra sua · ${FR.length}</h3><div class="tbwrap"><table class="tb"><thead><tr><th>Item</th><th>Motivo</th></tr></thead><tbody>` + FR.map(x => `<tr><td>${esc(x.item)}</td><td>${esc(x.motivo)}</td></tr>`).join('') + '</tbody></table></div>';
    EL.innerHTML = `<div class="card"><div class="ct">Erros para lançar</div><p class="cs" style="margin-top:6px">A planilha única de pendências inteira, agrupada por motivo: ${L.length} ${L.length === 1 ? 'dia' : 'dias'} sem lançamento${tot ? ', esperado ' + brl(tot) + ' pela escala' : ''}. ${esc(PD.fonte || '')}.</p></div>${subTabs()}${filtroBarra()}${corpo || '<div class="empty">Nada pendente com esse filtro.</div>'}`;
    ligaFiltro();
  }

  function renderErrosAntigo() {
    const b = F.busca.trim().toLowerCase();
    const E = (DOC.erros || []).filter(e => (!F.login || e.login === F.login) && (!b || (e.nome + ' ' + e.om + ' ' + e.cod).toLowerCase().includes(b)));
    const G = DOC.errosGrupos || [];
    const nd = n => n + (n === 1 ? ' dia' : ' dias');
    const tit = { portal: 'O portal recusa ou o cadastro impede', dado: 'Falta dado da catraca ou do ponto' };
    let corpo = '';
    for (const tipo of ['portal', 'dado']) {
      const gs = G.filter(g => g.tipo === tipo); const sub = E.filter(e => gs.some(g => g.g === e.g)); if (!sub.length) continue;
      corpo += `<h3>${tit[tipo]} · ${nd(sub.reduce((a, e) => a + e.dias.length, 0))}</h3><div class="tbwrap"><table class="tb"><thead><tr><th>Funcionário</th><th>Matrícula</th><th>OM</th><th>Dias</th><th>Motivo</th><th>O que fazer</th><th>Quem resolve</th></tr></thead><tbody>`;
      for (const g of gs) { const L = sub.filter(e => e.g === g.g); if (!L.length) continue;
        corpo += `<tr class="rm-eg"><td colspan="7">${esc(g.titulo)}<small>${L.length} ${L.length === 1 ? 'pessoa' : 'pessoas'}, ${nd(L.reduce((a, e) => a + e.dias.length, 0))}</small></td></tr>` +
          L.map(e => `<tr><td>${esc(e.nome)}</td><td class="n">${esc(e.cod)}<br><span class="t2">${esc(e.login)}</span></td><td><span class="code">${esc(e.om)}</span></td><td class="rm-dias">${esc(e.dias.join(', '))}</td><td>${esc(e.motivo)}</td><td>${esc(e.fazer)}</td><td>${esc(e.quem)}</td></tr>`).join(''); }
      corpo += '</tbody></table></div>';
    }
    EL.innerHTML = `<div class="card"><div class="ct">Erros para lançar</div><p class="cs" style="margin-top:6px">O que não deu para lançar e por quê, agrupado por motivo. ${esc(DOC.errosFonte || '')}.</p></div>${subTabs()}
      <div class="filters"><div class="chips" style="margin:0">${[['', 'Todos'], ['4200', '4200 Siderurgia'], ['4300', '4300 Trefilaria']].map(([v, t]) => `<button type="button" class="chip ${F.login === v ? 'on' : ''}" data-lg="${v}">${t}</button>`).join('')}</div>
        <input id="rmBusca" placeholder="Buscar nome ou OM" value="${esc(F.busca)}" style="width:auto;flex:1;min-width:160px;padding:7px 10px"></div>
      ${corpo || '<div class="empty">Nada pendente com esse filtro.</div>'}`;
    ligaSub(); EL.querySelectorAll('[data-lg]').forEach(x => x.onclick = () => { F.login = x.dataset.lg; render(); });
    const bu = EL.querySelector('#rmBusca'); bu.oninput = () => { F.busca = bu.value; clearTimeout(bu._t); bu._t = setTimeout(() => { render(); const n = EL.querySelector('#rmBusca'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); };
  }

  function filtroBarra() {
    return `<div class="filters"><div class="chips" style="margin:0">${[['', 'Todos'], ['4200', '4200 Siderurgia'], ['4300', '4300 Trefilaria']].map(([v, t]) => `<button type="button" class="chip ${F.login === v ? 'on' : ''}" data-lg="${v}">${t}</button>`).join('')}</div>
        <input id="rmBusca" placeholder="Buscar nome ou OM" value="${esc(F.busca)}" style="width:auto;flex:1;min-width:160px;padding:7px 10px"></div>`;
  }
  function ligaFiltro() {
    ligaSub(); EL.querySelectorAll('[data-lg]').forEach(x => x.onclick = () => { F.login = x.dataset.lg; render(); });
    const bu = EL.querySelector('#rmBusca'); if (bu) bu.oninput = () => { F.busca = bu.value; clearTimeout(bu._t); bu._t = setTimeout(() => { render(); const n = EL.querySelector('#rmBusca'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); };
  }
  const passa = e => { const b = F.busca.trim().toLowerCase(); return (!F.login || e.login === F.login) && (!b || ((e.nome || '') + ' ' + (e.om || '') + ' ' + (e.rds || '')).toLowerCase().includes(b)); };

  /* Esperado x medido: esperado = horas pagas no ponto do RHiD (sem batida: a escala) em hora normal, hora extra e adicional
     noturno, pela regra; medido = o que o portal gravou de cada tipo. A diferença deve ser só o que passou do ponto (regra dos 30 min). */
  const MULT = [1, 1.5, 1.7, 2, 0.2], TIP = ['Hora normal', 'HE1 (1,5)', 'HE2 (1,7)', 'HE3 (2,0)', 'Adicional noturno (0,2)'];
  const kpiH = (t, n, k) => `<div class="kpi ${k || ''}"><div class="n" style="font-size:19px">${n}</div><div class="t">${t}</div></div>`;
  const hh = m => (Math.round(m / 6) / 10).toLocaleString('pt-BR') + ' h';
  /* quanto o dia ficou acima do ponto: a mesma separação de causas de renderEM */
  function acima(c) {
    const esp = +c.esp || 0, lan = (+c.s || 0) + (+c.r || 0), dif = lan - esp; if (!esp || !lan || c.eb !== 'ponto' || dif < 0) return 0;
    if (c.et && c.mt) { const s4 = v => v.slice(0, 4).reduce((a, b) => a + b, 0); if ([0, 1, 2, 3, 4].reduce((a, i) => a + Math.abs(c.mt[i] - c.et[i]), 0) - Math.abs(s4(c.mt) - s4(c.et)) - Math.abs(c.mt[4] - c.et[4]) > 30) return 0; }
    return dif;
  }
  function renderEM() {
    const P = (DOC.pessoas || []).filter(p => passa({ nome: p.nome, om: p.om, login: p.login }));
    const T = { em: [0, 0, 0, 0, 0], mm: [0, 0, 0, 0, 0], ev: [0, 0, 0, 0, 0], mv: [0, 0, 0, 0, 0] };
    const B = { mais: [0, 0, 0], menos: [0, 0, 0], tipo: [0, 0], escala: [0, 0], semLanc: [0, 0], semEsp: [0, 0] };
    const MIS = [], POR = [];
    let espT = 0, medT = 0;
    for (const p of P) { const q = { nome: p.nome, om: p.om, login: p.login, em: [0, 0, 0, 0, 0], mm: [0, 0, 0, 0, 0], esp: 0, med: 0 };
      for (const [d, c] of Object.entries(p.d || {})) {
        const lan = (+c.s || 0) + (+c.r || 0), vh = +c.vh || 0;
        if (c.et) for (let i = 0; i < 5; i++) { T.em[i] += c.et[i]; q.em[i] += c.et[i]; T.ev[i] += c.et[i] * MULT[i] * vh / 60; }
        if (c.mt) for (let i = 0; i < 5; i++) { T.mm[i] += c.mt[i]; q.mm[i] += c.mt[i]; T.mv[i] += c.mt[i] * MULT[i] * vh / 60; }
        const esp = +c.esp || 0; espT += esp; medT += lan; q.esp += esp; q.med += lan;
        if (!esp && !lan) continue;
        const dif = lan - esp;
        if (esp && !lan) { B.semLanc[0]++; B.semLanc[1] += dif; continue; }
        if (!esp && lan) { B.semEsp[0]++; B.semEsp[1] += dif; continue; }
        if (c.eb !== 'ponto') { B.escala[0]++; B.escala[1] += dif; continue; }
        if (c.et && c.mt) {
          const te = c.et.slice(0, 4).reduce((a, b) => a + b, 0), tm = c.mt.slice(0, 4).reduce((a, b) => a + b, 0);
          const mov = [0, 1, 2, 3, 4].reduce((a, i) => a + Math.abs(c.mt[i] - c.et[i]), 0) - Math.abs(tm - te) - Math.abs(c.mt[4] - c.et[4]);
          if (mov > 30) { B.tipo[0]++; B.tipo[1] += dif; MIS.push({ nome: p.nome, login: p.login, om: p.om, dia: d, et: c.et, mt: c.mt, dif }); continue; }
          if (dif >= 0) { B.mais[0]++; B.mais[1] += dif; B.mais[2] += tm - te; } else { B.menos[0]++; B.menos[1] += dif; B.menos[2] += tm - te; }
        } else { if (dif >= 0) { B.mais[0]++; B.mais[1] += dif; } else { B.menos[0]++; B.menos[1] += dif; } }
      }
      if (q.esp || q.med) POR.push(q); }
    const pB = (c, k) => [c, POR.filter(q => q[k]).sort((a, b) => b[k] - a[k]).map(q => [q.nome, 'OM ' + q.om, brl(q[k])])], lB = (rot, b) => [rot, kpiAbre.s(b[0], 'dia', 'dias'), brl(b[1])];
    const mes = (DOC.mes || '').split('-').reverse().join('/');
    const linT = (rot, e, m, ev, mv) => `<tr><td>${rot}</td><td class="n">${hh(e)}</td><td class="n">${brl(ev)}</td><td class="n">${hh(m)}</td><td class="n">${brl(mv)}</td><td class="n">${brl(mv - ev)}</td></tr>`;
    const tabT = `<div class="tbwrap"><table class="tb"><thead><tr><th>Tipo de hora</th><th class="n">Esperado</th><th class="n">Esperado (R$)</th><th class="n">Medido no portal</th><th class="n">Medido (R$)</th><th class="n">Diferença (R$)</th></tr></thead><tbody>` +
      TIP.map((t, i) => linT(t, T.em[i], T.mm[i], T.ev[i], T.mv[i])).join('') +
      `<tr style="font-weight:700"><td>Total</td><td class="n">${hh(T.em.slice(0, 4).reduce((a, b) => a + b, 0))}</td><td class="n">${brl(espT)}</td><td class="n">${hh(T.mm.slice(0, 4).reduce((a, b) => a + b, 0))}</td><td class="n">${brl(medT)}</td><td class="n">${brl(medT - espT)}</td></tr></tbody></table></div>
      <p class="cs" style="margin:6px 0 0">Os valores por tipo usam o valor-hora de cada pessoa com os multiplicadores do portal. O total medido é o valor gravado no portal; dia sem divisão por tipo na cópia entra só no total.</p>`;
    const outros = B.menos[1] + B.tipo[1] + B.escala[1] + B.semLanc[1] + B.semEsp[1];
    const lb = (rot, n, v, extra, ruim) => `<tr${ruim && Math.abs(v) > 1 ? ' style="color:var(--bad)"' : ''}><td>${rot}</td><td class="n">${n}</td><td class="n">${brl(v)}</td><td>${extra || ''}</td></tr>`;
    const tabB = `<div class="tbwrap"><table class="tb"><thead><tr><th>De onde vem a diferença</th><th class="n">Dias</th><th class="n">R$</th><th>Observação</th></tr></thead><tbody>` +
      lb('Lançado acima do ponto (regra dos 30 min, acima de 540)', B.mais[0], B.mais[1], B.mais[2] ? hh(B.mais[2]) + ' a mais que o ponto' : '') +
      lb('Lançado abaixo do ponto', B.menos[0], B.menos[1], B.menos[2] ? hh(-B.menos[2]) + ' a menos que o ponto' : '', true) +
      lb('Tipo de hora diferente do ponto (escala do dia)', B.tipo[0], B.tipo[1], 'Lista abaixo', true) +
      lb('Ponto sem batida no dia: comparado com a escala', B.escala[0], B.escala[1], 'Fecha quando o RHiD for atualizado', true) +
      lb('Esperado sem lançamento (falta lançar)', B.semLanc[0], B.semLanc[1], 'Ver Erros para lançar', true) +
      lb('Lançado sem esperado (fora da escala e sem ponto)', B.semEsp[0], B.semEsp[1], '', true) +
      `<tr style="font-weight:700"><td>Total</td><td class="n"></td><td class="n">${brl(medT - espT)}</td><td></td></tr></tbody></table></div>`;
    const tabM = MIS.length ? `<h3>Tipo de hora diferente do ponto · ${MIS.length} ${MIS.length === 1 ? 'dia' : 'dias'}</h3><div class="tbwrap"><table class="tb"><thead><tr><th>Funcionário</th><th>Dia</th><th>OM</th><th>Esperado pelo ponto (HN · HE1 · HE2 · HE3 · ADN)</th><th>Medido no portal</th><th class="n">Diferença (R$)</th></tr></thead><tbody>` +
      MIS.sort((a, b) => a.dif - b.dif).map(x => `<tr><td>${esc(x.nome)}<br><span class="t2">${esc(x.login)}</span></td><td>${String(x.dia).padStart(2, '0')}/${esc((DOC.mes || '').slice(5, 7))}</td><td><span class="code">${esc(x.om)}</span></td><td>${x.et.join(' · ')} min</td><td>${x.mt.join(' · ')} min</td><td class="n">${brl(x.dif)}</td></tr>`).join('') + '</tbody></table></div>' : '';
    const HR = (DOC.heRoleta || []).filter(x => passa({ nome: x.nome, om: x.om, login: x.login }));
    const hrMin = HR.reduce((a, x) => a + x.min, 0), hrV = HR.reduce((a, x) => a + (+x.valor || 0), 0);
    const tabR = HR.length ? `<h3>HE na roleta fora do ponto · ${HR.length} ${HR.length === 1 ? 'dia' : 'dias'} · ${hh(hrMin)} · cerca de ${brl(hrV)}</h3><p class="cs" style="margin:0 0 8px">A roleta mostra a pessoa na usina mais de 10 min antes da entrada ou depois da saída do ponto. Se o ponto for acertado pelo RH, isso pode ser cobrado como hora extra (valor estimado como HE2, ou HE3 em domingo e feriado). ${esc(DOC.heRoletaFonte || '')}.</p><div class="tbwrap"><table class="tb"><thead><tr><th>Funcionário</th><th>Dia</th><th>OM</th><th>Roleta</th><th>Ponto</th><th class="n">Antes (min)</th><th class="n">Depois (min)</th><th class="n">HE fora do ponto</th><th class="n">Valor estimado</th></tr></thead><tbody>` +
      HR.map(x => `<tr><td>${esc(x.nome)}<br><span class="t2">${esc(x.login)}</span></td><td>${esc(x.dia)}</td><td><span class="code">${esc(x.om)}</span></td><td>${esc(x.roleta)}</td><td>${esc(x.ponto)}</td><td class="n">${x.antes > 10 ? x.antes : '–'}</td><td class="n">${x.depois > 10 ? x.depois : '–'}</td><td class="n">${x.min} min</td><td class="n">${x.valor ? brl(x.valor) : '–'}</td></tr>`).join('') + '</tbody></table></div>' : '';
    const tabP = `<h3>Por funcionário</h3><div class="tbwrap"><table class="tb"><thead><tr><th>Funcionário</th><th>OM</th><th class="n">Esperado HN</th><th class="n">Esperado HE</th><th class="n">Esperado adicional</th><th class="n">Medido HN</th><th class="n">Medido HE</th><th class="n">Medido adicional</th><th class="n">Esperado (R$)</th><th class="n">Medido (R$)</th><th class="n">Diferença (R$)</th></tr></thead><tbody>` +
      POR.sort((a, b) => (b.med - b.esp) - (a.med - a.esp)).map(q => `<tr><td>${esc(q.nome)}<br><span class="t2">${esc(q.login)}</span></td><td><span class="code">${esc(q.om)}</span></td><td class="n">${hh(q.em[0])}</td><td class="n">${hh(q.em[1] + q.em[2] + q.em[3])}</td><td class="n">${hh(q.em[4])}</td><td class="n">${hh(q.mm[0])}</td><td class="n">${hh(q.mm[1] + q.mm[2] + q.mm[3])}</td><td class="n">${hh(q.mm[4])}</td><td class="n">${brl(q.esp)}</td><td class="n">${brl(q.med)}</td><td class="n">${brl(q.med - q.esp)}</td></tr>`).join('') + '</tbody></table></div>';
    EL.innerHTML = `<div class="card"><div class="ct">Esperado x medido ${esc(mes)}</div><p class="cs" style="margin-top:6px">Esperado = as horas pagas no ponto do RHiD em cada dia (quando o ponto não tem batida, a jornada da escala), divididas pela regra: até a jornada é hora normal, o que passa é hora extra, sábado HE2, domingo e feriado HE3, e a faixa das 22h às 5h com adicional noturno. Medido = o que o portal gravou de cada tipo. A diferença deve ser só o que foi lançado acima do ponto pela regra dos 30 min; o resto aparece em vermelho.</p></div>${subTabs()}${filtroBarra()}
      <div class="kpis">${kpiAbre(kpiH('Esperado', brl(espT), 'info'), () => pB('Horas do ponto em cada dia × valor da hora; sem batida, vale a escala.', 'esp'))}${kpiAbre(kpiH('Medido no portal', brl(medT)), () => pB('Valor gravado no Portal RDO, por pessoa.', 'med'))}${kpiAbre(kpiH('Acima do ponto (30 min)', brl(B.mais[1]), 'ok'), () => ['Dias em que o lançado passou do ponto, pela regra dos 30 minutos.', P.map(p => { let v = 0, n = 0; Object.values(p.d || {}).forEach(c => { const x = acima(c); if (x) { v += x; n++; } }); return [p.nome, kpiAbre.s(n, 'dia', 'dias'), v]; }).filter(x => x[2]).sort((a, b) => b[2] - a[2]).map(x => [x[0], x[1], brl(x[2])])])}${kpiAbre(kpiH('Outras diferenças', brl(outros), Math.abs(outros) > 1 ? 'bad' : ''), () => ['Soma destas cinco causas. O detalhe de cada uma está na tela.', [lB('Lançado abaixo do ponto', B.menos), lB('Tipo de hora diferente do ponto', B.tipo), lB('Ponto sem batida, comparado com a escala', B.escala), lB('Falta lançar', B.semLanc), lB('Lançado fora da escala e sem ponto', B.semEsp)]])}${kpiAbre(kpiH('HE na roleta fora do ponto', brl(hrV), hrV ? 'warn' : ''), () => ['Valor estimado das horas na roleta antes da entrada ou depois da saída do ponto.', HR.slice().sort((a, b) => (+b.valor || 0) - (+a.valor || 0)).map(x => [x.nome, kpiAbre.j(x.dia, 'roleta ' + x.roleta, 'ponto ' + x.ponto), brl(x.valor)])])}</div>
      <h3>Por tipo de hora</h3>${tabT}<h3>De onde vem a diferença</h3>${tabB}${tabM}${tabR}${tabP}`;
    ligaFiltro();
  }

  /* Conferência de HE: pela regra (sábado, domingo, feriado e o que passa da jornada = HE; domingo e feriado = HE3) x o que o portal gravou */
  function renderHE() {
    const H = DOC.he || {}; const I = (H.itens || []).filter(passa); const G = H.grupos || [];
    let corpo = '';
    for (const g of G) { const L = I.filter(e => e.g === g.g); if (!L.length) continue;
      const falta = L.reduce((a, e) => a + (e.falta3 || 0), 0);
      corpo += `<h3>${esc(g.titulo)} · ${L.length} ${L.length === 1 ? 'linha' : 'linhas'}${falta ? ' · ' + falta + ' min a menos em HE3' : ''}</h3><div class="tbwrap"><table class="tb"><thead><tr><th>Funcionário</th><th>Dia</th><th>OM</th><th>Escala e horário</th><th class="n">HN</th><th class="n">HE1</th><th class="n">HE2</th><th class="n">HE3</th><th>Pela regra</th><th>O que diverge</th><th>RDS</th></tr></thead><tbody>` +
        L.map(e => `<tr><td>${esc(e.nome)}<br><span class="t2">${esc(e.login)}</span></td><td>${esc(e.dia)}</td><td><span class="code">${esc(e.om)}</span></td><td>${esc(e.escala)}<br><span class="t2">${esc(e.ini)}–${esc(e.fim)}</span></td><td class="n">${e.HN}</td><td class="n">${e.HE1}</td><td class="n">${e.HE2}</td><td class="n">${e.HE3}</td><td>${esc(e.regra)}</td><td>${esc(e.motivo)}<br><span class="t2">${esc(e.fazer)}</span></td><td><span class="code">${esc(e.rds)}</span><br><span class="t2">status ${esc(e.status)}</span></td></tr>`).join('') + '</tbody></table></div>';
    }
    const c = H.comp || {};
    EL.innerHTML = `<div class="card"><div class="ct">Conferência de horas extras</div><p class="cs" style="margin-top:6px">Cada linha lançada foi refeita pela regra: sábado, domingo e feriado são hora extra, domingo e feriado em HE3, e na PREVINEADM o que passa de 540 min no dia útil é HE. Aparece aqui só o que o portal gravou diferente. ${H.linhas || 0} linhas conferidas${H.naoConf ? ', ' + H.naoConf + ' sem horário na cópia (não conferidas)' : ''}.</p>
      ${c.dias ? `<p class="cs" style="margin-top:6px">Fora da lista: ${c.dias} dias úteis na escala 07x17hcomp passaram de 540 min (${Math.round(c.min / 60)} h no total) e o portal pôs tudo como hora normal. Isso foi decidido em 16/12 ("deixar como está").</p>` : ''}</div>
      ${subTabs()}${filtroBarra()}${corpo || '<div class="empty">Nenhuma divergência com esse filtro.</div>'}`;
    ligaFiltro();
  }

  /* Tempo fora da roleta: saídas pela portaria no meio do expediente (refeitório não conta), para decidir desconto */
  function renderFora() {
    const L = (DOC.fora || []).filter(passa);
    const tab = L.length ? `<div class="tbwrap"><table class="tb"><thead><tr><th>Funcionário</th><th>Matrícula</th><th>OM</th><th>Dia</th><th>Saída e volta</th><th class="n">Min fora</th><th>Tirado do lançamento?</th><th class="n">Min pagos no RHiD</th></tr></thead><tbody>` +
      L.map(e => `<tr><td>${esc(e.nome)}</td><td class="n">${esc(e.cod || '')}<br><span class="t2">${esc(e.login)}</span></td><td><span class="code">${esc(e.om)}</span></td><td>${esc(e.dia)}</td><td>${esc((e.saidas || []).join(', '))}${e.alm ? '<br><span class="t2">na hora do almoço</span>' : ''}</td><td class="n">${e.min}</td><td>${esc(e.tirado || '')}</td><td class="n">${e.pago == null ? '–' : e.pago}</td></tr>`).join('') + '</tbody></table></div>'
      : `<div class="empty">${DOC.fora ? 'Ninguém com saída no meio do expediente com esse filtro.' : 'Ainda sem dados: esta lista usa todas as passagens da roleta de cada dia, que o robô ainda não guarda junto com a matriz.'}</div>`;
    EL.innerHTML = `<div class="card"><div class="ct">Tempo fora da roleta</div><p class="cs" style="margin-top:6px">Dias em que o funcionário saiu pela portaria no meio do expediente e ficou fora. Refeitório não conta como saída. Serve para decidir desconto.${DOC.foraFonte ? ' ' + esc(DOC.foraFonte) + '.' : ''}</p></div>${subTabs()}${filtroBarra()}${tab}`;
    ligaFiltro();
  }

  function render() {
    if (F.sub === 'err') return renderErros();
    if (F.sub === 'he') return renderHE();
    if (F.sub === 'em') return renderEM();
    if (F.sub === 'fora') return renderFora();
    const mes = DOC.mes, N = ndias(mes), dias = Array.from({ length: N }, (_, i) => i + 1), fer = DOC.feriados || {};
    const L = filtradas();
    const T = { s: 0, r: 0, esp: 0, falta: 0, menor: 0 }; const TD = {};
    for (const P of L) { for (const [d, c] of Object.entries(P.d || {})) { const t = TD[d] = TD[d] || { s: 0, r: 0, esp: 0, falta: 0, menor: 0 };
      t.s += +c.s || 0; t.r += +c.r || 0; t.esp += +c.esp || 0; if (c.e === 'X') t.falta++; if (c.e === 'MP' || c.e === 'RP') t.menor++; } }
    for (const t of Object.values(TD)) for (const k in T) T[k] += t[k];
    const kpi = (t, n, k, s) => `<div class="kpi ${k || ''}"><div class="n" style="font-size:19px">${n}</div><div class="t">${t}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
    const mB = (c, f, fmt, dd) => [c, L.map(P => { let v = 0; const ds = []; Object.entries(P.d || {}).forEach(([d, c]) => { const x = f(c); if (x) { v += x; ds.push(+d); } }); return { P, v, ds }; }).filter(x => x.v).sort((a, b) => b.v - a.v).map(({ P, v, ds }) => [P.nome, 'OM ' + P.om + (dd ? ' · dias ' + ds.sort((a, b) => a - b).join(', ') : ''), fmt(v)])], nd = v => kpiAbre.s(v, 'dia', 'dias');
    const cab = dias.map(d => { const w = dt(mes, d).getDay(); return `<th class="${fer[d] ? 'fe' : (w === 0 || w === 6) ? 'we' : ''}" title="${esc(fer[d] || '')}">${d}<br><span style="font-weight:400">${SEM[w]}</span></th>`; }).join('');
    let corpo = '', g = null;
    for (const P of L) {
      if (P.login !== g) { g = P.login; corpo += `<tr class="grp"><td colspan="${N + 4}">${esc(LOGIN[g] || g)}</td></tr>`; }
      const sp = somaPessoa(P);
      corpo += `<tr><td class="nm" title="${esc(P.nome)}">${esc(P.nome)}<small>${esc(P.om)}${P.escala ? ' · ' + esc(P.escala) : ''}</small></td>` +
        dias.map(d => { const c = (P.d || {})[d] || { e: 'FUT' }, E = est(c.e);
          return `<td class="c" data-p="${esc(DOC.pessoas.indexOf(P))}" data-d="${d}" style="background:${esc(E.cor)};color:${esc(E.fonte)}" title="${esc(E.nome + (c.n ? ': ' + c.n : ''))}">${esc(E.txt)}</td>`; }).join('') +
        `<td class="t">${sp.s + sp.r ? brl(sp.s + sp.r) : ''}</td><td class="t">${sp.esp ? brl(sp.esp) : ''}</td><td class="t" style="color:var(--bad);font-weight:600">${sp.falta || ''}</td></tr>`;
    }
    const lin = (rot, f, cor) => `<tr><td class="nm">${rot}</td>${dias.map(d => `<td style="color:${cor || 'inherit'}">${f(TD[d] || {})}</td>`).join('')}<td colspan="3"></td></tr>`;
    EL.innerHTML = `
      <div class="card"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><div class="ct" style="margin-right:auto">Matriz de lançamentos do Portal RDO</div>
        <select id="rmMes" style="width:auto;padding:8px">${(window.__rdoMeses || [mes]).map(m => `<option ${m === mes ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></div>
        <p class="cs" style="margin-top:6px">Dados lidos até ${esc((DOC.dadosAte || '').split('-').reverse().join('/'))} (${esc(DOC.fonte || '')}). Atualizado em ${esc(new Date(DOC.geradoEm || 0).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }))}. Verde só quando o medido no portal é igual ou maior que o pago pelo ponto do RHiD.</p></div>
      ${subTabs()}
      <div class="kpis">${kpiAbre(kpi('Esperado pela escala', brl(T.esp)), () => mB('Valor que a escala de cada pessoa daria no mês.', c => +c.esp || 0, brl))}${kpiAbre(kpi('Lançado sem restrição', brl(T.s), 'ok'), () => mB('Lançamentos do Portal RDO sem restrição, por pessoa.', c => +c.s || 0, brl))}${kpiAbre(kpi('Lançado com restrição', brl(T.r), 'warn'), () => mB('Lançamentos do Portal RDO com restrição, por pessoa.', c => +c.r || 0, brl))}${kpiAbre(kpi('Lançado total', brl(T.s + T.r), 'info'), () => mB('Com e sem restrição, por pessoa.', c => (+c.s || 0) + (+c.r || 0), brl))}${kpiAbre(kpi('Medido menor que o pago', T.menor + ' dias', T.menor ? 'warn' : ''), () => mB('Dias em que o medido ficou abaixo do que o ponto pagou.', c => c.e === 'MP' || c.e === 'RP' ? 1 : 0, nd, true))}${kpiAbre(kpi('Falta lançar', T.falta + ' dias', T.falta ? 'bad' : ''), () => mB('Dias com trabalho e sem lançamento no Portal RDO.', c => c.e === 'X' ? 1 : 0, nd, true))}</div>
      <div class="filters" style="margin-top:12px"><div class="chips" style="margin:0">${[['', 'Todos'], ['4200', '4200 Siderurgia'], ['4300', '4300 Trefilaria']].map(([v, t]) => `<button type="button" class="chip ${F.login === v ? 'on' : ''}" data-lg="${v}">${t}</button>`).join('')}</div>
        <input id="rmBusca" placeholder="Buscar nome ou OM" value="${esc(F.busca)}" style="width:auto;flex:1;min-width:160px;padding:7px 10px">
        <label style="display:flex;gap:6px;align-items:center;margin:0;color:var(--ink)"><input type="checkbox" id="rmPend" ${F.pend ? 'checked' : ''}>Só quem tem pendência</label></div>
      <div class="rm-wrap"><table class="rm"><thead><tr><th class="nm">Funcionário · OM</th>${cab}<th>Lançado</th><th>Esperado</th><th>Falta</th></tr></thead>
        <tbody>${corpo || `<tr><td class="nm" colspan="${N + 4}" style="padding:14px">Ninguém com esse filtro.</td></tr>`}</tbody>
        <tfoot>${lin('Esperado (R$ mil)', t => mil(t.esp), 'var(--info)')}${lin('Sem restrição (R$ mil)', t => mil(t.s), 'var(--ok)')}${lin('Com restrição (R$ mil)', t => mil(t.r), 'var(--warn)')}${lin('Total lançado (R$ mil)', t => mil((t.s || 0) + (t.r || 0)))}${lin('Medido menor que o pago', t => t.menor || '', 'var(--warn)')}${lin('Falta lançar', t => t.falta || '', 'var(--bad)')}</tfoot></table></div>
      <div class="rm-leg">${ORDEM_LEG.filter(k => (DOC.estados || {})[k]).map(k => { const E = est(k); return `<span title="${esc(E.desc)}"><i style="background:${esc(E.cor)};color:${esc(E.fonte)}">${esc(E.txt) || '&nbsp;'}</i>${esc(E.nome)}</span>`; }).join('')}</div>
      <p class="tip">Toque num dia para ver o detalhe. Valores em R$ pelo valor-hora do contrato; esperado pela jornada da escala do RHiD.</p>`;
    ligaSub(); EL.querySelectorAll('[data-lg]').forEach(b => b.onclick = () => { F.login = b.dataset.lg; render(); });
    const bu = EL.querySelector('#rmBusca'); bu.oninput = () => { F.busca = bu.value; clearTimeout(bu._t); bu._t = setTimeout(() => { render(); const n = EL.querySelector('#rmBusca'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); };
    EL.querySelector('#rmPend').onchange = e => { F.pend = e.target.checked; render(); };
    EL.querySelector('#rmMes').onchange = e => window.__rdoTrocarMes && window.__rdoTrocarMes(e.target.value);
    EL.querySelectorAll('td.c').forEach(td => td.onclick = () => detalhe(DOC.pessoas[+td.dataset.p], td.dataset.d));
  }

  function detalhe(P, d) {
    const c = (P.d || {})[d] || { e: 'FUT' }, E = est(c.e), m = document.getElementById('modal'), sh = document.getElementById('sheet');
    const kv = [['Estado', `<b style="background:${esc(E.cor)};color:${esc(E.fonte)};padding:1px 8px;border-radius:6px">${esc(E.txt) || '&nbsp;'}</b> ${esc(E.nome)}`],
      c.esp ? ['Esperado pela escala', brl(c.esp)] : null, c.s ? ['Lançado sem restrição', brl(c.s)] : null, c.r ? ['Lançado com restrição', brl(c.r)] : null,
      c.med ? ['Medido no portal', c.med + ' min'] : null, c.pago ? ['Pago pelo ponto (RHiD)', c.pago + ' min'] : null,
      c.med && c.pago ? ['Diferença', (c.med - c.pago) + ' min'] : null].filter(Boolean);
    sh.innerHTML = `<div class="top"><h2>${esc(P.nome)} · ${String(d).padStart(2, '0')}/${esc(DOC.mes.slice(5, 7))}</h2><button class="x" type="button" id="rmX">×</button></div>
      <p class="cs" style="margin:0 0 10px">${esc(LOGIN[P.login] || P.login)} · OM <span class="code">${esc(P.om)}</span>${P.escala ? ' · ' + esc(P.escala) : ''}</p>
      <div class="card"><dl class="kv">${kv.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>${c.n ? `<p style="margin:10px 0 0;font-size:14px">${esc(c.n)}</p>` : ''}</div>
      ${E.desc ? `<p class="tip">${esc(E.desc)}</p>` : ''}`;
    m.hidden = false; const fecha = () => { m.hidden = true; }; document.getElementById('rmX').onclick = fecha; m.onclick = e => { if (e.target === m) fecha(); };
  }

  window.RDOMAT = { render(el, doc) { estilo(); EL = el; DOC = doc; render(); } };
})();
