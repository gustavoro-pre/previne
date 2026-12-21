// NOTAS DE COMPRA — antes de gerar: confere duplicidade e escolhe categoria/conta pelo histórico do fornecedor (API oficial, só leitura).
// Lê config_priv/nfe_gerar_plano (gravado pelo robô da tela) e grava config_priv/nfe_gerar_dup. Roda na fila "conta-azul" (a chave da API muda a cada renovação).
// Log: só contagens (repositório público).
import admin from 'firebase-admin'; import { caToken, caGet } from './ca.mjs'; import { contasAPagar, mesmoNome } from './ca-sv.mjs';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore();
const plano = (await db.doc('config_priv/nfe_gerar_plano').get()).data() || {};
if (Date.now() - Date.parse(plano.geradoEm || 0) > 3 * 3600e3) { console.log('plano das notas com mais de 3 h: rode antes o robô da tela'); process.exit(0); }
const sem = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
const somaDias = (d, n) => new Date(Date.parse(d + 'T12:00:00') + n * 864e5).toISOString().slice(0, 10);
const dif = (a, b) => Math.abs(Date.parse(a + 'T12:00:00') - Date.parse(b + 'T12:00:00')) / 864e5;
const dia = v => { const t = typeof v === 'number' ? v : Date.parse(v); return isNaN(t) ? null : new Date(t).toISOString().slice(0, 10); };
const hoje = new Date().toISOString().slice(0, 10);
const tk = await caToken(db);
const hDe = somaDias(hoje, -364);
const todas = [...await contasAPagar(tk, hDe, hoje, console.log), ...await contasAPagar(tk, somaDias(hoje, 1), somaDias(hoje, 180), console.log)];
console.log('contas a pagar lidas (12 meses + 6 à frente):', todas.length);
const moda = a => { const c = {}; for (const x of a) if (x) c[x] = (c[x] || 0) + 1; return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0] || null; };
const detalhe = {}; const contaDe = async ids => { const r = []; for (const id of ids.slice(0, 5)) { if (!(id in detalhe)) { const d = await caGet(tk, '/v1/financeiro/eventos-financeiros/parcelas/' + id); detalhe[id] = d.status === 200 ? d.j : null; await new Promise(r => setTimeout(r, 250)); } const cf = detalhe[id]?.conta_financeira; if (cf?.id && cf.ativo !== false) r.push(cf.id + '|' + cf.nome); } return moda(r); };
const COMB = x => (x.cfops || []).some(c => /^[56]65[0-9]/.test(c)) || /POSTO|COMBUST/.test(sem(x.fornecedor));
const postos = todas.filter(c => /POSTO/.test(sem(c.fornecedor?.nome)) && /COMBUST/.test(sem(c.categorias?.[0]?.nome)));
// Notas aprovadas pelo Gustavo no portal (fin_aprov, status aprovado, título "NF-e série-número"): categoria do item (código) ou, sem código, pelo nome na ação.
const CATNOME = [[/UNIFORME|EPI|EQUIP.*SEGURAN/, '3.2.2.04.025'], [/COMBUST/, '3.2.2.04.019'], [/MAT[EÉ]RIA-?PRIMA/, '3.1.1.01.001'], [/USO E CONSUMO/, '3.2.2.04.016'], [/LANCHE|REFEI/, '3.2.2.04.018'], [/VE[IÍ]CULO/, '3.2.2.04.021'], [/PEQUENO VALOR/, '3.2.2.04.022'], [/COPA|COZINHA/, '3.2.2.04.024']];
const aprovCat = {};
for (const d of (await db.collection('fin_aprov').where('status', '==', 'aprovado').get()).docs) {
  const a = d.data(), m = /NF-?e\s+(\d+)-(\d+)/i.exec(a.titulo || ''); if (!m) continue;
  let cod = /\d\.\d\.\d\.\d{2}\.\d{3}/.exec((a.catGerar || '') + ' ' + (a.nota || '') + ' ' + (a.categoria || ''))?.[0];
  if (!cod) { const t = sem(a.nota || '') + ' ' + sem(a.acao || ''); cod = CATNOME.find(([rx]) => rx.test(t))?.[1]; }
  if (cod) aprovCat[(+m[1]) + '-' + (+m[2])] = cod;
}
console.log('notas com categoria aprovada no portal:', Object.keys(aprovCat).length);
const out = {}; let ok = 0;
for (const x of (plano.pendentes || [])) {
  const r = { numero: x.numero, serie: x.serie, valor: x.valor, emissao: dia(x.emissao) };
  if (!x.ehCompra) { out[x.invoiceId] = { ...r, ok: false, motivo: 'não é compra (natureza ' + (x.natOp || '?') + ', CFOP ' + (x.cfops || []).join('/') + ')' }; continue; }
  const em = r.emissao || hoje, v = +x.valor || 0, n = String(x.numero || '').replace(/^0+/, '');
  const perto = todas.filter(c => c.data_vencimento && dif(c.data_vencimento, em) <= 60);
  const rxN = n ? new RegExp('NF-?e?\\s*0*' + n + '(\\D|$)', 'i') : null;
  const dupNF = rxN ? todas.filter(c => rxN.test(c.descricao || '') && (mesmoNome(x.fornecedor, c.fornecedor?.nome) || /compra de produto/i.test(c.descricao || ''))) : [];
  const dupV = perto.filter(c => Math.abs((+c.total || 0) - v) < 0.011 && (mesmoNome(x.fornecedor, c.fornecedor?.nome) || /C6|DIVERSOS|EXTRATO/.test(sem(c.descricao + ' ' + c.fornecedor?.nome))));
  if (dupNF.length) { out[x.invoiceId] = { ...r, ok: false, motivo: 'já lançada: ' + dupNF[0].descricao + ' · venc. ' + dupNF[0].data_vencimento }; continue; }
  if (dupV.length) { out[x.invoiceId] = { ...r, ok: false, motivo: 'possível duplicidade: ' + dupV.map(c => `${c.descricao} · ${c.fornecedor?.nome || ''} · venc. ${c.data_vencimento} · R$ ${c.total}`).slice(0, 2).join(' | ') }; continue; }
  const hist = todas.filter(c => mesmoNome(x.fornecedor, c.fornecedor?.nome));
  let cat = moda(hist.filter(c => c.categorias?.length === 1 && !/IDENTIFICAR/.test(sem(c.categorias[0].nome))).map(c => c.categorias[0].id + '|' + c.categorias[0].nome)), origem = 'histórico do fornecedor';
  let conta = await contaDe(hist.slice().sort((a, b) => (b.data_vencimento || '').localeCompare(a.data_vencimento || '')).map(c => c.id));
  if (COMB(x)) { const cc = moda(postos.map(c => c.categorias[0].id + '|' + c.categorias[0].nome)); if (!cat || !/COMBUST/.test(sem(cat))) { cat = cc; origem = 'combustível (outros postos)'; } if (!conta) conta = await contaDe(postos.slice().sort((a, b) => (b.data_vencimento || '').localeCompare(a.data_vencimento || '')).map(c => c.id)); }
  if (!cat && aprovCat[(+x.serie || 0) + '-' + n]) { cat = '|' + aprovCat[(+x.serie || 0) + '-' + n]; origem = 'categoria aprovada pelo Gustavo no portal'; }
  if (!cat) { out[x.invoiceId] = { ...r, ok: false, motivo: 'fornecedor sem histórico de categoria' }; continue; }
  const [catId, catNome] = cat.split('|'), [contaId, contaNome] = (conta || '|').split('|'); // a tela da compra não pede conta: só informativo
  out[x.invoiceId] = { ...r, ok: true, categoriaId: catId, categoria: catNome, contaId, conta: contaNome, origem }; ok++;
}
await db.doc('config_priv/nfe_gerar_dup').set({ geradoEm: new Date().toISOString(), notas: out });
const L = Object.values(out); console.log('notas:', L.length, '| podem gerar:', ok, '| fora:', L.length - ok, '| motivos:', JSON.stringify(L.filter(x => !x.ok).reduce((m, x) => (m[x.motivo.split(':')[0].split(' (')[0]] = (m[x.motivo.split(':')[0].split(' (')[0]] || 0) + 1, m), {})));
