// Conta Azul · lote de contas a pagar já aprovado pelo Gustavo (ex.: folha do mês: líquidos, FGTS, DCTFWeb).
// A lista vem de um JSON no Drive compartilhado (ARQ = id do arquivo), nunca do repositório público (tem valores por pessoa).
// Formato: [{ ref: 'FOLHA-2026-11-705', corpo: { ...payload de /v1/financeiro/eventos-financeiros/contas-a-pagar } }]
// Duplicidade: pula o item se já existe parcela com o mesmo fornecedor, valor e vencimento, ou com a ref na descrição.
// Estado em config_priv/lote_<NOME>: cada ref é marcada "criando" ANTES de enviar (se cair no meio, não cria de novo: fica para conferir).
// O log só mostra contagens (repositório público).
import admin from 'firebase-admin';
import { google } from 'googleapis';
import { caToken, caGet, caPost } from './ca.mjs';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore(), agora = new Date().toISOString();
const NOME = (process.env.NOME || 'lote').replace(/[^\w-]/g, '_'), MODO = (process.env.MODO || 'olhar').trim().toLowerCase();
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] });
const drive = google.drive({ version: 'v3', auth });
const L = (await drive.files.get({ fileId: process.env.ARQ, alt: 'media', supportsAllDrives: true }, { responseType: 'json' })).data;
if (!Array.isArray(L) || !L.length) { console.log('lista vazia ou inválida'); process.exit(1); }
const estRef = db.doc('config_priv/lote_' + NOME), est = (await estRef.get()).data() || {}; est.itens ||= {};
const tk = await caToken(db), espera = ms => new Promise(r => setTimeout(r, ms));

// parcelas a pagar já existentes, por vencimento
const cache = {};
async function parcelas(venc) {
  if (cache[venc]) return cache[venc];
  const out = [];
  for (let p = 1; p < 50; p++) {
    let r; for (let t = 0; t < 4; t++) { r = await caGet(tk, `/v1/financeiro/eventos-financeiros/contas-a-pagar/buscar?pagina=${p}&tamanho_pagina=100&data_vencimento_de=${venc}&data_vencimento_ate=${venc}`); if (r.status !== 429 && r.status < 500) break; await espera(3000 * (t + 1)); }
    const it = r.j.itens || []; out.push(...it); if (it.length < 100) break;
  }
  return (cache[venc] = out);
}
const existe = async x => {
  const pa = x.corpo.condicao_pagamento.parcelas[0], P = await parcelas(pa.data_vencimento);
  return P.some(c => c.fornecedor?.id === x.corpo.id_fornecedor && Math.abs((+c.total || 0) - x.corpo.valor) < 0.011) || P.some(c => String(c.descricao || '').includes(x.ref));
};

let ok = 0, ja = 0, erro = 0, pend = 0;
for (const x of L) {
  const e = est.itens[x.ref];
  if (e?.situacao === 'criada' || e?.situacao === 'já existia') { ja++; continue; }
  if (e?.situacao === 'criando') { pend++; continue; }   // caiu no meio de uma rodada anterior: conferir na mão
  if (await existe(x)) { est.itens[x.ref] = { em: agora, situacao: 'já existia' }; ja++; continue; }
  if (MODO !== 'executar') { pend++; continue; }
  est.itens[x.ref] = { em: agora, situacao: 'criando' }; await estRef.set(est);
  let r; for (let t = 0; t < 4; t++) { r = await caPost(tk, '/v1/financeiro/eventos-financeiros/contas-a-pagar', x.corpo); if (r.status !== 429) break; await espera(4000 * (t + 1)); }
  if (r.status >= 300) { est.itens[x.ref] = { em: agora, situacao: 'erro', erro: 'status ' + r.status + ' ' + String(r.t || '').slice(0, 200) }; erro++; await estRef.set(est); if (erro >= 3) break; continue; }
  est.itens[x.ref] = { em: agora, situacao: 'criada', eventoId: r.j.id || null }; ok++;
  if (x.baixa) {   // baixa da parcela recém-criada (ex.: INSS compensado: baixa na conta "INSS retido a compensar")
    const pid = r.j.condicao_pagamento?.parcelas?.[0]?.id || (await caGet(tk, `/v1/financeiro/eventos-financeiros/${r.j.id}/parcelas`)).j?.[0]?.id;
    const corpoB = { data_pagamento: x.baixa.data_pagamento, conta_financeira: x.baixa.conta_financeira, metodo_pagamento: x.baixa.metodo_pagamento || 'OUTRO', composicao_valor: { valor_bruto: x.corpo.valor }, observacao: x.baixa.observacao || '' };
    const b = pid ? await caPost(tk, `/v1/financeiro/eventos-financeiros/parcelas/${pid}/baixa`, corpoB) : { status: 0, t: 'parcela não achada' };
    console.log('[baixa] status', b.status, b.status >= 300 ? String(b.t || '').slice(0, 160) : '');
    est.itens[x.ref].baixa = b.status < 300 ? 'feita' : 'falhou ' + b.status; est.itens[x.ref].parcelaId = pid || null;
  }
  const pa = x.corpo.condicao_pagamento.parcelas[0]; (cache[pa.data_vencimento] ||= []).push({ fornecedor: { id: x.corpo.id_fornecedor }, total: x.corpo.valor, descricao: x.corpo.descricao });
  if (ok % 10 === 0) await estRef.set(est);
  await espera(400);
}
est.ultimaRodada = { em: agora, modo: MODO, total: L.length, criadas: ok, jaExistiam: ja, erros: erro, pendentes: pend };
await estRef.set(est);
console.log(`[${NOME}] modo ${MODO} | itens ${L.length} | criados ${ok} | já existiam ${ja} | erros ${erro} | ${MODO === 'executar' ? 'a conferir' : 'a criar'} ${pend}`);
if (erro) process.exit(1);
