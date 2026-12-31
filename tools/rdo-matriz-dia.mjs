// PREVINE · Atualiza a Matriz RDO do mês (rdo_matriz/{AAAA-MM}, aba do Financeiro) com o que o lançamento diário fez.
// Roda depois do rdo-diario. Lê da pasta restrita do Drive: rdo-diario-lancados.json (o que o robô lançou) e
// rdo-diario-pendencias.json (planilha única de pendências). Marca na matriz os dias lançados (verde ou com restrição),
// os dias pendentes (falta lançamento) e troca a lista de "Erros para lançar" pela planilha única atual.
// O log mostra só contagens (repositório público).
import admin from 'firebase-admin';
import { lerRestrito, listarRestritos, salvarRestrito } from './rdo-comum.mjs';

const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const GRAVAR = process.env.GRAVAR !== '0';

const hojeBR = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const ontem = new Date(Date.parse(hojeBR + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
const MES = process.env.MES || ontem.slice(0, 7);
const nk = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const J = async n => { const t = await lerRestrito(n); if (!t) return null; try { return typeof t === 'string' ? JSON.parse(t) : t; } catch { return null; } };
const brl = v => 'R$ ' + (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const LANC = new Set(['OK', 'OKN', 'MP', 'RP', 'R']);
const ABERTO = new Set(['FUT', 'X', 'SR', 'NL']);

const ref = db.doc('rdo_matriz/' + MES); const snap = await ref.get();
if (!snap.exists) {
  // sem matriz do mês: ainda assim deixa na pasta restrita os afastamentos/abonos do RHiD desse mês (para conferir conflito com o portal)
  try { const ds = (await db.collection('rhid_lancamentos').where('data', '>=', MES + '-01').where('data', '<=', MES + '-31').get()).docs.map(d => d.data());
    if (ds.length) await salvarRestrito(`rdo-matriz-rhid-${MES}.json`, JSON.stringify({ geradoEm: new Date().toISOString(), semMatriz: true, registros: ds.length,
      itens: ds.map(x => ({ nome: x.nome, pn: x.pn || '', mat: x.matCliente || '', data: x.data, sigla: x.sigla, situacao: x.situacao_rhid || '' })) }, null, 1)); } catch {}
  console.log('Sem matriz de ' + MES + ' no Firestore; nada a atualizar.'); process.exit(0); }
const M = snap.data();
const ANTES = JSON.parse(JSON.stringify(M.pessoas || [])); // para a conferência sem gravar (lista do que mudaria, só na pasta restrita)
const H = (await J('rdo-diario-lancados.json')) || { itens: [] };
const P = await J('rdo-diario-pendencias.json');
// lançamentos e exclusões feitos fora da rodada (rdo-lancar grava um registro rdo-manual-*.json a cada execução)
const EXC = [];
for (const f of await listarRestritos('rdo-manual-')) { const r = await J(f.name); if (!r) continue; H.itens = (H.itens || []).concat(r.itens || []); EXC.push(...(r.excluidos || [])); }

const porNomeOm = new Map(), porNome = new Map();
for (const p of M.pessoas || []) { porNomeOm.set(nk(p.nome) + '|' + p.om, p); if (!porNome.has(nk(p.nome))) porNome.set(nk(p.nome), p); }
// nome com pequena diferença de grafia (ex. SIVA x SILVA, sobrenome a mais): vale a única linha com os mesmos dois primeiros nomes
const doisNomes = n => nk(n).split(' ').slice(0, 2).join(' ');
const porDois = q => { const l = (M.pessoas || []).filter(p => doisNomes(p.nome) === doisNomes(q)); return l.length === 1 ? l[0] : null; };
const acha = x => porNomeOm.get(nk(x.nome) + '|' + String(x.om || '')) || porNome.get(nk(x.nome)) || (nk(x.nome).split(' ').length > 1 ? porDois(x.nome) : null);
// quem ainda não tem linha na matriz (ex. lançado por outro canal ou recém-admitido) ganha uma, em vez de ficar de fora (31/12)
const achaOuCria = x => { const p = acha(x); if (p || !nk(x.nome) || !x.om) return p;
  const novo = { login: String(x.mat || '4200'), cod: '', nome: String(x.nome).trim(), om: String(x.om), escala: '', novo: true, d: {} };
  M.pessoas.push(novo); porNomeOm.set(nk(novo.nome) + '|' + novo.om, novo); if (!porNome.has(nk(novo.nome))) porNome.set(nk(novo.nome), novo); c.novasLinhas = (c.novasLinhas || 0) + 1; return novo; };
const dia = d => String(+String(d).slice(8, 10));
// feriados do mês (Gustavo 29/12: "Se é feriado não deveria estar na conta de previsão"): os do documento e os da lista do robô
const FER = new Set(Object.keys(M.feriados || {}).map(k => String(+k)));
{ const PS = await J('rdo-diario-pessoas.json'); for (const f of (PS && PS.feriados) || []) if (String(f).slice(0, 7) === MES) FER.add(String(+String(f).slice(8, 10))); }
const espDe = (p, d) => { if (FER.has(String(+d))) return undefined; const c = p.d[d] || {}; if (c.esp) return c.esp; for (const k of [d - 7, d - 14, d + 7]) { const o = (p.d || {})[String(k)]; if (o && o.esp) return o.esp; } return undefined; };
const desde = String(M.geradoEm || '');
// cada registro (lançamento ou exclusão) entra na matriz uma vez só: a lista do que já foi aplicado fica no próprio documento.
// Antes valia só a data da última gravação, e o que era gravado enquanto esta etapa rodava se perdia (26/12).
// Matriz sem a lista (primeira vez): vale a data da última gravação, como antes.
const chaveL = x => 'L|' + x.rds + '|' + String(x.em || ''), chaveX = x => 'X|' + x.rds + '|' + String(x.em || '');
const JA = Array.isArray(M.aplicados) ? new Set(M.aplicados) : null;
const aplicado = (k, em) => JA ? JA.has(k) : !(String(em || '') > desde);
const APL = new Set();
const c = { lancados: 0, somados: 0, pendentes: 0, naoAchados: 0, conferir: 0 };

// 0) exclusões (RDS apagado para relançar): tira o valor da célula; se não sobrar nada, o dia volta a faltar lançamento
for (const x of EXC) {
  if (String(x.data || '').slice(0, 7) !== MES) continue;
  const kx = chaveX(x); if (aplicado(kx, x.em)) { APL.add(kx); continue; }
  const p = acha(x); if (!p) { c.naoAchados++; continue; }
  APL.add(kx); // exclusão consumida mesmo se a célula não tiver lançamento: não pode descontar de um relançamento depois
  const d = dia(x.data); const cel = p.d[d]; if (!cel || !LANC.has(cel.e)) continue;
  // tira primeiro da coluna do RDS apagado e o que sobrar da outra: a célula pode ter guardado o valor na outra coluna (Viana 11 e 16/12)
  { const k = x.restricao ? 'r' : 's', o = k === 'r' ? 's' : 'r'; let falta = +x.valor || 0;
    for (const q of [k, o]) { if (!(falta > 0.009)) break; const v = +cel[q] || 0, t = Math.min(v, falta); cel[q] = +(v - t).toFixed(2); falta = +(falta - t).toFixed(2); if (!(cel[q] > 0)) delete cel[q]; } }
  cel.med = Math.max(0, (+cel.med || 0) - (+x.min || 0));
  if (!(+cel.s > 0) && !(+cel.r > 0)) p.d[d] = { e: 'X', n: `Excluído para relançar (${x.rds}).`, ...(cel.esp ? { esp: cel.esp } : {}) };
  else cel.n = `${cel.n || ''} Excluído ${x.rds}.`.trim();
  c.excluidos = (c.excluidos || 0) + 1;
}
// 1) o que o robô lançou (soma os RDS do mesmo dia)
const grupos = new Map();
// RDS apagado só esconde o que foi lançado antes da exclusão (o portal pode dar o mesmo número ao relançamento)
const apagadoEm = new Map(); for (const x of EXC) if (String(x.em || '') > (apagadoEm.get(x.rds) || '')) apagadoEm.set(x.rds, String(x.em || ''));
const apagado = x => apagadoEm.has(x.rds) && String(x.em || '') < apagadoEm.get(x.rds);
for (const x of H.itens || []) {
  if (!x.rds || String(x.data || '').slice(0, 7) !== MES) continue;
  if (apagado(x)) { APL.add(chaveL(x)); continue; }
  const p = achaOuCria(x); if (!p) { c.naoAchados++; continue; }
  APL.add(chaveL(x));
  const k = p.nome + '|' + p.om + '|' + x.data; const g = grupos.get(k) || { p, data: x.data, itens: [] }; g.itens.push(x); grupos.set(k, g);
}
// o mesmo RDS registrado duas vezes (outra gravação, outro horário) entra uma vez só (Fabio 07 e 08/12 somados em dobro):
// fica o registro mais novo de cada RDS; e um RDS já somado antes só volta a somar se tiver sido apagado depois
const jaRds = new Map(); if (JA) for (const k of JA) if (k.startsWith('L|')) { const i = k.indexOf('|', 2), r = k.slice(2, i), em = k.slice(i + 1); if (em > (jaRds.get(r) || '')) jaRds.set(r, em); }
const repetido = x => jaRds.has(x.rds) && String(x.em || '') !== jaRds.get(x.rds) && !((apagadoEm.get(x.rds) || '') > jaRds.get(x.rds));
const umPorRds = l => [...new Map(l.slice().sort((a, b) => String(a.em || '').localeCompare(String(b.em || ''))).map(x => [x.rds, x])).values()];
for (const g of grupos.values()) {
  const d = dia(g.data); const cel = g.p.d[d] || (g.p.d[d] = { e: 'FUT' });
  // célula acertada à mão (nota com o número do RDS) já tem esse RDS: não soma de novo (Maike, 31/12)
  const naNota = x => String(cel.n || '').includes(x.rds) && !String(cel.n || '').includes('Excluído ' + x.rds);
  const novos = umPorRds(LANC.has(cel.e) ? g.itens.filter(x => !aplicado(chaveL(x), x.em) && !repetido(x) && !naNota(x)) : g.itens);
  if (!novos.length) continue;
  const base = LANC.has(cel.e) ? { s: +cel.s || 0, r: +cel.r || 0, med: +cel.med || 0 } : { s: 0, r: 0, med: 0 };
  for (const x of novos) { if (x.restricao) base.r += +x.valor || 0; else base.s += +x.valor || 0; base.med += +x.min || 0; }
  const restr = base.r > 0;
  const esp = espDe(g.p, +d);
  g.p.d[d] = Object.assign({ e: restr ? (base.s > 0 ? 'R' : 'R') : 'OK', n: `${brl(base.s + base.r)}. Lançado ${novos.some(x => x.manual) ? 'à mão' : 'pelo robô'} (${novos.map(x => x.rds).join(', ')})${restr ? ', com restrição pelo ponto' : ''}. Comparação com o ponto do RHiD na próxima leitura.`, med: base.med }, base.s ? { s: +base.s.toFixed(2) } : {}, base.r ? { r: +base.r.toFixed(2) } : {}, esp ? { esp } : {});
  LANC.has(cel.e) ? c.somados++ : c.lancados++;
}
// 2) pendências do robô: dia sem lançamento vira "falta lançamento" com o motivo
let ate = String(M.dadosAte || '');
for (const x of (P && P.itens) || []) {
  if (String(x.data || '').slice(0, 7) !== MES) continue;
  const p = achaOuCria(x); if (!p) { c.naoAchados++; continue; }
  const d = dia(x.data); const cel = p.d[d] || { e: 'FUT' };
  if (!ABERTO.has(cel.e)) continue;
  const esp = x.esperado || espDe(p, +d);
  p.d[d] = Object.assign({ e: 'X', n: `${x.motivo || 'Pendente'}${x.oQueFalta ? '. ' + x.oQueFalta : ''}` }, esp ? { esp } : {}); c.pendentes++;
}
for (const x of [...(H.itens || []), ...((P && P.itens) || [])]) if (String(x.data || '').slice(0, 7) === MES && x.data > ate) ate = x.data;
// 2b) atestado, afastamento, férias, folga, home office e abono lançados no RHiD (robô rhid-documentos grava rhid_lancamentos; aqui só leitura)
//     Gustavo 20/12: "Esses atestados/afastamentos e abonos tem que ter um link com a matriz de apontamentos".
{ const NOME = { ATM: 'Atestado médico', AFI: 'Afastamento INSS', FER: 'Férias', FOL: 'Folga (banco de horas)', HOF: 'Home office', ABN: 'Abono do cliente' };
  M.estados = M.estados || {};
  if (!M.estados.AJ) M.estados.AJ = { txt: 'AJ', cor: '#e0e7ff', fonte: '#3730a3', nome: 'Ausência justificada', desc: 'Atestado, afastamento INSS, férias ou folga de banco de horas lançado no RHiD' };
  if (!M.estados.AB) M.estados.AB = { txt: 'AB', cor: '#fef3c7', fonte: '#92400e', nome: 'Abono', desc: 'Abono do cliente ou home office: lançar o horário previsto com restrição e pedir o de acordo' };
  let docs = []; try { docs = (await db.collection('rhid_lancamentos').where('data', '>=', MES + '-01').where('data', '<=', MES + '-31').get()).docs.map(d => d.data()); } catch (e) { console.log('rhid_lancamentos: leitura falhou'); }
  const porNomeMat = new Map(), porCod = new Map(); for (const p of M.pessoas || []) { porNomeMat.set(nk(p.nome), p); if (p.cod) porCod.set(String(p.cod), p); }
  c.rhid = 0; const conflitos = [], fora = [], entraram = [];
  for (const x of docs) {
    const sig = String(x.sigla || '').toUpperCase(); if (!NOME[sig] || !x.data) continue;
    if (/reprov|cancel|recus|exclu/i.test(String(x.situacao_rhid || ''))) continue;
    const pref = () => { const n = nk(x.nome); if (n.length < 12) return null; const l = (M.pessoas || []).filter(q => nk(q.nome).startsWith(n)); return l.length === 1 ? l[0] : null; }; // RHiD corta nomes longos
    const p = porCod.get(String(x.pn || '')) || porNomeMat.get(nk(x.nome)) || pref(); if (!p) { c.naoAchados++; fora.push({ nome: x.nome, data: x.data, sigla: sig, cod: String(x.pn || x.matCliente || '') }); continue; }
    const d = dia(x.data); const cel = p.d[d] || { e: 'FUT' };
    entraram.push({ nome: p.nome, data: x.data, sigla: sig, antes: cel.e });
    if (LANC.has(cel.e)) conflitos.push({ nome: p.nome, data: x.data, sigla: sig, estado: cel.e, nota: String(cel.n || '').slice(0, 160) });
    const quem = x.autorizado_por ? ` Autorizado por ${x.autorizado_por}.` : '';
    const parcial = x.dia_inteiro === false && x.hora_inicio ? ` (${x.hora_inicio}–${x.hora_fim || ''})` : '';
    if (LANC.has(cel.e)) { if (!String(cel.n || '').includes(NOME[sig])) cel.n = `${cel.n || ''} ${NOME[sig]} no RHiD${parcial}.`.trim(); c.rhid++; continue; }
    // abono do cliente e home office (Gustavo 20/12): lançar o horário previsto com restrição e pedir o de acordo
    if (sig === 'ABN' || sig === 'HOF') p.d[d] = Object.assign({ e: 'AB', n: `${NOME[sig]}${parcial} no RHiD.${quem} Lançar o horário previsto com restrição e pedir o de acordo.` }, cel.esp ? { esp: cel.esp } : {});
    else p.d[d] = { e: 'AJ', n: `${NOME[sig]}${parcial} no RHiD.` };
    c.rhid++;
  }
  c.conflitos = conflitos.length;
  // quem passou o mês (ou boa parte dele) afastado e não tem linha na matriz ganha uma linha só com os dias justificados
  // (Gustavo 20/12: "Sim, pôr a linha"), no grupo "Afastados no mês", para ficar claro por que não há lançamento
  { const g = new Map(); for (const x of fora) if (NOME[x.sigla] && x.sigla !== 'ABN' && x.sigla !== 'HOF') { const l = g.get(x.nome) || []; l.push(x); g.set(x.nome, l); }
    c.afastLinhas = 0;
    for (const [nome, l] of g) {
      if (l.length < 5) continue; l.sort((a, b) => a.data.localeCompare(b.data));
      const sig = [...new Set(l.map(x => x.sigla))].map(k => NOME[k]).join(' e ');
      const row = { nome, om: `${sig} ${l[0].data.slice(8, 10)}/${l[0].data.slice(5, 7)}–${l[l.length - 1].data.slice(8, 10)}/${l[l.length - 1].data.slice(5, 7)}`, login: 'Afastados no mês', cod: l[0].cod, afast: true, d: {} };
      for (const x of l) row.d[dia(x.data)] = { e: 'AJ', n: `${NOME[x.sigla]} no RHiD.` };
      M.pessoas.push(row); c.afastLinhas++; c.rhid += l.length; c.naoAchados -= l.length;
    } }
  // lista com nomes só na pasta restrita (repositório público): dias com afastamento no RHiD que já têm lançamento no portal
  try { await salvarRestrito(`rdo-matriz-rhid-${MES}.json`, JSON.stringify({ geradoEm: new Date().toISOString(), registros: docs.length, conflitos, entraram, foraDaMatriz: fora }, null, 1)); } catch {}
}
// 3) dias que já passaram e seguem em branco: folga se a semana anterior era folga; senão "ainda não conferido"
for (const p of M.pessoas || []) for (let k = 1; k <= +ate.slice(8, 10); k++) { const o = p.d[String(k)]; if (o && o.e === 'FUT' && FER.has(String(k))) { p.d[String(k)] = { e: 'FER', n: ((M.feriados || {})[String(k)] || 'Feriado') + ': sem lançamento, fora do esperado' }; continue; } if (o && o.e === 'FUT') { const ant = p.d[String(k - 7)]; if (ant && (ant.e === 'FG' || ant.e === 'DS')) { p.d[String(k)] = { e: ant.e }; continue; } const esp = espDe(p, k); p.d[String(k)] = Object.assign({ e: 'NL', n: 'O robô ainda não conferiu este dia' }, esp ? { esp } : {}); c.conferir++; } }
// 3b) feriado fora do esperado pela escala: quem não trabalhou sai da conta; quem trabalhou conta pelo que foi lançado
let ferTira = 0, ferN = 0;
for (const p of M.pessoas || []) for (const k of FER) { const o = (p.d || {})[k]; if (!o) continue; const lan = (+o.s || 0) + (+o.r || 0);
  if (lan > 0) { if (o.esp !== +lan.toFixed(2)) { ferTira += (+o.esp || 0) - lan; o.esp = +lan.toFixed(2); } continue; }
  if (o.esp) { ferTira += +o.esp; ferN++; delete o.esp; }
  if (o.e === 'NL') { o.e = 'FER'; o.n = ((M.feriados || {})[k] || 'Feriado') + ': sem lançamento, fora do esperado'; } }
console.log(`Feriados ${[...FER].sort((a, b) => a - b).join(', ') || '-'}: ${ferN} células sem lançamento saíram do esperado; esperado ajustado em ${brl(-ferTira)}`);
// 4) totais por dia (o rodapé e os indicadores da tela somam as células; aqui só o resumo)
const dias = {};
for (const p of M.pessoas || []) for (const [k, o] of Object.entries(p.d || {})) { const t = dias[k] || (dias[k] = { s: 0, r: 0, esp: 0, falta: 0, menor: 0 }); t.s += +o.s || 0; t.r += +o.r || 0; t.esp += +o.esp || 0; if (o.e === 'X') t.falta++; if (o.e === 'MP' || o.e === 'RP') t.menor++; }
for (const t of Object.values(dias)) { t.s = +t.s.toFixed(2); t.r = +t.r.toFixed(2); t.esp = +t.esp.toFixed(2); }
M.dias = dias; M.dadosAte = ate; M.geradoEm = new Date().toISOString();
M.aplicados = [...APL].sort(); // só os registros do mês que ainda existem (a lista não cresce sem fim)
// 5) Erros para lançar = planilha única do robô (a falta/abono e o "fora por regra" seguem os da última montagem)
if (P && Array.isArray(P.itens)) {
  M.pend = Object.assign({}, M.pend || {}, { linhas: P.itens.map(x => ({ nome: x.nome, mat: String(x.mat || ''), om: String(x.om || ''), data: x.data, cat: x.cat || '–', ponto: x.ponto || '–', motivo: x.motivo || '', oQueFalta: x.oQueFalta || '', esperado: x.esperado ?? null })),
    fonte: 'Planilha única de pendências do robô, atualizada em ' + new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 16).replace(/(\d{4})-(\d\d)-(\d\d)T/, '$3/$2 às ') });
}
const bytes = Buffer.byteLength(JSON.stringify(M));
console.log(`Matriz ${MES}: ${c.rhid || 0} do RHiD (atestado/abono/férias…; ${c.conflitos || 0} já com lançamento no mesmo dia; ${c.afastLinhas || 0} linha(s) de afastados), ${c.excluidos || 0} exclusões, ${APL.size} registros aplicados no total, ${c.lancados} dias lançados novos, ${c.novasLinhas || 0} linhas novas, ${c.somados} somados, ${c.pendentes} pendentes marcados, ${c.conferir} a conferir, ${c.naoAchados} fora da matriz; pendências ${(M.pend && M.pend.linhas || []).length}; dados até ${ate}; ${bytes} bytes`);
if (bytes > 950000) { console.log('Documento grande demais; nada gravado.'); process.exit(1); }
if (!GRAVAR) {
  const ant = new Map(ANTES.map(p => [p.nome + '|' + p.om, p])), mud = [];
  for (const p of M.pessoas || []) { const a = ant.get(p.nome + '|' + p.om); for (const [k, o] of Object.entries(p.d || {})) { const v = a && a.d[k];
    if (!v || v.e !== o.e || (+v.s || 0) !== (+o.s || 0) || (+v.r || 0) !== (+o.r || 0)) mud.push({ nome: p.nome, om: p.om, dia: k, linhaNova: !a, antes: v ? { e: v.e, s: v.s, r: v.r } : null, depois: { e: o.e, s: o.s, r: o.r, n: String(o.n || '').slice(0, 160) } }); } }
  try { await salvarRestrito(`rdo-matriz-dia-conferencia-${MES}.json`, JSON.stringify({ geradoEm: new Date().toISOString(), mudancas: mud }, null, 1)); } catch {}
  console.log(`Só conferência (GRAVAR=0): nada gravado; ${mud.length} células mudariam (lista na pasta restrita).`); process.exit(0); }
await ref.set(M);
try { await salvarRestrito(`matriz-atual-${MES}.json`, JSON.stringify(M)); } catch {} // cópia só para conferência (pasta restrita)
console.log('Gravado rdo_matriz/' + MES);
