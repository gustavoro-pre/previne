// PREVINE · Copia os tamanhos informados pelos candidatos (admissoes.cand.dados) para epi_separacao. Log só com contagens.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const GRAVAR = process.env.MODO === 'gravar';
const adm = (await db.collection('admissoes').get()).docs;
const sep = new Map((await db.collection('epi_separacao').get()).docs.map(d => [d.id, d.data()]));
let comTam = 0, semTam = 0, atual = 0, semSep = 0; const chaves = new Map();
for (const d of adm) {
  const a = d.data(); const dd = (a.cand || {}).dados || {};
  Object.keys(dd).filter(k => /tam|calc|camis|cal[cç]a|bota|num/i.test(k)).forEach(k => chaves.set(k, (chaves.get(k) || 0) + 1));
  if (!sep.has(d.id)) { semSep++; continue; }
  const t = { tamCamisa: String(dd.tamCamisa || ''), tamCalca: String(dd.tamCalca || ''), tamCalcado: String(dd.tamCalcado || '') };
  if (t.tamCamisa || t.tamCalca || t.tamCalcado) comTam++; else semTam++;
  const ex = sep.get(d.id);
  if (Object.keys(t).every(k => ex[k] === t[k])) continue;
  atual++; if (GRAVAR) await db.doc('epi_separacao/' + d.id).set(t, { merge: true });
}
console.log('admissões', adm.length, '· com pedido de separação', adm.length - semSep, '· com tamanho', comTam, '· sem tamanho no cadastro do candidato', semTam, '· atualizadas', atual, GRAVAR ? '(gravado)' : '(teste)');
console.log('campos de tamanho encontrados:', [...chaves.entries()].map(([k, n]) => k + '=' + n).join(', '));
