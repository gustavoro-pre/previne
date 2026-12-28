// PREVINE · Passa para o link único (número + CPF, e a pessoa cria a senha) os 5 acessos antigos que nunca criaram a senha. Sim do Gustavo em 28/12/2026.
// Só mexe em quem está no relatório de 27/12 como "não entrou" E continua sem senha própria. A conta, os cursos e as assinaturas ficam os mesmos: muda só a senha provisória.
// Quem não tem matrícula passa a entrar com o código da folha (o CPF deixa de ser o login principal). Log público: só contagens.
import admin from 'firebase-admin'; import { google } from 'googleapis';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore(), auth = admin.auth();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] }) });
const GRAVAR = process.env.GRAVAR === 'sim', str = v => v == null ? '' : String(v), dig = v => str(v).replace(/\D/g, ''), chaveDe = m => str(m).toLowerCase().replace(/[^a-z0-9]/g, '');
const rel = await drive.files.get({ fileId: '1RRY30GgJ0ulyHdWfiw5urweS09rRfG7N', alt: 'media', supportsAllDrives: true }, { responseType: 'text' }); const R = typeof rel.data === 'string' ? JSON.parse(rel.data) : rel.data;
const ids = R.ativos.filter(x => x.acesso === 'nao_entrou' && x.criadoEm < '2026-12-27T23:50').map(x => x.id); console.log('No relatório:', ids.length); if (ids.length !== 5) process.exit(1);
const conta = async () => ({ contas: (await db.collection('usuarios').where('papel', '==', 'funcionario').get()).size, logins: (await db.collection('login').get()).size });
const feito = async id => { const [m, p, t] = await Promise.all(['matriculas', 'padrao_reg', 'treinamentos'].map(c => db.collection(c).where('funcionarioId', '==', id).get())); return JSON.stringify([m, p, t].map(s => s.docs.map(d => [d.id, d.updateTime.toMillis()]).sort())); };
const antes = await conta(); const n = { trocados: 0, comCodigoDaFolha: 0, jaTinhamSenha: 0, pulados: 0, conferidos: 0, estudoIgual: 0 };
for (const id of ids) {
  const f = (await db.doc('funcionarios/' + id).get()).data() || {}; const us = (await db.collection('usuarios').where('funcionarioId', '==', id).get()).docs.filter(d => d.data().papel === 'funcionario' && d.data().ativo !== false);
  if (us.length !== 1 || f.ativo === false || dig(f.cpf).length !== 11) { n.pulados++; continue; }
  const u = us[0], d = u.data(); if (d.trocarSenha !== true || d.senhaTrocadaEm) { n.jaTinhamSenha++; continue; }
  const mat = chaveDe(f.matricula), k = mat || chaveDe(f.codFolha); if (!k) { n.pulados++; continue; }
  const lk = await db.doc('login/' + k).get(); if (lk.exists && lk.data().uid !== u.id) { n.pulados++; continue; }
  const est = await feito(id); if (!mat) n.comCodigoDaFolha++; if (!GRAVAR) { n.trocados++; continue; }
  const trocaEmail = str(d.login) !== k && !lk.exists, email = trocaEmail ? k + '@aluno.previne.app' : d.email;
  await auth.updateUser(u.id, trocaEmail ? { password: dig(f.cpf), email } : { password: dig(f.cpf) }); await auth.revokeRefreshTokens(u.id);
  if (trocaEmail) { const b = db.batch(); b.update(u.ref, { email, login: k }); b.set(db.doc('login/' + k), { email, v: 1, uid: u.id, funcionarioId: id, em: new Date().toISOString() }); const a = db.doc('login/' + d.login); if ((await a.get()).exists) b.update(a, { email }); await b.commit(); }
  n.trocados++; const [a2, u2, l2] = await Promise.all([auth.getUser(u.id), u.ref.get(), db.doc('login/' + k).get()]);
  if (a2.email === email && !a2.disabled && u2.data().trocarSenha === true && u2.data().login === k && l2.data().uid === u.id && l2.data().email === email) n.conferidos++; if (await feito(id) === est) n.estudoIgual++;
}
console.log(GRAVAR ? 'GRAVADO' : 'SIMULAÇÃO', Object.entries(n).map(([k, v]) => k + '=' + v).join(' ')); const dep = await conta(); console.log(`contas ${antes.contas} para ${dep.contas} · logins ${antes.logins} para ${dep.logins}`);
