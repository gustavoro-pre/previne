// Diagnóstico (só contagens): cursos com prática e matrículas com teoria concluída sem a prática confirmada.
import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore();
const C = (await db.collection('cursos').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const cp = new Set(C.filter(c => c.pratica).map(c => c.id));
const M = (await db.collection('matriculas').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const h7 = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
console.log(`cursos: ${C.length} · com prática: ${cp.size}`);
console.log(`matrículas: ${M.length} · de cursos com prática: ${M.filter(m => cp.has(m.cursoId)).length}`);
const conc = M.filter(m => cp.has(m.cursoId) && m.concluidoEm);
console.log(`teoria concluída: ${conc.length} · prática confirmada: ${conc.filter(m => m.praticaOk).length} · sem prática: ${conc.filter(m => !m.praticaOk).length} · negadas nos últimos 7 dias: ${conc.filter(m => !m.praticaOk && m.praticaNegadaEm && m.praticaNegadaEm > h7).length}`);
console.log(`matrículas sem curso encontrado: ${M.filter(m => !C.some(c => c.id === m.cursoId)).length}`);
const sem = conc.filter(m => !m.praticaOk && !(m.praticaNegadaEm && m.praticaNegadaEm > h7)); console.log(`devem aparecer no painel: ${sem.length}`);
const por = {}; M.filter(m => m.concluidoEm && !m.praticaOk).forEach(m => { const c = C.find(x => x.id === m.cursoId); const k = c ? (c.pratica ? 'curso COM prática' : 'curso SEM prática marcada') : 'curso removido'; por[k] = (por[k] || 0) + 1; });
console.log('concluídas sem prática, por situação do curso:', JSON.stringify(por));
