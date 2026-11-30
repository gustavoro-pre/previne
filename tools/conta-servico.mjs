// Grava no Firestore (config/conta_servico) o e-mail da conta de serviço, para o Gustavo adicioná-la ao Drive compartilhado.
// O log público não mostra o e-mail.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA);
admin.initializeApp({ credential: admin.credential.cert(sa) });
await admin.firestore().collection('config').doc('conta_servico').set({ email: sa.client_email, em: new Date().toISOString() });
console.log('gravado');
