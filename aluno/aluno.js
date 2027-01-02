/* Portal do aluno: cursos on-line por módulo (materiais + prova), padrões operacionais para ler e assinar, e os treinamentos da pessoa. */
"use strict";
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = v => v == null ? '' : String(v);
const num = v => { const n = typeof v === 'number' ? v : parseFloat(str(v)); return isFinite(n) ? n : 0; };
const z2 = n => String(n).padStart(2, '0');
const hoje = () => { const d = new Date(); return d.getFullYear() + '-' + z2(d.getMonth() + 1) + '-' + z2(d.getDate()); };
const fmtD = s => { s = str(s).slice(0, 10); const p = s.split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : '—'; };
const addMonths = (d, m) => { const x = new Date(str(d).slice(0, 10) + 'T12:00:00'); x.setMonth(x.getMonth() + m); return x.getFullYear() + '-' + z2(x.getMonth() + 1) + '-' + z2(x.getDate()); };
let tt; const toast = (t, k) => { const e = $('#toast'); e.textContent = t; e.className = 'show ' + (k || ''); clearTimeout(tt); tt = setTimeout(() => e.className = '', 3400); };
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const ytId = u => { const m = str(u).match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/); return m ? m[1] : ''; };
const LS = {}; const lib = (src, ok) => { if (ok()) return Promise.resolve(); if (!LS[src]) LS[src] = new Promise((r, j) => { const s = document.createElement('script'); s.src = src; s.onload = r; s.onerror = () => { delete LS[src]; j(new Error('lib')); }; document.head.appendChild(s); }); return LS[src]; };

const A = { uid: null, perfil: null, f: null, emp: {}, mats: [], cursos: {}, pads: [], regs: [], trs: [], ext: [], ass: { e: [], f: [] } };
const gate = $('#gate'), app = $('#app');
const showGate = html => { gate.innerHTML = `<div class="gbox"><div class="glogo">${$('#logo').innerHTML}</div>${html}</div>`; gate.hidden = false; };
const gmsg = (t, bad) => { const m = gate.querySelector('.msg'); if (m) { m.textContent = t; m.className = 'msg' + (bad ? ' bad' : ''); } };

/* ---------- entrada ---------- */
/* entrada direta pelo link da admissão: o candidato não digita CPF nem senha */
/* link da turma enviado pelo RH/TST: #t=<treinamento> (entra com a própria senha) ou #c=<login + senha provisória + treinamento> (entra direto) */
/* padrão operacional: #p=<padrão> (ou p dentro de #c=) abre o padrão direto para ler e assinar */
const LINK = (() => { const h = new URLSearchParams(location.hash.slice(1)); const o = { t: h.get('t') || '', m: h.get('m') || '', p: h.get('p') || '', e: h.get('e') ? 'e' : h.get('f') ? 'f' : '', c: null };
  if (h.get('c')) { try { const b = h.get('c').replace(/-/g, '+').replace(/_/g, '/'); o.c = JSON.parse(decodeURIComponent(escape(atob(b + '==='.slice((b.length + 3) % 4))))); if (o.c && o.c.t) o.t = o.c.t; if (o.c && o.c.m) o.m = o.c.m; if (o.c && o.c.p) o.p = o.c.p; } catch (_) { o.c = null; } }
  if (location.hash) try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
  if (o.t || o.m || o.p || o.e) try { sessionStorage.setItem('abrirTrein', o.e ? o.e + ':1' : o.m ? 'm:' + o.m : o.p ? 'p:' + o.p : 't:' + o.t); } catch (_) {}
  return o; })();
function autoLogin() { let a = null; try { a = JSON.parse(localStorage.getItem('alunoAuto') || 'null'); localStorage.removeItem('alunoAuto'); } catch (_) {}
  if (LINK.c && LINK.c.l && LINK.c.s) { const c = LINK.c; LINK.c = null; showGate('<h1>Abrindo o seu treinamento…</h1><p class="msg"></p>');
    API.entrar(c.l, c.s).catch(() => { telaLogin(true); const m = $('#lm'); if (m) m.value = c.l; gmsg('Este link já foi usado (a senha provisória já foi trocada). Entre com o seu login e a senha que você criou. Esqueceu? Fale com o RH.', true); }); return true; }
  if (!a || !a.l || !a.s || Date.now() - a.t > 10 * 60 * 1000) return false; try { sessionStorage.setItem('alunoAutoOk', '1'); } catch (_) {} showGate('<h1>Abrindo os seus treinamentos…</h1><p class="msg"></p>'); API.entrar(a.l, a.s).catch(er => { telaLogin(true); gmsg(er.message || 'Não foi possível entrar.', true); }); return true; }
/* uma tela só para todos: CPF (ou matrícula) e senha. Na primeira vez a senha são os 5 primeiros números do CPF e, em seguida, a pessoa é obrigada a criar a dela.
   Quem já criou a senha entra com a dela. O Firebase bloqueia por um tempo quem erra muitas vezes. */
function telaLogin(semAuto) {
  if (!semAuto && autoLogin()) return;
  showGate(`<h1>Meus treinamentos</h1><p class="gsub">Entre com o seu CPF e a sua senha.</p>
    <p class="dica"><b>Primeira vez aqui?</b> A senha são os <b>5 primeiros números do seu CPF</b>. Em seguida você cria a sua.</p>
    <form id="lf"><label for="lm">CPF (ou matrícula)</label><input id="lm" inputmode="numeric" autocomplete="username" maxlength="20" required>
    <label for="ls">Senha</label><input id="ls" type="password" autocomplete="current-password" required>
    <button class="btn primary" type="submit">Entrar</button></form>
    <p class="msg"></p>
    <p class="note" style="margin-top:12px">Esqueceu a senha que criou? Fale com o RH ou com o técnico de segurança.</p>`);
  $('#lf').onsubmit = async e => { e.preventDefault(); const b = $('#lf .btn'); b.disabled = true; gmsg('Entrando…'); try { await API.entrar($('#lm').value.trim(), $('#ls').value); } catch (er) { b.disabled = false; gmsg(er.message || 'Não foi possível entrar.', true); } };
}
function telaTrocar() {
  showGate(`<h1>Crie a sua senha</h1><p class="gsub">${A.perfil.aluno === true ? 'Crie uma senha só sua, com 8 ou mais caracteres, letra e número. Ela vale para os cursos e para o portal da equipe.' : 'Crie uma senha só sua, com 6 ou mais letras ou números. A partir de agora só ela abre o seu acesso: os números do CPF não abrem mais.'}</p>
    <form id="tf">${API.temSenhaAtual() ? '' : '<label for="t0">Senha com que você entrou agora (' + (A.perfil.aluno === true ? 'a provisória que você recebeu' : 'os 5 primeiros números do CPF ou a que o RH passou') + ')</label><input id="t0" type="password" autocomplete="current-password" required>'}<label for="t1">Nova senha</label><input id="t1" type="password" autocomplete="new-password" minlength="6" required>
    <label for="t2">Repita a nova senha</label><input id="t2" type="password" autocomplete="new-password" minlength="6" required>
    <button class="btn primary" type="submit">Salvar senha</button></form><p class="msg"></p>`);
  $('#tf').onsubmit = async e => { e.preventDefault(); const a = $('#t1').value, b = $('#t2').value;
    if (A.perfil.aluno === true && (a.length < 8 || !/[a-zA-Z]/.test(a) || !/\d/.test(a))) return gmsg('Use 8 ou mais caracteres, com letra e número.', true); if (a.length < 6) return gmsg('Use pelo menos 6 caracteres.', true); if (a !== b) return gmsg('As senhas não são iguais.', true); if (/^\d{6}$/.test(a) && new Set(a).size < 3) return gmsg('Senha fácil demais. Escolha outra.', true);
    if (API.senhaRepetida(a, $('#t0') ? $('#t0').value : '') || a === str(A.perfil.login)) return gmsg('Não use o CPF, a matrícula nem a senha provisória. Escolha uma senha só sua.', true);
    gmsg('Salvando…'); try { await API.trocarSenha(a, A.uid, $('#t0') ? $('#t0').value : '', A.perfil.funcionarioId); A.perfil.trocarSenha = false; A.pedirFoto = true; gate.hidden = true; carregar(); } catch (er) { gmsg(er.message, true); } };
}
function telaBloq(t) { showGate(`<h1>Acesso não liberado</h1><p class="gsub">${t}</p><button class="btn ghost" id="bo" type="button">Sair</button>`); $('#bo').onclick = () => API.sair(); }
$('#out').onclick = () => { if ($('#out').dataset.a) { delete $('#out').dataset.a; $('#out').textContent = 'Sair'; sairApp(); return; } $('#out').dataset.a = 1; $('#out').textContent = 'Tocar de novo'; setTimeout(() => { delete $('#out').dataset.a; $('#out').textContent = 'Sair'; }, 3000); };

function iniciar() {
  API.onUser(async u => {
    pararTimer(); A.uid = null; A.perfil = null; app.innerHTML = ''; A.semFoto = undefined; A.pedirFoto = false;
    if (!u) { $('#out').hidden = true; return telaLogin(); }
    if (LINK.c && LINK.c.l) { API.sair(); return; }
    if (!u.perfil) return telaBloq(u.erro || 'Seu acesso não foi encontrado. Fale com o RH.');
    if (u.perfil.papel !== 'funcionario' && u.perfil.aluno !== true) return telaBloq('Esta página é para os funcionários fazerem os cursos. A equipe usa o portal PREVINE. <a href="../">Ir para o portal</a>');
    if (u.perfil.ativo === false) return telaBloq('Seu acesso foi desativado. Fale com o RH.');
    A.uid = u.uid; A.perfil = u.perfil; $('#out').hidden = false;
    if (u.perfil.trocarSenha) return telaTrocar(); /* também na entrada pelo link da admissão: a senha provisória nunca fica valendo */
    gate.hidden = true; carregar();
  });
}
if (window.API) iniciar(); else window.addEventListener('api-pronta', iniciar, { once: true });

/* ---------- dados ---------- */
async function carregar(depois) {
  /* logo depois de uma publicação, a página guardada no celular pode ainda não trazer o cadastro.js: abre de novo uma vez */
  if (typeof lerCadastro !== 'function' || typeof GUARDA !== 'object' || !API.situacaoItens) { let ja = ''; try { ja = sessionStorage.getItem('reabriu'); sessionStorage.setItem('reabriu', '1'); } catch (_) { ja = '1'; } if (!ja) return location.reload(); }
  app.innerHTML = '<div class="empty">Carregando…</div>';
  try {
    const fid = A.perfil.funcionarioId;
    const [f, emp, mats, pads, regs, trs, ext, epis, ferr] = await Promise.all([API.funcionario(fid), API.empresa(), API.matriculas(fid), API.padroes(), API.regsPadrao(fid), API.treinamentos(fid), API.externos(fid).catch(() => []), API.paraAssinar('entregas', fid).catch(() => []), API.paraAssinar('cautelas', fid).catch(() => [])]);
    Object.assign(A, { f: f || {}, emp: emp || {}, mats, pads, regs, trs, ext, ass: { e: ordAss('e', epis), f: ordAss('f', ferr) }, lidoEm: Date.now() });
    enviarGuardadas(); /* o que foi assinado sem internet: vai agora, sem segurar a abertura */
    for (const m of mats) if (!A.cursos[m.cursoId]) A.cursos[m.cursoId] = await API.curso(m.cursoId);
    if (A.emp.nome) $('#emp').textContent = A.emp.nome;
    if (/^data:image\/(png|jpeg);base64,/.test(str(A.emp.logo))) { const l = $('#logo'); l.classList.add('img'); l.innerHTML = `<img src="${A.emp.logo}" alt="Logo">`; }
    /* o que falta no cadastro (cadastro.js). A foto é pedida a todos os ativos, também a quem já tem uma antiga (quem está em admissão já manda a selfie no link da contratação) */
    if (A.semFoto === undefined) { const ft = A.f.ativo !== false && A.f.id ? API.pedeFoto(fid) : ''; await lerCadastro(fid); A.semFoto = await ft || ''; const nova = A.pedirFoto; A.pedirFoto = false; if (!depois) return trilha(nova); }
    (depois || home)();
  } catch (e) { app.innerHTML = `<div class="card"><p>Não foi possível carregar: ${esc(API.errPt ? API.errPt(e) : e.message)}</p><button class="btn primary" onclick="location.reload()">Tentar de novo</button></div>`; }
}
const subs = () => Array.isArray(A.f.subareas) ? A.f.subareas : [];
function padsPendentes() {
  return A.pads.filter(p => p.ativo !== false && !(p.exc || []).includes(A.f.id) && ((p.inc || []).includes(A.f.id) || (p.subIds || []).some(s => subs().includes(s)))).map(p => {
    const L = A.regs.filter(r => r.padraoId === p.id).sort((a, b) => str(b.data).localeCompare(str(a.data))); const at = L.find(r => str(r.rev) === str(p.rev));
    const st = at ? (num(p.reciclMeses) && addMonths(at.data, num(p.reciclMeses)) < hoje() ? 'recicl' : 'ok') : L.length ? 'rev' : 'pend';
    return { p, st, r: at || L[0] };
  });
}
const modOk = (m, md) => !!(((m.prog || {})[md.id] || {}).ok);
function cursoInfo(m) { const c = A.cursos[m.cursoId] || { mods: [] }; const n = (c.mods || []).length, ok = (c.mods || []).filter(md => modOk(m, md)).length; return { c, n, ok }; }

/* ---------- início ---------- */
function home() {
  pararTimer(); window.scrollTo(0, 0);
  const P = padsPendentes(); const pend = P.filter(x => x.st !== 'ok');
  const cursos = A.mats.filter(m => A.cursos[m.cursoId] && A.cursos[m.cursoId].ativo !== false);
  const ult = {}; A.trs.filter(r => str(r.inicio) <= hoje()).forEach(r => { const k = r.norma || r.tipoNome; if (!ult[k] || str(ult[k].termino) < str(r.termino)) ult[k] = r; });
  const val = r => !r.validade ? '<span class="badge b-mut">Sem validade</span>' : r.validade < hoje() ? `<span class="badge b-bad">Vencido ${fmtD(r.validade)}</span>` : `<span class="badge b-ok">Válido até ${fmtD(r.validade)}</span>`;
  const tAss = treinosParaAssinar();
  app.innerHTML = `<h1 id="ini">Olá, ${esc(str(A.f.nome || A.perfil.nome).split(' ')[0])}</h1><p class="note" style="margin:0">${esc([A.f.matricula, A.f.funcao].filter(Boolean).join(' · '))}</p>${A.perfil.papel !== 'funcionario' ? '<a class="btn ghost" id="h-eq" href="../" style="display:block;text-align:center;text-decoration:none;margin:10px 0">Ir para o portal da equipe</a>' : ''}
    ${FALTA.foto() ? '<div class="card" style="border-color:var(--warn,#f2a900)"><b>📷 ' + (A.semFoto === 'outra' ? 'Tire outra foto' : 'Falta a sua foto') + '</b><p class="note" style="margin:4px 0 8px">' + (A.semFoto === 'outra' ? 'A que você mandou não serviu. ' : '') + 'Ela vai para o seu cadastro e para a sua etiqueta de bloqueio e, depois, vai servir para o ponto por foto.</p><button class="btn primary" style="margin:4px 0" id="h-foto" type="button">Tirar a foto</button></div>' : ''}
    ${cartaoGuardadas()}${cartaoAss('e')}${cartaoAss('f')}
    ${cartaoCadastro()}
    ${tAss.length ? `<div class="card" style="border-color:var(--warn,#f2a900)"><b>✍️ Treinamento para assinar</b><p class="note" style="margin:4px 0 8px">Leia o conteúdo e assine a lista de presença e o certificado.</p>${tAss.map(r => `<button class="btn primary" style="margin:4px 0" data-tr="${esc(r.id)}">${esc(r.norma || r.tipoNome)} · ${fmtD(r.termino)}</button>`).join('')}</div>` : ''}
    ${(() => { const pa = cursos.filter(precisaAssinar); return pa.length ? `<div class="card" style="border-color:var(--warn,#f2a900)"><b>✍️ Certificado para assinar</b><p class="note" style="margin:4px 0 8px">Você concluiu ${pa.length > 1 ? pa.length + ' cursos' : 'um curso'} e falta assinar o certificado.</p>${pa.map(m => `<button class="btn primary" style="margin:4px 0" data-ac="${esc(m.id)}">Assinar · ${esc(cursoInfo(m).c.nome)}</button>`).join('')}</div>` : ''; })()}<h3>Cursos</h3>${cursos.length ? cursos.map(m => { const { c, n, ok } = cursoInfo(m); const st = m.concluidoEm ? (c.pratica && !m.praticaOk ? '<span class="badge b-info">Falta a prática presencial</span>' : !m.assinCert ? '<span class="badge b-warn">Falta assinar o certificado</span>' : '<span class="badge b-ok">Concluído</span>') : m.prazo && m.prazo < hoje() ? `<span class="badge b-bad">Prazo vencido ${fmtD(m.prazo)}</span>` : m.prazo ? `<span class="badge b-warn">Até ${fmtD(m.prazo)}</span>` : '';
      return `<button class="item" data-c="${esc(m.id)}"><div class="ico">🎓</div><div class="main"><div class="t1">${esc(c.nome)}</div><div class="t2">${ok} de ${n} módulo(s) ${st}</div><div class="bar"><i style="width:${n ? Math.round(ok / n * 100) : 0}%"></i></div></div></button>`; }).join('') : '<div class="empty">Nenhum curso liberado para você.</div>'}
    <h3>Padrões e checklists para assinar (${pend.length})</h3>${pend.length ? pend.map(x => `<button class="item" data-p="${esc(x.p.id)}"><div class="ico">${x.p.tipo === 'checklist' ? '✅' : '📄'}</div><div class="main"><div class="t1">${esc(x.p.codigo)} · ${esc(x.p.titulo)}</div><div class="t2">${x.p.tipo === 'checklist' ? 'Checklist · ' : ''}Revisão ${esc(x.p.rev)} ${x.st === 'rev' ? '<span class="badge b-warn">Revisão nova</span>' : x.st === 'recicl' ? '<span class="badge b-warn">Reciclagem</span>' : '<span class="badge b-bad">Pendente</span>'}</div></div></button>`).join('') : '<div class="empty">Nada pendente. 👍</div>'}
    ${P.filter(x => x.st === 'ok').length ? `<h3>Padrões e checklists assinados</h3>${P.filter(x => x.st === 'ok').map(x => `<div class="item" style="cursor:default"><div class="main"><div class="t1">${esc(x.p.codigo)} · ${esc(x.p.titulo)}</div><div class="t2">Revisão ${esc(x.p.rev)} · assinado em ${fmtD(x.r.data)}</div></div><span class="badge b-ok">OK</span></div>`).join('')}` : ''}
    <h3>Meus treinamentos</h3>${Object.values(ult).length || A.ext.length ? Object.values(ult).map(r => `<div class="item" style="cursor:default"><div class="main"><div class="t1">${esc(r.norma || r.tipoNome)}</div><div class="t2">${esc(r.tipoNome)} · ${fmtD(r.termino)}</div></div>${val(r)}</div>`).join('') + A.ext.map(r => `<div class="item" style="cursor:default"><div class="main"><div class="t1">${esc(r.tipo)}</div><div class="t2">${esc(r.entidade || '')} · ${fmtD(r.termino)}</div></div>${val(r)}</div>`).join('') : '<div class="empty">Nenhum treinamento registrado.</div>'}${meusDados()}`;
  ligarCadastro(); ligarGuardadas();
  $$('#app [data-ass]').forEach(b => b.onclick = () => abrirAss(b.dataset.ass));
  if ($('#h-foto')) $('#h-foto').onclick = () => telaFoto(false);
  $$('#app [data-c]').forEach(b => b.onclick = () => abrirCurso(b.dataset.c));
  $$('#app [data-ac]').forEach(b => b.onclick = () => assinarCert(b.dataset.ac));
  $$('#app [data-tr]').forEach(b => b.onclick = () => abrirTreino(b.dataset.tr));
  const alvo = (() => { try { const t = sessionStorage.getItem('abrirTrein'); sessionStorage.removeItem('abrirTrein'); return t; } catch (_) { return ''; } })();
  if (alvo) { const [k, id] = alvo.includes(':') ? [alvo.slice(0, 1), alvo.slice(2)] : ['t', alvo];
    if (ASSINA[k]) { if (pendAss(k).length) return abrirAss(k); toast(ASSINA[k].nada, 'ok'); }
    if (k === 'm' && A.mats.some(m => m.id === id && A.cursos[m.cursoId])) return abrirCurso(id);
    if (k === 't' && A.trs.some(r => r.id === id)) return abrirTreino(id);
    if (k === 'p') { const x = P.find(y => y.p.id === id); if (x && x.st !== 'ok') return abrirPadrao(id); if (x) toast('Você já assinou este padrão. Obrigado!', 'ok'); else toast('Este padrão não está liberado para você. Fale com o RH.', 'bad'); }
    else if (!ASSINA[k]) toast('Este treinamento não está no seu cadastro. Fale com o RH.', 'bad'); }
  $$('#app [data-p]').forEach(b => b.onclick = () => abrirPadrao(b.dataset.p));
}

/* ---------- EPI recebido (NR-06) e ferramenta retirada: confere os itens e assina uma vez. A entrega já está registrada; aqui entra só a assinatura e a data dela ---------- */
const diaDe = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.getFullYear() + '-' + z2(d.getMonth() + 1) + '-' + z2(d.getDate()); };
/* o que se assina a distância: e = EPI recebido, f = ferramenta retirada. A mesma tela serve aos dois */
const ASSINA = {
  e: { col: 'entregas', img: 'assinatura', nome: e => e.epiNome, ic: '🦺', tit: 'EPI para assinar', ok: 'EPI assinado', ja: 'Este EPI já estava assinado. Obrigado!', nada: 'Você não tem EPI para assinar. Obrigado!', marque: 'Marque a declaração de que recebeu os EPIs.', erro: 'Faltou algum item ou tem algo errado? Não assine e fale com o almoxarifado ou com o técnico de segurança.',
    n: L => L.length, qtd: n => n === 1 ? '1 item' : n + ' itens', frase: n => `Você recebeu ${n === 1 ? '1 item' : n + ' itens'} de EPI. Confira e assine.`, quando: e => e.data,
    termo: 'declaro que recebi gratuitamente os EPIs listados acima, em perfeito estado, e que fui orientado sobre seu uso correto, guarda, conservação e higienização, conforme a NR-6. Comprometo-me a usá-los apenas para a finalidade a que se destinam e a comunicar qualquer alteração que os torne impróprios para uso.',
    cartoes: L => [...new Set(L.map(e => diaDe(e.data)))].map(d => [`Recebido em ${fmtD(d)}`, L.filter(e => diaDe(e.data) === d).map(e => [e.epiNome, [e.ca ? 'CA ' + e.ca : '', e.tamanho ? 'Tamanho ' + e.tamanho : ''], (num(e.qtd) || 1) + ' un.'])]) },
  f: { col: 'cautelas', img: 'assinaturaRetirada', nome: c => (c.itens || []).map(i => i.descricao).join(', '), ic: '🔧', tit: 'Ferramenta para assinar', ok: 'Ferramenta assinada', ja: 'Esta ferramenta já estava assinada. Obrigado!', nada: 'Você não tem ferramenta para assinar. Obrigado!', marque: 'Marque a declaração de que recebeu as ferramentas.', erro: 'Faltou alguma ferramenta ou tem algo errado? Não assine e fale com o almoxarifado.',
    n: L => L.reduce((a, c) => a + (c.itens || []).length, 0), qtd: n => n === 1 ? '1 ferramenta' : n + ' ferramentas', frase: n => `Você retirou ${n === 1 ? '1 ferramenta' : n + ' ferramentas'}. Confira e assine.`, quando: c => c.retiradaEm,
    termo: 'declaro que recebi as ferramentas listadas acima em perfeito estado de conservação e funcionamento, comprometendo-me a utilizá-las somente para o serviço, zelar pela sua guarda e devolvê-las ao almoxarifado no prazo combinado ou quando solicitado. Estou ciente de que perda ou dano por mau uso deverá ser comunicado imediatamente.',
    cartoes: L => L.map(c => [`Retirada em ${fmtD(diaDe(c.retiradaEm))}${c.previsaoDevolucao ? ' · devolver até ' + fmtD(c.previsaoDevolucao) : ''}`, (c.itens || []).map(i => [i.descricao, ['Código ' + str(i.codigo), c.os ? 'OS / local: ' + c.os : ''], i.devolvido ? 'Já devolvida' : 'Com você'])]) }
};
/* o que já foi assinado e está guardado para enviar (guardadas.js) não é pedido de novo */
const pendAss = k => (A.ass[k] || []).filter(e => !GUARDA.tem(k, e.id));
const ordAss = (k, L) => L.sort((a, b) => str(ASSINA[k].quando(a)).localeCompare(str(ASSINA[k].quando(b))) || str(a.epiNome || a.numero).localeCompare(str(b.epiNome || b.numero), 'pt'));
const cartaoAss = k => { const T = ASSINA[k], L = pendAss(k); return L.length ? `<div class="card" style="border-color:var(--warn,#f2a900)"><b>${T.ic} ${T.tit}</b><p class="note" style="margin:4px 0 8px">${T.frase(T.n(L))}</p><button class="btn primary" style="margin:4px 0" data-ass="${k}" type="button">Conferir e assinar</button></div>` : ''; };
function abrirAss(k) {
  const T = ASSINA[k]; if (!pendAss(k).length) return home(); pararTimer(); window.scrollTo(0, 0); const L = pendAss(k).slice();
  app.innerHTML = `<button class="back" id="bk">‹ Início</button><h2>${T.tit}</h2><p class="note" style="margin-top:-6px">Confira o que você ${k === 'f' ? 'retirou' : 'recebeu'} e assine no fim.</p>
    ${T.cartoes(L).map(([tit, I]) => `<div class="card"><b>${esc(tit)}</b>${I.map(([nome, det, un]) => `<div style="display:flex;gap:10px;align-items:flex-start;border-top:1px solid var(--line);padding-top:10px;margin-top:10px"><div style="flex:1;min-width:0"><div class="t1">${esc(nome)}</div><div class="t2">${det.filter(Boolean).map(esc).join(' · ')}</div></div><span class="badge b-mut">${esc(un)}</span></div>`).join('')}</div>`).join('')}
    <p class="note">${T.erro}</p>
    <div class="card"><b>Assinar</b><label style="display:flex;gap:10px;align-items:flex-start;margin:10px 0;font-size:15px;color:var(--ink)"><input type="checkbox" id="ep-li" style="width:22px;height:22px;flex:none;margin:1px 0 0"> <span>Eu, <b>${esc(A.f.nome)}</b>, ${T.termo}</span></label>
      <p class="note" style="margin-bottom:4px">Assine com o dedo no quadro:</p><div id="ep-pad"></div><button class="btn primary" id="ep-go" type="button">Assinar</button></div>`;
  $('#bk').onclick = home; const pd = padAss($('#ep-pad'));
  $('#ep-go').onclick = async () => {
    if (!$('#ep-li').checked) return toast(T.marque, 'bad'); if (pd.vazio()) return toast('Faça a sua assinatura no quadro.', 'bad');
    const b = $('#ep-go'); b.disabled = true; b.textContent = 'Salvando…';
    /* guarda no aparelho antes de enviar: se a internet cair ou o app fechar no meio, a assinatura não se perde */
    const g = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), fid: A.perfil.funcionarioId, uid: A.uid, k, ids: L.map(e => e.id), nomes: Object.fromEntries(L.map(e => [e.id, str(T.nome(e))])), n: T.n(L), img: pd.img(), em: new Date().toISOString() };
    GUARDA.curso.add(g.id); const guardou = GUARDA.por(g); let res = navigator.onLine === false ? 'sem' : await enviarUma(g, true); GUARDA.curso.delete(g.id); if (A.uid !== g.uid) return;
    if (res === 'sem' && guardou) { if (b.isConnected) telaGuardada(g); return; }
    const saiu = !b.isConnected;
    if (Array.isArray(res)) { if (guardou) GUARDA.avisa(g.id, res.concat(FORA)); else toast(res[0], 'bad'); await relerAss(); if (A.uid === g.uid && gate.hidden && (!saiu || $('#ini'))) home(); return; }
    GUARDA.tira(g.id);
    if (res === 'ok') { A.ass[k] = (A.ass[k] || []).filter(e => !L.includes(e)); if (saiu) { toast(T.ok + '. Obrigado!', 'ok'); if ($('#ini') && gate.hidden) home(); } else telaAssOk(k, T.n(L)); return; }
    if (saiu) { toast('A assinatura não foi gravada. Confira e assine de novo.', 'bad'); return; }
    if (res === 'sem') { b.disabled = false; b.textContent = 'Assinar'; return toast('Sem internet, e este celular não deixou guardar a assinatura. Fique nesta tela e tente de novo.', 'bad'); }
    { /* já assinado no balcão, devolvido ou recusado: relê antes de reclamar */ const r = await API.paraAssinar(T.col, A.f.id).catch(() => null); if (r) ordAss(k, r);
      if (r && !r.some(x => L.some(y => y.id === x.id))) { A.ass[k] = r; toast(T.ja, 'ok'); return home(); }
      if (r && r.length !== L.length) { A.ass[k] = r; toast('A lista mudou. Confira e assine de novo.', 'bad'); return abrirAss(k); }
      b.disabled = false; b.textContent = 'Assinar'; toast('Não foi possível salvar. Verifique a internet e tente de novo.', 'bad'); }
  };
}
function telaAssOk(k, n) {
  window.scrollTo(0, 0); const T = ASSINA[k], mais = Object.keys(ASSINA).find(x => pendAss(x).length);
  app.innerHTML = `<div class="card" style="text-align:center;border-color:var(--ok)"><div style="font-size:40px">✅</div><h2 style="margin:4px 0">${T.ok}</h2><p class="note" style="margin:0">${T.qtd(n)} ${k === 'f' ? (n === 1 ? 'assinada' : 'assinadas') : (n === 1 ? 'assinado' : 'assinados')}. Obrigado!</p></div>${mais ? `<button class="btn accent" id="ep-mais" type="button">Falta assinar: ${mais === 'f' ? 'ferramenta' : 'EPI'}</button>` : ''}<button class="btn primary" id="bk" type="button">Ir para o início</button>${cartaoCadastro()}`;
  $('#bk').onclick = home; if (mais) $('#ep-mais').onclick = () => abrirAss(mais); ligarCadastro();
}
/* lembrete tocado com o portal já aberto: o endereço só muda no # e a página não recarrega */
window.addEventListener('hashchange', () => { const m = /^#([ef])=/.exec(location.hash); if (!m) return; try { history.replaceState(null, '', location.pathname + location.search); sessionStorage.setItem('abrirTrein', m[1] + ':1'); } catch (_) {} if (A.uid && gate.hidden) { if (velho()) location.reload(); else carregar(); } });
/* o app fica aberto no celular por horas: de volta à tela de início, busca a versão e as pendências novas. Fora do início não mexe, para não perder prova nem assinatura */
const velho = () => navigator.onLine !== false && Date.now() - (A.lidoEm || 0) > 10 * 60e3;
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && A.uid && gate.hidden && $('#ini') && velho()) location.reload(); });
/* EPI e ferramenta lançados enquanto a pessoa preenchia o cadastro. Sem resposta em 6 segundos, segue com a lista que já tinha */
async function relerAss() { await Promise.all(['e', 'f'].map(async k => { const r = await Promise.race([API.paraAssinar(ASSINA[k].col, A.f.id).catch(() => null), new Promise(ok => setTimeout(() => ok(null), 6000))]); if (r) A.ass[k] = ordAss(k, r); })); }

/* ---------- foto da pessoa: serve para o cadastro, a etiqueta e, depois, o ponto por foto. Câmera da frente; o app escolhe o quadro mais nítido, confere (rosto.js) e recusa foto escura,
   tremida, sem rosto, de lado, cortada ou com mais gente. Depois de 3 recusas dá para enviar assim mesmo (quem revisa decide). Obrigatória para usar o portal (cadastro.js); se a câmera falhar, a tela explica e o RH pode liberar a pessoa. ---------- */
const RUIM = { escura: 'A foto ficou escura. Vá para um lugar mais claro, com a luz de frente para você.', clara: 'A foto ficou clara demais. Saia do sol forte ou da frente da lâmpada.', tremida: 'A foto ficou tremida ou embaçada. Limpe a lente, segure firme e tire outra.',
  sem: 'Não encontrei o seu rosto. Fique de frente, sem capacete, boné, óculos escuros ou máscara.', outros: 'Apareceu mais de uma pessoa. Tire a foto sozinho.', cortado: 'O seu rosto saiu cortado. Afaste um pouco e deixe o rosto inteiro dentro do desenho.', longe: 'O rosto ficou longe. Chegue mais perto.', lado: 'O rosto ficou virado. Olhe de frente para a câmera, com a cabeça reta.' };
function telaFoto(primeira, fim, o = {}) {
  let st = null, foto = '', ruins = 0, vez = 0; const parar = () => { if (st) st.getTracks().forEach(t => t.stop()); st = null; };
  const fechar = () => { vez++; parar(); document.removeEventListener('visibilitychange', volta); }, sair = () => { fechar(); gate.hidden = true; (fim || home)(); };
  const volta = () => { if (document.visibilityState === 'hidden') parar(); else if (!foto && !gate.hidden) camera(); };
  showGate(`${passo(o)}<h1>${primeira ? 'Agora, a sua foto' : 'A sua foto'}</h1><p class="gsub">${A.semFoto === 'outra' ? 'A foto que você mandou não serviu. Tire outra, por favor. ' : ''}Ela vai para o seu cadastro e para a sua etiqueta de bloqueio e, depois, vai servir para o <b>ponto por foto</b>. Capriche!</p>
    <div class="fbox" id="fq"><video id="fv" playsinline muted autoplay></video><img id="fi" alt="Sua foto" hidden><i class="foval" id="fo"></i></div>
    <p class="note" id="fd" style="margin:8px 0 0">Encha o desenho com o rosto, de frente, em lugar claro, sem capacete, boné, óculos escuros ou máscara.</p>
    <p class="msg"></p><button class="btn primary" id="fb" type="button" disabled>Tirar foto</button>
    <label class="btn ghost" id="fl" hidden>Abrir a câmera do celular<input id="fa" type="file" accept="image/*" capture="user" hidden></label>
    <button class="btn accent" id="fu" type="button" hidden>Usar esta foto</button><button class="btn ghost" id="fr" type="button" hidden>Tirar outra</button>
    ${o.obr ? '<button class="link" id="fx" type="button">Não consigo tirar a foto</button><br>' : ''}${btDepois('fp', o)}`);
  const v = $('#fv'); const ver = (id, on) => { $(id).hidden = !on; }; if (window.ROSTO) ROSTO.carregar();
  const modo = (tem, ruim) => { ver('#fv', !tem); ver('#fo', !tem); ver('#fi', tem); ver('#fu', tem && (!ruim || ruins >= 3)); $('#fu').textContent = ruim ? 'Enviar assim mesmo' : 'Usar esta foto'; $('#fu').className = 'btn ' + (ruim ? 'ghost' : 'accent'); ver('#fr', tem); $('#fr').className = 'btn ' + (ruim ? 'primary' : 'ghost'); ver('#fb', !tem && !!st); ver('#fl', !tem && !st); ver('#fd', !tem); };
  async function camera() {
    try { if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw 0; parar();
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1440 }, height: { ideal: 1440 } }, audio: false });
      if (gate.hidden || !v.isConnected) { s.getTracks().forEach(t => t.stop()); return; }
      st = s; v.srcObject = st; await v.play().catch(() => {}); ver('#fq', true); modo(false); $('#fb').disabled = false; gmsg('');
    } catch (e) { parar(); ver('#fq', false); modo(false); gmsg('A câmera não abriu aqui. Toque em “Abrir a câmera do celular”' + (o.obr ? '. Se não der, toque em “Não consigo tirar a foto”.' : ' ou deixe para depois.'), true); }
  }
  const quadro = (o, w, h) => { const k = Math.min(1, 1600 / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(o, 0, 0, c.width, c.height); return c; };
  /* corta em volta do rosto (o rosto ocupa quase metade da largura), no formato 4x5 da etiqueta; até 720x900 e menos de 200 mil caracteres, que é o limite do banco */
  function cortar(c, b) {
    let w = Math.min(c.width, c.height * .8); if (b) w = Math.min(w, Math.max(b.width, b.height * .9) * 2.1); const h = w * 1.25, cx = b ? b.x + b.width / 2 : c.width / 2, cy = b ? b.y + b.height * .47 : c.height / 2;
    const x = Math.max(0, Math.min(c.width - w, cx - w / 2)), y = Math.max(0, Math.min(c.height - h, cy - h * .48));
    for (const [L, q] of [[720, .9], [720, .84], [720, .76], [640, .8], [560, .78], [416, .7], [416, .5]]) { const W = Math.round(Math.min(L, Math.max(416, w))), d = document.createElement('canvas'); d.width = W; d.height = Math.round(W * 1.25); const g = d.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, x, y, w, h, 0, 0, d.width, d.height); const u = d.toDataURL('image/jpeg', q); if (u.length < 195000) return u; }
    throw new Error('grande');
  }
  async function conferir(c) {
    const eu = ++vez; parar(); foto = '-'; ver('#fb', false); ver('#fl', false); gmsg('Conferindo a foto…'); const r = window.ROSTO ? await ROSTO.analisar(c).catch(() => null) : null; if (eu !== vez || gate.hidden) return;
    foto = cortar(c, r && r.caixa); const ruim = (r && r.problema) || ''; if (ruim) ruins++; $('#fi').src = foto; ver('#fq', true); modo(true, ruim); gmsg(ruim ? RUIM[ruim] : 'Boa! Se o rosto estiver nítido, use esta foto.', !!ruim);
  }
  $('#fb').onclick = async () => { if (!v.videoWidth) return; $('#fb').disabled = true; gmsg('Fique parado…'); let m = null, mn = -1;
    for (let i = 0; i < 4 && st; i++) { const c = quadro(v, v.videoWidth, v.videoHeight), n = window.ROSTO ? ROSTO.nitidez(c) : i; if (n > mn) { m = c; mn = n; } await new Promise(k => setTimeout(k, 130)); }
    if (m && !gate.hidden) conferir(m); };
  $('#fa').onchange = async e => { const a = e.target.files[0]; if (!a) return; const u = URL.createObjectURL(a);
    try { const i = await new Promise((ok, er) => { const m = new Image(); m.onload = () => ok(m); m.onerror = er; m.src = u; }); await conferir(quadro(i, i.naturalWidth, i.naturalHeight)); } catch (_) { foto = ''; modo(false); gmsg('Não consegui abrir esta imagem. Tente tirar outra.', true); } finally { URL.revokeObjectURL(u); if ($('#fa')) $('#fa').value = ''; } };
  $('#fr').onclick = () => { foto = ''; camera(); };
  $('#fu').onclick = async () => { const b = $('#fu'); b.disabled = true; gmsg('Enviando…'); const lim = new Promise((_, j) => setTimeout(() => j(0), 40000));
    try { await Promise.race([API.salvarFoto(A.f.id, foto), lim]); A.semFoto = ''; sair(); toast('Foto enviada. Obrigado!', 'ok'); } catch (_) { b.disabled = false; naoSalvou('foto', o, sair); } };
  if ($('#fx')) $('#fx').onclick = () => { fechar(); telaAjuda('foto', () => telaFoto(primeira, fim, o), fim); };
  $('#fp').onclick = o.obr ? () => { fechar(); sairApp(); } : sair; document.addEventListener('visibilitychange', volta); camera();
}

/* ---------- tempo de estudo (conta só com a tela aberta e visível) ---------- */
const TM = { mat: null, seg: 0, h: null, ult: 0 };
function iniciarTimer(matId) {
  if (TM.mat === matId && TM.h) return; pararTimer(); TM.mat = matId; TM.seg = 0; TM.ult = Date.now();
  TM.h = setInterval(() => { const agora = Date.now(); const d = Math.min(5, (agora - TM.ult) / 1000); TM.ult = agora; if (document.visibilityState === 'visible') TM.seg += d; if (TM.seg >= 30) gravarTempo(); }, 1000);
}
function gravarTempo() { const s = Math.round(TM.seg); if (!TM.mat || s < 1) return; TM.seg = 0; const m = A.mats.find(x => x.id === TM.mat); if (m) m.tempo = num(m.tempo) + s; API.somarTempo(TM.mat, s).catch(() => {}); }
function pararTimer() { if (TM.h) { gravarTempo(); clearInterval(TM.h); } TM.h = null; TM.mat = null; }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') gravarTempo(); });
window.addEventListener('pagehide', gravarTempo);

/* quadro de assinatura com o dedo */
function padAss(box) {
  box.innerHTML = `<div style="border:2px dashed #b9c0cb;border-radius:12px;background:#fff;touch-action:none"><canvas style="width:100%;height:160px;display:block"></canvas></div><div style="text-align:right;margin-top:4px"><button class="btn ghost" type="button" style="padding:6px 12px">Limpar</button></div>`;
  const cv = box.querySelector('canvas'), r = window.devicePixelRatio || 1; cv.width = cv.clientWidth * r; cv.height = 160 * r;
  const x = cv.getContext('2d'); x.scale(r, r); x.lineWidth = 2.4; x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = '#14213d';
  let des = false, pts = 0; const pos = e => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  cv.onpointerdown = e => { des = true; cv.setPointerCapture(e.pointerId); x.beginPath(); x.moveTo(...pos(e)); };
  cv.onpointermove = e => { if (!des) return; x.lineTo(...pos(e)); x.stroke(); pts++; };
  cv.onpointerup = cv.onpointercancel = () => { des = false; };
  box.querySelector('button').onclick = () => { x.clearRect(0, 0, cv.width, cv.height); pts = 0; };
  return { vazio: () => pts < 12, img: () => { const o = document.createElement('canvas'); const k = Math.min(1, 600 / cv.width); o.width = Math.round(cv.width * k); o.height = Math.round(cv.height * k); o.getContext('2d').drawImage(cv, 0, 0, o.width, o.height); return o.toDataURL('image/png'); } };
}
/* ---------- treinamento presencial (turma): ler o conteúdo e assinar a lista de presença e o certificado ---------- */
const treinosParaAssinar = () => A.trs.filter(r => r.turma && !r.cursoId && r.origem !== 'historico' && !r.assinAluno && str(r.inicio) && str(r.inicio) <= hoje()).sort((a, b) => str(a.termino).localeCompare(str(b.termino)));
function abrirTreino(id) {
  const r = A.trs.find(x => x.id === id); if (!r) return home(); pararTimer(); window.scrollTo(0, 0);
  const per = r.inicio === r.termino ? `em ${fmtD(r.termino)}` : `no período de ${fmtD(r.inicio)} a ${fmtD(r.termino)}`;
  const itens = str(r.conteudo).split(/\n/).map(x => x.trim()).filter(Boolean);
  const futuro = str(r.inicio) > hoje();
  app.innerHTML = `<button class="back" id="bk">‹ Início</button><h2>${esc(r.tipoNome)}</h2><p class="note" style="margin-top:-6px">${esc(r.norma || '')}</p>
    <div class="card"><dl class="kv"><dt>Carga horária</dt><dd>${num(r.cargaHoraria)}h</dd><dt>Período</dt><dd>${fmtD(r.inicio)}${r.termino !== r.inicio ? ' a ' + fmtD(r.termino) : ''}</dd>${r.local ? `<dt>Local</dt><dd>${esc(r.local)}</dd>` : ''}<dt>Instrutor</dt><dd>${esc(r.instrutor)}${r.instrutorQualif ? ' · ' + esc(r.instrutorQualif) : ''}</dd>${r.validade ? `<dt>Validade</dt><dd>${fmtD(r.validade)}</dd>` : ''}</dl></div>
    <div class="card"><b>Conteúdo do treinamento</b>${itens.length ? `<ol style="margin:8px 0 0;padding-left:20px;line-height:1.5">${itens.map(x => `<li>${esc(x.replace(/^[-•\d.)\s]+/, ''))}</li>`).join('')}</ol>` : '<p class="note">Sem conteúdo cadastrado.</p>'}</div>
    ${r.assinAluno ? `<div class="card" style="border-color:var(--ok)"><b>✓ Assinado em ${fmtD(r.assinAluno.em)}.</b> A empresa inclui as assinaturas do instrutor e do técnico de segurança e arquiva o certificado.</div>`
      : futuro ? `<div class="card">A assinatura abre no dia do treinamento (${fmtD(r.inicio)}).</div>`
      : `<div class="card"><b>Assinar</b><label style="display:flex;gap:10px;align-items:flex-start;margin:10px 0;font-size:15px"><input type="checkbox" id="tr-li" style="margin-top:4px"> <span>Eu, <b>${esc(A.f.nome)}</b>, declaro que participei do treinamento ${esc(r.tipoNome)}, ${per}, com carga horária de ${num(r.cargaHoraria)} horas, e que li o conteúdo acima.</span></label>
      <p class="note">A sua assinatura vai na lista de presença e no certificado abaixo.</p>${previaTreino(r)}<div id="tr-pad"></div><button class="btn primary big" id="tr-go" style="margin-top:10px">Assinar lista de presença e certificado</button></div>`}`;
  $('#bk').onclick = () => home();
  if (!$('#tr-pad')) return;
  const pd = padAss($('#tr-pad'));
  $('#tr-go').onclick = async () => {
    if (!$('#tr-li').checked) return toast('Marque a declaração de que participou e leu o conteúdo.', 'bad');
    if (pd.vazio()) return toast('Faça a sua assinatura no quadro.', 'bad');
    const b = $('#tr-go'); b.disabled = true; b.textContent = 'Salvando…';
    const reg = { img: pd.img(), em: new Date().toISOString(), ua: navigator.userAgent, treino: str(r.tipoNome), forma: 'portal' };
    try { await API.assinarTreino(r.id, reg); r.assinAluno = reg; toast('Assinado! Obrigado.', 'ok'); abrirTreino(r.id); }
    catch (e) { b.disabled = false; b.textContent = 'Assinar lista de presença e certificado'; toast('Não foi possível salvar. Verifique a internet e tente de novo.', 'bad'); }
  };
}
function previaTreino(r) {
  const cpf = str(r.cpf || A.f.cpf); const per = r.inicio && r.inicio !== r.termino ? `no período de ${fmtD(r.inicio)} a ${fmtD(r.termino)}` : `em ${fmtD(r.termino)}`;
  return `<div style="border:3px double #14213d;outline:1px solid #f2a900;outline-offset:-7px;border-radius:6px;background:#fcfaf4;padding:16px 14px;margin:10px 0;text-align:center">
    <div style="font-size:11px;font-weight:700;color:#14213d">${esc(str(A.emp.nome))}</div>${A.emp.cnpj ? `<div style="font-size:10px;color:#6b7280">CNPJ ${esc(A.emp.cnpj)}</div>` : ''}
    <div style="font-family:Georgia,serif;font-size:22px;font-weight:700;color:#14213d;margin-top:8px;letter-spacing:1px">CERTIFICADO</div>
    <div style="font-size:9px;letter-spacing:3px;color:#b47d00;font-weight:700">DE CONCLUSÃO DE TREINAMENTO</div>
    <div style="font-family:Georgia,serif;font-style:italic;font-size:18px;font-weight:700;color:#14213d;margin:10px 0 4px;border-bottom:1px solid #f2a900;padding-bottom:4px">${esc(str(r.nome))}</div>
    <p style="font-size:13px;text-align:justify;text-align-last:center;margin:8px 0">${cpf ? 'CPF ' + esc(cpf) + ', ' : ''}concluiu com aproveitamento o treinamento ${esc(r.tipoNome)}${r.norma ? ' (' + esc(r.norma) + ')' : ''}, com carga horária de ${num(r.cargaHoraria)} horas, realizado ${per}.</p>
    <div style="font-size:10px;color:#6b7280">Prévia para conferência · código ${esc(r.codigo || '')} · as assinaturas do instrutor e do técnico de segurança são incluídas pela empresa</div></div>`;
}
/* ---------- curso ---------- */
/* prévia do certificado (sem as assinaturas da empresa), para o funcionário conferir antes de assinar */
function previaCert(c, m) {
  const cpf = str(A.f.cpf), ini = str(m.inicioCert || m.inicioEm || m.liberadoEm || m.concluidoEm).slice(0, 10), fim = str(m.terminoCert || m.concluidoEm).slice(0, 10);
  const per = ini && ini !== fim ? `no período de ${fmtD(ini)} a ${fmtD(fim)}` : `em ${fmtD(fim)}`;
  return `<div style="border:3px double #14213d;outline:1px solid #f2a900;outline-offset:-7px;border-radius:6px;background:#fcfaf4;padding:16px 14px;margin:10px 0;text-align:center">
    <div style="font-size:11px;font-weight:700;color:#14213d">${esc(str(A.emp.nome))}</div>${A.emp.cnpj ? `<div style="font-size:10px;color:#6b7280">CNPJ ${esc(A.emp.cnpj)}</div>` : ''}
    <div style="font-family:Georgia,serif;font-size:22px;font-weight:700;color:#14213d;margin-top:8px;letter-spacing:1px">CERTIFICADO</div>
    <div style="font-size:9px;letter-spacing:3px;color:#b47d00;font-weight:700">DE CONCLUSÃO DE TREINAMENTO</div>
    <div style="font-family:Georgia,serif;font-style:italic;font-size:18px;font-weight:700;color:#14213d;margin:10px 0 4px;border-bottom:1px solid #f2a900;padding-bottom:4px">${esc(str(A.f.nome))}</div>
    <p style="font-size:13px;text-align:justify;text-align-last:center;margin:8px 0">${cpf ? 'CPF ' + esc(cpf) + ', ' : ''}concluiu com aproveitamento o treinamento ${esc(c.nome)}, com carga horária de ${num(c.cargaHoraria)} horas, realizado ${per}.</p>
    <div style="font-size:10px;color:#6b7280">Prévia para conferência · as assinaturas do instrutor e do técnico de segurança são incluídas pela empresa</div></div>`;
}
function abrirCurso(mid) {
  const m = A.mats.find(x => x.id === mid); if (!m) return home(); const { c, n, ok } = cursoInfo(m);
  if (A.certAgora === mid && precisaAssinar(m)) return assinarCert(mid);
  iniciarTimer(m.id); window.scrollTo(0, 0);
  if (!m.inicioEm) { m.inicioEm = new Date().toISOString(); API.salvarMatricula(m.id, { inicioEm: m.inicioEm }).catch(() => {}); }
  const horas = Math.round(num(m.tempo) / 360) / 10, minH = num(c.minHoras);
  const mods = c.mods || [];
  app.innerHTML = `<button class="back" id="bk">‹ Início</button><h2>${esc(c.nome)}</h2>${c.descricao ? `<p class="note" style="margin-top:-6px">${esc(c.descricao)}</p>` : ''}
    <div class="card"><dl class="kv"><dt>Progresso</dt><dd>${ok} de ${n} módulo(s)</dd><dt>Carga horária</dt><dd>${num(c.cargaHoraria)}h</dd><dt>Seu tempo de estudo</dt><dd>${horas}h${minH ? ` de ${minH}h exigidas` : ''}</dd>${m.prazo ? `<dt>Prazo</dt><dd>${fmtD(m.prazo)}</dd>` : ''}</dl>
    ${c.pratica ? '<p class="note" style="margin-bottom:0">Este curso tem uma parte prática presencial. Depois da teoria, o instrutor marca a prática e o certificado sai.</p>' : ''}</div>
    ${m.concluidoEm ? `<div class="card" style="border-color:var(--ok)"><b>✓ Teoria concluída em ${fmtD(m.concluidoEm)}.</b> ${m.assinCert ? (c.pratica && !m.praticaOk ? `Certificado assinado em ${fmtD(m.assinCert.em)}. Aguarde a convocação para a prática presencial: depois dela o certificado é emitido com as assinaturas do instrutor e do técnico de segurança.` : `Certificado assinado em ${fmtD(m.assinCert.em)}. A empresa inclui as assinaturas do instrutor e do técnico de segurança e arquiva o certificado.`) : c.pratica && !m.praticaOk ? 'Assine o seu certificado abaixo; ele só é emitido depois da prática presencial.' : m.assinCert ? `Certificado assinado em ${fmtD(m.assinCert.em)}. A empresa inclui as assinaturas do instrutor e do técnico de segurança e arquiva o certificado.` : 'Assine o seu certificado abaixo.'}</div>
      ${!m.assinCert ? `<div class="card"><b>Assinar certificado</b><p class="note">Confira os dados do seu certificado. Depois da sua assinatura, a empresa inclui as assinaturas do instrutor e do técnico de segurança e arquiva o documento.</p>${previaCert(c, m)}<div id="cert-pad"></div><button class="btn primary big" id="cert-go" style="margin-top:10px">Assinar certificado</button></div>` : ''}` : ''}
    <h3>Módulos</h3>${mods.map((md, i) => { const pr = (m.prog || {})[md.id] || {}; const lib = i === 0 || modOk(m, mods[i - 1]); const vistos = (md.mats || []).filter(x => (pr.vistos || {})[x.id]).length;
      const trav = md.quiz && !pr.ok && num(pr.tent) >= num(md.quiz.tent);
      const st = pr.ok ? `<span class="badge b-ok">Aprovado${pr.nota != null ? ' · ' + num(pr.nota) + '%' : ''}</span>` : trav ? '<span class="badge b-bad">Sem tentativas: fale com o RH</span>' : !lib ? '<span class="badge b-mut">Termine o módulo anterior</span>' : `<span class="badge b-warn">${vistos}/${(md.mats || []).length} materiais</span>`;
      return `<button class="item" data-m="${i}" ${lib ? '' : 'disabled'}><div class="ico">${pr.ok ? '✅' : lib ? '📘' : '🔒'}</div><div class="main"><div class="t1">${i + 1}. ${esc(md.titulo)}</div><div class="t2">${st}</div></div></button>`; }).join('')}`;
  if ($('#cert-pad')) { const pd = padAss($('#cert-pad')); $('#cert-go').onclick = async () => { if (pd.vazio()) return toast('Faça a sua assinatura no quadro.', 'bad'); const b = $('#cert-go'); b.disabled = true;
    const reg = { img: pd.img(), em: new Date().toISOString(), ua: navigator.userAgent, curso: c.nome };
    try { await API.salvarMatricula(m.id, { assinCert: reg }); m.assinCert = reg; toast('Certificado assinado!', 'ok'); abrirCurso(m.id); } catch (e) { b.disabled = false; toast('Não foi possível salvar. Tente de novo.', 'bad'); } }; }
  $('#bk').onclick = () => { pararTimer(); home(); };
  $$('#app [data-m]').forEach(b => b.onclick = () => { if (!b.disabled) abrirModulo(m.id, +b.dataset.m); });
  verificarConclusao(m).then(() => { if (A.certAgora === m.id) assinarCert(m.id); });
}
function abrirModulo(mid, i) {
  const m = A.mats.find(x => x.id === mid); const { c } = cursoInfo(m); const md = c.mods[i]; const pr = (m.prog || {})[md.id] || {};
  iniciarTimer(m.id); window.scrollTo(0, 0);
  const todos = (md.mats || []).every(x => (pr.vistos || {})[x.id]);
  const trav = md.quiz && !pr.ok && num(pr.tent) >= num(md.quiz.tent);
  const ICO = { pdf: '📄', video: '▶️', texto: '📝', link: '🔗' };
  app.innerHTML = `<button class="back" id="bk">‹ ${esc(c.nome)}</button><h2>${i + 1}. ${esc(md.titulo)}</h2>
    <p class="note" style="margin-top:-6px">Veja todos os materiais. ${md.quiz ? `Depois faça a prova: precisa de ${MIN_EAD}% para passar (${num(md.quiz.tent)} tentativa(s)).` : ''}</p>
    ${(md.mats || []).map((x, j) => `<button class="item" data-x="${j}"><div class="ico">${ICO[x.tipo] || '📄'}</div><div class="main"><div class="t1">${esc(x.titulo)}</div><div class="t2"></div></div>${(pr.vistos || {})[x.id] ? '<span class="badge b-ok">Visto</span>' : '<span class="badge b-warn">Ver</span>'}</button>`).join('')}
    ${pr.ok ? `<div class="card" style="border-color:var(--ok)"><b>✓ Módulo aprovado${pr.nota != null ? ' com ' + num(pr.nota) + '%' : ''}.</b></div>` : md.quiz ? (trav ? '<div class="card" style="border-color:var(--bad)">Você usou todas as tentativas. Fale com o RH para liberar de novo.</div>' : `<button class="btn accent" id="qz" ${todos ? '' : 'disabled'}>${todos ? 'Fazer a prova' : 'Veja todos os materiais para liberar a prova'}</button>${num(pr.tent) ? `<p class="note">Tentativas usadas: ${num(pr.tent)} de ${num(md.quiz.tent)}</p>` : ''}`) : ''}`;
  $('#bk').onclick = () => abrirCurso(m.id);
  $$('#app [data-x]').forEach(b => b.onclick = () => abrirMaterial(m.id, i, +b.dataset.x));
  const q = $('#qz'); if (q) q.onclick = () => prova({ titulo: md.titulo, quiz: Object.assign({}, md.quiz, { min: MIN_EAD }), voltar: () => abrirModulo(m.id, i), fim: async (nota, ok) => {
    const p2 = Object.assign({}, (m.prog || {})[md.id] || {}); p2.tent = num(p2.tent) + 1; p2.nota = nota; if (ok) { p2.ok = true; p2.okEm = new Date().toISOString(); }
    m.prog = Object.assign({}, m.prog, { [md.id]: p2 }); await API.salvarModulo(m.id, md.id, p2); await verificarConclusao(m);
  } });
}
async function marcarVisto(m, md, x) {
  const p2 = Object.assign({ vistos: {} }, (m.prog || {})[md.id] || {}); p2.vistos = Object.assign({}, p2.vistos, { [x.id]: true });
  if (!md.quiz && (md.mats || []).every(y => p2.vistos[y.id])) { p2.ok = true; p2.okEm = new Date().toISOString(); }
  m.prog = Object.assign({}, m.prog, { [md.id]: p2 });
  try { await API.salvarModulo(m.id, md.id, p2); } catch (e) { toast('Não foi possível salvar. Verifique a internet.', 'bad'); throw e; }
  await verificarConclusao(m);
}
/* nota mínima de aprovação nas provas dos módulos dos cursos on-line (definida pelo Gustavo em 11/12/2026) */
const MIN_EAD = 60;
const precisaAssinar = m => { const c = cursoInfo(m).c; return !!(m.concluidoEm && !m.assinCert); };
/* tela de assinatura do certificado: abre sozinha assim que o curso é concluído */
function assinarCert(mid) {
  A.certAgora = null; pararTimer(); window.scrollTo(0, 0);
  const m = A.mats.find(x => x.id === mid); if (!m) return home(); if (!precisaAssinar(m)) return abrirCurso(mid); const { c } = cursoInfo(m);
  app.innerHTML = `<button class="back" id="bk">‹ Depois</button><div class="card" style="text-align:center;border-color:var(--ok)"><div style="font-size:40px">🎓</div><h2 style="margin:4px 0">Curso concluído!</h2><p class="note" style="margin:0">Falta só assinar o seu certificado.</p></div>
    <div class="card"><b>Assinar certificado</b><p class="note">Confira os dados do seu certificado e assine no quadro. Depois, a empresa inclui as assinaturas do instrutor e do técnico de segurança e arquiva o documento.</p>${previaCert(c, m)}<div id="cert-pad"></div><button class="btn primary big" id="cert-go" style="margin-top:10px">Assinar certificado</button></div>`;
  const pd = padAss($('#cert-pad'));
  $('#bk').onclick = () => { toast('O certificado fica pendente até você assinar.', 'bad'); abrirCurso(mid); };
  $('#cert-go').onclick = async () => { if (pd.vazio()) return toast('Faça a sua assinatura no quadro.', 'bad'); const b = $('#cert-go'); b.disabled = true;
    const reg = { img: pd.img(), em: new Date().toISOString(), ua: navigator.userAgent, curso: c.nome };
    try { await API.salvarMatricula(m.id, { assinCert: reg }); m.assinCert = reg; toast('Certificado assinado!', 'ok'); abrirCurso(m.id); } catch (e) { b.disabled = false; toast('Não foi possível salvar. Tente de novo.', 'bad'); } };
}
async function verificarConclusao(m) {
  const { c, n, ok } = cursoInfo(m); if (m.concluidoEm || !n || ok < n) return;
  if (num(c.minHoras) && num(m.tempo) < num(c.minHoras) * 3600) { toast(`Módulos concluídos. Faltam ${Math.ceil((num(c.minHoras) * 3600 - num(m.tempo)) / 360) / 10}h de estudo para concluir o curso.`, 'bad'); return; }
  m.concluidoEm = new Date().toISOString();
  try { await API.salvarMatricula(m.id, { concluidoEm: m.concluidoEm }); toast(c.pratica ? 'Teoria concluída! Aguarde a prática presencial.' : 'Curso concluído! Parabéns.', 'ok'); if (precisaAssinar(m)) A.certAgora = m.id; } catch (e) { m.concluidoEm = null; }
}

/* ---------- materiais ---------- */
function abrirMaterial(mid, i, j) {
  const m = A.mats.find(x => x.id === mid); const { c } = cursoInfo(m); const md = c.mods[i]; const x = md.mats[j];
  const visto = !!((((m.prog || {})[md.id] || {}).vistos || {})[x.id]);
  iniciarTimer(m.id); window.scrollTo(0, 0);
  const minS = 0; /* sem tempo mínimo por material: basta ir até o fim */ const t0 = Date.now(); let fim = false, vidOk = x.tipo !== 'video';
  app.innerHTML = `<button class="back" id="bk">‹ ${esc(md.titulo)}</button><h2>${esc(x.titulo)}</h2><div id="mv"></div>
    <div class="sticky"><button class="btn primary" id="ok" disabled>${visto ? 'Já visto · voltar' : 'Concluí'}</button><p class="note" id="okn" style="text-align:center;margin:6px 0 0"></p></div>`;
  $('#bk').onclick = () => { limpar(); abrirModulo(m.id, i); };
  const mv = $('#mv'); let tick = null;
  const limpar = () => { clearInterval(tick); if (window.__yt) { try { window.__yt.destroy(); } catch (_) {} window.__yt = null; } };
  const upd = () => { const falta = Math.max(0, Math.ceil((minS - (Date.now() - t0) / 1000))); const ok = visto || (falta === 0 && fim && vidOk);
    $('#ok').disabled = !ok; $('#okn').textContent = visto ? '' : !fim ? (x.tipo === 'video' ? 'Assista ao vídeo até o fim.' : 'Vá até o final do material.') : !vidOk ? 'Assista ao vídeo até o fim.' : falta ? `Disponível em ${Math.floor(falta / 60)}:${z2(falta % 60)}` : ''; };
  tick = setInterval(upd, 1000);
  const fimObs = el => { const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { fim = true; upd(); io.disconnect(); } }); io.observe(el); };
  $('#ok').onclick = async () => { if (visto) { limpar(); return abrirModulo(m.id, i); } $('#ok').disabled = true; try { await marcarVisto(m, md, x); limpar(); abrirModulo(m.id, i); } catch (_) { $('#ok').disabled = false; } };
  if (x.tipo === 'texto') { mv.innerHTML = `<div class="card txt">${esc(x.texto)}</div><div id="end" style="height:1px"></div>`; fimObs($('#end')); }
  else if (x.tipo === 'link') { mv.innerHTML = `<div class="card"><p style="margin-top:0">Abra o conteúdo, estude e volte aqui para marcar como concluído.</p><a class="btn accent" href="${esc(/^https:\/\//.test(str(x.url)) ? x.url : '#')}" target="_blank" rel="noopener" id="lk">Abrir conteúdo</a></div>`; $('#lk').addEventListener('click', () => { fim = true; upd(); }); }
  else if (x.tipo === 'video') { fim = true; vidOk = false; video(mv, ytId(x.url), () => { vidOk = true; upd(); }); }
  else verPdf(mv, x.arquivoId, () => { fim = true; upd(); });
  upd();
}
async function verPdf(box, arqId, aoFim) {
  box.innerHTML = '<div class="empty">Abrindo o material…</div>';
  try {
    const a = await API.arquivo(arqId);
    if (/^image\//.test(a.tipo)) { const u = URL.createObjectURL(new Blob([a.bytes], { type: a.tipo })); box.innerHTML = `<div class="pdfv"><img src="${u}" alt=""></div><div id="end" style="height:1px"></div>`; const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { aoFim(); io.disconnect(); } }); io.observe($('#end')); return; }
    await lib('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js', () => window.pdfjsLib);
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
    const pdf = await pdfjsLib.getDocument({ data: a.bytes }).promise;
    box.innerHTML = `<div class="pdfv" id="pv"></div><p class="note" style="text-align:center">${pdf.numPages} página(s)</p><div id="end" style="height:1px"></div>`;
    const W = Math.min(900, box.clientWidth || 360) * (window.devicePixelRatio > 1 ? 2 : 1.4);
    for (let p = 1; p <= pdf.numPages; p++) { const pg = await pdf.getPage(p); const vp0 = pg.getViewport({ scale: 1 }); const vp = pg.getViewport({ scale: W / vp0.width }); const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height; $('#pv').appendChild(cv); await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise; }
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { aoFim(); io.disconnect(); } }); io.observe($('#end'));
  } catch (e) { box.innerHTML = `<div class="card">Não foi possível abrir o material (${esc(e.message || 'erro')}). Verifique a internet e tente de novo.</div>`; }
}
function video(box, id, aoFim) {
  if (!id) { box.innerHTML = '<div class="card">Vídeo indisponível.</div>'; return; }
  box.innerHTML = '<div class="vid"><div id="yt"></div></div><p class="note">O vídeo precisa ser assistido até o fim. Adiantar não conta.</p>';
  let visto = 0, ult = null, dur = 0, done = false;
  const montar = () => { window.__yt = new YT.Player('yt', { videoId: id, playerVars: { rel: 0, modestbranding: 1, playsinline: 1 }, events: {
    onStateChange: e => { if (e.data === 0 && dur && visto >= dur * 0.9 && !done) { done = true; aoFim(); } } } });
    const h = setInterval(() => { const p = window.__yt; if (!p || !p.getCurrentTime) return; if (!document.body.contains(box)) return clearInterval(h);
      try { dur = p.getDuration() || dur; const t = p.getCurrentTime(); if (p.getPlayerState() === 1) { if (ult != null && t > ult && t - ult < 2.5) visto += t - ult; ult = t; } else ult = t;
        if (!done && dur && visto >= dur * 0.9) { done = true; aoFim(); } } catch (_) {} }, 1000); };
  if (window.YT && window.YT.Player) montar(); else { window.onYouTubeIframeAPIReady = montar; lib('https://www.youtube.com/iframe_api', () => window.YT && window.YT.Player).catch(() => { box.innerHTML = '<div class="card">Não foi possível carregar o vídeo. Verifique a internet.</div>'; }); }
}

/* ---------- prova ---------- */
function prova({ titulo, quiz, voltar, fim, semNota }) {
  window.scrollTo(0, 0);
  const Q = shuffle(quiz.qs.map((q, i) => ({ q, i, ops: shuffle(q.o.map((t, k) => ({ t, k }))) })));
  const resp = {};
  app.innerHTML = `<button class="back" id="bk">‹ Voltar</button><h2>Prova · ${esc(titulo)}</h2><p class="note" style="margin-top:-6px">${Q.length} questões${semNota ? '' : ' · nota mínima ' + num(quiz.min) + '%'}</p>
    ${Q.map((x, n) => `<div class="card q"><p>${n + 1}. ${esc(x.q.p)}</p>${x.ops.map(o => `<label class="opt" data-q="${x.i}" data-o="${o.k}"><input type="radio" name="q${x.i}"> <span>${esc(o.t)}</span></label>`).join('')}</div>`).join('')}
    <button class="btn primary" id="env">Enviar respostas</button>`;
  $('#bk').onclick = voltar;
  app.onchange = e => { const l = e.target.closest('.opt'); if (!l) return; resp[l.dataset.q] = +l.dataset.o; $$(`#app .opt[data-q="${l.dataset.q}"]`).forEach(o => o.classList.toggle('sel', o === l)); };
  $('#env').onclick = async () => {
    if (Object.keys(resp).length < Q.length) return toast('Responda todas as questões.', 'bad');
    const certas = Q.filter(x => resp[x.i] === x.q.c).length; const nota = Math.round(certas / Q.length * 100); const ok = semNota ? true : nota >= num(quiz.min); /* módulos do EAD: nota mínima MIN_EAD (60%) */
    $('#env').disabled = true;
    try { await fim(nota, ok); } catch (e) { $('#env').disabled = false; return toast('Não foi possível enviar. Verifique a internet.', 'bad'); }
    window.scrollTo(0, 0);
    app.innerHTML = `<div class="card" style="text-align:center;border-color:${ok ? 'var(--ok)' : 'var(--bad)'}"><div style="font-size:44px">${ok ? '🎉' : '📚'}</div><h2 style="margin:6px 0">${ok ? 'Aprovado!' : 'Não foi desta vez'}</h2>
      ${semNota ? '<p class="note">Prova concluída.</p>' : `<p style="font-size:18px;margin:0">Nota: <b>${nota}%</b> (${certas} de ${Q.length})</p><p class="note">Mínimo: ${num(quiz.min)}%</p>`}</div><button class="btn primary" id="vt">${A.certAgora ? 'Assinar certificado' : 'Continuar'}</button>`;
    $('#vt').onclick = () => A.certAgora ? assinarCert(A.certAgora) : voltar();
  };
}

/* ---------- padrão operacional: ler, prova (se houver) e assinar ---------- */
function abrirPadrao(pid) {
  const x = padsPendentes().find(y => y.p.id === pid); if (!x) return home(); const p = x.p;
  pararTimer(); window.scrollTo(0, 0); let fim = false; /* sem tempo mínimo de leitura (pedido do Gustavo em 29/12/2026): basta ir até o fim */
  app.innerHTML = `<button class="back" id="bk">‹ Início</button><h2>${esc(p.codigo)} · ${esc(p.titulo)}</h2><p class="note" style="margin-top:-6px">Revisão ${esc(p.rev)}. Leia ${p.tipo === 'checklist' ? 'o checklist' : 'o padrão'} inteiro${p.quiz && (p.quiz.qs || []).length ? ', faça a prova' : ''} e assine.</p>
    <div id="mv"></div><div class="sticky"><button class="btn primary" id="ok" disabled>${p.tipo === 'checklist' ? 'Li o checklist' : 'Li o padrão'}</button><p class="note" id="okn" style="text-align:center;margin:6px 0 0"></p></div>`;
  $('#bk').onclick = home;
  const upd = () => { $('#ok').disabled = !fim; $('#okn').textContent = fim ? '' : 'Vá até o final do documento.'; };
  verPdf($('#mv'), p.arquivoId, () => { fim = true; upd(); }); upd();
  $('#ok').onclick = () => {
    if (p.quiz && (p.quiz.qs || []).length) prova({ titulo: p.codigo, quiz: Object.assign({ tent: 99 }, p.quiz), voltar: () => abrirPadrao(p.id), fim: async (nota, ok) => { if (ok) setTimeout(() => assinarPadrao(p, nota), 1200); } });
    else assinarPadrao(p, null); };
}
function assinarPadrao(p, nota) {
  window.scrollTo(0, 0);
  app.innerHTML = `<h2>Assinatura · ${esc(p.codigo)}</h2><p class="termo">Eu, <b>${esc(A.f.nome)}</b>, declaro que li e entendi ${p.tipo === 'checklist' ? 'o checklist' : 'o padrão operacional'} <b>${esc(p.codigo)} · ${esc(p.titulo)}</b>, revisão ${esc(p.rev)}${nota != null ? `, fui aprovado na prova com ${nota}%` : ''}, e me comprometo a ${p.tipo === 'checklist' ? 'preenchê-lo antes de usar o equipamento' : 'cumpri-lo'}.</p>
    <div class="padwrap"><canvas id="pad"></canvas><span class="padhint">Assine aqui com o dedo</span><button class="link" id="pc" type="button">Limpar</button></div>
    <button class="btn primary" id="sv">Assinar</button><button class="btn ghost" id="cn">Cancelar</button>`;
  const cv = $('#pad'), wrap = cv.parentElement; let ctx, des = false, vazio = true, ult;
  const rs = () => { const r = cv.getBoundingClientRect(); const d = window.devicePixelRatio || 1; cv.width = r.width * d; cv.height = r.height * d; ctx = cv.getContext('2d'); ctx.setTransform(d, 0, 0, d, 0, 0); ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.strokeStyle = '#14213d'; vazio = true; wrap.classList.remove('signed'); };
  requestAnimationFrame(rs);
  const pos = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  cv.addEventListener('pointerdown', e => { des = true; ult = pos(e); try { cv.setPointerCapture(e.pointerId); } catch (_) {} if (vazio) { vazio = false; wrap.classList.add('signed'); } e.preventDefault(); });
  cv.addEventListener('pointermove', e => { if (!des) return; const q = pos(e); ctx.beginPath(); ctx.moveTo(ult.x, ult.y); ctx.lineTo(q.x, q.y); ctx.stroke(); ult = q; e.preventDefault(); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => cv.addEventListener(t, () => des = false));
  $('#pc').onclick = rs; $('#cn').onclick = home;
  $('#sv').onclick = async () => {
    if (vazio) return toast('Falta a assinatura.', 'bad');
    const o = document.createElement('canvas'); o.width = 480; o.height = 170; const c = o.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, 480, 170); c.drawImage(cv, 0, 0, 480, 170);
    const reg = { padraoId: p.id, codigo: p.codigo, rev: p.rev, funcionarioId: A.f.id, nome: str(A.f.nome), data: new Date().toISOString(), forma: 'ead', ass: o.toDataURL('image/png'), nota: nota == null ? null : nota, em: new Date().toISOString(), por: A.uid };
    $('#sv').disabled = true;
    try { await API.registrarPadrao(reg); A.regs.push(reg); toast((p.tipo === 'checklist' ? 'Checklist' : 'Padrão') + ' assinado. Obrigado!', 'ok'); home(); } catch (e) { $('#sv').disabled = false; toast('Não foi possível salvar. Verifique a internet.', 'bad'); }
  };
}
