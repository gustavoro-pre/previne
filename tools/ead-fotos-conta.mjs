// PREVINE · Quantos funcionários ativos já têm foto da etiqueta. Só leitura, só contagens.
import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) }); const db = admin.firestore();
const F = (await db.collection('funcionarios').get()).docs.filter(d => d.data().ativo !== false).map(d => d.id); const C = {}; (await db.collection('cart').get()).forEach(d => { C[d.id] = d.data(); });
const t = F.filter(i => (C[i] || {}).foto); console.log(`FOTOS ativos ${F.length} · com foto ${t.length} · a revisar ${t.filter(i => C[i].fotoRevisar).length} · sem foto ${F.length - t.length} · recusada ${F.filter(i => !(C[i] || {}).foto && (C[i] || {}).fotoRecusada).length}`);
