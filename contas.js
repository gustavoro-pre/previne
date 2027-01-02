/* Contas dos indicadores: uma conta só por número, para todas as telas que mostram o mesmo indicador (Painel da gestão, ficha da pessoa).
   Aqui não há tela nem leitura de banco: cada função recebe os dados já lidos e devolve o número com quem entrou nele.
   Precisa de reparo.js e, para o absenteísmo, de absenteismo.js. Dias em AAAA-MM-DD, meses em AAAA-MM. */
(function () {
  'use strict';
  const str = v => v == null ? '' : String(v), num = v => { const n = typeof v === 'number' ? v : parseFloat(str(v)); return isFinite(n) ? n : 0; };
  const norm = s => str(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const dia = v => str(v).slice(0, 10), mes = v => str(v).slice(0, 7);
  const mais = (d, n) => { const x = new Date(dia(d) + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const entre = (a, b) => Math.round((Date.parse(dia(b) + 'T12:00:00Z') - Date.parse(dia(a) + 'T12:00:00Z')) / 864e5);
  const fimMes = m => { const [y, k] = m.split('-').map(Number); return m + '-' + String(new Date(Date.UTC(y, k, 0)).getUTCDate()).padStart(2, '0'); };
  const meses = (n, ate) => { const [y, k] = (ate || hoje()).slice(0, 7).split('-').map(Number), L = []; for (let i = n - 1; i >= 0; i--) { const d = new Date(Date.UTC(y, k - 1 - i, 1)); L.push(d.toISOString().slice(0, 7)); } return L; };
  const soma = (L, f) => L.reduce((t, x) => t + num(f ? f(x) : x), 0);
  const mediana = L => { if (!L.length) return 0; const s = L.slice().sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

  /* ---------- quem é do quadro ---------- */
  const NAO = ['Desistiu', 'Em admissão'], doQuadro = f => !(f.ativo === false && NAO.includes(f.situacao));
  const vinculo = f => REPARO.eh(f) && !REPARO.efetivacao(f) ? 'Reparo' : f.fixoSpot === 'fixo' ? 'Fixo' : f.fixoSpot === 'spot' ? 'Móvel' : 'A definir';
  const isoBR = v => { const m = str(v).match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? m[3] + '-' + m[2] + '-' + m[1] : /^\d{4}-\d{2}-\d{2}/.test(str(v)) ? dia(v) : ''; };
  /* quem saiu e só aparece na folha (situação "Demitido" no extrato). Sem acesso à folha, a lista vem vazia */
  function quadro(func, folha) {
    const F = func.filter(doQuadro), P = {}, porId = {}, porCpf = {}; F.forEach(f => { porId[f.id] = f; const c = str(f.cpf).replace(/\D/g, ''); if (c) porCpf[c] = f; });
    (folha || []).filter(x => /demit|rescis|deslig/i.test(str(x.situacao))).sort((a, b) => str(a.comp).localeCompare(str(b.comp))).forEach(x => {
      const c = str(x.cpf).replace(/\D/g, ''), k = x.funcionarioId || c || x.cod; if (P[k]) return; const m = str(x.obs).match(/DEMITIDO EM\s*(\d{2}\/\d{2}\/\d{4})/i);
      P[k] = { x, f: porId[x.funcionarioId] || porCpf[c], dt: dia(x.demData) || (m && isoBR(m[1])) || isoBR(x.situacao) || isoBR(x.obs) || mes(x.comp) + '-28', motivo: str(x.demMotivo) };
    });
    const troca = {}, novos = []; Object.values(P).forEach(({ x, f, dt, motivo }) => { if (f && f.ativo === false && f.demissao) return;
      if (f && f.ativo !== false && dia(f.admissao) > dt) return; /* saiu e voltou (como PJ, por exemplo): vale o cadastro, que é mais novo que a folha */
      const o = Object.assign({}, f || {}, { id: f ? f.id : 'folha_' + x.cod, nome: (f && f.nome) || x.nome, funcao: (f && f.funcao) || x.cargo, admissao: (f && f.admissao) || isoBR(x.adm), demissao: dt, demissaoMotivo: (f && f.demissaoMotivo) || motivo, reparo: (f && f.reparo) || x.reparo || '', efetivadoEm: (f && f.reparo ? f.efetivadoEm : x.efetivadoEm) || '', ativo: false, soFolha: !f });
      if (f) troca[f.id] = o; else novos.push(o); });
    return F.map(f => troca[f.id] || f).concat(novos);
  }
  const ativoEm = (f, d) => (!f.admissao || dia(f.admissao) <= d) && (f.ativo !== false || (!!f.demissao && dia(f.demissao) > d));
  const ateMes = m => { const f = fimMes(m), h = hoje(); return f < h ? f : h; };
  const ativos = (Q, m) => { const d = m ? ateMes(m) : hoje(); return Q.filter(f => ativoEm(f, d)); };

  /* turnover = (entradas + saídas) ÷ 2 ÷ ativos no fim do mês; quem veio para reparo conta a partir da efetivação */
  const entradas = (Q, M) => Q.filter(f => M.includes(mes(REPARO.entrada(f)))), saidas = (Q, M) => Q.filter(f => f.ativo === false && M.includes(mes(f.demissao)) && REPARO.conta(f, dia(f.demissao)));
  function turnover(Q, M) { const E = entradas(Q, M), S = saidas(Q, M), base = soma(M, m => ativos(Q, m).filter(f => REPARO.conta(f, ateMes(m))).length); return { E, S, base, v: base ? (E.length + S.length) / 2 / base * 100 : null }; }
  const casa = f => f.admissao && f.demissao ? entre(f.admissao, f.demissao) : null;

  /* ---------- vagas, mobilização, experiência ---------- */
  function vaga(v, func) {
    const g = func.filter(f => str(f.nome) && !NAO.includes(f.situacao) && norm(f.funcao) === norm(v.funcao) && (!norm(v.area) || norm(f.area) === norm(v.area)) && (!norm(v.subarea) || norm(f.subarea) === norm(v.subarea)) && (!norm(v.unidade) || !norm(f.unidade) || norm(f.unidade) === norm(v.unidade)));
    const falta = Math.max(0, num(v.qtd) - g.filter(f => f.ativo !== false).length), desde = v.criadoEm ? dia(v.criadoEm) : '2000-01-01', E = g.filter(f => f.admissao).map(f => dia(f.admissao)).sort(), uso = new Set();
    const ab = g.filter(f => f.demissao && f.ativo === false && dia(f.demissao) >= desde).map(f => dia(f.demissao)).sort().filter(s => { const i = E.findIndex((e, k) => !uso.has(k) && e >= s); if (i < 0) return true; uso.add(i); return false; }).slice(0, falta);
    return { falta, dias: ab.length ? entre(ab[0], hoje()) : 0 };
  }
  const PRAZO_MOB = 8, integrado = a => dia(((a.etapas || {}).integ || {}).realizada), diasMob = a => entre(a.abertoEm, integrado(a) || hoje());
  function experiencias(func, av) {
    const h = hoje(), feito = (f, t) => av.some(a => a.fid === f.id && a.tipo === t), ok = d => d >= mais(h, -30) && d <= mais(h, 14);
    return func.filter(f => f.ativo !== false && /^\d{4}-\d{2}-\d{2}/.test(str(f.admissao))).map(f => { const a = mais(f.admissao, 44), b = mais(f.admissao, 89); return !feito(f, 'exp45') && ok(a) ? { f, t: '45 dias', d: a } : !feito(f, 'exp90') && ok(b) ? { f, t: '90 dias', d: b } : null; }).filter(Boolean).sort((a, b) => a.d.localeCompare(b.d));
  }

  /* ---------- treinamentos ---------- */
  const chave = t => t.norma ? 'N:' + norm(t.norma) : 'T:' + (t.tipoId || t.id);
  function grupos(tt) { const m = new Map(); tt.filter(t => t.ativo !== false).forEach(t => { const k = chave(t); if (!m.has(k)) m.set(k, { k, nome: t.norma || t.nome, tipos: [] }); m.get(k).tipos.push(t); }); return [...m.values()]; }
  const obriga = (g, f) => g.tipos.some(t => { const n = str(t.norma) + ' ' + str(t.nome); return (t.obrig || []).includes(str(f.funcao)) || (!!f.altura && /nr-?\s?35/i.test(n)) || (!!f.quente && /nr-?\s?34/i.test(n)); });
  /* cada obrigatório de cada pessoa: ok, vence (60 dias), vencido ou nunca. Vale a validade mais longa, interna ou de fora; certificado sem validade só vale se for o mais novo */
  function obrigatorios(P, tt, tr, ext) {
    const G = grupos(tt), h = hoje(), lim = mais(h, 60), R = {}; tr.concat(ext).forEach(r => { if (dia(r.inicio || r.termino) > h) return; (R[r.funcionarioId] = R[r.funcionarioId] || []).push(r); });
    return P.flatMap(f => G.filter(g => obriga(g, f)).map(g => { const ids = g.tipos.map(t => t.id), L = (R[f.id] || []).filter(r => ids.includes(r.tipoId) || (r.norma && chave(r) === g.k)), ul = L.slice().sort((a, b) => dia(a.termino || a.inicio).localeCompare(dia(b.termino || b.inicio))).pop(), v = !ul ? '' : !ul.validade ? '9999' : L.map(r => dia(r.validade)).sort().pop();
      return { f, nome: g.nome, v: v === '9999' ? '' : v, st: !L.length ? 'nunca' : v < h ? 'vencido' : v <= lim ? 'vence' : 'ok' }; }));
  }
  const apto = O => { const m = new Map(); O.forEach(o => { const x = m.get(o.f.id) || { f: o.f, falta: [] }; if (o.st === 'nunca' || o.st === 'vencido') x.falta.push(o); m.set(o.f.id, x); }); return [...m.values()]; };
  function padroes(P, pad, preg) {
    const h = hoje(), R = {}; preg.forEach(r => { const k = r.padraoId + '|' + r.funcionarioId; (R[k] = R[k] || []).push(r); }); const add = (d, m) => { const x = new Date(dia(d) + 'T12:00:00'); x.setMonth(x.getMonth() + m); return x.toLocaleDateString('sv-SE'); };
    return pad.filter(p => p.ativo !== false).flatMap(p => P.filter(f => !(p.exc || []).includes(f.id) && ((p.inc || []).includes(f.id) || (p.subIds || []).some(s => (f.subareas || []).includes(s)))).map(f => { const r = (R[p.id + '|' + f.id] || []).filter(x => str(x.rev) === str(p.rev)).sort((a, b) => str(b.data).localeCompare(str(a.data)))[0]; return { f, p, ok: !!r && !(num(p.reciclMeses) && add(r.data, num(p.reciclMeses)) < h) }; }));
  }

  /* ---------- auditorias: meta por mês de cada pessoa da equipe auditora; a cruzada é contada à parte ---------- */
  const META = { nivel: 4, cruzadaMes: 2, desde: '2027-01' };
  const auditor = f => { const t = norm(f.funcao + ' ' + f.cargo); return /tec.*seguranca|\btst\b/.test(t) ? 'Técnico de segurança' : /supervis/.test(t) ? 'Supervisor' : /encarreg/.test(t) ? 'Encarregado' : ''; };
  function auditorias(P, campo, M) {
    const A = campo.filter(r => r.tipo === 'aud' && M.includes(mes(r.data))), tem = (r, f) => Object.values(r.equipe || {}).some(n => norm(n) && norm(n) === norm(f.nome));
    const L = P.filter(auditor).map(f => { const N = A.filter(r => r.tipoAud !== 'cruzada' && tem(r, f)), m = M.filter(x => ativoEm(f, fimMes(x)) || x === mes(hoje())).length || 1; return { f, cargo: auditor(f), n: N.length, meta: META.nivel * m, cru: A.filter(r => r.tipoAud === 'cruzada' && tem(r, f)).length }; });
    return { L, nivel: A.filter(r => r.tipoAud !== 'cruzada'), cruzada: A.filter(r => r.tipoAud === 'cruzada'), metaCruzada: META.cruzadaMes * M.length };
  }

  /* ---------- folha: horista (salário menor que R$ 300) vira mensal pelas horas do mês; encargos são estimativa ---------- */
  const ENC = .288, naFolha = x => !/demit/i.test(str(x.situacao));
  const salario = x => { const v = num(x.salario); return v > 0 && v < 300 && num(x.horasMes) > 0 ? Math.round(v * num(x.horasMes) * 100) / 100 : v; };
  const encargos = x => num(x.fgts) + num(x.baseInss || x.proventos) * ENC;
  const beneficios = (f, ben, comp) => !f || f.vinculo === 'PJ' ? 0 : soma(((ben || {}).lista || []).filter(b => b.ativo !== false && (b.regra !== 'experiencia' || (f.admissao && entre(f.admissao, fimMes(comp)) >= 90))), b => b.valor);
  const heH = x => num((x.ag || {}).heh), heV = x => num((x.ag || {}).hev);
  /* mudanças de salário ou de cargo de uma pessoa, mês a mês */
  function mudancas(L) { const S = L.filter(x => salario(x) > 0).sort((a, b) => str(a.comp).localeCompare(str(b.comp))), o = []; S.forEach((x, i) => { const a = S[i - 1]; if (a && (Math.abs(salario(x) - salario(a)) >= 1 || norm(x.cargo) !== norm(a.cargo))) o.push({ comp: x.comp, de: salario(a), para: salario(x), cargoDe: str(a.cargo), cargo: str(x.cargo) }); }); return o; }

  /* ---------- medição: horas da roleta (ou do ponto) x horas medidas, a mesma conta da tela Medição (alocacao/med.js).
     Só entra quem tem alguma hora medida no mês (reparo, escritório e outros contratos têm roleta e não são medidos por aqui) e os dias até o último já lançado (ate) ---------- */
  /* mês importado: pelo menos 3 em cada 10 pessoas com roleta têm alguma hora medida. Abaixo disso o relatório não entrou inteiro */
  const temMed = d => Object.values(d.dias || {}).some(x => x && num((x.med || {}).h)), importado = docs => docs.length > 0 && docs.filter(temMed).length >= docs.length * .3;
  /* último dia em que o medido passa da metade do trabalhado: os dias seguintes ainda estão sendo lançados */
  const ultMed = docs => { const t = {}; docs.filter(temMed).forEach(d => Object.entries(d.dias || {}).forEach(([dd, x]) => { if (!x) return; const o = t[d.mes + '-' + dd] = t[d.mes + '-' + dd] || [0, 0]; o[0] += num((x.rol || {}).h) || num((x.pto || {}).h); o[1] += num((x.med || {}).h); })); return Object.keys(t).filter(k => t[k][1] > 0 && t[k][1] >= t[k][0] / 2).sort().pop() || ''; };
  function medicao(docs, pessoa, ate) {
    const o = { ht: 0, hm: 0, falta: 0, val: 0, dias: 0, rep: 0, ult: '', P: {}, A: {} };
    docs.forEach(d => { const f = pessoa(d), a = (f && str(f.area)) || 'Sem área', k = f ? f.id : 'pn' + d.pn, p = o.P[k] = o.P[k] || { f, nome: f ? f.nome : d.nome, ht: 0, hm: 0, falta: 0, val: 0, dias: 0 }, ar = o.A[a] = o.A[a] || { ht: 0, hm: 0, falta: 0, val: 0, dias: 0 };
      Object.entries(d.dias || {}).forEach(([dd, x]) => { if (!x || (ate && d.mes + '-' + dd > ate)) return; const t = num((x.rol || {}).h) || num((x.pto || {}).h), pres = !!t || !!(x.rol && x.rol.e), m = num((x.med || {}).h), v = num((x.med || {}).val), fa = pres ? Math.max(0, t - m) : 0, nd = pres && !m ? 1 : 0; [o, p, ar].forEach(y => { y.ht += t; y.hm += m; y.falta += fa; y.val += v; y.dias += nd; }); o.rep += num((x.med || {}).nRep); if (m && d.mes + '-' + dd > o.ult) o.ult = d.mes + '-' + dd; }); });
    return o;
  }

  /* ---------- pedidos e boletins ---------- */
  const valBm = (p, b) => num(b.valor) || (num(b.pct) && num(p.valor) ? num(p.valor) * num(b.pct) / 100 : 0);
  const boletins = L => L.flatMap(p => (p.bms || []).map(b => ({ p, b, v: valBm(p, b), desde: dia(b.deAcordoEm || b.enviadoEm) || (b.comp ? fimMes(mes(b.comp)) : '') })));
  const saldo = p => Math.max(0, num(p.valor) - soma(p.bms || [], b => valBm(p, b)));

  /* ---------- EPI e ferramentas ---------- */
  const atual = e => !str(e.id).startsWith('hist_') && e.status !== 'cancelada', valEnt = e => num(e.custo) * (num(e.qtd) || 1), evitavel = e => e.motivo === 'mau_uso' || e.motivo === 'perda';
  const kitDe = (f, kits) => new Set(kits.filter(k => (!k.adicional && norm(f.funcao) && [k.funcao].concat(k.funcoesAlt || []).map(norm).includes(norm(f.funcao))) || (k.adicional && f[k.adicional])).flatMap(k => (k.epis || []).map(x => x.epiId)));
  /* kit de cada um: o que nunca recebeu e o que passou da data de troca. tem = a função dele tem kit cadastrado */
  function kitDia(P, kits, epis, ent) {
    const U = {}, N = {}, h = hoje(); epis.forEach(e => { N[e.id] = e.nome; }); ent.filter(atual).forEach(e => { const k = U[e.funcionarioId] = U[e.funcionarioId] || {}; if (!k[e.epiId] || str(k[e.epiId].data) < str(e.data)) k[e.epiId] = e; });
    return P.map(f => { const u = U[f.id] || {}, K = [...kitDe(f, kits)].filter(id => N[id]), nunca = K.filter(id => !u[id]).map(id => N[id]), venc = Object.values(u).filter(e => str(e.proximaTroca) && dia(e.proximaTroca) < h).map(e => str(e.epiNome)); return { f, tem: K.length > 0, nunca, venc, ok: !nunca.length && !venc.length }; });
  }
  const caSit = p => { if (p.semCA) return 'semca'; if (p.caSituacao && !/^V[ÁA]LIDO/i.test(str(p.caSituacao))) return 'vencido'; const v = dia(p.validadeCA); return !v ? 'sem' : v < hoje() ? 'vencido' : v <= mais(hoje(), 60) ? 'vence' : 'ok'; };
  const fora = caut => caut.filter(c => c.status === 'aberta').flatMap(c => (c.itens || []).filter(i => i && !i.devolvido && !i.devolvidoEm).map(i => ({ c, i, dias: c.previsaoDevolucao ? entre(c.previsaoDevolucao, hoje()) : 0 })));
  const perdas = caut => caut.flatMap(c => (c.itens || []).filter(i => i.devolvido && ['mau_uso', 'danificado', 'extraviado'].includes(i.estadoDevolucao)).map(i => ({ c, i, data: dia(i.devolvidaEm) })));

  /* ---------- frota: a mesma conta e o mesmo plano de preventivas da tela Frota (frota/manut.js) ---------- */
  const DESDE = '2026-12-01'; /* decisão da gestão: nota de posto só conta a partir desta data (frota/frota.js) */
  const daFrota = a => a.status === 'auto' || a.status === 'classificado', manOk = m => m.status !== 'pendente' && m.placa, gasto = a => num(a.valor) || num(a.valorComb);
  function rodado(ab, placa, M) { let ant = null, t = 0; ab.filter(a => daFrota(a) && a.placa === placa && num(a.km)).sort((a, b) => str(a.data).localeCompare(str(b.data)) || num(a.km) - num(b.km)).forEach(a => { if (ant && num(a.km) > ant && M.includes(mes(a.data))) t += num(a.km) - ant; ant = num(a.km); }); return t; }
  const PLANO = { pes: [['Óleo do motor', 15e3, 6], ['Filtro de óleo', 15e3, 6], ['Filtro de combustível', 15e3, 6], ['Filtro de ar', 3e4, 12], ['Filtro do Arla', 8e4, 24], ['Óleo do câmbio', 8e4, 24], ['Óleo do diferencial', 8e4, 24], ['Lubrificação (graxa)', 5e3, 1], ['Freios', 2e4, 6]], lev: [['Óleo do motor', 1e4, 12], ['Filtro de óleo', 1e4, 12], ['Filtro de ar', 2e4, 24], ['Filtro de combustível', 2e4, 24], ['Filtro de cabine', 15e3, 12], ['Correia', 6e4, 48], ['Freios', 2e4, 12]] };
  function preventivas(v, ab, man) {
    const L = man.filter(m => manOk(m) && m.placa === v.id), km = Math.max(0, ...ab.filter(a => a.placa === v.id).map(a => num(a.km)), ...L.map(m => num(m.km))), pl = Array.isArray(v.plano) && v.plano.length ? v.plano : PLANO[/Ônibus|Caminhão/.test(str(v.tipo)) || /Diesel/.test(str(v.combustivel)) ? 'pes' : 'lev'].map(x => ({ item: x[0], km: x[1], meses: x[2] }));
    return pl.map(x => { const u = L.filter(m => (m.itens || []).some(i => i.cat === x.item)).sort((a, b) => str(b.data).localeCompare(str(a.data)))[0]; if (!u) return { v, item: x.item, st: 'sem' }; const fk = num(x.km) && num(u.km) && km ? num(u.km) + num(x.km) - km : null, dt = new Date(dia(u.data) + 'T12:00:00Z'); dt.setUTCMonth(dt.getUTCMonth() + num(x.meses)); const fd = num(x.meses) ? entre(hoje(), dt.toISOString()) : null; return { v, item: x.item, ult: u, fk, fd, st: (fk != null && fk <= 0) || (fd != null && fd <= 0) ? 'venc' : 'ok' }; });
  }

  window.CONTAS = { DESDE, temMed, importado, ultMed, medicao, valBm, boletins, saldo, atual, valEnt, evitavel, kitDia, caSit, fora, perdas, daFrota, manOk, gasto, rodado, preventivas, str, num, norm, hoje, dia, mes, mais, entre, fimMes, ateMes, meses, soma, mediana, vinculo, quadro, ativoEm, ativos, entradas, saidas, turnover, casa, vaga, PRAZO_MOB, integrado, diasMob, experiencias, obrigatorios, apto, padroes, META, auditor, auditorias, naFolha, salario, encargos, beneficios, heH, heV, mudancas };
})();
