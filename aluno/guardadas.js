/* Assinatura de EPI e de ferramenta sem internet.
   Toda assinatura é gravada primeiro neste aparelho e só sai dele depois que o banco confirma. Sem internet, ela fica guardada (mesmo fechando o app) e é enviada sozinha quando a internet volta com o app aberto ou na próxima abertura.
   Só é enviada com a mesma pessoa logada (celular emprestado). Vão as duas horas: assinadoEm = quando a pessoa assinou; assinadoTs = quando chegou ao banco.
   Antes de enviar, confere no banco: item já assinado, devolvido ou retirado não é alterado, e a pessoa é avisada. Até chegar, o item continua pendente para a equipe. */
"use strict";
const GUARDA = {
  K: 'assGuardadas', curso: new Set(), rodando: false,
  ler() { try { const L = JSON.parse(localStorage.getItem(this.K) || '[]'); return Array.isArray(L) ? L : []; } catch (_) { return []; } },
  gravar(L) { try { if (L.length) localStorage.setItem(this.K, JSON.stringify(L)); else localStorage.removeItem(this.K); return true; } catch (_) { return false; } },
  por(g) { return this.gravar(this.ler().concat(g)); },
  tira(id) { this.gravar(this.ler().filter(g => g.id !== id)); },
  avisa(id, textos) { this.gravar(this.ler().map(g => g.id === id ? { id: g.id, fid: g.fid, uid: g.uid, aviso: textos } : g)); },
  minhas() { return A.perfil ? this.ler().filter(g => g.fid === A.perfil.funcionarioId && g.uid === A.uid) : []; },
  falta() { return this.minhas().filter(g => !g.aviso); },
  tem(k, id) { return this.falta().some(g => g.k === k && g.ids.includes(id)); }
};
/* o que o banco responde quando o item não pode mais ser assinado. Qualquer outro erro é tratado como falta de internet: a assinatura continua guardada */
const recusou = e => /permission-denied|not-found|invalid-argument|failed-precondition/.test(str(e && e.code));
const ateSeg = (p, s) => Promise.race([p, new Promise((_, j) => setTimeout(() => j(new Error('tempo')), s * 1000))]);
/* 'ok' · 'sem' (sem internet, segue guardada) · 'recusada' · [avisos] quando algum item já estava resolvido. direto = a pessoa acabou de conferir a lista, grava sem reler */
async function enviarUma(g, direto, de = 0) {
  const T = ASSINA[g.k]; let ids = g.ids, fora = [], gravando = false;
  try {
    if (!direto) {
      const S = await ateSeg(API.situacaoItens(T.col, g.fid, g.ids, g.uid), 12);
      ids = g.ids.filter(i => S[i] && S[i].assinStatus === 'pendente');
      /* a própria assinatura, que já tinha chegado sem o aparelho ficar sabendo, não é aviso */
      fora = g.ids.filter(i => !ids.includes(i) && !(S[i] && str(S[i][T.img]) === g.img)).map(i => { const d = S[i], n = str(g.nomes[i]) || T.tit;
        return n + ': ' + (!d ? 'o registro não existe mais no almoxarifado.' : d.assinStatus === 'dispensada' ? 'já foi devolvido e não precisa mais de assinatura.' : d.assinStatus === 'assinada' ? `já estava assinado${(d.assinReg || {}).forma === 'balcao' ? ' no balcão' : ''}${d.assinadoEm ? ', em ' + horaDe(d.assinadoEm) : ''}.` : 'não está mais para assinar.'); });
    }
    gravando = true; if (ids.length) await ateSeg(API.assinarItens(T.col, ids, g.img, g.uid, g.em), 12);
    return fora.length ? fora : 'ok';
  } catch (e) { if (!gravando || !recusou(e)) return 'sem'; /* recusado: alguém resolveu o item antes, ou esta mesma assinatura chegou por uma tentativa anterior. Confere de novo */ return de < 2 ? enviarUma(g, false, de + 1) : 'recusada'; }
}
const horaDe = v => { const d = new Date(v); return isNaN(d) ? '' : fmtD(d.getFullYear() + '-' + z2(d.getMonth() + 1) + '-' + z2(d.getDate())) + ' às ' + z2(d.getHours()) + ':' + z2(d.getMinutes()); };
const FORA = 'Por isso a sua assinatura não foi usada, e nada foi alterado. Dúvida? Fale com o almoxarifado.';
const NAOFOI = n => [n + ': não foi possível gravar a assinatura. Confira e assine de novo; se repetir, fale com o almoxarifado.'];
const nomesDe = g => Object.values(g.nomes || {}).filter(Boolean).join(', ');
/* envia as guardadas da pessoa logada. Uma vez por vez; para na primeira sem internet */
async function enviarGuardadas() {
  if (GUARDA.rodando || !A.perfil || !API.situacaoItens || navigator.onLine === false) return;
  const L = GUARDA.falta().filter(g => !GUARDA.curso.has(g.id)); if (!L.length) return;
  GUARDA.rodando = true; const uid = A.uid; let foi = 0, mudou = false; const feitas = [];
  try { for (const g of L) { if (A.uid !== uid) return; const r = await enviarUma(g, false); if (r === 'sem') break; mudou = true;
    if (r === 'ok') { GUARDA.tira(g.id); foi++; feitas.push(g.id); } else GUARDA.avisa(g.id, r === 'recusada' ? NAOFOI(nomesDe(g)) : r.concat(FORA)); } }
  finally { GUARDA.rodando = false; }
  if (!mudou || A.uid !== uid || !A.perfil) return;
  if (A.f) await relerAss(); if (A.uid !== uid || !A.perfil) return;
  if (foi) toast(foi === 1 ? 'A assinatura guardada foi enviada. Obrigado!' : foi + ' assinaturas guardadas foram enviadas. Obrigado!', 'ok');
  const t = $('#gd-id'); if (gate.hidden && t) { const g = L.find(x => x.id === t.dataset.id); if (g && feitas.includes(g.id)) return telaAssOk(g.k, g.n); if (g && !GUARDA.falta().some(x => x.id === g.id)) return home(); }
  if (gate.hidden && $('#ini')) home();
}
/* tela de quem assinou sem internet: sem o ✅, porque ainda não chegou */
function telaGuardada(g) {
  window.scrollTo(0, 0); const T = ASSINA[g.k];
  app.innerHTML = `<div class="card" id="gd-id" data-id="${esc(g.id)}" style="text-align:center;border-color:var(--warn,#f2a900)"><div style="font-size:40px">📱</div><h2 style="margin:4px 0">Guardada no celular. Falta enviar</h2><p class="note" style="margin:0">Você assinou ${T.qtd(g.n)} em ${horaDe(g.em)}, mas está sem internet.</p></div>
    <div class="card"><p style="margin:0">O app envia sozinho quando a internet voltar, com ele aberto, ou na próxima vez que você abrir.</p><p class="note" style="margin:8px 0 0">Pode fechar o app. Até a assinatura chegar, você continua na lista de quem falta assinar. Não saia da sua conta nem limpe os dados do navegador antes disso.</p></div>
    <button class="btn primary" id="gd-go" type="button">Enviar agora</button><button class="btn ghost" id="bk" type="button">Ir para o início</button>`;
  $('#bk').onclick = home; ligaEnviar($('#gd-go'));
}
const ligaEnviar = b => { if (b) b.onclick = async () => { const t = b.textContent; b.disabled = true; b.textContent = 'Enviando…'; const n = GUARDA.falta().length; await enviarGuardadas(); if (!b.isConnected) return; b.disabled = false; b.textContent = t; if (GUARDA.falta().length >= n) toast('Ainda sem internet. A assinatura continua guardada.', 'bad'); }; };
/* no início: o que falta enviar e o que não pôde ser usado */
function cartaoGuardadas() {
  const F = GUARDA.falta(), V = GUARDA.minhas().filter(g => g.aviso);
  return (F.length ? `<div class="card" style="border-color:var(--warn,#f2a900)"><b>📱 Guardada no celular. Falta enviar</b>${F.map(g => `<p class="note" style="margin:4px 0 0">${esc(nomesDe(g))} · você assinou em ${horaDe(g.em)}</p>`).join('')}<p class="note" style="margin:4px 0 8px">O app envia sozinho quando a internet voltar.</p><button class="btn primary" style="margin:4px 0" id="gd-env" type="button">Enviar agora</button></div>` : '')
    + V.map(g => `<div class="card" style="border-color:var(--bad)"><b>Sobre a sua assinatura</b>${g.aviso.map(t => `<p class="note" style="margin:4px 0 0">${esc(t)}</p>`).join('')}<button class="btn ghost" style="margin:8px 0 0" data-gdok="${esc(g.id)}" type="button">Entendi</button></div>`).join('');
}
function ligarGuardadas() { ligaEnviar($('#gd-env')); $$('#app [data-gdok]').forEach(b => b.onclick = () => { GUARDA.tira(b.dataset.gdok); home(); }); }
/* sair com assinatura por enviar: avisa antes. Ela não se perde, mas só vai quando a mesma pessoa entrar de novo neste aparelho */
function sairApp() {
  const n = GUARDA.falta().length; if (!n) return API.sair(); const naTela = gate.hidden;
  showGate(`<h1>Falta enviar ${n === 1 ? 'uma assinatura' : n + ' assinaturas'}</h1><p class="gsub">${n === 1 ? 'Ela está guardada' : 'Elas estão guardadas'} só neste celular. Se você sair agora, só ${n === 1 ? 'vai ser enviada' : 'vão ser enviadas'} quando <b>você</b> entrar de novo aqui, com o seu CPF e a sua senha.</p><p class="msg"></p>
    <button class="btn primary" id="gs-env" type="button">Enviar agora</button><button class="btn ghost" id="gs-fica" type="button">Voltar</button><button class="link" id="gs-sai" type="button">Sair assim mesmo</button>`);
  const volta = () => { if (!naTela) return location.reload(); gate.hidden = true; home(); };
  $('#gs-fica').onclick = volta; $('#gs-sai').onclick = () => API.sair();
  $('#gs-env').onclick = async () => { const b = $('#gs-env'); b.disabled = true; gmsg('Enviando…'); await enviarGuardadas(); if (!b.isConnected) return; if (!GUARDA.falta().length) return volta(); b.disabled = false; gmsg('Ainda sem internet. A assinatura continua guardada neste celular.', true); };
}
window.addEventListener('online', () => { enviarGuardadas(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') enviarGuardadas(); });
setInterval(() => { if (document.visibilityState === 'visible') enviarGuardadas(); }, 45e3);
