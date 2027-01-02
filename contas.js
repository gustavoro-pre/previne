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
  /* cada obrigatório de cada pessoa: ok, vence (60 dias), vencido ou nunca. Vale o certificado com a validade mais longa, interno ou de fora */
  function obrigatorios(P, tt, tr, ext) {
    const G = grupos(tt), h = hoje(), lim = mais(h, 60), R = {}; tr.concat(ext).forEach(r => { if (dia(r.inicio || r.termino) > h) return; (R[r.funcionarioId] = R[r.funcionarioId] || []).push(r); });
    return P.flatMap(f => G.filter(g => obriga(g, f)).map(g => { const ids = g.tipos.map(t => t.id), L = (R[f.id] || []).filter(r => ids.includes(r.tipoId) || (r.norma && chave(r) === g.k)), v = L.length ? (L.some(r => !r.validade) ? '9999' : L.map(r => dia(r.validade)).sort().pop()) : '';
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

  window.CONTAS = { str, num, norm, hoje, dia, mes, mais, entre, fimMes, ateMes, meses, soma, mediana, vinculo, quadro, ativoEm, ativos, entradas, saidas, turnover, casa, vaga, PRAZO_MOB, integrado, diasMob, experiencias, obrigatorios, apto, padroes, META, auditor, auditorias, naFolha, salario, encargos, beneficios, heH, heV, mudancas };
})();
