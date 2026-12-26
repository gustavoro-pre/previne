// Contabilidade, passo 1: lista as parcelas a pagar do mês pela API oficial (só leitura) e guarda em config_priv/contab_parcelas (só a conta de serviço lê).
// Repositório público: o log só mostra contagens.
import admin from 'firebase-admin'; import { caToken } from './ca.mjs'; import { contasAPagar } from './ca-sv.mjs';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore(), MES = (process.env.MES || '').trim(); if (!/^\d{4}-\d{2}$/.test(MES)) throw new Error('MES inválido');
const soma = (m, n) => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const L = await contasAPagar(await caToken(db), MES + '-01', new Date(Date.parse(soma(MES, 3) + '-01T12:00:00Z') - 864e5).toISOString().slice(0, 10), (...a) => console.log(...a));
const itens = L.filter(x => (x.data_competencia || '').startsWith(MES) || (x.data_vencimento || '').startsWith(MES))
  .map(x => ({ id: x.id, desc: x.descricao || '', forn: x.fornecedor?.nome || '', cat: (x.categorias || []).map(c => c.nome).join(' | '), valor: x.total ?? null, comp: x.data_competencia || '', venc: x.data_vencimento || '' }));
await db.doc('config_priv/contab_parcelas').set({ mes: MES, em: new Date().toISOString(), itens });
console.log('parcelas do mês:', itens.length);
