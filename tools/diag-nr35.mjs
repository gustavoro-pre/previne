// diag somente leitura: treinamentos NR-35 de um funcionário (flags de assinatura, sem nomes)
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const fs = (await db.collection('funcionarios').get()).docs.filter(d => norm(d.data().nome).includes('jonathas campos')).map(d => ({ id: d.id, ...d.data() }));
console.log('funcionarios:', fs.length, fs.map(f => `${f.id}|ativo:${f.ativo}|sit:${f.situacao}|adm:${f.admissaoId || ''}`).join(' ; '));
const adm = (await db.collection('admissoes').get()).docs.filter(d => norm(d.data().nome).includes('jonathas campos'));
for (const a of adm) { const x = a.data(); console.log('admissao', a.id, 'status', x.status, 'assinar:', Object.keys(x.assinar || {}).join(','), 'assinEmp:', Object.keys(x.assinEmp || {}).join(','), 'trein:', JSON.stringify(x.trein || null).slice(0, 300)); }
for (const f of fs) {
  const T = (await db.collection('treinamentos').where('funcionarioId', '==', f.id).get()).docs.map(d => ({ id: d.id, ...d.data() }));
  console.log('treinamentos total', T.length);
  T.filter(t => /35/.test(JSON.stringify([t.tipo, t.tipoNome, t.nome, t.treinamento]))).forEach(t => console.log('NR35', t.id, 'chaves:', Object.keys(t).join(','), '| status:', t.status, '| assinEmp/instrutor:', ['assinInstrutor','assinaturaInstrutor','instrutorAssin','assinEmp','assinTst','aprovado','aprovLote','lote'].map(k => k + '=' + (t[k] === undefined ? '-' : (typeof t[k] === 'object' ? 'obj' : String(t[k]).slice(0, 40)))).join(' ')));
}
