// PREVINE · Avisos no celular dos pedidos de EPI feitos no Portal do Aluno (epi_pedidos). Chamado por push.mjs, a cada 5 minutos.
//   Funcionário: gerência autorizou, EPI separado (pode retirar), pedido não liberado. Almoxarifado, TST e gestão: pedido novo pronto para atender.
//   A gerência é avisada por push.mjs, como em toda autorização de EPI. Só avisa quem ligou as notificações. Repositório público: o log só mostra contagens.
const DIA = 864e5;
export async function avisarPedidos({ db, push, toks, carimbo, agora = Date.now() }) {
  const R = { equipe: 0, funcionario: 0 }, L = (await db.collection('epi_pedidos').where('_upd', '>=', carimbo(agora - DIA)).get()).docs.map(d => Object.assign({ id: d.id }, d.data()));
  const ref = db.doc('push_estado/epi_pedidos'), ja = new Set(((await ref.get()).data() || {}).ids || []), ids = [], novos = [];
  const fase = p => p.status === 'separado' ? 'separado' : p.status === 'recusado' ? 'recusado' : p.status !== 'novo' ? '' : !p.ger ? 'novo' : p.gerStatus === 'aprovada' ? 'autorizado' : '';
  for (const p of L) { const f = fase(p); if (!f) continue; const k = p.id + ':' + f; ids.push(k); if (ja.has(k)) continue;
    if (f === 'novo' || f === 'autorizado') novos.push(p); if (f === 'novo') continue;
    const item = String(p.epiNome || 'EPI'), m = f === 'autorizado' ? ['Pedido de EPI autorizado', `${item}: a gerência autorizou e o almoxarifado vai separar.`] : f === 'separado' ? ['EPI pronto para retirar', `${item}: passe no almoxarifado.`] : ['Pedido de EPI não liberado', `${item}: ${p.recusaMotivo || 'fale com o almoxarifado.'}`];
    for (const t of toks.filter(t => t.uid === p.uid)) if (await push(t, { title: m[0], body: m[1], url: '/aluno/', tag: 'ped' + p.id })) R.funcionario++; }
  if (novos.length) { const us = new Set((await db.collection('usuarios').get()).docs.filter(d => ['almox', 'tst', 'gestao'].includes(d.data().papel) && d.data().ativo !== false).map(d => d.id)), u = novos[0];
    const body = novos.length === 1 ? `${u.funcionarioNome || 'Funcionário'}: ${u.epiNome || 'EPI'}${u.tam ? ', tamanho ' + u.tam : ''}.` : `${novos.length} pedidos novos de EPI para separar.`;
    for (const t of toks.filter(t => us.has(t.uid))) if (await push(t, { title: 'Pedido de EPI', body, url: '/ferramentas/#painel', tag: 'epiped' })) R.equipe++; }
  await ref.set({ ids }); return Object.assign(R, { novos: novos.length });
}
