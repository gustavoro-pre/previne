// PREVINE · Exige senha nova no próximo acesso ao portal do aluno dos candidatos cuja senha provisória apareceu num log público (04/12/2026).
// Marca usuarios/{uid}.trocarSenha = true para os funcionários das admissões de eletricista abertas em 03–04/12. Log: só contagem.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const GRAVAR = process.env.MODO === 'gravar';
const ads = (await db.collection('admissoes').get()).docs.filter(d => { const a = d.data(); return String(a.abertoEm || '') >= '2026-12-03' && a.status === 'aberto'; });
const fids = new Set(ads.map(d => d.data().funcionarioId).filter(Boolean));
const us = (await db.collection('usuarios').where('papel', '==', 'funcionario').get()).docs.filter(d => fids.has(d.data().funcionarioId));
console.log('admissões abertas desde 03/12:', ads.length, '· usuários do portal do aluno ligados:', us.length, '· já com troca exigida:', us.filter(d => d.data().trocarSenha === true).length);
if (GRAVAR) { for (const d of us) await d.ref.update({ trocarSenha: true }); console.log('Marcados:', us.length); } else console.log('Modo teste: nada gravado.');
