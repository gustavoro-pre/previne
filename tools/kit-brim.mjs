// PREVINE · Inclui o "Uniforme brim (camisa e calça)" (mesmo item do kit do Soldador, qtd 1) nos kits de
// Técnico de Segurança do Trabalho, Auxiliar de Técnico de Segurança do Trabalho e Mecânico. Pedido do Gustavo em 07/12/2026.
// Idempotente: não duplica se o kit já tiver o item. Não mexe em mais nada do kit.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const epis = (await db.collection('epis').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const brim = epis.find(p => /^uniforme (de )?brim/.test(norm(p.nome)));
if (!brim) { console.log('EPI "Uniforme brim" não encontrado no cadastro'); process.exit(1); }
const kits = (await db.collection('kits').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const funcs = k => [k.funcao].concat(k.funcoesAlt || []).map(norm);
const alvo = k => !k.adicional && funcs(k).some(f => f === 'mecanico' || f === 'tecnico de seguranca do trabalho' || f === 'auxiliar de tecnico de seguranca do trabalho');
let n = 0;
for (const k of kits.filter(alvo)) {
  const e = k.epis || [];
  if (e.some(x => x.epiId === brim.id)) { console.log('já tem', k.nome); continue; }
  await db.doc('kits/' + k.id).update({ epis: e.concat([{ epiId: brim.id, qtd: 1 }]), _upd: admin.firestore.FieldValue.serverTimestamp() });
  console.log('incluído em', k.nome); n++;
}
console.log('kits atualizados', n);
