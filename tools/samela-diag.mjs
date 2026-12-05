import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore(); const a = (await db.doc('admissoes/7x2mgavmatknziadkb59').get()).data();
const as = (a.cand || {}).assin || {};
console.log('assinar:', Object.entries(a.assinar || {}).map(([k, v]) => `${k}(v=${v.v},hash=${String(v.hash).slice(0, 8)})`).join(' ; '));
console.log('cand.assin:', Object.entries(as).map(([k, v]) => `${k}(hash=${String(v.hash).slice(0, 8)}, em=${v.em})`).join(' ; '));
console.log('assinEmp:', Object.keys(a.assinEmp || {}).join(','), '| cand.em:', (a.cand || {}).em);
console.log('textos:', Object.entries(a.textos || {}).map(([k, v]) => `${k}(hash=${String(v.hash).slice(0, 8)})`).join(' ; '));
