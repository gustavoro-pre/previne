// PREVINE · Diagnóstico dos certificados das admissões abertas hoje (só situação dos campos; nada pessoal no log).
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const DESDE = process.env.DESDE || new Date(Date.now() - 36e5 * 30).toISOString().slice(0, 10);
const ads = (await db.collection('admissoes').get()).docs.filter(d => String(d.data().abertoEm || '') >= DESDE && d.data().status === 'aberto' && d.data().altura && /ELETRICISTA/.test(String(d.data().funcao)) && /periculos/i.test(String(d.data().adicional)) && /GACI/i.test(String(d.data().area)));
console.log('admissões abertas desde', DESDE, 'com altura:', ads.length);
let n = 0;
for (const d of ads) {
  const a = d.data(); n++; console.log('#' + n, 'função', a.funcao, '· adicional', a.adicional, '· funcionarioId', !!a.funcionarioId, '· trein:', JSON.stringify(a.trein || {}, (k, v) => typeof v === 'string' && v.length > 40 ? v.slice(0, 12) + '…' : v).slice(0, 900));
  const fid = a.funcionarioId; if (!fid) continue;
  const tr = (await db.collection('treinamentos').where('funcionarioId', '==', fid).get()).docs.map(x => x.data());
  console.log(' treinamentos:', tr.length);
  tr.forEach(t => console.log('  -', t.tipoNome, '| origem', t.origem || '-', '| status', t.status, '| ini', t.inicio, '| fim', t.termino, '| cursoEad', !!t.cursoId, '| instrutor', !!t.instrutor, '| tst', !!t.tst, '| tstAssin', !!t.tstAssin, '| tstRegistro', !!t.tstRegistro, '| rt', !!t.rt, '| arquivo', !!t.certificado || !!t.certId || !!t.arquivoDrive, '| validade', t.validade || '-'));
  const m = (await db.collection('matriculas').where('funcionarioId', '==', fid).get()).docs.map(x => x.data());
  console.log(' matrículas EaD:', m.length); m.forEach(x => console.log('  -', x.cursoNome || x.cursoId, '| status', x.status, '| nota', x.nota, '| concluído', !!x.concluidoEm));
}
const e = (await db.doc('config/empresa').get()).data() || {}; const sg = (await db.doc('config/assinaturas').get()).data() || {};
console.log('empresa: tstNome', !!e.tstNome, '· tstRegistro', !!e.tstRegistro, '· tstAssin em empresa', !!e.tstAssin, '· tstAssin em config/assinaturas', !!sg.tstAssin, '· instrutorAssin', !!sg.instrutorAssin, '· instrutorNome', !!e.instrutorNome);
