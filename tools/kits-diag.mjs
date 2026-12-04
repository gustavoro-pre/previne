// PREVINE · Diagnóstico: matriz de eletricista × tipos × cursos EaD (só nomes de configuração). Só lê.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const nm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const mz = (await db.collection('matriz_funcao').get()).docs.filter(d => /eletric/.test(nm(d.id))).map(d => ({ id: d.id, funcao: d.data().funcao, status: d.data().status, nrs: d.data().nrs }));
console.log('MZ', JSON.stringify(mz));
const tp = (await db.collection('trein_tipos').get()).docs.map(d => ({ id: d.id, ...d.data() }));
console.log('TIPOS_ELET', JSON.stringify(tp.filter(t => (t.obrig || []).some(o => /eletric/.test(nm(o)))).map(t => ({ id: t.id, norma: t.norma, nome: t.nome, obrig: t.obrig }))));
console.log('TIPOS_NR', JSON.stringify(tp.filter(t => /nr-?(06|6|10|12|35)\b/i.test((t.norma || '') + ' ' + (t.nome || ''))).map(t => ({ id: t.id, norma: t.norma, nome: t.nome, ativo: t.ativo }))));
const cu = (await db.collection('cursos').get()).docs.map(d => ({ id: d.id, nome: d.data().nome, tipoId: d.data().tipoId, ativo: d.data().ativo }));
console.log('CURSOS', JSON.stringify(cu));
