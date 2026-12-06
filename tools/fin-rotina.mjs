// Rotina financeira diária (passos 5 e 6): lê contas a pagar no Conta Azul e grava o resumo em fin_resumo/{data}. Só leitura no Conta Azul. MODO=teste não grava.
import admin from 'firebase-admin'; import { caToken, caGet } from './ca.mjs';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore(), teste = (process.env.MODO || 'teste') !== 'gravar';
const tk = await caToken(db);
const dia = d => new Date(d).toISOString().slice(0, 10), hoje = dia(Date.now() - 3 * 3600e3), add = n => dia(new Date(hoje + 'T12:00:00Z').getTime() + n * 86400000);
async function buscar(de, ate) { let out = [], p = 1; for (;;) { const r = await caGet(tk, `/v1/financeiro/eventos-financeiros/contas-a-pagar/buscar?pagina=${p}&tamanho_pagina=100&data_vencimento_de=${de}&data_vencimento_ate=${ate}`); if (r.status !== 200) throw new Error('busca ' + r.status + ' ' + JSON.stringify(r.j).slice(0, 150)); const L = r.j.itens || []; out = out.concat(L); if (out.length >= (r.j.itens_totais || 0) || !L.length) break; p++; } return out; }
const lista = await buscar(add(-90), add(7));
const st = {}; lista.forEach(x => st[x.status] = (st[x.status] || 0) + 1); console.log('parcelas', lista.length, 'status:', JSON.stringify(st));
const abertas = lista.filter(x => (x.nao_pago || 0) > 0);
const it = x => ({ id: x.id, desc: x.descricao || '', fornecedor: x.fornecedor?.nome || '', venc: x.data_vencimento, valor: x.nao_pago ?? x.total });
const vencHoje = abertas.filter(x => x.data_vencimento === hoje).map(it), vencidos = abertas.filter(x => x.data_vencimento < hoje).map(it), prox7 = abertas.filter(x => x.data_vencimento > hoje).map(it);
const alertas = []; const d = new Date(hoje + 'T12:00:00Z'), dm = d.getUTCDate();
[[20, 'ISS'], [20, 'DCTFWeb/FGTS'], [25, 'PIS/COFINS'], [5, 'Olfir'], [4, 'Amil']].forEach(([n, nome]) => { const alvo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + (dm > n ? 1 : 0), n, 12)); const falta = Math.round((alvo - d) / 86400000); if (falta >= 0 && falta <= 5 && !abertas.concat(lista).some(x => new RegExp(nome.split('/')[0], 'i').test(x.descricao || '') && x.data_vencimento >= add(-3))) alertas.push(`${nome} vence dia ${n} (em ${falta} dia(s)) e não há guia lançada no Conta Azul`); });
const soma = a => a.reduce((s, x) => s + (x.valor || 0), 0);
const resumo = { data: hoje, obs: `Robô (GitHub). Hoje ${vencHoje.length} (R$ ${soma(vencHoje).toFixed(2)}), próximos 7 dias ${prox7.length} (R$ ${soma(prox7).toFixed(2)}), vencidas ${vencidos.length} (R$ ${soma(vencidos).toFixed(2)}). NF-e, e-mail nf@ e Drive ainda não rodam no robô.`, feito: ['Contas a pagar lidas no Conta Azul (robô)'], lancados: [], vencHoje, prox7, vencidos, alertas };
console.log(resumo.obs, '| alertas', alertas.length);
import crypto from 'crypto';
const hash = crypto.createHash('sha1').update(JSON.stringify({ ...resumo, obs: '' })).digest('hex');
if (!teste) { const ref = db.doc('fin_resumo/' + hoje), ex = await ref.get();
  if (ex.exists && ex.data().hash === hash) console.log('sem mudança, nada gravado');
  else { const base = ex.exists ? { vencHoje: resumo.vencHoje, prox7: resumo.prox7, vencidos: resumo.vencidos, alertas: resumo.alertas, data: hoje } : resumo; await ref.set({ ...base, hash, atualizadoEm: new Date().toISOString(), _upd: Date.now(), ...(ex.exists ? {} : { criadoEm: new Date().toISOString(), criadoPor: 'robô', pushEnviado: false }) }, { merge: true }); console.log(ex.exists ? 'resumo atualizado' : 'resumo criado (avisa 1x)'); } }
