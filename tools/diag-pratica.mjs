// Diagnóstico (só contagens e tempos, sem nomes): matrículas com todos os módulos aprovados mas sem teoria concluída (faltando horas de estudo).
import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore();
const C = (await db.collection('cursos').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const M = (await db.collection('matriculas').get()).docs.map(d => ({ id: d.id, ...d.data() }));
for (const c of C) {
  const n = (c.mods || []).length, L = M.filter(m => m.cursoId === c.id);
  const ap = m => (c.mods || []).filter(md => ((m.prog || {})[md.id] || {}).aprovado || ((m.prog || {})[md.id] || {}).ok || ((m.prog || {})[md.id] || {}).status === 'aprovado').length;
  const trav = L.filter(m => !m.concluidoEm && n && ap(m) >= n);
  console.log(`${c.nome}: minHoras ${c.minHoras || 0} · prática ${c.pratica ? 'sim' : 'não'} · matrículas ${L.length} · módulos ${n} · com todos os módulos aprovados e sem concluir: ${trav.length}${trav.length ? ' · tempos (h): ' + trav.map(m => Math.round((m.tempo || 0) / 360) / 10).join(', ') : ''}`);
}
const m0 = M.find(m => m.prog) ; if (m0) console.log('formato de prog (chaves):', JSON.stringify(Object.values(m0.prog)[0] ? Object.keys(Object.values(m0.prog)[0]) : []));
