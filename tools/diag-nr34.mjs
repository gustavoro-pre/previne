// diag somente leitura: tipo NR-34 e treinamentos NR-34 (contagens e campos; sem nomes)
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const T = (await db.collection('trein_tipos').get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(t => /34/.test((t.norma || '') + (t.nome || '') + t.id));
T.forEach(t => console.log('TIPO34', t.id, '|', t.nome, '| norma', t.norma, '| ch', t.cargaHoraria, '| val', t.validadeMeses, '| conteudo', (t.conteudo || '').length, 'chars | chaves', Object.keys(t).join(',')));
const tr = (await db.collection('treinamentos').get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(t => T.some(x => x.id === t.tipoId));
const c = {}; tr.forEach(t => { const k = [t.origem || '-', t.status || '-', 'conteudo:' + ((t.conteudo || '').length ? 's' : 'n'), 'arq:' + (t.arquivoDrive || t.arquivoId ? 's' : 'n'), 'ch:' + (t.cargaHoraria || 0)].join(' '); c[k] = (c[k] || 0) + 1; });
console.log('TREIN34 total', tr.length, JSON.stringify(c)); const e = tr[0]; if (e) console.log('EXEMPLO chaves', Object.keys(e).join(','));
const ext = (await db.collection('trein_ext').get()).docs.map(d => d.data()).filter(t => /34/.test((t.norma || '') + (t.tipoNome || '') + (t.nome || ''))); console.log('TREIN_EXT34', ext.length);
