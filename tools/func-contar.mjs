// PREVINE · Como o cadastro de EPI está hoje, para o pedido de EPI pelo app. SÓ LÊ. Log público: catálogo de EPI e funções, sem pessoas e sem custo.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); if (!sa.project_id) process.exit(0);
admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim(), L = async c => (await db.collection(c).get()).docs.map(d => ({ id: d.id, ...d.data() }));
const [epis, kits, func, usr, sol, dec] = await Promise.all(['epis', 'kits', 'funcionarios', 'usuarios', 'autorizacoes', 'decisoes'].map(L)); const R = ((await db.doc('config/regras').get()).data() || {}).epi || {};
const hoje = new Date().toISOString().slice(0, 10), tot = p => (+p.estoque || 0) + Object.values(p.saldos || {}).reduce((a, v) => a + (+v || 0), 0);
console.log('EPIS', epis.length, '· com regra', Object.keys(R).length, '· com funcoes', Object.values(R).filter(r => (r.funcoes || []).length).length, '· exige autorizacao', Object.values(R).filter(r => r.aut).length);
for (const p of epis.sort((a, b) => norm(a.nome).localeCompare(norm(b.nome)))) { const r = R[p.id] || {}; const ks = kits.filter(k => (k.epis || []).some(e => e.epiId === p.id)).length;
  console.log(`- ${p.nome} | ${p.semCA ? 'sem CA' : 'CA ' + (p.ca || '?')}${p.validadeCA && p.validadeCA < hoje ? ' VENCIDO' : ''}${p.caSituacao && !/^V[ÁA]LIDO/i.test(p.caSituacao) ? ' ' + p.caSituacao : ''} | cat ${p.categoria || '-'} | estoque ${tot(p) > 0 ? 'sim' : 'zero'} | kits ${ks} | funcoes ${(r.funcoes || []).length} | aut ${r.aut ? 'SIM' : 'nao'}`); }
console.log('KITS', kits.map(k => `${k.nome} [${k.adicional || k.funcao}${(k.funcoesAlt || []).length ? ' +' + k.funcoesAlt.length : ''}] ${(k.epis || []).length}`).join(' ; '));
const at = func.filter(f => f.ativo !== false), kf = new Set(kits.flatMap(k => [k.funcao, ...(k.funcoesAlt || [])]).map(norm).filter(Boolean)), c = k => at.filter(f => String(f[k] || '').trim()).length;
console.log('ATIVOS', at.length, '· com kit da funcao', at.filter(f => kf.has(norm(f.funcao))).length, '· sem funcao', at.filter(f => !norm(f.funcao)).length, '· tamCalcado', c('tamCalcado'), '· tamCamisa', c('tamCamisa'), '· tamCalca', c('tamCalca'));
const sk = {}; at.filter(f => !kf.has(norm(f.funcao))).forEach(f => sk[f.funcao || '(vazia)'] = (sk[f.funcao || '(vazia)'] || 0) + 1); console.log('FUNCOES SEM KIT', JSON.stringify(sk));
const pap = {}; usr.filter(u => u.ativo !== false).forEach(u => pap[u.papel] = (pap[u.papel] || 0) + 1); console.log('PERFIS', JSON.stringify(pap));
const d = new Set(dec.map(x => x.id)); console.log('AUTORIZACOES', sol.length, '· sem decisao', sol.filter(s => !d.has(s.id)).length);
const vals = k => [...new Set(at.map(f => String(f[k] || '').trim()).filter(Boolean))].sort().join(','); console.log('TAMANHOS', 'calcado', vals('tamCalcado'), '| camisa', vals('tamCamisa'), '| calca', vals('tamCalca'));
