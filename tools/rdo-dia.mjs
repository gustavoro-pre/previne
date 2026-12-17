// PREVINE · Portal RDO automático (contratos 4200 e 4300) — por enquanto SÓ SIMULA (pedido do Gustavo 17/12: 3 manhãs simulando; com erro, não passa para lançar).
// MODO=montar: monta o lote do dia anterior e relê os pendentes dos últimos 7 dias a partir da lista de ativos com OM (med_lista), da roleta e do RHiD (med_mes).
//   Pendente = pessoa ativa com OM, passou na roleta (entrada e saída) e não tem apontamento válido no portalRDO nesse dia.
//   Regras do Gustavo: sem HE, buscar 540 min (30 min de tolerância + 60 de almoço); com HE, o horário da catraca, sem tolerância.
//   Dia com restrição (uma passagem só, acesso negado, fora da base, horas abaixo da tolerância, sem OM/escala, reprovado) vira RASCUNHO de pedido de de acordo
//   (arquivo restrito no Drive), nunca enviado.
//   Grava na pasta restrita: lote-rdo-auto-4200.json, lote-rdo-auto-4300.json e rdo-rascunhos-de-acordo-<data>.json.
// MODO=resumo: lê o resultado da simulação (sim-auto-<mat>-<data>.json) e grava as contagens em config/rdo_auto (vai para o resumo das 6h).
// Repositório público: o log mostra só contagens.
import admin from 'firebase-admin';
import { salvarRestrito, lerRestrito } from './rdo-comum.mjs';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(1); }
admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const MODO = process.env.MODO || 'montar';
const MATS = ['4200', '4300'];
const MAX = +(process.env.MAX || 60); // itens por contrato por manhã
const hojeBR = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const diaMenos = n => new Date(Date.parse(hojeBR + 'T12:00:00Z') - n * 864e5).toISOString().slice(0, 10);
const ref = db.doc('config/rdo_auto');

if (MODO === 'montar') {
  const nk = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  // lista de ativos com OM: a do mês mais recente
  const todasL = (await db.collection('med_lista').get()).docs;
  console.log('[diag] med_lista:', todasL.map(d => d.id.replace(/[^\d-]/g, '') + '=' + Object.keys(d.data().pessoas || d.data().p || {}).length).join(' '));
  const ls = todasL.filter(d => (d.data().mes || d.id) <= hojeBR.slice(0, 7) && Object.keys(d.data().pessoas || {}).length).sort((a, b) => String(b.data().mes || b.id).localeCompare(String(a.data().mes || a.id)))[0];
  const L = ls ? (ls.data().pessoas || {}) : {};
  const contrato = li => { const t = nk([li.unidade, li.area, li.subarea].join(' ')); return /TREFIL/.test(t) ? '4300' : /RESEND/.test(t) ? '4200' : /BARRA|\bBM\b/.test(t) ? '4100' : ''; };
  const locDe = c => c === '4200' ? 'RES' : c ? 'BM' : '';
  const ativo = li => !/DESLIG|DEMIT|AFAST|FERIAS|INATIV|CANCEL/.test(nk(li.status));
  const dias = Array.from({ length: 7 }, (_, k) => diaMenos(k + 1)); // D-1 primeiro
  const meses = [...new Set(dias.map(d => d.slice(0, 7)))];
  const MM = {}; for (const m of meses) (await db.collection('med_mes').where('mes', '==', m).get()).forEach(d => MM[d.id] = d.data());
  { let r = 0, m = 0; for (const o of Object.values(MM)) for (const [dd, x] of Object.entries(o.dias || {})) if (dias.includes(o.mes + '-' + dd)) { if (x.rol) r++; if (x.med) m++; }
    console.log('[diag] med_mes docs', Object.keys(MM).length, '· pessoa-dia na janela: roleta', r, '· medição', m); var ROL_JANELA = r; }
  const cfg = Object.assign({ almocoMin: 60 }, (await db.doc('med_cfg/geral').get()).data() || {});
  const regras = JSON.parse((await lerRestrito('rdo-regras.json').catch(() => null)) || '{}'); // opcional: { escalaPadrao: { "4200": "...", "4300": "..." } }
  const hm = s => { const m = /^(\d{1,2}):(\d{2})/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : null; };
  const z2 = n => String(n).padStart(2, '0');
  const ts = (d, min) => { const dd = new Date(Date.parse(d + 'T12:00:00Z') + Math.floor(min / 1440) * 864e5).toISOString().slice(0, 10); const m = ((min % 1440) + 1440) % 1440; return `${dd}T${z2(Math.floor(m / 60))}:${z2(m % 60)}`; };
  const lotes = { 4200: [], 4300: [] }; const rasc = []; const c = { pessoas: 0, semContrato: 0, contrato4100: 0, pessoaDia: 0, jaApontado: 0, semRoleta: 0, pendentes: 0, comHE: 0, semHE: 0, rascunhos: 0, comRhid: 0, motivos: {} };
  const rascunho = (o, motivo) => { rasc.push({ ...o, motivo, texto: `Solicito o de acordo para o apontamento de ${o.nome} (PN ${o.pn}) em ${o.data.split('-').reverse().join('/')}, OM ${o.om || '—'}: ${motivo}. Catraca: ${o.catraca || '—'}.` }); c.rascunhos++; c.motivos[motivo] = (c.motivos[motivo] || 0) + 1; };
  for (const [pn, li] of Object.entries(L)) {
    if (!ativo(li)) continue; c.pessoas++;
    const mat = contrato(li); if (!mat) { c.semContrato++; continue; } if (mat === '4100') { c.contrato4100++; continue; }
    for (const d of dias) {
      const x = ((MM[d.slice(0, 7) + '_' + pn] || {}).dias || {})[d.slice(8, 10)] || {}; c.pessoaDia++;
      const med = x.med || null; const rol = x.rol || null;
      if (med && med.n > 0) { c.jaApontado++; continue; }
      if (!rol || (!rol.e && !rol.neg)) { c.semRoleta++; continue; }
      c.pendentes++; if (x.pto && x.pto.h) c.comRhid++;
      const base = { matricula: mat, pn, nome: li.nome || '', om: String(li.om || '').replace(/\D/g, ''), data: d, catraca: `${rol.e || '?'}–${rol.s || '?'}` };
      if (med && med.nRep) { rascunho(base, 'apontamento reprovado no portal (tratar antes de relançar)'); continue; }
      if (!base.om) { rascunho(base, 'sem OM na lista do mês'); continue; }
      if (rol.neg) { rascunho(base, 'acesso negado na catraca'); continue; }
      if (rol.so1 || !rol.s) { rascunho(base, 'só uma passagem na catraca (sem entrada ou saída)'); continue; }
      if (rol.loc && rol.loc !== locDe(mat)) { rascunho(base, 'trabalhou fora da unidade da base'); continue; }
      const e = hm(rol.e); let s = hm(rol.s); if (s <= e) s += 1440;
      const alm = +cfg.almocoMin || 60; const liq = s - e - alm;
      if (liq < 540 - 30) { rascunho(base, `horas abaixo da tolerância (${Math.floor(liq / 60)}h${z2(liq % 60)} líquidas na catraca)`); continue; }
      const he = liq > 540 + 30; he ? c.comHE++ : c.semHE++;
      const fim = he ? s : e + 540 + alm; // sem HE: 540 min + almoço; com HE: saída da catraca
      const ii = e <= 11 * 60 && fim >= 14 * 60 ? 12 * 60 : e + Math.round((fim - e - alm) / 2 / 30) * 30;
      lotes[mat].push({ matricula: mat, om: base.om, pn, nome: base.nome, escala: 'auto', escalaPadrao: (regras.escalaPadrao || {})[mat] || undefined, data: d,
        ini: ts(d, e), fim: ts(d, fim), intIni: ts(d, ii), intFim: ts(d, ii + alm), comHE: he, liquidoCatraca: liq, rhidH: x.pto && x.pto.h || null });
    }
  }
  const usados = {};
  for (const m of MATS) { lotes[m].sort((a, b) => b.data.localeCompare(a.data)); usados[m] = { pendentes: lotes[m].length, noLote: Math.min(MAX, lotes[m].length), dMenos1: lotes[m].filter(x => x.data === dias[0]).length };
    await salvarRestrito(`lote-rdo-auto-${m}.json`, JSON.stringify({ enxuto: true, janelaDias: 365, geradoEm: new Date().toISOString(), itens: lotes[m].slice(0, MAX) }, null, 1)); }
  await salvarRestrito(`rdo-rascunhos-de-acordo-${hojeBR}.json`, JSON.stringify({ geradoEm: new Date().toISOString(), aviso: 'Rascunhos. Nada foi enviado.', itens: rasc }, null, 1));
  const montagem = { em: new Date().toISOString(), dia: dias[0], lista: ls ? ls.id : null, roletaNaJanela: ROL_JANELA, ...c, lotes: usados };
  await ref.set({ montagem }, { merge: true });
  console.log(`[montar] lista ${ls ? ls.id : '-'} · pessoas ativas ${c.pessoas} · sem contrato ${c.semContrato} · 4100 ${c.contrato4100} · pendentes ${c.pendentes} · com HE ${c.comHE} · sem HE ${c.semHE} · rascunhos ${c.rascunhos} · com RHiD ${c.comRhid} · lote 4200 ${usados[4200].noLote}/${usados[4200].pendentes} · lote 4300 ${usados[4300].noLote}/${usados[4300].pendentes}`);
}

if (MODO === 'resumo') {
  const est = (await ref.get()).data() || {};
  const sim = {}; let ok = true;
  for (const m of MATS) {
    const lote = JSON.parse((await lerRestrito(`lote-rdo-auto-${m}.json`)) || '{"itens":[]}');
    const raw = await lerRestrito(`sim-auto-${m}-${hojeBR}.json`);
    if (!lote.itens.length) { sim[m] = { itens: 0 }; continue; }
    if (!raw) { sim[m] = { itens: lote.itens.length, semResultado: true }; ok = false; continue; }
    const R = JSON.parse(raw); const it = R.itens || [];
    const erros = {}; let calc = 0, ronda = 0, hn = 0, he = 0;
    for (const x of it) {
      if (x.erro || !x.minutos) { const k = String(x.erro || 'sem cálculo').split(':')[0].slice(0, 60); erros[k] = (erros[k] || 0) + 1; continue; }
      calc++; if (x.calculo && x.calculo.RestricaoRonda) ronda++;
      for (const [t, v] of Object.entries(x.minutos)) /^HN/.test(t) ? hn += +v : /^HE/.test(t) ? he += +v : 0;
    }
    sim[m] = { itens: it.length, calculados: calc, comRestricaoCatraca: ronda, erros, hn, he };
    if (Object.keys(erros).length || it.length < lote.itens.length) ok = false;
  }
  const falhouJob = process.env.SIM_STATUS && !/success/.test(process.env.SIM_STATUS);
  if (falhouJob) ok = false;
  const hist = (est.historico || []).filter(h => h.dia !== hojeBR); hist.push({ dia: hojeBR, ok });
  let seguidas = 0; for (const h of hist.slice().reverse()) { if (!h.ok) break; seguidas++; }
  await ref.set({ ultima: { em: new Date().toISOString(), dia: hojeBR, ok, sim }, historico: hist.slice(-30), manhasOkSeguidas: seguidas, lancar: false }, { merge: true });
  console.log(`[resumo] manhã ${ok ? 'sem erro' : 'COM ERRO'} · seguidas sem erro ${seguidas} · ` + MATS.map(m => `${m}: ${sim[m].calculados ?? 0}/${sim[m].itens}`).join(' · '));
}
