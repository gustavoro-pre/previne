// Diagnóstico (só leitura): funções TST/auxiliar/operador de produção, matriz, kits e OS. Log: nomes de função/tipos/EPIs e contagens.
import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore(); const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const F = (await db.collection('funcionarios').get()).docs.map(d => d.data());
const cnt = {}; F.filter(f => f.ativo !== false).forEach(f => { const k = String(f.funcao || '').trim(); if (/seguran|operador.*produ|aux/i.test(norm(k))) cnt[k] = (cnt[k] || 0) + 1; });
console.log('FUNÇÕES (ativos):', JSON.stringify(cnt));
const MZ = (await db.collection('matriz_funcao').get()).docs.map(d => ({ id: d.id, ...d.data() }));
MZ.filter(m => /seguran|operador|aux/i.test(norm(m.funcao))).forEach(m => console.log('MATRIZ', m.id, '|', m.funcao, '| status', m.status, '| nrs', JSON.stringify(m.nrs), '| padroes', (m.padroes || []).length, '| exames', String(m.exames || '').slice(0, 80), '| riscos', String(m.riscos || '').slice(0, 80)));
const T = (await db.collection('trein_tipos').get()).docs.map(d => ({ id: d.id, ...d.data() })); const tn = id => { const t = T.find(x => x.id === id); return t ? (t.nome || t.norma) : id; };
T.filter(t => (t.obrig || []).some(o => /seguran|operador.*produ|aux/i.test(norm(o)))).forEach(t => console.log('OBRIG', t.id, tn(t.id), '→', (t.obrig || []).filter(o => /seguran|operador|aux/i.test(norm(o))).join(' ; ')));
const K = (await db.collection('kits').get()).docs.map(d => ({ id: d.id, ...d.data() })); const E = (await db.collection('epis').get()).docs.map(d => ({ id: d.id, ...d.data() })); const en = id => (E.find(e => e.id === id) || {}).nome || id;
K.filter(k => /seguran|operador|aux|produ/i.test(norm(k.nome + ' ' + k.funcao + ' ' + (k.funcoesAlt || []).join(' ')))).forEach(k => console.log('KIT', k.id, '|', k.nome, '| função', k.funcao, '| alt', JSON.stringify(k.funcoesAlt || []), '| EPIs:', (k.epis || []).map(x => en(x.epiId)).join(', '), '| ferr', (k.ferramentas || []).length, '| OS', JSON.stringify(k.os).slice(0, 300), '| campos', Object.keys(k).join(',')));
console.log('treinamentos tipos NR-06/12/10/35:', T.filter(t => /nr[\s\-_.]?0?(6|12|10|35)\b/i.test((t.norma || '') + ' ' + (t.nome || '')) && !t.desconsiderar).map(t => t.id + '=' + (t.nome || t.norma)).join(' | '));
