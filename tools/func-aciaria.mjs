// Pedido do Gustavo 08/12/2026 (OK no chat): criar a função "OPERADOR DE ACIARIA - TARUGOS" (NR-06, NR-12, NR-34), kit/OS iguais aos do Operador de Produção, e passar o Lucas Wendell para ela.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore(); const TS = admin.firestore.FieldValue.serverTimestamp();
const GRAVAR = process.env.MODO === 'gravar';
const FUNC = 'OPERADOR DE ACIARIA - TARUGOS', SLUG = 'operador-de-aciaria-tarugos', NOME = 'OS ' + FUNC, IDS = ['GFWODv65elSmNd190cRr', 'WL9xUklKeRjLHuxtTmvV', 'nr34'];
const base = (await db.doc('kits/H6vY5ak4rgbzkhU9i5g9').get()).data(); console.log('Kit base:', base.nome, '| EPIs', (base.epis || []).length);
const ex = (await db.collection('kits').where('nome', '==', NOME).get()).docs[0];
const doc = { ...base, nome: NOME, funcao: FUNC, funcoesAlt: [], baseKit: 'H6vY5ak4rgbzkhU9i5g9', _upd: TS }; if (doc.os) doc.os = { ...doc.os, setor: doc.os.setor };
console.log(ex ? 'Kit ATUALIZA' : 'Kit CRIA', NOME);
if (GRAVAR) {
  for (const id of IDS) { const t = (await db.doc('trein_tipos/' + id).get()).data(); await db.doc('trein_tipos/' + id).update({ obrig: [...new Set([...(t.obrig || []), FUNC])], _upd: TS }); }
  await db.doc('matriz_funcao/' + SLUG).set({ funcao: FUNC, nrs: IDS.filter(i => i !== 'nr34').concat('nr34'), status: 'aprovada', aprovadoPor: 'Gustavo Rogel de Almeida', aprovadoEm: new Date().toISOString(), aprovadoVia: 'pedido no chat 08/12' }, { merge: true });
  if (ex) await ex.ref.update(doc); else await db.collection('kits').doc().set({ criadoEm: new Date().toISOString(), ...doc });
  await db.doc('funcionarios/CoUuRxvjhbylSd5M9LU9').update({ funcao: FUNC, _upd: TS });
  await db.doc('admissoes/jvc2h77yfva87qdypzre').update({ funcao: FUNC });
  console.log('GRAVADO');
} else console.log('TESTE');
