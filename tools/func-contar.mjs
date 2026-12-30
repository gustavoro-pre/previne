// Itens de teste do portal do aluno no cadastro do Gustavo (pedido dele em 29/12/2026). MODO fixo neste arquivo. Repositório público: o log só mostra contagens e sim/não.
import admin from 'firebase-admin'; import { itens } from './itens-teste.mjs';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) }); const db = admin.firestore(), TS = admin.firestore.FieldValue.serverTimestamp;
const MODO = 'ver';
const nm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const F = (await db.collection('funcionarios').get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(f => nm(f.nome) === 'gustavo rogel de almeida');
console.log('cadastros com o nome:', F.length, '· ativos:', F.filter(f => f.ativo !== false).length); if (F.length !== 1 || F[0].ativo === false) { console.log('PARA: não é um cadastro único e ativo'); process.exit(1); }
const f = F[0], U = (await db.collection('usuarios').get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(u => u.papel === 'funcionario' && u.funcionarioId === f.id && u.ativo !== false);
const cpf = String(f.cpf || '').replace(/\D/g, ''), lg = cpf ? await db.doc('login/' + cpf).get() : null;
const pend = (await db.collection('entregas').where('assinStatus', '==', 'pendente').get()).docs.map(d => d.data());
console.log('contas do portal do aluno:', U.length, '· entra pelo CPF:', !!(lg && lg.exists && U.some(u => u.id === lg.data().uid)), '· ainda na senha inicial:', U.map(u => !!u.trocarSenha).join(), '· e-mail no cadastro:', !!f.email, '· celular no cadastro:', !!f.telefone);
const nova = await db.doc('cart_nova/' + f.id).get(); const tk = (await db.collection('push_tokens').get()).docs.map(d => d.data()).filter(t => U.some(u => u.id === t.uid)); console.log('foto mandada:', nova.exists, '· aparelhos com lembrete:', tk.length);
const tot = {}; for (const c of ['matriculas', 'treinamentos', 'padrao_reg']) tot[c] = (await db.collection(c).where('funcionarioId', '==', f.id).get()).size; tot.padroesDele = (await db.collection('padroes').get()).docs.map(d => d.data()).filter(p => p.ativo !== false && ((p.inc || []).includes(f.id) || (p.subIds || []).some(s => (f.subareas || []).includes(s)))).length;
console.log('já tem no portal:', JSON.stringify(tot)); console.log('entregas esperando assinatura no banco: teste', pend.filter(e => e.teste).length, '· de verdade', pend.filter(e => !e.teste).length);
const dia = '2026-12-29', I = itens(f, dia, new Date().toISOString());
if (MODO === 'criar') { let n = 0, ja = 0; for (const [p, x] of Object.entries(I)) { const r = db.doc(p); if ((await r.get()).exists) { ja++; continue; } await r.create({ ...x, _upd: TS() }); n++; } console.log('criados:', n, '· já existiam:', ja); }
