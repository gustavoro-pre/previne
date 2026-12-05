// PREVINE · Diagnóstico: kits de eletricista e EPIs de blusa/calça NR-10 (só nomes de catálogo e quantidades). Só lê.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const epis = new Map((await db.collection('epis').get()).docs.map(d => [d.id, d.data()]));
const kits = (await db.collection('kits').get()).docs.map(d => d.data());
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
console.log('KITS com ELETRIC:');
kits.filter(k => /ELETRIC/.test(norm(k.nome) + norm(k.funcao) + norm((k.funcoesAlt || []).join(' ')))).forEach(k => console.log(' -', k.nome, '| funcao:', k.funcao, '| alt:', (k.funcoesAlt || []).join(', '), '| adicional:', k.adicional || '-', '| EPIs:', (k.epis || []).map(x => (epis.get(x.epiId) || {}).nome + ' x' + x.qtd).join('; ')));
console.log('EPIS blusa/calça/arco:');
[...epis.entries()].filter(([, e]) => /BLUS|CALCA|ARCO|CAMISA|VESTIMENTA|JAQUETA|UNIFORME|NR.?10/.test(norm(e.nome))).forEach(([id, e]) => console.log(' -', e.nome, '| CA', e.ca || '-', '| ativo', e.ativo !== false, '| estoque', e.estoque ?? '-', '| noKit', kits.filter(k => (k.epis || []).some(x => x.epiId === id)).map(k => k.nome).join(', ') || 'nenhum'));
