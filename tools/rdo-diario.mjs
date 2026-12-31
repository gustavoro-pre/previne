// PREVINE · Portal RDO: lançamento diário automático (pedido do Gustavo 18/12: "Pode ligar o lançamento automático").
// Todo dia de manhã lança e envia para aprovação o dia anterior (4200 e 4300), com as regras dele:
//  - catraca (balão do portal, lido sem gravar) x ponto do RHiD: vale o maior; catraca picada desconta o tempo fora da saída;
//  - regra dos 30 min (antecipar entrada / atrasar saída 29 min) só sem hora extra e se não der restrição;
//  - almoço 12:00–13:00 se ainda chegar a 540 min, senão 12:00–12:01; turnos 16x24 / 00x08 e sexta sem almoço;
//  - sem catraca mas com ponto completo: lança com restrição pelo ponto (igual à folha) e entra no rascunho do de acordo (nunca enviado);
//  - feriado não é lançado (vai para pendências); o que não der para lançar vai para a planilha única de pendências.
// Etapas (MODO): preparar → [sondar no portal + ler RHiD] → montar → [simular] → decidir → [lançar 1 a 1] → fechar.
// Lista de pessoas, pendências, rascunho e planilha ficam só na pasta restrita do Drive. Repositório público: o log mostra só contagens.
import { salvarRestrito, lerRestrito } from './rdo-comum.mjs';
import { classe, chave, codigo, ORDEM } from './rdo-pendencias-comum.mjs';
import fs from 'node:fs';
const MODO = process.env.MODO || 'preparar';
const F = s => JSON.parse(s || 'null');
const ler = async (n, def) => F(await lerRestrito(n)) ?? def;
const salvar = (n, o) => salvarRestrito(n, JSON.stringify(o, null, 1));
// resultado de hoje (evita ler o arquivo de fixo nome de uma rodada anterior)
const fresco = o => o && Date.now() - Date.parse(o.geradoEm || o.gerado || 0) < 10 * 3600e3 ? o : null;
const z2 = n => String(n).padStart(2, '0');
const hojeBR = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const addDia = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const DIA = /^\d{4}-\d{2}-\d{2}$/.test(process.env.DIA || '') ? process.env.DIA : addDia(hojeBR, -1);
// minutos desde 00:00 de DIA <-> 'AAAA-MM-DDTHH:MM'
const toTs = m => { const d = addDia(DIA, Math.floor(m / 1440)); const r = ((m % 1440) + 1440) % 1440; return `${d}T${z2(Math.floor(r / 60))}:${z2(r % 60)}`; };
const fromTs = s => { const [d, h] = s.split('T'); return Math.round((Date.parse(d + 'T12:00:00Z') - Date.parse(DIA + 'T12:00:00Z')) / 864e5) * 1440 + +h.slice(0, 2) * 60 + +h.slice(3, 5); };
const dOf = m => addDia(DIA, Math.floor(m / 1440));
const hOf = m => (((m % 1440) + 1440) % 1440) / 60 | 0;
const nk = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const ESC = { 4200: { dia: 'PREVINEADM', dia2: '07x17hcomp', tarde: 'PREV_16x24', noite: 'PREV_00x08' }, 4300: { dia: 'PREV-COMPE', dia2: 'PREV-COMPE', tarde: 'PREV-16X00', noite: 'PERV-00X08' } };
const LAMINADOR = '900037128241';
// turno ou XY pelo horário do dia (Gustavo 26/12: "Sempre que for algo próximo de 8 as 16, 16 as 24 ou 24 as 08"): intervalo de no máximo 1 minuto
const turnoHor = (i, f) => { const a = ((i % 1440) + 1440) % 1440; return Math.abs(f - i - 480) <= 90 && [0, 480, 960, 1440].some(x => Math.abs(a - x) <= 45 && Math.abs(a + (f - i) - x - 480) <= 45); };
// motivo de catraca off-line tem Id diferente em cada matrícula (4200: 115 "CATRACA OFFLINE."; 4300: 406 "CATRACA OFFILINE")
const JUST = m => ({ motivoId: m === '4300' ? 406 : 115, texto: 'CATRACA OFFLINE', aceitarHorasInferiores: true, aceitarDivergente: true });

// justificativa do abono do cliente e do home office (Ids lidos no portal: 4200 130 / 114; 4300 421 / 404)
const JUSTAB = (m, ab, data) => { const dm = (ab.de_acordo_em || data || '').slice(0, 10).split('-').reverse().slice(0, 2).join('/');
  return ab.sigla === 'HOF'
    ? { motivoId: m === '4300' ? 404 : 114, motivoTexto: 'TRABALHO REALIZADO FORA DA UNIDADE', texto: `HOME OFFICE AUTORIZADO PELA ÁREA CONFORME E-MAIL DE ${dm}`, aceitarHorasInferiores: true, aceitarDivergente: true }
    : { motivoId: m === '4300' ? 421 : 130, motivoTexto: 'LIBERALIDADE DO CLIENTE', texto: `ÁREA LIBEROU: ABONO DO CLIENTE CONFORME E-MAIL DA ÁREA DE ${dm}`, aceitarHorasInferiores: true, aceitarDivergente: true }; };
// registros de abono do cliente (ABN) e home office (HOF) dos últimos 30 dias, só leitura no Firestore do Portal
async function abonosDoCliente() {
  const sa = F(process.env.FIREBASE_SA || '{}') || {}; if (!sa.project_id) return [];
  try {
    const admin = (await import('firebase-admin')).default; if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(sa) });
    const snap = await admin.firestore().collection('rhid_lancamentos').where('data', '>=', addDia(DIA, -30)).where('data', '<=', DIA).get();
    const out = [];
    for (const d of snap.docs) { const x = d.data(); if (!['ABN', 'HOF'].includes(String(x.sigla || '').toUpperCase())) continue; if (/reprov|cancel|recus|exclu/i.test(String(x.situacao_rhid || ''))) continue;
      let p = cfg.pessoas.find(q => (x.pn && q.pn === String(x.pn)) || nk(q.nome) === nk(x.nome));
      if (!p && nk(x.nome).length >= 12) { const l = cfg.pessoas.filter(q => nk(q.nome).startsWith(nk(x.nome))); if (l.length === 1) p = l[0]; } if (!p) continue;
      out.push({ ...x, sigla: String(x.sigla).toUpperCase(), pn: p.pn, id: d.id }); }
    return out;
  } catch (e) { console.log('::warning title=Abonos::Não consegui ler os abonos do RHiD no Firestore: ' + String(e.message || e).slice(0, 120)); return []; }
}
const cfg = await ler('rdo-diario-pessoas.json', { pessoas: [] });
// escala XY (Gustavo 26/12: oficina central e pedreiros de panela): no domingo é HE3. Lista de PNs só na pasta restrita.
const XY = new Set(((await ler('rdo-diario-xy.json', { pns: [] })).pns || []).map(String));
const HE3 = { 4200: 'PREVHE100%', 4300: 'H3-100%' };
const FERIADOS = new Set(cfg.feriados || []);
const pessoa = pn => cfg.pessoas.find(p => p.pn === pn);

if (MODO === 'preparar') {
  const pend = await ler('rdo-diario-pendencias.json', { itens: [] });
  const alvos = new Map(); // chave pn|data -> { pn, data, tipos }
  const add = (p, data, tipos) => { const k = p.pn + '|' + data; const a = alvos.get(k) || { pn: p.pn, data, tipos: [] }; for (const t of tipos) if (!a.tipos.includes(t)) a.tipos.push(t); alvos.set(k, a); };
  for (const p of cfg.pessoas) {
    add(p, DIA, (p.tipos || ['dia']).filter(t => t !== 'noite').concat(['dia']));
    if ((p.tipos || []).includes('noite')) add(p, addDia(DIA, -1), ['noite']);
  }
  // reler as pendências dos últimos 7 dias que dependem de catraca ou ponto.
  // Na segunda (pedido do Gustavo 19/12: o RH atualiza todo o RHiD na sexta) relê o mês inteiro para trás.
  const segunda = new Date(Date.parse(hojeBR + 'T12:00:00Z')).getUTCDay() === 1;
  const desde = segunda ? (+DIA.slice(8, 10) <= 7 ? addDia(DIA.slice(0, 8) + '01', -1).slice(0, 8) + '01' : DIA.slice(0, 8) + '01') : addDia(DIA, -6);
  // dias que a analista respondeu como RESOLVIDO no e-mail de pendências (só pede para reler; nunca usa horário do e-mail)
  const est = await ler('rdo-pendencias-estado.json', { reler: [] });
  const pedidos = new Set((est.reler || []).map(r => r.pn + '|' + r.data));
  let rel = 0;
  for (const x of pend.itens) {
    const p = pessoa(x.pn); if (!p || p.soPendencia || !x.reler) continue;
    if ((x.data < desde && !pedidos.has(x.pn + '|' + x.data)) || x.data < addDia(DIA, -45) || x.data > DIA) continue;
    add(p, x.data, (p.tipos || ['dia']).filter(t => t !== 'noite' || x.data < DIA).concat(['dia'])); rel++;
  }
  // dias sem catraca e com falta (ou nada) no RHiD também são relidos por 7 dias: o RHiD costuma ser atualizado depois
  for (const x of (pend.semRegistro || [])) {
    const p = pessoa(x.pn); if (!p || p.soPendencia || !/falta no RHiD|sem catraca e sem ponto/.test(x.obs || '')) continue;
    if ((x.data < desde && !pedidos.has(x.pn + '|' + x.data)) || x.data < addDia(DIA, -45) || x.data >= DIA) continue;
    add(p, x.data, (p.tipos || ['dia']).filter(t => t !== 'noite').concat(['dia'])); rel++;
  }
  const win = { dia: [4 * 60, 23 * 60], tarde: [13 * 60, 28 * 60], noite: [18 * 60, 35 * 60] };
  const itens = [];
  for (const a of alvos.values()) {
    const p = pessoa(a.pn); const off = Math.round((Date.parse(a.data + 'T12:00:00Z') - Date.parse(DIA + 'T12:00:00Z')) / 864e5) * 1440;
    for (const t of a.tipos) {
      const [i0, i1] = win[t]; const mid = off + Math.round((i0 + i1) / 2 / 60) * 60;
      itens.push({ matricula: p.mat, om: p.om, docId: p.docId, pn: p.pn, escala: ESC[p.mat][t === 'dia' ? 'dia' : t], data: a.data, semAlocacao: true,
        ini: toTs(off + i0), fim: toTs(off + i1), intIni: toTs(mid), intFim: toTs(mid + 1), chave: a.pn + '|' + a.data + '|' + t });
    }
  }
  const datas = [...alvos.values()].map(a => a.data).sort();
  const pessoasRh = [...new Set([...alvos.values()].map(a => a.pn))].map(pn => ({ busca: pessoa(pn).nome, nomeCompleto: true, pn, de: addDia(datas[0], -1), ate: hojeBR }));
  await salvar('lote-rdo-dsond.json', { enxuto: true, itens });
  await salvar('lote-rhid-diario.json', { enxuto: true, pessoas: pessoasRh });
  await salvar('rdo-diario-alvos.json', { dia: DIA, geradoEm: new Date().toISOString(), alvos: [...alvos.values()] });
  console.log(`[preparar] dia ${DIA}${segunda ? ' · segunda: relendo o mês desde ' + desde.slice(8, 10) + '/' + desde.slice(5, 7) : ''} · pessoas ${cfg.pessoas.length} · alvos ${alvos.size} (relendo pendências ${rel}) · sondagens 4200 ${itens.filter(x => x.matricula === '4200').length} · 4300 ${itens.filter(x => x.matricula === '4300').length}`);
}

if (MODO === 'montar') {
  const A = await ler('rdo-diario-alvos.json', { alvos: [] });
  const sond = []; for (const m of ['4200', '4300']) sond.push(...((fresco(await ler(`res-dsond-${m}.json`)) || { itens: [] }).itens || []));
  const rh = fresco(await ler('res-rhid-diario.json')) || { pessoas: [] };
  // catraca por pessoa: marcações "Acesso" do balão, cada uma posta no dia mais perto da janela sondada
  const ev = {}, bloq = {}, sondOk = {};
  for (const r of sond) {
    const it = r.entrada || {}; const pn = it.pn; const k = pn + '|' + it.data; ev[pn] = ev[pn] || new Map();
    const a = fromTs(it.ini), b = fromTs(it.fim);
    const errs = (((r.sondar || {}).resposta || {}).json || {}).ErrosRonda || [];
    if (!r.minutos) { const msg = String((r.calculo || {}).erro || r.erro || (r.sondar || {}).parou || 'sem cálculo'); if (!/catraca/i.test(msg)) { bloq[k] = msg.slice(0, 160); continue; } }
    if (r.sondar && /gravou/.test(r.sondar.etapa || '')) bloq[k] = 'ATENÇÃO: o portal gravou a sondagem';
    sondOk[k] = true;
    for (const e of errs) for (const mk of e.MarcacoesRonda || []) {
      if (mk.Tipo !== 'Acesso') continue; const hm = +mk.Hora.slice(0, 2) * 60 + +mk.Hora.slice(3, 5); const base = fromTs(it.data + 'T00:00');
      const cs = [-1440, 0, 1440, 2880].map(o => base + o + hm); const dist = x => x >= a && x <= b ? 0 : Math.min(Math.abs(x - a), Math.abs(x - b));
      const t = cs.sort((x, y) => dist(x) - dist(y))[0]; ev[pn].set(t + (mk.Direcao === 'Entrada' ? 'E' : 'S'), [t, mk.Direcao === 'Entrada' ? 'E' : 'S']);
    }
  }
  // RHiD: batidas por pessoa (turno que entra à noite conta no dia da saída, como no RHiD)
  const rhP = {}, rhDia = {};
  for (const q of rh.pessoas || []) {
    if (!q.pn || (q.achados || []).length !== 1) continue; const ts = [];
    for (const d of q.dias || []) {
      rhDia[q.pn + '|' + d.data] = d; const jor = d.jornada || '';
      for (const bt of d.batidas || []) { if (!/^[ES]$/.test(bt.tipo) || bt.oculto) continue; let t = fromTs(d.data + 'T' + bt.hora);
        if (jor.startsWith('00:00') && bt.hora >= '18:00') t -= 1440; if (/^1[456]/.test(jor) && bt.hora < '08:00') t += 1440; ts.push([t, bt.tipo]); }
    }
    rhP[q.pn] = ts.sort((x, y) => x[0] - y[0]);
  }
  const turnos = [], pend = [], semReg = [], IJ = [];
  const pendDe = (a, p, motivo, extra = {}) => pend.push({ pn: p.pn, nome: p.nome, mat: p.mat, om: p.om, data: a.data, motivo, ...extra });
  for (const a of A.alvos) {
    const p = pessoa(a.pn); if (!p) continue;
    const es = [...(ev[a.pn] || new Map()).values()].sort((x, y) => x[0] - y[0] || (x[1] === 'E' ? 1 : -1));
    // agrupa em turnos (mesma lógica das rodadas manuais de 11–17/12)
    const cl = [];
    for (const [t, k] of es) {
      const c = cl[cl.length - 1];
      if (c) { const lastS = c.filter(x => x[1] === 'S').map(x => x[0]).pop(); const st = c[0][0];
        if (k === 'E' && ((lastS != null && t - lastS >= 360) || (lastS == null && t - c[c.length - 1][0] >= 840))) { cl.push([[t, k]]); continue; }
        if (k === 'S' && t - st > 1200) { cl.push([[t, k]]); continue; }
        c.push([t, k]); } else cl.push([[t, k]]);
    }
    const rts = rhP[a.pn] || []; const usados = new Set();
    const dia0 = fromTs(a.data + 'T00:00');
    const queroTurno = t0 => { const h = t0 - dia0; if (h < 0 || h >= 1440) return false; if (a.tipos.length === 1 && a.tipos[0] === 'noite') return h >= 20 * 60; if (a.data === DIA && !a.tipos.includes('noite')) return h < 20 * 60; return true; };
    const achados = [];
    for (const c of cl) {
      const Es = c.filter(x => x[1] === 'E').map(x => x[0]), Ss = c.filter(x => x[1] === 'S').map(x => x[0]);
      const cE = Es.length ? Math.min(...Es) : null, cS = Ss.length ? Math.max(...Ss) : null;
      let fora = 0, prev = null; for (const [t, k] of c) { if (k === 'S' && prev == null) prev = t; else if (k === 'E' && prev != null && cE != null && t > cE) { fora += t - prev; prev = null; } }
      const t0 = c[0][0], t1 = c[c.length - 1][0];
      let rr = rts.filter(([t]) => t >= t0 - 240 && t <= t1 + 240);
      // catraca com uma ponta só (caso de 23 e 24/12): junta o bloco inteiro do ponto que encosta no grupo (batidas a menos de 11h umas das outras),
      // senão o resto do turno (ex.: 05:00–08:01 depois da saída das 04:00) vira um segundo turno e é recusado como "já existe apontamento"
      if (rr.length && (!Es.length || !Ss.length)) {
        let i0 = rts.indexOf(rr[0]), i1 = rts.indexOf(rr[rr.length - 1]);
        while (i0 > 0 && !usados.has(rts[i0 - 1]) && rts[i0][0] - rts[i0 - 1][0] < 660) i0--;
        while (i1 < rts.length - 1 && !usados.has(rts[i1 + 1]) && rts[i1 + 1][0] - rts[i1][0] < 660) i1++;
        rr = rts.slice(i0, i1 + 1);
      }
      rr.forEach(x => usados.add(x));
      if (!queroTurno(cE ?? t0)) continue;
      achados.push({ cE, cS, fora, rr });
    }
    // ponto sem catraca
    const left = rts.filter(x => !usados.has(x)); const cl2 = [];
    for (const x of left) { const c = cl2[cl2.length - 1]; if (c && x[0] - c[c.length - 1][0] < 660) c.push(x); else cl2.push([x]); }
    for (const c of cl2) if (queroTurno(c[0][0])) achados.push({ cE: null, cS: null, fora: 0, rr: c });
    const k = a.pn + '|' + a.data; const rd = rhDia[k] || {};
    if (!sondOk[k] && bloq[k]) { pendDe(a, p, 'portal recusa o cadastro: ' + bloq[k], { reler: false }); continue; }
    if (!achados.length) {
      const ex = JSON.stringify(rd.extras || {}); const wd = new Date(a.data + 'T12:00:00Z').getUTCDay();
      if (/abon|falta|atest|folga|ferias|afast/i.test(ex) || (rd.batidas || []).length === 0 && wd % 6 === 0) { semReg.push({ pn: p.pn, nome: p.nome, om: p.om, data: a.data, obs: /abon|atest/i.test(ex) ? 'abono no RHiD' : /falta/i.test(ex) ? 'falta no RHiD' : /folga/i.test(ex) ? 'folga no RHiD' : 'fim de semana sem registro' }); continue; }
      semReg.push({ pn: p.pn, nome: p.nome, om: p.om, data: a.data, obs: 'sem catraca e sem ponto' }); continue;
    }
    for (const s of achados) {
      const rE = s.rr.length ? s.rr[0][0] : null, rS = s.rr.length > 1 ? s.rr[s.rr.length - 1][0] : null;
      const info = { pn: p.pn, nome: p.nome, mat: p.mat, om: p.om, docId: p.docId, data: a.data, cat: s.cE != null || s.cS != null ? `${s.cE != null ? toTs(s.cE).slice(11) : '?'}–${s.cS != null ? toTs(s.cS).slice(11) : '?'}` : '–',
        ponto: s.rr.length ? s.rr.map(x => toTs(x[0]).slice(11)).join(' ') : '–', fora: s.fora };
      if (p.soPendencia) { pendDe(a, p, p.soPendencia, { ...info, reler: false }); continue; }
      if (FERIADOS.has(a.data)) { pendDe(a, p, 'feriado: trabalhou, lançar só com o seu ok', { ...info, reler: false }); continue; }
      let E, S, restr = false;
      if (s.cE != null && s.cS != null) { E = s.cE; S = s.cS; } // catraca picada: primeiro o dia inteiro; o tempo fora só sai se der restrição (Gustavo 18/12)
      else if (rE != null && rS != null) {
        // trava (20/12, Carlos 18/12): o ponto juntou a saída do turno anterior com a entrada do dia (00:37–10:31). Sem catraca, só lança
        // pelo ponto se a primeira batida for entrada e a última saída, e se não começar de madrugada para quem não trabalha à noite.
        const madrugada = hOf(rE) < 5 && !(p.tipos || []).includes('noite');
        if (s.rr[0][1] !== 'E' || s.rr[s.rr.length - 1][1] !== 'S' || madrugada) { pendDe(a, p, 'ponto do RHiD com batidas fora de ordem ou entrada de madrugada (pode ser a saída do turno anterior): conferir o ponto', { ...info, reler: true }); continue; }
        E = rE; S = rS; restr = true;
      }
      else { pendDe(a, p, s.cE != null || s.cS != null ? 'catraca com só uma ponta e ponto do RHiD sem o horário completo' : 'só uma batida no ponto e nada na catraca', { ...info, reler: true }); continue; }
      if (S - E < 180) { pendDe(a, p, `dia curto (${S - E} min)`, { ...info, reler: true }); continue; }
      const h = hOf(E); const tur = h >= 20 || h < 3 ? 'noite' : h >= 13 ? 'tarde' : 'dia';
      const wd = new Date(a.data + 'T12:00:00Z').getUTCDay(); const fds = wd === 0 || wd === 6, sexta = wd === 5;
      const xyDomingo = wd === 0 && XY.has(String(p.pn));
      const esc = xyDomingo ? HE3[p.mat] : tur !== 'dia' ? ESC[p.mat][tur] : (fds || p.om === LAMINADOR) ? ESC[p.mat].dia : ESC[p.mat].dia2;
      const semAlmoco = tur !== 'dia' || sexta || fds || (/^08:00/.test(rd.jornada || '') && (h === 7 || h === 8));
      const t = { ...info, chave: k + '|' + E, tur, esc, fds, semAlmoco, restr, E, S, rE, rS, variantes: {} };
      // possível interjornada (Gustavo 19/12): entrou tarde num turno de dia porque saiu tarde no dia anterior → aviso para ele decidir (o dia é lançado normalmente)
      if (tur === 'dia' && E - dia0 >= 8 * 60 + 15) {
        const saidas = [...es.filter(x => x[1] === 'S').map(x => x[0]), ...rts.filter(x => x[1] === 'S').map(x => x[0])].filter(x => x >= dia0 - 4 * 60 && x <= dia0 + 6 * 60 && x < E - 120);
        if (saidas.length) { const sa = Math.max(...saidas); IJ.push({ pn: p.pn, nome: p.nome, mat: p.mat, om: p.om, data: a.data, saida: toTs(sa), entrada: toTs(E), fim: toTs(S), descanso: E - sa }); }
      }
      const base = { matricula: p.mat, om: p.om, docId: p.docId, pn: p.pn, escala: esc, data: a.data, semAlocacao: true };
      // almoço (Gustavo 26/12): turno sempre 1 min; ADM no sábado, domingo ou em dia de horário de turno, 1 min; ADM em dia de semana, 1 hora,
      // e só se não passar de 540 com 1 hora diminui o necessário para ficar perto de 560 (nunca menos de 1 min)
      const mD = x => ((x % 1440) + 1440) % 1440;
      const ehTurno = tur !== 'dia' || (turnoHor(E, S) && (!sexta || Math.abs(mD(E) - 480) <= 30) && (!fds || (p.tipos || []).some(x => x === 'tarde' || x === 'noite')));
      const almoco = (i, f) => { if (f - i < 360) return {};
        const c = tur === 'noite' ? fromTs(dOf(f) + 'T04:00') : tur === 'tarde' ? fromTs(dOf(i) + 'T20:00') : fromTs(dOf(i) + 'T12:00');
        if (!(i < c && c < f - 1)) return {};
        const d = f - i; const um = (ehTurno || fds || p.almoco1) ? 1 : d - 60 >= 540 ? 60 : Math.max(1, Math.min(60, d - 560)); // almoco1 no cadastro do robô: almoço sempre de 1 min (pedido de 31/12)
        return { intIni: toTs(c), intFim: toTs(c + um) }; };
      if (restr) {
        // igual à folha: com 4 batidas, o intervalo é o do ponto
        // turno ou XY (noite, tarde ou horário perto de 08–16): turno inteiro com intervalo de 1 minuto, nunca o intervalo do ponto (Gustavo 26/12)
        let iv = {};
        // sexta: só conta como turno 08–16 se entrou perto das 08 (até 30 min); o ADM de sexta entra às 07 e fica como era
        if (tur !== 'dia' || (turnoHor(E, S) && (!sexta || Math.abs((((E % 1440) + 1440) % 1440) - 480) <= 30))) { if (s.rr.length >= 4 && s.rr[1][1] === 'S') iv = { intIni: toTs(s.rr[1][0]), intFim: toTs(s.rr[1][0] + 1) }; else iv = almoco(E, S); }
        else if (s.rr.length >= 4 && !semAlmoco) {
          // almoço da folha; se com ele não passa de 540, encurta só o bastante para ficar perto de 560 (mínimo 1 min). Entrada e saída
          // ficam as do ponto e os 30 min não entram em dia com restrição (Gustavo 29/12: "Pode encurtar o almoço pra chegar nos 540")
          const i0 = s.rr[1][0], fl = s.rr[2][0] - s.rr[1][0], d = S - E; let len = fl;
          if (fl > 1 && d - fl < 540) len = Math.max(1, Math.min(fl, d - 560));
          iv = { intIni: toTs(i0), intFim: toTs(i0 + len) }; t.almFolha = fl;
        }
        else iv = almoco(E, S);
        t.variantes.P = { ...base, ini: toTs(E), fim: toTs(S), ...iv };
      } else {
        const big = { E: rE != null ? Math.min(E, rE) : E, S: rS != null ? Math.max(S, rS) : S };
        t.variantes.A = { ...base, ini: toTs(big.E), fim: toTs(big.S), ...almoco(big.E, big.S) };
        if (big.E !== E || big.S !== S) t.variantes.C = { ...base, ini: toTs(E), fim: toTs(S), ...almoco(E, S) };
        if (s.fora > 0) { const fE = fds ? E : E - 29, fS = fds ? S - s.fora : S - s.fora + 29; t.variantes.F = { ...base, ini: toTs(fE), fim: toTs(fS), ...almoco(fE, fS) }; }
        // regra dos 30 min conta a partir da catraca: nunca passar de 29 min além dela
        if (!fds) { const dE = E - 29, dS = S + 29; /* nunca além de 29 min da catraca, mesmo que o ponto mostre mais: o portal recusa */ t.variantes.D = { ...base, ini: toTs(dE), fim: toTs(dS), ...almoco(dE, dS) }; }
        // Gustavo 26/12: "Se funcionário entrou 45 min antes e saiu 45 min depois no turno ou adm, não gerar HE. Colocar no comp".
        // Horário previsto: ADM 07–17 (sexta 07–16); turno 08–16 (perto disso pelo horário), 16–24 e 00–08. Catraca dentro de 45 min de cada lado →
        // variante K na escala comp, com os 30 min (turno com intervalo de 1 min; ADM com o almoço de sempre). O decidir só usa a K se o portal
        // calcular sem HE e sem restrição; senão fica o que o robô já fazia. Fim de semana e feriado ficam como estão.
        // sábado e domingo: vale para o turno, não para o ADM (Gustavo 26/12: "Sábado e domingo no turno é a mesma coisa").
        // XY no domingo é HE3 ("No xy domingo é h3"): fica na escala HE3 com o horário real, sem a K.
        const minDia = x => ((x % 1440) + 1440) % 1440, d0 = x => x - minDia(x);
        const turnoDia = tur === 'dia' && turnoHor(E, S) && (!sexta || Math.abs(minDia(E) - 480) <= 30);
        // no fim de semana, horário de dia perto de 08–16 só conta como turno para quem faz turno (tarde ou noite no cadastro); ADM fica como está
        const fazTurno = (p.tipos || []).some(x => x === 'tarde' || x === 'noite');
        if (!xyDomingo && (!fds || tur !== 'dia' || (turnoDia && fazTurno))) {
          let pI, pF;
          if (tur === 'noite') { pI = minDia(E) >= 720 ? d0(E) + 1440 : d0(E); pF = pI + 480; }
          else if (tur === 'tarde') { pI = d0(E) + 960; pF = pI + 480; }
          else if (turnoDia) { pI = d0(E) + 480; pF = pI + 480; }
          else { pI = d0(E) + 420; pF = d0(E) + (sexta ? 960 : 1020); }
          t.previsto = toTs(pI).slice(11) + '–' + toTs(pF).slice(11);
          if (E >= pI - 45 && S <= pF + 45) {
            const kE = E - 29, kS = S + 29; // no máximo 29 min da catraca, mesmo que o ponto mostre mais (portal recusou 32 min em 26/12)
            let iv;
            if (tur !== 'dia' || turnoDia) { const mid = tur === 'noite' ? pI + 240 : tur === 'tarde' ? pI + 240 : d0(kE) + 720; iv = mid > kE && mid + 1 < kS ? { intIni: toTs(mid), intFim: toTs(mid + 1) } : {}; }
            else iv = almoco(kE, kS);
            t.variantes.K = { ...base, escala: ESC[p.mat].dia2, ini: toTs(kE), fim: toTs(kS), ...iv };
          }
        }
      }
      turnos.push(t);
    }
  }
  // abono do cliente (ABN) e home office (HOF) registrados pelo robô de documentos do RHiD (Firestore rhid_lancamentos), pedido do Gustavo 20/12:
  // lança o horário previsto com restrição (só quem tem OM) e o dia entra no rascunho do de acordo para a medição, que ELE envia.
  const AB = await abonosDoCliente(); const jaFeito = new Set(((await ler('rdo-diario-lancados.json', { itens: [] })).itens || []).filter(x => x.rds).map(x => x.pn + '|' + x.data));
  let nAb = 0;
  for (const ab of AB) {
    const p = pessoa(ab.pn); const k = ab.pn + '|' + ab.data; if (!p || jaFeito.has(k)) continue;
    const info = { pn: p.pn, nome: p.nome, mat: p.mat, om: p.om, docId: p.docId, data: ab.data, cat: '–', ponto: ab.sigla === 'HOF' ? 'home office' : 'abono do cliente', fora: 0 };
    // o horário previsto vale no lugar do que a catraca ou o ponto mostrarem nesse dia
    for (let j = turnos.length - 1; j >= 0; j--) if (turnos[j].pn === ab.pn && turnos[j].data === ab.data) turnos.splice(j, 1);
    for (let j = pend.length - 1; j >= 0; j--) if (pend[j].pn === ab.pn && pend[j].data === ab.data) pend.splice(j, 1);
    for (let j = semReg.length - 1; j >= 0; j--) if (semReg[j].pn === ab.pn && semReg[j].data === ab.data) semReg.splice(j, 1);
    const qual = ab.sigla === 'HOF' ? 'home office' : 'abono do cliente';
    const wd = new Date(ab.data + 'T12:00:00Z').getUTCDay();
    if (p.soPendencia) { pend.push({ ...info, motivo: p.soPendencia, reler: false }); continue; }
    if (wd === 0 || wd === 6 || FERIADOS.has(ab.data)) { pend.push({ ...info, motivo: `${qual} em fim de semana ou feriado: lançar só com o seu ok`, reler: false }); continue; }
    if ((p.tipos || ['dia']).every(x => x !== 'dia')) { pend.push({ ...info, motivo: `${qual} para quem trabalha à tarde ou à noite: conferir o horário previsto`, reler: false }); continue; }
    const hm = s => /^\d{2}:\d{2}/.test(s || '') ? +s.slice(0, 2) * 60 + +s.slice(3, 5) : null;
    const d0 = fromTs(ab.data + 'T00:00'); const sexta = wd === 5;
    // abono de parte do dia também vai pelo horário previsto do dia inteiro (o abono cobre a parte que faltou)
    const E = d0 + 7 * 60, S = d0 + (sexta ? 16 : 17) * 60;
    const esc = p.om === LAMINADOR ? ESC[p.mat].dia : ESC[p.mat].dia2;
    const iv = !sexta && S - E > 360 && E < d0 + 12 * 60 && S > d0 + 13 * 60 ? { intIni: toTs(d0 + 12 * 60), intFim: toTs(d0 + 13 * 60) } : {};
    const base = { matricula: p.mat, om: p.om, docId: p.docId, pn: p.pn, escala: esc, data: ab.data, semAlocacao: true };
    turnos.push({ ...info, chave: k + '|' + E, tur: 'dia', esc, fds: false, semAlmoco: sexta, restr: true, E, S, rE: null, rS: null,
      abono: { sigla: ab.sigla, autorizado_por: ab.autorizado_por || '', de_acordo_por: ab.de_acordo_por || '', de_acordo_em: ab.de_acordo_em || '', email_origem_id: ab.email_origem_id || '', pdf_drive_id: ab.pdf_drive_id || '', pdf_nome: ab.pdf_nome || '', id: ab.id },
      variantes: { P: { ...base, ini: toTs(E), fim: toTs(S), ...iv } } });
    nAb++;
  }
  const itens = [];
  for (const [i, t] of turnos.entries()) for (const [v, x] of Object.entries(t.variantes)) itens.push({ ...x, chave: i + '|' + v });
  await salvar('lote-rdo-dsim.json', { enxuto: true, itens });
  { const ant = await ler('rdo-diario-interjornada.json', { itens: [] }); const m = new Map((ant.itens || []).filter(x => x.data >= addDia(DIA, -35)).map(x => [x.pn + '|' + x.data, x]));
    for (const x of IJ) m.set(x.pn + '|' + x.data, { ...x, vistoEm: DIA }); await salvar('rdo-diario-interjornada.json', { geradoEm: new Date().toISOString(), itens: [...m.values()] }); }
  await salvar('rdo-diario-turnos.json', { dia: DIA, turnos, pend, semReg, catraca: Object.fromEntries(Object.entries(ev).map(([pn, m]) => [pn, [...m.values()].map(([t, k]) => toTs(t) + ' ' + k)])) });
  console.log(`[montar] dia ${DIA} · abono/home office pelo horário previsto ${nAb} (registros ${AB.length}) · possível interjornada ${IJ.length} · turnos ${turnos.length} (pela catraca ${turnos.filter(t => !t.restr).length}, pelo ponto com restrição ${turnos.filter(t => t.restr).length}) · pendências ${pend.length} · sem registro ${semReg.length} · simulações ${itens.length}`);
}

if (MODO === 'decidir') {
  const T = await ler('rdo-diario-turnos.json', { turnos: [], pend: [] });
  const sim = {}; for (const m of ['4200', '4300']) for (const r of ((fresco(await ler(`res-dsim-${m}.json`)) || { itens: [] }).itens || [])) sim[(r.entrada || {}).chave] = r;
  const lanc = []; const pend = T.pend.slice();
  const hasHE = m => Object.keys(m || {}).some(k => /^HE/.test(k));
  const somar = (x, de, ate) => ({ ...x, ini: toTs(fromTs(x.ini) - de), fim: toTs(fromTs(x.fim) + ate) });
  for (const [i, t] of T.turnos.entries()) {
    const R = v => sim[i + '|' + v]; const info = { pn: t.pn, nome: t.nome, mat: t.mat, om: t.om, data: t.data, cat: t.cat, ponto: t.ponto, ...(t.abono ? { abono: t.abono } : {}) };
    const tira = x => { const { chave, ...y } = x; return y; };
    if (t.restr) {
      const r = R('P'); if (!r || !r.minutos) { pend.push({ ...info, motivo: 'portal não calculou o horário do ponto: ' + String((r && ((r.calculo || {}).erro || r.erro)) || 'sem resultado').slice(0, 120), reler: true }); continue; }
      lanc.push({ ...tira(t.variantes.P), esperado: r.minutos, justificativa: t.abono ? JUSTAB(t.mat, t.abono, t.data) : JUST(t.mat), _restr: true, _info: t.almFolha != null ? { ...info, almFolha: t.almFolha } : info }); continue;
    }
    const a = R('A'), c = R('C'), d = R('D');
    if (!a || !a.minutos) { pend.push({ ...info, motivo: 'portal não calculou: ' + String((a && ((a.calculo || {}).erro || a.erro)) || 'sem resultado').slice(0, 120), reler: true }); continue; }
    let base = { x: t.variantes.A, r: a };
    if (a.calculo && a.calculo.RestricaoRonda) {
      if (c && c.minutos && !(c.calculo || {}).RestricaoRonda) base = { x: t.variantes.C, r: c };
      else if (R('F') && R('F').minutos && !(R('F').calculo || {}).RestricaoRonda) base = { x: t.variantes.F, r: R('F') };
      else { pend.push({ ...info, motivo: 'o portal deu restrição de catraca no horário da catraca', reler: true }); continue; }
    }
    let pri = { ...tira(base.x), esperado: base.r.minutos };
    const rk = R('K'); // até 45 min de cada lado do previsto: comp com os 30 min, sem HE (Gustavo 26/12); só se o portal calcular sem HE e sem restrição
    if (t.variantes.K && rk && rk.minutos && !hasHE(rk.minutos) && !(rk.calculo || {}).RestricaoRonda) { lanc.push({ ...tira(t.variantes.K), esperado: rk.minutos, _info: { ...info, comp: true } }); continue; }
    if (t.variantes.K) console.log(`[decidir] dentro dos 45 min mas ficou como antes: ${rk && rk.minutos ? (hasHE(rk.minutos) ? 'comp deu HE' : 'comp deu restrição') : 'comp não calculou'}`);
    if (!hasHE(base.r.minutos) && !t.fds && base.x === t.variantes.A) {
      if (d && d.minutos && !hasHE(d.minutos) && !(d.calculo || {}).RestricaoRonda) pri = { ...tira(t.variantes.D), esperado: d.minutos };
      else { const hn = base.r.minutos.HN || 0, falta = 540 - hn;
        if (Object.keys(base.r.minutos).length === 1 && falta > 0) { const mE = Math.max(0, 29 - (t.E - fromTs(base.x.ini))), mS = Math.max(0, 29 - (fromTs(base.x.fim) - t.S)); const e1 = Math.min(mE, falta), e2 = Math.min(mS, falta - e1); pri = { ...somar(tira(base.x), e1, e2), esperado: { HN: hn + e1 + e2 } }; } }
    }
    const rf = R('F'); let alt = null;
    if (t.variantes.F && rf && rf.minutos && !(rf.calculo || {}).RestricaoRonda && !hasHE(rf.minutos) && base.x !== t.variantes.F) alt = { ...tira(t.variantes.F), esperado: rf.minutos };
    lanc.push({ ...pri, _info: info, ...(alt ? { _alt: alt } : {}) });
  }
  // semRestricao no cadastro do robô (pedido de 31/12): dia que só sairia com restrição não é lançado, vira pendência
  for (let i = lanc.length - 1; i >= 0; i--) { const x = lanc[i]; const p = pessoa(x.pn); if (!x._restr || !p || !p.semRestricao) continue;
    lanc.splice(i, 1); pend.push({ ...x._info, motivo: 'só sairia com restrição, e essa pessoa é lançada só sem restrição', reler: true }); }
  // cadastro vencido ou vencendo em 15 dias (Treinamento Habilidade, ASO, contrato), lido no cálculo do portal: vira aviso no e-mail de pendências
  { const CV = await ler('rdo-diario-cadastro.json', { pessoas: [] }); const mapa = new Map((CV.pessoas || []).map(v => [v.pn, v]));
    const lim = addDia(hojeBR, 15);
    for (const [i, t] of T.turnos.entries()) {
      const r = ['A', 'P', 'C', 'D', 'F'].map(v => sim[i + '|' + v]).find(x => x && Array.isArray(x.restricoesCadastro)); if (!r) continue;
      const itens = r.restricoesCadastro.filter(x => /Treinamento|Aso|Contrato/i.test(x.Descricao || '') && (x.Sucesso === false || String(x.Data || '').slice(0, 10) <= lim))
        .map(x => { const d = String(x.Data || '').slice(0, 10); return { Descricao: x.Descricao, Data: d, situacao: d < hojeBR ? 'vencido' : (x.Sucesso === false ? 'pendente' : 'vence') }; });
      if (itens.length) mapa.set(t.pn, { pn: t.pn, nome: t.nome, mat: t.mat, om: t.om, itens, lidoEm: DIA }); else mapa.delete(t.pn);
    }
    await salvar('rdo-diario-cadastro.json', { geradoEm: new Date().toISOString(), pessoas: [...mapa.values()] });
    console.log(`[decidir] cadastro vencido ou vencendo: ${mapa.size}`); }
  // nunca duas pessoas na mesma OM e dia ao mesmo tempo: os lançamentos rodam um por vez, em ordem de OM e dia
  lanc.sort((x, y) => x.matricula.localeCompare(y.matricula) || x.om.localeCompare(y.om) || x.data.localeCompare(y.data) || x.pn.localeCompare(y.pn));
  await salvar('lote-rdo-dlanc.json', { enxuto: true, itens: lanc.map(({ _restr, _info, _alt, ...x }) => x) });
  await salvar('rdo-diario-decisao.json', { dia: DIA, lanc, pend, semReg: T.semReg });
  const n = m => lanc.filter(x => x.matricula === m).length;
  fs.writeFileSync('/tmp/dlanc-n.txt', `${n('4200')} ${n('4300')}\n`);
  console.log(`[decidir] lançar 4200 ${n('4200')} · 4300 ${n('4300')} (com restrição ${lanc.filter(x => x._restr).length}) · pendências ${pend.length}`);
}

if (MODO === 'retentar') {
  // catraca picada: o portal recusou o dia inteiro ("horas da catraca inferior ao informado") -> lança descontando o tempo fora (Gustavo 18/12)
  const D = await ler('rdo-diario-decisao.json', { lanc: [] });
  const idx = { 4200: 0, 4300: 0 }; const itens = [], mapa = [];
  for (const x of D.lanc) {
    const i = idx[x.matricula]++; if (!x._alt) continue;
    let r = (((fresco(await ler(`res-dlanc-${x.matricula}-${i}.json`)) || { itens: [] }).itens || [])[0]) || null;
    if (!r || (r.entrada || {}).pn !== x.pn || (r.entrada || {}).ini !== x.ini) continue;
    const L = r.lancar || {};
    if (!(L.final && L.final.NumeroConsolidacao) && /inferior ao informado/i.test(JSON.stringify(L.gravar || L))) { itens.push(x._alt); mapa.push({ mat: x.matricula, i }); }
  }
  await salvar('lote-rdo-dlanc2.json', { enxuto: true, itens }); await salvar('rdo-diario-retentar.json', { geradoEm: new Date().toISOString(), mapa });
  const n = m => itens.filter(x => x.matricula === m).length;
  fs.writeFileSync('/tmp/dlanc2-n.txt', `${n('4200')} ${n('4300')}\n`);
  console.log(`[retentar] descontando o tempo fora: 4200 ${n('4200')} · 4300 ${n('4300')}`);
}

if (MODO === 'fechar') {
  const D = await ler('rdo-diario-decisao.json', { lanc: [], pend: [], semReg: [] });
  const P = await ler('rdo-diario-pendencias.json', { itens: [] });
  const H = await ler('rdo-diario-lancados.json', { itens: [] });
  const AC = await ler('rdo-diario-de-acordo.json', { itens: [] });
  const idx = { 4200: 0, 4300: 0 }; const feitos = [], novas = D.pend.slice(); const espelho = [];
  const RT = await ler('rdo-diario-retentar.json', { mapa: [] }); const RTok = fresco(RT) || { mapa: [] };
  const idx2 = { 4200: 0, 4300: 0 }; const j2 = {}; for (const m of RTok.mapa) j2[m.mat + '|' + m.i] = idx2[m.mat]++;
  for (let x of D.lanc) {
    const i = idx[x.matricula]++; let r = (((fresco(await ler(`res-dlanc-${x.matricula}-${i}.json`)) || { itens: [] }).itens || [])[0]) || null;
    if (r && ((r.entrada || {}).pn !== x.pn || (r.entrada || {}).data !== x.data || (r.entrada || {}).ini !== x.ini)) r = null;
    const k2 = x.matricula + '|' + i;
    if (!(r && r.lancar && r.lancar.final && r.lancar.final.NumeroConsolidacao) && x._alt && k2 in j2) {
      const r2 = (((fresco(await ler(`res-dlanc2-${x.matricula}-${j2[k2]}.json`)) || { itens: [] }).itens || [])[0]) || null;
      if (r2 && (r2.entrada || {}).pn === x.pn && (r2.entrada || {}).ini === x._alt.ini) { r = r2; x = { ...x, ini: x._alt.ini, fim: x._alt.fim }; }
    }
    const L = r && r.lancar; const fin = L && L.final;
    if (fin && fin.NumeroConsolidacao) {
      const f = { ...x._info, rds: fin.NumeroConsolidacao, status: fin.Status, valor: fin.ValorTotal, min: fin.TrabalhoTotal, ini: x.ini.slice(11), fim: x.fim.slice(11), restricao: !!x._restr, em: new Date().toISOString(),
        ...(x.intIni && x.intFim ? { alm: Math.round((Date.parse(x.intFim + ':00Z') - Date.parse(x.intIni + ':00Z')) / 60000) } : {}) };
      feitos.push(f);
      if (x._restr) { AC.itens.push(f); if (!f.abono) espelho.push({ busca: f.nome, de: f.data, ate: f.data, arquivo: `folha-${f.pn}-${f.data}.pdf` }); }
    } else if (L && /já existe apontamento/.test(L.parou || '')) {
      // só conta como já lançado se o apontamento que existe cobre o horário do item; senão é um trecho que ficou de fora e vira pendência
      const tm = v => Date.parse(String(v).slice(0, 16) + ':00-03:00'); const iI = tm(x.ini), iF = tm(x.fim);
      const cobre = (L.mesmoDia || []).some(m => (m.horas || []).some(([a, b]) => tm(a) <= iI + 30 * 60000 && tm(b) >= iF - 30 * 60000));
      if (cobre) feitos.push({ ...x._info, jaLancado: true });
      else novas.push({ ...x._info, motivo: `portal já tem outro horário dessa pessoa no dia (${(L.mesmoDia || []).map(m => m.RDS).join(', ')}); faltou ${x.ini.slice(11)}–${x.fim.slice(11)}: relançar o turno inteiro`, reler: true });
    }
    else novas.push({ ...x._info, motivo: 'portal não lançou: ' + String((L && L.parou) || (r && r.erro) || 'sem resultado').slice(0, 120), reler: true });
  }
  // lista para o RH (Gustavo 19/12): dias lançados pela catraca sem nenhuma batida no RHiD (o RH confere o ponto; sem envio de e-mail até ele dizer o destinatário)
  { const RHF = await ler('rdo-diario-rh-falta.json', { itens: [] }); const m = new Map((RHF.itens || []).filter(x => x.data >= addDia(DIA, -35)).map(x => [x.pn + '|' + x.data, x]));
    for (const f of feitos) if (f.rds && !f.restricao && (f.ponto || '–') === '–') m.set(f.pn + '|' + f.data, { pn: f.pn, nome: f.nome, mat: f.mat, om: f.om, data: f.data, catraca: `${f.ini}–${f.fim}`, rds: f.rds, valor: f.valor, em: DIA });
    const L = [...m.values()].sort((a, b) => (a.nome || '').localeCompare(b.nome || '') || a.data.localeCompare(b.data));
    await salvar('rdo-diario-rh-falta.json', { geradoEm: new Date().toISOString(), itens: L });
    const ExcelJS = (await import('exceljs')).default; const wr = new ExcelJS.Workbook(); const ws = wr.addWorksheet('Lançados sem ponto');
    ws.addRow(['Funcionário', 'Matrícula', 'OM', 'Data', 'Horário na catraca (lançado)', 'RDS', 'Valor (R$)', 'O que conferir']).font = { bold: true };
    for (const x of L) ws.addRow([x.nome, x.mat, x.om, x.data.split('-').reverse().join('/'), x.catraca, x.rds, x.valor, 'Lançado pela catraca e sem batida no RHiD: acertar o ponto ou confirmar a falta']);
    [36, 10, 14, 12, 18, 16, 12, 60].forEach((w, j) => ws.getColumn(j + 1).width = w); ws.views = [{ state: 'frozen', ySplit: 1 }];
    await salvarRestrito('Para o RH - lancados sem ponto no RHiD (atualizada pelo robo).xlsx', Buffer.from(await wr.xlsx.writeBuffer()), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    console.log(`[fechar] lista para o RH: ${L.length} dia(s) lançados sem ponto nos últimos 35 dias`); }
  // planilha única: tira os dias lançados, junta os novos (a mais nova vale)
  const kk = x => x.pn + '|' + x.data;
  const ok = new Set(feitos.map(kk));
  // dias lançados à mão (fora da rodada) também saem da planilha: o registro rdo-manual-* vem do rdo-lancar (Karen e Matheus 18/12 ficaram presos aqui)
  try { const { listarRestritos } = await import('./rdo-comum.mjs'); const apag = new Set(), lm = [];
    for (const f of await listarRestritos('rdo-manual-')) { const r = await ler(f.name, null); if (!r) continue; lm.push(...(r.itens || [])); for (const e of r.excluidos || []) apag.add(e.rds); }
    for (const x of [...lm, ...(H.itens || [])]) if (x.rds && !apag.has(x.rds) && x.pn && x.data) ok.add(x.pn + '|' + x.data); } catch (e) { console.log('[fechar] registros manuais: leitura falhou'); }
  const mapa = new Map(P.itens.filter(x => !x.fixa && !ok.has(kk(x))).map(x => [kk(x) + '|' + (x.om || ''), x]));
  for (const x of novas) mapa.set(kk(x) + '|' + (x.om || ''), { ...x, atualizadoEm: DIA });
  // pendências postas à mão (arquivo restrito rdo-pendencias-fixas.json, Gustavo 22/12): ficam até sair desse arquivo, mesmo com o dia lançado
  { const FX = await ler('rdo-pendencias-fixas.json', { itens: [] }); for (const x of FX.itens || []) mapa.set(kk(x) + '|' + (x.om || ''), { ...x, fixa: true, reler: false }); }
  // fora da planilha quem foi tirado da lista (ex.: a analista; arquivo restrito rdo-pendencias-email.json)
  const cfgE = await ler('rdo-pendencias-email.json', {}); const fora = new Set(cfgE.excluirPns || []);
  P.itens = [...mapa.values()].filter(x => !fora.has(x.pn)).sort((a, b) => (a.nome || '').localeCompare(b.nome || '') || a.data.localeCompare(b.data));
  H.itens.push(...feitos.filter(f => f.rds));
  P.semRegistro = (P.semRegistro || []).filter(x => x.data >= addDia(DIA, -30) && !ok.has(kk(x))).concat(D.semReg.map(x => ({ ...x, atualizadoEm: DIA })));
  await salvar('rdo-diario-pendencias.json', P); await salvar('rdo-diario-lancados.json', H); await salvar('rdo-diario-de-acordo.json', AC);
  await salvar('lote-espelho-diario.json', { pessoas: espelho });
  // rascunho do de acordo em texto (nunca enviado pelo robô; só com o ok do Gustavo)
  { const por = new Map(); for (const f of AC.itens.filter(f => !f.abono)) { const l = por.get(f.nome) || []; l.push(f); por.set(f.nome, l); }
    const linhas = [...por.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([n, l]) => `${n}: ${l.sort((a, b) => a.data.localeCompare(b.data)).map(f => `${f.data.slice(8, 10)}/${f.data.slice(5, 7)} (${f.rds})`).join(', ')}.`);
    let txt = ['RASCUNHO, NÃO ENVIADO. Só sai com o ok do Gustavo.', 'Para: medicaoamsf@arcelormittal.com (quem tem ponto no RHiD) · Cc: adm@previneeletrica.com.br', 'Sem ponto no RHiD (abono ou falta): deixar sem destinatário.', '',
      'Assunto: De acordo - apontamentos com restrição de catraca (catraca off-line)', '', 'Prezados,', '', 'Seguem os apontamentos lançados com restrição de catraca off-line, conforme as folhas de ponto em anexo, para o de acordo:', '', ...linhas, '',
      'Folhas de ponto: arquivos folha-<PN>-<data>.pdf nesta mesma pasta.', '', 'Atenciosamente,', 'Gustavo'];
    // só interno: almoço lançado menor que o da folha para passar de 540 (Gustavo 29/12)
    const enc = AC.itens.filter(f => !f.abono && f.almFolha != null && f.alm != null && f.alm < f.almFolha).sort((a, b) => (a.nome || '').localeCompare(b.nome || '') || a.data.localeCompare(b.data));
    if (enc.length) txt.push('', '----', 'Observações internas (NÃO vão no e-mail): almoço lançado menor que o da folha para passar de 540 min:',
      ...enc.map(f => `- ${f.nome} ${f.data.slice(8, 10)}/${f.data.slice(5, 7)} (${f.rds}): almoço de ${f.alm} min, folha com ${f.almFolha} min`));
    txt = txt.join('\n');
    await salvarRestrito('Rascunho de acordo (robo).txt', txt, 'text/plain'); }
  fs.writeFileSync('/tmp/espelho-n.txt', String(espelho.length));
  // planilha (Excel) na pasta restrita
  const ExcelJS = (await import('exceljs')).default; const wb = new ExcelJS.Workbook();
  const aba = (nome, cab, linhas, larg) => { const ws = wb.addWorksheet(nome); ws.addRow(cab).font = { bold: true }; for (const l of linhas) ws.addRow(l); cab.forEach((_, j) => ws.getColumn(j + 1).width = larg[j] || 14); ws.views = [{ state: 'frozen', ySplit: 1 }]; };
  const br = d => d ? d.split('-').reverse().join('/') : '';
  // código fixo (o mesmo do e-mail de pendências), quem resolve e desde quando está aberta
  const EST = await ler('rdo-pendencias-estado.json', { codigos: {}, prox: { P: 1, R: 1 }, marcas: {}, lidas: [], reler: [] });
  const linhasP = P.itens.map(x => { const [q] = classe(x); const cd = codigo(EST, 'P', chave(x), hojeBR); return { x, q, cd }; })
    .sort((a, b) => ORDEM[a.q] - ORDEM[b.q] || (a.x.nome || '').localeCompare(b.x.nome || '') || a.x.data.localeCompare(b.x.data));
  await salvar('rdo-pendencias-estado.json', EST);
  aba('Pendências', ['Código', 'Quem resolve', 'Funcionário', 'Matrícula', 'OM', 'Data', 'Catraca', 'Ponto (RHiD)', 'Motivo', 'O que falta', 'Esperado (R$)', 'Aberta desde', 'Dias em aberto'],
    linhasP.map(({ x, q, cd }) => [cd.c, q, x.nome, x.mat, x.om, br(x.data), x.cat || '–', x.ponto || '–', x.motivo, x.oQueFalta || '', x.esperado ?? '', br(cd.desde), Math.round((Date.parse(hojeBR) - Date.parse(cd.desde)) / 864e5)]), [8, 18, 36, 10, 14, 12, 16, 22, 55, 55, 13, 12, 10]);
  aba('Sem registro', ['Funcionário', 'OM', 'Data', 'Observação'], P.semRegistro.map(x => [x.nome, x.om, br(x.data), x.obs]), [36, 14, 12, 40]);
  aba('Lançados pelo robô', ['Funcionário', 'Matrícula', 'OM', 'Data', 'Início', 'Fim', 'Minutos', 'RDS', 'Status', 'Valor (R$)', 'Com restrição'],
    H.itens.map(x => [x.nome, x.mat, x.om, br(x.data), x.ini, x.fim, x.min, x.rds, x.status, x.valor, x.restricao ? 'sim' : '']), [36, 10, 14, 12, 8, 8, 9, 16, 8, 12, 12]);
  aba('Leia-me', ['Planilha única de pendências do Portal RDO, atualizada pelo robô toda manhã'], [
    [`Última rodada: ${new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 16).replace('T', ' ')} (Brasília), dia lançado ${br(DIA)}.`],
    ['O robô lê a catraca (balão do portal, sem gravar) e o ponto do RHiD, lança o maior e envia para aprovação. Dias lançados saem desta aba; dias que não deram entram.'],
    ['Dias com restrição (sem catraca, pelo ponto) entram no rascunho do de acordo, que nunca é enviado sem o seu ok.']], [120]);
  await salvarRestrito('Pendencias RDO (atualizada pelo robo).xlsx', Buffer.from(await wb.xlsx.writeBuffer()), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  // resumo das 6h (só contagens e total)
  const lancHoje = feitos.filter(f => f.rds);
  const resumo = { em: new Date().toISOString(), dia: DIA, lancados: lancHoje.length, comRestricao: lancHoje.filter(f => f.restricao).length, valor: Math.round(lancHoje.reduce((s, f) => s + (+f.valor || 0), 0) * 100) / 100,
    jaLancados: feitos.filter(f => f.jaLancado).length, pendenciasNovas: novas.length, pendenciasTotal: P.itens.length, naoLancou: novas.filter(x => /^portal não lançou/.test(x.motivo)).length };
  try { const admin = (await import('firebase-admin')).default; const sa = F(process.env.FIREBASE_SA || '{}');
    if (sa && sa.project_id) { admin.initializeApp({ credential: admin.credential.cert(sa) }); await admin.firestore().doc('config/rdo_auto').set({ diario: resumo, ultima: { em: resumo.em, dia: hojeBR, ok: true, diario: true } }, { merge: true }); } } catch (e) { console.log('resumo não gravado:', String(e.message || e).slice(0, 80)); }
  console.log(`[fechar] dia ${DIA} · lançados ${resumo.lancados} (com restrição ${resumo.comRestricao}) · já existiam ${resumo.jaLancados} · não lançou ${resumo.naoLancou} · pendências novas ${resumo.pendenciasNovas} · total na planilha ${resumo.pendenciasTotal}`);
}
