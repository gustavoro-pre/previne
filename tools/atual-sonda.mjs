// Sonda só de leitura: datas e contagens das fontes de cada tela (nenhum nome, nenhum valor).
import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA)) }); const db = admin.firestore();
const T = v => v && v.toDate ? v.toDate().toISOString() : v;
const ler = async p => (await db.doc(p).get()).data() || null;
const p = (k, v) => console.log('[s]', k, JSON.stringify(v));
const chaves = o => o ? Object.keys(o).slice(0, 25) : null;
for (const c of (await db.collection('cache').select('em', 'docs').get()).docs) if (!/_\d+$/.test(c.id)) p('cache/' + c.id, [T(c.data().em), c.data().docs]);
for (const k of ['roleta_imp', 'medicao_imp', 'bm_import', 'inventario_estado', 'analise_med', 'resumo_diario', 'rdo_auto', 'concil_ultima', 'inv_blocos', 'rodadas']) { const x = await ler('config/' + k); if (!x) { p('config/' + k, null); continue; }
  const o = {}; for (const [a, b] of Object.entries(x)) { if (/feitos/.test(a)) o[a] = Object.keys(b).length; else if (typeof b === 'string' && /^\d{4}-/.test(b)) o[a] = b; else if (k === 'rodadas') o[a] = [b.em, b.status, b.evento]; else if (b && b.em) o[a] = b.em; else if (a === 'cont') o[a] = Object.fromEntries(Object.entries(b).filter(([, v]) => typeof v === 'number')); else o[a] = typeof b; } p('config/' + k, o); }
const mesA = new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 7), mA = new Date(Date.parse(mesA + '-01') - 864e5).toISOString().slice(0, 7);
for (const m of [mA, mesA]) { const u = { rol: '', med: '', pto: '' }, impE = {}; const q = await db.collection('med_mes').where('mes', '==', m).get();
  q.forEach(d => { const x = d.data(); for (const [dd, v] of Object.entries(x.dias || {})) for (const k in u) if (v && v[k] && dd > u[k]) u[k] = dd; for (const k of Object.keys(x)) if (/^imp_/.test(k) && x[k] && x[k].em > (impE[k] || '')) impE[k] = x[k].em; }); p('med_mes ' + m, [q.size, u, impE]); }
{ const q = await db.collection('rh_ponto').limit(400).get(); let mx = ''; const ks = new Set(); q.forEach(d => { const x = d.data(); Object.keys(x).forEach(k => ks.add(k)); const e = T(x.em) || T(x.atualizadoEm) || ''; if (typeof e === 'string' && e > mx) mx = e; if (d.id[0] === '_') p('rh_ponto/' + d.id, Object.fromEntries(Object.entries(x).filter(([, v]) => typeof T(v) === 'string').map(([a, v]) => [a, String(T(v)).slice(0, 30)]))); }); p('rh_ponto', [q.size, mx, [...ks]]); }
for (const c of ['situacao_robo', 'abs_robo']) { const q = await db.collection(c).get(); const o = {}; q.forEach(d => { if (d.id[0] === '_' || c === 'abs_robo') o[d.id] = Object.fromEntries(Object.entries(d.data()).map(([a, v]) => [a, typeof T(v) === 'string' && /^\d{4}-/.test(T(v)) ? T(v) : typeof v])); }); p(c, [q.size, o]); }
{ const q = await db.collection('folha_imp').get(); p('folha_imp', q.docs.map(d => [d.id, T(d.data().em)]).sort().slice(-6)); }
{ const q = await db.collection('contracheques').orderBy('comp', 'desc').limit(1).get().catch(e => null); p('contracheques', q && q.docs.map(d => [d.data().comp, T(d.data().em || d.data().criadoEm)])); }
{ const q = await db.collection('fin_resumo').orderBy('data', 'desc').limit(2).get(); p('fin_resumo', q.docs.map(d => [d.id, T(d.data().atualizadoEm)])); }
{ const q = await db.collection('rdo_matriz').get(); p('rdo_matriz', q.docs.map(d => [d.id, T(d.data().geradoEm)])); }
{ const q = await db.collection('bm_import').select('lidoEm', 'mod').get(); let a = '', b = ''; q.forEach(d => { const x = d.data(); if (x.lidoEm > a) a = x.lidoEm; if (x.mod > b) b = x.mod; }); p('bm_import', [q.size, a, b]); }
{ const q = await db.collection('hh_import').select('lidoEm', 'mod').get(); let a = '', b = ''; q.forEach(d => { const x = d.data(); if (x.lidoEm > a) a = x.lidoEm; if (x.mod > b) b = x.mod; }); p('hh_import', [q.size, a, b]); }
for (const c of ['push_estado']) { const q = await db.collection(c).get(); q.forEach(d => p(c + '/' + d.id, [d.updateTime.toDate().toISOString()])); }
for (const c of 'funcionarios treinamentos trein_ext trein_tipos entregas ferramentas cautelas epis kits matriculas padrao_reg folha'.split(' ')) { const n = (await db.collection(c).count().get()).data().count; const q = await db.collection(c).orderBy('_upd', 'desc').limit(1).get(); p('upd ' + c, [n, q.docs.map(d => T(d.data()._upd))[0]]); }
for (const c of 'admissoes envios_contab contab_mail desligamentos avaliacoes advertencias campo ocorrencias pedidos veiculos abastecimentos manutencoes fin_aprov legais licencas vagas apadrinhamento matriz_funcao listas_presenca cursos padroes docs docfiles cart epi_separacao clientes propostas rh_docs oms om_fixa alocacoes apontamentos med_lista med_atraso acessos lixeira areas estoques notas transferencias autorizacoes decisoes pdocs aprov_lotes'.split(' ')) {
  const n = (await db.collection(c).count().get()).data().count; if (!n) { p('col ' + c, [0]); continue; }
  const q = await db.collection(c).select().limit(3000).get(); let mx = ''; q.forEach(d => { const e = d.updateTime.toDate().toISOString(); if (e > mx) mx = e; });
  const um = (await db.collection(c).limit(1).get()).docs[0].data(); p('col ' + c, [n, mx, Object.keys(um).filter(k => /em$|Em$|data|upd|criad/i.test(k))]); }
process.exit(0);
