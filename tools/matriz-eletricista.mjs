// PREVINE · Matriz de eletricista aprovada pelo Gustavo (04/12): NR-06, NR-10 básico, NR-12, NR-35 viram obrigatórias
// para as funções do kit OS ELETRICISTA (e para os nomes de função iguais nos funcionários). Só acrescenta em trein_tipos.obrig.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const GRAVAR = process.env.MODO === 'gravar';
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const kit = (await db.collection('kits').get()).docs.map(d => d.data()).find(k => k.nome === 'OS ELETRICISTA');
if (!kit) { console.log('Kit OS ELETRICISTA não encontrado'); process.exit(1); }
const nomes = new Set([kit.funcao].concat(kit.funcoesAlt || []).map(norm));
const fun = (await db.collection('funcionarios').get()).docs.map(d => String(d.data().funcao || '').trim()).filter(f => nomes.has(norm(f)));
const nomesFinal = [...new Set([kit.funcao].concat(kit.funcoesAlt || []).concat(fun).map(s => String(s).trim()).filter(Boolean))];
console.log('Funções:', nomesFinal.length, nomesFinal.join(' | '));
const IDS = { 'NR-06': 'GFWODv65elSmNd190cRr', 'NR-10 Básico': 'rocgWzlnRRByz0SYHANs', 'NR-12': 'WL9xUklKeRjLHuxtTmvV', 'NR-35': 'M1cmyiuVpJe1bzzt6vkV' };
for (const [rot, id] of Object.entries(IDS)) {
  const ref = db.doc('trein_tipos/' + id); const t = (await ref.get()).data(); if (!t) { console.log('Tipo não existe', rot); continue; }
  const atual = Array.isArray(t.obrig) ? t.obrig : []; const novos = nomesFinal.filter(n => !atual.some(o => norm(o) === norm(n)));
  console.log(rot, '· já tinha', atual.length, '· acrescenta', novos.length);
  if (GRAVAR && novos.length) await ref.update({ obrig: atual.concat(novos), _upd: admin.firestore.FieldValue.serverTimestamp() });
}
console.log(GRAVAR ? 'GRAVADO' : 'TESTE (nada gravado)');
