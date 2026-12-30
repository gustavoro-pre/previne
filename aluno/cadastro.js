/* Entrada no Portal do Aluno: termo de proteção de dados, foto, e-mail e celular, instalar o app e ligar as notificações.
   No primeiro acesso (logo depois de criar a senha) mostra tudo o que falta, em ordem. Depois, quem já entrava vê uma vez o que é novo e, nas outras vezes, no máximo um pedido por abertura.
   Termo, foto, e-mail e celular são obrigatórios para usar o portal, também para quem já entrava e para quem abre por um link de assinar (faz o que falta e segue para o link).
   Quem não tem e-mail, celular ou câmera é liberado pelo RH naquele item (cadastro/ no portal da equipe, cad_libera/{funcionário}). Instalar o app e ligar os avisos tem "Fazer depois".
   Se o banco não responder, nada trava: sem conseguir ler, nada é pedido; se não salvar duas vezes seguidas, a pessoa entra e o app pede de novo na próxima vez. */
"use strict";
const CAD = {
  ordem: ['termo', 'foto', 'contato', 'app'], obrig: ['termo', 'foto', 'contato'], dias: { termo: 0, foto: Infinity, contato: 3, app: 7 },
  chave: s => (s === 'foto' ? 'fotoPedida_' : 'visto_' + s + '_') + A.uid,
  visto(s) { try { const v = localStorage.getItem(this.chave(s)); return !v ? 0 : v === '1' ? 1 : Number(v) || 1; } catch (_) { return 0; } },
  marcar(s) { try { localStorage.setItem(this.chave(s), String(Date.now())); } catch (_) {} }
};
/* ---------- e-mail ---------- */
const DOMS = ['gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com.br', 'icloud.com', 'live.com', 'msn.com', 'yahoo.com', 'outlook.com.br', 'hotmail.com.br', 'bol.com.br', 'uol.com.br', 'terra.com.br', 'globo.com', 'ig.com.br', 'r7.com', 'proton.me', 'protonmail.com', 'me.com', 'ymail.com', 'previneeletrica.com.br'];
const limpaMail = v => str(v).trim().replace(/\s+/g, '').toLowerCase();
const mailForma = e => e.length <= 120 && /^[a-z0-9._%+'-]+@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(e) && !/\.\.|^\.|\.@/.test(e);
const dist = (a, b) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) { d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1); } return d[a.length][b.length]; };
/* erro comum de digitação no fim do endereço (gmail.con, gemail.com, gmail.com.br, hotmil.com): devolve o endereço provável, ou '' */
function mailProvavel(e) {
  const i = e.lastIndexOf('@'); if (i < 1) return ''; const q = e.slice(0, i), d = e.slice(i + 1); if (DOMS.includes(d)) return '';
  if (d === 'gmail.com.br' || d === 'icloud.com.br') return q + '@' + d.slice(0, -3);
  const c = DOMS.find(x => d.startsWith(x)) || DOMS.map(x => [dist(d, x), x]).filter(x => x[0] <= (x[1].length > 8 ? 2 : 1)).sort((a, b) => a[0] - b[0]).map(x => x[1])[0]; return c ? q + '@' + c : '';
}
/* ---------- celular ---------- */
const telDig = v => { let d = str(v).replace(/\D/g, ''); if (d.length > 11 && d.startsWith('55')) d = d.slice(2); if (d.length === 12 && d[0] === '0') d = d.slice(1); return d; };
const telOk = d => /^([14689][1-9]|2[12478]|3[1-578]|5[1345]|7[134579])9\d{8}$/.test(d);
const telFmt = d => d.length < 3 ? d : '(' + d.slice(0, 2) + ') ' + (d.length > 7 ? d.slice(2, 7) + '-' + d.slice(7, 11) : d.slice(2));
/* ---------- o que falta ---------- */
const mailConf = () => !!(A.f.contato && A.f.contato.emailEm) && mailForma(limpaMail(A.f.email)), telConf = () => !!(A.f.contato && A.f.contato.telEm) && telOk(telDig(A.f.telefone));
const livre = k => !!(A.lib && A.lib[k] && A.lib[k].sim === true);
const FALTA = {
  termo: () => A.termo === 'falta', foto: () => !!A.semFoto && !livre('foto'), contato: () => A.pedeContato && !((mailConf() || livre('email')) && (telConf() || livre('tel'))),
  app: () => { const s = APAR.estado(); return !!s && s !== 'pronto'; }
};
/* obrigatório de verdade: só quando deu para ler tudo, e enquanto a pessoa não entrou por falha ao salvar */
const trava = s => A.obriga && CAD.obrig.includes(s) && !(A.adiado || {})[s] && FALTA[s]();
/* lê o que falta. Sem as regras novas no banco (ou se ele falhar), nada é pedido nem travado: o portal segue como antes */
async function lerCadastro(fid) {
  A.adiado = {}; A.falhas = {}; A.obriga = false; A.lib = {}; A.termoReg = null;
  if (A.f.ativo === false || !A.f.id || !API.entradaInfo) { A.termo = ''; A.pedeContato = false; return; }
  const [i0, t, l] = await Promise.all([API.entradaInfo(fid), API.termoMeu(fid, TERMO.V), API.liberado(fid)]), i = l === null ? null : i0;
  A.lib = l || {}; A.obriga = i !== null; A.pedeContato = i !== null; A.info = i || {}; A.termoReg = t && t.em ? t : null; A.termo = !TERMO.LIGADO || t === null || i === null ? '' : t.em || (A.info.termoEm && TERMO.V === 1) ? 'ok' : 'falta';
}
async function trilha(primeira) {
  let alvo = ''; try { alvo = sessionStorage.getItem('abrirTrein') || ''; } catch (_) {}
  const pend = CAD.ordem.filter(s => FALTA[s]()), ob = pend.filter(trava), op = pend.filter(s => !ob.includes(s)); let fila;
  if (primeira) fila = pend; else { const novos = op.filter(s => !CAD.visto(s)); fila = ob.concat(alvo ? [] : novos.length ? novos : op.filter(s => Date.now() - CAD.visto(s) >= CAD.dias[s] * 864e5).slice(0, ob.length ? 0 : 1)); }
  for (let i = 0; i < fila.length; i++) { const s = fila[i], uid = A.uid; if (!FALTA[s]()) continue; CAD.marcar(s);
    do { await new Promise(ok => TELAS[s](ok, { passo: fila.length > 1 ? `Passo ${i + 1} de ${fila.length}` : '', primeira, obr: trava(s) })); if (A.uid !== uid || !A.perfil) return; } while (trava(s)); }
  if (fila.length && A.f.id && !Object.keys(A.adiado || {}).length) { const uid = A.uid; await relerAss(); if (A.uid !== uid || !A.perfil) return; }
  gate.hidden = true; home();
}
const passo = o => o && o.passo ? `<p class="note" style="margin:8px 0 0">${o.passo}</p>` : '';
/* no obrigatório, em vez de "Fazer depois" fica o "Sair" (celular emprestado ou de outra pessoa) */
const btDepois = (id, o) => `<button class="link" id="${id}" type="button">${o.obr ? 'Sair do app' : 'Fazer depois'}</button>`, ligaDepois = (id, o, fim) => { $('#' + id).onclick = o.obr ? () => API.sair() : fim; };
/* gravação com limite de tempo: sem internet o Firebase espera para sempre */
const comLimite = p => Promise.race([p, new Promise((_, j) => setTimeout(() => j(new Error('tempo')), 25000))]);
/* não salvou: avisa e, na segunda vez, deixa entrar agora; o app pede de novo na próxima vez que abrir */
function naoSalvou(s, o, fim) {
  gmsg('Não foi possível salvar. Verifique a internet e tente de novo.', true); if (!o.obr) return; A.falhas[s] = (A.falhas[s] || 0) + 1;
  if (A.falhas[s] >= 2 && !$('#g-ja')) { const b = document.createElement('button'); b.className = 'btn ghost'; b.id = 'g-ja'; b.type = 'button'; b.textContent = 'Entrar agora e tentar na próxima vez'; b.onclick = () => { A.adiado[s] = true; fim(); }; $('#gate .msg').after(b); }
}
/* sem e-mail, sem celular ou sem câmera: o que tentar e, se não der, o RH libera aquele item */
function telaAjuda(tipo, voltar, seguir) {
  const li = (...x) => `<ol style="margin:6px 0 0;padding-left:22px;font-size:16px;line-height:1.6">${x.map(y => `<li>${y}</li>`).join('')}</ol>`, cx = (t, c) => `<div class="card" style="margin:12px 0 0"><b>${t}</b>${c}</div>`;
  showGate((tipo === 'foto' ? `<h1>A câmera não funciona?</h1>${cx('1. Tente assim', li(...(APAR.estado() === 'dentro' ? ['Abra esta página no ' + (APAR.ios ? 'Safari' : 'Chrome') + ': dentro de outro aplicativo a câmera pode não abrir.'] : []), 'Se o celular perguntar, toque em <b>Permitir</b> para a câmera.', 'Feche os outros aplicativos que usam a câmera e abra este de novo.', 'Se não der, entre com o seu CPF e a sua senha em outro celular e tire a foto por lá.'))}`
    : `<h1>Não tem e-mail ou celular?</h1>${cx('1. O e-mail é de graça', '<p style="margin:6px 0 0">Se o seu celular é Android, você já deve ter um: é a conta do <b>Google</b>, que termina em @gmail.com. Veja em <b>Configurações › Google</b>. No iPhone, veja em <b>Ajustes</b>, no seu nome.</p>')}`)
    + cx('2. Não deu? Fale com o RH', `<p style="margin:6px 0 0">O RH libera você ${tipo === 'foto' ? 'para entrar sem a foto' : 'para entrar sem o e-mail ou sem o celular'}. Depois que ele liberar, toque no botão abaixo.</p>`)
    + '<p class="msg"></p><button class="btn primary" id="hj" type="button">Já falei com o RH</button><button class="btn ghost" id="hv" type="button">Voltar</button>');
  $('#hv').onclick = voltar;
  $('#hj').onclick = async () => { const b = $('#hj'), ks = tipo === 'foto' ? ['foto'] : ['email', 'tel'], antes = ks.filter(livre).length; b.disabled = true; gmsg('Conferindo…'); const l = await API.liberado(A.f.id); if (!b.isConnected) return; if (l) A.lib = l;
    if (ks.filter(livre).length > antes) { toast('O RH liberou. Pode continuar.', 'ok'); return seguir(); } b.disabled = false; gmsg(l ? 'O RH ainda não liberou. Fale com ele e toque de novo.' : 'Não foi possível conferir. Verifique a internet e tente de novo.', true); };
}
const TELAS = {
  foto: (fim, o) => telaFoto(o.primeira, fim, o),
  /* ---------- termo ---------- */
  termo(fim, o) {
    const p = { nome: A.f.nome || A.perfil.nome, cpf: A.f.cpf };
    showGate(`${passo(o)}<h1>Como a empresa usa os seus dados</h1><p class="gsub">Leia e assine. É o termo da lei de proteção de dados (LGPD).</p>
      <div class="termo" id="tl" tabindex="0" style="max-height:38vh;overflow:auto"><p class="note" style="margin:0 0 8px">${TERMO.codigo()}</p>${TERMO.html(TERMO.texto(p))}</div>
      <label style="display:flex;gap:10px;align-items:flex-start;color:var(--ink);font-size:15px"><input type="checkbox" id="tk" style="width:22px;height:22px;flex:none;margin:1px 0 0"> <span>Li e entendi este termo.</span></label>
      <p class="note" style="margin:10px 0 4px">Assine com o dedo no quadro:</p><div id="tp"></div>
      <p class="msg"></p><button class="btn primary" id="tg" type="button">Assinar</button>${btDepois('td', o)}`);
    const pd = padAss($('#tp'));
    ligaDepois('td', o, fim);
    $('#tg').onclick = async () => { if (!$('#tk').checked) return gmsg('Marque que leu e entendeu o termo.', true); if (pd.vazio()) return gmsg('Faça a sua assinatura no quadro.', true);
      const b = $('#tg'); b.disabled = true; gmsg('Salvando…');
      try { const r = await TERMO.registro(p, pd.img()); await comLimite(API.assinarTermo(A.f.id, A.uid, r)); A.termo = 'ok'; A.termoReg = r; toast('Termo assinado. Obrigado!', 'ok'); fim(); }
      catch (e) { const j = await API.termoMeu(A.f.id, TERMO.V); if (j && j.em) { A.termo = 'ok'; A.termoReg = j; return fim(); } b.disabled = false; naoSalvou('termo', o, fim); } };
  },
  /* ---------- e-mail e celular: confere o que já existe, pede o que falta e mostra grande para a pessoa conferir ---------- */
  contato(fim, o) {
    const ini = { e: limpaMail(A.f.email || A.info.email), t: telFmt(telDig(A.f.telefone || A.f.celular || A.info.telefone)) }; let aceito = '';
    const form = (v, foco) => {
      const tem = v.e || v.t;
      showGate(`${passo(o)}<h1>Seu e-mail e seu celular</h1><p class="gsub">${tem ? 'Confira se estão certos. Se mudou, corrija.' : livre('email') || livre('tel') ? 'Preencha o que você tem.' : 'Preencha os dois.'} É por eles que a empresa avisa quando tiver EPI, documento ou treinamento para você assinar.</p>
        <form id="cf" novalidate><label for="ce">E-mail${livre('email') ? ' (o RH liberou você sem ele)' : ''}</label><input id="ce" type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" maxlength="120" placeholder="nome@gmail.com" value="${esc(v.e)}">
        <p class="dica" id="cs" hidden></p>
        <label for="ct">Celular com DDD${livre('tel') ? ' (o RH liberou você sem ele)' : ''}</label><input id="ct" type="tel" inputmode="tel" autocomplete="tel-national" maxlength="20" placeholder="(24) 99999-9999" value="${esc(v.t)}">
        <p class="msg"></p><button class="btn primary" type="submit">Continuar</button></form>
        <button class="link" id="cx" type="button">Não tenho e-mail ou celular</button><br>${btDepois('cd', o)}`);
      const ce = $('#ce'), ct = $('#ct');
      const dica = () => { const e = limpaMail(ce.value), p = e && e !== aceito ? mailProvavel(e) : '', d = $('#cs'); d.hidden = !p; if (p) { d.innerHTML = `Você quis dizer <b style="word-break:break-all">${esc(p)}</b>?<br><button class="link" id="cu" type="button">Usar este</button> &nbsp; <button class="link" id="cn" type="button">Não, está certo</button>`; $('#cu').onclick = () => { ce.value = p; dica(); gmsg(''); }; $('#cn').onclick = () => { aceito = e; dica(); gmsg(''); }; } return !!p; };
      ce.onblur = () => { ce.value = limpaMail(ce.value); dica(); }; ce.oninput = () => { if (!$('#cs').hidden) dica(); }; ct.oninput = () => { const fimc = ct.selectionStart === ct.value.length; if (fimc) ct.value = telFmt(telDig(ct.value)); }; dica(); if (foco) $(foco).focus();
      ligaDepois('cd', o, fim); $('#cx').onclick = () => { const v2 = { e: limpaMail(ce.value), t: ct.value }; telaAjuda('contato', () => form(v2), () => FALTA.contato() ? form(v2) : fim()); };
      $('#cf').onsubmit = async ev => { ev.preventDefault(); const e = limpaMail(ce.value), t = telDig(ct.value); ce.value = e;
        if (!e && !livre('email')) { ce.focus(); return gmsg('Preencha o seu e-mail.', true); }
        if (!t && !livre('tel')) { ct.focus(); return gmsg('Preencha o seu celular, com o DDD.', true); }
        if (!e && !t) return gmsg('Preencha o e-mail ou o celular.', true);
        if (e && !mailForma(e)) { ce.focus(); return gmsg('O e-mail está incompleto. Ele tem este formato: nome@gmail.com', true); }
        if (e && dica()) return gmsg('Confira o fim do e-mail antes de continuar.', true);
        if (t && !telOk(t)) { ct.focus(); return gmsg('Confira o celular: são o DDD e 9 números, começando com 9.', true); }
        const b = $('#cf .btn'); b.disabled = true; if (e) { gmsg('Conferindo o e-mail…'); const d = await dominio(e.split('@')[1]); if (!ce.isConnected) return; if (d === 'nao') { b.disabled = false; ce.focus(); return gmsg('Não existe e-mail com o final @' + e.split('@')[1] + '. Confira como ele se escreve.', true); } }
        conferir({ e, t: telFmt(t) }); };
    };
    const conferir = v => {
      showGate(`${passo(o)}<h1>Está tudo certo?</h1><p class="gsub">Leia letra por letra. Se estiver errado, o aviso não chega em você.</p>
        ${v.e ? `<p class="note" style="margin:12px 0 0">E-mail</p><p id="ve" style="font-size:20px;font-weight:600;margin:0;word-break:break-all">${esc(v.e)}</p>` : '<p class="note" style="margin:12px 0 0">Sem e-mail (liberado pelo RH).</p>'}
        ${v.t ? `<p class="note" style="margin:12px 0 0">Celular</p><p id="vt" style="font-size:20px;font-weight:600;margin:0">${esc(v.t)}</p>` : '<p class="note" style="margin:12px 0 0">Sem celular (liberado pelo RH).</p>'}
        <p class="msg"></p><button class="btn primary" id="vg" type="button">Está certo, confirmar</button><button class="btn ghost" id="vc" type="button">Corrigir</button>`);
      $('#vc').onclick = () => form(v, '#ce');
      $('#vg').onclick = async () => { const b = $('#vg'); b.disabled = true; gmsg('Salvando…');
        try { await comLimite(API.salvarContato(A.f.id, v.e, v.t)); const em = new Date().toISOString(); A.f.contato = Object.assign({}, A.f.contato, v.e ? { emailEm: em } : {}, v.t ? { telEm: em } : {}); if (v.e) A.f.email = v.e; if (v.t) A.f.telefone = v.t; toast('Confirmado. Obrigado!', 'ok'); fim(); }
        catch (e) { b.disabled = false; naoSalvou('contato', o, fim); } };
    };
    form(ini);
  },
  /* ---------- instalar o app e ligar as notificações ---------- */
  app(fim, o) {
    const est = APAR.estado(), li = (...x) => `<ol style="margin:6px 0 0;padding-left:22px;font-size:16px;line-height:1.6">${x.map(y => `<li>${y}</li>`).join('')}</ol>`, cx = (t, c) => `<div class="card" style="margin:12px 0 0"><b>${t}</b>${c}</div>`;
    const ligar = '<p class="note" style="margin:4px 0 8px">O celular avisa quando tiver algo para você assinar. Quando ele perguntar, toque em <b>Permitir</b>.</p><button class="btn accent" id="al" style="margin:0" type="button">Ligar as notificações</button>';
    const compart = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 15V3M8 7l4-4 4 4M6 11H5v10h14V11h-1"/></svg>';
    const corpo = {
      /* iPhone: só com o app na Tela de Início (iOS 16.4 ou mais novo), e o app do ícone pede para entrar de novo */
      ios: () => cx('1. Coloque o app na Tela de Início', li(`Toque em Compartilhar ${compart}. Se não aparecer, toque antes nos três pontinhos <b>•••</b>.`, 'Toque em <b>Adicionar à Tela de Início</b>.', 'Se aparecer <b>Abrir como app web</b>, deixe ligado. Toque em <b>Adicionar</b>.')) + cx('2. Abra pelo ícone novo', li('Feche esta página e toque no ícone <b>PREVINE Aluno</b>.', 'Entre com o CPF e <b>a senha que você criou</b>.', 'Toque em <b>Ligar as notificações</b>.')),
      iosVelho: () => cx('Atualize o iPhone', '<p style="margin:6px 0 0">Para receber avisos, o iPhone precisa do iOS 16.4 ou mais novo. Abra <b>Ajustes › Geral › Atualização de Software</b>. Depois, volte aqui.</p>'),
      dentro: () => cx('Abra no navegador do celular', `<p style="margin:6px 0 0">Você está dentro de outro aplicativo, e por aqui não dá para instalar. Toque no menu (<b>⋮</b> ou <b>•••</b>) e escolha <b>${APAR.ios ? 'Abrir no Safari' : 'Abrir no Chrome'}</b>.</p>`),
      instalar: () => cx('1. Instale o app', APAR.convite ? '<p class="note" style="margin:4px 0 8px">Ele fica com um ícone na tela do celular, sem precisar de loja de aplicativos.</p><button class="btn primary" id="ai" style="margin:0" type="button">Instalar o app</button>' : li('Toque no menu do navegador: <b>⋮</b> no Chrome, <b>☰</b> no Samsung Internet.', 'Toque em <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.', 'Confirme em <b>Instalar</b> ou <b>Adicionar</b>.')) + (API.avisos() === 'inativo' ? cx('2. Ligue as notificações', ligar) : ''),
      avisos: () => cx('Ligue as notificações', ligar),
      bloqueado: () => cx('Libere as notificações', '<p class="note" style="margin:4px 0 0">Elas foram bloqueadas neste celular. Para liberar:</p>' + (APAR.ios ? li('Abra <b>Ajustes › Notificações</b>.', 'Toque em <b>PREVINE Aluno</b>.', 'Ligue <b>Permitir Notificações</b>.') : li('Segure o dedo no ícone do app e toque em <b>Informações do app</b>, ou, no navegador, toque no ícone ao lado do endereço e em <b>Permissões</b>.', 'Toque em <b>Notificações</b> e em <b>Permitir</b>.', 'Volte e abra o app de novo.')))
    }[est];
    if (!corpo) return fim();
    showGate(`${passo(o)}<h1>${est === 'avisos' || est === 'bloqueado' ? 'Receba os avisos no celular' : 'Tenha o app no seu celular'}</h1>${corpo()}<p class="msg"></p><button class="link" id="ad" type="button">${est === 'ios' || est === 'instalar' ? 'Continuar por aqui' : 'Fazer depois'}</button>`);
    $('#ad').onclick = fim; const de = () => TELAS.app(fim, o); APAR.mudou = () => { if ($('#ad')) FALTA.app() ? de() : fim(); };
    if ($('#ai')) $('#ai').onclick = async () => { const c = APAR.convite; if (!c) return de(); $('#ai').disabled = true; c.prompt(); const r = await c.userChoice.catch(() => null); APAR.convite = null; if (r && r.outcome === 'accepted') { APAR.instalou(); toast('App instalado. Procure o ícone PREVINE Aluno.', 'ok'); } APAR.mudou(); };
    if ($('#al')) $('#al').onclick = async () => { const b = $('#al'); b.disabled = true; b.textContent = 'Ligando…'; try { await API.ligarAvisos(); toast('Notificações ligadas neste celular.', 'ok'); APAR.mudou(); } catch (e) { if (API.avisos() === 'bloqueado') return de(); if (!b.isConnected) return; b.disabled = false; b.textContent = 'Ligar as notificações'; gmsg((e && e.message) || 'Não foi possível ligar agora. Tente mais tarde.', true); } };
  }
};
/* o aparelho: em qual passo da instalação a pessoa está */
const APAR = {
  convite: null, mudou: null, ua: navigator.userAgent,
  get ios() { return /iPhone|iPad|iPod/.test(this.ua) || (/Macintosh/.test(this.ua) && navigator.maxTouchPoints > 1); }, get android() { return /Android/.test(this.ua); },
  get noApp() { return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches; },
  instalou() { try { localStorage.setItem('appInstalado', '1'); } catch (_) {} }, get instalado() { if (this.noApp) { this.instalou(); return true; } try { return !!localStorage.getItem('appInstalado'); } catch (_) { return false; } },
  /* '' = computador (não pede) · pronto · ios · iosVelho · dentro (navegador de outro aplicativo) · instalar · avisos · bloqueado */
  estado() {
    if (!API.avisos || (!this.ios && !this.android)) return ''; if (/FBAN|FBAV|Instagram|; wv\)/.test(this.ua)) return 'dentro'; const av = API.avisos();
    if (this.ios && !this.noApp) { const v = /OS (\d+)[_.](\d+)/.exec(this.ua); return v && (+v[1] < 16 || (+v[1] === 16 && +v[2] < 4)) ? 'iosVelho' : 'ios'; }
    if (!this.instalado) return 'instalar'; return av === 'ativo' || av === 'sem' ? 'pronto' : av === 'bloqueado' ? 'bloqueado' : 'avisos';
  }
};
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); APAR.convite = e; if (APAR.mudou && $('#ad') && !gate.hidden) APAR.mudou(); });
window.addEventListener('appinstalled', () => { APAR.instalou(); APAR.convite = null; });
/* o domínio do e-mail existe? Pergunta só o domínio (nunca o endereço) ao serviço público de DNS. Sem resposta, segue */
async function dominio(d) {
  if (DOMS.includes(d)) return 'ok';
  try { const c = new AbortController(), t = setTimeout(() => c.abort(), 4000); const q = async k => (await fetch('https://dns.google/resolve?name=' + encodeURIComponent(d) + '&type=' + k, { signal: c.signal })).json(); const r = await q('MX'); clearTimeout(t); return r.Status === 3 ? 'nao' : 'ok'; } catch (_) { return '?'; }
}
/* ---------- no início: o que falta e os meus dados ---------- */
const diaLocal = v => { const d = new Date(v); return isNaN(d) ? '' : d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }); };
function cartaoCadastro() {
  const L = [['termo', 'Assinar o termo dos seus dados'], ['contato', 'Confirmar e-mail e celular'], ['app', APAR.estado() === 'avisos' || APAR.estado() === 'bloqueado' ? 'Ligar as notificações' : 'Instalar o app e ligar as notificações']].filter(x => FALTA[x[0]]());
  return L.length ? `<div class="card" style="border-color:var(--accent);margin-top:12px"><b>Falta no seu cadastro</b>${L.map(x => `<button class="btn ghost" style="margin:8px 0 0" data-cad="${x[0]}" type="button">${x[1]}</button>`).join('')}</div>` : '';
}
function meusDados() {
  if (!A.pedeContato) return ''; const c = (r, v, ok) => `<dt>${r}</dt><dd style="word-break:break-word">${v ? esc(v) + (ok ? '' : ' <span class="badge b-warn">Confirmar</span>') : '—'}</dd>`;
  return `<h3>Meus dados</h3><div class="card"><dl class="kv">${c('E-mail', A.f.email, mailConf())}${c('Celular', A.f.telefone, telConf())}${A.termoReg ? `<dt>Termo de dados</dt><dd>Assinado em ${diaLocal(A.termoReg.em)}</dd>` : ''}</dl><button class="btn ghost" data-cad="contato" type="button">Alterar e-mail ou celular</button>${A.termoReg ? '<button class="btn ghost" id="cad-termo" type="button">Ver o termo que assinei</button>' : ''}</div>`;
}
function ligarCadastro() {
  $$('#app [data-cad]').forEach(b => b.onclick = () => TELAS[b.dataset.cad](() => { gate.hidden = true; home(); }, {}));
  if ($('#cad-termo')) $('#cad-termo').onclick = () => { app.innerHTML = `<button class="back" id="bk">‹ Início</button><div class="card"><b>${TERMO.TITULO}</b><p class="note" style="margin:0 0 10px">${esc(TERMO.codigo(A.termoReg))}</p>${TERMO.html(A.termoReg.texto)}<img src="${esc(A.termoReg.img)}" alt="Sua assinatura" style="max-width:220px;display:block"><p class="note">Assinado em ${diaLocal(A.termoReg.em)}.</p></div>`; window.scrollTo(0, 0); $('#bk').onclick = home; };
}
