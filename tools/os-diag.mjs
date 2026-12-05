import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore();
for (const d of (await db.collection('admissoes').get()).docs) { const a = d.data(); const as = a.assinar || {}; if (!Object.keys(as).length) continue;
  console.log(d.id.slice(0, 6), '|', a.status, '|', Object.entries(as).map(([k, v]) => `${k}:"${v.titulo || v.nome || ''}" págs-ass=${(v.sigs || []).map(s => s.p).join('/')} epis=${v.epis ?? '-'}`).join(' ; ')); }
