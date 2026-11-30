// Grava no Firestore (med_cfg/conta_servico; config/ só admin lê pelo console) o e-mail da conta de serviço, para o Gustavo adicioná-la ao Drive compartilhado.
// O log público não mostra o e-mail.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA);
admin.initializeApp({ credential: admin.credential.cert(sa) });
await admin.firestore().collection('med_cfg').doc('conta_servico').set({ email: sa.client_email, em: new Date().toISOString() });
console.log('gravado');
