/* Camada Firebase: login, perfis, banco (Firestore offline) e downloads.
   Expõe para o app a mesma interface que ele já usava: claude.use('db' | 'user' | 'downloads'). */
import { FIREBASE_CONFIG, VAPID_KEY } from './firebase-config.js';
import { initializeApp, deleteApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, initializeAuth, indexedDBLocalPersistence, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail, updatePassword, createUserWithEmailAndPassword, browserLocalPersistence } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { initializeFirestore, persistentLocalCache, persistentSingleTabManager, collection, doc, getDoc, getDocs, getDocFromServer, getDocFromCache, setDoc, updateDoc, deleteDoc, onSnapshot, query, where, orderBy, limit, writeBatch, serverTimestamp, increment, runTransaction } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const MOD = window.__MODULO || 'portal'; /* qual módulo carregou este arquivo */
const MOD_NOME = { portal: 'PREVINE ELÉTRICA', ferramentas: 'Ferramentas & EPI', treinamentos: 'Treinamentos', indicadores: 'Indicadores', alocacao: 'Alocação em OM', admissao: 'Admissão', documentos: 'Documentação', propostas: 'Propostas', pastas: 'Pasta do funcionário' };
const app = initializeApp(FIREBASE_CONFIG);
/* a sessão fica sempre no mesmo lugar: sem mudar de um para outro a cada página, uma aba não derruba a outra */
const auth = initializeAuth(app, { persistence: [browserLocalPersistence, indexedDBLocalPersistence] });
const fs = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentSingleTabManager({ forceOwnership: true }) }) });

/* ---------- tela de login / configuração inicial ---------- */
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const gate = document.getElementById('gate');
function showGate(html) { gate.innerHTML = `<div class="gbox"><div class="glogo">${document.querySelector('.logo').innerHTML}</div>${html}</div>`; gate.hidden = false; }
function hideGate() { gate.hidden = true; gate.innerHTML = ''; }
const msg = (t, bad) => { const m = gate.querySelector('.gmsg'); if (m) { m.textContent = t; m.className = 'gmsg' + (bad ? ' bad' : ''); } };
const errPt = e => ({
  'auth/invalid-credential': 'E-mail ou senha incorretos.', 'auth/wrong-password': 'E-mail ou senha incorretos.', 'auth/user-not-found': 'E-mail ou senha incorretos.',
  'auth/invalid-email': 'E-mail inválido.', 'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos.', 'auth/network-request-failed': 'Sem internet. O primeiro login precisa de conexão.',
  'auth/email-already-in-use': 'Este e-mail já tem conta.', 'auth/weak-password': 'Senha fraca: use pelo menos 8 caracteres.', 'auth/user-disabled': 'Usuário desativado.'
}[e && e.code] || ('Erro: ' + ((e && e.message) || e)));

function telaLogin() {
  showGate(`<h1>${esc(MOD_NOME[MOD] || 'PREVINE')}</h1><p class="gsub">Entre com o seu CPF ou e-mail e a sua senha</p>
    <form id="g-form"><label for="g-email">CPF ou e-mail</label><input id="g-email" type="text" inputmode="email" autocapitalize="none" spellcheck="false" autocomplete="username" required>
    <label for="g-pass">Senha</label><input id="g-pass" type="password" autocomplete="current-password" required>
    <button class="btn primary big" type="submit" style="margin-top:14px">Entrar</button></form>
    <button class="link" id="g-forgot" type="button" style="margin-top:10px">Esqueci minha senha / primeiro acesso</button>
    <p class="gmsg"></p>`);
  gate.querySelector('#g-form').onsubmit = async e => { e.preventDefault(); msg('Entrando…'); const quem = gate.querySelector('#g-email').value.trim(), senha = gate.querySelector('#g-pass').value, mail = quem.includes('@');
    try { await signInWithEmailAndPassword(auth, mail ? quem : await emailDoCpf(quem), senha); }
    catch (er) { msg(!mail && /invalid-credential|wrong-password|user-not-found|sem-acesso/.test((er && er.code) || '') ? 'CPF ou senha incorretos. Na primeira vez, use a senha provisória que você recebeu.' : errPt(er), true); } };
  gate.querySelector('#g-forgot').onclick = async () => { const em = gate.querySelector('#g-email').value.trim(); if (!em) return msg('Digite o seu CPF ou e-mail acima e toque de novo.', true); if (!em.includes('@')) return msg('Quem entra com o CPF pede uma senha nova ao administrador do portal.', true); try { await sendPasswordResetEmail(auth, em); msg('Se o e-mail estiver cadastrado, você vai receber um link para criar ou trocar a senha. Confira também o spam.'); } catch (er) { msg(errPt(er), true); } };
}
/* cadastro único: o CPF (ou a matrícula) leva à conta da pessoa em login/<número>, o mesmo caminho do Portal do Aluno. O erro é sempre o mesmo, para não revelar quem tem acesso */
async function emailDoCpf(v) {
  const k = String(v || '').toLowerCase().replace(/[^a-z0-9]/g, ''); if (!k) throw { code: 'sem-acesso' };
  let s; try { s = await getDocFromServer(doc(fs, 'login/' + k)); } catch (e) { throw { code: 'auth/network-request-failed' }; }
  if (!s.exists() || !s.data().email) throw { code: 'sem-acesso' };
  return s.data().email;
}
function telaNovaSenha(u, d) {
  showGate(`<h1>Crie a sua senha</h1><p class="gsub">A senha que você recebeu só serve para este primeiro acesso. A nova vale para o portal e para os seus cursos.</p>
    <form id="g-form"><label for="g-n1">Senha nova (8 ou mais, com letra e número)</label><input id="g-n1" type="password" autocomplete="new-password" minlength="8" required>
    <label for="g-n2">Repita a senha nova</label><input id="g-n2" type="password" autocomplete="new-password" minlength="8" required>
    <button class="btn primary big" type="submit" style="margin-top:14px">Salvar e entrar</button></form>
    <button class="link" id="g-out" type="button" style="margin-top:10px">Sair</button><p class="gmsg"></p>`);
  gate.querySelector('#g-out').onclick = () => signOut(auth).then(() => location.reload());
  gate.querySelector('#g-form').onsubmit = async e => {
    e.preventDefault(); const a = gate.querySelector('#g-n1').value, b = gate.querySelector('#g-n2').value, cpf = String(d.login || '');
    if (a.length < 8 || !/[a-zA-Z]/.test(a) || !/\d/.test(a)) return msg('Use 8 ou mais caracteres, com letra e número.', true);
    if (cpf.length > 4 && a.replace(/[.\-\s]/g, '').includes(cpf)) return msg('Não use o CPF na senha.', true);
    if (a !== b) return msg('As duas senhas não estão iguais.', true);
    msg('Salvando…');
    try { await updatePassword(u, a); await updateDoc(doc(fs, 'usuarios/' + u.uid), { trocarSenha: false, senhaTrocadaEm: new Date().toISOString() }); location.reload(); }
    catch (er) { if (er && er.code === 'auth/requires-recent-login') { await signOut(auth); location.reload(); } else msg(errPt(er), true); }
  };
}
function telaSetup() {
  showGate(`<h1>Configuração inicial</h1><p class="gsub">Crie a conta do primeiro administrador. Isso só aparece uma vez.</p>
    <form id="g-form"><label>Nome completo</label><input id="g-nome" required>
    <label>E-mail</label><input id="g-email" type="email" autocomplete="username" required>
    <label>Senha (mínimo 8 caracteres)</label><input id="g-pass" type="password" autocomplete="new-password" minlength="8" required>
    <button class="btn primary big" type="submit" style="margin-top:14px">Criar administrador</button></form><p class="gmsg"></p>`);
  gate.querySelector('#g-form').onsubmit = async e => {
    e.preventDefault(); msg('Criando…');
    const nome = gate.querySelector('#g-nome').value.trim(), email = gate.querySelector('#g-email').value.trim(), pass = gate.querySelector('#g-pass').value;
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      const b = writeBatch(fs);
      b.set(doc(fs, 'config/setup'), { adminUid: cred.user.uid, em: new Date().toISOString() });
      b.set(doc(fs, 'usuarios/' + cred.user.uid), { nome, email, papel: 'admin', ativo: true, criadoEm: new Date().toISOString() });
      await b.commit();
      location.reload();
    } catch (er) { msg(errPt(er), true); }
  };
}
function telaSemModulo() {
  showGate(`<h1>Sem acesso a este módulo</h1><p class="gsub">Seu usuário não tem acesso ao módulo <b>${esc(MOD_NOME[MOD] || MOD)}</b>. Peça ao administrador para liberar.</p>
    <a class="btn primary big" href="${new URL('./', import.meta.url).href}" style="margin-top:14px;display:block;text-align:center;text-decoration:none">Voltar ao portal</a>`);
}
/* perfil da pessoa no módulo aberto: Administrador vale para tudo; 'papel' é o perfil de Ferramentas & EPI; os demais módulos ficam em 'modulos' */
function papelNoModulo(d, mod = MOD) {
  if (d.papel === 'admin') return 'admin';
  if (d.papel === 'funcionario') return 'nenhum';
  if (mod === 'portal' || mod === 'ferramentas') return d.papel || 'nenhum';
  const m = (d.modulos || {})[mod];
  if (m) return m;
  /* sem perfil definido no módulo: Gestão vale para tudo; Gerente, TST e RH herdam o que já faziam com treinamentos */
  if (mod === 'pastas') return ['gestao', 'gerente', 'rh'].includes(d.papel) ? 'rh' : d.papel === 'tst' ? 'sst' : 'nenhum';
  if (d.papel === 'gestao') return 'gestao';
  if (mod === 'treinamentos') return ({ gerente: 'gestor', tst: 'tst', rh: 'rh' })[d.papel] || 'nenhum';
  if (mod === 'indicadores') return d.papel === 'gerente' ? 'todos' : 'nenhum';
  if (mod === 'alocacao') return d.papel === 'gerente' ? 'adm' : 'nenhum';
  if (mod === 'admissao') return ['rh', 'gerente'].includes(d.papel) ? 'rh' : 'nenhum';
  if (mod === 'documentos') return d.papel === 'gerente' ? 'editor' : ['tst', 'rh'].includes(d.papel) ? 'consulta' : 'nenhum';
  if (mod === 'propostas') return d.papel === 'gerente' ? 'comercial' : 'nenhum';
  return 'nenhum';
}
/* perfis que abrem só algumas páginas do grupo Ferramentas & EPI e Segurança; os outros continuam como sempre */
const PAGINAS = { almox: ['ferramentas/', 'balcao/', 'compras/', 'pessoas/', 'painel/'], superv: ['campo/', 'ocorrencias/'] };
const podePagina = (papel, href) => !PAGINAS[papel] || PAGINAS[papel].includes(href);
const PAGINA = (() => { const b = new URL('./', import.meta.url).pathname, p = location.pathname; return p.startsWith(b) && p.slice(b.length).includes('/') ? p.slice(b.length).split('/')[0] + '/' : ''; })();
function telaSemAcesso(u) {
  showGate(`<h1>Acesso não liberado</h1><p class="gsub">A conta <b>${esc(u.email)}</b> está desativada ou ainda não tem perfil. Fale com o administrador.</p>
    <button class="btn ghost big" id="g-out" type="button">Sair</button>`);
  gate.querySelector('#g-out').onclick = () => signOut(auth).then(() => location.reload());
}

/* ---------- banco: mesma interface do app ---------- */
const pend = { n: 0 };
const mapErr = e => ({ code: ({ 'permission-denied': 'invalid_argument', 'invalid-argument': 'invalid_argument', 'not-found': 'invalid_argument', 'resource-exhausted': 'resource_exhausted', 'unavailable': 'unavailable', 'unauthenticated': 'revoked' })[e && e.code] || 'unavailable', message: (e && e.message) || String(e) });
/* gravação: grava no celular na hora; se estiver sem internet, não trava a tela esperando o servidor */
function write(p) {
  pend.n++; updConn();
  const done = p.then(() => { pend.n--; updConn(); }, e => { pend.n--; updConn(); throw mapErr(e); });
  return Promise.race([done, new Promise(r => setTimeout(r, navigator.onLine ? 8000 : 400))]);
}
const wDoc = s => ({ id: s.id, exists: s.exists(), data: () => s.data(), metadata: { fromCache: s.metadata.fromCache, hasPendingWrites: s.metadata.hasPendingWrites } });
/* registros de teste (teste: true, ou assinatura de um padrão ou curso de código teste_): ficam fora das telas e dos números da equipe; quem testa vê no portal do aluno.
   Só a lista de quem falta assinar, em Ferramentas & EPI, também mostra: essa página recebe os registros e separa. */
const COM_TESTE = new Set(['padroes', 'padrao_reg', 'cursos', 'matriculas', 'treinamentos', ...(MOD === 'ferramentas' ? [] : ['entregas', 'cautelas'])]);
const ehTeste = d => !!d && (d.teste === true || String(d.padraoId || d.cursoId || '').startsWith('teste_'));
const semTeste = (col, L) => COM_TESTE.has(col) ? L.filter(d => !ehTeste(d)) : L;
const wQuery = (s, col) => { const docs = (COM_TESTE.has(col) ? s.docs.filter(d => !ehTeste(d.data())) : s.docs).map(wDoc); return { docs, size: docs.length, empty: !docs.length, metadata: { fromCache: s.metadata.fromCache, hasPendingWrites: s.metadata.hasPendingWrites }, docChanges: () => [] }; };
/* ---------- cache diário (economia de leituras) ----------
   Um robô (GitHub, de madrugada) grava em cache/<coleção>_<n> uma foto compactada de cada coleção grande.
   O app lê a foto uma vez por dia por aparelho e, ao vivo, só o que mudou depois dela (campo _upd, posto aqui em toda gravação)
   e as exclusões (apagados/<coleção>__<id>). Sem a foto (ou sem permissão), cai na leitura normal da coleção. */
const CACHED = new Set(['funcionarios', 'treinamentos', 'entregas', 'ferramentas', 'cautelas', 'epis', 'kits', 'trein_tipos', 'trein_ext', 'matriculas', 'padrao_reg', 'folha']);
const colDe = path => { const p = String(path).split('/'); return p.length === 2 ? p[0] : ''; };
const ehAluno = () => !!(window.__FB && window.__FB.papelGeral === 'funcionario');
const comUpd = (path, d) => CACHED.has(colDe(path)) && !ehAluno() && d && typeof d === 'object' ? Object.assign({}, d, { _upd: serverTimestamp() }) : d;
const lapide = path => { const c = colDe(path); if (!CACHED.has(c) || ehAluno()) return; const id = String(path).split('/')[1];
  setDoc(doc(fs, 'apagados/' + c + '__' + id), { col: c, id, _upd: serverTimestamp() }).catch(() => {}); };
/* ---------- lixeira ----------
   Excluir guarda antes uma cópia fiel em lixeira/<coleção>__<id>, com quem excluiu e quando, na mesma gravação (ou as duas valem, ou nenhuma).
   O Administrador vê e restaura em Pasta do funcionário → Lixeira. Os lançamentos em massa (folha, alocações, importações) ficam de fora. */
const LIXEIRA = new Set(['funcionarios', 'treinamentos', 'trein_tipos', 'trein_ext', 'kits', 'ferramentas', 'epis', 'estoques', 'areas', 'matriculas', 'legais', 'licencas', 'vagas', 'vagas_sal', 'apadrinhamento', 'advertencias', 'campo', 'desligamentos']);
async function excluir(path, r) {
  const col = colDe(path);
  if (!LIXEIRA.has(col) || ehAluno()) { lapide(path); return write(deleteDoc(r)); }
  if (!navigator.onLine) throw { code: 'unavailable', message: 'Excluir precisa de internet.' };
  let s; try { s = await tempo(getDocFromServer(r), 12000); } catch (e) { throw mapErr(e); }
  if (!s.exists()) return;
  const d = s.data(), id = r.id, b = writeBatch(fs);
  b.set(doc(fs, 'lixeira/' + col + '__' + id), { col, docId: id, dados: d, nome: String(d.nome || d.titulo || d.funcionario || d.codigo || d.funcao || d.desc || id).slice(0, 160), uid: ME.uid, por: ME.nome, em: new Date().toISOString(), reg: serverTimestamp(), modulo: MOD, restauradoEm: null });
  if (CACHED.has(col)) b.set(doc(fs, 'apagados/' + col + '__' + id), { col, id, _upd: serverTimestamp() });
  b.delete(r);
  try { return await write(b.commit()); }
  catch (e) { /* regras sem a lixeira ainda: exclui como antes (com as regras novas, o servidor também recusa esta) */ if (e.code !== 'invalid_argument') throw e; lapide(path); return write(deleteDoc(r)); }
}
async function restaurar(id) {
  const lr = doc(fs, 'lixeira/' + id), s = await tempo(getDocFromServer(lr), 12000); if (!s.exists()) throw { message: 'Não está mais na lixeira.' };
  const x = s.data(), alvo = doc(fs, x.col + '/' + x.docId); if ((await tempo(getDocFromServer(alvo), 12000)).exists()) throw { message: 'Já existe um registro com esse código. Nada foi trocado.' };
  const b = writeBatch(fs); b.set(alvo, comUpd(x.col + '/' + x.docId, x.dados)); b.update(lr, { restauradoEm: new Date().toISOString(), restauradoPor: ME.nome });
  if (CACHED.has(x.col)) b.set(doc(fs, 'apagados/' + x.col + '__' + x.docId), { col: x.col + ' (restaurado)', id: x.docId, _upd: serverTimestamp() });
  try { await b.commit(); } catch (e) { throw mapErr(e); }
}
function docRef(path) {
  const r = doc(fs, path);
  return {
    id: r.id, path,
    get: () => getDoc(r).then(wDoc, e => { throw mapErr(e); }),
    set: (d, o) => write(o ? setDoc(r, comUpd(path, d), o) : setDoc(r, comUpd(path, d))),
    update: d => write(updateDoc(r, comUpd(path, d))),
    delete: () => excluir(path, r),
    onSnapshot: (next, err) => onSnapshot(r, s => next(wDoc(s)), e => err && err(mapErr(e))),
    collection: sub => collRef(path + '/' + sub)
  };
}
function collRef(path, cons) {
  cons = cons || [];
  const c = collection(fs, path); const q = () => cons.length ? query(c, ...cons) : c;
  return {
    path,
    where: (f, op, v) => collRef(path, cons.concat(where(f, op, v))),
    orderBy: (f, d) => collRef(path, cons.concat(orderBy(f, d || 'asc'))),
    limit: n => collRef(path, cons.concat(limit(n))),
    get: () => path === 'funcionarios' && !cons.length && usaNomes() ? nomes().then(L => ({ docs: L.map(x => ({ id: x.id, exists: true, data: () => x })), size: L.length, empty: !L.length })) : getDocs(q()).then(s => wQuery(s, path), e => { throw mapErr(e); }),
    onSnapshot: (next, err) => onSnapshot(q(), { includeMetadataChanges: true }, s => next(wQuery(s, path)), e => err && err(mapErr(e))),
    doc: id => docRef(id ? path + '/' + id : doc(c).path),
    add: async d => { const r = docRef(doc(c).path); await r.set(d); return r; }
  };
}
/* IndexedDB simples para guardar a foto do dia no aparelho */
const idb = (() => { let p = null; const open = () => p || (p = new Promise((ok, no) => { const r = indexedDB.open('previne-cache', 1); r.onupgradeneeded = () => r.result.createObjectStore('c'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
  return { get: k => open().then(db => new Promise(ok => { const t = db.transaction('c').objectStore('c').get(k); t.onsuccess = () => ok(t.result); t.onerror = () => ok(undefined); })).catch(() => undefined),
    set: (k, v) => open().then(db => new Promise(ok => { const t = db.transaction('c', 'readwrite'); t.objectStore('c').put(v, k); t.oncomplete = () => ok(); t.onerror = () => ok(); })).catch(() => {}) }; })();
async function gunzipJson(partes) {
  const tot = partes.reduce((a, b) => a + b.length, 0), u = new Uint8Array(tot); let o = 0; partes.forEach(b => { u.set(b, o); o += b.length; });
  const st = new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip')); return JSON.parse(await new Response(st).text());
}
/* quem não trabalha com a ficha das pessoas recebe só a lista de nomes, funções e áreas (lista/pessoas, gravada pelo robô de madrugada). Mesma conta das regras do banco */
const soNomes = d => !!d && ['superv', 'nenhum'].includes(d.papel) && !['treinamentos', 'alocacao', 'admissao', 'indicadores', 'pastas'].some(m => !['', 'nenhum', undefined].includes((d.modulos || {})[m]));
const usaNomes = () => soNomes((window.__FB || {}).perfil);
/* com duas abas abertas, uma delas pode ficar uns segundos sem o banco: tenta de novo antes de dizer que não achou */
const nomes = async () => { const r = doc(fs, 'lista/pessoas'); let er = { code: 'unavailable' };
  for (let n = 0; n < 4; n++) { if (n) await new Promise(k => setTimeout(k, 1200));
    for (const ler of navigator.onLine ? [() => tempo(getDocFromServer(r), 6000), () => getDocFromCache(r)] : [() => getDocFromCache(r)]) try { const s = await ler(); if (s.exists()) return (s.data().L || []).map(x => Object.assign({ ativo: true }, x)); } catch (e) { er = e; if (e && e.code === 'permission-denied') throw mapErr(e); } }
  throw mapErr(er); };
/* cached(col, next, err): entrega a lista completa (objetos com id) e chama next de novo a cada mudança. Devolve função para parar. */
function cached(col, next0, err, opts) {
  const next = (L, i) => next0(semTeste(col, L), i);
  if (col === 'funcionarios' && usaNomes()) { let vai = true; nomes().then(L => vai && next(L, { origem: 'nomes', pronto: true }), e => err && err(e)); return () => { vai = false; }; }
  let parar = [], vivo = true; const fallback = () => { if (!vivo) return; const u = onSnapshot(collection(fs, col), { includeMetadataChanges: true }, s => next(s.docs.map(d => Object.assign({}, d.data(), { id: d.id })), { origem: 'colecao', pronto: true, fromCache: s.metadata.fromCache }), e => err && err(mapErr(e))); parar.push(u); };
  (async () => {
    let meta; try { const m = await getDoc(doc(fs, 'cache/' + col)); if (!m.exists()) return fallback(); meta = m.data(); } catch (e) { return fallback(); }
    if (!meta || !meta.em || !meta.partes || typeof DecompressionStream === 'undefined') return fallback();
    const chave = col + '|' + meta.versao; let base = await idb.get(chave);
    if (!base) { try { const P = await Promise.all(Array.from({ length: meta.partes }, (_, i) => getDoc(doc(fs, 'cache/' + col + '_' + i)).then(x => x.data().b.toUint8Array()))); base = await gunzipJson(P); idb.set(chave, base); }
      catch (e) { return fallback(); } }
    const M = new Map(base.map(o => [o.id, o])); let pronto = false; const out = () => next(Array.from(M.values()), { origem: 'cache', em: meta.em, pronto });
    out();
    const ap = query(collection(fs, 'apagados'), where('_upd', '>', meta.em)); // filtra a coleção aqui (evita índice composto)
    // "pronto" só com a resposta do servidor: a 1ª resposta pode vir do cache local do aparelho (sem as mudanças de hoje) e a leitura única (cachedGet) parava nela
    const tPronto = setTimeout(() => { if (!pronto) { pronto = true; out(); } }, navigator.onLine ? 8000 : 1500);
    parar.push(() => clearTimeout(tPronto));
    parar.push(onSnapshot(query(collection(fs, col), where('_upd', '>', meta.em)), { includeMetadataChanges: true }, s => { s.docChanges().forEach(ch => { if (ch.type === 'removed') { M.delete(ch.doc.id); return; } M.set(ch.doc.id, Object.assign({}, ch.doc.data(), { id: ch.doc.id })); }); if (!s.metadata.fromCache || !navigator.onLine) pronto = true; out(); }, e => { pronto = true; out(); err && err(mapErr(e)); }));
    parar.push(onSnapshot(ap, s => { let mud = false; s.docChanges().forEach(ch => { const x = ch.doc.data(); if (ch.type !== 'removed' && x.col === col && M.delete(x.id)) mud = true; }); if (mud) out(); }, () => {}));
  })();
  return () => { vivo = false; parar.forEach(u => { try { u(); } catch (e) {} }); };
}
/* transação (numeração sequencial): tx.get(ref) / tx.set(ref, d, o) com as refs do DB */
const runTx = fn => runTransaction(fs, t => fn({ get: r => t.get(doc(fs, r.path)).then(wDoc), set: (r, d, o) => { o ? t.set(doc(fs, r.path), d, o) : t.set(doc(fs, r.path), d); }, update: (r, d) => { t.update(doc(fs, r.path), d); } })).catch(e => { throw mapErr(e); });
/* leitura única (indicadores e painéis): foto do dia + mudanças de hoje, e para de ouvir */
const cachedGet = col => new Promise((ok, no) => { let stop = null, fim = false, ult = null; const fecha = L => { if (fim) return; fim = true; clearTimeout(t); ok(L); setTimeout(() => stop && stop(), 0); };
  // sem a foto do dia, a 1ª resposta pode ser só o pedaço que este aparelho já tinha: com internet, espera a do servidor (até 8 s)
  const t = setTimeout(() => { if (ult) fecha(ult); }, 8000);
  stop = cached(col, (L, i) => { if (!i.pronto) return; ult = L; if (i.fromCache && navigator.onLine) return; fecha(L); }, e => { if (!fim) { fim = true; clearTimeout(t); no(e); } }); });
/* várias gravações juntas (ou todas valem, ou nenhuma), também sem internet. ops: [{ path, dados, novo }]; DB.mais(n) soma n ao valor que estiver no banco, sem apagar o que outro aparelho gravou */
const lote = ops => { const b = writeBatch(fs); ops.forEach(o => { const r = doc(fs, o.path), d = comUpd(o.path, o.dados); o.novo ? b.set(r, d) : b.update(r, d); }); return write(b.commit()); };
const DB = { doc: docRef, collection: p => collRef(p), runTransaction: runTx, cached, cachedGet, agora: serverTimestamp, restaurar, lote, mais: n => increment(n), novoId: col => doc(collection(fs, col)).id };

/* ---------- conexão / pendências ---------- */
function updConn() {
  const c = document.getElementById('conn'); if (!c) return;
  if (!navigator.onLine) { c.textContent = 'Offline' + (pend.n ? ` · ${pend.n} a enviar` : ' · salvando no aparelho'); c.className = 'conn warn'; }
  else if (pend.n) { c.textContent = `Enviando ${pend.n}…`; c.className = 'conn warn'; }
  else if (c.textContent.startsWith('Offline') || c.textContent.startsWith('Enviando')) { c.textContent = 'Online'; c.className = 'conn ok'; }
}
addEventListener('online', updConn); addEventListener('offline', updConn); setInterval(updConn, 3000);

/* ---------- usuários / perfis ---------- */
let ME = null; let USERS = {};
const PAPEIS_EDIT = ['admin', 'gerente', 'gestao'];
function profileOf(id) { const u = USERS[id]; return { id, name: (u && u.nome) || '', avatarUrl: '', color: '#2a78d6', email: (u && u.email) || null, isMe: ME && id === ME.uid, guest: false }; }
const USER = {
  id: async () => ME && ME.uid,
  me: async () => ({ id: ME.uid, name: ME.nome, email: ME.email, avatarUrl: '', color: '#2a78d6', isOwner: ME.papel === 'admin', canEdit: PAPEIS_EDIT.includes(ME.papel) }),
  isOwner: async () => !!ME && ME.papel === 'admin',
  canEdit: async () => !!ME && PAPEIS_EDIT.includes(ME.papel),
  can: async n => n === 'data.write' ? !!ME : false,
  profiles: async ids => { const out = {}; [].concat(ids).forEach(id => out[id] = profileOf(id)); return out; },
  search: async q => { q = String(q || '').toLowerCase(); return Object.keys(USERS).filter(id => !q || (USERS[id].nome + ' ' + USERS[id].email).toLowerCase().includes(q)).slice(0, 8).map(profileOf); },
  name: async () => ME && ME.nome
};

/* ---------- downloads ---------- */
const DOWNLOADS = {
  save: async ({ filename, data }) => {
    const blob = data instanceof Blob ? data : new Blob([data], { type: /\.csv$/i.test(filename) ? 'text/csv' : /\.pdf$/i.test(filename) ? 'application/pdf' : 'application/octet-stream' });
    const file = new File([blob], filename, { type: blob.type });
    if (navigator.canShare && /Android|iPhone|iPad/i.test(navigator.userAgent) && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: filename }); return { status: 'saved' }; } catch (e) { if (e && e.name === 'AbortError') throw { code: 'declined' }; }
    }
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
    return { status: 'saved' };
  }
};

/* ---------- administração de usuários (usado pela tela Cadastros → Usuários) ---------- */
async function criarUsuario({ nome, email, papel, modulos }) {
  const tmp = initializeApp(FIREBASE_CONFIG, 'cadastro-' + Date.now());
  try {
    const a2 = getAuth(tmp);
    const senhaTemp = crypto.getRandomValues(new Uint32Array(4)).join('-') + 'Aa!';
    let uid;
    try { uid = (await createUserWithEmailAndPassword(a2, email, senhaTemp)).user.uid; }
    catch (e) { if (e && e.code === 'auth/email-already-in-use') throw { message: 'Este e-mail já tem conta. Se a pessoa foi desativada, reative na lista.' }; throw { message: errPt(e) }; }
    await signOut(a2);
    await setDoc(doc(fs, 'usuarios/' + uid), { nome, email, papel, modulos: modulos || {}, ativo: true, criadoEm: new Date().toISOString(), por: ME.uid });
    await sendPasswordResetEmail(auth, email);
    return uid;
  } finally { deleteApp(tmp).catch(() => {}); }
}
/* ---------- cadastro único ----------
   Uma conta por pessoa: abre o Portal do Aluno (aluno: true) e o que o perfil da equipe permite. O histórico do EAD é guardado pelo funcionário, não pela conta.
   Quem entra para a equipe ganha uma conta nova com senha provisória sorteada, mostrada uma vez a quem deu o acesso. O CPF nunca abre a conta da equipe,
   e as regras do banco só liberam a equipe depois que a pessoa cria a senha dela (trocarSenha). A conta antiga, só do EAD, é desativada. */
const DOM_UNICA = '@acesso.previneeletrica.com.br', senhaPorCpf = u => String((u && u.email) || '').endsWith(DOM_UNICA);
const semRede = { message: 'Sem conexão com o servidor. Tente de novo.' };
/* o cadastro, os números com que a pessoa entra (CPF e matrícula) e as contas dela que estão valendo */
async function contasDe(fid) {
  if (!navigator.onLine) throw { message: 'Precisa de internet.' };
  let fu, L; try { fu = await getDocFromServer(doc(fs, 'funcionarios/' + fid)); L = await getDocs(query(collection(fs, 'usuarios'), where('funcionarioId', '==', fid))); } catch (e) { throw semRede; }
  if (!fu.exists() || fu.data().ativo === false) throw { message: 'Essa pessoa não está ativa no cadastro.' };
  const f = fu.data(), cpf = cpfValido(f.cpf); if (!cpf) throw { message: 'Falta o CPF certo no cadastro dessa pessoa.' };
  const chaves = [];
  for (const k of new Set([cpf, String(f.matricula || '').toLowerCase().replace(/[^a-z0-9]/g, '')])) { if (!k) continue; let s; try { s = await getDocFromServer(doc(fs, 'login/' + k)); } catch (e) { throw semRede; } const d = s.exists() ? s.data() : null;
    if (k === cpf || (d && d.funcionarioId === fid)) chaves.push({ k, v: d ? Number(d.v) || 1 : 0 }); }
  return { f, cpf, chaves, contas: L.docs.map(x => Object.assign({ uid: x.id }, x.data())).filter(x => x.ativo !== false) };
}
function apontar(b, chaves, email, uid, fid, antigas) {
  const em = new Date().toISOString(); for (const c of chaves) b.set(doc(fs, 'login/' + c.k), { email, v: c.v || 1, uid, funcionarioId: fid, em });
  for (const a of antigas) if (a.uid !== uid) b.update(doc(fs, 'usuarios/' + a.uid), { ativo: false, trocadaPor: uid });
}
/* papel e modulos = o que a pessoa passa a abrir; novaSenha = mantém o que ela já abre e sorteia outra senha */
async function darAcesso({ funcionarioId: fid, papel, modulos, novaSenha }) {
  const c = await contasDe(fid), eq = c.contas.find(x => x.papel !== 'funcionario');
  if (novaSenha ? !eq : eq) throw { message: novaSenha ? 'Essa pessoa não está na equipe.' : 'Essa pessoa já está na equipe. Mude o perfil na lista.' };
  const ja = !novaSenha && c.contas.find(x => x.aluno === true && x.trocarSenha === false && senhaPorCpf(x)); /* já tem a senha forte dela: só muda o perfil */
  if (ja) { await atualizarUsuario(ja.uid, { papel, modulos: modulos || {} }); return { nome: c.f.nome, mesma: true }; }
  const senha = Array.from(crypto.getRandomValues(new Uint32Array(8)), n => n % 10).join('');
  const email = 'u' + Array.from(crypto.getRandomValues(new Uint32Array(2)), n => n.toString(36)).join('') + DOM_UNICA, tmp = initializeApp(FIREBASE_CONFIG, 'unica-' + Date.now());
  try {
    const a2 = getAuth(tmp); let u2; try { u2 = (await createUserWithEmailAndPassword(a2, email, senha)).user; } catch (e) { throw { message: errPt(e) }; }
    await signOut(a2).catch(() => {});
    const b = writeBatch(fs), base = novaSenha ? Object.assign({}, eq) : { papel, modulos: modulos || {} }; delete base.uid; delete base.senhaTrocadaEm;
    b.set(doc(fs, 'usuarios/' + u2.uid), Object.assign(base, { nome: c.f.nome, email, funcionarioId: fid, aluno: true, login: c.cpf, ativo: true, trocarSenha: true, criadoEm: new Date().toISOString(), por: ME.uid }));
    apontar(b, c.chaves, email, u2.uid, fid, c.contas);
    try { await b.commit(); } catch (e) { throw { message: 'Não foi possível dar o acesso. Nada mudou para a pessoa.' }; }
    return { nome: c.f.nome, senha };
  } finally { deleteApp(tmp).catch(() => {}); }
}
/* quem já entra por e-mail passa a ter um cadastro só: a conta, a senha e o perfil ficam, o CPF aponta para ela e a conta só do EAD é desativada */
async function ligarCadastro(uid, fid) {
  const c = await contasDe(fid), u = USERS[uid]; if (!u || u.papel === 'funcionario' || u.ativo === false) throw { message: 'Usuário não encontrado.' };
  if (c.contas.some(x => x.papel !== 'funcionario' && x.uid !== uid)) throw { message: 'Esse cadastro já está ligado a outro usuário.' };
  const b = writeBatch(fs); b.update(doc(fs, 'usuarios/' + uid), { funcionarioId: fid, aluno: true, login: c.cpf }); apontar(b, c.chaves, u.email, uid, fid, c.contas);
  try { await b.commit(); } catch (e) { throw { message: 'Não foi possível ligar. Nada mudou.' }; }
  return { nome: c.f.nome };
}
/* sai da equipe e continua com os cursos */
const tirarDaEquipe = uid => { const u = USERS[uid] || {}; return atualizarUsuario(uid, Object.assign({ papel: 'funcionario', modulos: {} }, u.verSalarios === true ? { verSalarios: false } : {}, u.verRanking === true ? { verRanking: false } : {})); };
const reenviarConvite = email => sendPasswordResetEmail(auth, email);
/* acesso do funcionário ao portal do aluno: entra com o CPF ou com a matrícula; a conta usa um e-mail interno que não recebe mensagens.
   cpfInicial: a senha provisória é o CPF (no portal a pessoa digita só os 5 primeiros números); sem isso é sorteada, para os links que já levam a senha */
const cpfValido = v => { const c = String(v || '').replace(/\D/g, ''); if (c.length !== 11 || /^(\d)\1+$/.test(c)) return ''; for (const n of [9, 10]) { let s = 0; for (let i = 0; i < n; i++) s += +c[i] * (n + 1 - i); if ((s * 10) % 11 % 10 !== +c[n]) return ''; } return c; };
async function criarAluno({ funcionarioId, nome, chave, cpfInicial }) {
  if (!navigator.onLine) throw { message: 'Criar o acesso precisa de internet.' };
  const lref = doc(fs, 'login/' + chave);
  let ant = null;
  try { const s = await getDocFromServer(lref); ant = s.exists() ? s.data() : null; } catch (e) { throw { message: 'Sem conexão com o servidor. Tente de novo.' }; }
  let fu = {}; try { const s = await getDocFromServer(doc(fs, 'funcionarios/' + funcionarioId)); if (s.exists()) fu = s.data(); } catch (e) { throw { message: 'Sem conexão com o servidor. Tente de novo.' }; }
  const cpf = cpfValido(fu.cpf), outros = []; /* os outros números da mesma pessoa (CPF e matrícula) passam a apontar para a conta nova */
  for (const k of new Set([cpf, String(fu.matricula || '').toLowerCase().replace(/[^a-z0-9]/g, '')])) { if (!k || k === chave) continue; const s = await getDocFromServer(doc(fs, 'login/' + k)).catch(() => null); if (!s) continue; const d = s.exists() ? s.data() : null; if (d ? d.funcionarioId === funcionarioId || k === cpf : k === cpf) outros.push({ k, d }); }
  /* quem está na equipe tem uma conta só: trocar a senha por aqui tiraria o acesso da equipe */
  for (const x of new Set([ant, ...outros.map(o => o.d)].map(d => d && d.uid).filter(Boolean))) { const s = await getDocFromServer(doc(fs, 'usuarios/' + x)).catch(() => null); if (s && s.exists() && s.data().papel !== 'funcionario' && s.data().ativo !== false) throw { message: 'Essa pessoa é da equipe e usa uma senha só. Se ela esqueceu, o administrador gera outra em Gestão, em Usuários.' }; }
  const senha = cpfInicial && cpf ? cpf : String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
  const tmp = initializeApp(FIREBASE_CONFIG, 'aluno-' + Date.now());
  try {
    const a2 = getAuth(tmp); let uid = null, email = '', v = ant ? (Number(ant.v) || 1) : 0;
    for (let k = 0; k < 6 && !uid; k++) {
      v++; email = chave + (v > 1 ? '.v' + v : '') + '@aluno.previne.app';
      try { uid = (await createUserWithEmailAndPassword(a2, email, senha)).user.uid; }
      catch (e) { if (!(e && e.code === 'auth/email-already-in-use')) throw { message: errPt(e) }; }
    }
    if (!uid) throw { message: 'Não foi possível criar o acesso. Tente de novo.' };
    await signOut(a2);
    const agora = new Date().toISOString(); const b = writeBatch(fs);
    b.set(doc(fs, 'usuarios/' + uid), { nome, email, papel: 'funcionario', funcionarioId, login: chave, ativo: true, trocarSenha: true, criadoEm: agora, por: ME.uid });
    b.set(lref, { email, v, uid, funcionarioId, em: agora });
    for (const o of outros) b.set(doc(fs, 'login/' + o.k), { email, v, uid, funcionarioId, em: agora });
    for (const x of new Set([ant, ...outros.map(o => o.d)].map(d => d && d.uid).filter(Boolean))) b.update(doc(fs, 'usuarios/' + x), { ativo: false });
    await b.commit();
    return { senha, email, porCpf: !!(cpfInicial && cpf) };
  } finally { deleteApp(tmp).catch(() => {}); }
}
const atualizarUsuario = (uid, d) => updateDoc(doc(fs, 'usuarios/' + uid), d);

/* ---------- inicialização ---------- */
/* leitura robusta: servidor com prazo, depois cache local (evita travar na abertura com várias abas) */
const tempo = (p, ms) => Promise.race([p, new Promise((_, j) => setTimeout(() => j(new Error('timeout')), ms))]);
async function lerDoc(caminho) {
  const r = doc(fs, caminho);
  for (const ms of [6000, 10000]) {
    if (!navigator.onLine) break;
    try { const d = await tempo(getDocFromServer(r), ms); d.__srv = true; return d; } catch (e) { if (e && e.code === 'permission-denied') return null; }
  }
  try { return await tempo(getDocFromCache(r), 3000); } catch (_) { return null; }
}
let resolveReady; const ready = new Promise(r => resolveReady = r);
window.__fbUse = name => ready.then(() => ({ db: DB, user: USER, downloads: DOWNLOADS })[name] || null);
onAuthStateChanged(auth, async u => {
  if (!u) {
    const setup = await lerDoc('config/setup');
    return (setup && setup.__srv && !setup.exists()) ? telaSetup() : telaLogin();
  }
  const perf = await lerDoc('usuarios/' + u.uid);
  if (!perf) return telaErro();
  const d = perf.exists() ? perf.data() : null;
  if ((!d || d.ativo === false) && !perf.__srv) return telaErro(); /* só mostra 'Acesso não liberado' com a resposta do servidor (o cache do aparelho pode estar velho) */
  if (!d || d.ativo === false) return telaSemAcesso(u);
  if (d.papel === 'funcionario') { location.replace(new URL('./aluno/', import.meta.url).href); return; }
  if (d.trocarSenha === true) return telaNovaSenha(u, d); /* as regras do banco também seguram a equipe até aqui */
  const pm = papelNoModulo(d);
  if (MOD !== 'portal' && pm === 'nenhum' || (MOD === 'ferramentas' && !podePagina(d.papel, PAGINA))) return telaSemModulo();
  ME = { uid: u.uid, email: u.email, nome: d.nome || u.email, papel: pm };
  /* registro de acesso a dados sensíveis (LGPD): quem viu salário, contracheque, carta-convite… (1 registro por item a cada 10 min) */
  const LOGV = {}; const logAcesso = (oque, ref, det) => { try { const k = oque + '|' + (ref || ''); if (LOGV[k] && Date.now() - LOGV[k] < 6e5) return; LOGV[k] = Date.now();
    setDoc(doc(collection(fs, 'acessos')), { uid: u.uid, nome: ME.nome, email: u.email || '', modulo: MOD, oque: String(oque || ''), ref: String(ref || ''), det: String(det || '').slice(0, 200), em: new Date().toISOString() }).catch(() => {}); } catch (e) {} };
  window.__FB = { modulo: MOD, perfil: d, papel: pm, papelGeral: d.papel, uid: u.uid, nome: ME.nome, email: u.email, logAcesso, podePagina, papelEm: m => papelNoModulo(d, m), termoId: v => (d.aluno === true ? d.funcionarioId : 'u_' + u.uid) + '_v' + v, criarUsuario, darAcesso, ligarCadastro, tirarDaEquipe, senhaPorCpf, criarAluno, reenviarConvite, atualizarUsuario, ativarPush, pushStatus, users: () => USERS, sair: () => signOut(auth).then(() => location.reload()) };
  const usersFonte = ['portal', 'ferramentas', 'treinamentos'].includes(MOD) && !soNomes(d) ? collection(fs, 'usuarios') : doc(fs, 'usuarios/' + u.uid);
  onSnapshot(usersFonte, s => { USERS = {}; (s.docs || [s]).forEach(x => { if (x.exists && !x.exists()) return; USERS[x.id] = x.data(); }); const m = USERS[u.uid]; if (m && (m.ativo === false || m.papel !== window.__FB.papelGeral || JSON.stringify(m.modulos || {}) !== JSON.stringify(d.modulos || {}) || (m.verSalarios === true) !== (d.verSalarios === true) || (m.verRanking === true) !== (d.verRanking === true))) location.reload(); window.dispatchEvent(new Event('fb-users')); }, () => {});
  const um = document.getElementById('usermenu'); if (um) { um.hidden = false; um.querySelector('b').textContent = ME.nome.split(' ')[0]; um.onclick = () => { if (confirmSair()) window.__FB.sair(); }; }
  hideGate(); resolveReady();
  /* de quando é o dado de cada tela (faixa abaixo do cabeçalho); se falhar, a tela segue sem ela */
  if (/[?&](rel|aba)=/.test(location.search)) import('./relatorios/guia.js').catch(() => {}); /* veio dos Relatórios: leva até o botão de baixar */
  import('./atual.js').then(m => m.iniciar({ db: DB, FB: window.__FB })).catch(e => console.warn('atual', e));
});
function telaErro() {
  showGate(`<h1>Não foi possível carregar</h1><p class="gsub">Verifique a internet e tente de novo.</p>
    <button class="btn primary big" id="g-retry" type="button" style="margin-top:14px">Tentar de novo</button>`);
  document.getElementById('g-retry').onclick = () => location.reload();
}
function confirmSair() { const b = document.getElementById('usermenu'); if (b.dataset.armed) return true; b.dataset.armed = '1'; b.querySelector('span').textContent = 'Tocar de novo para sair'; setTimeout(() => { delete b.dataset.armed; b.querySelector('span').textContent = 'Sair'; }, 3000); return false; }

/* ---------- notificações no celular (Firebase Cloud Messaging) ---------- */
function pushStatus() {
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) return /iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone ? 'instalar' : 'sem-suporte';
  if (Notification.permission === 'denied') return 'bloqueado';
  return Notification.permission === 'granted' && localStorage.getItem('pushTok') ? 'ativo' : 'inativo';
}
async function ativarPush() {
  const st = pushStatus(); if (st === 'sem-suporte' || st === 'instalar' || st === 'bloqueado') throw new Error(st);
  const perm = await Notification.requestPermission(); if (perm !== 'granted') throw new Error('bloqueado');
  const { getMessaging, getToken, isSupported } = await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js');
  if (!(await isSupported())) throw new Error('sem-suporte');
  const reg = await navigator.serviceWorker.register(new URL('./sw.js', import.meta.url), { scope: new URL('./', import.meta.url).pathname }); await navigator.serviceWorker.ready;
  const tok = await getToken(getMessaging(app), { vapidKey: VAPID_KEY, serviceWorkerRegistration: reg });
  if (!tok) throw new Error('sem-token');
  const u = auth.currentUser; const id = tok.replace(/[^A-Za-z0-9_-]/g, '').slice(-140);
  await setDoc(doc(fs, 'push_tokens', id), { token: tok, uid: u.uid, nome: (window.__FB || {}).nome || '', ua: navigator.userAgent.slice(0, 200), em: new Date().toISOString() });
  localStorage.setItem('pushTok', id); return 'ativo';
}

/* ---------- app instalável ---------- */
if ('serviceWorker' in navigator) navigator.serviceWorker.register(new URL('./sw.js', import.meta.url), { scope: new URL('./', import.meta.url).pathname }).catch(() => {});
