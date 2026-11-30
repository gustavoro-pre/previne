// Imprime só contagens do inventário e da cópia (repositório público: nada de nomes).
import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA)) });
const d = (await admin.firestore().collection('config').doc('inventario_estado').get()).data() || {};
const l = d.lista || {};
console.log('ARQUIVOS', l.arquivos, 'SIT', JSON.stringify(l.sit), 'VIA', JSON.stringify(l.via || {}), 'DUPGB', Math.round((l.dupBytes || 0) / 1e8) / 10);
console.log('DESTINO', d.destinoArquivos, 'ULTIMA', d.ultima, 'HIST', JSON.stringify((d.hist || []).slice(-2)));
console.log('COPIA_SD', JSON.stringify(d.copiaSD || {}));
console.log('COPIA_INV', JSON.stringify(d.copiaInv || {}));
console.log('CHAVES', Object.keys(d).join(','));
