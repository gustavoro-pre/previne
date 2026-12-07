// PREVINE · Pedido do Gustavo em 07/12/2026 (chat):
//  1) Auxiliar de Técnico de SST com os MESMOS treinamentos do Técnico de SST (hoje: NR-06 e NR-12 obrigatórias);
//  2) Operador de Produção: treinamentos (NR-06 e NR-12, regra "todos") + OS e ficha de EPI (kit copiado do kit do Operador de Produção - Trefilaria).
// MODO=gravar grava; senão só lista. Idempotente. Log: nomes de função/tipo/kit e contagens.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore(); const TS = admin.firestore.FieldValue.serverTimestamp();
const GRAVAR = process.env.MODO === 'gravar';
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const slug = s => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'sem-funcao';
const NR = { 'NR-06': 'GFWODv65elSmNd190cRr', 'NR-12': 'WL9xUklKeRjLHuxtTmvV' };
const AUX = ['AUXILIAR DE TÉCNICO DE SEGURANÇA DO TRABALHO', 'AUXILIAR TÉCNICO DE SEGURANÇA DO TRABALHO', 'AUXILIAR DE SEGURANÇA DO TRABALHO', 'AUX. TÉCNICO DE SEGURANÇA DO TRABALHO', 'AUXILIAR DE TECNICO DE SEGURANCA DO TRABALHO'];
const F = (await db.collection('funcionarios').get()).docs.map(d => d.data());
const OP = [...new Set(['OPERADOR DE PRODUÇÃO', 'OPERADOR DE PRODUÇÃO II', 'OPERADOR DE PRODUÇÃO - TREFILARIA'].concat(F.filter(f => f.ativo !== false && /^operador de producao/.test(norm(f.funcao))).map(f => String(f.funcao).trim())))];
console.log('Auxiliar TST:', AUX.length, 'nomes | Operador de produção:', OP.join(' ; '));
const T = (await db.collection('trein_tipos').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const tst = T.filter(t => (t.obrig || []).some(o => /^tec(\.|nico)? ?(de |do )?seg/.test(norm(o)))).map(t => t.nome || t.norma);
console.log('Treinamentos obrigatórios hoje para o TST:', tst.join(' | '));
for (const [rot, id] of Object.entries(NR)) { const t = T.find(x => x.id === id); if (!t) { console.log('Tipo não encontrado:', rot); process.exit(1); } }
const FUNCS = [...AUX, ...OP];
if (GRAVAR) {
  for (const [rot, id] of Object.entries(NR)) { const t = T.find(x => x.id === id); await db.doc('trein_tipos/' + id).update({ obrig: [...new Set([...(t.obrig || []), ...FUNCS])], _upd: TS }); }
  for (const f of FUNCS) await db.doc('matriz_funcao/' + slug(f)).set({ funcao: f, nrs: Object.values(NR), status: 'aprovada', aprovadoPor: 'Gustavo Rogel de Almeida', aprovadoEm: new Date().toISOString(), aprovadoVia: 'pedido no chat 07/12' }, { merge: true });
}
console.log(GRAVAR ? 'Treinamentos gravados (NR-06 e NR-12) para ' + FUNCS.length + ' nomes de função.' : 'TESTE: gravaria NR-06 e NR-12 para ' + FUNCS.length + ' nomes de função.');
// kit do Operador de Produção (cópia do kit da Trefilaria)
const kits = (await db.collection('kits').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const base = kits.find(k => norm(k.funcao) === 'operador de producao - trefilaria'); if (!base) { console.log('Kit base (Operador de Produção - Trefilaria) não encontrado.'); process.exit(1); }
const NOME = 'OS OPERADOR DE PRODUÇÃO', os = { ...(base.os || {}), setor: '' };
const doc = { nome: NOME, funcao: 'OPERADOR DE PRODUÇÃO', funcoesAlt: OP.filter(o => o !== 'OPERADOR DE PRODUÇÃO' && !/trefilaria/i.test(o)), epis: base.epis || [], ferramentas: base.ferramentas || [], os, adicional: '', baseKit: base.id, _upd: TS };
const ex = kits.find(k => norm(k.nome) === norm(NOME)); console.log(ex ? 'ATUALIZA' : 'CRIA', NOME, '· função', doc.funcao, '· alt', JSON.stringify(doc.funcoesAlt), '· EPIs', doc.epis.length, '· base', base.nome);
if (GRAVAR) { if (ex) await db.doc('kits/' + ex.id).update(doc); else await db.collection('kits').doc().set({ criadoEm: new Date().toISOString(), ...doc }); await db.doc('config/matriz_aux_oper').set({ em: new Date().toISOString(), funcs: FUNCS.length }); }
console.log(GRAVAR ? 'GRAVADO' : 'TESTE (nada gravado)');
