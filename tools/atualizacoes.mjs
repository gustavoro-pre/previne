// PREVINE · De quando é cada dado do portal. Lê as fontes e grava cart_cfg/atualizacoes, que o app mostra no alto de cada tela (atual.js).
// Mede o dado que está no banco (até que dia ele vai), e não só a hora em que o robô rodou. Só datas: nenhum nome, valor ou contagem de pessoas.
// { em, f: { fonte: { em: quando o dado foi gravado, ver: última conferência que deu certo, ate: até que dia (ou mês) o dado vai } }, u: { coleção: último lançamento } }
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore(); db.settings({ ignoreUndefinedProperties: true });
const GRAVAR = process.env.MODO !== 'simular';
const iso = v => !v ? undefined : v.toDate ? v.toDate().toISOString() : typeof v === 'number' ? new Date(v).toISOString() : String(v);
const ler = async p => (await db.doc(p).get()).data() || {};
const maior = (...L) => L.filter(Boolean).sort().pop();
const hoje = new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10), mes = hoje.slice(0, 7);
const mesAntes = m => new Date(Date.parse(m + '-01T12:00:00Z') - 5 * 864e5).toISOString().slice(0, 7);
const f = {}, u = {}, falhas = [];
const pega = async (k, fn) => { try { const r = await fn(); if (r) f[k] = r; } catch (e) { falhas.push(k); } };

/* última rodada que terminou bem, por robô (este repositório é público; o GITHUB_TOKEN só lê) */
async function rodada(arq) {
  const r = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/actions/workflows/${arq}/runs?status=success&branch=main&per_page=1`, { headers: { Authorization: 'Bearer ' + process.env.GH_TOKEN, Accept: 'application/vnd.github+json' } });
  if (!r.ok) throw new Error('api ' + r.status); return ((await r.json()).workflow_runs || [])[0]?.updated_at;
}
await pega('ponto', async () => { const x = await ler('situacao_robo/_ponto'); return { em: iso(x.em), ver: iso(x.em) }; });
await pega('abs', async () => { const x = await ler('rh_ponto/_abs_' + hoje.slice(0, 4)), y = x.ate ? x : await ler('rh_ponto/_abs_' + (hoje.slice(0, 4) - 1)); return y.em && { em: iso(y.em), ver: iso(y.em), ate: y.ate }; });
await pega('rank', async () => { const x = await ler('freq_rank/' + hoje.slice(0, 4)); return x.em && { em: iso(x.em), ver: iso(x.em), ate: x.ate }; });
/* medição: até que dia há roleta e apontamento (dois meses mais recentes com dado) */
await pega('medicao', async () => {
  const ult = { rol: '', med: '' }, em = { rol: '', med: '' };
  for (let m = mes, i = 0; i < 6 && !(ult.rol && ult.med); i++, m = mesAntes(m)) (await db.collection('med_mes').where('mes', '==', m).get()).forEach(d => { const x = d.data();
    for (const [dd, v] of Object.entries(x.dias || {})) for (const k of ['rol', 'med']) if (v && v[k] && m + '-' + dd <= hoje && m + '-' + dd > ult[k]) ult[k] = m + '-' + dd;
    for (const k of ['rol', 'med']) if ((x['imp_' + k] || {}).em > em[k]) em[k] = x['imp_' + k].em; });
  const [a, b] = await Promise.all([rodada('roleta-drive.yml').catch(() => undefined), rodada('medicao-drive.yml').catch(() => undefined)]);
  const ri = await ler('config/roleta_imp'); f.roleta = { em: em.rol || undefined, ver: maior(a, iso(ri.ultima)), ate: ult.rol || undefined };
  return { em: em.med || undefined, ver: b, ate: ult.med || undefined };
});
await pega('folha', async () => { const L = (await db.collection('folha_imp').get()).docs.filter(d => /^\d{4}-\d{2}$/.test(d.id)).sort((a, b) => a.id < b.id ? 1 : -1); return L[0] && { em: iso(L[0].data().em), ate: L[0].id }; });
await pega('contra', async () => { const q = await db.collection('contracheques').orderBy('comp', 'desc').limit(1).get(); const x = q.docs[0] && q.docs[0].data(); return x && { em: iso(x.em || x.criadoEm), ate: String(x.comp).slice(0, 7) }; });
await pega('rdo', async () => { const q = await db.collection('rdo_matriz').orderBy('mes', 'desc').limit(1).get(); const x = q.docs[0] && q.docs[0].data(); return x && { em: iso(x.gravadoEm || x.geradoEm), ver: iso(x.geradoEm), ate: x.dadosAte }; });
await pega('pagar', async () => { const q = await db.collection('fin_resumo').orderBy('data', 'desc').limit(1).get(); const x = q.docs[0] && q.docs[0].data(); return x && { em: iso(x.atualizadoEm), ver: await rodada('fin-rotina.yml'), ate: x.data }; });
await pega('concil', async () => { const x = await ler('config/concil_ultima'); return x.em && { em: iso(x.em), ver: iso(x.em) }; });
await pega('contaia', async () => { const r = (await ler('config/rodadas'))['ca-contaia']; return r && r.status === 'ok' ? { em: r.em, ver: r.em } : r && { em: r.em }; });
await pega('boletins', async () => { const q = await db.collection('bm_import').orderBy('lidoEm', 'desc').limit(1).get(); const x = await ler('config/bm_import'); return { em: q.docs[0] && iso(q.docs[0].data().lidoEm), ver: iso(x.ultima) }; });
await pega('avisos', async () => ({ ver: await rodada('push.yml') }));
await pega('ca', async () => ({ ver: await rodada('caepi.yml') }));

/* último lançamento das telas ao vivo: coleções grandes pelo _upd; as pequenas pela data de gravação do próprio banco */
for (const c of ['funcionarios', 'treinamentos', 'entregas', 'epis', 'kits', 'matriculas']) try { const q = await db.collection(c).orderBy('_upd', 'desc').limit(1).get(); if (q.docs[0]) u[c] = iso(q.docs[0].data()._upd); } catch (e) { falhas.push(c); }
for (const c of ['admissoes', 'envios_contab', 'desligamentos', 'avaliacoes', 'advertencias', 'campo', 'ocorrencias', 'pedidos', 'veiculos', 'abastecimentos', 'manutencoes', 'legais', 'licencas', 'vagas', 'apadrinhamento', 'matriz_funcao',
  'padroes', 'docs', 'cart', 'epi_separacao', 'clientes', 'propostas', 'oms', 'apontamentos', 'alocacoes', 'cursos', 'pdocs']) try { let mx = ''; (await db.collection(c).select().limit(400).get()).forEach(d => { const e = d.updateTime.toDate().toISOString(); if (e > mx) mx = e; }); if (mx) u[c] = mx; } catch (e) { falhas.push(c); }
const doc = { em: new Date().toISOString(), f, u };
if (GRAVAR) await db.doc('cart_cfg/atualizacoes').set(doc);
console.log('[r] ' + (GRAVAR ? 'gravado' : 'simulado') + ' · fontes ' + Object.keys(f).length + ' · coleções ' + Object.keys(u).length + (falhas.length ? ' · sem leitura: ' + falhas.join(', ') : ''));
for (const [k, v] of Object.entries(f)) console.log('[r]', k, JSON.stringify(v));
process.exit(0);
