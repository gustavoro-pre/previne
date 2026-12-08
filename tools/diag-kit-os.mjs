// diag somente leitura: estrutura do campo os do kit "OS ELETRICISTA" (tipos e amostras curtas)
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const k = (await db.collection('kits').get()).docs.map(d => d.data()).find(x => x.nome === 'OS ELETRICISTA');
const sh = (v, d = 0) => Array.isArray(v) ? `[${v.length}] ` + (v.length ? sh(v[0], d + 1) : '') : (v && typeof v === 'object') ? '{' + Object.entries(v).map(([a, b]) => a + ': ' + sh(b, d + 1)).join(', ') + '}' : JSON.stringify(v).slice(0, 90);
for (const [a, b] of Object.entries(k.os)) console.log('OSKEY', a, '=>', sh(b));
console.log('KITKEYS', Object.keys(k).join(','), '| epis[0]', JSON.stringify((k.epis || [])[0]), '| ferr', JSON.stringify((k.ferramentas || []).slice(0, 2)));
