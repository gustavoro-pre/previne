// Marca _upd nos treinamentos feitos pelo aluno (o app do aluno não grava _upd) para aparecerem na lista em cache. Log: contagem.
import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore(); const gravar = process.env.MODO === 'gravar';
const L = (await db.collection('treinamentos').get()).docs.filter(d => !d.data()._upd); console.log('treinamentos sem _upd:', L.length);
if (gravar) { for (let i = 0; i < L.length; i += 400) { const b = db.batch(); L.slice(i, i + 400).forEach(d => b.update(d.ref, { _upd: admin.firestore.FieldValue.serverTimestamp() })); await b.commit(); } console.log('marcados:', L.length); }
