/* Indicadores → Pessoas: absenteísmo no mesmo desenho do turnover (cartão com a média e, ao tocar, a tabela mês a mês).
   Só para quem já vê os dias de atestado (podePonto). Os filtros de área, sexo, idade e função valem aqui também. */
"use strict";
async function absCarregar() {
  if (typeof podePonto !== 'function' || !podePonto() || !window.ABSENT) return null;
  try { const M = meses(12); return await ABSENT.ler(db, [...new Set(M.map(m => m.slice(0, 4)))]); } catch (e) { return null; }
}
/* pessoas do absenteísmo com os filtros da tela. Quem não tem cadastro (saiu antes dele) entra pela área e função do ponto */
function absPessoas() {
  if (!D.abs) return []; const area = AREA_FIXA || V.area, an = area ? norm((D.areas.find(a => a.id === area) || {}).nome) : ''; const filtrado = V.fsx || V.ffn || V.fid;
  return D.abs.pessoas.filter(ABSENT.conta).filter(p => { const f = p.f && funcDe(p.f);
    if (f) return daArea([f]).length > 0 && filtroPes([f]).length > 0;
    return (!area || norm(p.a) === an) && (!filtrado || filtroPes([{ nome: p.n, funcao: p.u }]).length > 0); });
}
const absMeses = () => { const t = {}; (D.abs ? D.abs.pessoas : []).forEach(p => Object.keys(p.m).forEach(m => t[m] = 1)); return meses(12).filter(m => t[m]); };
function absKpi() {
  if (!D.abs) return ''; const M = absMeses(); if (!M.length) return ''; const t = ABSENT.taxas(ABSENT.soma(absPessoas(), M));
  return kpi('Absenteísmo médio mensal', ABSENT.pct(t.hora), '', `por hora · ${ABSENT.pct(t.dia)} por dia`, 'absent');
}
function absBase() {
  const M = absMeses(), L = absPessoas(), A = ABSENT, T = A.taxas(A.soma(L, M)); const sem = p => p.n || (funcDe(p.f) || {}).nome || '';
  const alvo = num((D.regras || {}).alvoAbsenteismo); const td = v => `<td class="n">${v}</td>`, par = D.abs.ate && M.includes(D.abs.ate.slice(0, 7)) && D.abs.ate.slice(0, 7);
  const lin = (t, x, b) => `<tr><td style="white-space:nowrap">${b ? '<b>' + t + '</b>' : t}</td>${[A.pct(x.dia), A.pct(x.hora)].map(v => `<td class="n"><b>${v}</b></td>`).join('')}${td(x.fd)}${td(x.ad)}${td(x.pd.toLocaleString('pt-BR'))}${td(A.horas(x.fh))}${td(A.horas(x.ah))}${td(A.horas(x.ph))}${td(A.pct(x.diaT))}${td(A.pct(x.horaT))}</tr>`;
  const R = A.taxas(A.soma(L, M, ['m', 'rep']));
  const quem = L.map(p => ({ p, x: A.taxas(A.soma([p], M)) })).filter(o => o.x.fd + o.x.ad > 0).sort((a, b) => b.x.fd + b.x.ad - a.x.fd - a.x.ad);
  const g = {}; L.forEach(p => { const f = p.f && funcDe(p.f), k = (f && f.area) || p.a || 'Sem área'; (g[k] = g[k] || []).push(p); });
  const G = Object.entries(g).map(([k, Y]) => ({ k, x: A.taxas(A.soma(Y, M)) })).filter(o => o.x.fd + o.x.ad > 0).sort((a, b) => b.x.hora - a.x.hora);
  return ['Absenteísmo médio mensal', `Por dia: dias de falta e atestado ÷ dias previstos = (${T.fd} + ${T.ad}) ÷ ${T.pd.toLocaleString('pt-BR')} = <b>${A.pct(T.dia)}</b>.<br>Por hora: horas de falta e atestado ÷ horas previstas = (${A.horas(T.fh)} + ${A.horas(T.ah)}) ÷ ${A.horas(T.ph)} = <b>${A.pct(T.hora)}</b>.<br>Férias, folga, abono e INSS não contam. Atraso não entra. As duas últimas colunas não retiram ninguém por excesso de faltas.${par ? ` ${mesNome(par)} vai até ${fmtD(D.abs.ate)}.` : ''}<br>Alvo: ${alvo ? A.pct(alvo) : 'ainda não definido'}.`,
    `<div class="tbwrap" style="margin:0 0 10px"><table class="tb"><thead><tr><th>Mês</th><th class="n">Por dia</th><th class="n">Por hora</th><th class="n">Dias de falta</th><th class="n">Dias de atestado</th><th class="n">Dias previstos</th><th class="n">Horas de falta</th><th class="n">Horas de atestado</th><th class="n">Horas previstas</th><th class="n">Por dia, sem retirar</th><th class="n">Por hora, sem retirar</th></tr></thead><tbody>${M.map(m => lin(mesNome(m) + (m === par ? '*' : ''), A.taxas(A.soma(L, [m])))).join('')}${lin(M.length + (M.length === 1 ? ' mês' : ' meses'), T, 1)}</tbody></table></div>
    <p class="note" style="margin:0 0 10px">Ficam fora: quem não bate ponto (gestão), pessoal de reparo, mês em que a pessoa teve mais de 6 faltas e 3 ou mais faltas seguidas. Com o pessoal de reparo a média seria ${A.pct(R.dia)} por dia e ${A.pct(R.hora)} por hora.</p>
    <div class="rgrid"><div style="min-width:0"><p class="ct">Por área</p><div class="tbwrap" style="margin:0"><table class="tb"><thead><tr><th>Área</th><th class="n">Por dia</th><th class="n">Por hora</th><th class="n">Dias de falta</th><th class="n">Dias de atestado</th></tr></thead><tbody>${G.map(o => `<tr><td>${esc(o.k)}</td>${td(A.pct(o.x.dia))}${td(A.pct(o.x.hora))}${td(o.x.fd)}${td(o.x.ad)}</tr>`).join('')}</tbody></table></div></div>
    <div style="min-width:0"><p class="ct">Quem teve falta ou atestado (${quem.length})</p><div class="card" style="padding:4px 12px;max-height:520px;overflow:auto">${quem.map(({ p, x }) => `<${p.f ? 'button' : 'div'} class="ritem lk"${p.f ? ` data-pessoa="${esc(p.f)}"` : ''}><div class="main"><b>${esc(sem(p))}</b><div class="note">${x.fd} ${x.fd === 1 ? 'dia' : 'dias'} de falta · ${x.ad} de atestado · ${A.pct(x.dia)} dos dias previstos</div></div></${p.f ? 'button' : 'div'}>`).join('') || '<p class="note">Ninguém.</p>'}</div></div></div>`];
}
