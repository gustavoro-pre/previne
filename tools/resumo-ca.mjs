// PREVINE · Resumo diário, parte Conta Azul (API oficial, só leitura): NFS-e do mês emitidas para a ArcelorMittal e contas a receber dela no mês.
// Roda na fila conta-azul (cada renovação troca a chave). Grava config_priv/resumo_ca (só a conta de serviço lê). Log: só contagens.
import admin from 'firebase-admin'; import { caToken, caGet } from './ca.mjs';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) }); const db = admin.firestore();
const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10), de = hoje.slice(0, 8) + '01';
const ate = new Date(Date.UTC(+hoje.slice(0, 4), +hoje.slice(5, 7), 0)).toISOString().slice(0, 10);
const AM = /ARCELOR/i; const out = { em: new Date().toISOString(), mes: hoje.slice(0, 7), nfse: null, receber: null, erros: [] };
let tk; try { tk = await caToken(db); } catch (e) { out.erros.push('chave da API: ' + String(e.message).slice(0, 80)); }
const nome = x => [x?.cliente?.nome, x?.tomador?.nome, x?.tomador?.razao_social, x?.cliente, x?.nome_cliente, x?.descricao].filter(v => typeof v === 'string').join(' ');
if (tk) {
  // NFS-e: o caminho da API foi tentado nas formas conhecidas; guarda qual respondeu
  for (const base of ['/v1/notas-fiscais-servico', '/v1/notas-fiscais-servico/buscar', '/v1/notas-fiscais/servico']) {
    const itens = []; let ok = false;
    for (let p = 1; p <= 20; p++) {
      const r = await caGet(tk, `${base}?pagina=${p}&tamanho_pagina=100&data_competencia_de=${de}&data_competencia_ate=${ate}&data_emissao_de=${de}&data_emissao_ate=${ate}`);
      if (r.status !== 200) break; ok = true; const l = r.j.itens || r.j.items || r.j.data || (Array.isArray(r.j) ? r.j : []); itens.push(...l); if (l.length < 100) break;
    }
    if (!ok) continue;
    const am = itens.filter(x => AM.test(nome(x)));
    out.nfse = { caminho: base, total: itens.length, arcelor: am.length, valorArcelor: +am.reduce((s, x) => s + (+(x.valor_total ?? x.valor ?? x.valor_servicos ?? 0) || 0), 0).toFixed(2),
      status: am.reduce((o, x) => { const k = String(x.status || x.situacao || '—'); o[k] = (o[k] || 0) + 1; return o; }, {}),
      notas: am.map(x => ({ numero: x.numero ?? x.numero_nota ?? x.numero_nfse ?? '', emissao: String(x.data_emissao || x.data_competencia || '').slice(0, 10), valor: +(x.valor_total ?? x.valor ?? x.valor_servicos ?? 0) || 0, status: x.status || x.situacao || '' })) };
    break;
  }
  if (!out.nfse) out.erros.push('NFS-e: a API não respondeu em nenhum caminho conhecido');
  // contas a receber da ArcelorMittal com vencimento no mês (o que foi faturado e quando entra)
  const rec = [];
  for (let p = 1; p <= 30; p++) { const r = await caGet(tk, `/v1/financeiro/eventos-financeiros/contas-a-receber/buscar?pagina=${p}&tamanho_pagina=100&data_vencimento_de=${de}&data_vencimento_ate=${ate}`);
    if (r.status !== 200) { out.erros.push('contas a receber: ' + r.status); break; } const l = r.j.itens || []; rec.push(...l); if (l.length < 100) break; }
  const am = rec.filter(x => AM.test(nome(x) + ' ' + JSON.stringify(x.cliente || '')));
  out.receber = { total: rec.length, arcelor: am.length, valor: +am.reduce((s, x) => s + (+x.total || +x.valor || 0), 0).toFixed(2), recebido: +am.reduce((s, x) => s + (+x.pago || 0), 0).toFixed(2),
    emAberto: +am.reduce((s, x) => s + (+x.nao_pago || 0), 0).toFixed(2) };
}
await db.doc('config_priv/resumo_ca').set(out);
console.log(`[resumo-ca] NFS-e ${out.nfse ? out.nfse.total + ' (ArcelorMittal ' + out.nfse.arcelor + ')' : 'sem dados'} · a receber ArcelorMittal ${out.receber ? out.receber.arcelor : '-'} · erros ${out.erros.length}`);
