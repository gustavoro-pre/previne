import admin from 'firebase-admin'; import { caToken, caGet } from './ca.mjs';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const tk = await caToken(admin.firestore());
const tipo = v => Array.isArray(v) ? 'lista' : v === null ? 'nulo' : typeof v;
const forma = (o, d = 0) => Object.entries(o || {}).map(([k, v]) => d < 1 && v && typeof v === 'object' && !Array.isArray(v) ? `${k}{${forma(v, d + 1)}}` : `${k}:${tipo(v)}`).join(', ');
const hoje = new Date().toISOString().slice(0, 10), ate = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10), de = new Date(Date.now() - 400 * 86400000).toISOString().slice(0, 10);
const q = (p) => `/v1/financeiro/eventos-financeiros/contas-a-pagar/buscar?pagina=1&tamanho_pagina=10&${p}`;
for (const [rot, p] of [['por vencimento', `data_vencimento_de=${hoje}&data_vencimento_ate=${ate}`], ['vencidas', `data_vencimento_de=${de}&data_vencimento_ate=${hoje}&status=ATRASADO`], ['abertas', `data_vencimento_de=${de}&data_vencimento_ate=${ate}&status=EM_ABERTO`]]) {
  const r = await caGet(tk, q(p)); const L = r.j.itens || r.j.items || []; console.log(rot, '| status', r.status, '| itens', L.length, '| total', r.j.itens_totais ?? '-', '| chaves do envelope:', Object.keys(r.j).join(','));
  if (L[0]) console.log('  forma do item:', forma(L[0]).slice(0, 900)); else console.log('  resposta:', JSON.stringify(r.j).slice(0, 300)); }
const c = await caGet(tk, '/v1/conta-financeira?pagina=1&tamanho_pagina=20'); const LC = c.j.itens || []; console.log('contas financeiras:', LC.length, '| forma:', forma(LC[0] || {}));
const cat = await caGet(tk, '/v1/categorias?pagina=1&tamanho_pagina=5'); console.log('categorias: status', cat.status, '| forma:', forma((cat.j.itens || [])[0] || cat.j).slice(0, 300));
