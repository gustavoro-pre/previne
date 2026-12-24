// Vai e volta do backup com dados inventados, no emulador. MODS=<package.json com firebase-admin> node tools/teste-backup.mjs
import { createRequire } from 'node:module'; import { copiar, restaurar, vai } from './backup-banco.mjs'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
const admin = createRequire(process.env.MODS || import.meta.url)('firebase-admin'), F = admin.firestore; const A = admin.initializeApp({ projectId: 'demo-bk' + Date.now() }, 'a').firestore(), B = admin.initializeApp({ projectId: 'demo-bk2' + Date.now() }, 'b').firestore();
for (let i = 0; i < 320; i++) await A.doc('funcionarios/f' + i).set({ nome: 'Pessoa ' + i, em: F.Timestamp.now(), n: i, l: [1, { a: null }] });
await A.doc('docfiles/x').set({ nome: 'a.pdf' }); for (let i = 0; i < 25; i++) await A.doc('docfiles/x/p/' + i).set({ i, d: 'z'.repeat(9e4) }); await A.doc('orfao/some/p/0').set({ b: Buffer.from([1, 2, 255]), r: A.doc('funcionarios/f1') }); await A.doc('cache/funcionarios').set({ x: 1 });
const arq = path.join(os.tmpdir(), 'bk.ndjson.gz'), r = await copiar(A, arq, F); assert.equal(r.total, 347); assert.ok(!r.n.cache);
await B.doc('funcionarios/f5').set({ nome: 'mudou depois' }); const so = await restaurar(B, arq, F, { gravar: false }); assert.equal(so.volta, 346); assert.equal((await B.collection('funcionarios').count().get()).data().count, 1);
await restaurar(B, arq, F, { gravar: true }); assert.equal((await B.doc('funcionarios/f5').get()).data().nome, 'mudou depois');
for (const p of ['funcionarios/f319', 'docfiles/x/p/24', 'orfao/some/p/0']) { const x = JSON.stringify(vai((await A.doc(p).get()).data())), y = JSON.stringify(vai((await B.doc(p).get()).data())); assert.equal(y, x, p); }
fs.unlinkSync(arq); console.log('backup: cópia e volta ok (347 documentos)'); process.exit(0);
