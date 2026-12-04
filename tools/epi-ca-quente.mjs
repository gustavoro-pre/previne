// PREVINE · CAs informados pelo Gustavo (04/12) para os EPIs do kit de trabalho a quente.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const GRAVAR = process.env.MODO === 'gravar';
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const CAS = [['Luva de raspa manga longa', '47697'], ['Blusão de manga longa de raspa', '25386'], ['Avental de raspa', '13989']];
const epis = (await db.collection('epis').get()).docs;
for (const [nome, ca] of CAS) {
  const d = epis.find(x => norm(x.data().nome) === norm(nome));
  if (!d) { console.log('NÃO ACHADO', nome); continue; }
  console.log(GRAVAR ? 'CA gravado' : 'CA seria gravado', nome, ca);
  if (GRAVAR) await d.ref.update({ ca, _upd: admin.firestore.FieldValue.serverTimestamp() });
}
console.log(GRAVAR ? 'GRAVADO' : 'TESTE');
