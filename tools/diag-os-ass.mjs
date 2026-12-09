// Diagnóstico da assinatura da OS/ficha de EPI de uma admissão (não imprime nome nem CPF)
import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore();
const re = new RegExp(process.env.NOME || '^$', 'i');
const n = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const docs = (await db.collection('admissoes').get()).docs.filter(d => re.test(n(d.data().nome)));
console.log('admissões encontradas:', docs.length);
for (const d of docs) {
  const a = d.data(), as = a.assinar || {}, ca = (a.cand || {}).assin || {}, ae = a.assinEmp || {};
  console.log('---', d.id.slice(0, 6), '| status', a.status, '| criada', String(a.criadoEm || '').slice(0, 10), '| função', a.funcao || '-');
  for (const [k, v] of Object.entries(as)) {
    const c = ca[k], e = ae[k];
    console.log(' ', k, `"${v.titulo || ''}"`, '| modelo', v.modelo || '-', '| gerado', String(v.em || v.data || '').slice(0, 16), '| partes', v.partes ?? v.n ?? '-', '| sigs', JSON.stringify((v.sigs || []).map(s => ({ p: s.p, x: Math.round(s.x), y: Math.round(s.y), w: Math.round(s.w) }))),
      '\n     cand:', c ? `assinou ${String(c.em).slice(0, 16)} hashIgual=${c.hash === v.hash} img=${String(c.img || '').slice(0, 14)} (${String(c.img || '').length})` : 'NÃO ASSINOU',
      '\n     empresa:', e ? `de acordo ${String(e.em).slice(0, 16)} hashIgual=${e.hash === v.hash} fonte=${e.fonte} img=${String(e.img || '').length}` : 'sem de acordo');
  }
  console.log('  assinaturas do candidato em:', Object.keys(ca).join(', ') || '-', '| histórico:', Object.keys(a.assinHist || {}).length, '| etapa epi:', JSON.stringify((a.etapas || {}).epi || {}));
}
