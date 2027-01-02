// Foto diária das coleções grandes (economia de leituras do Firestore).
// Lê cada coleção UMA vez por dia e grava em cache/<coleção>_<n> o conteúdo compactado (gzip, em partes de até ~900 KB)
// e em cache/<coleção> o resumo { em (início da leitura), partes, versao, docs }. O app lê a foto 1x por dia por aparelho
// e, ao vivo, só o que mudou depois de "em" (campo _upd) e as exclusões (apagados/). Apaga lápides com mais de 3 dias.
// Folha fica em cache/folha_* (as regras só liberam para quem vê salários). O log só mostra contagens (repositório público).
import admin from 'firebase-admin';
import zlib from 'node:zlib';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const COLS = ['funcionarios', 'treinamentos', 'entregas', 'ferramentas', 'cautelas', 'epis', 'kits', 'trein_tipos', 'trein_ext', 'matriculas', 'padrao_reg', 'folha'];
const PARTE = 900 * 1024;
// valores do Firestore → JSON simples (datas viram texto ISO)
const limpa = v => v instanceof admin.firestore.Timestamp ? v.toDate().toISOString() : Array.isArray(v) ? v.map(limpa)
  : v && typeof v === 'object' && !(v instanceof Buffer) ? (v instanceof admin.firestore.DocumentReference ? v.path : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, limpa(x)]))) : v;
let lidas = 0, gravadas = 0; const resumo = [];
for (const c of COLS) {
  const em = admin.firestore.Timestamp.now();
  const s = await db.collection(c).get(); lidas += s.size;
  const arr = s.docs.map(d => { const o = limpa(d.data()); delete o._upd; o.id = d.id; return o; });
  /* lista curta para escolher uma pessoa na tela: só quem está ativo, sem documento nem contato */
  if (c === 'funcionarios') { await db.doc('lista/pessoas').set({ em, L: arr.filter(f => f.ativo !== false && f.nome).map(f => ({ id: f.id, nome: String(f.nome), funcao: String(f.funcao || ''), matricula: String(f.matricula || ''), area: String(f.area || ''), subarea: String(f.subarea || '') })) }); gravadas++; }
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(arr)), { level: 9 });
  const partes = Math.max(1, Math.ceil(gz.length / PARTE));
  let ant = 0; try { const m = await db.doc('cache/' + c).get(); lidas++; ant = (m.exists && m.data().partes) || 0; } catch (e) {}
  for (let i = 0; i < partes; i++) { await db.doc('cache/' + c + '_' + i).set({ b: gz.subarray(i * PARTE, (i + 1) * PARTE) }); gravadas++; }
  for (let i = partes; i < ant; i++) { await db.doc('cache/' + c + '_' + i).delete(); }
  await db.doc('cache/' + c).set({ em, partes, docs: arr.length, bytes: gz.length, versao: em.toMillis().toString(36) }); gravadas++;
  resumo.push(c + ' ' + arr.length + ' docs/' + partes + ' parte(s)');
}
// lápides antigas
const velho = admin.firestore.Timestamp.fromMillis(Date.now() - 3 * 864e5);
const ap = await db.collection('apagados').where('_upd', '<', velho).get(); lidas += ap.size;
for (const d of ap.docs) { await d.ref.delete(); }
console.log(`::notice title=Cache diário::${resumo.join(' · ')} · leituras ${lidas} · gravações ${gravadas} · lápides removidas ${ap.size}`);
