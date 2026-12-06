// Combinações área - subárea - unidade dos funcionários ativos (só contagens, sem dado pessoal).
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const F = (await db.collection('funcionarios').get()).docs.map(d => d.data()).filter(f => f.ativo !== false);
const m = {}; F.forEach(f => { const k = [f.area, f.subarea, f.unidade].map(x => (x || '').toString().trim() || '∅').join(' | '); m[k] = (m[k] || 0) + 1; });
console.log('TOTAL ativos:', F.length, '| combinações:', Object.keys(m).length);
Object.entries(m).sort((a, b) => b[1] - a[1]).forEach(([k, n]) => console.log('COMBO', n, '=', k));
