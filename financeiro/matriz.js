/* Matriz de lançamentos do Portal RDO (aba do Resumo financeiro).
   Lê rdo_matriz/{AAAA-MM}, gravado pelo robô de lançamento toda manhã depois de lançar (tools/rdo-matriz-gravar.mjs).
   rdo_matriz/{mes} = { mes, dadosAte, geradoEm, fonte, feriados: { dia: nome },
     estados: { COD: { txt, cor, fonte, nome, desc } },
     pessoas: [{ login, cod, nome, om, escala, d: { dia: { e, n, s, r, esp, med, pago } } }],
     dias: { dia: { s, r, esp, falta, menor } } }
   e = estado do dia (OK lançado e medido >= pago no RHiD; MP/RP medido menor que o pago; R com restrição; X falta lançar; SR sem registro;
       FT falta; AB abono; FG folga; FER feriado; NM fora por regra; DS desligado; NL ainda não conferido; FUT dia que não chegou; OKN noite lançada no dia anterior)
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
  const ORDEM_LEG = ['OK', 'MP', 'R', 'RP', 'X', 'SR', 'FT', 'AB', 'FG', 'FER', 'NM', 'DS', 'NL', 'FUT'];
  const F = { login: '', busca: '', pend: false };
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

  function render() {
    const mes = DOC.mes, N = ndias(mes), dias = Array.from({ length: N }, (_, i) => i + 1), fer = DOC.feriados || {};
    const L = filtradas();
    const T = { s: 0, r: 0, esp: 0, falta: 0, menor: 0 }; const TD = {};
    for (const P of L) { for (const [d, c] of Object.entries(P.d || {})) { const t = TD[d] = TD[d] || { s: 0, r: 0, esp: 0, falta: 0, menor: 0 };
      t.s += +c.s || 0; t.r += +c.r || 0; t.esp += +c.esp || 0; if (c.e === 'X') t.falta++; if (c.e === 'MP' || c.e === 'RP') t.menor++; } }
    for (const t of Object.values(TD)) for (const k in T) T[k] += t[k];
    const kpi = (t, n, k, s) => `<div class="kpi ${k || ''}"><div class="n" style="font-size:19px">${n}</div><div class="t">${t}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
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
      <div class="kpis">${kpi('Esperado pela escala', brl(T.esp))}${kpi('Lançado sem restrição', brl(T.s), 'ok')}${kpi('Lançado com restrição', brl(T.r), 'warn')}${kpi('Lançado total', brl(T.s + T.r), 'info')}${kpi('Medido menor que o pago', T.menor + ' dias', T.menor ? 'warn' : '')}${kpi('Falta lançar', T.falta + ' dias', T.falta ? 'bad' : '')}</div>
      <div class="filters" style="margin-top:12px"><div class="chips" style="margin:0">${[['', 'Todos'], ['4200', '4200 Siderurgia'], ['4300', '4300 Trefilaria']].map(([v, t]) => `<button type="button" class="chip ${F.login === v ? 'on' : ''}" data-lg="${v}">${t}</button>`).join('')}</div>
        <input id="rmBusca" placeholder="Buscar nome ou OM" value="${esc(F.busca)}" style="width:auto;flex:1;min-width:160px;padding:7px 10px">
        <label style="display:flex;gap:6px;align-items:center;margin:0;color:var(--ink)"><input type="checkbox" id="rmPend" ${F.pend ? 'checked' : ''}>Só quem tem pendência</label></div>
      <div class="rm-wrap"><table class="rm"><thead><tr><th class="nm">Funcionário · OM</th>${cab}<th>Lançado</th><th>Esperado</th><th>Falta</th></tr></thead>
        <tbody>${corpo || `<tr><td class="nm" colspan="${N + 4}" style="padding:14px">Ninguém com esse filtro.</td></tr>`}</tbody>
        <tfoot>${lin('Esperado (R$ mil)', t => mil(t.esp), 'var(--info)')}${lin('Sem restrição (R$ mil)', t => mil(t.s), 'var(--ok)')}${lin('Com restrição (R$ mil)', t => mil(t.r), 'var(--warn)')}${lin('Total lançado (R$ mil)', t => mil((t.s || 0) + (t.r || 0)))}${lin('Medido menor que o pago', t => t.menor || '', 'var(--warn)')}${lin('Falta lançar', t => t.falta || '', 'var(--bad)')}</tfoot></table></div>
      <div class="rm-leg">${ORDEM_LEG.filter(k => (DOC.estados || {})[k]).map(k => { const E = est(k); return `<span title="${esc(E.desc)}"><i style="background:${esc(E.cor)};color:${esc(E.fonte)}">${esc(E.txt) || '&nbsp;'}</i>${esc(E.nome)}</span>`; }).join('')}</div>
      <p class="tip">Toque num dia para ver o detalhe. Valores em R$ pelo valor-hora do contrato; esperado pela jornada da escala do RHiD.</p>`;
    EL.querySelectorAll('[data-lg]').forEach(b => b.onclick = () => { F.login = b.dataset.lg; render(); });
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
