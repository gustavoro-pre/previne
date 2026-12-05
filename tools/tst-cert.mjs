// PREVINE · Certificados do EaD sem o TST (o certificado foi emitido quando o TST ainda não estava no cadastro da empresa).
// Preenche treinamentos.tst / tstRegistro a partir de config/empresa nos certificados origem 'ead' em que o TST está vazio. A assinatura aparece depois que o TST dá o de acordo (aba Assinaturas).
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const GRAVAR = process.env.MODO === 'gravar';
const e = (await db.doc('config/empresa').get()).data() || {};
if (!e.tstNome) { console.log('config/empresa sem tstNome: nada a fazer.'); process.exit(0); }
const alvo = (await db.collection('treinamentos').where('origem', '==', 'ead').get()).docs.filter(d => !String(d.data().tst || '').trim());
console.log('certificados EaD sem TST:', alvo.length, '· total EaD no banco:', (await db.collection('treinamentos').where('origem', '==', 'ead').get()).size);
if (GRAVAR) { for (let k = 0; k < alvo.length; k += 400) { const b = db.batch(); alvo.slice(k, k + 400).forEach(d => b.update(d.ref, { tst: e.tstNome, tstRegistro: e.tstRegistro || '', _upd: admin.firestore.FieldValue.serverTimestamp() })); await b.commit(); } console.log('Gravados:', alvo.length); } else console.log('Modo teste: nada gravado.');
