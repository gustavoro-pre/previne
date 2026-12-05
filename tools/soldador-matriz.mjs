// Soldador: aprova a matriz de treinamento (NR-06, NR-12, NR-34, NR-35) e monta o kit de EPI (pedido do Gustavo 05/12). MODO=gravar grava; senão só lista o que faria.
// Log: nomes de função, tipos de treinamento e EPIs (cadastro, não pessoal) e contagens.
import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore(); const gravar = process.env.MODO === 'gravar'; const TS = admin.firestore.FieldValue.serverTimestamp();
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const slug = s => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'sem-funcao';
const F = (await db.collection('funcionarios').get()).docs.map(d => d.data()).filter(f => f.ativo !== false);
const fn = {}; F.forEach(f => { const k = String(f.funcao || '').trim(); if (/soldad/i.test(k)) fn[k] = (fn[k] || 0) + 1; });
console.log('funções com soldador (ativos):', JSON.stringify(fn));
const FUNC = Object.keys(fn).sort((a, b) => fn[b] - fn[a])[0] || 'SOLDADOR'; console.log('função usada:', FUNC, '· slug', slug(FUNC));
const T = (await db.collection('trein_tipos').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const nrs = [6, 12, 34, 35].map(n => ({ n, L: T.filter(t => new RegExp('nr[\\s\\-_.]?0?' + n + '\\b', 'i').test((t.norma || '') + ' ' + (t.nome || '')) && t.ativo !== false) }));
nrs.forEach(x => console.log(`NR-${x.n}: ${x.L.map(t => `${t.id}=${t.nome || t.norma}${t.desconsiderar ? ' (desconsiderar)' : ''}`).join(' | ') || 'NÃO ENCONTRADO'}`));
const E = (await db.collection('epis').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const K = (await db.collection('kits').get()).docs.map(d => ({ id: d.id, ...d.data() }));
console.log('kits da função:', K.filter(k => [k.funcao].concat(k.funcoesAlt || []).map(norm).includes(norm(FUNC))).map(k => `${k.id}=${k.nome} (${(k.epis || []).length} itens)`).join(' | ') || 'nenhum');
const PED = [['capacete', /capacete/], ['botina', /botina|bota\b/], ['protetor auricular', /auricular|abafador/], ['máscara de solda (CA 47304)', /mascara.*solda|solda.*mascara|\bsolda\b/], ['óculos de segurança', /oculos/], ['blusão de raspa', /blus|jaqueta.*raspa|raspa.*(blus|jaqueta)/], ['avental de raspa', /avental/], ['luva de raspa manga longa', /luva.*raspa|raspa.*luva/], ['luva de vaqueta manga curta', /luva.*vaqueta|vaqueta.*luva/], ['perneira', /perneira/], ['uniforme brim', /uniforme|brim|camisa|cal[cç]a/]];
const ach = {};
for (const [rot, re] of PED) { let L = E.filter(e => e.ativo !== false && re.test(norm(String(e.nome || '') + ' ' + String(e.descricao || '')))); if (rot.includes('47304')) { const c = E.filter(e => String(e.ca || '').replace(/\D/g, '') === '47304'); if (c.length) L = c; }
  ach[rot] = L; console.log(`EPI ${rot}: ${L.map(e => `${e.id}=${e.nome}${e.ca ? ' CA ' + e.ca : ''}`).join(' | ') || 'NÃO ENCONTRADO'}`); }
const e0 = E.find(e => e.id === 'SNGBYoRhHZcUJSaR70b2'); console.log('campos EPI:', Object.keys(E[0] || {}).join(','));
console.log('máscara:', JSON.stringify({ nome: e0?.nome, ca: e0?.ca, estoque: e0?.estoque }));
const k0 = K[0]; console.log('campos kit:', Object.keys(k0 || {}).join(','), '| exemplo epis:', JSON.stringify((k0?.epis || []).slice(0, 1)));
if (gravar) {
  const ok = nrs.filter(x => x.L.length === 1); if (ok.length !== 4) { console.log('PARADO: alguma NR sem exatamente um tipo; nada gravado.'); process.exit(0); }
  for (const x of ok) { const t = x.L[0]; await db.doc('trein_tipos/' + t.id).update({ obrig: [...new Set([...(t.obrig || []), FUNC])], _upd: TS }); }
  await db.doc('matriz_funcao/' + slug(FUNC)).set({ funcao: FUNC, nrs: ok.map(x => x.L[0].id), status: 'aprovada', aprovadoPor: 'Gustavo Rogel de Almeida', aprovadoEm: new Date().toISOString(), aprovadoVia: 'pedido no chat 05/12' }, { merge: true });
  console.log('matriz de treinamento aprovada:', FUNC);
  const itens = Object.values(ach).filter(L => L.length === 1).map(L => ({ epiId: L[0].id, qtd: 1 }));
  const falt = Object.entries(ach).filter(([, L]) => L.length !== 1).map(([r, L]) => `${r} (${L.length ? L.length + ' opções' : 'não achado'})`);
  console.log(`EPIs com um único cadastro: ${itens.length} de ${PED.length}; pendentes de escolha: ${falt.join('; ') || 'nenhum'}`);
}
