// Samela: função MANTENEDOR → ELETRICISTA (OK do Gustavo 05/12); guarda as assinaturas antigas, refaz o texto da carta e libera carta + OS/EPI para assinar de novo.
import admin from 'firebase-admin'; import crypto from 'crypto';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore(); const gravar = process.env.MODO === 'gravar';
const ref = db.doc('admissoes/7x2mgavmatknziadkb59'); const a = (await ref.get()).data();
console.log('função atual:', a.funcao, '| funcionarioId:', a.funcionarioId ? 'sim' : 'não');
if (!gravar) process.exit(0);
const agora = new Date().toISOString();
const upd = { funcao: 'ELETRICISTA', ['assinHist.troca_funcao_' + Date.now()]: { cand: { carta: ((a.cand || {}).assin || {}).carta || null, osepi: ((a.cand || {}).assin || {}).osepi || null }, emp: (a.assinEmp || {}).osepi || null, hash: ((a.assinar || {}).osepi || {}).hash || '', cartaHash: ((a.textos || {}).carta || {}).hash || '', motivo: 'troca de função MANTENEDOR → ELETRICISTA, pedido do Gustavo 05/12', substituidoEm: agora } };
const cd = await ref.collection('d').doc('carta').get();
if (cd.exists) { const texto = String(cd.data().texto || '').replace(/MANTENEDOR/g, 'ELETRICISTA'); await ref.collection('d').doc('carta').set({ texto, em: agora }); upd['textos.carta'] = { hash: crypto.createHash('sha256').update(texto, 'utf8').digest('hex'), em: agora }; }
upd['cand.assin.carta'] = admin.firestore.FieldValue.delete(); upd['cand.assin.osepi'] = admin.firestore.FieldValue.delete(); upd['assinEmp.osepi'] = admin.firestore.FieldValue.delete(); upd['assinar.osepi'] = admin.firestore.FieldValue.delete();
await ref.update(upd); console.log('admissão atualizada: função, carta refeita, assinaturas antigas no histórico, OS/EPI para gerar de novo');
if (a.funcionarioId) { await db.doc('funcionarios/' + a.funcionarioId).update({ funcao: 'ELETRICISTA', _upd: admin.firestore.FieldValue.serverTimestamp() }); console.log('cadastro do funcionário: função atualizada'); }
