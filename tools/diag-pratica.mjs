// Diagnóstico (só contagens): por curso, matrículas, concluídas, aguardando a prática e certificados emitidos.
import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore();
const C = (await db.collection('cursos').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const M = (await db.collection('matriculas').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const h7 = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
for (const c of C) {
  const L = M.filter(m => m.cursoId === c.id), n = (c.mods || []).length;
  const todos = L.filter(m => n && (c.mods || []).every(md => ((m.prog || {})[md.id] || {}).ok));
  console.log(`${c.nome} | prática ${c.pratica ? 'sim' : 'não'} · minHoras ${c.minHoras || 0} · matrículas ${L.length} · módulos aprovados (todos) ${todos.length} · concluídas ${L.filter(m => m.concluidoEm).length} · aguardando prática ${L.filter(m => m.concluidoEm && c.pratica && !m.praticaOk).length} (negadas<7d ${L.filter(m => c.pratica && m.concluidoEm && !m.praticaOk && m.praticaNegadaEm && m.praticaNegadaEm > h7).length}) · prática ok ${L.filter(m => m.praticaOk).length} · com certificado ${L.filter(m => m.certId).length}`);
}
