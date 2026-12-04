// PREVINE · Matriz por kit aprovada pelo Gustavo (04/12): eletricista (NR-06, NR-10 básico, NR-12, NR-35), mecânico (NR-06, NR-12, NR-34, NR-35),
// mantenedor (NR-06, NR-10 básico, NR-12, NR-35). Viram obrigatórias para as funções do kit (e para os nomes de função iguais nos funcionários). Só acrescenta em trein_tipos.obrig.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const GRAVAR = process.env.MODO === 'gravar';
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const KITS = [
  ['OS ELETRICISTA', ['NR-06', 'NR-10B', 'NR-12', 'NR-35']],
  ['OS MECÂNICO', ['NR-06', 'NR-12', 'NR-34', 'NR-35']],
  ['OS MANTENEDOR', ['NR-06', 'NR-10B', 'NR-12', 'NR-35']]
];
const tipos = (await db.collection("trein_tipos").get()).docs.map(d => ({ ref: d.ref, id: d.id, ...d.data() }));
const achar = c => { const n = c.replace(/\D/g, ''); const L = tipos.filter(t => t.ativo !== false && new RegExp('\\bnr-?0?' + n + '\\b', 'i').test(String(t.norma || '') + ' ' + String(t.nome || '')) && (c !== 'NR-10B' || /b[áa]sico/i.test(String(t.nome || ''))) && (c === 'NR-10B' || !/reciclagem|sep|complementar/i.test(String(t.nome || ''))));
  return L.length === 1 ? L[0] : (console.log('ATENÇÃO tipo', c, '→', L.length, 'candidatos'), null); };
const kitsDb = (await db.collection('kits').get()).docs.map(d => d.data());
const funDb = (await db.collection('funcionarios').get()).docs.map(d => String(d.data().funcao || '').trim());
const add = new Map();
for (const [kn, nrs] of KITS) {
  const kit = kitsDb.find(k => k.nome === kn); if (!kit) { console.log('Kit não encontrado', kn); continue; }
  const nomes = new Set([kit.funcao].concat(kit.funcoesAlt || []).map(norm));
  const fin = [...new Set([kit.funcao].concat(kit.funcoesAlt || []).concat(funDb.filter(f => nomes.has(norm(f)))).map(x => String(x).trim()).filter(Boolean))];
  console.log(kn, '· funções', fin.length, fin.join(' | '));
  for (const c of nrs) { const t = achar(c); if (!t) continue; const m = add.get(t.id) || { t, novos: [] }; fin.forEach(n => { if (!m.novos.some(o => norm(o) === norm(n))) m.novos.push(n); }); add.set(t.id, m); }
}
for (const { t, novos } of add.values()) {
  const atual = Array.isArray(t.obrig) ? t.obrig : []; const acr = novos.filter(n => !atual.some(o => norm(o) === norm(n)));
  console.log(t.norma, '· já tinha', atual.length, '· acrescenta', acr.length);
  if (GRAVAR && acr.length) await t.ref.update({ obrig: atual.concat(acr), _upd: admin.firestore.FieldValue.serverTimestamp() });
}
console.log(GRAVAR ? 'GRAVADO' : 'TESTE (nada gravado)');
