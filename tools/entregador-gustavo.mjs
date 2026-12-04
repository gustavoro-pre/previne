// PREVINE · Responsável pela entrega nas fichas de EPI: só o Gustavo (pedido dele em 04/12).
// Troca os "entregadores" dos kits (que traziam outra pessoa) e o responsável da empresa (usado quando o kit não tem entregador).
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const GRAVAR = process.env.MODO === 'gravar';
const NOME = 'GUSTAVO ROGEL DE ALMEIDA';
const nm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const kits = (await db.collection('kits').get()).docs;
let n = 0;
for (const d of kits) {
  const os = d.data().os || {}; const atual = String(os.entregadores || '').trim();
  if (!atual || nm(atual) === nm(NOME)) continue;
  n++; console.log(GRAVAR ? 'KIT ATUALIZA' : 'KIT ATUALIZARIA', d.data().nome, '· entregadores tinha', atual.split(/\n|;/).filter(Boolean).length, 'nome(s)');
  if (GRAVAR) await d.ref.update({ 'os.entregadores': NOME, _upd: admin.firestore.FieldValue.serverTimestamp() });
}
const eref = db.doc('config/empresa'); const emp = (await eref.get()).data() || {};
console.log('Empresa.responsavel já é o Gustavo?', nm(emp.responsavel) === nm(NOME));
if (GRAVAR && nm(emp.responsavel) !== nm(NOME)) await eref.update({ responsavel: NOME });
console.log(n, 'kit(s)', GRAVAR ? '· GRAVADO' : '· TESTE');
