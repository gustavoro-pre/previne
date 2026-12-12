// CONTA IA — SEM VÍNCULO: lê o plano que o robô da tela gravou (config_priv/contaia_plano) e analisa pela API oficial (ca-sv.mjs).
// Roda na fila "conta-azul" (a mesma da rotina financeira), porque cada renovação troca a chave da API.
// MODO=olhar: só grava a análise em config_priv/contaia_sv. MODO=propor_sv: também manda o lote para o OK no portal (fin_aprov/contaia_sv_<data>).
import admin from 'firebase-admin'; import crypto from 'crypto'; import { analisarSemVinculo } from './ca-sv.mjs';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore(), MODO = (process.env.MODO || 'olhar').trim().toLowerCase(), agora = new Date().toISOString();
const plano = (await db.doc('config_priv/contaia_plano').get()).data() || {}, est = (await db.doc('config_priv/contaia_estado').get()).data() || {};
if (Date.now() - Date.parse(plano.geradoEm || 0) > 3 * 3600e3) { console.log('plano da caixa com mais de 3 h: rode antes o robô da tela'); process.exit(0); }
const sv = await analisarSemVinculo(db, plano.itens || [], est.feitos || {}).catch(e => { console.log('[sem vínculo] erro:', String(e.message || e).slice(0, 120)); return null; });
if (sv) await db.doc('config_priv/contaia_sv').set({ geradoEm: agora, ...sv });
if (sv && MODO === 'propor_sv' && sv.itens.length) {
  const R = x => `${x.data ? x.data.split('-').reverse().join('/') : ''} · ${x.tipo || '?'} · ${x.fornecedor || '?'}${x.nf ? ' · NF ' + x.nf : ''} · ${x.valor == null ? 'sem valor' : 'R$ ' + x.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;
  const G = (t, a, f) => a.length ? [t + ` (${a.length}):`, ...a.map(x => '• ' + R(x) + (f ? ' → ' + f(x) : ''))] : [];
  const P = k => sv.itens.filter(x => x.proposta === k);
  const det = [...G('ANEXAR ao lançamento que já existe (mesmo fornecedor e valor)', P('anexar'), x => x.lancamento),
    ...G('CRIAR DESPESA', P('criar'), x => `${x.categoria} · conta ${x.contaNome} · venc. ${x.vencimento.split('-').reverse().join('/')}`),
    ...G('PARA VOCÊ DECIDIR (o robô não mexe)', P('decidir'), x => x.motivo + (x.lancamento ? ' [' + x.lancamento + ']' : ''))].join('\n');
  const ids = [...P('anexar'), ...P('criar')].map(x => x.extractionId), h = crypto.createHash('sha1').update(det).digest('hex').slice(0, 16);
  const lsv = (await db.collection('fin_aprov').where('origem', '==', 'robô ca-contaia sv').get()).docs.map(d => ({ id: d.id, ...d.data() })), pend = lsv.find(l => l.status === 'pendente');
  if (pend?.hash === h) console.log('[sem vínculo] proposta pendente já está igual');
  else {
    const id = pend?.id || 'contaia_sv_' + agora.slice(0, 10);
    await db.doc('fin_aprov/' + id).set({ dia: agora.slice(0, 10), criadoEm: agora, titulo: `CONTA IA: ${P('anexar').length} para anexar e ${P('criar').length} despesa(s) a criar (documentos sem vínculo)`, det, fornecedor: 'Vários',
      valor: [...P('anexar'), ...P('criar')].reduce((s, x) => s + (x.valor || 0), 0), venc: '', categoria: '', motivo: 'Lote (várias ações de uma vez) precisa do seu OK.',
      acao: 'Com o seu OK o robô anexa cada documento ao lançamento indicado ou cria a despesa (fornecedor, categoria e conta indicados) e anexa o documento a ela. Os "para decidir" ficam na caixa. Não paga nada.',
      status: 'pendente', hash: h, ids, propostas: Object.fromEntries([...P('anexar'), ...P('criar')].map(x => [x.extractionId, x])), origem: 'robô ca-contaia sv' });
    console.log('[sem vínculo] proposta gravada em fin_aprov/' + id + ':', ids.length, 'itens com ação');
  }
}

