// Acerta células da Matriz RDO (rdo_matriz/{MES}) com o valor lido no portal, a partir de rdo-matriz-acerto.json na
// pasta restrita: { mes, itens: [{ nome, om, data, s, r, med, rds: [..] }] }. Usado depois de relançamentos em lote,
// quando registros de exclusão se perdem. Sem GRAVAR=1 só confere. O log mostra só contagens (repositório público).
import admin from 'firebase-admin';
import { lerRestrito } from './rdo-comum.mjs';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const A = JSON.parse((await lerRestrito(process.env.RESTRITO || 'rdo-matriz-acerto.json')) || '{}');
if (!/^\d{4}-\d{2}$/.test(A.mes || '') || !Array.isArray(A.itens)) { console.log('arquivo de acerto ausente ou fora do formato'); process.exit(1); }
const nk = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const brl = v => 'R$ ' + (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ref = admin.firestore().doc('rdo_matriz/' + A.mes); const M = (await ref.get()).data();
if (!M) { console.log('sem matriz de ' + A.mes); process.exit(1); }
const porNomeOm = new Map(); for (const p of M.pessoas || []) porNomeOm.set(nk(p.nome) + '|' + p.om, p);
const c = { acertados: 0, iguais: 0, naoAchados: 0 };
for (const x of A.itens) {
  const p = porNomeOm.get(nk(x.nome) + '|' + String(x.om)); if (!p) { c.naoAchados++; continue; }
  const d = String(+String(x.data).slice(8, 10)); const cel = p.d[d] || {};
  const s = +(+x.s || 0).toFixed(2), r = +(+x.r || 0).toFixed(2);
  if (Math.abs((+cel.s || 0) - s) < 0.01 && Math.abs((+cel.r || 0) - r) < 0.01) { c.iguais++; continue; }
  p.d[d] = Object.assign({ e: r > 0 ? 'R' : 'OK', s, r, med: +x.med || 0, n: `${brl(s + r)}. Relançado em 26/12 pelas regras novas (${(x.rds || []).join(', ')}); valor conferido no portal.` }, cel.esp ? { esp: cel.esp } : {});
  c.acertados++;
}
if (process.env.GRAVAR === '1' && c.acertados) { M.geradoEm = new Date().toISOString(); delete M.aplicados; /* células acertadas pelo portal: daqui em diante só o que for gravado depois */ await ref.set(M); }
console.log(`Acerto da matriz ${A.mes}: ${c.acertados} células acertadas, ${c.iguais} já certas, ${c.naoAchados} não achadas${process.env.GRAVAR === '1' ? ' (gravado)' : ' (só conferido)'}`);
