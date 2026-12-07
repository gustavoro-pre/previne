// PREVINE · Cria o kit "OS AUXILIAR DE TÉCNICO DE SEGURANÇA DO TRABALHO".
// Pedido do Gustavo em 07/12/2026: mesmos EPIs do Técnico de Segurança do Trabalho; na OS, tudo como Auxiliar.
// Copia o kit do TST (EPIs, ferramentas, OS) e troca "Técnico de Segurança do Trabalho" por "Auxiliar de Técnico de Segurança do Trabalho" nos textos da OS.
// Idempotente: se o kit do auxiliar já existir pelo nome, atualiza. Não mexe no kit do TST.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const GRAVAR = process.env.MODO !== 'teste';
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const NOME = 'OS AUXILIAR DE TÉCNICO DE SEGURANÇA DO TRABALHO', FUNCAO = 'AUXILIAR DE TÉCNICO DE SEGURANÇA DO TRABALHO';
const ALT = ['AUXILIAR TÉCNICO DE SEGURANÇA DO TRABALHO', 'AUXILIAR DE SEGURANÇA DO TRABALHO', 'AUX. TÉCNICO DE SEGURANÇA DO TRABALHO', 'AUXILIAR DE TECNICO DE SEGURANCA DO TRABALHO'];

const kits = (await db.collection('kits').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const funcs = k => [k.funcao].concat(k.funcoesAlt || []).map(norm);
const tst = kits.find(k => !k.adicional && norm(k.nome) !== norm(NOME) && funcs(k).some(f => /^tec(nico)?\.? (de )?seg(uranca)?\.? do trab(alho)?$/.test(f) || f === 'tecnico de seguranca do trabalho'));
if (!tst) { console.log('Kit do Técnico de Segurança do Trabalho não encontrado. Kits:', kits.map(k => k.nome + ' [' + k.funcao + ']').join(' | ')); process.exit(1); }
console.log('Base:', tst.nome, '·', tst.funcao, '· EPIs', (tst.epis || []).length);

// troca no texto, mantendo maiúsculas quando o original está em maiúsculas
const RX = /t[ée]cnico( de)? seguran[çc]a do trabalho/gi;
const troca = s => typeof s !== 'string' ? s : s
  .replace(RX, (m) => (m === m.toUpperCase() ? 'AUXILIAR DE ' : 'Auxiliar de ') + m)
  .replace(/(Auxiliar|AUXILIAR) de (Auxiliar|AUXILIAR) de /g, '$1 de ');
const os = {};
for (const [k, v] of Object.entries(tst.os || {})) os[k] = troca(v);
// atividades: deixar claro que é apoio ao técnico
if (typeof os.atividades === 'string' && !/apoi/i.test(os.atividades)) os.atividades = os.atividades.replace(/(Auxiliar de Técnico de Segurança do Trabalho)(:)?/, '$1, sob orientação do Técnico de Segurança do Trabalho, apoia as atividades abaixo$2');

const doc = { nome: NOME, funcao: FUNCAO, funcoesAlt: ALT, epis: tst.epis || [], ferramentas: tst.ferramentas || [], os, adicional: '', baseKit: tst.id, _upd: admin.firestore.FieldValue.serverTimestamp() };
for (const [k, v] of Object.entries(os)) if (typeof v === 'string' && v !== (tst.os || {})[k]) console.log('OS.' + k + ':', v.slice(0, 300).replace(/\n/g, ' / '));
const ex = kits.find(k => norm(k.nome) === norm(NOME));
console.log(ex ? 'ATUALIZA' : 'CRIA', NOME);
if (GRAVAR) {
  if (ex) await db.doc('kits/' + ex.id).update(doc); else await db.collection('kits').doc().set(Object.assign({ criadoEm: new Date().toISOString() }, doc));
  await db.doc('config/kit_aux_tst').set({ em: new Date().toISOString(), base: tst.id, kit: ex ? ex.id : 'novo', epis: (doc.epis || []).length });
}
console.log(GRAVAR ? 'GRAVADO' : 'TESTE (nada gravado)');
