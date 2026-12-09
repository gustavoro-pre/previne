// Compara os CAMPOS (só nomes/tipos, sem valores pessoais) do certificado de uma pessoa com um certificado de referência do mesmo tipo.
import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) }); const db = admin.firestore();
const re = new RegExp(process.env.NOME || '^$', 'i'), reT = new RegExp(process.env.TIPO || '^$', 'i'); const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const T = (await db.collection('treinamentos').get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(r => r.origem === 'ead' && reT.test(String(r.tipoNome || '')));
const a = T.find(r => re.test(norm(r.nome))), b = T.find(r => r !== a && r.aprov);
const tp = v => v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v === 'object' ? (v.toDate ? 'timestamp' : 'obj{' + Object.keys(v).join(',') + '}') : typeof v === 'string' ? (v ? 'texto(' + v.length + ')' : 'VAZIO') : typeof v;
const ks = [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].sort();
for (const k of ks) { const x = a && k in a ? tp(a[k]) : 'AUSENTE', y = b && k in b ? tp(b[k]) : 'AUSENTE'; if (x.replace(/\(\d+\)/, '') !== y.replace(/\(\d+\)/, '') || ['inicio', 'termino', 'validade', 'codigo', 'cargaHoraria'].includes(k)) console.log(k.padEnd(18), '| dele:', x.slice(0, 70), '| referência:', y.slice(0, 70)); }
console.log('inicio/termino/validade dele:', a.inicio, a.termino, a.validade, '| ref:', b.inicio, b.termino, b.validade);
const us = (await db.collection('usuarios').get()).docs.map(d => d.data()); const g = us.filter(u => /gustavo rogel|karen cristina/.test(norm(u.nome))); g.forEach(u => console.log('usuário', norm(u.nome).split(' ').slice(0, 2).join(' '), '| papel', u.papel, '| papéis', JSON.stringify(u.papeis || u.modulos || u.acessos || {}).slice(0, 160), '| ativo', u.ativo));
