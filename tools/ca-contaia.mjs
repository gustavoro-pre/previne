// Conta Azul › Importações (CONTA IA): o robô entra sozinho (ca-login.mjs), lê os documentos e monta o lote pelas regras da rotina (Passo 1b).
// MODO=olhar     só lê: grava o plano em config_priv/contaia_plano (só a conta de serviço lê) e mostra contagens no log.
// MODO=propor    igual + cria/atualiza fin_aprov/contaia_lote (aba Aprovações do Financeiro) para o Gustavo dar o OK.
// MODO=executar  só se fin_aprov/contaia_lote estiver 'aprovado' e o plano for o mesmo aprovado: anexa ao lançamento os documentos
//                que o Conta IA já ligou (hasLink) e marca como resolvidos. Não cria despesa, não exclui nada. Estado em config_priv/contaia_estado (retoma sem duplicar).
// Repositório público: o log só mostra contagens e endereços de API (sem nomes nem valores).
import admin from 'firebase-admin'; import crypto from 'crypto'; import { caEntrar } from './ca-login.mjs';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore(), MODO = (process.env.MODO || 'olhar').trim(), LIMITE = +process.env.LIMITE || 100;
const SVC = 'https://services.contaazul.com/conta-ai-inbox/v1', TELA = 'https://pro.contaazul.com/#/ca/conta-ia/captura';
const conta = (a, f) => a.reduce((o, x) => { const k = f(x); o[k] = (o[k] || 0) + 1; return o; }, {});
const molde = u => { try { const x = new URL(u); return x.hostname.replace('.contaazul.com', '') + x.pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id').replace(/\/\d{3,}/g, '/:n'); } catch { return '?'; } };

const ca = await caEntrar();
const vistos = new Set(), scripts = [];
ca.p.on('response', async r => { const u = r.url(); if (/conta-ai|conta-ia/i.test(u) && /services\./.test(u)) vistos.add(r.request().method() + ' ' + molde(u)); if (/javascript/.test(r.headers()['content-type'] || '') || r.request().resourceType() === 'script') scripts.push(r); });
await ca.p.waitForTimeout(4000);
await ca.p.getByText(/^\s*Importações/).first().click({ timeout: 15000 }).catch(e => console.log('menu Importações: não achei'));
await ca.p.waitForLoadState('networkidle').catch(() => {}); await ca.p.waitForTimeout(6000);
if (!/conta-ia/.test(await ca.p.evaluate(() => location.hash))) { await ca.p.evaluate(u => { location.href = u; }, TELA); await ca.p.waitForTimeout(8000); }
console.log('tela:', ca.onde(), '| hash:', (await ca.p.evaluate(() => location.hash)).replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id'));

// 1) Documentos
const r = await ca.api('GET', SVC + '/documents/inbox/entry');
console.log('lista de documentos: status', r.status, r.t ? '| ' + r.t.slice(0, 120).replace(/[\w.-]+@[\w.-]+/g, '…') : '');
const docs = Array.isArray(r.j) ? r.j : (r.j?.items || r.j?.content || r.j?.data || []);
if (r.status !== 200) { console.log('chamadas que a tela fez:', [...vistos].join(' | ') || 'nenhuma'); await ca.fechar(); process.exit(1); }

// 2) Plano pelas regras (Passo 1b da rotina, decisão do Gustavo 04/12/2026)
const itens = [], chaves = new Map();
for (const d of docs) for (const s of (d.statements || [])) {
  const it = { docId: d.id, extractionId: s.extractionId, titulo: d.title || '', enviadoPor: d.documentSenderName || '', criadoEm: d.createdAt || null,
    tipo: s.documentType || '', fornecedor: s.beneficiaryName || '', valor: s.value ?? null, categoria: s.categoryName || '',
    hasLink: !!s.hasLink, installmentId: s.installmentId || null, eventId: s.eventId || null, pago: !!s.isAcquitted };
  if (s.isRemoved) it.acao = 'removido';
  else if (s.isResolved) it.acao = 'ja_resolvido';
  else if (s.hasLink && (s.installmentId || s.eventId)) { const k = [it.fornecedor.toUpperCase(), it.valor, s.installmentId || s.eventId].join('|'); if (chaves.has(k)) { it.acao = 'duplicado'; it.duplicadoDe = chaves.get(k); } else { chaves.set(k, s.extractionId); it.acao = 'anexar'; } }
  else if (/nf-?e\b|nfe|product|produto|danfe/i.test(it.tipo) && !/nfs|servi/i.test(it.tipo)) it.acao = 'nfe_pelo_gerar';
  else it.acao = 'avaliar';
  itens.push(it);
}
const ativos = itens.filter(x => !['removido', 'ja_resolvido'].includes(x.acao));
const hash = crypto.createHash('sha1').update(JSON.stringify(ativos.map(x => [x.extractionId, x.acao, x.installmentId, x.valor]))).digest('hex').slice(0, 16);
console.log('documentos:', docs.length, '| extrações:', itens.length, '| pendentes:', ativos.length, '| plano', hash);
console.log('por ação:', JSON.stringify(conta(itens, x => x.acao)));
console.log('por tipo (pendentes):', JSON.stringify(conta(ativos, x => x.tipo || '?')));
console.log('com vínculo (hasLink) nos pendentes:', ativos.filter(x => x.hasLink).length, '| já pagos:', ativos.filter(x => x.pago).length);

// 3a) Abre 1 documento já ligado ao lançamento (só abre, não clica em ação) para a tela carregar o código das ações
const amostra = ativos.find(x => x.acao === 'anexar');
if (amostra) {
  const det = await ca.api('GET', `${SVC}/documents/${amostra.docId}/financial/statements/${amostra.extractionId}`);
  const chaves = o => o && typeof o === 'object' ? Object.keys(o).map(k => k + (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? '{' + Object.keys(o[k]).join(',') + '}' : '')).join(',') : '';
  console.log('detalhe da extração: status', det.status, '| campos:', chaves(det.j));
  const lin = ca.p.getByText(amostra.titulo || amostra.fornecedor || '§', { exact: false }).first();
  if (amostra.titulo && await lin.count()) { await lin.click().catch(() => {}); await ca.p.waitForLoadState('networkidle').catch(() => {}); await ca.p.waitForTimeout(5000); console.log('abriu o documento:', (await ca.p.evaluate(() => location.hash)).replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id').replace(/\d{4,}/g, ':n')); }
  else console.log('não achei o documento na tela para abrir');
  const bts = await ca.p.locator('button, [role=button], [role=menuitem]').allInnerTexts().catch(() => []);
  console.log('botões visíveis:', [...new Set(bts.map(x => x.trim().replace(/\s+/g, ' ')).filter(x => x && x.length < 40 && !/\d{2}/.test(x)))].join(' | '));
}
// 3) Descoberta: endereços da API da CONTA IA no código da tela (para anexar/transformar pela API em vez de clicar)
const ends = new Set();
for (const s of scripts) { const t = await s.text().catch(() => ''); for (const m of t.matchAll(/["'`]([^"'`\s]{0,80}(?:conta-ai|documents\/|extractions?\b|statements\/|\/inbox|attach|\/link)[^"'`\s]{0,120})["'`]/g)) if (m[1].length < 200) ends.add(m[1]); }
console.log('chamadas que a tela fez:', [...vistos].join(' | ') || 'nenhuma');
console.log('endereços no código da tela (' + ends.size + '):'); [...ends].filter(e => /conta-ai|extraction|statement|inbox|attach|link/i.test(e) && !/^https?:\/\/(?!services)/.test(e)).slice(0, 80).forEach(e => console.log('  ', e));
console.log('arquivos de código lidos:', scripts.length);
if (MODO === 'olhar') { // trechos do código da tela em volta das chamadas de anexar/resolver (código, não dados)
  const vis = new Set();
  const urls = await ca.p.evaluate(() => [...new Set(performance.getEntriesByType('resource').map(e => e.name).concat([...document.scripts].map(s => s.src)).filter(u => /\.m?js(\?|$)/.test(u) && /contaazul/.test(u)))]);
  console.log('arquivos .js carregados na página:', urls.length);
  const fontes = []; for (const u of urls) { if (/zdassets|master-data/.test(u) || !/index-|InboxView/.test(u)) continue; const t = await ca.p.evaluate(async u => { try { return await (await fetch(u)).text(); } catch { return ''; } }, u); fontes.push({ url: () => u, text: async () => t }); }
  for (const s of fontes) { const t = await s.text().catch(() => ''); for (const [k, a, d] of [['function sxe(', 100, 500], ['getInstallment:', 300, 300], ['updateInstallment:', 300, 300], ['INSTALLMENT:{', 300, 300], ['FISCAL_DOCUMENT:{', 200, 400], ['onAttachSuccess(){', 50, 400]]) { let i = -1, n = 0; while ((i = t.indexOf(k, i + 1)) >= 0 && n++ < 3) { const tr = t.slice(Math.max(0, i - a), i + d).replace(/\s+/g, ' '); const h = k + tr.slice(200, 320); if (vis.has(h)) continue; vis.add(h); console.log('### ' + k + ' @ ' + molde(s.url()) + '\n' + tr); } } }
}

const agora = new Date().toISOString();
await db.doc('config_priv/contaia_plano').set({ geradoEm: agora, hash, contagens: conta(itens, x => x.acao), itens });
await db.doc('config_priv/contaia_endpoints').set({ em: agora, vistos: [...vistos], codigo: [...ends].slice(0, 300) });
console.log('plano gravado (config_priv/contaia_plano)');

// 4) Proposta para o OK do Gustavo (aba Aprovações do Financeiro)
const brl = v => v == null ? 'sem valor' : 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
const dt = v => { try { return new Date(v).toISOString().slice(0, 10).split('-').reverse().join('/'); } catch { return ''; } };
if (MODO === 'propor') {
  const ref = db.doc('fin_aprov/contaia_lote'), ex = (await ref.get()).data();
  if (ex && ex.status !== 'pendente' && ex.hash === hash) console.log('lote igual ao já decidido (' + ex.status + '): nada alterado');
  else {
    const A = ativos.filter(x => x.acao === 'anexar'), L = (t, a) => a.length ? [t + ` (${a.length}):`, ...a.map(x => `• ${dt(x.criadoEm)} · ${x.tipo || '?'} · ${x.fornecedor || x.titulo || '?'} · ${brl(x.valor)}${x.categoria ? ' · ' + x.categoria : ''}`)] : [];
    const det = [...L('ANEXAR ao lançamento que o Conta IA já encontrou', A), ...L('DUPLICADOS (não anexar, não excluir)', ativos.filter(x => x.acao === 'duplicado')),
      ...L('NF-e de produto (entra pelo "Gerar" das notas de compra; nada a fazer aqui)', ativos.filter(x => x.acao === 'nfe_pelo_gerar')),
      ...L('SEM VÍNCULO: ficam para decidir (transformar em despesa ou anexar ao "Pago C6")', ativos.filter(x => x.acao === 'avaliar'))].join('\n');
    await ref.set({ dia: agora.slice(0, 10), criadoEm: agora, titulo: `Lote da CONTA IA (Importações): anexar ${A.length} documento(s)`, det, fornecedor: 'Vários',
      valor: A.reduce((s, x) => s + (+x.valor || 0), 0), venc: '', categoria: '', motivo: 'Lote (várias ações de uma vez) precisa do seu OK.',
      acao: `O robô anexa os ${A.length} documentos ao lançamento já existente e marca como resolvidos. Não cria despesa nova e não exclui nada. Os demais ficam listados para decidir.`,
      status: 'pendente', hash, ids: A.map(x => x.extractionId), origem: 'robô ca-contaia' });
    console.log('proposta gravada em fin_aprov/contaia_lote (aguarda o OK no portal):', A.length, 'para anexar');
  }
}

// 5) Execução (só com o OK e com o mesmo plano)
if (MODO === 'executar') {
  const ap = (await db.doc('fin_aprov/contaia_lote').get()).data();
  if (!ap || ap.status !== 'aprovado') { console.log('lote sem OK no portal (status: ' + (ap?.status || 'inexistente') + '): nada executado'); await ca.fechar(); process.exit(0); }
  if (ap.hash !== hash) console.log('atenção: a lista mudou desde a aprovação; só executo os itens que já estavam no lote aprovado');
  const estRef = db.doc('config_priv/contaia_estado'), est = (await estRef.get()).data() || { feitos: {} };
  const aprovados = new Set(ap.ids || []);
  const fila = ativos.filter(x => x.acao === 'anexar' && !est.feitos[x.extractionId] && aprovados.has(x.extractionId)).slice(0, LIMITE);
  let ok = 0, erro = 0;
  for (const it of fila) {
    if (!(await ca.vivo())) { if (!(await ca.reentrar())) { console.log('sessão caiu e o relogin falhou: parei'); break; } }
    const res = await anexar(it);
    if (res.ok) { ok++; est.feitos[it.extractionId] = { em: new Date().toISOString(), como: res.como }; await estRef.set(est); }
    else { erro++; console.log('falhou 1 item:', res.etapa); if (erro >= 3) { console.log('3 falhas: parei para não insistir'); break; } }
  }
  const resto = ativos.filter(x => x.acao === 'anexar' && !est.feitos[x.extractionId]).length;
  console.log('anexados nesta rodada:', ok, '| falhas:', erro, '| faltam:', resto);
  await db.doc('fin_aprov/contaia_lote').update({ executadoEm: new Date().toISOString(), resultado: `Anexados ${Object.keys(est.feitos).length}; faltam ${resto}.`, ...(resto === 0 ? { status: 'feito' } : {}) });
}
await ca.fechar();

// Anexar: pela API que a própria tela usa (descoberta no passo 3). Sem endereço confirmado, não faz nada.
async function anexar(it) {
  const E = process.env.CA_ANEXAR || ''; // ex.: "PUT /documents/{doc}/extractions/{ext}/link" — preenchido depois da descoberta
  if (!E) return { ok: false, etapa: 'endereço de anexar ainda não confirmado' };
  const [m, path] = E.split(' '); const url = SVC + path.replace('{doc}', it.docId).replace('{ext}', it.extractionId).replace('{inst}', it.installmentId || '').replace('{evt}', it.eventId || '');
  const r1 = await ca.api(m, url, { installmentId: it.installmentId, eventId: it.eventId });
  if (r1.status >= 300) return { ok: false, etapa: 'anexar ' + r1.status };
  const r2 = await ca.api('PATCH', `${SVC}/documents/${it.docId}/extractions/${it.extractionId}/resolved`);
  return { ok: r2.status < 300, etapa: 'resolver ' + r2.status, como: 'api' };
}
