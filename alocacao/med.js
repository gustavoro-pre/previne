/* Aba Medição (Alocação em OM): cruza o que foi MEDIDO (acompanhamento dos apontamentos do portalRDO)
   com o que foi TRABALHADO (roleta da ArcelorMittal e ponto do RHiD) e com o PREVISTO (alocação/OM fixa).
   Dados por funcionário e mês em med_mes/{AAAA-MM}_{PN}: dias.{DD}.rol | .pto | .med (cada importação só mexe na sua parte).
   Cor do dia: verde = medido >= trabalhado (com tolerância); laranja = medido a menor; vermelho = trabalhou e não foi medido;
   roxo = medido sem presença na roleta/ponto. Usa as variáveis globais do aloc.js (D, V, db, PODE, esc, $, toast, sheet, fechar…). */
"use strict";

/* ---------- núcleo (sem tela; também roda no Node para teste) ---------- */
const MEDC = (() => {
  const s = v => v == null ? '' : String(v);
  const nk = v => s(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  const z2 = n => String(n).padStart(2, '0');
  function decodificar(buf) {
    let t = new TextDecoder('utf-8').decode(buf);
    if (t.includes('�')) t = new TextDecoder('windows-1252').decode(buf);
    return t.replace(/^﻿/, '');
  }
  function csv(texto) {
    const l1 = texto.split(/\r?\n/, 1)[0] || '';
    const sep = [';', '\t', ','].map(c => [c, l1.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
    const out = []; let row = [], cel = '', q = false;
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (q) { if (c === '"') { if (texto[i + 1] === '"') { cel += '"'; i++; } else q = false; } else cel += c; continue; }
      if (c === '"') q = true; else if (c === sep) { row.push(cel); cel = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && texto[i + 1] === '\n') i++; row.push(cel); out.push(row); row = []; cel = ''; }
      else cel += c;
    }
    if (cel !== '' || row.length) { row.push(cel); out.push(row); }
    return out.filter(r => r.some(x => s(x).trim() !== ''));
  }
  function num(v) {
    if (typeof v === 'number') return v; let t = s(v).trim().replace(/[R$\s]/g, ''); if (!t) return 0;
    if (/,\d{1,3}$/.test(t) || (t.includes(',') && t.includes('.') && t.lastIndexOf(',') > t.lastIndexOf('.'))) t = t.replace(/\./g, '').replace(',', '.');
    else t = t.replace(/,/g, '');
    const n = parseFloat(t); return isFinite(n) ? n : 0;
  }
  function data(v) {
    if (v instanceof Date && !isNaN(v)) return v.getUTCFullYear() + '-' + z2(v.getUTCMonth() + 1) + '-' + z2(v.getUTCDate());
    if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 864e5)); return data(d); }
    const t = s(v).trim(); let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t); if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/.exec(t); if (m) { let y = +m[3]; if (y < 100) y += 2000; return y + '-' + z2(m[2]) + '-' + z2(m[1]); }
    return '';
  }
  function hora(v) { // minutos desde 00:00
    if (v instanceof Date && !isNaN(v)) return v.getUTCHours() * 60 + v.getUTCMinutes() + Math.round(v.getUTCSeconds() / 60);
    if (typeof v === 'number') return v < 1.0001 ? Math.round(v * 1440) : null;
    const m = /(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(s(v)); return m ? +m[1] * 60 + +m[2] + Math.round((+m[3] || 0) / 60) : null;
  }
  function duracaoH(v, emMinutos) { // "9:00", "540", 9.5 → horas
    if (v instanceof Date) return hora(v) / 60;
    const t = s(v).trim(); if (!t) return 0;
    const m = /^(-?\d+):(\d{2})/.exec(t); if (m) return (+m[1] * 60 + (m[1].startsWith('-') ? -1 : 1) * +m[2]) / 60;
    const n = num(t); return emMinutos ? n / 60 : n;
  }
  // acha a coluna pelo nome (lista de apelidos; o primeiro que bater)
  function col(cab, ...apelidos) {
    const H = cab.map(nk);
    for (const a of apelidos) { const A = nk(a); const i = H.findIndex(h => h === A); if (i >= 0) return i; }
    for (const a of apelidos) { const A = nk(a); const i = H.findIndex(h => h.startsWith(A) || (A.length > 3 && h.includes(A))); if (i >= 0) return i; }
    return -1;
  }
  function linhaCab(linhas, ...chaves) { // primeira linha que tem as colunas-chave
    for (let i = 0; i < Math.min(linhas.length, 30); i++) if (chaves.every(k => col(linhas[i].map(s), k) >= 0)) return i;
    return -1;
  }

  /* ---- roleta: jornadas (acessos permitidos; quebra quando passa de 6 h sem acesso) ---- */
  /* Saídas da usina no meio da jornada (saída → entrada seguinte): na saída do almoço (janela almIni–almFim) tolera tolAlm minutos;
     em qualquer outra saída tolera tolFora minutos. O que passar é guardado em desc (lista do RH); não muda as horas da medição. */
  function saidas(j, R) {
    let fora = 0, desc = 0, n = 0, usouAlm = false; const L = [];
    for (let i = 0; i + 1 < j.length; i++) {
      const a = j[i], b = j[i + 1]; if (a.dir !== 'S' || b.dir !== 'E') continue;
      const gap = b.t - a.t; if (gap <= 0) continue;
      const ini = a.h, fim = a.h + gap; const noAlm = !usouAlm && ini < R.almFim && fim > R.almIni;
      const tol = noAlm ? R.tolAlm : R.tolFora; if (noAlm) usouAlm = true;
      const ex = Math.max(0, gap - tol); fora += gap; desc += ex; n++;
      L.push({ s: fmt(a.h), e: fmt(b.h + (b.d !== a.d ? 1440 : 0)), min: gap, alm: noAlm || undefined, desc: ex || undefined });
    }
    return { fora, desc, n, L };
  }
  function roleta(linhas, almocoMin, R) {
    R = Object.assign({ almIni: 660, almFim: 840, tolAlm: 60, tolFora: 15 }, R || {});
    const hi = linhaCab(linhas, 'Cadastro', 'Data Acesso'); if (hi < 0) throw new Error('Não achei as colunas "Cadastro" e "Data Acesso" da roleta.');
    const cab = linhas[hi].map(s); const c = { pn: col(cab, 'Cadastro'), nome: col(cab, 'Nome'), data: col(cab, 'Data Acesso'), hora: col(cab, 'Hora Acesso'),
      dir: col(cab, 'Direcao', 'Direção'), loc: col(cab, 'Descricao'), tipo: col(cab, 'Descricao Tipo Acesso', 'Tipo Acesso') };
    // "Descrição" e "Descrição (Tipo Acesso)": separa as duas
    const H = cab.map(nk); c.tipo = H.findIndex(h => h.includes('TIPO ACESSO') && h.includes('DESCRICAO')); if (c.tipo < 0) c.tipo = H.findIndex(h => h.includes('TIPO ACESSO')); c.loc = H.findIndex(h => h === 'DESCRICAO');
    const P = {}; let neg = 0;
    for (const r of linhas.slice(hi + 1)) {
      const pn = s(r[c.pn]).replace(/\D/g, ''); const d = data(r[c.data]); const h = hora(r[c.hora]); if (!pn || !d || h == null) continue;
      const tipo = nk(r[c.tipo]); const p = P[pn] = P[pn] || { nome: s(r[c.nome]).trim(), ac: [], neg: {} };
      if (c.tipo >= 0 && tipo && !/^\d+$/.test(tipo) && tipo !== 'ACESSO PERMITIDO') { p.neg[d] = (p.neg[d] || 0) + 1; neg++; continue; }
      const loc = /\bBM\b/.test(nk(r[c.loc])) ? 'BM' : /\bRES\b|\bRS\b/.test(nk(r[c.loc])) ? 'RES' : '';
      p.ac.push({ t: Date.parse(d + 'T00:00:00Z') / 6e4 + h, d, h, dir: s(r[c.dir]).trim().toUpperCase().slice(0, 1), loc });
    }
    const out = {}; // pn -> { nome, dias: { 'AAAA-MM-DD': {e, s, h, loc, n, neg} } }
    for (const [pn, p] of Object.entries(P)) {
      p.ac.sort((a, b) => a.t - b.t); const J = []; let cur = null;
      for (const a of p.ac) { // nova jornada: mais de 16 h sem acesso, ou mais de 6 h depois de uma saída (ou de uma entrada seguida de outra entrada)
        const u = cur && cur[cur.length - 1]; const gap = u ? a.t - u.t : 1e9;
        if (!cur || gap > 960 || (gap > 360 && (u.dir === 'S' || (u.dir === 'E' && a.dir === 'E')))) { cur = []; J.push(cur); } cur.push(a); }
      const dias = {};
      for (const j of J) {
        const d = j[0].d; const span = j[j.length - 1].t - j[0].t; const so1 = j.length === 1;
        const sa = saidas(j, R);
        const liq = Math.max(0, span - (span >= 360 ? almocoMin : 0)); // a medição NÃO usa o desconto das saídas (sa.desc é só para o RH descontar do funcionário)
        const conta = {}; j.forEach(a => { if (a.loc) conta[a.loc] = (conta[a.loc] || 0) + 1; });
        const loc = Object.keys(conta).sort((a, b) => conta[b] - conta[a])[0] || '';
        const x = dias[d]; const fim = j[j.length - 1].h + (j[j.length - 1].d !== d ? 1440 : 0);
        const sx = sa.n ? { fora: sa.fora, desc: sa.desc, sai: sa.L } : {};
        if (x) { x.h = +(x.h + liq / 60).toFixed(2); x.s = fmt(fim); x.n += j.length; x.so1 = x.so1 && so1 ? true : undefined;
          if (sa.n) { x.fora = (x.fora || 0) + sa.fora; x.desc = (x.desc || 0) + sa.desc; x.sai = (x.sai || []).concat(sa.L); } }
        else dias[d] = Object.assign({ e: fmt(j[0].h), s: so1 ? '' : fmt(fim), h: +(liq / 60).toFixed(2), loc, n: j.length, so1: so1 || undefined }, sx);
      }
      Object.entries(p.neg).forEach(([d, n]) => { (dias[d] = dias[d] || { e: '', s: '', h: 0, loc: '', n: 0 }).neg = n; });
      out[pn] = { nome: p.nome, dias };
    }
    return { pessoas: out, neg, colunas: c };
  }
  const fmt = m => { m = ((m % 1440) + 1440) % 1440; return z2(Math.floor(m / 60)) + ':' + z2(m % 60); };

  /* ---- medição: acompanhamento dos apontamentos (portalRDO) ---- */
  function medicao(linhas) {
    const hi = linhaCab(linhas, 'Status'); if (hi < 0) throw new Error('Não achei a coluna "Status" do acompanhamento.');
    const cab = linhas[hi].map(s); const H = cab.map(nk);
    const c = { pn: col(cab, 'PN', 'N Pessoal', 'Nº Pessoal', 'Matricula', 'Cadastro'), nome: col(cab, 'Nome', 'Nome do Funcionario', 'Empregado', 'Colaborador'),
      data: col(cab, 'Data', 'Data Apontamento', 'Data do Apontamento'), om: col(cab, 'N Documento', 'Nº Documento', 'N° Documento', 'OM', 'Ordem'),
      trab: col(cab, 'Trab Total', 'Trab.Total', 'Horas', 'Quantidade'), ini: col(cab, 'Hora Inicio', 'Hora Início', 'Inicio'), fim: col(cab, 'Hora Fim', 'Fim', 'Hora Termino'),
      st: col(cab, 'Status'), val: col(cab, 'Total $', 'Total R$', 'Valor Total', 'Valor', 'Total'), contrato: col(cab, 'Contrato'), esp: col(cab, 'Especialidade'),
      he1: col(cab, 'HE1'), he2: col(cab, 'HE2'), he3: col(cab, 'HE3'), adn: col(cab, 'ADN'),
      restr: col(cab, 'Restricao', 'Restrição'), just: col(cab, 'Justificativa da Restricao', 'Justificativa da Restrição', 'Justificativa') };
    if (c.pn < 0 || c.data < 0) throw new Error('Não achei as colunas de PN/matrícula e data no acompanhamento.');
    const trabMin = c.trab >= 0 && /TRAB/.test(H[c.trab]);
    const out = {}; let n = 0, ignor = 0; const vistos = new Set();
    for (const r of linhas.slice(hi + 1)) {
      const pn = s(r[c.pn]).replace(/\D/g, ''); const d = data(r[c.data]); if (!pn || !d) { ignor++; continue; }
      const chave = r.map(s).join('|'); if (vistos.has(chave)) { ignor++; continue; } vistos.add(chave); // linha repetida (os dois arquivos)
      let h = c.trab >= 0 ? duracaoH(r[c.trab], trabMin) : 0;
      if (!h && c.ini >= 0 && c.fim >= 0) { const a = hora(r[c.ini]), b = hora(r[c.fim]); if (a != null && b != null) h = ((b - a + 1440) % 1440) / 60; }
      const st = s(r[c.st]).trim() || '—'; const rep = /REPROV/.test(nk(st)); const om = s(r[c.om]).trim(); const v = c.val >= 0 ? num(r[c.val]) : 0;
      const p = out[pn] = out[pn] || { nome: s(r[c.nome]).trim(), esp: c.esp >= 0 ? s(r[c.esp]).trim() : '', dias: {} };
      const x = p.dias[d] = p.dias[d] || { h: 0, hRep: 0, n: 0, nRep: 0, val: 0, valRep: 0, oms: {}, st: {} };
      x.st[st] = (x.st[st] || 0) + 1;
      // abono: a restrição (ou a justificativa) fala em ABONO ou LIBERALIDADE DO CLIENTE
      const rj = nk((c.restr >= 0 ? s(r[c.restr]) : '') + ' ' + (c.just >= 0 ? s(r[c.just]) : ''));
      if (/ABONO|ABANO|LIBERALIDADE/.test(rj)) { x.abono = true; const t = (c.restr >= 0 ? s(r[c.restr]).trim() : '').slice(0, 80); if (t && t !== '-') x.abonoTxt = t; }
      if (rep) { x.hRep += h; x.nRep++; x.valRep += v; } else { x.h += h; x.n++; x.val += v; if (om) x.oms[om] = +((x.oms[om] || 0) + h).toFixed(2);
        // horas extras (HE1/HE2/HE3) e adicional noturno (ADN): no detalhe vêm em minutos; com vírgula, em horas
        ['he1', 'he2', 'he3', 'adn'].forEach(k => { if (c[k] < 0) return; const raw = s(r[c[k]]).trim(); if (!raw || /^0([.,]0+)?$/.test(raw)) return;
          const hh = duracaoH(raw, !/[.,:]/.test(raw)); if (hh > 0) x[k] = +((x[k] || 0) + hh).toFixed(2); }); }
      n++;
    }
    Object.values(out).forEach(p => Object.values(p.dias).forEach(x => ['h', 'hRep', 'val', 'valRep'].forEach(k => x[k] = +x[k].toFixed(2))));
    return { pessoas: out, linhas: n, ignoradas: ignor, colunas: c, trabMin };
  }

  /* ---- ponto (RHiD): relatório com uma linha por dia (batidas ou horas trabalhadas) ---- */
  function ponto(linhas, almocoMin) {
    const hi = linhaCab(linhas, 'Data'); if (hi < 0) throw new Error('Não achei a coluna "Data" no relatório do ponto.');
    const cab = linhas[hi].map(s); const H = cab.map(nk);
    const c = { nome: col(cab, 'Nome', 'Funcionario', 'Colaborador'), cpf: col(cab, 'CPF'), mat: col(cab, 'Matricula', 'Matrícula', 'Codigo', 'PIS'), data: col(cab, 'Data', 'Dia'),
      trab: col(cab, 'Horas Trabalhadas', 'Trabalhadas', 'Hrs Trab', 'Total Trabalhado', 'Trabalhado', 'Total'), marc: col(cab, 'Marcacoes', 'Marcações', 'Batidas') };
    const batCols = H.map((h, i) => /^(ENT|SAI|ENTRADA|SAIDA|E\d|S\d)\b/.test(h) ? i : -1).filter(i => i >= 0);
    const out = []; let nome = '', cpf = '', mat = '';
    for (const r of linhas.slice(hi + 1)) {
      if (c.nome >= 0 && s(r[c.nome]).trim()) nome = s(r[c.nome]).trim();
      if (c.cpf >= 0 && s(r[c.cpf]).trim()) cpf = s(r[c.cpf]).replace(/\D/g, '');
      if (c.mat >= 0 && s(r[c.mat]).trim()) mat = s(r[c.mat]).trim();
      const d = data(r[c.data]); if (!d) continue;
      let bat = [];
      if (c.marc >= 0) bat = (s(r[c.marc]).match(/\d{1,2}:\d{2}/g) || []).map(hora);
      else if (batCols.length) bat = batCols.map(i => hora(r[i])).filter(x => x != null);
      let h = c.trab >= 0 ? duracaoH(r[c.trab], false) : 0;
      if (!h && bat.length >= 2) {
        if (bat.length % 2 === 0 && bat.length >= 4) { for (let i = 0; i < bat.length; i += 2) h += ((bat[i + 1] - bat[i] + 1440) % 1440) / 60; }
        else { const span = (bat[bat.length - 1] - bat[0] + 1440) % 1440; h = Math.max(0, span - (span >= 360 ? almocoMin : 0)) / 60; }
      }
      if (!h && !bat.length) continue;
      out.push({ nome, cpf, mat, d, h: +h.toFixed(2), e: bat.length ? fmt(bat[0]) : '', s: bat.length > 1 ? fmt(bat[bat.length - 1]) : '' });
    }
    return { linhas: out, colunas: c };
  }

  /* ---- situação do dia ---- */
  function situacao(x, tolMin) {
    x = x || {}; const trab = x.rol && x.rol.h ? x.rol.h : (x.pto && x.pto.h ? x.pto.h : 0);
    const pres = !!((x.rol && (x.rol.h || x.rol.e)) || (x.pto && x.pto.h));
    const med = x.med ? x.med.h || 0 : 0;
    let st = '';
    if (pres) st = med <= 0 ? 'nao' : (med + tolMin / 60 >= trab ? 'ok' : 'menor');
    else if (med > 0) st = 'sempres';
    return { st, trab, med, falta: pres ? Math.max(0, +(trab - med).toFixed(2)) : 0, pres };
  }
  return { decodificar, csv, num, data, hora, duracaoH, col, roleta, medicao, ponto, situacao, nk };
})();
if (typeof module !== 'undefined') module.exports = MEDC;

/* ---------- tela ---------- */
if (typeof window !== 'undefined') (() => {
  const M = { mes: (new Date().toISOString().slice(0, 7)), docs: null, carregando: false, sub: 'mapa', loc: '', grupo: '', busca: '', cfg: { tolMin: 30, almocoMin: 60, almIni: '11:00', almFim: '14:00', tolAlm: 60, tolFora: 15 }, mapa: {}, lista: {}, listaInfo: null, area: '' };
  window.MED = M;
  const SUBS = { mapa: 'Mapa do mês', func: 'Por funcionário', om: 'Por OM', local: 'Por local', faltam: 'Faltam lançar', rep: 'Reprovados', prev: 'Previsto × realizado', div: 'Medido × ponto × roleta', desc: 'Descontos (saídas da usina)', seq: 'Sequência de OMs', troca: 'Trocas de unidade', apt: 'Apontado × trabalhado', atr: 'Atrasos (crachá)' };
  const COR = { ok: '#2e9e5b', menor: '#f08c00', nao: '#d93025', sempres: '#7b3fbf' };
  const ROT = { ok: 'Medido', menor: 'Medido a menor', nao: 'Não medido', sempres: 'Medido sem presença' };
  const h2 = h => (Math.round((+h || 0) * 100) / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  const brl = v => (+v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '—';
  const diasMes = mes => { const [y, m] = mes.split('-').map(Number); return new Date(y, m, 0).getDate(); };
  const funcDoc = d => d.fid ? (D.func.find(f => f.id === d.fid) || null) : null;

  async function carregar() {
    if (M.carregando) return; M.carregando = true; render();
    try {
      const [q, c, mp, ls] = await Promise.all([db.collection('med_mes').where('mes', '==', M.mes).get(), db.doc('med_cfg/geral').get(), db.doc('med_cfg/pn').get(), db.doc('med_lista/' + M.mes).get().catch(() => null)]);
      db.doc('med_cfg/desc_rh').get().then(d => { M.segura = (d.exists && d.data()) || {}; if (M.sub === 'desc') render(); }).catch(() => {});
      M.lista = ls && ls.exists ? (ls.data().pessoas || {}) : {}; M.listaInfo = ls && ls.exists ? ls.data() : null;
      M.docs = q.docs.map(d => Object.assign({}, d.data(), { id: d.id }));
      if (c.exists) Object.assign(M.cfg, c.data()); M.mapa = mp.exists ? (mp.data().map || {}) : {};
      M.docs.forEach(d => { if (M.mapa[d.pn]) d.fid = M.mapa[d.pn]; });
      const ini = M.mes + '-01', fim = M.mes + '-' + String(diasMes(M.mes)).padStart(2, '0');
      try { await garantir(ini, fim); } catch (e) {}
    } catch (e) { toast('Não foi possível carregar a medição (permissão?).', 'bad'); M.docs = []; }
    M.carregando = false; render();
  }

  /* vínculo PN → funcionário do portal: mapa manual > matrícula > nome */
  function acharFunc(pn, nome) {
    if (M.mapa[pn]) return M.mapa[pn];
    let f = D.func.find(x => String(x.pn || x.matriculaAM || '').replace(/\D/g, '') === pn || String(x.matCliente || '').replace(/\D/g, '') === pn || String(x.matricula || '').replace(/\D/g, '') === pn);
    if (!f && nome) { const n = MEDC.nk(nome); const c = D.func.filter(x => MEDC.nk(x.nome) === n); if (c.length === 1) f = c[0]; }
    return f ? f.id : '';
  }

  /* ---------- linhas calculadas ---------- */
  function linhas() {
    const L = []; const nd = diasMes(M.mes); const tol = +M.cfg.tolMin || 0;
    const docs = (M.docs || []).slice(); const tem = new Set(docs.map(d => d.pn));
    // quem está na lista do mês (contrato fixo de HH) e não teve roleta/ponto/medição também aparece (tudo "sem presença")
    Object.entries(M.lista || {}).forEach(([pn, l]) => { if (!tem.has(pn) && !/DEMITID|DESLIG/i.test(l.status || '')) docs.push({ pn, nome: l.nome, dias: {}, fid: M.mapa[pn] || acharFunc(pn, l.nome), soLista: true }); });
    for (const d of docs) {
      const li = (M.lista || {})[d.pn] || null;
      if (M.grupo === 'lista' && !li) continue;
      if (M.area && (!li || MEDC.nk(li.area) !== MEDC.nk(M.area))) continue;
      const f = funcDoc(d); const nome = f ? f.nome : d.nome;
      if (M.grupo === 'med' && !Object.values(d.dias || {}).some(x => x && x.med)) continue;
      if (M.grupo === 'fixa' && !(d.fid && fixaAtual(d.fid))) continue;
      if (M.busca && !MEDC.nk(nome).includes(MEDC.nk(M.busca)) && !String(d.pn).includes(M.busca)) continue;
      const dias = [];
      for (let i = 1; i <= nd; i++) {
        const dd = String(i).padStart(2, '0'); const x = (d.dias || {})[dd]; const data = M.mes + '-' + dd;
        const s = MEDC.situacao(x, tol); const loc = x && x.rol ? x.rol.loc || '' : '';
        const prev = d.fid ? diaDe(d.fid, data).filter(a => a.omNumero) : [];
        const omD = Object.keys(((x || {}).med || {}).oms || {})[0] || (prev[0] || {}).omNumero || '';
        dias.push(Object.assign({ dd, data, x: x || {}, loc, prev, omD }, s));
      }
      const locR = (() => { const c = {}; dias.forEach(z => { if (z.loc) c[z.loc] = (c[z.loc] || 0) + 1; }); return Object.keys(c).sort((a, b) => c[b] - c[a])[0] || ''; })();
      const locL = li ? (/RESEND/i.test(li.unidade || '') ? 'RES' : /BARRA/i.test(li.unidade || '') ? 'BM' : '') : '';
      const locP = locL || locR;
      if (M.loc && locP !== M.loc) continue;
      if (li && li.om) dias.forEach(z => { if (!z.prev.length) z.prevLista = li.om; if (!z.omD) z.omD = li.om; });
      const locTxt = t => /RESEND|\bRES\b|\bRS\b/i.test(t || '') ? 'RES' : /BARRA|\bBM\b/i.test(t || '') ? 'BM' : '';
      dias.forEach(z => { z.locPrev = locTxt((z.prev[0] || {}).local) || locTxt(((omByNum((z.prev[0] || {}).omNumero) || {}).local)) || locP; z.locVer = z.loc || z.locPrev; z.fora = !!(z.locVer && locP && z.locVer !== locP); });
      L.push({ d, f, nome, pn: d.pn, dias, loc: locP, locRol: locR, li, fora: dias.filter(z => z.fora).length });
    }
    return L.sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
  }
  function resumo(L) {
    const r = { func: L.length, dt: 0, ok: 0, menor: 0, nao: 0, sempres: 0, ht: 0, hm: 0, falta: 0, nRep: 0, hRep: 0, vRep: 0, val: 0 };
    L.forEach(p => p.dias.forEach(z => {
      if (z.pres) { r.dt++; r.ht += z.trab; r.falta += z.falta; }
      if (z.st) r[z.st]++; r.hm += z.med;
      const m = z.x.med; if (m) { r.nRep += m.nRep || 0; r.hRep += m.hRep || 0; r.vRep += m.valRep || 0; r.val += m.val || 0; }
    }));
    return r;
  }
  const omPrincipal = p => { const c = {}; p.dias.forEach(z => Object.entries((z.x.med || {}).oms || {}).forEach(([o, h]) => c[o] = (c[o] || 0) + h)); return Object.keys(c).sort((a, b) => c[b] - c[a])[0] || ''; };

  /* ---------- tela principal ---------- */
  function render() {
    const B = $('#body'); if (!B) return;
    if (M.docs === null && !M.carregando) { carregar(); }
    const L = M.docs ? linhas() : []; const r = resumo(L);
    /* base dos números: a mesma soma do resumo(), por pessoa */
    const mB = (c, f, fmt, dd) => [c, L.map(p => { let v = 0; const ds = []; p.dias.forEach(z => { const x = f(z); if (x) { v += x; ds.push(z.dd); } }); return { p, v, ds }; }).filter(x => x.v).sort((a, b) => b.v - a.v || a.p.nome.localeCompare(b.p.nome, 'pt')).map(({ p, v, ds }) => kpiAbre.p({ id: p.f && p.f.id, nome: p.nome }, fmt ? fmt(v) : kpiAbre.s(v, 'dia', 'dias'), dd ? 'Dias ' + ds.join(', ') : 'PN ' + p.pn))], hB = v => h2(v) + ' h';
    const imp = PODE ? `<div class="row" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
      <button class="btn sm primary" data-medimp="med">Importar medição (portalRDO)</button>
      <button class="btn sm ghost" data-medimp="rol">Importar roleta</button>
      <button class="btn sm ghost" data-medimp="pto">Importar ponto (RHiD)</button>
      <button class="btn sm ghost" data-medimp="lista">Importar lista de funcionários (local e OM)</button>
      <button class="btn sm ghost" data-medcfg>Tolerância: ${M.cfg.tolMin} min · almoço ${M.cfg.almocoMin} min · saídas ${M.cfg.tolAlm}/${M.cfg.tolFora} min</button></div>` : '';
    B.innerHTML = `<div class="card"><div class="ct">Medição × presença</div>
      <p class="cs">Compara o que foi medido no portalRDO com a roleta, o ponto e a alocação prevista. Importe os arquivos do mês e veja dia a dia.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <input type="month" id="med-mes" value="${esc(M.mes)}" style="padding:8px;border:1px solid #cfd4dc;border-radius:8px">
        <select id="med-loc" style="padding:8px;border:1px solid #cfd4dc;border-radius:8px"><option value="">Todos os locais</option><option value="RES" ${M.loc === 'RES' ? 'selected' : ''}>Resende</option><option value="BM" ${M.loc === 'BM' ? 'selected' : ''}>Barra Mansa</option></select>
        <select id="med-grupo" style="padding:8px;border:1px solid #cfd4dc;border-radius:8px"><option value="">Todos da roleta/ponto</option><option value="med" ${M.grupo === 'med' ? 'selected' : ''}>Só quem teve medição no mês</option><option value="lista" ${M.grupo === 'lista' ? 'selected' : ''}>Só quem está na lista do mês</option><option value="fixa" ${M.grupo === 'fixa' ? 'selected' : ''}>Só quem tem OM fixa (contrato HH)</option></select>
        ${(() => { const A = [...new Set(Object.values(M.lista || {}).map(l => l.area).filter(Boolean))].sort(); return A.length ? `<select id="med-area" style="padding:8px;border:1px solid #cfd4dc;border-radius:8px"><option value="">Todas as áreas</option>${A.map(a => `<option ${M.area === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>` : ''; })()}
        <input id="med-busca" placeholder="Buscar funcionário ou PN" value="${esc(M.busca)}" style="flex:1;min-width:160px;padding:8px;border:1px solid #cfd4dc;border-radius:8px">
      </div>${M.listaInfo ? `<p class="cs" style="margin:6px 0 0">Lista de funcionários de ${esc(M.mes)}: ${Object.keys(M.lista).length} pessoas (${esc(M.listaInfo.arquivo || '')}, ${fmtD(String(M.listaInfo.em || '').slice(0, 10))}). Local, área e OM prevista vêm dela.</p>` : PODE ? '<p class="cs" style="margin:6px 0 0">Sem lista de funcionários neste mês: o local vem da roleta. Importe a "LISTA DE FUNCIONÁRIOS – PREVINE" do mês (pasta MEDIÇÕES) para ter área, subárea, unidade e OM de cada um.</p>' : ''}${imp}
      <input type="file" id="med-file" multiple accept=".csv,.txt,.xlsx,.xls" hidden></div>
    ${M.carregando ? '<div class="card">Carregando…</div>' : !L.length ? `<div class="card"><p class="cs" style="margin:0">Nenhum dado de medição em ${esc(M.mes)}${M.busca || M.loc ? ' com esse filtro' : ''}. ${PODE ? 'Importe o acompanhamento do portalRDO e a roleta do mês.' : ''}</p></div>` : `
    <div class="kpis">
      ${kpiAbre(kpi('Funcionários', r.func), () => ['Pessoas deste mês e deste filtro.', L.map(p => kpiAbre.p({ id: p.f && p.f.id, nome: p.nome }, 'PN ' + p.pn, p.li ? kpiAbre.j(p.li.area, p.li.unidade) : ''))])}${kpiAbre(kpi('Dias trabalhados', r.dt), () => mB('Dias com presença na roleta ou no ponto.', z => z.pres ? 1 : 0))}
      ${kpiAbre(kpi('<span style="color:' + COR.ok + '">■</span> Medidos', r.ok), () => mB('Dias com o medido igual ao trabalhado, dentro da tolerância.', z => z.st === 'ok' ? 1 : 0, null, true))}${kpiAbre(kpi('<span style="color:' + COR.menor + '">■</span> A menor', r.menor), () => mB('Dias em que o medido ficou abaixo do trabalhado.', z => z.st === 'menor' ? 1 : 0, null, true))}
      ${kpiAbre(kpi('<span style="color:' + COR.nao + '">■</span> Não medidos', r.nao), () => mB('Dias trabalhados sem lançamento no Portal RDO.', z => z.st === 'nao' ? 1 : 0, null, true))}${kpiAbre(kpi('<span style="color:' + COR.sempres + '">■</span> Sem presença', r.sempres), () => mB('Dias medidos sem roleta e sem ponto.', z => z.st === 'sempres' ? 1 : 0, null, true))}
      ${kpiAbre(kpi('Horas trabalhadas', h2(r.ht)), () => mB('Horas da roleta; sem roleta, vale o ponto.', z => z.pres ? z.trab : 0, hB))}${kpiAbre(kpi('Horas medidas', h2(r.hm)), () => mB('Horas lançadas no Portal RDO.', z => z.med, hB))}${kpiAbre(kpi('% medido', pct(r.hm, r.ht)), () => [`${h2(r.hm)} h medidas ÷ ${h2(r.ht)} h trabalhadas. Quem tem menos medido vem primeiro.`, L.map(p => ({ p, a: p.dias.reduce((s, z) => s + z.med, 0), b: p.dias.reduce((s, z) => s + (z.pres ? z.trab : 0), 0) })).filter(x => x.b).sort((x, y) => x.a / x.b - y.a / y.b).map(x => kpiAbre.p({ id: x.p.f && x.p.f.id, nome: x.p.nome }, pct(x.a, x.b), `${h2(x.a)} de ${h2(x.b)} h`))])}
      ${kpiAbre(kpi('Horas a medir', h2(r.falta)), () => mB('Horas trabalhadas que faltam no Portal RDO.', z => z.pres ? z.falta : 0, hB, true))}${kpiAbre(kpi('Reprovados', r.nRep + ' · ' + h2(r.hRep) + ' h'), () => mB('Horas reprovadas no Portal RDO, por pessoa.', z => (z.x.med || {}).hRep || 0, hB, true))}${PODE ? kpiAbre(kpi('Valor medido', brl(r.val)), () => mB('Valor dos lançamentos no Portal RDO, por pessoa.', z => (z.x.med || {}).val || 0, brl)) : ''}
    </div>
    <div class="seg" id="med-sub" style="margin-top:12px">${Object.entries(SUBS).map(([k, t]) => `<button data-medsub="${k}" class="${M.sub === k ? 'on' : ''}">${t}</button>`).join('')}</div>
    <div class="card" style="overflow:auto">${({ mapa: vMapa, func: vFunc, om: vOm, local: vLocal, faltam: vFaltam, rep: vRep, prev: vPrev, div: vDiv, desc: vDesc, seq: vSeq, troca: vTroca, apt: vApt, atr: vAtr })[M.sub](L)}</div>`}`;
  }
  M.render = render;

  /* tabela genérica + exportação */
  let ULT = null;
  function tab(titulo, cols, rows, opt) {
    ULT = { titulo, cols, rows };
    const head = cols.map(c => `<th style="text-align:${c.tipo && c.tipo !== 'txt' ? 'right' : 'left'};padding:6px 8px;border-bottom:2px solid var(--line);white-space:nowrap">${esc(c.t)}</th>`).join('');
    const body = rows.length ? rows.map(r => `<tr>${r.map((v, i) => { const c = cols[i]; const t = c.tipo || 'txt';
      const sh = t === 'h' ? h2(v) : t === 'brl' ? brl(v) : t === 'pct' ? (v == null ? '—' : Math.round(v * 100) + '%') : t === 'data' ? fmtD(v) : esc(v);
      return `<td style="text-align:${t === 'txt' || t === 'data' ? 'left' : 'right'};padding:5px 8px;border-bottom:1px solid var(--line)">${(opt && opt.html && opt.html[i]) ? opt.html[i](v, r) : sh}</td>`; }).join('')}</tr>`).join('')
      : `<tr><td colspan="${cols.length}" style="padding:10px;color:var(--muted)">Nada a mostrar.</td></tr>`;
    return `<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><b style="flex:1">${esc(titulo)}</b><button class="btn sm ghost" data-medexp>Exportar</button></div>
      <table class="tb" style="font-size:13px">${'<thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody>'}</table>`;
  }
  const filtroTxt = () => `Mês ${M.mes}${M.loc ? ' · ' + (M.loc === 'RES' ? 'Resende' : 'Barra Mansa') : ''}${M.busca ? ' · busca: ' + M.busca : ''}`;

  const LOCN = { BM: 'Barra Mansa', RES: 'Resende' };

  /* ---------- relatórios de período (vários meses): sequência de OMs e trocas de unidade ---------- */
  const mesesEntre = (a, b) => { const out = []; let [y, m] = a.split('-').map(Number); const [yb, mb] = b.split('-').map(Number); while (y < yb || (y === yb && m <= mb)) { out.push(y + '-' + String(m).padStart(2, '0')); if (++m > 12) { m = 1; y++; } if (out.length > 24) break; } return out; };
  const mesMenos = (mes, n) => { let [y, m] = mes.split('-').map(Number); m -= n; while (m < 1) { m += 12; y--; } return y + '-' + String(m).padStart(2, '0'); };
  M.cacheMes = M.cacheMes || {};
  function periodo() { if (!M.de) M.de = mesMenos(M.mes, 5); if (!M.ate) M.ate = M.mes; if (M.de > M.ate) M.de = M.ate; return mesesEntre(M.de, M.ate); }
  async function carregarPer() {
    const ms = periodo().filter(m => !M.cacheMes[m]); if (!ms.length || M.carPer) return; M.carPer = true;
    try { for (const m of ms) { const q = await db.collection('med_mes').where('mes', '==', m).get(); M.cacheMes[m] = q.docs.map(d => d.data()); } } catch (e) { toast('Não foi possível carregar o período.', 'bad'); }
    M.carPer = false; render();
  }
  /* pessoas do período: pn -> { nome, pn, dias: [{d, rol, med}] } (com o filtro de busca e local) */
  function pessoasPer() {
    const ms = periodo(); if (ms.some(m => !M.cacheMes[m])) return null;
    const P = {}; const b = MEDC.nk(M.busca || '');
    ms.forEach(m => M.cacheMes[m].forEach(x => { const p = P[x.pn] = P[x.pn] || { pn: x.pn, nome: x.nome || '', dias: [] }; if (!p.nome && x.nome) p.nome = x.nome;
      Object.entries(x.dias || {}).forEach(([dd, d]) => { if (d && (d.rol || d.med)) p.dias.push({ d: m + '-' + dd, rol: d.rol, med: d.med }); }); }));
    return Object.values(P).filter(p => !b || MEDC.nk(p.nome).includes(b) || String(p.pn).includes(M.busca)).map(p => { p.dias.sort((a, c) => a.d.localeCompare(c.d)); return p; })
      .sort((a, c) => String(a.nome).localeCompare(String(c.nome), 'pt'));
  }
  const barraPer = () => `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px"><span class="cs">Período:</span>
    <input type="month" id="per-de" value="${esc(M.de)}" style="padding:6px;border:1px solid #cfd4dc;border-radius:8px"> a <input type="month" id="per-ate" value="${esc(M.ate)}" style="padding:6px;border:1px solid #cfd4dc;border-radius:8px">
    <span class="cs">(a busca por nome/PN acima também filtra)</span></div>`;
  const ligaPer = () => setTimeout(() => { const a = document.getElementById('per-de'), z = document.getElementById('per-ate');
    if (a) a.onchange = () => { M.de = a.value; render(); }; if (z) z.onchange = () => { M.ate = z.value; render(); }; }, 0);
  const omPrinc = med => { const e = Object.entries((med && med.oms) || {}); return e.length ? e.sort((a, b) => b[1] - a[1])[0][0] : ''; };

  /* Sequência de OMs: por funcionário, em ordem, cada OM em que foi lançado (OM principal do dia = a de mais horas), com início, fim, dias e horas */
  function vSeq() {
    periodo(); const P = pessoasPer(); ligaPer();
    if (!P) { carregarPer(); ULT = null; return barraPer() + '<p class="cs">Carregando os meses do período…</p>'; }
    const rows = [];
    P.forEach(p => { let seg = null, n = 0; const fecha = () => { if (seg) rows.push([p.nome, p.pn, ++n, seg.om, seg.ini, seg.fim, seg.dias, +seg.h.toFixed(2), seg.outras.size ? [...seg.outras].slice(0, 6).join(', ') : '']); };
      p.dias.forEach(x => { const om = omPrinc(x.med); if (!om) return; const h = +x.med.h || 0;
        if (!seg || seg.om !== om) { fecha(); seg = { om, ini: x.d, fim: x.d, dias: 0, h: 0, outras: new Set() }; }
        seg.fim = x.d; seg.dias++; seg.h += h; Object.keys(x.med.oms || {}).forEach(o => { if (o !== om) seg.outras.add(o); }); });
      fecha(); });
    return barraPer() + `<p class="cs" style="margin:0 0 8px">Cada linha é um trecho seguido em que a OM principal do dia (a de mais horas lançadas) foi a mesma. Quando a OM muda, começa um novo trecho. Dias sem lançamento não quebram o trecho. "Outras OMs" são lançamentos menores nos mesmos dias.</p>`
      + tab(`Sequência de OMs por funcionário · ${M.de} a ${M.ate}`, [{ t: 'Funcionário' }, { t: 'PN' }, { t: '#', tipo: 'n' }, { t: 'OM' }, { t: 'Início', tipo: 'data' }, { t: 'Fim', tipo: 'data' }, { t: 'Dias', tipo: 'n' }, { t: 'Horas', tipo: 'h' }, { t: 'Outras OMs no trecho' }], rows);
  }

  /* Trocas de unidade: quem fica a maior parte dos dias numa unidade (base) e vai poucos dias para a outra; diz se esses dias foram apontados
     (indício de preventiva ou reparo geral na outra unidade) */
  function vTroca() {
    periodo(); const P = pessoasPer(); ligaPer();
    if (!P) { carregarPer(); ULT = null; return barraPer() + '<p class="cs">Carregando os meses do período…</p>'; }
    const MAXD = +(M.trocaMax || 10); const rows = []; let semAp = 0;
    P.forEach(p => { const R = p.dias.filter(x => x.rol && x.rol.loc && !x.rol.so1); if (R.length < 10) return;
      const c = {}; R.forEach(x => c[x.rol.loc] = (c[x.rol.loc] || 0) + 1); const base = Object.entries(c).sort((a, b) => b[1] - a[1])[0][0];
      if (c[base] / R.length < 0.6) return; // sem base clara
      let ep = null; const fecha = () => { if (ep && ep.dias <= MAXD) { const sit = ep.ap === 0 ? 'Sem apontamento' : ep.ap < ep.dias ? 'Apontado em parte' : 'Apontado';
        if (ep.ap < ep.dias) semAp++; rows.push([p.nome, p.pn, LOCN[base] || base, LOCN[ep.loc] || ep.loc, ep.ini, ep.fim, ep.dias, ep.ap, +ep.hr.toFixed(2), +ep.hm.toFixed(2), [...ep.oms].slice(0, 6).join(', '), sit]); } ep = null; };
      R.forEach(x => { if (x.rol.loc === base) { fecha(); return; }
        if (!ep) ep = { loc: x.rol.loc, ini: x.d, fim: x.d, dias: 0, ap: 0, hr: 0, hm: 0, oms: new Set() };
        ep.fim = x.d; ep.dias++; ep.hr += +x.rol.h || 0; const hm = x.med ? +x.med.h || 0 : 0; if (hm > 0) { ep.ap++; ep.hm += hm; Object.keys(x.med.oms || {}).forEach(o => ep.oms.add(o)); } });
      fecha(); });
    rows.sort((a, b) => String(b[4]).localeCompare(String(a[4])));
    return barraPer() + `<p class="cs" style="margin:0 0 8px">Base = unidade onde a pessoa passou pelo menos 60% dos dias de roleta no período. Lista as idas para a outra unidade de até
      <input type="number" id="troca-max" value="${MAXD}" min="1" max="60" style="width:56px;padding:4px;border:1px solid #cfd4dc;border-radius:6px"> dias seguidos de roleta, e se esses dias tiveram apontamento no portalRDO.
      <b>${semAp}</b> ida(s) sem apontamento completo: candidatas a preventiva ou reparo geral não lançado.</p>`
      + tab(`Trocas de unidade · ${M.de} a ${M.ate}`, [{ t: 'Funcionário' }, { t: 'PN' }, { t: 'Base' }, { t: 'Foi para' }, { t: 'Início', tipo: 'data' }, { t: 'Fim', tipo: 'data' }, { t: 'Dias', tipo: 'n' }, { t: 'Dias apontados', tipo: 'n' }, { t: 'Horas roleta', tipo: 'h' }, { t: 'Horas apontadas', tipo: 'h' }, { t: 'OMs apontadas' }, { t: 'Situação' }], rows,
        { html: { 11: v => `<b style="color:${v === 'Apontado' ? '#2e9e5b' : v === 'Sem apontamento' ? '#d93025' : '#f08c00'}">${esc(v)}</b>` } });
  }
  /* Apontado × trabalhado: para cada funcionário, os dias em que entrou na usina (roleta) foram apontados no portalRDO?
     Abono (restrição "ABONO…" ou "LIBERALIDADE DO CLIENTE") conta como apontado, mas aparece separado. */
  const dm = d => d.slice(8, 10) + '/' + d.slice(5, 7);
  function vApt() {
    periodo(); const P = pessoasPer(); ligaPer();
    if (!P) { carregarPer(); ULT = null; return barraPer() + '<p class="cs">Carregando os meses do período…</p>'; }
    const rows = []; let det = null;
    P.forEach(p => {
      const trab = p.dias.filter(x => x.rol && !x.rol.so1 && (+x.rol.h || 0) >= 1 && (!M.loc || x.rol.loc === M.loc));
      const apontSemRol = p.dias.filter(x => x.med && (+x.med.h > 0) && !(x.rol && !x.rol.so1)).length;
      if (!trab.length) return;
      const ap = trab.filter(x => x.med && (+x.med.h > 0 || x.med.abono)), ab = trab.filter(x => x.med && x.med.abono), sem = trab.filter(x => !(x.med && (+x.med.h > 0 || x.med.abono)));
      const stN = k => k.replace(/^Apontamento /, '').replace(/^Apontado /, '').replace(/Restrição/, 'restr.').replace(/Pendente Aprovação/, 'pendente');
      const fora = m => Object.keys((m && m.st) || {}).filter(k => k && k !== '—' && !/ENVIADO SAP/i.test(k));
      const rep = p.dias.filter(x => x.med && x.med.nRep), naoSap = p.dias.filter(x => x.med && fora(x.med).length);
      const c = {}; trab.forEach(x => c[x.rol.loc] = (c[x.rol.loc] || 0) + 1); const base = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
      rows.push([p.nome, p.pn, base ? (LOCN[base[0]] || base[0]) : '—', trab.length, ap.length, ab.length, sem.length, trab.length ? ap.length / trab.length : null, !ap.length ? 'Nunca apontado' : sem.length ? 'Não' : 'Sim',
        sem.map(x => dm(x.d)).join(', '), ab.map(x => dm(x.d)).join(', '), apontSemRol,
        rep.length, rep.map(x => dm(x.d)).join(', '), naoSap.length, naoSap.map(x => dm(x.d) + ' ' + fora(x.med).map(stN).join('/')).join(', ')]);
      if (P.length === 1) det = p;
    });
    rows.sort((a, b) => (a[8] === b[8] ? 0 : a[8] === 'Não' ? -1 : 1) || b[6] - a[6]);
    const nao = rows.filter(r => r[8] === 'Não').length, nunca = rows.filter(r => r[8] === 'Nunca apontado').length;
    let html = barraPer() + `<p class="cs" style="margin:0 0 8px">Dia trabalhado = dia com entrada e saída na roleta (1 h ou mais)${M.loc ? ' em ' + LOCN[M.loc] : ''}. Apontado = teve horas no portalRDO (fora reprovadas) ou abono. Abono = restrição "ABONO…" ou "LIBERALIDADE DO CLIENTE". As últimas colunas mostram os dias com lançamento reprovado e os dias com status diferente de "BM Enviado SAP" (aprovado, consolidado, apontado com/sem restrição, pendente…).
      <b>${rows.length - nao - nunca}</b> funcionário(s) com todos os dias apontados, <b style="color:#d93025">${nao}</b> com dias sem apontamento e ${nunca} nunca apontado(s) no período (em geral equipe indireta: escritório, TST, engenharia). Busque um nome para ver o dia a dia.</p>`
      + tab(`Apontado × trabalhado · ${M.de} a ${M.ate}`, [{ t: 'Funcionário' }, { t: 'PN' }, { t: 'Base' }, { t: 'Dias trabalhados', tipo: 'n' }, { t: 'Dias apontados', tipo: 'n' }, { t: 'Dias com abono', tipo: 'n' }, { t: 'Dias sem apontamento', tipo: 'n' }, { t: '% apontado', tipo: 'pct' }, { t: 'Todos apontados?' }, { t: 'Dias sem apontamento (datas)' }, { t: 'Dias de abono (datas)' }, { t: 'Apontado sem roleta', tipo: 'n' }, { t: 'Dias com reprovação', tipo: 'n' }, { t: 'Datas reprovadas' }, { t: 'Dias não enviados ao SAP', tipo: 'n' }, { t: 'Datas e status (≠ BM Enviado SAP)' }], rows,
        { html: { 8: v => `<b style="color:${v === 'Sim' ? '#2e9e5b' : v === 'Não' ? '#d93025' : '#888'}">${esc(v)}</b>` } });
    if (det) {
      const dr = det.dias.filter(x => x.rol || x.med).map(x => { const m = x.med || {}, r = x.rol || {}; const trab = r && !r.so1 && (+r.h || 0) >= 1;
        const sit = trab ? ((+m.h > 0 || m.abono) ? (m.abono ? 'Abono' : 'Apontado') : 'SEM APONTAMENTO') : (+m.h > 0 ? 'Apontado sem roleta' : (r.so1 ? 'Roleta com 1 acesso' : '—'));
        return [x.d, LOCN[r.loc] || r.loc || '—', r.e ? r.e + '–' + (r.s || '') : '', +r.h || 0, +m.h || 0, Object.keys(m.oms || {}).join(', '), m.abonoTxt || (m.abono ? 'Abono' : ''), Object.keys(m.st || {}).join(' / '), sit]; });
      html += '<div style="height:16px"></div>' + tab(`Dia a dia · ${det.nome}`, [{ t: 'Data', tipo: 'data' }, { t: 'Unidade' }, { t: 'Roleta' }, { t: 'Horas roleta', tipo: 'h' }, { t: 'Horas apontadas', tipo: 'h' }, { t: 'OMs' }, { t: 'Abono' }, { t: 'Status no portalRDO' }, { t: 'Situação' }], dr,
        { html: { 8: v => `<b style="color:${v === 'SEM APONTAMENTO' ? '#d93025' : v === 'Abono' ? '#7b3fbf' : v === 'Apontado' ? '#2e9e5b' : '#666'}">${esc(v)}</b>` } });
    }
    return html;
  }
  document.addEventListener('change', e => { if (e.target && e.target.id === 'troca-max') { M.trocaMax = +e.target.value || 10; render(); } });
  function vMapa(L) {
    const nd = diasMes(M.mes); ULT = null;
    const cab = Array.from({ length: nd }, (_, i) => { const d = M.mes + '-' + String(i + 1).padStart(2, '0'); const w = dow(d); return `<th style="padding:2px;font-size:10px;font-weight:600;color:${w === 0 || w === 6 ? 'var(--bad)' : 'var(--muted)'}">${i + 1}</th>`; }).join('');
    const rows = L.map(p => { const om = omPrincipal(p);
      return `<tr><td style="padding:3px 6px;white-space:nowrap;position:sticky;left:0;background:#fff;min-width:200px;max-width:260px;overflow:hidden;line-height:1.25" title="${esc(p.nome)} · PN ${esc(p.pn)}">${esc(p.nome)}${p.f ? '' : ' <span class="badge b-warn" title="Sem vínculo com o cadastro do portal">?</span>'}
        <br><span style="font-size:11px;color:var(--muted);white-space:normal;display:block">${om ? 'OM ' + esc(om) : 'sem OM'} · base ${LOCN[p.loc] || '—'}${p.fora ? ` · <b style="color:#a16207">${p.fora} dia(s) em ${p.loc === 'BM' ? 'Resende' : 'BM'}</b>` : ''}</span></td>
      ${p.dias.map(z => { const cor = COR[z.st]; const t = (z.st ? `${fmtD(z.data)} · ${ROT[z.st]} · trabalhado ${h2(z.trab)} h · medido ${h2(z.med)} h` : fmtD(z.data)) + (z.loc ? ' · roleta em ' + LOCN[z.loc] : z.locPrev ? ' · previsto em ' + LOCN[z.locPrev] : '') + (z.fora ? ' (fora da base)' : '') + (z.omD ? ' · OM ' + z.omD : '');
        const le = z.locVer ? (z.locVer === 'BM' ? 'B' : 'R') : ''; const real = !!z.loc;
        const bg = cor || (z.fora ? '#fde047' : '#fff');
        return `<td style="padding:1px"><button data-medd="${esc(p.pn)}|${z.dd}" title="${esc(t)}" style="width:22px;height:22px;border-radius:5px;border:${z.fora ? '3px solid #eab308' : cor ? '0' : '1px solid var(--line)'};background:${bg};cursor:pointer;padding:0;font-size:9px;font-weight:700;line-height:1;color:${cor ? '#fff' : z.fora ? '#713f12' : real ? '#333' : '#b0b5bd'}">${le}</button></td>`; }).join('')}
      <td style="padding:4px 6px;text-align:right;white-space:nowrap">${pct(p.dias.reduce((a, z) => a + Math.min(z.med, z.trab || z.med), 0), p.dias.reduce((a, z) => a + z.trab, 0))}</td></tr>`; }).join('');
    return `<div style="display:flex;gap:12px;flex-wrap:wrap;font-size:12px;margin-bottom:8px">${Object.entries(ROT).map(([k, t]) => `<span><span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${COR[k]};vertical-align:-2px"></span> ${t}</span>`).join('')}<span>· letra = unidade do dia (B = Barra Mansa, R = Resende); cinza = previsto, preta = passou na roleta</span><span><span style="display:inline-block;width:12px;height:12px;border-radius:3px;border:2px solid #eab308;background:#fde047;vertical-align:-2px"></span> unidade diferente da base</span><span>· toque no dia para ver o detalhe</span></div>
      <div style="overflow:auto"><table style="border-collapse:collapse"><thead><tr><th style="text-align:left;padding:4px 6px;position:sticky;left:0;background:#fff">Funcionário</th>${cab}<th style="padding:4px 6px">% med.</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }
  function porPessoa(p) {
    const a = { dt: 0, ok: 0, menor: 0, nao: 0, sempres: 0, ht: 0, hm: 0, falta: 0, nRep: 0, hRep: 0, vRep: 0, val: 0 };
    p.dias.forEach(z => { if (z.pres) { a.dt++; a.ht += z.trab; a.falta += z.falta; } if (z.st) a[z.st]++; a.hm += z.med; const m = z.x.med; if (m) { a.nRep += m.nRep || 0; a.hRep += m.hRep || 0; a.vRep += m.valRep || 0; a.val += m.val || 0; } });
    return a;
  }
  function vFunc(L) {
    const cols = [{ t: 'Funcionário' }, { t: 'PN' }, { t: 'Base' }, { t: 'Dias fora da base', tipo: 'int' }, { t: 'OM principal' }, { t: 'Dias trab.', tipo: 'int' }, { t: 'Medidos', tipo: 'int' }, { t: 'A menor', tipo: 'int' }, { t: 'Não medidos', tipo: 'int' }, { t: 'Sem presença', tipo: 'int' },
      { t: 'H trabalhadas', tipo: 'h' }, { t: 'H medidas', tipo: 'h' }, { t: 'H a medir', tipo: 'h' }, { t: '% medido', tipo: 'pct' }, { t: 'Reprovados', tipo: 'int' }, { t: 'H reprovadas', tipo: 'h' }].concat(PODE ? [{ t: 'Valor medido', tipo: 'brl' }, { t: 'Valor reprovado', tipo: 'brl' }] : []);
    const rows = L.map(p => { const a = porPessoa(p); return [p.nome, p.pn, LOCN[p.loc] || p.loc, p.fora, omPrincipal(p), a.dt, a.ok, a.menor, a.nao, a.sempres, a.ht, a.hm, a.falta, a.ht ? a.hm / a.ht : null, a.nRep, a.hRep].concat(PODE ? [a.val, a.vRep] : []); });
    return tab('Medição por funcionário', cols, rows);
  }
  /* horas por OM: medidas pela OM do apontamento; a medir pela OM prevista do dia (ou a OM principal da pessoa) */
  function agrOm(L) {
    const O = {};
    const g = k => O[k] = O[k] || { om: k, func: new Set(), hm: 0, falta: 0, nRep: 0, hRep: 0, val: 0, vRep: 0, dNao: 0 };
    L.forEach(p => { const pri = omPrincipal(p); p.dias.forEach(z => {
      const m = z.x.med || {}; Object.entries(m.oms || {}).forEach(([o, h]) => { const x = g(o); x.hm += h; x.func.add(p.pn); });
      if (m.nRep) { const o = Object.keys(m.oms || {})[0] || (z.prev[0] || {}).omNumero || z.prevLista || pri || 'Sem OM'; const x = g(o); x.nRep += m.nRep; x.hRep += m.hRep || 0; x.vRep += m.valRep || 0; }
      if (m.val) { const tot = Object.values(m.oms || {}).reduce((a, b) => a + b, 0) || 1; Object.entries(m.oms || {}).forEach(([o, h]) => g(o).val += m.val * h / tot); }
      if (z.falta > 0) { const o = (z.prev[0] || {}).omNumero || z.prevLista || pri || 'Sem OM'; const x = g(o); x.falta += z.falta; x.func.add(p.pn); if (z.st === 'nao') x.dNao++; }
    }); });
    return Object.values(O).sort((a, b) => (b.hm + b.falta) - (a.hm + a.falta));
  }
  function vOm(L) {
    const cols = [{ t: 'OM' }, { t: 'Descrição' }, { t: 'Funcionários', tipo: 'int' }, { t: 'H medidas', tipo: 'h' }, { t: 'H a medir', tipo: 'h' }, { t: 'Dias não medidos', tipo: 'int' }, { t: '% medido', tipo: 'pct' }, { t: 'Reprovados', tipo: 'int' }, { t: 'H reprovadas', tipo: 'h' }].concat(PODE ? [{ t: 'Valor medido', tipo: 'brl' }, { t: 'Valor reprovado', tipo: 'brl' }] : []);
    const rows = agrOm(L).map(x => { const o = omByNum(x.om) || {}; return [x.om, o.descricao || o.local || '', x.func.size, x.hm, x.falta, x.dNao, (x.hm + x.falta) ? x.hm / (x.hm + x.falta) : null, x.nRep, x.hRep].concat(PODE ? [x.val, x.vRep] : []); });
    return tab('Medição por OM (a medir atribuído à OM prevista do dia)', cols, rows);
  }
  function vLocal(L) {
    const G = {}; L.forEach(p => p.dias.forEach(z => { const k = p.li && p.li.area ? [p.li.unidade, p.li.area, p.li.subarea].filter(Boolean).join(' › ') : z.loc || (z.pres ? 'Só ponto' : z.med ? 'Sem presença' : ''); if (!k) return;
      const x = G[k] = G[k] || { func: new Set(), dt: 0, ht: 0, hm: 0, falta: 0, nao: 0, menor: 0, nRep: 0, val: 0 };
      x.func.add(p.pn); if (z.pres) { x.dt++; x.ht += z.trab; x.falta += z.falta; } x.hm += z.med; if (z.st === 'nao') x.nao++; if (z.st === 'menor') x.menor++; const m = z.x.med; if (m) { x.nRep += m.nRep || 0; x.val += m.val || 0; } }));
    const nomeL = { RES: 'Resende', BM: 'Barra Mansa' };
    const cols = [{ t: 'Local' }, { t: 'Funcionários', tipo: 'int' }, { t: 'Dias trab.', tipo: 'int' }, { t: 'H trabalhadas', tipo: 'h' }, { t: 'H medidas', tipo: 'h' }, { t: 'H a medir', tipo: 'h' }, { t: '% medido', tipo: 'pct' }, { t: 'Dias não medidos', tipo: 'int' }, { t: 'Dias a menor', tipo: 'int' }, { t: 'Reprovados', tipo: 'int' }].concat(PODE ? [{ t: 'Valor medido', tipo: 'brl' }] : []);
    const rows = Object.entries(G).map(([k, x]) => [nomeL[k] || k, x.func.size, x.dt, x.ht, x.hm, x.falta, x.ht ? x.hm / x.ht : null, x.nao, x.menor, x.nRep].concat(PODE ? [x.val] : []));
    return tab(Object.keys(M.lista || {}).length ? 'Medição por local (unidade › área › subárea da lista do mês)' : 'Medição por local (pela roleta)', cols, rows);
  }
  function vFaltam(L) {
    const cols = [{ t: 'Funcionário' }, { t: 'PN' }, { t: 'Data', tipo: 'data' }, { t: 'Dia' }, { t: 'Situação' }, { t: 'Local' }, { t: 'Roleta' }, { t: 'Ponto' }, { t: 'H trabalhadas', tipo: 'h' }, { t: 'H medidas', tipo: 'h' }, { t: 'Falta medir', tipo: 'h' }, { t: 'OM prevista' }];
    const rows = []; L.forEach(p => p.dias.forEach(z => { if (z.st !== 'nao' && z.st !== 'menor') return; const r = z.x.rol || {}, t = z.x.pto || {};
      rows.push([p.nome, p.pn, z.data, DSEM[dow(z.data)], ROT[z.st], z.loc, r.e ? r.e + '–' + (r.s || '?') : '', t.e ? t.e + '–' + (t.s || '?') : (t.h ? h2(t.h) + ' h' : ''), z.trab, z.med, z.falta, z.prev.map(a => a.omNumero).join(', ')]); }));
    return tab('Quem falta lançar (dias não medidos ou medidos a menor)', cols, rows, { html: { 4: (v) => `<span style="color:${v === ROT.nao ? COR.nao : COR.menor};font-weight:600">${esc(v)}</span>` } });
  }
  function vRep(L) {
    const cols = [{ t: 'Funcionário' }, { t: 'PN' }, { t: 'Lançamentos reprovados', tipo: 'int' }, { t: 'H reprovadas', tipo: 'h' }, { t: 'Dias com reprovação', tipo: 'int' }, { t: 'Datas' }].concat(PODE ? [{ t: 'Valor reprovado', tipo: 'brl' }] : []);
    const rows = L.map(p => { const ds = p.dias.filter(z => (z.x.med || {}).nRep); if (!ds.length) return null;
      return [p.nome, p.pn, ds.reduce((a, z) => a + z.x.med.nRep, 0), ds.reduce((a, z) => a + (z.x.med.hRep || 0), 0), ds.length, ds.map(z => z.dd).join(', ')].concat(PODE ? [ds.reduce((a, z) => a + (z.x.med.valRep || 0), 0)] : []); }).filter(Boolean)
      .sort((a, b) => b[2] - a[2]);
    return tab('Lançamentos reprovados por funcionário', cols, rows);
  }
  function vPrev(L) {
    const cols = [{ t: 'Funcionário' }, { t: 'Data', tipo: 'data' }, { t: 'Dia' }, { t: 'Previsto (alocação)' }, { t: 'Medido (OM)' }, { t: 'Presença' }, { t: 'Diferença' }];
    const rows = []; L.forEach(p => p.dias.forEach(z => {
      const prev = z.prev.length ? z.prev.map(a => a.omNumero) : (z.prevLista ? [z.prevLista] : []); const med = Object.keys((z.x.med || {}).oms || {});
      let dif = '';
      if (prev.length && !z.pres) dif = 'Previsto e sem presença';
      else if (!prev.length && z.pres) dif = 'Trabalhou sem estar previsto';
      else if (prev.length && med.length && !med.some(o => prev.some(x => MEDC.nk(x) === MEDC.nk(o)))) dif = 'OM medida diferente da prevista';
      else if (prev.length && z.pres && !med.length) dif = 'Previsto, trabalhou e não foi medido';
      if (!dif) return;
      rows.push([p.nome, z.data, DSEM[dow(z.data)], prev.join(', ') || '—', med.join(', ') || '—', z.pres ? (z.loc || 'ponto') + ' ' + h2(z.trab) + ' h' : 'não', dif]);
    }));
    return tab('Previsto × realizado (só os dias com diferença)', cols, rows) + (L.some(p => !p.f) ? '<p class="cs" style="margin-top:8px">Funcionários com "?" no mapa não estão ligados ao cadastro do portal, então a alocação prevista deles não aparece. Toque num dia deles para ligar.</p>' : '');
  }
  function vDiv(L) {
    const tol = (+M.cfg.tolMin || 0) / 60;
    const cols = [{ t: 'Funcionário' }, { t: 'Data', tipo: 'data' }, { t: 'Roleta (h)', tipo: 'h' }, { t: 'Ponto (h)', tipo: 'h' }, { t: 'Medido (h)', tipo: 'h' }, { t: 'O que não bate' }];
    const rows = []; L.forEach(p => p.dias.forEach(z => {
      const r = (z.x.rol || {}).h || 0, t = (z.x.pto || {}).h || 0, m = z.med; const q = [];
      if (r && t && Math.abs(r - t) > 1) q.push('roleta e ponto diferem mais de 1 h');
      if (r && !t && Object.keys(z.x.pto || {}).length === 0 && (M.docs || []).some(d => Object.values(d.dias || {}).some(x => x.pto))) q.push('roleta sem ponto');
      if (t && !r && (z.x.rol || {}).n !== undefined) q.push('ponto sem roleta');
      if ((z.x.rol || {}).so1) q.push('roleta com um acesso só');
      if (m > Math.max(r, t) + tol && (r || t)) q.push('medido acima da presença');
      if (m > 0 && !r && !t) q.push('medido sem presença');
      if ((z.x.rol || {}).neg) q.push(z.x.rol.neg + ' acesso(s) negado(s)');
      if (q.length) rows.push([p.nome, z.data, r, t, m, q.join('; ')]);
    }));
    return tab('Medido × ponto × roleta (dias que não batem)', cols, rows);
  }

  /* Lista para o RH descontar: saídas da usina que passaram da tolerância (almoço / fora do almoço) */
  const hm = m => { m = Math.round(+m || 0); return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); };
  // Gustavo, 28/12: desconto de 01/12/2026 em diante fica segurado até ele conferir (med_cfg/desc_rh; sem conseguir ler, segura)
  const segurado = (pn, data) => data >= ((M.segura || {}).segura || '2026-12-01') && (((M.segura || {}).ok || {})[pn + '|' + data] !== true);
  function vDesc(L) {
    const tot = new Map(); const rows = []; let nSeg = 0, mSeg = 0; const pSeg = new Set();
    L.forEach(p => p.dias.forEach(z => { const r = z.x.rol || {}; if (!r.desc) return;
      const mat = p.f ? (p.f.matricula || '') : '';
      const sai = (r.sai || []).filter(q => q.desc).map(q => `${q.s}–${q.e} (${q.min} min${q.alm ? ', almoço' : ''})`).join('; ');
      const seg = segurado(p.pn, z.data); rows.push([p.nome, mat, p.pn, z.data, sai, r.fora || 0, hm(r.desc), seg ? 'Aguardando conferência' : 'Liberado']);
      if (seg) { nSeg++; mSeg += r.desc; pSeg.add(p.pn); return; }
      const t = tot.get(p.pn) || { nome: p.nome, mat, dias: 0, min: 0 }; t.dias++; t.min += r.desc; tot.set(p.pn, t); }));
    rows.sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'pt') || String(a[3]).localeCompare(String(b[3])));
    const T = [...tot.values()].sort((a, b) => b.min - a.min); const soma = T.reduce((a, t) => a + t.min, 0);
    const aviso = nSeg ? `<div style="border:1px solid #e0a100;background:rgba(224,161,0,.12);border-radius:10px;padding:10px 12px;margin:0 0 10px"><b>Não descontar ainda: ${nSeg} dia(s) de ${pSeg.size} pessoa(s), ${hm(mSeg)}, aguardando a conferência do Gustavo.</b><br><span class="cs">Eles ficam fora do total abaixo e do e-mail ao RH até a liberação.</span></div>` : '';
    const resumo = aviso + `<p class="cs" style="margin:0 0 8px">Regra: no almoço (${esc(M.cfg.almIni)}–${esc(M.cfg.almFim)}) desconta o que passar de ${M.cfg.tolAlm} min fora da usina; fora do almoço, o que passar de ${M.cfg.tolFora} min. ${filtroTxt()}.</p>
      <div style="overflow:auto;margin-bottom:14px"><table class="tb" style="font-size:13px"><thead><tr><th style="text-align:left;padding:6px 8px">Funcionário</th><th style="text-align:left;padding:6px 8px">Matrícula</th><th style="text-align:right;padding:6px 8px">Dias</th><th style="text-align:right;padding:6px 8px">Total a descontar (h:min)</th></tr></thead><tbody>
      ${T.map(t => `<tr><td style="padding:5px 8px">${esc(t.nome)}</td><td style="padding:5px 8px">${esc(t.mat)}</td><td style="text-align:right;padding:5px 8px">${t.dias}</td><td style="text-align:right;padding:5px 8px"><b>${hm(t.min)}</b></td></tr>`).join('') || '<tr><td colspan="4" style="padding:10px;color:var(--muted)">' + (nSeg ? 'Nenhum desconto liberado neste mês.' : 'Ninguém passou da tolerância neste mês (ou a roleta ainda não foi importada com a regra nova).') + '</td></tr>'}
      ${T.length ? `<tr><td colspan="3" style="padding:5px 8px"><b>Total (${T.length} pessoas)</b></td><td style="text-align:right;padding:5px 8px"><b>${hm(soma)}</b></td></tr>` : ''}</tbody></table></div>`;
    return resumo + tab(nSeg ? 'Descontos por dia (só os liberados vão para a folha)' : 'Descontos por dia (para o RH lançar na folha)', [{ t: 'Funcionário' }, { t: 'Matrícula' }, { t: 'PN' }, { t: 'Data', tipo: 'data' }, { t: 'Saídas acima da tolerância' }, { t: 'Min fora (total)' }, { t: 'Descontar (h:min)' }, { t: 'Situação' }], rows);
  }


  /* ---------- atrasos por crachá perdido/esquecimento (CRA): lista para o RH descontar o tempo real de atraso ---------- */
  M.atr = M.atr || {};
  async function carregarAtr() {
    if (M.atr[M.mes] || M.atrCar === M.mes) return; M.atrCar = M.mes;
    try { const q = await db.collection('med_atraso').where('mes', '==', M.mes).get(); M.atr[M.mes] = q.docs.map(d => Object.assign({ id: d.id }, d.data())); } catch (e) { M.atr[M.mes] = []; toast('Não foi possível carregar os atrasos.', 'bad'); }
    M.atrCar = ''; if (M.sub === 'atr') render();
  }
  function vAtr() {
    carregarAtr(); const A = M.atr[M.mes]; if (!A) return '<p class="cs">Carregando…</p>';
    const tot = new Map(); A.forEach(a => { const t = tot.get(a.fid || a.nome) || { nome: a.nome, mat: a.mat || '', n: 0, min: 0 }; t.n++; t.min += +a.min || 0; tot.set(a.fid || a.nome, t); });
    const T = [...tot.values()].sort((a, b) => b.min - a.min), soma = T.reduce((x, t) => x + t.min, 0);
    const rows = A.slice().sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt') || String(a.data).localeCompare(String(b.data))).map(a => [a.nome, a.mat || '', a.data, a.tipo || 'CRA', a.motivo || '', hm(a.min), a.aprovPor || '', a.id]);
    const resumo = `<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><p class="cs" style="margin:0;flex:1">Crachá perdido ou esquecimento (CRA): desconta o tempo real de atraso. ${filtroTxt()}.</p>${PODE ? '<button class="btn sm primary" data-atrnovo>+ Registrar atraso</button>' : ''}</div>
      <div style="overflow:auto;margin-bottom:14px"><table class="tb" style="font-size:13px"><thead><tr><th style="text-align:left;padding:6px 8px">Funcionário</th><th style="text-align:right;padding:6px 8px">Ocorrências</th><th style="text-align:right;padding:6px 8px">Total a descontar (h:min)</th></tr></thead><tbody>
      ${T.map(t => `<tr><td style="padding:5px 8px">${esc(t.nome)}</td><td style="text-align:right;padding:5px 8px">${t.n}</td><td style="text-align:right;padding:5px 8px"><b>${hm(t.min)}</b></td></tr>`).join('') || '<tr><td colspan="3" style="padding:10px;color:var(--muted)">Nenhum atraso registrado neste mês.</td></tr>'}
      ${T.length ? `<tr><td style="padding:5px 8px"><b>Total (${T.length} pessoas)</b></td><td></td><td style="text-align:right;padding:5px 8px"><b>${hm(soma)}</b></td></tr>` : ''}</tbody></table></div>`;
    const cols = [{ t: 'Funcionário' }, { t: 'Matrícula' }, { t: 'Data', tipo: 'data' }, { t: 'Sigla' }, { t: 'Motivo' }, { t: 'Atraso (h:min)' }, { t: 'De acordo' }];
    return resumo + tab('Atrasos por crachá (para o RH lançar na folha)', cols, rows.map(r => r.slice(0, 7)));
  }
  function atrNovo() {
    const ativos = D.func.filter(f => f.ativo !== false && f.status !== 'desligado').sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt'));
    sheet(`<div class="top"><h2>Registrar atraso (crachá)</h2><button class="btn sm ghost" id="m-x">Fechar</button></div>
      <label>Funcionário</label><input id="at-f" list="at-l" placeholder="Digite o nome" style="width:100%;padding:8px;border:1px solid #cfd4dc;border-radius:8px"><datalist id="at-l">${ativos.map(f => `<option value="${esc(f.nome)}">`).join('')}</datalist>
      <label style="margin-top:8px;display:block">Dia</label><input id="at-d" type="date" value="${new Date().toISOString().slice(0, 10)}" style="width:100%;padding:8px;border:1px solid #cfd4dc;border-radius:8px">
      <label style="margin-top:8px;display:block">Atraso real (minutos)</label><input id="at-m" type="number" min="1" style="width:100%;padding:8px;border:1px solid #cfd4dc;border-radius:8px">
      <label style="margin-top:8px;display:block">Motivo</label><select id="at-t" style="width:100%;padding:8px;border:1px solid #cfd4dc;border-radius:8px"><option>Crachá perdido</option><option>Crachá esquecido</option><option>Outro (descrever abaixo)</option></select>
      <input id="at-o" placeholder="Observação (opcional)" style="width:100%;margin-top:6px;padding:8px;border:1px solid #cfd4dc;border-radius:8px">
      <p class="cs">Fica registrado quem lançou. O de acordo é de quem aprova (Gustavo ou Thiago).</p><button class="btn big primary" id="at-ok">Salvar</button>`);
    $('#m-x').onclick = fechar;
    $('#at-ok').onclick = async () => {
      const nome = $('#at-f').value.trim(), f = ativos.find(x => x.nome === nome), data = $('#at-d').value, min = Math.round(+$('#at-m').value || 0);
      if (!f) return toast('Escolha o funcionário da lista.', 'bad'); if (!data || min < 1) return toast('Informe o dia e os minutos de atraso.', 'bad');
      const mot = $('#at-t').value + ($('#at-o').value.trim() ? ' — ' + $('#at-o').value.trim() : '');
      const o = { mes: data.slice(0, 7), fid: f.id, nome: f.nome, mat: f.matricula || '', data, min, tipo: 'CRA', motivo: mot, por: MEU, aprovPor: MEU, em: new Date().toISOString() };
      try { const r = await db.collection('med_atraso').add(o); (M.atr[o.mes] = M.atr[o.mes] || []).push(Object.assign({ id: r.id }, o)); toast('Atraso registrado.', 'ok'); fechar(); render(); } catch (e) { toast('Não foi possível salvar.', 'bad'); }
    };
  }

  /* ---------- detalhe do dia ---------- */
  function detalhe(pn, dd) {
    const d = (M.docs || []).find(x => x.pn === pn); if (!d) return; const x = (d.dias || {})[dd] || {}; const data = M.mes + '-' + dd;
    const s = MEDC.situacao(x, +M.cfg.tolMin || 0); const f = funcDoc(d); const r = x.rol || {}, t = x.pto || {}, m = x.med || {};
    const prev = d.fid ? diaDe(d.fid, data) : [];
    const opts = PODE && !f ? `<label style="display:block;margin-top:10px;font-size:13px">Ligar ao funcionário do portal</label><select id="med-lig" style="width:100%;padding:8px;border:1px solid #cfd4dc;border-radius:8px"><option value="">— escolha —</option>${ativos().map(x => `<option value="${esc(x.id)}">${esc(x.nome)}</option>`).join('')}</select><button class="btn sm primary" id="med-ligok" style="margin-top:6px">Ligar</button>` : '';
    sheet(`<div class="top"><h2>${esc(f ? f.nome : d.nome)}</h2><button class="btn sm ghost" id="m-x">Fechar</button></div>
      <p class="cs" style="margin:0 0 8px">PN ${esc(pn)} · ${fmtD(data)} (${DSEM[dow(data)]}) · ${s.st ? `<b style="color:${COR[s.st]}">${ROT[s.st]}</b>` : 'sem presença'}</p>
      ${(() => { const lp = linhas().find(q => q.pn === pn); const z = lp && lp.dias.find(q => q.dd === dd); if (!lp || !z) return '';
        return `<div class="card" style="display:flex;gap:16px;flex-wrap:wrap;${z.fora ? 'border:3px solid #eab308;background:#fefce8' : ''}"><div><div class="cs">OM do dia</div><b>${z.omD ? esc(z.omD) : '—'}</b></div><div><div class="cs">Local do dia</div><b>${LOCN[z.locVer] || '—'}</b> <span class="cs">${z.loc ? '(roleta)' : z.locPrev ? '(previsto)' : ''}</span></div><div><div class="cs">Base do funcionário</div><b>${LOCN[lp.loc] || '—'}</b>${lp.li && lp.li.area ? ' · ' + esc(lp.li.area) : ''}</div>${z.fora ? `<div style="color:#a16207;font-weight:700;align-self:center">${z.loc ? 'Trabalhou' : 'Previsto'} em unidade diferente da base</div>` : ''}</div>`; })()}
      <div class="card"><div class="ct">Roleta</div>${r.e || r.h ? `${esc(r.e || '?')} → ${esc(r.s || '?')} · ${h2(r.h)} h líquidas · ${r.loc === 'BM' ? 'Barra Mansa' : r.loc === 'RES' ? 'Resende' : '—'} · ${r.n || 0} acesso(s)${r.neg ? ` · ${r.neg} negado(s)` : ''}${(r.sai || []).length ? `<br>Saídas da usina: ${r.sai.map(q => `${esc(q.s)}–${esc(q.e)} (${q.min} min${q.alm ? ', almoço' : ''}${q.desc ? `, <b style="color:var(--bad)">−${q.desc} min</b>` : ''})`).join(' · ')}${r.desc ? `<br><b style="color:var(--bad)">Descontar do funcionário: ${r.desc} min</b> <span class="cs">(só para o RH; não altera a medição${segurado(pn, data) ? '; <b>aguardando conferência, não descontar ainda</b>' : ''})</span> (passou de ${M.cfg.tolAlm} min no almoço / ${M.cfg.tolFora} min fora dele)` : ''}` : ''}` : 'Sem acesso registrado.'}</div>
      <div class="card"><div class="ct">Ponto (RHiD)</div>${t.h || t.e ? `${esc(t.e || '')}${t.s ? ' → ' + esc(t.s) : ''} · ${h2(t.h)} h` : 'Sem ponto importado para o dia.'}</div>
      <div class="card"><div class="ct">Medido (portalRDO)</div>${m.n || m.nRep ? `${h2(m.h)} h válidas em ${m.n || 0} lançamento(s)${m.nRep ? ` · <b style="color:var(--bad)">${m.nRep} reprovado(s), ${h2(m.hRep)} h</b>` : ''}<br>
        ${Object.entries(m.oms || {}).map(([o, h]) => `OM ${esc(o)}: ${h2(h)} h`).join('<br>')}<br><span class="cs">${Object.entries(m.st || {}).map(([k, n]) => esc(k) + ' (' + n + ')').join(' · ')}</span>${PODE ? `<br>Valor: ${brl(m.val)}${m.valRep ? ' · reprovado ' + brl(m.valRep) : ''}` : ''}` : 'Nada medido no dia.'}</div>
      <div class="card"><div class="ct">Previsto (alocação)</div>${prev.length ? prev.map(a => `${a.omNumero ? 'OM ' + esc(a.omNumero) : 'Sem OM'} · ${esc(a.local || '')} ${esc(a.inicio || '')}–${esc(a.fim || '')}${a.virtual ? ' (OM fixa)' : ''}`).join('<br>') : (f ? 'Nada previsto.' : 'Ligue ao cadastro para ver o previsto.')}</div>
      <p class="cs">Trabalhado ${h2(s.trab)} h · medido ${h2(s.med)} h · falta ${h2(s.falta)} h (tolerância ${M.cfg.tolMin} min)</p>${opts}`);
    $('#m-x').onclick = fechar;
    const ok = $('#med-ligok'); if (ok) ok.onclick = async () => { const fid = $('#med-lig').value; if (!fid) return;
      try { await db.doc('med_cfg/pn').set({ map: { [pn]: fid } }, { merge: true }); M.mapa[pn] = fid; d.fid = fid; await db.doc('med_mes/' + d.id).set({ fid }, { merge: true }); toast('Funcionário ligado.', 'ok'); fechar(); } catch (e) { toast('Não foi possível salvar.', 'bad'); } };
  }

  /* ---------- importação ---------- */
  let TIPO = '';
  async function lerArquivo(file) {
    const buf = await file.arrayBuffer();
    if (/\.xlsx?$/i.test(file.name)) {
      if (!window.ExcelJS) await new Promise((ok, err) => { const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js'; sc.onload = ok; sc.onerror = err; document.head.appendChild(sc); });
      const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf); let ws = wb.worksheets[0]; const out = [];
      if (TIPO === 'lista') { const cab = w => { const r = []; w.eachRow({ includeEmpty: false }, (row, i) => { if (i <= 5) r.push(row.values.slice(1).map(c => MEDC.nk(c && c.text ? c.text : c))); }); return r; }; ws = wb.worksheets.find(w => cab(w).some(r => r.includes('MATRICULA') && r.includes('OM'))) || wb.worksheets.find(w => cab(w).some(r => r.includes('NOME') && r.includes('UNIDADE'))) || ws; }
      ws.eachRow({ includeEmpty: false }, row => { const v = row.values.slice(1).map(c => c && typeof c === 'object' && !(c instanceof Date) ? (c.result !== undefined ? c.result : c.text !== undefined ? c.text : (c.richText ? c.richText.map(x => x.text).join('') : '')) : c); out.push(v); });
      return out;
    }
    return MEDC.csv(MEDC.decodificar(buf));
  }
  const mesesDe = datas => [...new Set(datas.map(d => d.slice(0, 7)))].sort();
  async function importar(files) {
    const tipo = TIPO; if (!files.length) return;
    if (tipo === 'lista') return importarLista(files[0]);
    toast('Lendo ' + files.length + ' arquivo(s)…');
    try {
      let todas = [];
      for (const f of files) { const L = await lerArquivo(f); if (todas.length && tipo === 'med') { const hi = L.findIndex(r => r.some(c => MEDC.nk(c) === 'STATUS')); todas = todas.concat(L.slice(hi + 1)); } else todas = todas.concat(L); }
      const alm = +M.cfg.almocoMin || 0; let P, info = '';
      if (tipo === 'rol') { const r = MEDC.roleta(todas, alm, regrasSaida()); P = r.pessoas; info = `${Object.keys(P).length} pessoas · ${r.neg} acessos negados/desistências (não contam como presença)`; }
      else if (tipo === 'med') { const r = MEDC.medicao(todas); P = r.pessoas; info = `${r.linhas} lançamentos · ${Object.keys(P).length} pessoas${r.ignoradas ? ` · ${r.ignoradas} linhas ignoradas (repetidas ou sem PN/data)` : ''}${r.colunas.trab < 0 ? ' · ATENÇÃO: não achei a coluna de horas' : r.trabMin ? ' · horas lidas em minutos (Trab.Total)' : ''}`; }
      else { const r = MEDC.ponto(todas, alm); P = pontoPorPn(r.linhas); info = `${r.linhas.length} dias de ponto · ${Object.keys(P).length} pessoas ligadas${P._sem ? ` · ${P._sem} pessoas sem vínculo (não importadas)` : ''}`; delete P._sem; }
      const datas = Object.values(P).flatMap(p => Object.keys(p.dias)); if (!datas.length) return toast('Nenhuma linha válida no arquivo.', 'bad');
      const ini = datas.reduce((a, b) => a < b ? a : b), fim = datas.reduce((a, b) => a > b ? a : b); const meses = mesesDe(datas);
      const rot = { med: 'medição (portalRDO)', rol: 'roleta', pto: 'ponto (RHiD)' }[tipo];
      sheet(`<div class="top"><h2>Importar ${rot}</h2><button class="btn sm ghost" id="m-x">Cancelar</button></div>
        <p>${esc(files.map(f => f.name).join(', '))}</p><p><b>Período:</b> ${fmtD(ini)} a ${fmtD(fim)} (${meses.join(', ')})<br>${esc(info)}</p>
        <p class="cs">A ${rot} desse período é substituída pelo que está no arquivo; a roleta, o ponto e a medição continuam separados.${tipo === 'med' ? ' Selecione os arquivos da siderurgia e da trefilaria JUNTOS.' : ''}</p>
        <button class="btn big primary" id="med-ok">Importar</button>`);
      $('#m-x').onclick = fechar;
      $('#med-ok').onclick = async () => { $('#med-ok').disabled = true; $('#med-ok').textContent = 'Gravando…';
        try { const n = await gravar(tipo, P, ini, fim, meses); toast(`Importado: ${n} funcionário(s)/mês atualizados.`, 'ok'); fechar(); M.docs = null; if (meses.length) M.mes = meses[meses.length - 1]; carregar(); }
        catch (e) { console.error(e); toast('Não foi possível gravar: ' + (e.message || e), 'bad'); $('#med-ok').disabled = false; $('#med-ok').textContent = 'Importar'; } };
    } catch (e) { console.error(e); toast(e.message || 'Não foi possível ler o arquivo.', 'bad'); }
  }
  /* lista de funcionários do mês (pasta MEDIÇÕES do Drive, aba "FUNCIONÁRIOS COM OM"): matrícula ArcelorMittal, status, área, subárea, unidade e OM.
     Só esses campos são lidos: salário e valores da planilha NÃO entram no portal. */
  async function importarLista(file) {
    try {
      const R = await lerArquivo(file); const hi = R.findIndex(r => r.some(c => MEDC.nk(c) === 'NOME') && r.some(c => ['UNIDADE', 'AREA', 'OM'].includes(MEDC.nk(c))));
      if (hi < 0) return toast('Não achei o cabeçalho (NOME, ÁREA, UNIDADE, OM).', 'bad');
      const H = R[hi].map(c => MEDC.nk(c)); const col = (...n) => H.findIndex(h => n.includes(h));
      const c = { mat: col('MATRICULA', 'CADASTRO', 'PN'), st: col('STATUS'), nome: col('NOME'), fn: col('FUNCAO'), ar: col('AREA'), sub: col('SUB-AREA', 'SUBAREA', 'SUB AREA'), un: col('UNIDADE'), om: col('OM'), lan: col('LANCADO?', 'LANCADO') };
      const P = {}; let semMat = 0;
      const v = (r, i) => i < 0 ? '' : String(r[i] == null ? '' : r[i]).replace(/\s+/g, ' ').trim();
      for (const r of R.slice(hi + 1)) {
        const nome = v(r, c.nome); if (!nome) continue;
        let pn = v(r, c.mat).replace(/\D/g, '');
        if (!pn) { const fid = acharFunc('', nome); const ex = Object.entries(M.mapa).find(([, f]) => f === fid); pn = ex ? ex[0] : ''; }
        if (!pn) { semMat++; continue; }
        const om = v(r, c.om).replace(/\D/g, '').length >= 8 ? v(r, c.om).replace(/\D/g, '') : v(r, c.om);
        P[pn] = { nome, funcao: v(r, c.fn), area: v(r, c.ar).replace(/^\?+$/, ''), subarea: v(r, c.sub), unidade: v(r, c.un), om, status: v(r, c.st), lancado: v(r, c.lan) };
      }
      const n = Object.keys(P).length; if (!n) return toast('Nenhuma linha com matrícula.', 'bad');
      const sit = {}; Object.values(P).forEach(p => { const k = p.status || 'Ativo'; sit[k] = (sit[k] || 0) + 1; });
      const comOm = Object.values(P).filter(p => /\d{8,}/.test(p.om)).length;
      sheet(`<div class="top"><h2>Lista de funcionários do mês</h2><button class="btn sm ghost" id="m-x">Cancelar</button></div>
        <p>${esc(file.name)}</p><p><b>${n}</b> pessoas · ${comOm} com OM · ${Object.entries(sit).map(([k, x]) => esc(k) + ': ' + x).join(' · ')}${semMat ? ` · ${semMat} sem matrícula (não importadas)` : ''}</p>
        <label>Mês da lista</label><input type="month" id="ls-mes" value="${esc(M.mes)}" style="width:100%;padding:9px;border:1px solid #cfd4dc;border-radius:8px;margin:4px 0 10px">
        <p class="cs">Grava só matrícula, nome, função, área, subárea, unidade, OM, status e "lançado?". Salários e valores da planilha não são lidos. A lista anterior do mês é substituída.</p>
        <button class="btn big primary" id="ls-ok">Importar</button>`);
      $('#m-x').onclick = fechar;
      $('#ls-ok').onclick = async () => { const mes = $('#ls-mes').value; if (!mes) return; $('#ls-ok').disabled = true;
        try { await db.doc('med_lista/' + mes).set({ mes, pessoas: P, arquivo: file.name, em: new Date().toISOString(), por: MEU }); toast('Lista importada: ' + n + ' pessoas.', 'ok'); fechar(); M.mes = mes; M.docs = null; carregar(); }
        catch (e) { $('#ls-ok').disabled = false; toast('Não foi possível gravar (publique a regra med_lista).', 'bad'); } };
    } catch (e) { console.error(e); toast(e.message || 'Não foi possível ler o arquivo.', 'bad'); }
  }
  // ponto: CPF/matrícula/nome → funcionário do portal → PN (pelo mapa e pelos dados já importados)
  function pontoPorPn(L) {
    const fid2pn = {}; Object.entries(M.mapa).forEach(([pn, fid]) => fid2pn[fid] = pn); (M.docsTodos || M.docs || []).forEach(d => { if (d.fid) fid2pn[d.fid] = d.pn; });
    const P = {}; const sem = new Set();
    for (const r of L) {
      let f = r.cpf ? D.func.find(x => String(x.cpf || '').replace(/\D/g, '') === r.cpf) : null;
      if (!f && r.mat) f = D.func.find(x => String(x.matricula || '').trim() === r.mat);
      if (!f && r.nome) { const c = D.func.filter(x => MEDC.nk(x.nome) === MEDC.nk(r.nome)); if (c.length === 1) f = c[0]; }
      const pn = f ? (fid2pn[f.id] || String(f.pn || '').replace(/\D/g, '') || 'f_' + f.id) : '';
      if (!pn) { sem.add(r.nome || r.cpf); continue; }
      const p = P[pn] = P[pn] || { nome: f.nome, fid: f.id, dias: {} };
      const x = p.dias[r.d]; if (x) { x.h = +(x.h + r.h).toFixed(2); if (r.s) x.s = r.s; } else p.dias[r.d] = { h: r.h, e: r.e, s: r.s };
    }
    P._sem = sem.size; return P;
  }
  async function gravar(tipo, P, ini, fim, meses) {
    const campo = tipo; let n = 0;
    // docs existentes dos meses (para limpar dias do período que não vieram no arquivo)
    const exist = {};
    for (const mes of meses) (await db.collection('med_mes').where('mes', '==', mes).get()).docs.forEach(d => exist[d.id] = d.data());
    const ops = [];
    const porDoc = {};
    for (const [pn, p] of Object.entries(P)) for (const [d, v] of Object.entries(p.dias)) {
      const mes = d.slice(0, 7), dd = d.slice(8, 10), id = mes + '_' + pn;
      const o = porDoc[id] = porDoc[id] || { mes, pn, nome: p.nome || '', dias: {} };
      if (p.fid || (!(exist[id] || {}).fid && acharFunc(pn, p.nome))) o.fid = p.fid || acharFunc(pn, p.nome);
      o.dias[dd] = { [campo]: v };
    }
    for (const [id, e] of Object.entries(exist)) for (const dd of Object.keys(e.dias || {})) {
      const d = e.mes + '-' + dd; if (d < ini || d > fim || !(e.dias[dd] || {})[campo]) continue;
      const o = porDoc[id] = porDoc[id] || { mes: e.mes, pn: e.pn, dias: {} }; if (!o.dias[dd]) o.dias[dd] = { [campo]: null };
    }
    for (const [id, o] of Object.entries(porDoc)) { o.atualizadoEm = new Date().toISOString(); o['imp_' + campo] = { em: o.atualizadoEm, por: MEU, ini, fim }; ops.push([id, o]); }
    for (let i = 0; i < ops.length; i += 400) { const b = db.batch(); ops.slice(i, i + 400).forEach(([id, o]) => b.set(db.doc('med_mes/' + id), o, { merge: true })); await b.commit(); n += Math.min(400, ops.length - i); }
    return n;
  }

  const minDe = t => { const m = String(t || '').match(/(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
  const regrasSaida = () => ({ almIni: minDe(M.cfg.almIni) ?? 660, almFim: minDe(M.cfg.almFim) ?? 840, tolAlm: +M.cfg.tolAlm >= 0 ? +M.cfg.tolAlm : 60, tolFora: +M.cfg.tolFora >= 0 ? +M.cfg.tolFora : 15 });
  function config() {
    sheet(`<div class="top"><h2>Regras da medição</h2><button class="btn sm ghost" id="m-x">Fechar</button></div>
      <label>Tolerância (minutos): medido até isso abaixo do trabalhado ainda fica verde</label><input id="cf-tol" type="number" min="0" value="${esc(M.cfg.tolMin)}" style="width:100%;padding:8px;border:1px solid #cfd4dc;border-radius:8px">
      <label style="margin-top:8px;display:block">Almoço descontado da roleta (minutos, em jornadas de 6 h ou mais)</label><input id="cf-alm" type="number" min="0" value="${esc(M.cfg.almocoMin)}" style="width:100%;padding:8px;border:1px solid #cfd4dc;border-radius:8px">
      <h3 style="margin:14px 0 4px">Saídas da usina (roleta)</h3>
      <p class="cs" style="margin:0 0 6px">Quando o funcionário sai e volta no meio da jornada, o que passar da tolerância vai para a lista de descontos do RH. Não altera a medição.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <label>Almoço das <input id="cf-ai" type="time" value="${esc(M.cfg.almIni)}"></label><label>às <input id="cf-af" type="time" value="${esc(M.cfg.almFim)}"></label></div>
      <label style="margin-top:6px;display:block">Saída no almoço: tolera (minutos)</label><input id="cf-ta" type="number" min="0" value="${esc(M.cfg.tolAlm)}" style="width:100%;padding:8px;border:1px solid #cfd4dc;border-radius:8px">
      <label style="margin-top:6px;display:block">Saída fora do almoço: tolera (minutos)</label><input id="cf-tf" type="number" min="0" value="${esc(M.cfg.tolFora)}" style="width:100%;padding:8px;border:1px solid #cfd4dc;border-radius:8px">
      <p class="cs">As regras valem para as próximas importações da roleta e do ponto (importe de novo o mês para recalcular).</p><button class="btn big primary" id="cf-ok">Salvar</button>`);
    $('#m-x').onclick = fechar;
    $('#cf-ok').onclick = async () => { const c = { tolMin: Math.max(0, +$('#cf-tol').value || 0), almocoMin: Math.max(0, +$('#cf-alm').value || 0), almIni: $('#cf-ai').value || '11:00', almFim: $('#cf-af').value || '14:00', tolAlm: Math.max(0, +$('#cf-ta').value || 0), tolFora: Math.max(0, +$('#cf-tf').value || 0) };
      try { await db.doc('med_cfg/geral').set(c, { merge: true }); Object.assign(M.cfg, c); toast('Regras salvas.', 'ok'); fechar(); } catch (e) { toast('Não foi possível salvar.', 'bad'); } };
  }

  /* ---------- eventos ---------- */
  document.addEventListener('click', e => {
    if (V.tab !== 'med') return;
    const sb = e.target.closest('[data-medsub]'); if (sb) { M.sub = sb.dataset.medsub; render(); return; }
    if (e.target.closest('[data-atrnovo]') && PODE) { atrNovo(); return; }
    const dd = e.target.closest('[data-medd]'); if (dd) { const [pn, d] = dd.dataset.medd.split('|'); detalhe(pn, d); return; }
    const im = e.target.closest('[data-medimp]'); if (im && PODE) { TIPO = im.dataset.medimp; const f = $('#med-file'); f.value = ''; f.click(); return; }
    if (e.target.closest('[data-medcfg]') && PODE) { config(); return; }
    if (e.target.closest('[data-medexp]') && ULT && window.PrevRel) {
      const cols = ULT.cols.map(c => ({ t: c.t, tipo: c.tipo === 'h' ? 'num' : c.tipo === 'int' ? 'int' : c.tipo || 'txt' }));
      PrevRel.escolher({ modelo: 'rel_medicao', titulo: ULT.titulo, cols, linhas: ULT.rows, filtros: filtroTxt(), arquivo: 'Medicao ' + M.mes, totais: true });
    }
  });
  document.addEventListener('change', e => {
    if (V.tab !== 'med') return;
    if (e.target.id === 'med-mes' && e.target.value) { M.mes = e.target.value; M.docs = null; render(); }
    if (e.target.id === 'med-loc') { M.loc = e.target.value; render(); }
    if (e.target.id === 'med-grupo') { M.grupo = e.target.value; render(); }
    if (e.target.id === 'med-area') { M.area = e.target.value; render(); }
    if (e.target.id === 'med-file') importar([...e.target.files]);
  });
  let tb; document.addEventListener('input', e => { if (e.target.id === 'med-busca') { clearTimeout(tb); tb = setTimeout(() => { M.busca = e.target.value; render(); const i = $('#med-busca'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 300); } });
})();
