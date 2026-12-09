// Diagnóstico do de acordo nos certificados de uma pessoa (não imprime nome do funcionário nem CPF)
import admin from 'firebase-admin'; import crypto from 'node:crypto';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) }); const db = admin.firestore();
const re = new RegExp(process.env.NOME || '^$', 'i'), reT = new RegExp(process.env.TIPO || '.', 'i');
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim(); const str = v => typeof v === 'string' ? v : (v == null ? '' : String(v));
const num = v => { const n = typeof v === 'number' ? v : parseFloat(str(v).replace(/\./g, '').replace(',', '.')); return isFinite(n) ? n : 0; }; const soDig = v => str(v).replace(/\D/g, '');
const canon = r => ['PREVINE-CERT-v1', r.codigo, r.nome, soDig(r.cpf), r.tipoNome, r.norma, num(r.cargaHoraria), r.inicio, r.termino, r.validade, r.instrutor, r.instrutorQualif, r.rt, r.rtQualif, r.tst, r.tstRegistro, str(r.conteudo).replace(/\s+/g, ' ').trim()].map(str).join('|');
const sha = t => crypto.createHash('sha256').update(t, 'utf8').digest('hex'); const key = n => norm(n).replace(/[^a-z0-9]+/g, '_');
const U = (await db.collection('usuarios').get()).docs.map(d => d.data());
const T = (await db.collection('treinamentos').get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(r => re.test(norm(r.nome)) && reT.test(str(r.tipoNome) + ' ' + str(r.norma)));
console.log('certificados encontrados:', T.length);
for (const r of T) { const h = sha(canon(r)); const L = []; const add = (n, p) => { if (str(n).trim() && !L.some(x => norm(x.n) === norm(n))) L.push({ n: str(n).trim(), p }); };
  add(r.instrutor, norm(r.rt) === norm(r.instrutor) ? 'Instrutor e RT' : 'Instrutor'); if (norm(r.rt) !== norm(r.instrutor)) add(r.rt, 'RT'); add(r.tst, 'TST');
  console.log('---', r.id.slice(0, 8), '|', r.tipoNome, '| origem', r.origem || '-', '| status', r.status || r.situacao || '-', '| término', r.termino, '| atualizado', str(r.atualizadoEm || r._upd || '').slice(0, 16), '| chaves aprov:', Object.keys(r.aprov || {}).join(',') || 'nenhuma');
  { const ms = (await db.collection('matriculas').where('certId', '==', r.id).get()).docs.map(x => x.data()); console.log('     participante: assinAluno no certificado =', !!(r.assinAluno && r.assinAluno.img), '| matrícula com assinatura do certificado =', ms.some(m => m.assinCert && (m.assinCert.img || m.assinCert.em)), '| matrículas', ms.length); }
  for (const a of L) { const ap = (r.aprov || {})[key(a.n)]; const u = U.find(x => norm(x.nome) === norm(a.n)); const temImg = u ? Object.keys(u).filter(k => /assin/i.test(k) && u[k]).join(',') || 'SEM assinatura cadastrada' : 'sem usuário com esse nome';
    console.log('    ', a.p, '=', a.n.split(' ').slice(0, 2).join(' '), '|', ap ? `de acordo em ${str(ap.em).slice(0, 16)} hashIgual=${ap.hash === h}` : 'SEM de acordo', '| usuário:', temImg); } }
