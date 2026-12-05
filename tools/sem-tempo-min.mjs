// Tira o tempo mínimo de estudo dos cursos (decisão do Gustavo 05/12: se terminou antes, vale) e conclui a teoria de quem já tinha todos os módulos aprovados.
// MODO=gravar grava; senão só conta. Log: só contagens.
import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore(); const gravar = process.env.MODO === 'gravar'; const TS = admin.firestore.FieldValue.serverTimestamp();
const C = (await db.collection('cursos').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const M = (await db.collection('matriculas').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const comMin = C.filter(c => Number(c.minHoras) > 0);
console.log(`cursos: ${C.length} · com tempo mínimo: ${comMin.length}`);
let n = 0, comPratica = 0;
for (const m of M) {
  const c = C.find(x => x.id === m.cursoId); if (!c || c.ativo === false || m.concluidoEm) continue;
  const mods = c.mods || []; if (!mods.length) continue;
  const oks = mods.map(md => ((m.prog || {})[md.id] || {}).ok ? ((m.prog || {})[md.id] || {}).okEm || '' : null);
  if (oks.some(x => x === null)) continue;
  n++; if (c.pratica) comPratica++;
  const quando = oks.filter(Boolean).sort().pop() || new Date().toISOString();
  if (gravar) await db.doc('matriculas/' + m.id).update({ concluidoEm: quando, _upd: TS });
}
console.log(`matrículas com todos os módulos aprovados e sem conclusão: ${n} (de cursos com prática: ${comPratica})`);
if (gravar) { for (const c of comMin) await db.doc('cursos/' + c.id).update({ minHoras: 0, _upd: TS }); console.log(`tempo mínimo zerado em ${comMin.length} curso(s); ${n} matrícula(s) concluída(s)`); }
