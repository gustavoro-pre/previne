// PREVINE · Contagem do cadastro de funcionários (diagnóstico dos indicadores). Repositório público: só contagens.
import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore();
const F = (await db.collection('funcionarios').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const at = F.filter(f => f.ativo !== false); const pj = at.filter(f => f.vinculo === 'PJ');
const semUpd = F.filter(f => !f._upd).length;
const meta = (await db.doc('cache/funcionarios').get()).data() || {};
const em = meta.em && meta.em.toDate ? meta.em.toDate() : meta.em;
const depois = F.filter(f => f._upd && em && f._upd.toDate() > em).length;
const sit = {}; at.forEach(f => sit[f.situacao || '(vazio)'] = (sit[f.situacao || '(vazio)'] || 0) + 1);
const inat = F.filter(f => f.ativo === false); const admiss = inat.filter(f => /admiss/i.test(f.situacao || '')).length;
console.log(`TOTAL ${F.length} · ATIVOS ${at.length} (CLT ${at.length - pj.length} · PJ ${pj.length}) · INATIVOS ${inat.length} (em admissão ${admiss})`);
console.log('SITUACAO ativos', JSON.stringify(sit));
console.log(`CACHE funcionarios: foto em ${em ? new Date(em).toISOString() : '(sem meta)'} · alterados depois da foto ${depois} · docs sem _upd ${semUpd}`);
