/* Portal do aluno: acesso ao Firebase. Usa uma instância própria ("aluno"), separada do login da equipe. */
import { FIREBASE_CONFIG, VAPID_KEY } from '../firebase-config.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, initializeAuth, indexedDBLocalPersistence, onAuthStateChanged, signInWithEmailAndPassword, signOut, updatePassword, setPersistence, browserLocalPersistence, EmailAuthProvider, reauthenticateWithCredential } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
let SENHA_ATUAL = '';
import { getFirestore, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, getDocsFromServer, where, increment, writeBatch, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

let app = initializeApp(FIREBASE_CONFIG, 'aluno'), auth = getAuth(app), fs = getFirestore(app);
setPersistence(auth, browserLocalPersistence).catch(() => {});
/* cadastro único: quem é da equipe e também faz cursos usa a mesma entrada do portal (a conta guardada na raiz), e não entra duas vezes.
   Um link que já traz o login é sempre da pessoa do link: fica na entrada própria desta página. */
let base = null, baseAuth = null; const daRaiz = () => { if (!base) { base = initializeApp(FIREBASE_CONFIG); baseAuth = initializeAuth(base, { persistence: [browserLocalPersistence, indexedDBLocalPersistence] }); } return baseAuth; }, umaSo = p => !!p && (p.papel === 'funcionario' || p.aluno === true);
const usaRaiz = () => { auth = daRaiz(); app = base; fs = getFirestore(app); };
const escolhe = (async () => {
  let link = false; try { link = (typeof LINK !== 'undefined' && !!(LINK.c && LINK.c.l)) || !!localStorage.getItem('alunoAuto'); } catch (_) {} if (link) return;
  const a = daRaiz(); await a.authStateReady(); const u = a.currentUser; if (!u) return; const k = 'umaConta';
  let p; try { const s = await getDoc(doc(getFirestore(base), 'usuarios/' + u.uid)); p = s.exists() ? s.data() : null; } catch (e) { if (lsGet(k) === u.uid) usaRaiz(); return; }
  if (umaSo(p) && p.ativo !== false) { lsSet(k, u.uid); usaRaiz(); } else lsDel(k);
})().catch(() => {});
const errPt = e => ({
    'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos.', 'auth/network-request-failed': 'Sem internet.', 'auth/weak-password': 'Senha fraca: use pelo menos 6 caracteres.',
  'auth/requires-recent-login': 'Digite a senha provisória que o RH passou e tente de novo.', 'auth/wrong-password': 'Senha provisória incorreta.', 'auth/invalid-credential': 'Senha provisória incorreta.', 'auth/user-disabled': 'Acesso desativado. Fale com o RH.', 'permission-denied': 'Sem permissão. Fale com o RH.'
}[e && e.code] || ((e && e.message) || String(e)));
const lista = async q => (await getDocs(q)).docs.map(d => Object.assign({ id: d.id }, d.data()));
const um = async p => { const s = await getDoc(doc(fs, p)); return s.exists() ? Object.assign({ id: s.id }, s.data()) : null; };
const NAO = 'CPF ou senha incorretos. Na primeira vez, a senha são os 5 primeiros números do seu CPF. Se você já criou a sua, ou recebeu uma do administrador, use essa. Esqueceu? Fale com o RH.';
/* senha inicial: a pessoa digita os 5 primeiros números do CPF. O Firebase exige 6 ou mais, então a conta guarda o CPF inteiro como senha provisória e a troca é feita aqui */
const inicial = (cpf, s) => { const c = String(cpf || '').replace(/\D/g, ''), d = String(s || '').trim(); return c.length === 11 && /^\d{5}$/.test(d) && c.startsWith(d) ? c : s; };
const lsGet = k => { try { return localStorage.getItem(k) || ''; } catch (_) { return ''; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} }, lsDel = k => { try { localStorage.removeItem(k); } catch (_) {} };
/* espera o service worker desta pasta ficar ativo (o "ready" do navegador pode devolver o do portal) */
const pronto = reg => new Promise(ok => { if (reg.active) return ok(); const w = reg.installing || reg.waiting; if (!w) return ok(); w.addEventListener('statechange', () => { if (w.state === 'activated') ok(); }); setTimeout(ok, 8000); });
/* só grava e confere com a própria pessoa logada */
const doDono = uid => { if (!auth.currentUser || auth.currentUser.uid !== uid) throw { code: 'unauthenticated' }; };
const chaveDe = m => String(m || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

window.API = {
  errPt,
  async onUser(cb) {
    await escolhe; onAuthStateChanged(auth, async u => {
      if (!u) return cb(null);
      try { const p = await um('usuarios/' + u.uid); cb({ uid: u.uid, perfil: p }); } catch (e) { cb({ uid: u.uid, perfil: null, erro: errPt(e) }); }
    });
  },
  /* entra com o CPF ou com a matrícula (os dois apontam para a mesma conta). O erro é sempre o mesmo, para não revelar quem tem acesso */
  async entrar(quem, senha) {
    const k = chaveDe(quem); if (!k) throw { message: 'Digite o seu CPF.' };
    let lg; try { lg = await um('login/' + k); } catch (e) { throw { message: errPt(e) }; }
    if (!lg || !lg.email) throw { message: NAO };
    const s = inicial(k, senha);
    try { const u = (await signInWithEmailAndPassword(auth, lg.email, s)).user; SENHA_ATUAL = s;
      /* da equipe: passa para a entrada do portal, que serve às duas coisas */
      if (app !== base) { const p = await um('usuarios/' + u.uid).catch(() => null); if (p && p.aluno === true) { const a = daRaiz(); await signInWithEmailAndPassword(a, lg.email, s); await signOut(auth); location.reload(); } } } catch (e) { throw { message: /invalid-credential|wrong-password|user-not-found/.test((e && e.code) || '') ? NAO : errPt(e) }; }
  },
  temSenhaAtual: () => !!SENHA_ATUAL,
  /* a senha nova não pode ser a provisória nem um pedaço do CPF (com ou sem pontos e traço) */
  senhaRepetida: (nova, prov) => { const at = SENHA_ATUAL || prov || '', d = /^[\d.\-\s]+$/.test(nova) ? nova.replace(/\D/g, '') : ''; return !!at && (nova === at || (d.length > 4 && String(at).includes(d))); },
  /* ao sair, este aparelho deixa de receber os lembretes da pessoa */
  sair: async () => { const id = lsGet('avisoTok'); if (id) { await Promise.race([deleteDoc(doc(fs, 'push_tokens/' + id)).catch(() => {}), new Promise(r => setTimeout(r, 3000))]); lsDel('avisoTok'); lsDel('avisoUid'); } return signOut(auth); },
  /* o Firebase exige login recente para trocar a senha: reautentica com a senha provisória (guardada só na memória desta aba) */
  async trocarSenha(nova, uid, atual, fid) { try { const u = auth.currentUser; let sa = SENHA_ATUAL || atual; if (!SENHA_ATUAL && /^\d{5}$/.test(String(atual || '').trim())) { const f = await um('funcionarios/' + fid).catch(() => null); sa = inicial(f && f.cpf, atual); if (nova.replace(/\D/g, '') === sa) throw { message: 'Não use o CPF. Escolha uma senha só sua.' }; } if (sa) await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, sa)); await updatePassword(u, nova); SENHA_ATUAL = ''; await updateDoc(doc(fs, 'usuarios/' + uid), { trocarSenha: false, senhaTrocadaEm: new Date().toISOString() }); } catch (e) { throw { message: errPt(e) }; } },
  funcionario: id => um('funcionarios/' + id),
  /* foto tirada pela própria pessoa (cart_nova/{funcionário}); quem cuida das carteirinhas decide se ela entra na etiqueta, e a foto antiga não é tocada aqui.
     'falta' = ainda não tirou · 'outra' = pediram outra · '' = já mandou · null = não deu para saber (sem internet ou sem permissão): o portal segue sem pedir */
  async pedeFoto(fid) { try { const c = await um('cart_nova/' + fid); return !c ? 'falta' : c.situacao === 'recusada' ? 'outra' : ''; } catch (e) { return null; } },
  salvarFoto: (fid, foto) => setDoc(doc(fs, 'cart_nova/' + fid), { foto, situacao: 'nova', em: new Date().toISOString() }),
  /* cadastro do próprio funcionário. entradaInfo: o que a empresa já sabia (só para preencher a tela). null = não deu para saber (sem internet ou regras antigas): o portal segue sem pedir */
  entradaInfo: fid => um('entrada_info/' + fid).then(x => x || {}, () => null),
  termoMeu: (fid, v) => um('termos_lgpd/' + fid + '_v' + v).then(x => x || {}, () => null),
  /* itens que o RH liberou para quem não tem e-mail, celular ou câmera */
  liberado: fid => um('cad_libera/' + fid).then(x => x || {}, () => null),
  assinarTermo: (fid, uid, r) => setDoc(doc(fs, 'termos_lgpd/' + fid + '_v' + r.versao), Object.assign({}, r, { funcionarioId: fid, uid, portal: 'aluno', ts: serverTimestamp() })),
  salvarContato: (fid, email, telefone) => updateDoc(doc(fs, 'funcionarios/' + fid), Object.assign(email ? { email, 'contato.emailEm': serverTimestamp() } : {}, telefone ? { telefone, 'contato.telEm': serverTimestamp() } : {}, { _upd: serverTimestamp() })),
  empresa: () => um('config/empresa').catch(() => null),
  matriculas: fid => lista(query(collection(fs, 'matriculas'), where('funcionarioId', '==', fid))),
  curso: id => um('cursos/' + id),
  padroes: () => lista(collection(fs, 'padroes')),
  regsPadrao: fid => lista(query(collection(fs, 'padrao_reg'), where('funcionarioId', '==', fid))),
  treinamentos: fid => lista(query(collection(fs, 'treinamentos'), where('funcionarioId', '==', fid))),
  externos: fid => lista(query(collection(fs, 'trein_ext'), where('funcionarioId', '==', fid))),
  salvarMatricula: (id, patch) => updateDoc(doc(fs, 'matriculas/' + id), patch),
  assinarTreino: (id, reg) => updateDoc(doc(fs, 'treinamentos/' + id), { assinAluno: reg }),
  salvarModulo: (id, modId, obj) => updateDoc(doc(fs, 'matriculas/' + id), { ['prog.' + modId]: obj }),
  somarTempo: (id, seg) => updateDoc(doc(fs, 'matriculas/' + id), { tempo: increment(seg) }),
  /* EPI entregue (col 'entregas') e ferramenta retirada (col 'cautelas') para assinar a distância: só os da própria pessoa. A assinatura vale para todos os itens mostrados, numa gravação só; a hora que vale é a do servidor (assinadoTs) */
  paraAssinar: async (col, fid) => (await lista(query(collection(fs, col), where('funcionarioId', '==', fid), where('assinModo', '==', 'distancia')))).filter(e => e.assinStatus === 'pendente'),
  /* como está cada item agora, direto do banco (nunca da memória do aparelho): { id: registro ou nada } */
  situacaoItens: async (col, fid, ids, uid) => { doDono(uid); const o = {}; (await getDocsFromServer(query(collection(fs, col), where('funcionarioId', '==', fid), where('assinModo', '==', 'distancia')))).docs.forEach(d => { if (ids.includes(d.id)) o[d.id] = d.data(); }); return o; },
  /* quando = hora em que a pessoa assinou, no relógio do aparelho (pode ser bem antes de chegar aqui, se ela estava sem internet) */
  assinarItens: async (col, ids, img, uid, quando) => { doDono(uid); const b = writeBatch(fs), em = quando || new Date().toISOString();
    ids.forEach(id => b.update(doc(fs, col + '/' + id), { assinStatus: 'assinada', [col === 'cautelas' ? 'assinaturaRetirada' : 'assinatura']: img, assinadoEm: em, assinadoTs: serverTimestamp(), assinReg: { forma: 'celular', uid, ua: navigator.userAgent.slice(0, 200) }, _upd: serverTimestamp() })); return b.commit(); },
  /* lembretes neste aparelho: 'ativo' · 'inativo' (dá para ligar) · 'bloqueado' · 'instalar' (iPhone fora da tela de início) · 'sem' */
  avisos() {
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) return /iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone ? 'instalar' : 'sem';
    if (Notification.permission === 'denied') return 'bloqueado';
    return Notification.permission === 'granted' && lsGet('avisoTok') && auth.currentUser && lsGet('avisoUid') === auth.currentUser.uid ? 'ativo' : 'inativo';
  },
  /* sem o nome: push.mjs acha quem dá de acordo pelo nome, e esse aviso é só do portal da equipe */
  async ligarAvisos() {
    if (await Notification.requestPermission() !== 'granted') throw { message: 'O celular não deixou ligar os lembretes. Libere as notificações deste site e tente de novo.' };
    const { getMessaging, getToken, isSupported } = await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js');
    if (!(await isSupported())) throw { message: 'Este navegador não recebe lembretes.' };
    const reg = await navigator.serviceWorker.register(new URL('./sw.js', import.meta.url), { scope: new URL('./', import.meta.url).pathname }); await pronto(reg);
    const tok = await getToken(getMessaging(app), { vapidKey: VAPID_KEY, serviceWorkerRegistration: reg }); if (!tok) throw { message: 'Não foi possível ligar os lembretes agora.' };
    const u = auth.currentUser, id = tok.replace(/[^A-Za-z0-9_-]/g, '').slice(-140);
    await setDoc(doc(fs, 'push_tokens', id), { token: tok, uid: u.uid, nome: '', papel: 'funcionario', ua: navigator.userAgent.slice(0, 200), em: new Date().toISOString() });
    lsSet('avisoTok', id); lsSet('avisoUid', u.uid);
  },
  registrarPadrao: reg => setDoc(doc(collection(fs, 'padrao_reg')), reg),
  async arquivo(id) {
    const m = await um('arquivos/' + id); if (!m) throw { message: 'Arquivo não encontrado.' };
    let b64 = ''; for (let i = 0; i < Number(m.partes || 0); i++) { const p = await um(`arquivos/${id}/p/${i}`); if (!p) throw { message: 'Arquivo incompleto.' }; b64 += p.d; }
    const bin = atob(b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return { bytes: u8, tipo: m.tipo || 'application/pdf', nome: m.nome };
  }
};
window.dispatchEvent(new Event('api-pronta'));
