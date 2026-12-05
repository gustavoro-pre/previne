import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore();
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const L = (await db.collection('admissoes').get()).docs.filter(d => /samela/.test(norm(d.data().nome)));
console.log('admissões encontradas:', L.length);
for (const d of L) { const a = d.data(); console.log(d.id, '| função:', a.funcao, '| vínculo:', a.vinculo, '| status:', a.status, '| textos:', Object.keys(a.textos || {}).join(','), '| assinar:', Object.keys(a.assinar || {}).join(','), '| cand.assin:', Object.keys((a.cand || {}).assin || {}).join(','), '| assinEmp:', Object.keys(a.assinEmp || {}).join(','), '| hist:', Object.keys(a.assinHist || {}).length); }
const K = (await db.collection('kits').get()).docs.map(d => d.data()).filter(k => /eletric/i.test(norm(k.funcao) + ' ' + (k.funcoesAlt || []).join(' ')));
console.log('kits de eletricista:', K.map(k => `${k.nome} (${(k.epis || []).length} itens; função ${k.funcao})`).join(' | '));
