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
const ARQ = (await drive.files.get({ fileId: process.env.ARQ, alt: 'media', supportsAllDrives: true }, { responseType: 'json' })).data;
// O arquivo pode ser a lista pura ou { dup: { de, ate, categoriasRegex }, itens: [...] }.
// Item com pessoa: { cpf, nome } e sem corpo.id_fornecedor: o robô acha o favorecido pelo CPF (depois pelo nome igual); se não houver, cadastra (só no modo executar).
const L = Array.isArray(ARQ) ? ARQ : ARQ.itens, DUP = Array.isArray(ARQ) ? null : ARQ.dup;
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
// janela extra de duplicidade (ex.: 13º: categorias de 13º e adiantamento, venc. out a jan)
let janela = null;
async function daJanela() {
  if (janela || !DUP) return janela || [];
  const rx = new RegExp(DUP.categoriasRegex || '.', 'i'), out = [];
  for (let d = new Date(DUP.de + 'T12:00:00Z'); d <= new Date(DUP.ate + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1)) {
    const de = d.toISOString().slice(0, 8) + '01', ate = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
    for (let p = 1; p < 50; p++) {
      let r; for (let t = 0; t < 4; t++) { r = await caGet(tk, `/v1/financeiro/eventos-financeiros/contas-a-pagar/buscar?pagina=${p}&tamanho_pagina=100&data_vencimento_de=${de}&data_vencimento_ate=${ate}`); if (r.status !== 429 && r.status < 500) break; await espera(3000 * (t + 1)); }
      const it = r.j.itens || []; out.push(...it); if (it.length < 100) break;
    }
  }
  janela = out.filter(c => (c.categorias || []).some(k => rx.test(k.nome || '')) || (DUP.refPrefixo && String(c.descricao || '').includes(DUP.refPrefixo)));
  console.log('janela de duplicidade:', out.length, 'parcelas lidas,', janela.length, 'nas categorias/ref do lote');
  return janela;
}
const motivo = {};
const existe = async x => {
  const pa = x.corpo.condicao_pagamento.parcelas[0], P = (await parcelas(pa.data_vencimento)).concat(await daJanela());
  if (P.some(c => String(c.descricao || '').includes(x.ref))) return (motivo.ref = (motivo.ref || 0) + 1), true;
  if (x.corpo.id_fornecedor && P.some(c => c.fornecedor?.id === x.corpo.id_fornecedor && Math.abs((+c.total || 0) - x.corpo.valor) < 0.011)) return (motivo.fornValor = (motivo.fornValor || 0) + 1), true;
  return false;
};
// favorecido pelo CPF / nome; cadastra se não existir
const semAc = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const pess = { achadoCpf: 0, achadoNome: 0, cadastrar: 0, cadastrado: 0, erro: 0 };
async function buscaPessoas(q) { let r; for (let t = 0; t < 4; t++) { r = await caGet(tk, `/v1/pessoas?busca=${encodeURIComponent(q)}&tamanho_pagina=50&pagina=1`); if (r.status !== 429 && r.status < 500) break; await espera(3000 * (t + 1)); } if (r.status !== 200 && !buscaPessoas.av) { buscaPessoas.av = 1; console.log('busca de pessoas:', r.status, String(JSON.stringify(r.j)).slice(0, 160)); } return r.j?.items || r.j?.itens || []; }
async function favorecido(x) {
  const cpf = String(x.pessoa.cpf || '').replace(/\D/g, ''), cpfF = cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  for (const q of [cpfF, cpf]) { const l = (await buscaPessoas(q)).filter(p => String(p.documento || '').replace(/\D/g, '') === cpf); if (l.length) { pess.achadoCpf++; return l[0].id; } }
  const l = (await buscaPessoas(x.pessoa.nome)).filter(p => semAc(p.nome) === semAc(x.pessoa.nome) && !String(p.documento || '').replace(/\D/g, '').length);
  if (l.length === 1) { pess.achadoNome++; return l[0].id; }
  if (MODO !== 'executar') { pess.cadastrar++; return null; }
  let r; for (let t = 0; t < 4; t++) { r = await caPost(tk, '/v1/pessoas', { nome: x.pessoa.nome, cpf: cpfF, tipo_pessoa: 'Física', ativo: true, perfis: [{ tipo_perfil: 'Fornecedor' }] }); if (r.status !== 429) break; await espera(4000 * (t + 1)); }
  const id = r.j?.id || r.j?.uuid || null;
  if (r.status >= 300 || !id) { pess.erro++; console.log('cadastro de pessoa:', r.status, String(r.t || '').slice(0, 160)); return null; }
  pess.cadastrado++; return id;
}

let ok = 0, ja = 0, erro = 0, pend = 0;
for (const x of L) {
  const e = est.itens[x.ref];
  if (e?.situacao === 'criada' || e?.situacao === 'já existia') { ja++; continue; }
  if (e?.situacao === 'criando') { pend++; continue; }   // caiu no meio de uma rodada anterior: conferir na mão
  if (x.pessoa && !x.corpo.id_fornecedor) { const id = est.itens[x.ref]?.fornecedorId || await favorecido(x); if (id) { x.corpo.id_fornecedor = id; (est.itens[x.ref] ||= {}).fornecedorId = id; } }
  if (await existe(x)) { est.itens[x.ref] = { em: agora, situacao: 'já existia' }; ja++; continue; }
  if (!x.corpo.id_fornecedor) { pend++; continue; }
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
console.log('favorecidos:', JSON.stringify(pess), '| duplicidade por:', JSON.stringify(motivo), '| valor do lote:', L.reduce((a, x) => a + x.corpo.valor, 0).toFixed(2));
console.log(`[${NOME}] modo ${MODO} | itens ${L.length} | criados ${ok} | já existiam ${ja} | erros ${erro} | ${MODO === 'executar' ? 'a conferir' : 'a criar'} ${pend}`);
if (erro) process.exit(1);
