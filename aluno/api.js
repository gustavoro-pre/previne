/* Portal do aluno: acesso ao Firebase. Usa uma instância própria ("aluno"), separada do login da equipe. */
import { FIREBASE_CONFIG } from '../firebase-config.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, updatePassword, setPersistence, browserLocalPersistence, EmailAuthProvider, reauthenticateWithCredential } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
let SENHA_ATUAL = '';
import { getFirestore, doc, getDoc, getDocs, setDoc, updateDoc, collection, query, where, increment } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const app = initializeApp(FIREBASE_CONFIG, 'aluno');
const auth = getAuth(app);
const fs = getFirestore(app);
setPersistence(auth, browserLocalPersistence).catch(() => {});
const errPt = e => ({
    'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos.', 'auth/network-request-failed': 'Sem internet.', 'auth/weak-password': 'Senha fraca: use pelo menos 6 caracteres.',
  'auth/requires-recent-login': 'Digite a senha provisória que o RH passou e tente de novo.', 'auth/wrong-password': 'Senha provisória incorreta.', 'auth/invalid-credential': 'Senha provisória incorreta.', 'auth/user-disabled': 'Acesso desativado. Fale com o RH.', 'permission-denied': 'Sem permissão. Fale com o RH.'
}[e && e.code] || ((e && e.message) || String(e)));
const lista = async q => (await getDocs(q)).docs.map(d => Object.assign({ id: d.id }, d.data()));
const um = async p => { const s = await getDoc(doc(fs, p)); return s.exists() ? Object.assign({ id: s.id }, s.data()) : null; };
const NAO = 'CPF ou senha incorretos. Na primeira vez, a senha são os 5 primeiros números do seu CPF. Se você já criou a sua, use a que criou. Esqueceu? Fale com o RH.';
/* senha inicial: a pessoa digita os 5 primeiros números do CPF. O Firebase exige 6 ou mais, então a conta guarda o CPF inteiro como senha provisória e a troca é feita aqui */
const inicial = (cpf, s) => { const c = String(cpf || '').replace(/\D/g, ''), d = String(s || '').trim(); return c.length === 11 && /^\d{5}$/.test(d) && c.startsWith(d) ? c : s; };
const chaveDe = m => String(m || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

window.API = {
  errPt,
  onUser(cb) {
    onAuthStateChanged(auth, async u => {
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
    try { await signInWithEmailAndPassword(auth, lg.email, s); SENHA_ATUAL = s; } catch (e) { throw { message: /invalid-credential|wrong-password|user-not-found/.test((e && e.code) || '') ? NAO : errPt(e) }; }
  },
  temSenhaAtual: () => !!SENHA_ATUAL,
  /* a senha nova não pode ser a provisória nem um pedaço do CPF (com ou sem pontos e traço) */
  senhaRepetida: (nova, prov) => { const at = SENHA_ATUAL || prov || '', d = /^[\d.\-\s]+$/.test(nova) ? nova.replace(/\D/g, '') : ''; return !!at && (nova === at || (d.length > 4 && String(at).includes(d))); },
  sair: () => signOut(auth),
  /* o Firebase exige login recente para trocar a senha: reautentica com a senha provisória (guardada só na memória desta aba) */
  async trocarSenha(nova, uid, atual, fid) { try { const u = auth.currentUser; let sa = SENHA_ATUAL || atual; if (!SENHA_ATUAL && /^\d{5}$/.test(String(atual || '').trim())) { const f = await um('funcionarios/' + fid).catch(() => null); sa = inicial(f && f.cpf, atual); if (nova.replace(/\D/g, '') === sa) throw { message: 'Não use o CPF. Escolha uma senha só sua.' }; } if (sa) await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, sa)); await updatePassword(u, nova); SENHA_ATUAL = ''; await updateDoc(doc(fs, 'usuarios/' + uid), { trocarSenha: false, senhaTrocadaEm: new Date().toISOString() }); } catch (e) { throw { message: errPt(e) }; } },
  funcionario: id => um('funcionarios/' + id),
  /* foto tirada pela própria pessoa (cart_nova/{funcionário}); quem cuida das carteirinhas decide se ela entra na etiqueta, e a foto antiga não é tocada aqui.
     'falta' = ainda não tirou · 'outra' = pediram outra · '' = já mandou · null = não deu para saber (sem internet ou sem permissão): o portal segue sem pedir */
  async pedeFoto(fid) { try { const c = await um('cart_nova/' + fid); return !c ? 'falta' : c.situacao === 'recusada' ? 'outra' : ''; } catch (e) { return null; } },
  salvarFoto: (fid, foto) => setDoc(doc(fs, 'cart_nova/' + fid), { foto, situacao: 'nova', em: new Date().toISOString() }),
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
  registrarPadrao: reg => setDoc(doc(collection(fs, 'padrao_reg')), reg),
  async arquivo(id) {
    const m = await um('arquivos/' + id); if (!m) throw { message: 'Arquivo não encontrado.' };
    let b64 = ''; for (let i = 0; i < Number(m.partes || 0); i++) { const p = await um(`arquivos/${id}/p/${i}`); if (!p) throw { message: 'Arquivo incompleto.' }; b64 += p.d; }
    const bin = atob(b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return { bytes: u8, tipo: m.tipo || 'application/pdf', nome: m.nome };
  }
};
window.dispatchEvent(new Event('api-pronta'));
