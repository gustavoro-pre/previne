// Aviso de "de acordo" pendente para os certificados NR-34 (08/12/2026): o verso foi corrigido, então as aprovações antigas deixaram de valer.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const norm = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
const chave = n => norm(n).replace(/[^a-z0-9]+/g, '_');
const tr = (await db.collection('treinamentos').where('tipoId', '==', 'nr34').get()).docs.map(d => d.data()).filter(t => t.origem === 'ead');
const nomes = new Map(); tr.forEach(r => [r.instrutor, r.rt, r.tst].forEach(n => { if (chave(n)) nomes.set(chave(n), n); }));
console.log('registros NR-34:', tr.length, '| aprovadores:', nomes.size);
const toks = (await db.collection('push_tokens').get()).docs.map(d => ({ id: d.id, ...d.data() }));
let env = 0;
for (const [k, n] of nomes) {
  const alvo = toks.filter(t => chave(t.nome) === k); console.log('aprovador', env + 1, '| aparelhos:', alvo.length);
  for (const t of alvo) { try { await admin.messaging().send({ token: t.token, webpush: { headers: { Urgency: 'high', TTL: '86400' }, data: { title: 'De acordo pendente (NR-34)', body: `${tr.length} certificados NR-34 foram corrigidos (verso) e precisam do seu de acordo de novo.`, url: '/treinamentos/#aprov', tag: 'aprov-nr34' } } }); env++; } catch (e) { console.log('falha no envio:', e.errorInfo && e.errorInfo.code || e.code || ''); } }
}
console.log('Avisos enviados:', env);
