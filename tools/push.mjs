// Envia notificações de "de acordo" pendente para o celular de quem precisa aprovar.
// Roda no GitHub Actions; a chave da conta de serviço fica no segredo FIREBASE_SA (nunca no código).
import admin from 'firebase-admin';

const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const norm = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
const chave = n => norm(n).replace(/[^a-z0-9]+/g, '_');

// certificados recentes (últimos 180 dias) para ler pouco do Firestore
const desde = new Date(Date.now() - 180 * 864e5).toISOString().slice(0, 10);
const snap = await db.collection('treinamentos').where('termino', '>=', desde).get();
const pend = {}; // chave do aprovador -> { nome, ids: [] }
snap.forEach(d => {
  const r = d.data(); const vistos = new Set();
  if ((r.origem === 'ead' || r.assinPortal) && !(r.assinAluno && r.assinAluno.img)) return; // participante ainda não terminou / não assinou
  [r.instrutor, r.rt, r.tst].forEach(n => {
    const k = chave(n); if (!k || vistos.has(k)) return; vistos.add(k);
    if ((r.aprov || {})[k]) return;
    (pend[k] = pend[k] || { nome: n, ids: [] }).ids.push(d.id);
  });
});

const estRef = db.doc('push_estado/aprov'); const est = (await estRef.get()).data() || {};
const toks = (await db.collection('push_tokens').get()).docs.map(d => Object.assign({ id: d.id }, d.data()));
const novoEst = {};
for (const [k, p] of Object.entries(pend)) {
  novoEst[k] = p.ids;
  const ja = new Set(est[k] || []); const novos = p.ids.filter(id => !ja.has(id));
  if (!novos.length) continue;
  const alvo = toks.filter(t => chave(t.nome) === k);
  console.log(`${p.nome}: ${novos.length} novo(s), ${p.ids.length} no total, ${alvo.length} aparelho(s)`);
  for (const t of alvo) {
    try {
      await admin.messaging().send({ token: t.token, webpush: { headers: { Urgency: 'high', TTL: '86400' }, data: {
        title: 'De acordo pendente',
        body: `${novos.length === 1 ? '1 novo certificado aguarda' : novos.length + ' novos certificados aguardam'} o seu de acordo (${p.ids.length} no total).`,
        url: '/treinamentos/#aprov', tag: 'aprov' } } });
    } catch (e) {
      const c = e.errorInfo && e.errorInfo.code || e.code || '';
      console.log('falha no envio:', c);
      if (/registration-token-not-registered|invalid-argument|invalid-registration-token/.test(c)) await db.doc('push_tokens/' + t.id).delete();
    }
  }
}
await estRef.set(novoEst);

// pedidos de EPI ou ferramenta fora do previsto (sem decisão): vão para Administrador e Gerente
const desdeIso = new Date(Date.now() - 60 * 864e5).toISOString();
const sols = (await db.collection('autorizacoes').where('em', '>=', desdeIso).get()).docs;
const decs = sols.length ? await db.getAll(...sols.map(d => db.doc('decisoes/' + d.id))) : [];
const decididas = new Set(decs.filter(d => d.exists).map(d => d.id));
const pendAut = sols.filter(d => !decididas.has(d.id));
const estAutRef = db.doc('push_estado/aut'); const estAut = new Set(((await estAutRef.get()).data() || {}).ids || []);
const novosAut = pendAut.filter(d => !estAut.has(d.id));
if (novosAut.length) {
  const usr = (await db.collection('usuarios').get()).docs.filter(d => ['admin', 'gerente'].includes(d.data().papel) && d.data().ativo !== false).map(d => d.id);
  const alvo = toks.filter(t => usr.includes(t.uid));
  const um = novosAut[0].data(); const item = um.kind === 'ferramenta' ? 'ferramenta ' + (um.tipoFerr || '') : 'EPI ' + (um.epiNome || '');
  const body = novosAut.length === 1 ? `${um.funcionarioNome || 'Funcionário'} (${um.funcao || 'sem função'}) precisa de ${item.trim()}${um.excecao ? ', fora da lista da função' : ''}.` : `${novosAut.length} novos pedidos de EPI ou ferramenta aguardam a sua autorização.`;
  console.log(`autorizações: ${novosAut.length} nova(s), ${alvo.length} aparelho(s)`);
  for (const t of alvo) {
    try { await admin.messaging().send({ token: t.token, webpush: { headers: { Urgency: 'high', TTL: '86400' }, data: { title: 'Autorização pendente', body, url: '/ferramentas/#painel', tag: 'aut' } } }); }
    catch (e) { const c = e.errorInfo && e.errorInfo.code || e.code || ''; console.log('falha no envio:', c); if (/registration-token-not-registered|invalid-argument|invalid-registration-token/.test(c)) await db.doc('push_tokens/' + t.id).delete().catch(() => {}); }
  }
}
await estAutRef.set({ ids: pendAut.map(d => d.id) });
// documentos (novos ou novas revisões) aguardando aprovação: vai para o aprovador indicado
const docsP = (await db.collection('docs').where('pend.aprovador', '>', '').get()).docs.filter(d => { const p = d.data().pend; return p && !p.recusa && p.aprovador; }); // só os pendentes (antes lia todos a cada 5 min)
const estDocRef = db.doc('push_estado/docs'); const estDoc = new Set(((await estDocRef.get()).data() || {}).ids || []);
for (const d of docsP) {
  const p = d.data().pend, kid = d.id + ':' + p.rev + ':' + p.em; if (estDoc.has(kid)) continue;
  const alvo = toks.filter(t => chave(t.nome) === chave(p.aprovador));
  for (const t of alvo) { try { await admin.messaging().send({ token: t.token, webpush: { headers: { Urgency: 'high', TTL: '86400' }, data: { title: 'Documento para aprovar', body: `${d.data().codigo} ${d.data().titulo || ''} (Rev. ${String(+p.rev || 0).padStart(2, '0')}) enviado por ${p.por}.`, url: '/documentos/#aprov', tag: 'doc' } } }); } catch (e) { console.log('falha no envio:', e.code || ''); } }
}
await estDocRef.set({ ids: docsP.map(d => d.id + ':' + d.data().pend.rev + ':' + d.data().pend.em) });
// contratações aguardando o de acordo (Gustavo ou Josilaine, conforme config/admissao.aprovEmails)
const cfgAdm = (await db.doc('config/admissao').get()).data() || {};
const apEm = String(cfgAdm.aprovEmails || '').toLowerCase().split(/[,;\s]+/).filter(Boolean);
const envP = (await db.collection('envios_contab').where('status', '==', 'aprovacao').get()).docs;
const estAdmRef = db.doc('push_estado/adm'); const estAdm = new Set(((await estAdmRef.get()).data() || {}).ids || []);
const novosAdm = envP.filter(d => !estAdm.has(d.id));
if (novosAdm.length && apEm.length) {
  const uids = (await db.collection('usuarios').get()).docs.filter(d => apEm.includes(String(d.data().email || '').toLowerCase()) && d.data().ativo !== false).map(d => d.id);
  const alvo = toks.filter(t => uids.includes(t.uid));
  const um = novosAdm[0].data();
  const body = novosAdm.length === 1 ? `${um.nome}: toque para ver a ficha cadastral e dar o de acordo.` : `${novosAdm.length} contratações aguardam o seu de acordo.`;
  console.log(`contratações: ${novosAdm.length} nova(s), ${alvo.length} aparelho(s)`);
  for (const t of alvo) {
    try { await admin.messaging().send({ token: t.token, webpush: { headers: { Urgency: 'high', TTL: '86400' }, data: { title: 'De acordo de contratação', body, url: novosAdm.length === 1 ? '/admissao/?aprov=' + novosAdm[0].id : '/admissao/', tag: 'adm' } } }); }
    catch (e) { const c = e.errorInfo && e.errorInfo.code || e.code || ''; console.log('falha no envio:', c); if (/registration-token-not-registered|invalid-argument|invalid-registration-token/.test(c)) await db.doc('push_tokens/' + t.id).delete().catch(() => {}); }
  }
}
await estAdmRef.set({ ids: envP.map(d => d.id) });
// fluxo de contratação: exame marcado (avisa RH, gerente e admin) e "pode contratar" (avisa almoxarifado, TST, gerente e admin para separar os EPIs até a data prevista)
{
  const abertas = (await db.collection('admissoes').where('status', '==', 'aberto').get()).docs;
  const estCRef = db.doc('push_estado/contrat'); const estCSnap = await estCRef.get(); const primeira = !estCSnap.exists; const estC = new Set((estCSnap.data() || {}).ids || []); const agoraIds = [];
  const fd = v => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? `${m[3]}/${m[2]}` : ''; };
  const usrs = (await db.collection('usuarios').get()).docs.filter(d => d.data().ativo !== false);
  const uidsDe = papeis => usrs.filter(d => papeis.includes(d.data().papel)).map(d => d.id);
  const enviar = async (uids, title, body, url, tag) => { if (primeira) return; for (const t of toks.filter(t => uids.includes(t.uid))) { try { await admin.messaging().send({ token: t.token, webpush: { headers: { Urgency: 'high', TTL: '86400' }, data: { title, body, url, tag } } }); } catch (e) { const c = e.errorInfo && e.errorInfo.code || e.code || ''; console.log('falha no envio:', c); if (/registration-token-not-registered|invalid-argument|invalid-registration-token/.test(c)) await db.doc('push_tokens/' + t.id).delete().catch(() => {}); } } };
  let nExame = 0, nLib = 0;
  for (const d of abertas) {
    const a = d.data(), aso = ((a.etapas || {}).aso) || {};
    if (aso.agendado) { const k = d.id + ':exame:' + aso.agendado; agoraIds.push(k); if (!estC.has(k)) { nExame++; await enviar(uidsDe(['admin', 'gerente', 'rh', 'gestao']), 'Exame admissional marcado', `${a.nome} (${a.funcao || 'sem função'}): exame em ${fd(aso.agendado)}.`, '/admissao/?a=' + d.id, 'cexame'); } }
    if ((a.contrat || {}).liberado) { const k = d.id + ':lib:' + (a.contrat.inicio || ''); agoraIds.push(k); if (!estC.has(k)) { nLib++; await enviar(uidsDe(['admin', 'gerente', 'almox', 'tst', 'gestao']), 'Pode contratar: separar EPIs', `${a.nome} (${a.funcao || 'sem função'}) foi liberado pelo RH${a.contrat.inicio ? '. Separar os EPIs até ' + fd(a.contrat.inicio) : ''}.`, '/ferramentas/#painel', 'clib'); } }
  }
  console.log(`contratação: ${nExame} exame(s) marcado(s) e ${nLib} liberação(ões) avisados`);
  await estCRef.set({ ids: agoraIds });
}
// resumo financeiro do dia (rotina do Conta Azul): avisa os administradores uma vez por resumo
const finR = (await db.collection('fin_resumo').where('pushEnviado', '==', false).get()).docs;
if (finR.length) {
  const brl = v => (+v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); const soma = L => (L || []).reduce((a, x) => a + (+x.valor || 0), 0);
  const nAp = (await db.collection('fin_aprov').where('status', '==', 'pendente').get()).size;
  const adm = (await db.collection('usuarios').get()).docs.filter(d => d.data().papel === 'admin' && d.data().ativo !== false).map(d => d.id);
  const alvo = toks.filter(t => adm.includes(t.uid));
  for (const d of finR) {
    const r = d.data(); const partes = [];
    if ((r.vencHoje || []).length) partes.push('vence hoje ' + brl(soma(r.vencHoje)));
    if ((r.vencidos || []).length) partes.push('vencido ' + brl(soma(r.vencidos)));
    if ((r.lancados || []).length) partes.push((r.lancados || []).length + ' lançado(s)');
    if (nAp) partes.push(nAp + ' aguardando seu OK');
    const body = partes.length ? partes.join(' · ') : 'Rotina do dia concluída, nada pendente.';
    for (const t of alvo) { try { await admin.messaging().send({ token: t.token, webpush: { headers: { Urgency: 'high', TTL: '86400' }, data: { title: 'Resumo financeiro do dia', body, url: nAp ? '/financeiro/#aprov' : '/financeiro/', tag: 'fin' } } }); } catch (e) { console.log('falha no envio (fin):', e.errorInfo && e.errorInfo.code || e.code || ''); } }
    await d.ref.update({ pushEnviado: true }); console.log(`resumo financeiro ${d.id}: ${alvo.length} aparelho(s)`);
  }
}
// prática presencial dos cursos EaD (NR-10, NR-35…): teoria concluída e prática sem de acordo → avisa os administradores uma vez por matrícula
{
  const cp = new Set((await db.collection('cursos').get()).docs.filter(d => d.data().pratica).map(d => d.id));
  const mP = (await db.collection('matriculas').where('concluidoEm', '>', '').get()).docs.filter(d => cp.has(d.data().cursoId) && !d.data().praticaOk);
  const estPrRef = db.doc('push_estado/pratica'); const estPr = new Set(((await estPrRef.get()).data() || {}).ids || []);
  const novos = mP.filter(d => !estPr.has(d.id));
  if (novos.length) {
    const adm = (await db.collection('usuarios').get()).docs.filter(d => d.data().papel === 'admin' && d.data().ativo !== false).map(d => d.id);
    const alvo = toks.filter(t => adm.includes(t.uid));
    const body = novos.length === 1 ? `${novos[0].data().nome || 'Aluno'} terminou a teoria. Houve a prática? Toque para dar o de acordo.` : `${novos.length} alunos terminaram a teoria e aguardam o seu de acordo da prática.`;
    console.log(`prática: ${novos.length} nova(s), ${alvo.length} aparelho(s)`);
    for (const t of alvo) { try { await admin.messaging().send({ token: t.token, webpush: { headers: { Urgency: 'high', TTL: '86400' }, data: { title: 'Confirmar prática presencial', body, url: '/assinaturas/', tag: 'pratica' } } }); } catch (e) { const c = e.errorInfo && e.errorInfo.code || e.code || ''; console.log('falha no envio (prática):', c); if (/registration-token-not-registered|invalid-argument|invalid-registration-token/.test(c)) await db.doc('push_tokens/' + t.id).delete().catch(() => {}); } }
  }
  await estPrRef.set({ ids: mP.map(d => d.id) });
}
// treinamentos feitos pelo aluno (o app do aluno não grava _upd): marca _upd para aparecerem nas listas em cache (matrículas concluídas nos últimos 10 dias)
try {
  const desde = new Date(Date.now() - 10 * 86400000).toISOString(); let n = 0;
  const ms = await db.collection('matriculas').where('concluidoEm', '>=', desde).get();
  for (const m of ms.docs) { const r = db.doc('treinamentos/ead_' + m.id); const sn = await r.get(); if (!sn.exists) continue; const u = sn.data()._upd; const ut = sn.updateTime.toMillis();
    if (!u || ut - u.toMillis() > 5000) { await r.update({ _upd: admin.firestore.FieldValue.serverTimestamp() }); n++; } }
  if (n) console.log('treinamentos do aluno marcados:', n);
} catch (e) { console.log('marcar _upd dos treinamentos do aluno falhou:', String(e.message || e).slice(0, 120)); }

// desligamentos em andamento: avisa cada responsável quando o checklist abre e de novo quando um prazo vence amanhã ou já venceu.
// Responsáveis por perfil (mesma tabela do desligamento/desl.js). Quem recebe pode ser trocado em config/desligamento.avisos
// ({ rh: ['email', …], almox: [...], tst: [...], admin: [...], gerente: [...] }); sem isso vai para os usuários com aquele perfil.
try {
  const ET = [['comunicado', 'comunicado', 'rh', 0], ['aviso', 'aviso prévio', 'rh', 0], ['ferramentas', 'devolução de ferramentas', 'almox', 0], ['epi', 'devolução de EPI', 'almox', 0],
    ['demissional', 'ASO demissional', 'tst', 10], ['contab', 'envio à contabilidade', 'rh', 1], ['acessos', 'bloqueio de acessos', 'admin', 1], ['cliente', 'aviso ao cliente (desmobilização)', 'gerente', 1],
    ['entrevista', 'entrevista de desligamento', 'rh', ''], ['homolog', 'rescisão paga e assinada', 'rh', 10], ['arquivo', 'arquivo dos documentos', 'rh', '']];
  const ds = (await db.collection('desligamentos').where('status', '==', 'andamento').get()).docs;
  const estDsRef = db.doc('push_estado/desl'); const estDs = new Set(((await estDsRef.get()).data() || {}).ids || []);
  const hojeBR = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const addD = (s, n) => { const d = new Date(String(s).slice(0, 10) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const fmt = s => String(s || '').slice(0, 10).split('-').reverse().join('/');
  const msgs = []; const vivos = [];
  for (const d of ds) {
    const r = d.data(); const E = r.etapas || {}; if (!r.data) continue;
    const pend = ET.filter(([k]) => !E[k]);
    for (const q of [...new Set(pend.map(x => x[2]))]) {
      const id = d.id + ':' + q + ':novo'; vivos.push(id); if (estDs.has(id)) continue;
      msgs.push({ id, q, title: 'Desligamento: ' + (r.nome || 'funcionário'), body: `Saída em ${fmt(r.data)}. Com você: ${pend.filter(x => x[2] === q).map(x => x[1]).join(', ')}.`, url: '/desligamento/' });
    }
    for (const [k, t, q, p] of pend) {
      if (p === '') continue; const lim = addD(r.data, p); if (lim > addD(hojeBR, 1)) continue;
      const id = d.id + ':' + k + ':prazo'; vivos.push(id); if (estDs.has(id)) continue;
      msgs.push({ id, q, title: 'Prazo do desligamento', body: `${r.nome || 'Funcionário'}: ${t} ${lim < hojeBR ? 'venceu em' : lim === hojeBR ? 'vence hoje,' : 'vence amanhã,'} ${fmt(lim)}.`, url: '/desligamento/' });
    }
  }
  if (msgs.length) {
    const cfgD = (await db.doc('config/desligamento').get()).data() || {}; const av = cfgD.avisos || {};
    const usr = (await db.collection('usuarios').get()).docs.map(x => Object.assign({ uid: x.id }, x.data())).filter(u => u.ativo !== false && u.papel !== 'funcionario');
    const quem = q => { const em = (av[q] || []).map(x => String(x).toLowerCase()); if (em.length) return usr.filter(u => em.includes(String(u.email || '').toLowerCase())).map(u => u.uid);
      return usr.filter(u => u.papel === q || (q === 'gerente' && u.papel === 'gestao') || (q === 'rh' && (u.modulos || {}).admissao === 'rh')).map(u => u.uid); };
    for (const m of msgs) {
      const alvo = toks.filter(t => quem(m.q).includes(t.uid));
      for (const t of alvo) { try { await admin.messaging().send({ token: t.token, webpush: { headers: { Urgency: 'high', TTL: '86400' }, data: { title: m.title, body: m.body, url: m.url, tag: 'desl-' + m.id } } }); } catch (e) { const c = e.errorInfo && e.errorInfo.code || e.code || ''; console.log('falha no envio (desligamento):', c); if (/registration-token-not-registered|invalid-argument|invalid-registration-token/.test(c)) await db.doc('push_tokens/' + t.id).delete().catch(() => {}); } }
    }
    console.log(`desligamentos: ${msgs.length} aviso(s)`); // só contagem (repositório público)
  }
  await estDsRef.set({ ids: vivos });
} catch (e) { console.log('avisos de desligamento falharam:', String(e.message || e).slice(0, 120)); }

console.log('ok');
