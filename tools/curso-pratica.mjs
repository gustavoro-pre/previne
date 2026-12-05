// Marca "tem parte prática presencial" nos cursos NR-10 e NR-35 (pedido do Gustavo 05/12). MODO=gravar grava; senão só lista. Log: nomes de cursos e contagens.
import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore(); const gravar = process.env.MODO === 'gravar';
const C = (await db.collection('cursos').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const M = (await db.collection('matriculas').get()).docs.map(d => d.data());
const alvo = c => /nr[\s\-_.]?(10|35)\b/i.test(String(c.nome || ''));
for (const c of C) {
  const m = M.filter(x => x.cursoId === c.id);
  console.log(`${alvo(c) ? '>> ' : '   '}${c.nome} · prática: ${c.pratica ? 'sim' : 'não'} · matrículas ${m.length} · concluídas ${m.filter(x => x.concluidoEm).length}`);
}
const T = C.filter(c => alvo(c) && !c.pratica);
console.log(`a marcar: ${T.length}`);
if (gravar) for (const c of T) { await db.doc('cursos/' + c.id).update({ pratica: true, _upd: admin.firestore.FieldValue.serverTimestamp() }); console.log('marcado: ' + c.nome); }
