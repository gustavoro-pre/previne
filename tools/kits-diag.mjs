// PREVINE · Diagnóstico: quais funções ativas têm kit (EPI) e texto de OS próprio. Só lê. Log público: só nomes de função/kit e contagens.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const kits = (await db.collection('kits').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const func = (await db.collection('funcionarios').select('funcao', 'ativo', 'situacao').get()).docs.map(d => d.data());
const ativos = func.filter(f => f.ativo !== false);
console.log('KITS', kits.length);
kits.forEach(k => { const os = k.os || {}; const campos = ['atividades', 'riscos', 'medidas', 'proibicoes'].filter(c => String(os[c] || '').trim()).length;
  console.log('KIT', JSON.stringify({ nome: k.nome, funcao: k.funcao, alt: k.funcoesAlt || [], adicional: k.adicional || '', epis: (k.epis || []).length, ferr: (k.ferramentas || []).length, osCampos: campos + '/4' })); });
const por = {}; ativos.forEach(f => { const k = norm(f.funcao) || '(sem função)'; por[k] = (por[k] || 0) + 1; });
const fk = k => [k.funcao].concat(Array.isArray(k.funcoesAlt) ? k.funcoesAlt : []).map(norm);
console.log('FUNÇÕES ATIVAS', Object.keys(por).length, 'em', ativos.length, 'ativos');
Object.entries(por).sort((a, b) => b[1] - a[1]).forEach(([fn, n]) => { const ks = kits.filter(k => !k.adicional && fk(k).includes(fn));
  const osk = ks.filter(k => ['atividades', 'riscos', 'medidas', 'proibicoes'].some(c => String((k.os || {})[c] || '').trim()));
  console.log('FUNC', JSON.stringify({ funcao: fn, n, kits: ks.length, kitComEpis: ks.filter(k => (k.epis || []).length).length, osProprio: osk.length })); });
