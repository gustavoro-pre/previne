/* Pedir EPI pelo Portal do Aluno, só com botões: item, tamanho e motivo. O pedido fica em epi_pedidos/{id} e a pessoa acompanha a situação aqui.
   A lista vem de config/epi_catalogo (nome do EPI, tipo de tamanho e funções; sem custo e sem estoque), que Ferramentas & EPI mantém igual ao cadastro, aos kits e às regras.
   Item que exige autorização, e todo item de "Preciso de outro item", passa antes pela gerência: o pedido nasce com ger:true e um par em autorizacoes/{mesmo id}, que é a lista que a gerência já usa. */
"use strict";
const PEDIR = {
  motivos: { desgaste: 'Gastou com o uso', dano: 'Estragou no serviço', tamanho: 'O tamanho não serve', perda: 'Perdi', inicial: 'Ainda não recebi' },
  troca: ['desgaste', 'dano', 'tamanho'], /* só nestes cabe foto do item atual */
  tams: { calcado: ['34', '35', '36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46'], camisa: ['PP', 'P', 'M', 'G', 'GG', 'XG', 'EXG'], calca: ['36', '38', '40', '42', '44', '46', '48', '50', '52', '54', '56'], luva: ['P', 'M', 'G', 'GG'] },
  grupos: { calcado: [['calcado', 'Número do calçado', 'tamCalcado']], camisa: [['camisa', 'Tamanho', 'tamCamisa']], calca: [['calca', 'Tamanho', 'tamCalca']], conj: [['camisa', 'Camisa', 'tamCamisa'], ['calca', 'Calça', 'tamCalca']], luva: [['luva', 'Tamanho da luva', '']] },
  aberto: p => p.status === 'novo' || p.status === 'separado'
};
const nrm = v => str(v).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const catEpi = () => A.cat || [], pedEpi = () => A.peds || [];
/* da função: está no kit da função (ou no adicional de altura ou a quente da pessoa), ou a regra do item cita a função */
const daFuncao = x => { const fn = nrm(A.f.funcao); return (!(x.so || []).length || x.so.includes(fn)) && ((x.f || []).includes(fn) || (x.ad || []).some(k => A.f[k])); };
function sitPedido(p) {
  if (p.status === 'entregue') return ['Entregue' + (p.entregueEm ? ' em ' + fmtD(diaDe(p.entregueEm)) : ''), 'b-ok', ''];
  if (p.status === 'recusado') return ['Não liberado', 'b-bad', p.recusaMotivo || 'Fale com o almoxarifado.'];
  if (p.status === 'cancelado') return ['Cancelado', 'b-mut', ''];
  if (p.status === 'separado') return ['Pronto para retirar', 'b-ok', 'Passe no almoxarifado.'];
  if (p.ger && p.gerStatus !== 'aprovada') return ['Aguardando a gerência', 'b-warn', 'Depois do ok, vai para o almoxarifado.'];
  return ['Com o almoxarifado', 'b-info', p.ger ? 'A gerência autorizou.' : ''];
}
/* na tela de início: os abertos e os encerrados nos últimos 15 dias */
const pedVisiveis = () => { const lim = new Date(Date.now() - 15 * 864e5).toISOString(); return pedEpi().filter(p => PEDIR.aberto(p) || str(p.entregueEm || p.recusadoEm || p.canceladoEm || p.em) >= lim).sort((a, b) => (PEDIR.aberto(b) - PEDIR.aberto(a)) || str(b.em).localeCompare(str(a.em))); };
/* A.peds ou A.cat em branco = ainda sem a regra ou sem a lista no banco: o cartão não aparece e o resto do portal segue igual */
function cartaoPedir() {
  if (!A.peds || !A.cat || !A.cat.length || A.f.ativo === false) return ''; const L = pedVisiveis();
  return `<div class="card" style="margin-top:10px"><b>🦺 EPI</b>${(A.pedTodos ? L : L.slice(0, 4)).map(p => { const [t, k, d] = sitPedido(p); return `<button class="pd" type="button" data-pd="${esc(p.id)}"><div class="t1">${esc(p.epiNome)}</div><span class="badge ${k}">${esc(t)}</span>${d ? `<div class="t2">${esc(d)}</div>` : ''}</button>`; }).join('') || '<p class="note" style="margin:4px 0 8px">Precisa trocar ou receber um EPI? Peça por aqui.</p>'}${L.length > 4 && !A.pedTodos ? `<button class="link" id="pd-todos" type="button">Ver todos (${L.length})</button>` : ''}
    <button class="btn primary" id="pd-novo" type="button">Pedir EPI</button></div>`;
}
function ligarPedir() { const b = $('#pd-novo'); if (b) b.onclick = telaPedir; const v = $('#pd-todos'); if (v) v.onclick = () => { A.pedTodos = true; home(); }; $$('#app [data-pd]').forEach(x => x.onclick = () => telaPedido(x.dataset.pd)); }
const itemCat = x => { const ja = pedEpi().find(p => PEDIR.aberto(p) && p.epiId === x.id); return `<button class="item" type="button" data-it="${esc(x.id)}"><div class="main"><div class="t1">${esc(x.n)}</div>${ja ? '<div class="t2">Você já pediu. Toque para ver.</div>' : x.a ? '<div class="t2">Passa pela gerência</div>' : ''}</div><span aria-hidden="true" style="color:var(--muted)">›</span></button>`; };
function ligarItens(outro) { $$('#app [data-it]').forEach(b => b.onclick = () => { const ja = pedEpi().find(p => PEDIR.aberto(p) && p.epiId === b.dataset.it); if (ja) return telaPedido(ja.id); telaItem(catEpi().find(x => x.id === b.dataset.it), outro); }); }
function telaPedir() {
  pararTimer(); window.scrollTo(0, 0); const L = catEpi().filter(daFuncao);
  app.innerHTML = `<button class="back" id="bk" type="button">‹ Início</button><h2>Pedir EPI</h2>
    <p class="note" style="margin-top:-6px">${L.length ? `O que a sua função pode pegar (${esc(A.f.funcao)}). Toque no que você precisa.` : 'A sua função ainda não tem uma lista de EPI. Toque em <b>Preciso de outro item</b> e a gerência vê o seu pedido.'}</p>
    ${L.map(itemCat).join('')}<button class="btn ghost" id="pd-outro" type="button">Preciso de outro item</button>`;
  $('#bk').onclick = home; $('#pd-outro').onclick = telaOutro; ligarItens(false);
}
function telaOutro() {
  window.scrollTo(0, 0); const L = catEpi().filter(x => !daFuncao(x));
  app.innerHTML = `<button class="back" id="bk" type="button">‹ Voltar</button><h2>Outro item</h2><p class="note" style="margin-top:-6px">Estes não são da lista da sua função. O pedido passa antes pela gerência.</p>
    ${L.length > 12 ? '<input id="pd-q" type="search" placeholder="Procurar: luva, botina, capacete…" aria-label="Procurar item" autocomplete="off" style="margin-bottom:10px">' : ''}${L.map(itemCat).join('')}<p class="note" id="pd-nada" hidden>Nenhum item com esse nome. Toque em <b>Não está na lista</b>.</p><button class="btn ghost" id="pd-livre" type="button">Não está na lista</button>`;
  $('#bk').onclick = telaPedir; $('#pd-livre').onclick = () => telaItem(null, true); ligarItens(true);
  const q = $('#pd-q'); if (q) q.oninput = () => { const ps = nrm(q.value).split(/\s+/).filter(Boolean); let n = 0; $$('#app [data-it]').forEach(b => { const t = nrm(b.textContent), ok = ps.every(p => t.includes(p)); b.style.display = ok ? '' : 'none'; if (ok) n++; }); $('#pd-nada').hidden = n > 0; };
}
/* foto menor, para caber no banco e sair rápido na internet do celular */
async function fotoMenor(arq) {
  const u = URL.createObjectURL(arq); try { const im = new Image(); await new Promise((ok, no) => { im.onload = ok; im.onerror = no; im.src = u; });
    for (const [lado, q] of [[1000, .7], [800, .6], [600, .5]]) { const k = Math.min(1, lado / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); const d = c.toDataURL('image/jpeg', q); if (d.length < 190000) return d; }
    return ''; } finally { URL.revokeObjectURL(u); }
}
function telaItem(x, outro) {
  window.scrollTo(0, 0); const ger = outro || !!x.a, G = x ? PEDIR.grupos[x.t] || [] : [], tam = {}, id = API.novoPedido(); let motivo = '', foto = '';
  const chips = (k, L, sel) => `<div class="chs" data-g="${k}">${L.map(([v, t]) => `<button type="button" class="ch${v === sel ? ' on' : ''}" aria-pressed="${v === sel}" data-v="${esc(v)}">${esc(t)}</button>`).join('')}</div>`;
  const tams = G.map(([k, rot, campo]) => { const meu = str(A.f[campo]).trim().toUpperCase(), L = PEDIR.tams[k].slice(); if (meu && !L.includes(meu)) L.push(meu); tam[k] = meu; return `<label>${rot}${meu ? ' (o do seu cadastro já está marcado)' : ''}</label>${chips('t-' + k, L.map(v => [v, v]).concat([['?', 'Não sei']]), meu)}`; }).join('');
  app.innerHTML = `<button class="back" id="bk" type="button">‹ Voltar</button><h2>${x ? esc(x.n) : 'Outro item'}</h2>${ger ? '<p class="note" style="margin-top:-6px">Este pedido passa pela gerência antes de ir para o almoxarifado.</p>' : ''}
    <div class="card">${x ? '' : '<label for="pd-nome" style="margin-top:0">Qual item?</label><input id="pd-nome" maxlength="120" placeholder="Ex.: capa de chuva" autocomplete="off">'}${tams}
    <label>Por que você precisa?</label>${chips('m', Object.entries(PEDIR.motivos), '')}
    ${outro ? '<label for="pd-serv">Para qual serviço?</label><input id="pd-serv" maxlength="200" placeholder="Ex.: solda na ponte 12" autocomplete="off">' : ''}
    <div id="pd-ft" hidden><label>Foto do item atual (opcional)</label><img id="pd-im" alt="Foto do item atual" hidden style="max-width:160px;border-radius:10px;display:block;margin-bottom:6px"><label class="btn ghost" style="margin:0"><span id="pd-fl">📷 Tirar foto</span><input id="pd-fa" type="file" accept="image/*" capture="environment" style="display:none"></label><button class="link" id="pd-fx" type="button" hidden>Remover a foto</button></div></div>
    <button class="btn primary" id="pd-go" type="button">Enviar pedido</button>`;
  if (!x) { const g = $('#pd-nome'); g.focus({ preventScroll: true }); }
  $('#bk').onclick = outro ? telaOutro : telaPedir;
  const pinta = () => { $('#pd-im').hidden = !foto; $('#pd-im').src = foto || 'data:,'; $('#pd-fl').textContent = foto ? '📷 Trocar a foto' : '📷 Tirar foto'; $('#pd-fx').hidden = !foto; };
  $$('#app .chs').forEach(g => g.onclick = e => { const b = e.target.closest('.ch'); if (!b) return; g.querySelectorAll('.ch').forEach(c => { c.classList.toggle('on', c === b); c.setAttribute('aria-pressed', String(c === b)); });
    if (g.dataset.g === 'm') { motivo = b.dataset.v; $('#pd-ft').hidden = !PEDIR.troca.includes(motivo); } else tam[g.dataset.g.slice(2)] = b.dataset.v; });
  $('#pd-fa').onchange = async e => { const a = e.target.files[0]; e.target.value = ''; if (!a) return; try { foto = await fotoMenor(a); } catch (_) { foto = ''; } if (!foto) toast('Não foi possível usar esta foto. Você pode enviar sem ela.', 'bad'); if ($('#pd-im')) pinta(); };
  $('#pd-fx').onclick = () => { foto = ''; pinta(); };
  $('#pd-go').onclick = async () => {
    const nome = x ? x.n : $('#pd-nome').value.trim(), serv = outro ? $('#pd-serv').value.trim() : '';
    if (nome.length < 3) return toast('Escreva qual item você precisa.', 'bad');
    for (const [k, rot] of G) if (!tam[k]) return toast(G.length > 1 ? 'Escolha o tamanho: ' + rot.toLowerCase() + '.' : 'Escolha o tamanho.', 'bad');
    if (!motivo) return toast('Escolha por que você precisa.', 'bad'); if (outro && serv.length < 3) return toast('Diga para qual serviço é.', 'bad');
    if (navigator.onLine === false) return toast('Sem internet. O pedido ainda não foi enviado. Tente de novo quando voltar.', 'bad');
    const tt = G.map(([k, rot]) => [rot, tam[k] === '?' ? 'não sei' : tam[k]]).map(([rot, v]) => G.length > 1 ? rot + ' ' + v : v === 'não sei' ? '' : v).join(' · ');
    const p = { funcionarioId: A.f.id, funcionarioNome: A.f.nome || '', funcao: A.f.funcao || '', uid: A.uid, epiId: x ? x.id : '', epiNome: nome, outro: !!outro, servico: serv, tam: tt, motivo, ger, temFoto: !!foto && PEDIR.troca.includes(motivo), status: 'novo', em: new Date().toISOString() };
    const b = $('#pd-go'), uid = A.uid; b.disabled = true; b.textContent = 'Enviando…';
    let ok = false; try { await comLimite(API.pedirEpi(id, p, p.temFoto ? foto : '')); ok = true; } catch (_) { ok = await comLimite(API.pedidoChegou(id)).catch(() => false); } /* a resposta pode se perder depois de gravar: confere antes de pedir para tentar de novo */
    if (A.uid !== uid) return; if (ok) A.peds = pedEpi().concat(Object.assign({ id }, p));
    if (!b.isConnected) { toast(ok ? 'Pedido de EPI enviado.' : 'O pedido de EPI não foi enviado. Tente de novo.', ok ? 'ok' : 'bad'); return; }
    if (!ok) { b.disabled = false; b.textContent = 'Enviar pedido'; return toast('Não foi possível enviar. Verifique a internet e tente de novo.', 'bad'); }
    window.scrollTo(0, 0); app.innerHTML = `<div class="card" style="text-align:center;border-color:var(--ok)"><div style="font-size:40px">✅</div><h2 style="margin:4px 0">Pedido enviado</h2><p class="note" style="margin:0">${esc(nome)}${tt ? ' · ' + esc(tt) : ''}</p></div>
      <p class="note">${ger ? 'A gerência vai ver o seu pedido. Com o ok dela, o almoxarifado separa.' : 'O almoxarifado vai separar.'} A situação aparece no início do app. Na entrega, você assina como sempre.</p><button class="btn primary" id="bk" type="button">Ir para o início</button><button class="btn ghost" id="pd-mais" type="button">Pedir outro EPI</button>`;
    $('#bk').onclick = home; $('#pd-mais').onclick = telaPedir;
  };
}
function telaPedido(id) {
  const p = pedEpi().find(x => x.id === id); if (!p) return home(); pararTimer(); window.scrollTo(0, 0); const [t, k, d] = sitPedido(p);
  app.innerHTML = `<button class="back" id="bk" type="button">‹ Início</button><h2>${esc(p.epiNome)}</h2><div class="card"><span class="badge ${k}">${esc(t)}</span>${d ? `<p style="margin:8px 0 0">${esc(d)}</p>` : ''}
    <dl class="kv" style="margin-top:12px"><dt>Pedido em</dt><dd>${fmtD(diaDe(p.em))}</dd>${p.tam ? `<dt>Tamanho</dt><dd>${esc(p.tam)}</dd>` : ''}<dt>Motivo</dt><dd>${esc(PEDIR.motivos[p.motivo] || p.motivo)}</dd>${p.servico ? `<dt>Serviço</dt><dd>${esc(p.servico)}</dd>` : ''}${p.temFoto ? '<dt>Foto</dt><dd>Enviada</dd>' : ''}</dl></div>
    ${p.status === 'novo' ? '<button class="btn ghost" id="pd-can" type="button">Cancelar pedido</button>' : ''}`;
  $('#bk').onclick = home; const c = $('#pd-can'); if (!c) return; let arm = false;
  c.onclick = async () => { if (!arm) { arm = true; c.textContent = 'Toque de novo para cancelar'; return; } c.disabled = true; const em = new Date().toISOString();
    try { await comLimite(API.cancelarPedido(p, em)); Object.assign(p, { status: 'cancelado', canceladoEm: em }); toast('Pedido cancelado.', 'ok'); if (c.isConnected) home(); }
    catch (_) { const n = await API.pedidosEpi(A.f.id); if (n) A.peds = n; toast('Não foi possível cancelar. Veja a situação do pedido.', 'bad'); if (c.isConnected) telaPedido(id); } };
}
