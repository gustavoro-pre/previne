/* Frota › Manutenção: preventivas (óleo, filtros, correia, Arla…), manutenções por nota fiscal (oficina/autopeças) e manuais,
   e o custo de cada veículo (combustível + manutenção).
   manutencoes/{id} = { placa, data, km, tipo: 'preventiva'|'corretiva', fornecedor, nf, chave, valor, itens: [{ desc, cat, valor }], obs,
                        status: 'ok' | 'pendente' (nota sem placa), origem: 'manual'|'nf', criadoEm, criadoPor }
   veiculos/{PLACA}.plano = [{ item, km, meses }]  (se não houver, usa o plano padrão pelo tipo/combustível)
   Usa os globais de frota.js (D, V, db, MEU, $, esc, …). */
"use strict";
const CATS_M = ['Óleo do motor', 'Filtro de óleo', 'Filtro de ar', 'Filtro de combustível', 'Filtro de cabine', 'Filtro do Arla', 'Óleo do câmbio', 'Óleo do diferencial',
  'Lubrificação (graxa)', 'Correia', 'Freios', 'Pneus', 'Suspensão', 'Bateria', 'Elétrica', 'Arla 32', 'Mão de obra', 'Revisão', 'Peças/outros'];
function catManut(d) { const t = str(d).toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (/FILTRO/.test(t)) { if (/ARLA|UREIA|ADBLUE/.test(t)) return 'Filtro do Arla'; if (/OLEO|LUBRIF|PSL|PH\d/.test(t)) return 'Filtro de óleo'; if (/CABINE|AR COND|POLEN/.test(t)) return 'Filtro de cabine';
    if (/COMBUST|DIESEL|SEPARADOR|DECANT|GASOL/.test(t)) return 'Filtro de combustível'; if (/\bAR\b|ARS|ELEMENTO/.test(t)) return 'Filtro de ar'; return 'Peças/outros'; }
  if (/ARLA|ADBLUE/.test(t)) return 'Arla 32'; if (/CAMBIO|TRANSMIS|ATF|80W|75W/.test(t)) return 'Óleo do câmbio'; if (/DIFERENC|85W|140/.test(t)) return 'Óleo do diferencial';
  if (/OLEO|LUBRIF|5W|10W|15W|20W/.test(t)) return 'Óleo do motor'; if (/GRAXA|LUBRIFICACAO/.test(t)) return 'Lubrificação (graxa)';
  if (/CORREIA|TENSOR/.test(t)) return 'Correia'; if (/PASTILHA|LONA|DISCO DE FREIO|FREIO|TAMBOR|SAPATA/.test(t)) return 'Freios'; if (/PNEU|CAMARA|RECAP|ALINHAM|BALANC/.test(t)) return 'Pneus';
  if (/AMORTEC|MOLA|BUCHA|PIVO|BANDEJA|TERMINAL/.test(t)) return 'Suspensão'; if (/BATERIA/.test(t)) return 'Bateria'; if (/LAMPADA|FAROL|FUSIVEL|RELE|CHICOTE|ALTERNADOR|MOTOR DE PARTIDA/.test(t)) return 'Elétrica';
  if (/MAO DE OBRA|SERVICO|M\.O\.|INSTALAC|REVISAO/.test(t)) return /REVISAO/.test(t) ? 'Revisão' : 'Mão de obra'; return 'Peças/outros'; }
const pesado = v => /Ônibus|Caminhão/.test(str(v && v.tipo)) || /Diesel/.test(str(v && v.combustivel));
/* plano padrão sugerido — confira no manual do fabricante e ajuste por veículo */
function planoPadrao(v) {
  if (pesado(v)) return [{ item: 'Óleo do motor', km: 15000, meses: 6 }, { item: 'Filtro de óleo', km: 15000, meses: 6 }, { item: 'Filtro de combustível', km: 15000, meses: 6 },
    { item: 'Filtro de ar', km: 30000, meses: 12 }, { item: 'Filtro do Arla', km: 80000, meses: 24 }, { item: 'Óleo do câmbio', km: 80000, meses: 24 }, { item: 'Óleo do diferencial', km: 80000, meses: 24 },
    { item: 'Lubrificação (graxa)', km: 5000, meses: 1 }, { item: 'Freios', km: 20000, meses: 6 }];
  return [{ item: 'Óleo do motor', km: 10000, meses: 12 }, { item: 'Filtro de óleo', km: 10000, meses: 12 }, { item: 'Filtro de ar', km: 20000, meses: 24 },
    { item: 'Filtro de combustível', km: 20000, meses: 24 }, { item: 'Filtro de cabine', km: 15000, meses: 12 }, { item: 'Correia', km: 60000, meses: 48 }, { item: 'Freios', km: 20000, meses: 12 }];
}
const planoDe = v => (v && Array.isArray(v.plano) && v.plano.length) ? v.plano : planoPadrao(v);
const hojeM = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const addMeses = (d, m) => { const x = new Date(str(d).slice(0, 10) + 'T12:00:00Z'); x.setUTCMonth(x.getUTCMonth() + (+m || 0)); return x.toISOString().slice(0, 10); };
const diasAte = d => Math.round((new Date(d + 'T12:00:00Z') - new Date(hojeM() + 'T12:00:00Z')) / 864e5);
const manOk = () => (D.man || []).filter(m => m.status !== 'pendente' && m.placa);
function kmAtual(p) { return Math.max(0, ...D.ab.filter(a => a.placa === p).map(a => num(a.km)), ...manOk().filter(m => m.placa === p).map(m => num(m.km))) || null; }
function preventivas(p) {
  const v = veiDe(p); const ka = kmAtual(p); const hj = hojeM();
  return planoDe(v).map(pl => { const feitas = manOk().filter(m => m.placa === p && (m.itens || []).some(i => i.cat === pl.item)).sort((a, b) => str(b.data).localeCompare(str(a.data)) || num(b.km) - num(a.km));
    const u = feitas[0]; if (!u) return Object.assign({}, pl, { st: 'sem', txt: 'Sem registro — lance a última troca' });
    const pk = num(pl.km) && num(u.km) ? num(u.km) + num(pl.km) : null, pd = num(pl.meses) ? addMeses(u.data, pl.meses) : null;
    const fk = pk && ka ? pk - ka : null, fd = pd ? diasAte(pd) : null;
    const st = (fk != null && fk <= 0) || (fd != null && fd <= 0) ? 'venc' : (fk != null && fk <= (pesado(v) ? 2000 : 1000)) || (fd != null && fd <= 15) ? 'prox' : 'ok';
    return Object.assign({}, pl, { st, ult: u, pk, pd, fk, fd, txt: [pk ? 'próx. ' + n1(pk, 0) + ' km' + (fk != null ? ' (' + (fk <= 0 ? 'passou ' + n1(-fk, 0) : 'faltam ' + n1(fk, 0)) + ' km)' : '') : '', pd ? 'até ' + fmtD(pd) : ''].filter(Boolean).join(' · ') }); });
}
const corSt = { venc: ['Vencida', 'var(--bad)'], prox: ['Próxima', 'var(--warn)'], ok: ['Em dia', 'var(--ok)'], sem: ['Sem registro', 'var(--muted)'] };
function custos(p, mes) {
  const ab = D.ab.filter(a => ehVeiculo(a) && a.placa === p && (!mes || str(a.data).startsWith(mes))); const mn = manOk().filter(m => m.placa === p && (!mes || str(m.data).startsWith(mes)));
  const comb = ab.reduce((s, a) => s + gasto(a), 0), man = mn.reduce((s, m) => s + num(m.valor), 0); const rod = consumo(p).filter(a => !mes || str(a.data).startsWith(mes)).reduce((s, a) => s + (a.rod || 0), 0);
  return { comb, man, tot: comb + man, rod, rkm: rod ? (comb + man) / rod : null };
}
function arla(p, desde) {
  const L = D.ab.filter(a => ehVeiculo(a) && a.placa === p && str(a.data) >= desde); let ar = 0, di = 0, ult = null;
  L.forEach(a => itensDe(a).forEach(i => { if (i.tipo === 'Arla 32') { ar += num(i.litros); if (!ult || a.data > ult) ult = a.data; } else if (/^Diesel/.test(i.tipo)) di += num(i.litros); }));
  manOk().filter(m => m.placa === p && str(m.data) >= desde).forEach(m => (m.itens || []).forEach(i => { if (i.cat === 'Arla 32') { ar += num(i.litros); if (!ult || m.data > ult) ult = m.data; } }));
  return { ar, di, pct: di ? ar / di * 100 : null, ult };
}

window.rMan = function () {
  V.mtab = V.mtab || 'geral';
  const seg = `<div class="seg" style="margin-bottom:12px"><button data-mt="geral" class="${V.mtab === 'geral' ? 'on' : ''}">Visão geral</button><button data-mt="ficha" class="${V.mtab === 'ficha' ? 'on' : ''}">Ficha (histórico)</button></div>`;
  if (V.mtab === 'ficha') { rFicha(seg); return; }
  const hj = hojeM(); const ativos = D.vei.filter(v => v.ativo !== false); const pend = (D.man || []).filter(m => m.status === 'pendente');
  const P = ativos.flatMap(v => preventivas(v.id).map(x => Object.assign({ placa: v.id }, x))); const venc = P.filter(x => x.st === 'venc'), prox = P.filter(x => x.st === 'prox');
  const mesM = (D.man || []).filter(m => str(m.data).startsWith(V.mes)); const gM = mesM.reduce((s, m) => s + num(m.valor), 0);
  $('#body').innerHTML = seg + `<div class="card"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><div class="ct" style="margin-right:auto">Manutenção da frota</div><button class="btn sm accent" id="nman" type="button">+ Manutenção</button></div>
    <p class="cs">Notas de oficina e autopeças entram sozinhas pela rotina do Conta Azul (as sem placa ficam para classificar). Lance aqui à mão o que não teve nota e a última troca de cada item para começar o controle das preventivas.</p></div>
    <div class="kpis k5">${kpiAbre(kpi('Preventivas vencidas', venc.length, venc.length ? 'bad' : ''), () => ['Itens do plano que passaram do km ou da data.', venc.map(x => [x.placa, kpiAbre.j(x.item, x.txt), x.st === 'venc' ? 'Vencida' : 'Próxima'])])}${kpiAbre(kpi('Próximas', prox.length, prox.length ? 'warn' : ''), () => ['Itens do plano perto do km ou da data.', prox.map(x => [x.placa, kpiAbre.j(x.item, x.txt), x.st === 'venc' ? 'Vencida' : 'Próxima'])])}${kpiAbre(kpi('Gasto manutenção ' + nomeMes(V.mes), brl(gM)), () => ['Soma das manutenções do mês.', mesM.slice().sort((a, b) => num(b.valor) - num(a.valor)).map(m => [m.placa || 'Sem placa', kpiAbre.j(m.fornecedor, (m.itens || []).map(i => i.desc || i.cat).filter(Boolean).join('; ').slice(0, 120), fmtD(m.data)), brl(m.valor)])])}${kpiAbre(kpi('Notas para classificar', pend.length, pend.length ? 'warn' : ''), () => ['Notas de oficina e autopeças sem placa.', pend.map(m => [m.placa || 'Sem placa', kpiAbre.j(m.fornecedor, (m.itens || []).map(i => i.desc || i.cat).filter(Boolean).join('; ').slice(0, 120), fmtD(m.data)), brl(m.valor)])])}${kpiAbre(kpi('Veículos', ativos.length), () => ['Veículos ativos no cadastro.', ativos.map(v => [v.id, kpiAbre.j(v.desc || v.modelo, v.combustivel), v.tipo || ''])])}</div>
    ${pend.length ? `<div class="card" style="border-color:var(--warn)"><div class="ct">Notas de manutenção sem placa</div>${pend.map(m => `<div data-mp="${esc(m.id)}" style="border-top:1px solid var(--line);padding:8px 0"><b>${fmtD(m.data)}</b> · ${esc(m.fornecedor)} · NF ${esc(m.nf || '')} · <b>${brl(m.valor)}</b><br><span class="cs">${esc((m.itens || []).map(i => i.desc).join('; ').slice(0, 200))}</span>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px"><select class="mv" style="flex:2;min-width:160px;padding:8px;border:1px solid #cfd4dc;border-radius:8px"><option value="">Veículo…</option>${optVei('')}<option value="__nao">Não é de veículo</option></select><input class="mk" inputmode="numeric" placeholder="Km" style="flex:1;min-width:90px;padding:8px;border:1px solid #cfd4dc;border-radius:8px"><button class="btn sm primary ms" type="button">Salvar</button></div></div>`).join('')}</div>` : ''}
    <div class="card" style="overflow:auto"><div class="ct">Preventivas vencidas e próximas</div><table class="tb"><thead><tr><th style="text-align:left">Veículo</th><th style="text-align:left">Item</th><th style="text-align:left">Situação</th><th style="text-align:left">Última</th><th style="text-align:left">Próxima</th></tr></thead><tbody>
      ${venc.concat(prox).map(x => `<tr><td><button class="link" data-fv="${esc(x.placa)}">${esc(nomeVei(x.placa))}</button></td><td>${esc(x.item)}</td><td style="color:${corSt[x.st][1]};font-weight:600">${corSt[x.st][0]}</td><td>${x.ult ? fmtD(x.ult.data) + (x.ult.km ? ' · ' + n1(x.ult.km, 0) + ' km' : '') : '—'}</td><td>${esc(x.txt)}</td></tr>`).join('') || '<tr><td colspan="5" style="color:var(--muted)">Nada vencido ou próximo.</td></tr>'}</tbody></table>
      ${P.filter(x => x.st === 'sem').length ? `<p class="cs" style="margin-top:8px">${P.filter(x => x.st === 'sem').length} itens de preventiva ainda sem registro — use "+ Manutenção" para lançar a última troca (data e km).</p>` : ''}</div>
    <div class="card" style="overflow:auto"><div class="ct">Preventivas por veículo</div><table class="tb"><thead><tr><th style="text-align:left">Veículo</th><th>Vencidas</th><th>Próximas</th><th>Em dia</th><th>Sem registro</th><th style="text-align:left">Arla (90 dias)</th><th></th></tr></thead><tbody>
      ${ativos.map(v => { const pv = preventivas(v.id); const c = k => pv.filter(x => x.st === k).length; const dsl = pesado(v) || D.ab.some(a => a.placa === v.id && itensDe(a).some(i => /^Diesel/.test(i.tipo))); const ar = dsl ? arla(v.id, new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10)) : null;
        return `<tr><td>${esc(nomeVei(v.id))}</td><td style="text-align:right;color:${c('venc') ? 'var(--bad)' : 'inherit'}">${c('venc')}</td><td style="text-align:right">${c('prox')}</td><td style="text-align:right">${c('ok')}</td><td style="text-align:right;color:var(--muted)">${c('sem')}</td>
          <td>${ar ? (ar.ar && ar.pct != null ? n1(ar.pct) + '% do diesel' : '') + (ar.ult ? ' · última ' + fmtD(ar.ult) : ' <b style="color:var(--bad)">sem compra</b>') : '—'}</td><td style="white-space:nowrap"><button class="link" data-pl="${esc(v.id)}">Plano</button><button class="link" data-fv="${esc(v.id)}">Histórico</button></td></tr>`; }).join('')}</tbody></table>
      <p class="cs" style="margin-top:6px">Arla: motor com SCR costuma gastar de 3% a 5% sobre o diesel; abaixo disso ou sem compra registrada, conferir (cupom sem lançamento ou problema no sistema).</p></div>
    <div class="card" style="overflow:auto"><div class="ct">Custo por veículo em ${nomeMes(V.mes)}</div><table class="tb"><thead><tr><th style="text-align:left">Veículo</th><th>Combustível</th><th>Manutenção</th><th>Total</th><th>Km rodados</th><th>R$/km</th><th></th></tr></thead><tbody>
      ${ativos.map(v => Object.assign({ p: v.id }, custos(v.id, V.mes))).filter(c => c.tot).sort((a, b) => b.tot - a.tot).map(c => `<tr><td>${esc(nomeVei(c.p))}</td><td style="text-align:right">${brl(c.comb)}</td><td style="text-align:right">${brl(c.man)}</td><td style="text-align:right"><b>${brl(c.tot)}</b></td><td style="text-align:right">${c.rod ? n1(c.rod, 0) : '—'}</td><td style="text-align:right">${c.rkm ? brl(c.rkm) : '—'}</td><td><button class="link" data-fv="${esc(c.p)}">Histórico</button></td></tr>`).join('') || '<tr><td colspan="7" style="color:var(--muted)">Sem custos no mês.</td></tr>'}</tbody></table></div>
    <div class="card" style="overflow:auto"><div class="ct">Manutenções em ${nomeMes(V.mes)}</div><table class="tb"><thead><tr><th style="text-align:left">Data</th><th style="text-align:left">Veículo</th><th style="text-align:left">Oficina / NF</th><th style="text-align:left">Itens</th><th>Km</th><th>Valor</th><th></th></tr></thead><tbody>
      ${mesM.filter(m => m.status !== 'pendente').sort((a, b) => str(b.data).localeCompare(str(a.data))).map(m => `<tr><td>${fmtD(m.data)}</td><td>${esc(m.placa === '__nao' ? 'Não é veículo' : fmtPlaca(m.placa))}</td><td>${esc(m.fornecedor || '')}${m.nf ? '<br><span style="font-size:11px;color:var(--muted)">NF ' + esc(m.nf) + '</span>' : ''}</td><td style="font-size:12px">${esc([...new Set((m.itens || []).map(i => i.cat))].join(', '))}</td><td style="text-align:right">${m.km ? n1(m.km, 0) : '—'}</td><td style="text-align:right">${brl(m.valor)}</td><td><button class="link" data-em="${esc(m.id)}">Editar</button></td></tr>`).join('') || '<tr><td colspan="7" style="color:var(--muted)">Nenhuma manutenção no mês.</td></tr>'}</tbody></table></div>`;
  $$('[data-mt]').forEach(b => b.onclick = () => { V.mtab = b.dataset.mt; render(); });
  $('#nman').onclick = () => editMan(null);
  $$('[data-pl]').forEach(b => b.onclick = () => editPlano(b.dataset.pl)); $$('[data-fv]').forEach(b => b.onclick = () => fichaVei(b.dataset.fv)); $$('[data-em]').forEach(b => b.onclick = () => editMan((D.man || []).find(m => m.id === b.dataset.em)));
  $$('[data-mp]').forEach(c => c.querySelector('.ms').onclick = async () => { const v = c.querySelector('.mv').value; if (!v) return toast('Escolha o veículo', 'bad'); const m = D.man.find(x => x.id === c.dataset.mp);
    const up = { placa: v, km: num(c.querySelector('.mk').value) || m.km || null, status: 'ok', classPor: MEU, classEm: new Date().toISOString() }; await db.doc('manutencoes/' + m.id).update(up); Object.assign(m, up); toast('Salvo', 'ok'); render(); });
};
function editMan(m, placa) {
  const x = m || { placa: placa || '', data: hojeM(), tipo: 'preventiva', itens: [{ desc: '', cat: 'Óleo do motor', valor: 0 }] };
  const linha = (i, k) => `<div class="mi" style="display:grid;grid-template-columns:1.2fr 1.5fr .8fr .7fr auto;gap:6px;margin-top:6px"><select class="ic">${CATS_M.map(c => `<option ${i.cat === c ? 'selected' : ''}>${c}</option>`).join('')}</select><input class="id" placeholder="Descrição / peça" value="${esc(i.desc || '')}"><input class="iv" inputmode="decimal" placeholder="Valor" value="${i.valor ? n1(i.valor, 2) : ''}"><input class="il" inputmode="decimal" placeholder="Litros" value="${i.litros ? n1(i.litros, 1) : ''}"><button class="btn sm ghost ix" type="button">✕</button></div>`;
  sheet(`<h3 style="margin-top:0">${m ? 'Editar manutenção' : 'Nova manutenção'}</h3>
    <div class="grid2"><div><label>Veículo</label><select id="mv"><option value="">—</option>${optVei(x.placa)}</select></div><div><label>Data</label><input id="md" type="date" value="${esc(x.data)}"></div></div>
    <div class="grid3"><div><label>Km</label><input id="mk" inputmode="numeric" value="${x.km || ''}"></div><div><label>Tipo</label><select id="mt"><option value="preventiva" ${x.tipo === 'preventiva' ? 'selected' : ''}>Preventiva</option><option value="corretiva" ${x.tipo === 'corretiva' ? 'selected' : ''}>Corretiva</option></select></div><div><label>NF</label><input id="mn" value="${esc(x.nf || '')}"></div></div>
    <label>Oficina / fornecedor</label><input id="mf" value="${esc(x.fornecedor || '')}">
    <label>Itens (o que foi trocado ou feito)</label><div id="mis">${(x.itens || []).map(linha).join('')}</div><button class="btn sm ghost" id="mia" type="button" style="margin-top:6px">+ Item</button>
    <label>Observação</label><input id="mo" value="${esc(x.obs || '')}">
    <p class="cs">Valor total = soma dos itens. Para começar o controle das preventivas, lance a última troca de óleo e filtros com a data e o km (valor pode ficar em branco).</p>
    <div style="display:flex;gap:8px;margin-top:14px"><button class="btn primary" id="ms" type="button">Salvar</button><button class="btn ghost" id="mx" type="button">Cancelar</button></div>`);
  const liga = () => $$('#mis .ix').forEach(b => b.onclick = () => { b.closest('.mi').remove(); }); liga();
  $('#mia').onclick = () => { $('#mis').insertAdjacentHTML('beforeend', linha({ cat: 'Peças/outros' })); liga(); }; $('#mx').onclick = fechar;
  $('#ms').onclick = async () => { const placa = $('#mv').value; if (!placa) return toast('Escolha o veículo', 'bad');
    const itens = $$('#mis .mi').map(r => ({ cat: r.querySelector('.ic').value, desc: r.querySelector('.id').value.trim(), valor: num(r.querySelector('.iv').value), litros: num(r.querySelector('.il').value) || null })).filter(i => i.cat);
    if (!itens.length) return toast('Inclua pelo menos um item', 'bad');
    const d = { placa, data: $('#md').value, km: num($('#mk').value) || null, tipo: $('#mt').value, nf: $('#mn').value.trim(), fornecedor: $('#mf').value.trim(), itens, valor: +itens.reduce((s, i) => s + num(i.valor), 0).toFixed(2), obs: $('#mo').value.trim(), status: 'ok', atualizadoEm: new Date().toISOString(), atualizadoPor: MEU };
    const id = m ? m.id : 'man_' + d.data.replace(/-/g, '') + '_' + placa + '_' + Math.random().toString(36).slice(2, 6);
    if (!m) Object.assign(d, { origem: 'manual', criadoEm: new Date().toISOString(), criadoPor: MEU });
    await db.doc('manutencoes/' + id).set(d, { merge: true }); if (m) Object.assign(m, d); else D.man.push(Object.assign({ id }, d)); toast('Manutenção salva', 'ok'); fechar(); };
}
window.fichaVei = function (p) { V.tab = 'man'; V.mtab = 'ficha'; V.fplaca = p; $('#modal').hidden = true; render(); };
function rFicha(seg) {
  /* ficha = só o histórico do que foi feito em cada veículo e quando (pedido do Gustavo 02/12); o resto fica na Visão geral */
  const L = D.vei.filter(v => v.ativo !== false).sort((a, b) => a.id.localeCompare(b.id)); if (!V.fplaca || !veiDe(V.fplaca)) V.fplaca = (L[0] || {}).id || '';
  const p = V.fplaca; const liga = () => $$('[data-mt]').forEach(b => b.onclick = () => { V.mtab = b.dataset.mt; render(); });
  if (!p) { $('#body').innerHTML = seg + '<div class="card" style="color:var(--muted)">Nenhum veículo cadastrado.</div>'; liga(); return; }
  const hist = manOk().filter(m => m.placa === p).sort((a, b) => str(b.data).localeCompare(str(a.data)) || num(b.km) - num(a.km));
  $('#body').innerHTML = seg + `<div class="card"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><select id="fsel" style="flex:1;min-width:200px;padding:8px;border:1px solid #cfd4dc;border-radius:8px">${L.map(x => `<option value="${esc(x.id)}" ${x.id === p ? 'selected' : ''}>${esc(nomeVei(x.id))}</option>`).join('')}</select>
      <button class="btn sm ghost" id="fexp" type="button">Exportar</button></div><p class="cs" style="margin-top:8px">Histórico do que foi feito no veículo e em que data.</p></div>
    <div class="card">${hist.map(m => `<div style="border-bottom:1px solid var(--line);padding:10px 0"><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:baseline"><b>${fmtD(m.data)}</b>${m.km ? `<span style="color:var(--muted)">${n1(m.km, 0)} km</span>` : ''}<span style="font-size:12px;color:${m.tipo === 'corretiva' ? 'var(--warn)' : 'var(--ok)'}">${m.tipo === 'corretiva' ? 'Corretiva' : 'Preventiva'}</span><button class="link" data-em="${esc(m.id)}" style="margin-left:auto">Editar</button></div>
      <div style="margin-top:4px">${(m.itens || []).map(i => `• ${esc(i.cat)}${i.desc && i.desc !== i.cat ? ' — ' + esc(i.desc) : ''}`).join('<br>')}</div>
      ${m.fornecedor || m.nf || m.obs ? `<div class="cs" style="margin-top:4px">${esc([m.fornecedor, m.nf ? 'NF ' + m.nf : '', m.obs].filter(Boolean).join(' · '))}</div>` : ''}</div>`).join('') || '<p class="cs">Nenhuma manutenção lançada para este veículo.</p>'}</div>`;
  liga(); $('#fsel').onchange = e => { V.fplaca = e.target.value; render(); };
  $$('[data-em]').forEach(b => b.onclick = () => editMan((D.man || []).find(m => m.id === b.dataset.em)));
  $('#fexp').onclick = () => window.PrevRel && PrevRel.escolher({ modelo: 'rel_painel', titulo: 'Histórico de manutenção · ' + nomeVei(p), cols: [{ t: 'Data' }, { t: 'Km', tipo: 'int' }, { t: 'Tipo' }, { t: 'O que foi feito' }, { t: 'Oficina' }, { t: 'NF' }],
    linhas: hist.map(m => [fmtD(m.data), num(m.km) || '', m.tipo === 'corretiva' ? 'Corretiva' : 'Preventiva', (m.itens || []).map(i => i.cat + (i.desc && i.desc !== i.cat ? ' (' + i.desc + ')' : '')).join('; '), m.fornecedor || '', m.nf || '']), arquivo: 'Historico manutencao ' + p });
}
function editPlano(p) {
  const v = veiDe(p) || { id: p }; let L = planoDe(v).map(x => Object.assign({}, x));
  const linha = x => `<div class="pl" style="display:grid;grid-template-columns:1.6fr 1fr 1fr auto;gap:6px;margin-top:6px"><select class="pi">${CATS_M.map(c => `<option ${x.item === c ? 'selected' : ''}>${c}</option>`).join('')}</select><input class="pk" inputmode="numeric" placeholder="A cada km" value="${x.km || ''}"><input class="pm" inputmode="numeric" placeholder="ou meses" value="${x.meses || ''}"><button class="btn sm ghost px" type="button">✕</button></div>`;
  sheet(`<h3 style="margin-top:0">Plano de preventiva · ${esc(fmtPlaca(p))}</h3><p class="cs">Troca pelo que vencer primeiro: km ou meses. O padrão é uma sugestão — confira no manual do fabricante.</p>
    <div id="pls">${L.map(linha).join('')}</div><button class="btn sm ghost" id="pa" type="button" style="margin-top:6px">+ Item</button>
    <div style="display:flex;gap:8px;margin-top:14px"><button class="btn primary" id="ps" type="button">Salvar plano</button><button class="btn ghost" id="pr" type="button">Voltar ao padrão</button><button class="btn ghost" id="pc" type="button">Cancelar</button></div>`);
  const liga = () => $$('#pls .px').forEach(b => b.onclick = () => b.closest('.pl').remove()); liga();
  $('#pa').onclick = () => { $('#pls').insertAdjacentHTML('beforeend', linha({ item: 'Peças/outros' })); liga(); }; $('#pc').onclick = fechar;
  const salva = async plano => { await db.doc('veiculos/' + p).set({ plano }, { merge: true }); const e = veiDe(p); if (e) e.plano = plano; toast('Plano salvo', 'ok'); fechar(); };
  $('#ps').onclick = () => salva($$('#pls .pl').map(r => ({ item: r.querySelector('.pi').value, km: num(r.querySelector('.pk').value) || null, meses: num(r.querySelector('.pm').value) || null })).filter(x => x.km || x.meses));
  $('#pr').onclick = () => salva([]);
}
/* usado pela rotina diária: notas de oficina/autopeças (categoria DESPESAS C/VEICULOS) */
window.__frotaManut = async (lista) => {
  let novos = 0, auto = 0, iguais = 0, antigos = 0; const ex = new Set((D.man || []).map(m => m.id));
  for (const o of lista || []) { if (!o || !o.chave) continue; if (str(o.data) < DESDE) { antigos++; continue; } const id = 'nf_' + o.chave; if (ex.has(id)) { iguais++; continue; }
    const t = str(o.obs).toUpperCase(); const pl = placaOk((t.match(/\b[A-Z]{3}[ -]?\d[A-Z0-9]\d{2}\b/g) || []).find(placaOk) || o.placaNF || '');
    const km = num(o.kmNF) || num((str(o.obs).match(/K(?:M|ILOMETRAGEM|ILOMETRO|M ATUAL|M\.)[^0-9]{0,14}(\d[\d.]{2,8})/i) || [])[1]) || null;
    const itens = (o.itens || []).map(i => ({ desc: str(i.desc || i.prod).slice(0, 80), cat: i.cat || catManut(i.desc || i.prod), valor: +num(i.valor).toFixed(2), litros: /ARLA/i.test(str(i.desc || i.prod)) ? num(i.qtd || i.litros) || null : null }));
    const d = { chave: str(o.chave), placa: pl, data: str(o.data).slice(0, 10), km, tipo: itens.some(i => ['Óleo do motor', 'Filtro de óleo', 'Filtro de ar', 'Filtro de combustível', 'Filtro de cabine', 'Revisão', 'Lubrificação (graxa)'].includes(i.cat)) ? 'preventiva' : 'corretiva',
      fornecedor: str(o.fornecedor), nf: str(o.nf), valor: +num(o.valor).toFixed(2), itens, obs: str(o.obs).slice(0, 300), status: pl ? 'ok' : 'pendente', origem: 'nf', criadoEm: new Date().toISOString(), criadoPor: MEU };
    await db.doc('manutencoes/' + id).set(d); D.man.push(Object.assign({ id }, d)); ex.add(id); novos++; if (pl) auto++; }
  return { novos, auto, pend: novos - auto, iguais, antigos };
};
