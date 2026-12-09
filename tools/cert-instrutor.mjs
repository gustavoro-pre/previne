// Preenche instrutor/RT/TST de um certificado EaD que saiu em branco, copiando dos outros certificados do mesmo tipo (aprovado pelo Gustavo em 09/12/2026).
// Só preenche campo vazio. MODO=teste só confere. Log sem nome do funcionário.
import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) }); const db = admin.firestore();
const re = new RegExp(process.env.NOME || '^$', 'i'), reT = new RegExp(process.env.TIPO || '^$', 'i'), GRAVAR = process.env.MODO === 'gravar';
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim(); const C = ['instrutor', 'instrutorQualif', 'rt', 'rtQualif', 'tst', 'tstRegistro'];
const T = (await db.collection('treinamentos').get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(r => r.origem === 'ead' && reT.test(String(r.tipoNome || '')));
if (process.env.MODO === 'tocar') { const P = T.filter(r => re.test(norm(r.nome))); for (const r of P) await db.doc('treinamentos/' + r.id).update({ _upd: admin.firestore.FieldValue.serverTimestamp() }); console.log('marcados como alterados (para os aparelhos recarregarem):', P.length); process.exit(0); }
const alvo = T.filter(r => re.test(norm(r.nome)) && !C.some(c => String(r[c] || '').trim())); const ref = T.filter(r => C.every(c => c === 'tstRegistro' || String(r[c] || '').trim()));
const combos = new Set(ref.map(r => C.map(c => String(r[c] || '')).join('|'))); console.log('certificados do tipo:', T.length, '| de referência:', ref.length, '| combinações diferentes de instrutor/RT/TST:', combos.size, '| a corrigir:', alvo.length);
if (combos.size !== 1 || alvo.length !== 1) { console.log('Parei: esperava 1 combinação e 1 certificado a corrigir.'); process.exit(0); }
const d = {}; C.forEach(c => { if (String(ref[0][c] || '').trim()) d[c] = ref[0][c]; }); console.log('campos a preencher:', Object.keys(d).join(', '), '| curso igual ao de referência:', alvo[0].cursoId === ref[0].cursoId, '| campos extras de referência:', ['instrPadrao', 'instrutorUid', 'rtUid', 'tstUid'].filter(k => ref[0][k] !== undefined).join(',') || '-');
if (GRAVAR) { await db.doc('treinamentos/' + alvo[0].id).update(Object.assign(d, { _upd: admin.firestore.FieldValue.serverTimestamp(), corrigidoEm: new Date().toISOString(), corrigidoObs: 'instrutor/RT/TST preenchidos (estavam em branco) – OK do Gustavo em 09/12/2026' })); console.log('gravado'); }
