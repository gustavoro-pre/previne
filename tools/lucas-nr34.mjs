// Pedido do Gustavo 08/12/2026: Lucas Wendell (Operador de Produção · GACI/Tarugos) precisa de NR-06, NR-12 e NR-34. NR-06 e NR-12 já estavam liberadas; libera a NR-34 (EAD) como o app faz em liberarTrein.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore(); const TS = admin.firestore.FieldValue.serverTimestamp();
const GRAVAR = process.env.MODO === 'gravar';
const CID = 'zpYExbZnhymL0zJKHiD2', ADM = 'jvc2h77yfva87qdypzre';
const a = (await db.doc('admissoes/' + ADM).get()).data(); const fid = a.funcionarioId; const c = (await db.doc('cursos/' + CID).get()).data();
console.log('Curso:', c.nome, '| prazoDias', c.prazoDias, '| carga', c.cargaHoraria, '| já liberado:', (a.trein.cursos || []).some(x => x.id === CID));
const hj = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const mats = (await db.collection('matriculas').where('funcionarioId', '==', fid).get()).docs.map(d => d.id + ' liberado ' + d.data().liberadoEm); console.log('Matrículas atuais:', mats.length, mats.join(' | '));
if (GRAVAR && !(a.trein.cursos || []).some(x => x.id === CID)) {
  const prazo = c.prazoDias ? new Date(Date.parse(hj) + Number(c.prazoDias) * 864e5).toISOString().slice(0, 10) : '';
  await db.doc('matriculas/' + CID + '_' + fid).set({ cursoId: CID, funcionarioId: fid, nome: a.nome, matricula: '', liberadoEm: hj, prazo, prog: {}, tempo: 0, por: 'Claude (pedido do Gustavo 08/12)', admissaoId: ADM });
  await db.doc('admissoes/' + ADM).update({ 'trein.cursos': [...a.trein.cursos, { id: CID, nome: c.nome }] });
  console.log('GRAVADO: NR-34 liberada para o Lucas');
} else console.log(GRAVAR ? 'Nada a gravar' : 'TESTE');
