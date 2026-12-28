// PREVINE · Entrada no EAD pelo CPF: para cada funcionário ativo com acesso, o CPF passa a apontar para a mesma conta (login/{cpf}). Pedido do Gustavo em 28/12/2026.
// Só acrescenta: não muda conta, senha, matrícula nem curso, e quem já criou a senha continua com a dela. Não toca em quem não está ativo. Log público: só contagens.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore(), auth = admin.auth();
const GRAVAR = process.env.GRAVAR === 'sim', str = v => v == null ? '' : String(v), dig = v => str(v).replace(/\D/g, '');
const cpfOk = c => { if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false; for (const n of [9, 10]) { let s = 0; for (let i = 0; i < n; i++) s += +c[i] * (n + 1 - i); if ((s * 10) % 11 % 10 !== +c[n]) return false; } return true; };
const all = async c => (await db.collection(c).get()).docs.map(d => ({ id: d.id, ...d.data() }));
const [F, U, L] = await Promise.all(['funcionarios', 'usuarios', 'login'].map(all)); const lg = Object.fromEntries(L.map(x => [x.id, x])), at = F.filter(f => f.ativo !== false), n = {}; const mais = k => { n[k] = (n[k] || 0) + 1; };
const AU = {}; let tk; do { const r = await auth.listUsers(1000, tk); r.users.forEach(u => { AU[u.uid] = u; }); tk = r.pageToken; } while (tk);
const rep = {}; at.forEach(f => { const c = dig(f.cpf); if (c) rep[c] = (rep[c] || 0) + 1; }); const alvo = [];
for (const f of at) { mais('ativos'); const us = U.filter(u => u.papel === 'funcionario' && u.ativo !== false && u.funcionarioId === f.id), c = dig(f.cpf);
  if (us.length !== 1) { mais(us.length ? 'maisDeUmaConta' : 'semAcesso'); continue; } const u = us[0], a = AU[u.id]; if (!a || a.disabled || a.email !== u.email) { mais('contaComProblema'); continue; } if (!cpfOk(c)) { mais('cpfInvalido'); continue; } if (rep[c] > 1) { mais('cpfRepetido'); continue; }
  if (u.trocarSenha === true) { mais('semSenhaPropria'); if (a.metadata.lastSignInTime) mais('semSenhaPropriaMasJaAbriu'); mais(u.por === 'lote-ead' ? 'provisoriaDoLote' : 'provisoriaDeOutraOrigem'); } else mais('comSenhaPropria');
  if (str(u.senhaTrocadaEm) > '2026-12-27T23:50') mais('criouSenhaDepoisDoLote'); if (a.metadata.lastSignInTime && Date.parse(a.metadata.lastSignInTime) > Date.parse('2026-12-28T00:10:00Z')) mais('entrouDepoisDe21h10');
  const x = lg[c]; if (x && x.uid === u.id) { mais('jaTemCpf'); continue; } if (x && x.funcionarioId !== f.id) { const v = U.find(y => y.id === x.uid); mais(v && v.ativo !== false ? 'cpfDeOutraContaAtiva' : 'cpfDeContaDesativada'); if (v && v.ativo !== false) continue; } else if (x) mais('cpfDeContaAntigaDaPessoa'); alvo.push({ c, u, f, tinha: !!x }); }
console.log('CONFERÊNCIA', JSON.stringify(n), '· a acrescentar', alvo.length, '· logins hoje', L.length);
if (GRAVAR) { const em = new Date().toISOString(); let novos = 0; for (let i = 0; i < alvo.length; i += 200) { const b = db.batch(); alvo.slice(i, i + 200).forEach(x => { b.set(db.doc('login/' + x.c), { email: x.u.email, v: 1, uid: x.u.id, funcionarioId: x.f.id, em }); if (!x.tinha) novos++; }); await b.commit(); }
  const [U2, L2] = await Promise.all(['usuarios', 'login'].map(all)); const l2 = Object.fromEntries(L2.map(x => [x.id, x])); const J = o => JSON.stringify(Object.keys(o).sort().map(k => [k, o[k]])); const u2 = Object.fromEntries(U2.map(x => [x.id, x]));
  const certos = alvo.filter(x => l2[x.c] && l2[x.c].uid === x.u.id && l2[x.c].email === x.u.email).length, tocados = new Set(alvo.map(x => x.c));
  console.log(`GRAVADO ${alvo.length} · conferidos ${certos} · logins ${L.length} para ${L2.length} (esperado ${L.length + novos}) · contas iguais ${U.every(u => u2[u.id] && J(u2[u.id]) === J(u))} · logins antigos iguais ${L.every(x => tocados.has(x.id) || J(l2[x.id]) === J(x))}`); }
else console.log('SIMULAÇÃO: nada gravado');
