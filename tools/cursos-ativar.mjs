// PREVINE · Ativa os cursos NR-10 Básico e NR-35 (aprovado pelo Gustavo 04/12) com ele como instrutor.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const GRAVAR = process.env.MODO === 'gravar';
const INSTR = { instrPadrao: false, instrutor: 'Gustavo Rogel de Almeida', instrutorQualif: 'Engenheiro Eletricista' };
const nm = x => String(x ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const emp = (await db.doc('config/empresa').get()).data() || {};
const empOk = nm(emp.instrutorNome).startsWith('gustavo');
console.log('Empresa: instrutor é o Gustavo?', empOk, '· tem qualificação/registro?', !!String(emp.instrutorQualif || '').trim(), '· tem assinatura?', !!emp.instrutorAssin, '· tem TST?', !!String(emp.tstNome || '').trim());
const docs = (await db.collection('cursos').get()).docs.filter(d => /^NR-10 Básico|^NR-35 · Trabalho em Altura|^NR-34 · Trabalho a Quente/.test(String(d.data().nome || '')));
for (const d of docs) {
  const x = d.data(); const nr35 = /^NR-35/.test(x.nome);
  const upd = Object.assign({ ativo: true }, empOk ? { instrPadrao: true, instrutor: '', instrutorQualif: '' } : INSTR, nr35 ? { descricao: 'Treinamento presencial. A apostila e a prova ficam no portal para o aluno chegar sabendo; a segunda metade da carga horária é a prática presencial, confirmada pelo responsável antes do certificado.' } : {});
  console.log(GRAVAR ? 'ATIVA' : 'ATIVARIA', x.nome, '· ativo antes:', x.ativo);
  if (GRAVAR) { await d.ref.update(upd); await db.doc('cursos_priv/' + d.id).set({ instrutorAssin: '' }, { merge: true }); }
}
console.log(docs.length, 'curso(s)', GRAVAR ? '· GRAVADO' : '· TESTE');
