// Retira os itens de teste do cadastro do Gustavo ("Apagar os itens de teste", dele, 02/01/2027). Repositório público: o log só mostra caminhos teste_* e contagens.
import admin from 'firebase-admin';
const APAGAR = false, ESPERADO = 16;
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) }); const db = admin.firestore(), ID = admin.firestore.FieldPath.documentId();
const nm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const F = (await db.collection('funcionarios').get()).docs.filter(d => nm(d.data().nome) === 'gustavo rogel de almeida' && d.data().ativo !== false); if (F.length !== 1) { console.log('ITEM PARA', F.length); process.exit(1); } const fid = F[0].id;
const A = new Map(), fora = []; const pessoais = ['entregas', 'cautelas', 'matriculas', 'treinamentos', 'padrao_reg'];
const poe = (c, d, motivo) => { const x = d.data(), p = d.ref.path; if (A.has(p)) return; const dele = !x.funcionarioId || x.funcionarioId === fid, t = d.id.startsWith('teste_') || x.teste === true || String(x.padraoId || '').startsWith('teste_') || String(x.cursoId || '').startsWith('teste_');
  (dele && t && (!pessoais.includes(c) || x.funcionarioId === fid) ? A.set(p, d.ref) : fora.push(c + ' · ' + motivo)); };
/* só as coleções em que os itens dele foram criados; registro de teste de outro trabalho não é tocado */
const cols = ['arquivos', 'padroes', 'cursos', ...pessoais];
for (const c of cols) { const C = db.collection(c);
  for (const d of (await C.orderBy(ID).startAt('teste_').endAt('teste_\uf8ff').get()).docs) poe(c, d, 'id');
  for (const d of (await C.where('teste', '==', true).get()).docs) poe(c, d, 'marca');
  for (const k of ['padraoId', 'cursoId']) for (const d of (await C.where(k, '>=', 'teste_').where(k, '<=', 'teste_\uf8ff').get()).docs) poe(c, d, k); }
const ver = p => p.replaceAll(fid, '<dele>'); let n = 0;
for (const [p, r] of A) { const subs = await r.listCollections(); let s = 0; for (const u of subs) s += (await u.get()).size; n += 1 + s; console.log('ITEM', p.startsWith('padrao_reg/') ? 'padrao_reg/(assinatura de padrão de teste)' : ver(p), s ? '+ ' + s + ' parte(s)' : ''); }
console.log('ITEM total', A.size, 'registros,', n, 'com as partes · fora do critério:', fora.length, fora.join(' | '));
const conta = async () => { const o = {}; for (const c of ['entregas', 'cautelas', 'padroes', 'cursos', 'matriculas', 'treinamentos', 'padrao_reg', 'termos_lgpd', 'cart_nova', 'push_tokens', 'funcionarios']) o[c] = (await db.collection(c).count().get()).data().count; return o; };
console.log('ITEM antes', JSON.stringify(await conta()));
if (APAGAR) { if (A.size !== ESPERADO || fora.length) { console.log('ITEM PARA: a lista mudou'); process.exit(1); } for (const r of A.values()) await db.recursiveDelete(r); console.log('ITEM apagados', A.size); console.log('ITEM depois', JSON.stringify(await conta())); let q = 0; for (const r of A.values()) if ((await r.get()).exists) q++; console.log('ITEM ainda existem', q); }
