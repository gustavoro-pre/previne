// PREVINE · Quem já tem acesso ao EAD (portal do aluno). Só leitura no Firestore e no Auth: não cria acesso, não muda senha.
// Relatório com nomes (sem CPF, sem senha, sem login) no Drive (_RESULTADOS); repositório público: log só com contagens.
import admin from 'firebase-admin'; import { google } from 'googleapis'; import { Readable } from 'stream';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
const PASTA = '1kX1RJ0zfZ9eMand9YHng4D4NbqqPATh5';
const str = v => v == null ? '' : String(v), dig = v => str(v).replace(/\D/g, '');
const chave = m => str(m).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
const nomeN = n => str(n).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
const hoje = new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10);
const addMeses = (d, m) => { const x = new Date(str(d).slice(0, 10) + 'T12:00:00Z'); x.setUTCMonth(x.getUTCMonth() + m); return x.toISOString().slice(0, 10); };
const all = async c => (await db.collection(c).get()).docs.map(d => ({ id: d.id, ...d.data() }));
const [F, U, L, M, C, P, R, T] = await Promise.all(['funcionarios', 'usuarios', 'login', 'matriculas', 'cursos', 'padroes', 'padrao_reg', 'treinamentos'].map(all));
const AU = {}; let tk; do { const r = await admin.auth().listUsers(1000, tk); r.users.forEach(u => { AU[u.uid] = u; }); tk = r.pageToken; } while (tk);
const por = (L, k) => { const o = {}; L.forEach(x => { (o[x[k]] = o[x[k]] || []).push(x); }); return o; };
const lg = {}; L.forEach(x => { lg[x.id] = x; }); const cur = {}; C.forEach(c => { cur[c.id] = c; });
const mF = por(M, 'funcionarioId'), rF = por(R, 'funcionarioId'), tF = por(T, 'funcionarioId');
const alunos = U.filter(u => u.papel === 'funcionario'), alF = por(alunos.filter(u => u.ativo !== false), 'funcionarioId'), alFtodos = por(alunos, 'funcionarioId');
const equipe = U.filter(u => u.papel !== 'funcionario' && u.ativo !== false); const eqNome = new Set(equipe.map(u => nomeN(u.nome))), eqId = new Set(equipe.map(u => u.funcionarioId).filter(Boolean));
const at = F.filter(f => f.ativo !== false); const cont = {}; at.forEach(f => { const k = chave(f.matricula); if (k) cont[k] = (cont[k] || 0) + 1; });
function linha(f) {
  const us = (alF[f.id] || []).slice().sort((a, b) => (a.trocarSenha ? 1 : 0) - (b.trocarSenha ? 1 : 0) || str(b.criadoEm).localeCompare(str(a.criadoEm))); const u = us[0]; const a = u && AU[u.id];
  const L1 = u && lg[u.login]; const entrou = !!u && u.trocarSenha !== true; const subs = Array.isArray(f.subareas) ? f.subareas : []; const k = chave(f.matricula);
  const ms = (mF[f.id] || []).filter(m => cur[m.cursoId] && cur[m.cursoId].ativo !== false); const msPend = ms.filter(m => !(m.concluidoEm && m.assinCert));
  const ps = P.filter(p => p.ativo !== false && !(p.exc || []).includes(f.id) && ((p.inc || []).includes(f.id) || (p.subIds || []).some(s => subs.includes(s))));
  const psPend = ps.filter(p => { const r = (rF[f.id] || []).filter(r => r.padraoId === p.id && str(r.rev) === str(p.rev)).sort((x, y) => str(y.data).localeCompare(str(x.data)))[0]; return !r || (Number(p.reciclMeses) > 0 && addMeses(r.data, Number(p.reciclMeses)) < hoje); });
  const ts = (tF[f.id] || []).filter(r => r.turma && !r.cursoId && r.origem !== 'historico' && !r.assinAluno && str(r.inicio) && str(r.inicio) <= hoje);
  return { id: f.id, nome: str(f.nome), matricula: str(f.matricula), area: str(f.area), subarea: str(f.subarea), unidade: str(f.unidade), funcao: str(f.funcao), situacao: str(f.situacao), vinculo: str(f.vinculo), admissao: str(f.admissao).slice(0, 10), ativo: f.ativo !== false,
    acesso: !u ? 'sem' : entrou ? 'entrou' : 'nao_entrou', criadoEm: u ? str(u.criadoEm) : '', senhaTrocadaEm: u ? str(u.senhaTrocadaEm) : '', ultimoLogin: a && a.metadata.lastSignInTime ? new Date(a.metadata.lastSignInTime).toISOString() : '',
    contaExiste: u ? !!a : null, contaDesativada: a ? a.disabled : null, loginAponta: u ? !!(L1 && L1.uid === u.id) : null, loginPorCpf: u ? !!dig(f.cpf) && dig(u.login) === dig(f.cpf) : null, loginIgualMatricula: u ? str(u.login) === k : null, acessosAtivos: us.length, teveAcesso: !u && !!(alFtodos[f.id] || []).length,
    matriculaRepetida: !!k && cont[k] > 1, temTelefone: dig(f.telefone || f.celular || f.fone).length >= 10, temCpf: !!dig(f.cpf), usuarioEquipe: eqId.has(f.id) || eqNome.has(nomeN(f.nome)), temSubarea: subs.length > 0,
    cursosLiberados: ms.length, cursosPendentes: msPend.length, padroes: ps.length, padroesPendentes: psPend.length, treinosAssinar: ts.length };
}
const ativos = at.map(linha); const fId = {}; F.forEach(f => { fId[f.id] = f; });
const outros = alunos.filter(u => u.ativo !== false && !(fId[u.funcionarioId] && fId[u.funcionarioId].ativo !== false)); const vistos = new Set();
const naoAtivos = outros.filter(u => { const k = u.funcionarioId || u.id; if (vistos.has(k)) return false; vistos.add(k); return true; }).map(u => fId[u.funcionarioId] ? linha(fId[u.funcionarioId]) : { id: '', nome: str(u.nome), situacao: '(sem cadastro)', acesso: u.trocarSenha === true ? 'nao_entrou' : 'entrou', criadoEm: str(u.criadoEm), ativo: false });
const n = (L, g) => L.filter(g).length, sem = ativos.filter(x => x.acesso === 'sem'), com = ativos.filter(x => x.acesso !== 'sem');
const nome = 'ead_acesso.json', media = { mimeType: 'application/json', body: Readable.from(Buffer.from(JSON.stringify({ geradoEm: new Date().toISOString(), ativos, naoAtivos }))) };
const ex = (await drive.files.list({ q: `'${PASTA}' in parents and name='${nome}' and trashed=false`, fields: 'files(id)', supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'allDrives' })).data.files[0];
const r = ex ? await drive.files.update({ fileId: ex.id, media, supportsAllDrives: true, fields: 'id' }) : await drive.files.create({ requestBody: { name: nome, parents: [PASTA] }, media, fields: 'id', supportsAllDrives: true });
console.log(`ATIVOS ${ativos.length} · com acesso ${com.length} (entraram ${n(com, x => x.acesso === 'entrou')} · nunca entraram ${n(com, x => x.acesso === 'nao_entrou')}) · sem acesso ${sem.length}`);
console.log(`SEM ACESSO: sem matrícula ${n(sem, x => !x.matricula)} · matrícula repetida ${n(sem, x => x.matriculaRepetida)} · sem telefone ${n(sem, x => !x.temTelefone)} · da equipe do portal ${n(sem, x => x.usuarioEquipe)} · já teve acesso desativado ${n(sem, x => x.teveAcesso)}`);
console.log(`COM ACESSO: sem nada pendente ${n(com, x => !x.cursosPendentes && !x.padroesPendentes && !x.treinosAssinar)} · sem nada liberado ${n(com, x => !x.cursosLiberados && !x.padroes && !x.treinosAssinar)} · login por CPF ${n(com, x => x.loginPorCpf)} · login não aponta ${n(com, x => !x.loginAponta)} · conta inexistente ${n(com, x => !x.contaExiste)} · nunca entrou com login no Auth ${n(com, x => x.acesso === 'nao_entrou' && x.ultimoLogin)}`);
console.log(`ACESSO DE NÃO ATIVOS: ${naoAtivos.length} (em admissão ${n(naoAtivos, x => /admiss/i.test(x.situacao))}) · relatório ${r.data.id}`);
