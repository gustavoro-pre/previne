// Só leitura: mede o banco (quantidade e tamanho por coleção) para decidir o backup. O log é público: só contagens.
import admin from 'firebase-admin'; import zlib from 'node:zlib'; import fs from 'node:fs'; import { createHash } from 'node:crypto';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); if (!sa.project_id) { console.log('Sem FIREBASE_SA.'); process.exit(0); }
const cred = admin.credential.cert(sa); admin.initializeApp({ credential: cred }); const db = admin.firestore(), ini = Date.now();
/* qual versão das regras está no ar: compara a impressão digital, sem mostrar o texto */
try {
  const tok = (await cred.getAccessToken()).access_token, get = async u => { const r = await fetch('https://firebaserules.googleapis.com/v1/' + u, { headers: { Authorization: 'Bearer ' + tok } }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
  const rel = await get('projects/' + sa.project_id + '/releases/cloud.firestore'), rs = await get(rel.rulesetName);
  const t = rs.source.files[0].content.split('\n').map(x => x.trim()).filter(x => x && !x.startsWith('//')).join('\n'); console.log('regras no ar: ' + createHash('sha256').update(t).digest('hex').slice(0, 16) + ' · publicadas em ' + rel.updateTime);
} catch (e) { console.log('regras: ' + e.message); }
const T = {}; const soma = (n, d) => { const o = T[n] = T[n] || { n: 0, mb: 0, gz: 0 }; o.n++; const s = Buffer.from(JSON.stringify(d.data())); o.mb += s.length / 1048576; };
async function tudo(q, nome, lim) { let u = null; for (;;) { let c = q.orderBy(admin.firestore.FieldPath.documentId()).limit(lim); if (u) c = c.startAfter(u); const s = await c.get(); s.docs.forEach(d => soma(nome || d.ref.parent.parent.parent.id + '/' + d.ref.parent.id, d)); if (s.size < lim) return; u = s.docs[s.docs.length - 1]; } }
const cols = await db.listCollections(), grupos = new Set(['p', 'd']);
await Promise.all(cols.map(async c => { await tudo(c, c.id, 400); const L = await c.limit(40).get(); await Promise.all(L.docs.map(async d => (await d.ref.listCollections()).forEach(x => grupos.add(x.id)))); }));
for (const g of grupos) await tudo(db.collectionGroup(g), '', 25);
const L = Object.entries(T).sort((a, b) => b[1].mb - a[1].mb); console.log('grupos: ' + [...grupos].join(', '));
L.forEach(([k, o]) => console.log(k + ': ' + o.n + ' docs, ' + o.mb.toFixed(2) + ' MB')); console.log('TOTAL ' + L.reduce((a, x) => a + x[1].n, 0) + ' docs, ' + L.reduce((a, x) => a + x[1].mb, 0).toFixed(0) + ' MB em ' + Math.round((Date.now() - ini) / 1000) + ' s');
