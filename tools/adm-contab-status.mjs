// Status dos documentos da contabilidade por admissão em aberto (só nomes de documento e contagens; sem dados pessoais além do nome).
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const A = (await db.collection('admissoes').where('status', '==', 'aberto').get()).docs;
for (const d of A) { const a = d.data(), arq = (a.contabDocs || {}).arq || {}; console.log('ST|' + d.id + '|' + a.nome + '|' + Object.keys(arq).length + '|' + Object.values(arq).map(x => x.titulo).join('; ')); }
