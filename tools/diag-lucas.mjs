// Diagnóstico (só leitura): Lucas Wendell – função e treinamentos obrigatórios.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const adm = (await db.collection('admissoes').get()).docs.filter(d => /lucas wend/.test(norm(d.data().nome)));
adm.forEach(d => { const a = d.data(); console.log('ADMISSÃO', d.id, '| funcao:', a.funcao, '| area:', a.area, '| sub:', a.subarea, '| funcionarioId:', a.funcionarioId, '| trein:', JSON.stringify(a.trein || null).slice(0, 300)); });
const fu = (await db.collection('funcionarios').get()).docs.filter(d => /lucas wend/.test(norm(d.data().nome)));
fu.forEach(d => { const f = d.data(); console.log('FUNCIONÁRIO', d.id, '| funcao:', f.funcao, '| area:', f.area, '| sub:', f.subarea, '| status:', f.status); });
const T = (await db.collection('trein_tipos').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const fs = new Set(); T.forEach(t => (t.obrig || []).forEach(o => { if (/aciaria|operador|tarugo/.test(norm(o))) fs.add(o); }));
console.log('FUNÇÕES com operador/aciaria/tarugo em obrig:', [...fs].join(' | '));
for (const id of ['nr06', 'nr6', 'nr12', 'nr34']) { const t = T.find(x => x.id === id); console.log('TIPO', id, t ? (t.nome + ' | obrig ' + (t.obrig || []).length + ' | desconsiderar ' + t.desconsiderar) : 'NÃO EXISTE'); }
console.log('Tipos NR:', T.filter(t => /nr.?0?(6|12|34)\b/.test(norm(t.id + ' ' + (t.norma || '')))).map(t => t.id + '=' + t.nome).join(' | '));
const mf = (await db.collection('matriz_funcao').get()).docs.filter(d => /aciaria|operador/.test(norm(d.data().funcao || d.id)));
mf.forEach(d => console.log('MATRIZ', d.id, '|', d.data().funcao, '|', (d.data().nrs || []).join(','), '|', d.data().status));
const kits = (await db.collection('kits').get()).docs.filter(d => /aciaria|operador/.test(norm(d.data().nome + ' ' + d.data().funcao)));
kits.forEach(d => console.log('KIT', d.id, '|', d.data().nome, '|', d.data().funcao));
