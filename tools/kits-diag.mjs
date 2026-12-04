// PREVINE · Diagnóstico: quem aparece como responsável pela entrega nas fichas (só contagens e booleanos). Só lê.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const nm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const emp = (await db.doc('config/empresa').get()).data() || {};
console.log('EMP responsavel é Linda?', /linda/.test(nm(emp.responsavel)), '· é Gustavo?', /gustavo/.test(nm(emp.responsavel)), '· instrutor Gustavo?', /gustavo/.test(nm(emp.instrutorNome)));
const kits = (await db.collection('kits').get()).docs.map(d => d.data());
console.log('KITS total', kits.length, '· com entregadores preenchido', kits.filter(k => String((k.os || {}).entregadores || '').trim()).length, '· entregadores com Linda', kits.filter(k => /linda/.test(nm((k.os || {}).entregadores))).length, '· nomes dos kits com Linda:', kits.filter(k => /linda/.test(nm((k.os || {}).entregadores))).map(k => k.nome).join(' | '));
const ad = (await db.collection('admissoes').get()).docs.map(d => d.data()).filter(a => /linda/.test(nm(JSON.stringify(a.assinEmp || {}))));
console.log('ADMISSÕES com assinEmp citando Linda:', ad.length);
