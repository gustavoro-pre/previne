// Diagnóstico 2 (só leitura): treinamentos de quem é TST e dos operadores de produção, por tipo (contagens), e lista de kits. Sem nomes de pessoas.
import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore(); const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const F = (await db.collection('funcionarios').get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(f => f.ativo !== false);
const T = (await db.collection('trein_tipos').get()).docs.map(d => ({ id: d.id, ...d.data() })); const tn = id => { const t = T.find(x => x.id === id); return t ? (t.nome || t.norma) : id; };
const TR = (await db.collection('treinamentos').get()).docs.map(d => d.data()).filter(t => !t.desconsiderar);
const grupo = (rotulo, re) => { const P = F.filter(f => re.test(norm(f.funcao))); const c = {}; P.forEach(p => { new Set(TR.filter(t => t.funcionarioId === p.id && t.origem !== 'historico' || t.funcionarioId === p.id).map(t => t.tipoId || t.tipo)).forEach(k => c[k] = (c[k] || 0) + 1); });
  console.log(`GRUPO ${rotulo}: ${P.length} pessoas | tipos de treinamento (pessoas com): ` + Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${tn(k)}=${n}`).join(' ; ')); };
grupo('TST', /tecnic.*seguranca|tec seg/); grupo('Operador de produção', /^operador de producao/); grupo('Auxiliar de produção', /auxiliar de producao/);
console.log('tipos com obrig preenchido:', T.filter(t => (t.obrig || []).length).map(t => `${t.nome || t.norma}→${(t.obrig || []).length} funções`).join(' ; '));
const K = (await db.collection('kits').get()).docs.map(d => d.data()); console.log('KITS:', K.map(k => k.nome + ' [' + k.funcao + ']').join(' | '));
const MZ = (await db.collection('matriz_funcao').get()).docs.map(d => d.data()); console.log('MATRIZ_FUNCAO:', MZ.map(m => m.funcao + ':' + m.status + ':' + (m.nrs || []).length).join(' | '));
