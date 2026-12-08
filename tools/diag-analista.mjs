// diag somente leitura: funções "analista de manutenção", kits de eletricista/analista e treinamentos obrigatórios de eletricista. Log: nomes de função/kit/tipo e contagens.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const F = (await db.collection('funcionarios').get()).docs.map(d => d.data()); const c = {};
F.filter(f => f.ativo !== false && /analista|eletricista/.test(norm(f.funcao))).forEach(f => c[f.funcao] = (c[f.funcao] || 0) + 1); console.log('FUNCOES', JSON.stringify(c));
const kits = (await db.collection('kits').get()).docs.map(d => ({ id: d.id, ...d.data() }));
kits.filter(k => /analista|eletricista/.test(norm(k.nome + ' ' + k.funcao + ' ' + (k.funcoesAlt || []).join(' ')))).forEach(k => console.log('KIT', k.id, '|', k.nome, '| funcao:', k.funcao, '| alt:', JSON.stringify(k.funcoesAlt || []), '| adicional:', k.adicional || '-', '| epis:', (k.epis || []).length, '| os:', k.os ? Object.keys(k.os).join(',') + ' cod=' + k.os.codigo + ' rev=' + k.os.revisao : '-'));
const T = (await db.collection('trein_tipos').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const el = T.filter(t => (t.obrig || []).some(o => norm(o) === 'eletricista'));
console.log('TIPOS_ELETRICISTA', el.length, el.map(t => (t.nome || t.norma) + '[' + t.id + '] obrig=' + (t.obrig || []).join('/')).join(' ## '));
const M = (await db.collection('matriz_funcao').get()).docs.filter(d => /eletricista|analista/.test(norm(d.data().funcao))).map(d => d.id + ':' + (d.data().nrs || []).length + ':' + d.data().status); console.log('MATRIZ', M.join(' ; '));
