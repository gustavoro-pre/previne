/* Absenteísmo por mês, por hora e por dia. A mesma conta vale para Indicadores → Pessoas e para o Painel da direção.
   Dado: rh_ponto/_abs_AAAA, gravado pelo robô do RHiD (repositório privado). Leitura: só RH, gestão e gerente (tem atestado).
   Por hora = horas de falta e atestado ÷ horas previstas na escala. Por dia = dias de falta e atestado ÷ dias previstos.
   Cada pessoa-mês é uma lista, em dias e minutos, na ordem de C. Os campos que começam com r são o que os critérios retiram. */
(function () {
  'use strict';
  const C = ['pd', 'ph', 'fd', 'fh', 'ad', 'ah', 'rd', 'rh', 'rfd', 'rfh', 'rad', 'rah', 'aj'];
  const zero = () => Object.fromEntries(C.map(k => [k, 0]));
  async function ler(db, anos) {
    const L = await Promise.all(anos.map(a => db.doc('rh_ponto/_abs_' + a).get().then(d => d.exists ? d.data() : null).catch(() => null)));
    const D = L.filter(Boolean); if (!D.length) return null; const P = {};
    D.forEach(d => (d.p || []).forEach(x => { const o = P[x.k] = P[x.k] || Object.assign({}, x, { m: {}, rep: {} }); Object.entries(x.m || {}).forEach(([m, v]) => o.m[d.ano + '-' + m] = v); Object.entries(x.rep || {}).forEach(([m, v]) => o.rep[d.ano + '-' + m] = v); }));
    return { pessoas: Object.values(P), ate: D.map(d => d.ate).sort().pop(), em: D.map(d => String(d.em || '')).sort().pop() };
  }
  /* soma de uma lista de pessoas nos meses pedidos. com = 'm' (quadro) ou também 'rep' (pessoal de reparo) */
  function soma(L, meses, com) {
    const o = zero(); L.forEach(p => (com || ['m']).forEach(k => meses.forEach(m => { const v = (p[k] || {})[m]; if (v) C.forEach((c, i) => o[c] += v[i] || 0); }))); return o;
  }
  const q = (a, b) => b > 0 ? a / b * 100 : null;
  function taxas(o) {
    const pd = o.pd - o.rd, ph = o.ph - o.rh, fd = o.fd - o.rfd, fh = o.fh - o.rfh, ad = o.ad - o.rad, ah = o.ah - o.rah;
    return { pd, ph, fd, fh, ad, ah, dia: q(fd + ad, pd), hora: q(fh + ah, ph), diaF: q(fd, pd), diaA: q(ad, pd), horaF: q(fh, ph), horaA: q(ah, ph), diaT: q(o.fd + o.ad, o.pd), horaT: q(o.fh + o.ah, o.ph), ret: o.rfd };
  }
  const pct = v => v == null ? '—' : (Math.round(v * 10) / 10).toLocaleString('pt-BR', { minimumFractionDigits: 1 }) + '%';
  const horas = min => Math.round(min / 60).toLocaleString('pt-BR') + ' h';
  /* quem entra na conta: x vazio. Fora: 'gestao' (não bate ponto) e 'lista' (retirados pelo Gustavo) */
  const conta = p => !p.x;
  window.ABSENT = { ler, soma, taxas, pct, horas, conta };
})();
