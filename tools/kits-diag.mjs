// PREVINE · Diagnóstico: texto de exames/uniforme dos kits e empresa (para pré-visualizar a OS). Só lê.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const k = (await db.collection('kits').get()).docs.map(d => d.data()).find(x => x.nome === 'OS AJUDANTE') || {};
console.log('JSON_EX', JSON.stringify({ exames: (k.os || {}).exames || '', uniforme: (k.os || {}).uniforme || '' }));
const emp = (await db.doc('config/empresa').get()).data() || {};
console.log('JSON_EMP', JSON.stringify({ nome: emp.nome || '', cnpj: emp.cnpj || '', endereco: emp.endereco || '', responsavel: emp.responsavel || '' }));
