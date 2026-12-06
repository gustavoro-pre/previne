// Dados do cadastro do portal para o novato de matrícula 986 (sem CPF/PIS no log). SOMENTE LEITURA.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const F = (await db.collection('funcionarios').get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(f => String(f.matricula || f.codFolha || '') === '986' || /est[êe]v[ãa]o/i.test(f.nome || ''));
F.forEach(f => console.log('FUNC', JSON.stringify({ nome: (f.nome || '').split(' ')[0], funcao: f.funcao, area: f.area || null, subarea: f.subarea || null, unidade: f.unidade || null, vinculo: f.vinculo || null, admissao: f.admissao || null, matricula: f.matricula || null, codFolha: f.codFolha || null, temCPF: !!f.cpf, temPIS: !!(f.pis || (f.cand && f.cand.pis)), temNasc: !!f.nascimento })));
console.log('achados:', F.length);
