import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore(); const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const F = (await db.collection('funcionarios').get()).docs.filter(d => /matheus.*vargas/.test(norm(d.data().nome)));
const A = (await db.collection('admissoes').get()).docs.filter(d => /matheus.*vargas/.test(norm(d.data().nome)));
console.log('funcionários:', F.length, '| admissões:', A.length);
for (const d of A) { const a = d.data(); console.log('adm', d.id.slice(0, 6), a.status, 'funcionarioId:', a.funcionarioId || '-'); }
for (const d of F) { const f = d.data(); console.log('func', d.id, f.ativo, f.funcao);
  const T = (await db.collection('treinamentos').where('funcionarioId', '==', d.id).get()).docs;
  console.log('treinamentos:', T.length); T.forEach(t => { const r = t.data(); console.log(' ', t.id.slice(0, 14), '|', r.tipoId || r.tipo, '|', r.nome || '', '| origem', r.origem, '| data', r.data || r.dataRealizacao, '| status', r.status, '| certId', r.certId || '-', '| arquivo', r.arquivoDrive ? 'drive' : r.anexo ? 'anexo' : '-', '| desconsiderar', !!r.desconsiderar); });
  const M = (await db.collection('matriculas').get()).docs.filter(m => m.id.endsWith('_' + d.id)); console.log('matrículas EAD:', M.length, M.map(m => `${m.id.slice(0, 8)} ok=${!!m.data().concluidoEm} certId=${m.data().certId || '-'} assin=${!!m.data().assinCert}`).join(' ; '));
}
