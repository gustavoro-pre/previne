// Diagnóstico (só leitura): onde aparece "ARMP" nos dados. Log só com contagens e nomes de áreas.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const ml = (await db.collection('med_lista').get()).docs; console.log('med_lista docs:', ml.map(d => d.id + '=' + Object.keys(d.data().pessoas || {}).length).join(' | '));
for (const d of ml) { const c = {}; Object.values(d.data().pessoas || {}).forEach(p => { const k = [p.area, p.subarea, p.unidade].join('/'); c[k] = (c[k] || 0) + 1; }); console.log('LISTA', d.id, JSON.stringify(c).slice(0, 700)); }
const F = (await db.collection('funcionarios').get()).docs.map(d => d.data()); const ca = {}; F.forEach(f => { if (f.ativo === false) return; const k = [f.area, f.subarea].join(' / '); ca[k] = (ca[k] || 0) + 1; }); console.log('FUNC ativos por área/subárea:', JSON.stringify(ca).slice(0, 1500));
const a = (await db.collection('areas').get()).docs.map(d => d.data().nome + ':' + (d.data().sigla || '')); console.log('AREAS:', a.join(' | ').slice(0, 800));
const mm = await db.collection('med_mes').where('mes', '==', '2026-11').limit(3).get(); mm.forEach(d => console.log('MED_MES chaves:', Object.keys(d.data()).join(','), '| id', d.id));
