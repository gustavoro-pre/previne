/* Pasta do funcionário: os documentos de cada pessoa, que o robô mantém iguais no Drive.
   pdocs/{id} = { funcionarioId, funcNome, tipo, tipoNome, classe, nome, data, arq, ver, mov, hist:[{ver, arq, por, em}], origem:'app'|'drive', excluido:{por, uid, em}|null, … }
   Cada mudança sai na mesma gravação que o registro pdoc_log/{id}_{mov}; "mov" também impede que uma pessoa grave por cima da outra.
   O conteúdo fica em pdocfiles/{id}/p/{n}. Nada é apagado de vez: a versão trocada fica no histórico e o excluído volta com um toque.
   Quem vê cada classe é decidido nas regras do Firestore; aqui a tela só deixa de oferecer o que a pessoa não pode. */
import { TIPOS, CLASSE_NOME, MOTIVOS, tipoPeloNome, tipoDe, pessoaPeloNome, norm, MAX_APP } from './nucleo.mjs';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = v => v == null ? '' : String(v); const agora = () => new Date().toISOString();
const fmtD = s => { const p = str(s).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : ''; };
const fmtDH = s => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };
const fmtTam = n => n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round((n || 0) / 1024)) + ' KB';
let tt; const toast = (t, k) => { const e = $('#toast'); e.textContent = t; e.className = 'show ' + (k || ''); clearTimeout(tt); tt = setTimeout(() => e.className = '', k === 'bad' ? 7000 : 3200); };
const sheet = h => { $('#sheet').innerHTML = h; $('#modal').hidden = false; $('#sheet').scrollTop = 0; }; const fechar = () => { $('#modal').hidden = true; $('#sheet').innerHTML = ''; ABERTO = ''; render(); };
const PARTE = 700000, ORDEM = ['sst', 'rh', 'saude', 'sal'];
const D = { func: [], docs: new Map(), fila: new Map(), lixo: [], reg: null }; const V = { tab: 'func', busca: '', so: 'ativos', mes: new Date().toISOString().slice(0, 7) };
/* a cópia automática com o Drive ainda não está ligada: a tela não fala dela nem mostra a aba Conferir. Ao ligar o robô, trocar para true */
const COPIA = window.__COPIA === true; let FECHADA = false; /* true = o servidor ainda não aceita esta tela (regras novas por publicar) */
let db = null, F = {}, MEU = '', CL = [], ADMIN = false, GESTOR = false, ABERTO = '', VELHO = false;
const func = id => D.func.find(f => f.id === id) || {}; const vivos = () => [...D.docs.values()].filter(d => !d.excluido);
const porNome = (a, b) => str(a.nome).localeCompare(str(b.nome), 'pt'); const classeBadge = c => `<span class="badge ${c === 'sal' ? 'b-bad' : c === 'saude' ? 'b-warn' : c === 'sst' ? 'b-info' : 'b-mut'}">${esc(CLASSE_NOME[c] || 'Documentação')}</span>`;

/* ---------- gravações ---------- */
class Mudou extends Error {}
const erroDe = (e, txt) => toast(e instanceof Mudou || (e && e.meu) ? e.message : /permission|insufficient/i.test(str(e && e.message)) ? 'Seu usuário não tem permissão para isto.' : txt, 'bad');
const linhaLog = (id, mov, d, acao, det) => ({ pdocId: id, mov, acao, uid: F.uid, por: MEU, em: agora(), mes: agora().slice(0, 7), reg: db.agora(), det: str(det).slice(0, 200), classe: d.classe, funcionarioId: d.funcionarioId, nome: d.nome });
async function criar(d) {
  const ref = db.collection('pdocs').doc(), x = { ...d, ver: 1, mov: 1, hist: [], origem: 'app', uid: F.uid, por: MEU, criadoEm: agora(), atualizadoEm: agora(), atualizadoPor: MEU, excluido: null };
  await db.runTransaction(async tx => { tx.set(ref, x); tx.set(db.doc(`pdoc_log/${ref.id}_1`), linhaLog(ref.id, 1, x, 'anexou')); }); return ref.id;
}
/* só grava se ninguém mexeu depois que a tela foi aberta */
async function mudar(d, acao, up, det) {
  const ref = db.doc('pdocs/' + d.id);
  try { await db.runTransaction(async tx => { const s = await tx.get(ref); if (!s.exists) throw new Mudou('Este documento não existe mais.'); const a = s.data();
    if (a.mov !== d.mov) throw new Mudou(`${a.atualizadoPor || 'Outra pessoa'} mudou este documento às ${fmtDH(a.atualizadoEm).slice(-5)}, com a sua tela aberta. Nada foi trocado: confira a versão nova antes de continuar.`);
    const n = { ...a, ...up }, mov = a.mov + 1; tx.update(ref, { ...up, mov, atualizadoEm: agora(), atualizadoPor: MEU }); tx.set(db.doc(`pdoc_log/${d.id}_${mov}`), linhaLog(d.id, mov, n, acao, det)); }); }
  catch (e) { if (/mudou este documento|não existe mais/.test(str(e.message))) throw new Mudou(e.message); throw e; }
}
/* MD5: é o que o Drive informa de cada arquivo; serve para reconhecer o mesmo arquivo dos dois lados */
function md5(u8) {
  const K = [], S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21]; for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
  const n = u8.length, tot = ((n + 8 >> 6) + 1) * 64, b = new Uint8Array(tot); b.set(u8); b[n] = 128; const dv = new DataView(b.buffer); dv.setUint32(tot - 8, n << 3, true); dv.setUint32(tot - 4, Math.floor(n / 536870912), true);
  let a0 = 1732584193, b0 = -271733879, c0 = -1732584194, d0 = 271733878; const M = new Int32Array(16);
  for (let o = 0; o < tot; o += 64) { for (let i = 0; i < 16; i++) M[i] = dv.getInt32(o + i * 4, true); let A = a0, B = b0, C = c0, E = d0;
    for (let i = 0; i < 64; i++) { let f, g; if (i < 16) { f = B & C | ~B & E; g = i; } else if (i < 32) { f = E & B | ~E & C; g = (5 * i + 1) % 16; } else if (i < 48) { f = B ^ C ^ E; g = (3 * i + 5) % 16; } else { f = C ^ (B | ~E); g = 7 * i % 16; }
      const x = A + f + K[i] + M[g] | 0, r = S[(i >> 4) * 4 + i % 4]; A = E; E = C; C = B; B = B + (x << r | x >>> 32 - r) | 0; }
    a0 = a0 + A | 0; b0 = b0 + B | 0; c0 = c0 + C | 0; d0 = d0 + E | 0; }
  const h = new DataView(new ArrayBuffer(16)); [a0, b0, c0, d0].forEach((v, i) => h.setInt32(i * 4, v, true)); return [...new Uint8Array(h.buffer)].map(v => v.toString(16).padStart(2, '0')).join('');
}
async function gravarArquivo(f, classe, prog) {
  if (f.size > MAX_APP) throw { meu: 1, message: 'Arquivo maior que 15 MB. Reduza ou divida o arquivo.' }; if (!f.size) throw { meu: 1, message: 'O arquivo está vazio.' };
  const u8 = new Uint8Array(await f.arrayBuffer()), b64 = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(str(r.result).split(',')[1] || ''); r.onerror = no; r.readAsDataURL(f); });
  const partes = Math.ceil(b64.length / PARTE) || 1, ref = db.collection('pdocfiles').doc(), arq = { id: ref.id, nome: f.name, tipo: f.type || '', tam: f.size, md5: md5(u8), partes };
  await ref.set({ nome: f.name, tipo: arq.tipo, tam: f.size, md5: arq.md5, partes, classe, uid: F.uid, por: MEU, em: agora(), completo: false });
  for (let i = 0; i < partes; i++) { await db.doc(`pdocfiles/${ref.id}/p/${i}`).set({ i, d: b64.slice(i * PARTE, (i + 1) * PARTE) }); prog && prog(Math.round((i + 1) / partes * 100)); }
  await ref.update({ completo: true }); return arq;
}
async function abrir(arq, classe, quem) {
  if (!arq || !arq.id) return toast('Este item não tem cópia no portal.', 'bad'); toast('Abrindo ' + arq.nome + '…'); if (classe === 'sal' && F.logAcesso) F.logAcesso('documento com salário', arq.id, quem || '');
  try { let b = ''; for (let i = 0; i < (arq.partes || 1); i++) { const p = await db.doc(`pdocfiles/${arq.id}/p/${i}`).get(); if (!p.exists) throw new Error('incompleto'); b += p.data().d; }
    const bin = atob(b), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); const url = URL.createObjectURL(new Blob([u], { type: arq.tipo || 'application/octet-stream' }));
    const a = document.createElement('a'); a.href = url; if (/pdf|image/.test(arq.tipo)) a.target = '_blank'; else a.download = arq.nome; a.click(); setTimeout(() => URL.revokeObjectURL(url), 6e4); } catch (e) { erroDe(e, 'Não foi possível abrir o arquivo.'); }
}

/* ---------- telas ---------- */
const buscaBox = ph => `<div class="card"><input id="busca" placeholder="${ph}" value="${esc(V.busca)}">${V.tab === 'func' ? `<div class="chips" style="margin:10px 0 0">${[['ativos', 'Ativos'], ['com', 'Com documento'], ['des', 'Desligados']].map(([k, t]) => `<button class="chip ${V.so === k ? 'on' : ''}" data-so="${k}" type="button">${t}</button>`).join('')}</div>` : ''}</div>`;
function render() {
  if (FECHADA) { $('#seg').hidden = true; $('#seg').style.display = 'none'; $('#body').innerHTML = '<div class="ro-banner"><b>Esta tela ainda não foi liberada.</b> Falta o Administrador publicar as permissões dela. Por enquanto não dá para ver nem anexar documentos aqui; o resto do portal funciona normalmente. Depois de liberada, feche e abra o portal.</div>'; return; }
  $$('#seg button').forEach(b => b.classList.toggle('on', b.dataset.tab === V.tab)); $('#t-fila').hidden = !COPIA; $('#t-fila').style.display = COPIA ? '' : 'none'; $('#t-reg').style.display = GESTOR ? '' : 'none'; const nf = D.fila.size; $('#t-fila').textContent = 'Conferir' + (nf ? ` (${nf})` : ''); $('#t-reg').hidden = !GESTOR;
  const foco = document.activeElement && document.activeElement.id === 'busca'; const q = norm(V.busca), tem = s => !q || norm(s).includes(q); let h = '';
  if (V.tab === 'func') {
    const n = new Map(); vivos().forEach(d => n.set(d.funcionarioId, (n.get(d.funcionarioId) || 0) + 1));
    const L = D.func.filter(f => (V.so === 'des' ? f.ativo === false : V.so === 'com' ? n.has(f.id) : f.ativo !== false) && tem([f.nome, f.matricula, f.funcao].join(' '))).sort(porNome);
    h = buscaBox('Buscar funcionário, matrícula ou função') + `<div class="list">${L.slice(0, 80).map(f => `<button class="item" data-f="${esc(f.id)}" type="button"><div class="main"><div class="t1">${esc(f.nome)}</div><div class="t2">${esc([f.matricula && 'Matrícula ' + f.matricula, f.funcao].filter(Boolean).join(' · '))}</div></div><div class="side"><span class="badge b-mut">${n.get(f.id) || 0} doc.</span></div></button>`).join('') || '<div class="empty">Ninguém encontrado.</div>'}</div>${L.length > 80 ? `<p class="note">Mostrando 80 de ${L.length}. Digite o nome para achar os outros.</p>` : ''}`;
  } else if (V.tab === 'fila') {
    const L = [...D.fila.values()].filter(x => tem([x.nome, x.funcNome, x.texto].join(' '))).sort((a, b) => str(b.criadoEm).localeCompare(str(a.criadoEm)));
    h = `<p class="note">Aqui aparece o que o robô não decide sozinho, como um arquivo posto no Drive sem o nome da pessoa ou apagado de um dos lados. Nada muda até alguém escolher.</p>` + (L.length > 5 ? buscaBox('Buscar') : '') + `<div class="list">${L.map(x => `<button class="item" data-q="${esc(x.id)}" type="button"><div class="main"><div class="t1">${esc(x.texto)}</div><div class="t2">${esc(x.nome || '')}</div><div class="t2">${esc([x.funcNome, fmtDH(x.criadoEm)].filter(Boolean).join(' · '))}</div>${x.erro ? '<div class="t2" style="color:var(--bad)">A última escolha não deu certo. Tente de novo.</div>' : ''}</div><div class="side">${classeBadge(x.classe)}</div></button>`).join('') || '<div class="empty">Nada para conferir.</div>'}</div>`;
  } else if (V.tab === 'exc') {
    const L = [...D.docs.values()].filter(d => d.excluido && tem(d.funcNome + ' ' + d.nome)).sort((a, b) => str(b.excluido.em).localeCompare(str(a.excluido.em)));
    h = buscaBox('Buscar nos excluídos') + `<div class="card"><p class="ct">Documentos de funcionários</p>${L.map(d => `<div class="lin"><div class="main"><b>${esc(d.tipoNome)}</b> · ${esc(d.funcNome)}<div class="t2">${esc(d.nome)}</div><div class="t2">Excluído por ${esc(d.excluido.por)} em ${fmtDH(d.excluido.em)}</div></div><button class="btn sm ghost" data-volta="${esc(d.id)}" type="button">Restaurar</button></div>`).join('') || '<p class="note">Nenhum documento excluído.</p>'}</div>`;
    if (ADMIN) { const N = { funcionarios: 'Funcionário', treinamentos: 'Treinamento', trein_tipos: 'Tipo de treinamento', trein_ext: 'Treinamento externo', kits: 'Kit', ferramentas: 'Ferramenta', epis: 'EPI', estoques: 'Estoque', areas: 'Área', matriculas: 'Matrícula em curso', legais: 'Requisito legal', licencas: 'Licença', vagas: 'Vaga', vagas_sal: 'Salário da vaga', apadrinhamento: 'Apadrinhamento', advertencias: 'Advertência', campo: 'DDS ou inspeção', desligamentos: 'Desligamento' };
      const X = D.lixo.filter(x => tem(x.nome + ' ' + (N[x.col] || x.col) + ' ' + x.por)); h += `<div class="card"><p class="ct">Outros registros do portal</p><p class="cs">Só o Administrador vê esta parte.</p>${X.slice(0, 100).map(x => `<div class="lin"><div class="main"><b>${esc(N[x.col] || x.col)}</b> · ${esc(x.nome)}<div class="t2">Excluído por ${esc(x.por)} em ${fmtDH(x.em)}</div></div><button class="btn sm ghost" data-lixo="${esc(x.id)}" type="button">Restaurar</button></div>`).join('') || '<p class="note">Nada excluído.</p>'}</div>`; }
  } else if (V.tab === 'reg') {
    if (!D.reg) { D.reg = []; ouvirRegistro(); } const L = D.reg.filter(x => tem([x.por, x.nome, x.acao, func(x.funcionarioId).nome].join(' '))).slice(0, 200);
    h = buscaBox('Buscar por pessoa, documento ou quem mexeu') + `<div class="card"><label for="r-mes" style="margin-top:0">Mês</label><input type="month" id="r-mes" value="${V.mes}" style="width:auto">${L.map(x => `<div class="lin"><div class="main"><b>${esc(x.por)}</b> ${esc(x.acao)}<div class="t2">${esc([x.nome, func(x.funcionarioId).nome, x.det].filter(Boolean).join(' · '))}</div></div><span class="t2">${fmtDH(x.em)}</span></div>`).join('') || '<p class="note">Nenhuma mudança registrada ainda.</p>'}</div>`;
  }
  $('#body').innerHTML = h; const rm = $('#r-mes'); if (rm) rm.onchange = () => { if (rm.value) { V.mes = rm.value; ouvirRegistro(); } }; const b = $('#busca'); if (b) { if (foco) { b.focus(); b.setSelectionRange(b.value.length, b.value.length); } b.oninput = () => { V.busca = b.value; clearTimeout(b._t); b._t = setTimeout(render, 250); }; }
}
function pessoa(fid) {
  const f = func(fid), L = vivos().filter(d => d.funcionarioId === fid); ABERTO = 'f:' + fid;
  sheet(`<div class="top"><h2>${esc(f.nome)}</h2><button class="btn sm ghost" data-x type="button">Fechar</button></div><p class="note">${esc([f.matricula && 'Matrícula ' + f.matricula, f.funcao, f.ativo === false && 'Desligado'].filter(Boolean).join(' · '))}</p>
    <div class="actions"><button class="btn primary" id="p-novo" type="button">Anexar documento</button></div>
    ${ORDEM.filter(c => CL.includes(c)).map(c => { const M = L.filter(d => d.classe === c).sort((a, b) => str(a.tipoNome).localeCompare(str(b.tipoNome), 'pt') || str(b.data || b.criadoEm).localeCompare(str(a.data || a.criadoEm))); return M.length ? `<div class="sec">${esc(CLASSE_NOME[c])}</div><div class="list">${M.map(d => `<button class="item" data-d="${esc(d.id)}" type="button"><div class="main"><div class="t1">${esc(d.tipoNome)}${d.data ? ' · ' + fmtD(d.data) : ''}</div><div class="t2">${esc(d.nome)}</div></div><div class="side">${d.ver > 1 ? `<span class="badge b-mut">versão ${d.ver}</span>` : ''}${d.origem === 'drive' ? '<span class="t2">veio do Drive</span>' : ''}</div></button>`).join('')}</div>` : ''; }).join('') || '<div class="empty" style="margin-top:14px">Nenhum documento ainda.</div>'}`);
  $('#p-novo').onclick = () => anexar(fid);
}
const optTipos = sel => `<option value="">Escolha…</option>` + ORDEM.filter(c => CL.includes(c)).map(c => `<optgroup label="${esc(CLASSE_NOME[c])}">${TIPOS.filter(t => t[2] === c).sort((a, b) => a[1].localeCompare(b[1], 'pt')).map(t => `<option value="${t[0]}" ${t[0] === sel ? 'selected' : ''}>${esc(t[1])}</option>`).join('')}</optgroup>`).join('');
function campoArquivo(cb) { const dz = $('#a-dz'), i = $('#a-arq'); const pega = f => { if (!f) return; dz.querySelector('b').textContent = f.name; dz.querySelector('.note').textContent = fmtTam(f.size) + ' · toque para trocar'; cb(f); };
  dz.onclick = e => { if (e.target !== i) i.click(); }; i.onchange = () => pega(i.files[0]); dz.ondragover = e => { e.preventDefault(); dz.classList.add('on'); }; dz.ondragleave = () => dz.classList.remove('on'); dz.ondrop = e => { e.preventDefault(); dz.classList.remove('on'); pega(e.dataTransfer.files[0]); }; }
const DZ = '<div class="drop" id="a-dz"><input type="file" id="a-arq" hidden><b>Toque para escolher o arquivo</b><div class="note">PDF, Word, Excel ou foto, até 15 MB</div></div>';
function anexar(fid) {
  const f = func(fid); ABERTO = 'novo'; let arq = null;
  sheet(`<div class="top"><h2>Anexar documento</h2><button class="btn sm ghost" id="a-v" type="button">Voltar</button></div><p class="note">${esc(f.nome)}</p>${DZ}
    <label for="a-t">Que documento é</label><select id="a-t">${optTipos()}</select><p class="note" id="a-q"></p><label for="a-d">Data do documento (opcional)</label><input type="date" id="a-d"><div class="actions"><button class="btn primary big" id="a-ok" type="button">Anexar</button></div>`);
  const quem = () => { const t = tipoDe($('#a-t').value); $('#a-q').textContent = !t ? '' : ({ sst: 'Vê quem é da Segurança do Trabalho, do RH e da gestão.', rh: 'Vê quem é do RH e da gestão.', saude: 'Vê quem é do RH e da gestão.', sal: 'Vê só quem tem permissão de salário.' })[t.classe]; };
  campoArquivo(x => { arq = x; const t = tipoPeloNome(x.name); if (t && !$('#a-t').value && CL.includes(t.classe)) { $('#a-t').value = t.id; quem(); } }); $('#a-t').onchange = quem; $('#a-v').onclick = () => pessoa(fid);
  $('#a-ok').onclick = async e => { const t = tipoDe($('#a-t').value), b = e.target; if (!arq) return toast('Escolha o arquivo.', 'bad'); if (!t) return toast('Diga que documento é.', 'bad'); b.disabled = true; b.textContent = 'Enviando…';
    try { const a = await gravarArquivo(arq, t.classe, p => b.textContent = `Enviando… ${p}%`); await criar({ funcionarioId: fid, funcNome: f.nome, tipo: t.id, tipoNome: t.nome, classe: t.classe, nome: arq.name, data: $('#a-d').value, arq: a }); toast(COPIA ? 'Anexado. O robô copia para o Drive na próxima passada.' : 'Anexado.', 'ok'); pessoa(fid); }
    catch (er) { console.error(er); erroDe(er, 'Não foi possível anexar. Verifique a internet e tente de novo.'); b.disabled = false; b.textContent = 'Tentar de novo'; } };
}
function documento(id) {
  const d = D.docs.get(id); if (!d) return fechar(); ABERTO = 'd:' + id; VELHO = false; const H = (d.hist || []).slice().reverse();
  sheet(`<div class="top"><h2>${esc(d.tipoNome)}</h2><button class="btn sm ghost" id="d-v" type="button">Voltar</button></div><div id="d-aviso" data-mov="${d.mov}"></div>
    <div class="card"><dl class="kv"><dt>Funcionário</dt><dd>${esc(d.funcNome)}</dd><dt>Arquivo</dt><dd>${esc(d.nome)} (${fmtTam(d.arq.tam)})</dd>${d.data ? `<dt>Data</dt><dd>${fmtD(d.data)}</dd>` : ''}<dt>Quem vê</dt><dd>${classeBadge(d.classe)}</dd><dt>Anexado</dt><dd>${esc(d.por)}, ${fmtDH(d.criadoEm)}</dd><dt>Última mudança</dt><dd>${esc(d.atualizadoPor)}, ${fmtDH(d.atualizadoEm)}</dd></dl>
    <div class="actions"><button class="btn primary" id="d-ab" type="button">Abrir</button><button class="btn ghost" id="d-tr" type="button">Trocar arquivo</button></div></div>
    ${H.length ? `<div class="card"><p class="ct">Versões anteriores</p>${H.map((h, i) => `<div class="lin"><div class="main">Versão ${h.ver}<div class="t2">${esc([h.arq.nome, h.por, fmtDH(h.em)].filter(Boolean).join(' · '))}</div></div><button class="btn sm ghost" data-hv="${i}" type="button">Abrir</button><button class="btn sm ghost" data-hr="${i}" type="button">Usar esta</button></div>`).join('')}</div>` : ''}
    <div class="card"><label for="d-t" style="margin-top:0">Corrigir o tipo</label><select id="d-t">${optTipos(d.tipo)}</select><div class="actions"><button class="btn sm ghost" id="d-ts" type="button">Salvar tipo</button><button class="btn sm danger" id="d-ex" type="button">Excluir</button></div></div>`);
  const feito = async (acao, up, det, ok) => { try { await mudar(d, acao, up, det); toast(ok, 'ok'); pessoa(d.funcionarioId); } catch (e) { console.error(e); erroDe(e, 'Não foi possível gravar.'); } };
  const versao = a => ({ arq: a, nome: a.nome, ver: d.ver + 1, hist: [...(d.hist || []), { ver: d.ver, arq: d.arq, por: d.atualizadoPor || d.por, em: d.atualizadoEm || d.criadoEm }] });
  $('#d-v').onclick = () => pessoa(d.funcionarioId); $('#d-ab').onclick = () => abrir(d.arq, d.classe, d.funcNome); $$('[data-hv]').forEach(b => b.onclick = () => abrir(H[+b.dataset.hv].arq, d.classe, d.funcNome));
  $$('[data-hr]').forEach(b => b.onclick = () => { const h = H[+b.dataset.hr]; if (confirm(`Voltar a usar a versão ${h.ver}? A atual continua guardada.`)) feito('voltou uma versão', versao(h.arq), 'versão ' + h.ver, 'Versão trocada.'); });
  $('#d-tr').onclick = () => { const inp = document.createElement('input'); inp.type = 'file'; inp.onchange = async () => { const f = inp.files[0]; if (!f) return; const b = $('#d-tr'); if (b) { b.disabled = true; b.textContent = 'Enviando…'; } try { if (f.size <= MAX_APP && md5(new Uint8Array(await f.arrayBuffer())) === d.arq.md5) throw { meu: 1, message: 'É o mesmo arquivo que já está aqui.' }; const a = await gravarArquivo(f, d.classe); await mudar(d, 'trocou o arquivo', versao(a), 'versão ' + (d.ver + 1)); toast('Trocado. A versão anterior continua guardada.', 'ok'); pessoa(d.funcionarioId); } catch (e) { console.error(e); erroDe(e, 'Não foi possível trocar.'); if (b) { b.disabled = false; b.textContent = 'Trocar arquivo'; } } }; inp.click(); };
  $('#d-ts').onclick = async () => { const t = tipoDe($('#d-t').value); if (!t || t.id === d.tipo) return; if (t.classe !== d.classe && !confirm(`Com esse tipo, passa a valer: ${CLASSE_NOME[t.classe]}. Muda quem vê o documento. Confirmar?`)) return;
    try { if (t.classe !== d.classe) for (const a of [d.arq, ...(d.hist || []).map(h => h.arq)]) await db.doc('pdocfiles/' + a.id).update({ classe: t.classe }); } catch (e) { return erroDe(e, 'Não foi possível mudar o tipo.'); } feito('mudou o tipo', { tipo: t.id, tipoNome: t.nome, classe: t.classe }, d.tipoNome + ' → ' + t.nome, 'Tipo corrigido.'); };
  $('#d-ex').onclick = () => { if (confirm('Excluir este documento? Ele sai da pasta e pode ser restaurado em Excluídos.' + (COPIA ? ' No Drive, nada é apagado sem outra confirmação.' : ''))) feito('excluiu', { excluido: { por: MEU, uid: F.uid, em: agora() } }, '', 'Excluído. Dá para restaurar em Excluídos.'); };
}
const OP = { ignorar: 'Não é do portal, ignorar', app: 'Fica a do portal', drive: 'Fica a do Drive', repor: 'Pôr de volta no Drive', tirar: 'Excluir no portal também', manter: 'Deixar no Drive', lixeira: 'Mandar para a lixeira do Drive também', mudar: 'Passar para essa pessoa', voltar: 'Voltar para a pasta certa', mover: 'Mover para a pasta restrita', deixar: 'Deixar onde está', visto: 'Ciente', liberar: 'Está certo, pode continuar' };
function item(id) {
  const x = D.fila.get(id); if (!x) return fechar(); ABERTO = 'q:' + id; const op = x.opcoesDecisao || ['visto'], esc1 = op.includes('escolher'); const sug = x.fid ? func(x.fid).nome : '';
  const at = D.func.slice().sort(porNome);
  sheet(`<div class="top"><h2>${esc(x.texto)}</h2><button class="btn sm ghost" data-x type="button">Fechar</button></div><div class="card"><p style="margin:0"><b>${esc(x.nome || '')}</b></p><p class="note">${esc([x.funcNome, x.novoFid && 'agora na pasta de ' + (func(x.novoFid).nome || 'outra pessoa'), fmtDH(x.criadoEm)].filter(Boolean).join(' · '))}</p>${classeBadge(x.classe)}${x.arq ? '<div class="actions"><button class="btn ghost sm" id="q-ab" type="button">Abrir arquivo</button></div>' : ''}</div>
    ${esc1 ? `<div class="card"><label for="q-f" style="margin-top:0">De quem é</label><input id="q-f" list="q-l" value="${esc(sug)}" placeholder="Digite o nome"><datalist id="q-l">${at.map(f => `<option value="${esc(f.nome)}">`).join('')}</datalist>${(x.opcoes || []).length ? `<p class="note">Pode ser: ${x.opcoes.map(i => esc(func(i).nome)).join(' ou ')}</p>` : ''}<label for="q-t">Que documento é</label><select id="q-t">${optTipos(x.tipo)}</select>${x.classe === 'sal' ? '<label style="display:flex;gap:8px;align-items:center;color:var(--ink)"><input type="checkbox" id="q-s"> Abri e confirmo: não tem salário</label>' : ''}<div class="actions"><button class="btn primary" data-op="escolher" type="button">Colocar na pasta</button></div></div>` : ''}
    <div class="actions" style="flex-direction:column">${op.filter(o => o !== 'escolher').map(o => `<button class="btn ${esc1 || o === 'visto' ? 'ghost' : ['tirar', 'lixeira'].includes(o) ? 'danger' : 'ghost'}" data-op="${o}" type="button">${esc(OP[o] || o)}</button>`).join('')}</div>`);
  const ab = $('#q-ab'); if (ab) ab.onclick = () => abrir(x.arq, x.classe, x.nome);
  $$('[data-op]').forEach(b => b.onclick = async () => { const o = b.dataset.op, d = { op: o, uid: F.uid, por: MEU, em: agora() };
    if (o === 'escolher') { const M = D.func.filter(f => norm(f.nome) === norm($('#q-f').value)); if (M.length !== 1) return toast(M.length ? 'Há duas pessoas com esse nome. Confira no cadastro.' : 'Escolha o funcionário da lista.', 'bad'); if (!$('#q-t').value) return toast('Diga que documento é.', 'bad'); Object.assign(d, { fid: M[0].id, tipo: $('#q-t').value, semSalario: !!($('#q-s') && $('#q-s').checked) }); }
    if (['tirar', 'lixeira'].includes(o) && !confirm('Confirmar: ' + OP[o] + '?')) return; b.disabled = true;
    try { await db.doc('sync_fila/' + id).update({ status: 'decidida', decisao: d }); toast('Anotado. O robô faz na próxima passada.', 'ok'); fechar(); } catch (e) { b.disabled = false; erroDe(e, 'Outra pessoa pode ter decidido antes. Feche e confira.'); } });
}

/* ---------- eventos e escutas ---------- */
document.addEventListener('click', async e => {
  const c = s => e.target.closest(s); let t; if (e.target.id === 'modal' || c('[data-x]')) return fechar(); if ((t = c('#seg [data-tab]'))) { V.tab = t.dataset.tab; V.busca = ''; return render(); } if ((t = c('[data-so]'))) { V.so = t.dataset.so; return render(); }
  if ((t = c('[data-f]'))) return pessoa(t.dataset.f); if ((t = c('[data-d]'))) return documento(t.dataset.d); if ((t = c('[data-q]'))) return item(t.dataset.q);
  if ((t = c('[data-volta]'))) { t.disabled = true; try { await mudar(D.docs.get(t.dataset.volta), 'restaurou', { excluido: null }); toast('Restaurado.', 'ok'); } catch (er) { t.disabled = false; erroDe(er, 'Não foi possível restaurar.'); } return; }
  if ((t = c('[data-lixo]'))) { t.disabled = true; try { await db.restaurar(t.dataset.lixo); toast('Restaurado.', 'ok'); } catch (er) { t.disabled = false; toast(er.message || 'Não foi possível restaurar.', 'bad'); } }
});
/* uma consulta por classe: as regras só respondem quando a pergunta já diz a classe */
function ouvir(col, extra, alvo) { CL.concat(col === 'sync_fila' && ADMIN ? ['doc'] : []).forEach(c => { let q = db.collection(col).where('classe', '==', c); if (extra) q = q.where(...extra); q.onSnapshot(s => { const ids = new Set(s.docs.map(d => d.id)); [...alvo.values()].forEach(x => { if (x._c === c && !ids.has(x.id)) alvo.delete(x.id); }); s.docs.forEach(d => alvo.set(d.id, { ...d.data(), id: d.id, _c: c })); mudouAoVivo(); render(); const m = /^f:(.+)$/.exec(ABERTO); if (m && col === 'pdocs') { const y = $('#sheet').scrollTop; pessoa(m[1]); $('#sheet').scrollTop = y; } }, e => { if (col === 'pdocs' && /permission|insufficient/i.test(str(e && e.message))) { FECHADA = true; fechar(); } }); }); }
/* se o documento aberto mudar por outra pessoa, avisa na hora */
function mudouAoVivo() { const m = /^d:(.+)$/.exec(ABERTO), av = $('#d-aviso'); if (!m || !av || VELHO) return; const d = D.docs.get(m[1]);
  if (d && String(d.mov) !== av.dataset.mov && d.atualizadoPor !== MEU) { VELHO = true; av.innerHTML = `<div class="ro-banner">${esc(d.atualizadoPor)} mudou este documento agora. <button class="link" type="button" data-d="${esc(d.id)}">Ver a versão nova</button></div>`; } }
let pararReg = [];
function ouvirRegistro() { pararReg.forEach(f => f && f()); const G = {}; pararReg = CL.map(c => db.collection('pdoc_log').where('classe', '==', c).where('mes', '==', V.mes).onSnapshot(s => { G[c] = s.docs.map(d => ({ ...d.data(), id: d.id })); D.reg = Object.values(G).flat().sort((a, b) => str(b.em).localeCompare(str(a.em))); if (V.tab === 'reg') render(); }, er => console.warn(er))); }
(async () => {
  db = await claude.use('db'); F = window.__FB || {}; MEU = F.nome || ''; const p = F.perfil || {}; ADMIN = p.papel === 'admin'; GESTOR = ['admin', 'gestao', 'gerente'].includes(p.papel);
  CL = F.papel === 'sst' ? ['sst'] : ['sst', 'rh', 'saude']; if (p.verSalarios === true) CL.push('sal');
  db.cached('funcionarios', L => { D.func = L; if (!ABERTO) render(); }, () => {}); ouvir('pdocs', null, D.docs); if (COPIA) ouvir('sync_fila', ['status', '==', 'aberta'], D.fila);
  if (ADMIN) db.collection('lixeira').where('restauradoEm', '==', null).onSnapshot(s => { D.lixo = s.docs.map(d => ({ ...d.data(), id: d.id })).sort((a, b) => str(b.em).localeCompare(str(a.em))); if (V.tab === 'exc') render(); }, () => {});
  const c = $('#conn'); c.textContent = 'Online'; c.className = 'conn ok'; render(); const f = new URLSearchParams(location.search).get('f'); if (f) setTimeout(() => func(f).id && pessoa(f), 1500);
})();
