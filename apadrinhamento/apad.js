/* Apadrinhamento de novatos pelo padrão da ArcelorMittal para terceiras (PPA.SST.056 Rev. 3, que substituiu o PO 0058 como base em 30/12/2026). Contas e regras em regras.js (window.APR).
   apadrinhamento/{id} = { v:2, fid, nome, funcao, area, unidade, mot, vin, inicio (entrada), padrinhoId, padrinho, exc, conf:{ por, em, itens }, local (responsável local),
     padHist:[{ id, nome, ate, motivo, por, arq }], et:{ <etapa>:{ data, por, em, arq, arqNome, fiori:{ em, por, arq (comprovante), arqNome, robo }|null, fioriErro:{ em, motivo }|null, leitura:{ via, form, mot, avisos }, res:'sim'|'nao', val:{ por, uid, em } (gerência da Previne valida cada avaliação, nota 10), pontos, teste, obs } },
     desf:[etapas desfeitas, com quem e quando], acomp:[{ data, por, texto, ok }], obs, status:'andamento'|'liberado'|'encerrado', fim, resultado, obsFim, encerradoPor }
   apadrinhamento/_cfg = { avisos:[perfis], fiori:'robo'|<função>|'u:<uid>', fioriFora:[etapas], valida:''|'u:<uid>', sf:true (libera a regra reduzida do PO 0058), tc2, gestores:[{ area, nome, fid, uid }], pad:{ <fid>:{ posto, afIni, afFim } } }  (mesma coleção: não precisa de regra nova no Firestore)
   Papéis assinados vão para arquivos/{id} (em partes), como nos treinamentos. Registro antigo (sem mot) continua abrindo e pode ser passado para as etapas.
   Formulários para baixar já com os dados do novato: papeis.js (window.APPAPEIS); os arquivos ficam em arquivos/{id} e _cfg.modelos diz qual vale. A tela guarda o papel assinado e o resultado, não os itens do formulário.
   origem:'contratacao' = nasceu ao concluir a admissão de um fixo (id adm_<admissão>), ainda sem padrinho. et.<etapa>.antes = feita antes de a pessoa entrar no portal (sem papel anexado). */
"use strict";
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const R = window.APR, PP = window.APPAPEIS, LE = window.APLER;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = v => v == null ? '' : String(v);
const norm = s => str(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const addDias = R.addDias, fmtD = R.fmt;
let tt; const toast = (t, k) => { const e = $('#toast'); e.textContent = t; e.className = 'show ' + (k || ''); clearTimeout(tt); tt = setTimeout(() => e.className = '', 3600); };
const sheet = h => { $('#sheet').innerHTML = h; $('#modal').hidden = false; $('#sheet').scrollTop = 0; };
const topo = t => `<div class="top"><h2>${esc(t)}</h2><button class="btn sm ghost" data-a="fechar" type="button">Fechar</button></div>`;
const fechar = () => { $('#modal').hidden = true; $('#sheet').innerHTML = ''; F = null; if (PAP) PAP.n++; PAP = null; render(); };
const D = { ap: [], func: [], adv: null, tt: null, trU: null, tc: new Map(), cfg: {}, emp: '', prontoAp: false };
const V = { tab: 'nov', busca: '', filtro: '', id: '', bp: '' };
let db = null, MEU = '', PODE = false, CFG = false, F = null;
const bd = (k, l) => `<span class="badge b-${k}">${esc(l)}</span>`;
const ativos = () => D.func.filter(f => f.ativo !== false).sort((a, b) => str(a.nome).localeCompare(str(b.nome), 'pt'));
const fDe = n => { const L = D.func.filter(f => norm(f.nome) === norm(n)); return L.find(f => f.ativo !== false) || L[0]; };
const fId = id => D.func.find(f => f.id === id);
const areaDe = f => f ? [f.area, f.subarea].filter(Boolean).join(' / ') : '';
const andamento = () => D.ap.filter(a => a.status === 'andamento');
const novo = a => !!a.mot;
const areaBase = a => { const f = fId(a.fid); return str((f && f.area) || str(a.area).split(' / ')[0]).trim(); };
const gestorDe = area => (D.cfg.gestores || []).find(g => norm(g.area) === norm(area));
const quemFiori = () => { const k = str(D.cfg.fiori); return !k ? '' : k === 'robo' ? 'robô' : /^u:/.test(k) ? (usuarios().find(u => 'u:' + u.uid === k) || { nome: str(D.cfg.fioriNome) || 'pessoa escolhida' }).nome : str(QUEM[k]).toLowerCase(); };
const QUEM = { gestor: 'Gestor imediato', padrinho: 'Padrinho', rh: 'RH', tst: 'Segurança do trabalho' };
const PERFIS = [['rh', 'RH'], ['gestor', 'Gestor imediato da área'], ['tst', 'Segurança do trabalho (TST)'], ['gerente', 'Gerente'], ['gestao', 'Gestão'], ['admin', 'Administrador']];
const handle = (e, t) => { console.warn(e); toast((e && e.userMsg) || t || 'Não foi possível salvar.', 'bad'); };

/* ---------- padrinho: junta cadastro, treinamentos, medidas disciplinares e afastamento ---------- */
function trein(f) {
  if (!D.tt || !D.trU) return { vencidos: [], faltam: ['treinamentos (não carregados)'] };
  const h = hoje(), vencidos = [], faltam = [];
  D.tt.filter(t => t.ativo !== false && (t.obrig || []).includes(str(f.funcao))).forEach(t => { const v = D.trU.get(f.id + '|' + t.id), n = str(t.norma || t.nome); if (v === undefined) faltam.push(n); else if (v && v < h) vencidos.push(n); });
  return { vencidos, faltam };
}
const SEG = /seguran[çc]a|\bEPI\b/i;
function checa(f, o) {
  o = o || {}; const p = (D.cfg.pad || {})[f.id] || {}, t = trein(f);
  return R.padrinho({ hoje: hoje(), ativo: f.ativo, admissao: f.admissao, situacao: f.situacao, area: str(f.area), areaNovato: o.area || '', posto: p.posto, afIni: p.afIni, afFim: p.afFim,
    afilhados: andamento().filter(a => a.padrinhoId === f.id && a.id !== o.id).length, exc: o.exc, ja: o.ja, tc: D.tt ? Math.max(0, ...[1, 2, 3].filter(n => D.tc.has(f.id + '|' + n))) : null, vencidos: t.vencidos, faltam: t.faltam,
    adv: D.adv && D.adv.filter(a => a.fid === f.id).map(a => ({ data: a.data, seg: SEG.test(str(a.motivo)) })) });
}
function todosAvisos() {
  const h = hoje(); let L = []; andamento().forEach(a => { L = L.concat(R.avisos(a, D.cfg, h)); });
  const por = new Map(); andamento().filter(a => a.padrinhoId).forEach(a => { if (!por.has(a.padrinhoId)) por.set(a.padrinhoId, []); por.get(a.padrinhoId).push(a); });
  por.forEach((q, fid) => { const f = fId(fid); if (!f) return; const c = checa(f, { ja: true, exc: q.every(a => a.exc) }); if (!c.bloqueia.length) return;
    const p = (D.cfg.pad || {})[fid] || {}, fora = p.afIni && p.afIni <= h && (!p.afFim || h < p.afFim), nm = q.map(a => a.nome).join(', ');
    L.push({ o: 1, k: 'bad', tipo: 'padrinho', t: `${f.nome} não pode seguir como padrinho agora`, x: `${c.bloqueia.join('. ')}. ${fora ? R.trocaPor(p.afIni, p.afFim) + ' ' : ''}O gestor imediato acompanha ${nm} até haver outro padrinho.`, id: q[0].id }); });
  return L.sort((x, y) => x.o - y.o);
}

/* ---------- telas ---------- */
function render() {
  const av = D.prontoAp ? todosAvisos() : [], n = av.filter(a => a.k !== 'info').length, nf = D.prontoAp ? R.filaFiori(D.ap, D.cfg).length : 0;
  $('#seg').innerHTML = [['nov', 'Novatos'], ['age', 'Agenda'], ['fio', 'Fiori' + (nf ? ` (${nf})` : '')], ['doc', 'Documentos'], ['pad', 'Padrinhos'], ['avi', 'Avisos' + (n ? ` (${n})` : '')], ['enc', 'Encerrados'], ['aju', 'Ajustes']].map(([k, t]) => `<button data-tab="${k}" class="${V.tab === k ? 'on' : ''}" type="button">${t}</button>`).join('');
  const a = V.id && D.ap.find(x => x.id === V.id);
  if (V.id && !a && D.prontoAp) V.id = '';
  $('#body').innerHTML = a ? (novo(a) ? tFicha(a) : tAntigo(a)) : V.tab === 'age' ? tAgenda() : V.tab === 'fio' ? tFiori() : V.tab === 'doc' ? tDocs() : V.tab === 'pad' ? tPad() : V.tab === 'avi' ? tAvisos(av) : V.tab === 'enc' ? tEnc() : V.tab === 'aju' ? tAjustes() : tNovatos();
}
const sitDe = a => novo(a) ? R.geral(a, D.cfg, hoje()) : R.dif(hoje(), a.fimPrevisto || hoje()) < 0 ? 'bad' : R.dif(hoje(), a.fimPrevisto) <= R.AVISO ? 'warn' : 'ok';
const passa = a => !V.busca || norm([a.nome, a.padrinho, a.area, a.funcao].join(' ')).includes(norm(V.busca));
function tNovatos() {
  const and = andamento(), h = hoje(), c = { bad: 0, warn: 0, ok: 0, fi: 0 };
  and.forEach(a => { const s = sitDe(a); c[s === 'fim' ? 'ok' : s]++; if (novo(a) && R.semFiori(a, D.cfg).length) c.fi++; });
  const sem = D.func.filter(f => f.ativo !== false && f.fixoSpot === 'fixo' && f.apadDesde && !D.ap.some(a => a.fid === f.id)); // rede de segurança: fixo contratado por esta tela cujo registro não abriu sozinho. apadDesde só existe nos novos: quem já trabalhava fica fora ("Só os próximos")
  return `<div class="kpis k4">${[['bad', 'Vencidos', 'bad'], ['warn', 'Chegando', 'warn'], ['ok', 'Em dia', 'ok'], ['fi', 'A fechar', 'info']].map(([k, t, q]) => `<button class="kpi ${c[k] ? q : ''} ${V.filtro === k ? 'on' : ''}" data-a="filtro" data-v="${k}" aria-pressed="${V.filtro === k}" type="button"><span class="n">${c[k]}</span><span class="t">${t}</span></button>`).join('')}</div>
    <div class="top2" style="margin-top:12px"><input id="busca" type="search" placeholder="Buscar novato, padrinho ou área" aria-label="Buscar" value="${esc(V.busca)}" style="flex:1;min-width:180px">${PODE ? '<button class="btn primary" data-a="novo" type="button">+ Cadastrar</button><button class="btn ghost" data-a="lerPapel" type="button">Ler um papel</button>' : ''}<button class="btn ghost" data-a="exportar" type="button">Exportar</button></div>
    ${sem.length ? `<details class="card"><summary>${sem.length} fixo(s) sem apadrinhamento aberto</summary>${sem.map(f => `<div class="ritem"><div class="main"><b>${esc(f.nome)}</b><div class="t2">${esc(f.funcao || '')} · admitido em ${fmtD(f.admissao)}</div></div>${PODE ? `<button class="btn sm primary" data-a="novo" data-v="${esc(f.id)}" type="button">Cadastrar</button>` : ''}</div>`).join('')}</details>` : ''}
    <div class="list" id="lst">${lista()}</div>`;
}
function lista() {
  if (!D.prontoAp) return '<div class="empty">Carregando…</div>';
  const o = { bad: 0, warn: 1, ok: 2, fim: 3 }, h = hoje();
  const L = andamento().filter(passa).filter(a => !V.filtro || (V.filtro === 'fi' ? novo(a) && R.semFiori(a, D.cfg).length : (sitDe(a) === 'fim' ? 'ok' : sitDe(a)) === V.filtro))
    .map(a => ({ a, s: sitDe(a), p: novo(a) ? R.proxima(a, D.cfg, h) : null })).sort((x, y) => o[x.s] - o[y.s] || ((x.p && x.p.b) || '9').localeCompare((y.p && y.p.b) || '9'));
  return L.map(({ a, s, p }) => {
    if (!novo(a)) return `<button class="item ${s === 'bad' ? 'late' : ''}" data-a="abre" data-v="${esc(a.id)}" type="button"><div class="main"><div class="t1">${esc(a.nome)}</div><div class="t2">${esc(a.funcao || '')} · padrinho ${esc(a.padrinho)}</div><div class="t2">Registro antigo, até ${fmtD(a.fimPrevisto)}. Abra para passar às etapas da PPA.</div></div>${bd('mut', 'Antigo')}</button>`;
    const T = R.tarefas(a, D.cfg), k = T.filter(e => (a.et || {})[e.id]).length, si = p && R.situacao(p, a, h, D.cfg), sf = R.semFiori(a, D.cfg).length;
    return `<button class="item ${s === 'bad' ? 'late' : ''}" data-a="abre" data-v="${esc(a.id)}" type="button"><div class="main"><div class="t1">${esc(a.nome)}</div><div class="t2">${esc(a.funcao || '')} · ${esc(a.area || '')}</div>
      <div class="nx">${p ? `<b>${esc(p.t)}</b> ${p.b ? 'até ' + fmtD(p.b) : p.livre ? '· ' + esc(p.livre.toLowerCase()) : 'sem prazo'}` : R.completo(a, D.cfg) ? 'Todas as etapas fechadas' : 'Falta fechar papel, validação ou Fiori'}</div>
      <div class="t2">${esc(R.fase(a, D.cfg, h)[0])} · ${a.padrinho ? 'padrinho ' + esc(a.padrinho) : R.semPadrinho(a) ? '<b class="cb">falta o padrinho</b>' : 'sem padrinho'}${sf ? ` · <b class="ci">${sf} a fechar</b>` : ''}</div>
      <div class="bb" role="img" aria-label="${k} de ${T.length} etapas"><i style="width:${Math.round(100 * k / T.length)}%;background:var(--ink)"></i></div></div>${R.semPadrinho(a) ? bd(s, 'Escolher padrinho') : p ? bd(si.k === 'mut' ? 'ok' : si.k, si.k === 'mut' ? 'Em dia' : si.l) : R.completo(a, D.cfg) ? bd('ok', 'Completo') : bd('info', 'Falta fechar')}</button>`;
  }).join('') || `<div class="empty">${V.busca || V.filtro ? 'Ninguém neste filtro.' : 'Nenhum novato em apadrinhamento.'}</div>`;
}
const CK = '<svg viewBox="0 0 12 12" fill="none" stroke="#fff" stroke-width="2.2" aria-hidden="true"><path d="M2 6.5 5 9l5-6"/></svg>';
const EU = () => ({ uid: (window.__FB || {}).uid || '', papel: (window.__FB || {}).papelGeral || '' });
const LIVRE = /^(ini|tre|tc1|tc2|s8|bvi)$/; // treinamento pode ter sido feito antes da semana prevista
function tFicha(a) {
  const h = hoje(), and = a.status === 'andamento', fs = R.fase(a, D.cfg, h), m = R.motivo(a.mot), f = fId(a.padrinhoId), c = and && f ? checa(f, { ja: true, exc: a.exc, id: a.id }) : null, pc = f && ((D.cfg.pad || {})[f.id] || {}), g = gestorDe(areaBase(a));
  const reprov = a.et && a.et.av4 && a.et.av4.res === 'nao', ed = and && PODE;
  return `<button class="link" data-a="volta" type="button">‹ ${a.status === 'andamento' ? 'Novatos' : 'Encerrados'}</button><div class="head"><h2>${esc(a.nome)}</h2></div>
    <div class="rgrid"><div>
    ${and ? `<div class="card onb"><div class="t2" style="color:#c9d1e0">Hoje, no ${Math.max(1, R.dia(a, h))}º dia</div><div class="fz">${esc(fs[0])}</div><div style="opacity:.85">${esc(fs[1])}</div></div>`
      : `<div class="card"><b>${a.status === 'liberado' ? 'Liberado' : 'Encerrado'} em ${fmtD(a.fim)}</b>${a.encerradoPor ? ' por ' + esc(a.encerradoPor) : ''}${a.obsFim ? '<br>' + esc(a.obsFim) : ''}</div>`}
    <div class="card"><dl class="kv"><dt>Função</dt><dd>${esc(a.funcao || '—')}</dd><dt>Área</dt><dd>${esc(a.area || '—')}${a.unidade ? ' · ' + esc(a.unidade) : ''}</dd><dt>Motivo</dt><dd>${esc(m.nome)}</dd><dt>Entrada</dt><dd>${fmtD(a.inicio)}</dd>
      <dt>Padrinho</dt><dd>${a.padrinho ? esc(a.padrinho) : R.semPadrinho(a) ? '<b class="cb">Falta escolher</b>' : 'Não exigido' + (a.local ? '. Responsável local: ' + esc(a.local) : '')}</dd><dt>Gestor</dt><dd>${g ? esc(g.nome) : 'A definir em Ajustes'}</dd><dt>Guardar papéis</dt><dd>até ${fmtD(R.guardarAte(a))}</dd></dl>
      ${c && c.bloqueia.length ? `<div class="av bad"><b>Padrinho impedido.</b> ${esc(c.bloqueia.join('. '))}. ${esc(pc.afIni ? R.trocaPor(pc.afIni, pc.afFim) : '')} O gestor imediato acompanha até haver outro.</div>` : ''}
      ${a.exc ? '<div class="av info">Padrinho aceito por exceção: guarde a aprovação do gestor imediato e da segurança.</div>' : ''}
      ${(a.padHist || []).map(x => `<div class="t2" style="margin-top:6px">Antes: ${esc(x.nome)}, até ${fmtD(x.ate)}${x.motivo ? ' (' + esc(x.motivo) + ')' : ''}${x.arq ? ` <button class="link" data-a="arq" data-v="${esc(x.arq)}" type="button">Abrir termo</button>` : ''}</div>`).join('')}
      ${a.obs ? `<div class="t2" style="margin-top:6px">${esc(a.obs)}</div>` : ''}
      ${ed && a.padrinho ? `<div class="actions"><button class="btn ghost" data-a="trocar" type="button">Trocar padrinho</button></div>` : ''}${ed && R.semPadrinho(a) ? '<div class="actions"><button class="btn primary" data-a="escolhe" type="button">Escolher padrinho</button></div>' : ''}</div>
    ${tAcomp(a, ed)}
    ${ed ? `<div class="card"><div class="ct">Encerrar</div><p class="cs">${R.completo(a, D.cfg) ? 'Todas as etapas estão fechadas.' : 'Para liberar, cada etapa precisa do papel assinado e do comprovante do Fiori, e cada avaliação, da validação da gerência.'}</p><textarea id="e-ob" rows="2" placeholder="Observação" aria-label="Observação do encerramento"></textarea><div class="actions"><button class="btn primary" data-a="encerra" data-v="liberado" type="button" ${R.completo(a, D.cfg) ? '' : 'disabled'}>Liberar</button><button class="btn ghost" data-a="encerra" data-v="encerrado" type="button">Encerrar sem liberar</button></div><p class="tip">Encerrar sem liberar é para quem saiu da empresa ou foi transferido.</p><button class="link" data-a="exclui" type="button" style="color:var(--bad)">Excluir registro</button></div>` : ''}
    </div><div><div class="lt" style="margin:4px 0 10px"><h3 style="margin:0">Agenda de ${esc(str(a.nome).split(' ')[0])}</h3><button class="btn sm ghost" data-a="agenda1" type="button" style="flex:none">Baixar agenda</button></div><ol class="tl">${R.etapas(a, D.cfg).map(e => {
      if (e.fase) { const on = and && e.a <= h && h <= e.b; return `<li><span class="dot fs ${on ? 'on' : ''}"></span><div class="fase ${on ? 'on' : ''}">${esc(e.t)}<br>${fmtD(e.a).slice(0, 5)} a ${fmtD(e.b)}</div></li>`; }
      const o = (a.et || {})[e.id], s = R.situacao(e, a, h, D.cfg), jaPode = e.id === 'rit' ? e.a <= h && a.et && a.et.av4 && a.et.av4.res !== 'nao' : LIVRE.test(e.id) || e.a <= h, tcn = { tc1: 1, tc2: 2 }[e.id], tc = !o && tcn && D.tc.get(a.fid + '|' + tcn);
      return `<li><span class="dot ${o ? o.res === 'nao' ? 'bad' : 'ok' : s.k === 'bad' ? 'bad' : s.k === 'warn' ? 'warn' : ''}">${o && o.res !== 'nao' ? CK : ''}</span><div class="card"><div class="lt"><b>${esc(e.t)}</b>${bd(s.k, s.l)}</div>
        <div class="t2">${o ? 'Feita em ' + fmtD(o.data) + (o.pontos != null && o.pontos !== '' ? ' · ' + esc(o.pontos) + ' pontos' : '') + (o.por ? ' · registrada por ' + esc(o.por) : '') : e.b ? e.a === e.b ? fmtD(e.a) : fmtD(e.a).slice(0, 5) + ' a ' + fmtD(e.b) : e.livre && e.a <= a.inicio ? '' : 'A partir de ' + fmtD(e.a)}</div>
        ${o ? `${o.teste ? `<div class="t2">Prova de percepção de risco aplicada por: ${esc(o.teste)}</div>` : ''}${o.obs ? `<div class="t2">${esc(o.obs)}</div>` : ''}
          ${o.res === 'nao' ? `<div class="av bad">Resultado não satisfatório. ${e.id === 'av4' ? 'O gestor imediato e o gerente da área definem o que fazer.' : 'Defina o reforço e refaça a avaliação.'}</div>` : ''}
          ${o.leitura && o.leitura.avisos && o.leitura.avisos.length ? `<div class="av warn">Papel conferido por ${esc(o.por)} com aviso: ${esc(o.leitura.avisos.join(' '))}</div>` : ''}
          ${tFecha(a, e, o, ed)}<div class="actions">${ed ? `<button class="btn sm ghost" data-a="desfaz" data-v="${e.id}" type="button">${o.res === 'nao' ? 'Refazer avaliação' : 'Corrigir registro'}</button>` : ''}</div>`
        : `${tPapeis(a, e)}${lDocs(e)}<div class="t2" style="margin-top:6px">${esc(e.quem)}</div>${e.nota ? `<div class="t2" style="margin-top:6px">${esc(e.nota)}</div>` : ''}
          ${tc ? `<div class="av info">Em Treinamentos consta Take Care ${tcn} em ${fmtD(tc)}.</div>` : ''}${e.id === 'rit' && reprov ? '<div class="av bad">Bloqueado: a avaliação final não foi satisfatória.</div>' : ''}
          ${ed && jaPode ? `<div class="actions"><button class="btn sm ${s.k === 'bad' || s.k === 'warn' ? 'primary' : 'ghost'}" data-a="reg" data-v="${e.id}" type="button" ${e.id === 'ini' && R.semPadrinho(a) ? 'disabled' : ''}>Registrar etapa</button></div>` : ''}`}</div></li>`; }).join('')}</ol></div></div>`;
}
/* formulários da etapa, prontos para imprimir e assinar */
const lDocs = e => e.docs.length ? `<ul class="docs">${e.docs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
const tPapeis = (a, e) => (e.pap || []).map(k => { const m = PP.modelo(k), tem = (D.cfg.modelos || {})[k], cont = k === 'checklist' && e.id !== 'ini';
  return `<div class="pap"><div class="main"><b>${esc(m.nome)}</b><div class="t2">${esc(m.ref)}${cont ? '. Continua a folha aberta no início' : ''}${k === 'termo' && R.semPadrinho(a) ? '. Sai sem o padrinho até você escolher' : ''}</div></div>${tem ? `<button class="btn sm ghost" data-a="papel" data-v="${k}" data-e="${e.id}" type="button">Baixar</button>` : bd('warn', 'Falta o modelo')}</div>`; }).join('');
/* da etapa feita ao comprovante guardado: papel, lançamento e comprovante */
const passo = (ok, t, x) => `<div class="fp"><span class="dot ${ok ? 'ok' : ''}">${ok ? CK : ''}</span><div><b>${t}</b>${x ? `<div class="t2">${x}</div>` : ''}</div></div>`;
function tFecha(a, e, o, ed) {
  const s = R.estado(e, a, D.cfg), fora = !R.vaiFiori(e.id, D.cfg), q = quemFiori(), robo = D.cfg.fiori === 'robo', b = (t, ac, c) => `<button class="btn sm ${c || 'ghost'}" data-a="${ac}" data-v="${e.id}" type="button">${t}</button>`, abre = (id, t) => `<button class="btn sm ghost" data-a="arq" data-v="${esc(id)}" type="button">${t}</button>`;
  const pv = e.val ? passo(o.val || o.antes, 'Validação da gerência', o.val ? `Por ${esc(o.val.por)}, em ${fmtD(o.val.em)}.` : o.antes ? 'Feita antes de entrar no portal.' : 'A PPA pede em toda avaliação de terceiro.') : '';
  if (s === 'nao') return o.arq ? `<div class="actions">${abre(o.arq, 'Abrir papel')}</div>` : '';
  const f = o.fiori, bt = [o.arq ? abre(o.arq, 'Abrir papel') : ed && !e.semPapel ? b('Anexar papel', 'anexa', 'primary') : '', s === 'valida' && a.status === 'andamento' && R.podeValidar(D.cfg, EU()) ? b('Validar', 'valida', 'primary') : '', f && f.arq ? abre(f.arq, 'Abrir comprovante') : '', ed && !fora && ['fila', 'erro', 'prova'].includes(s) ? b(s === 'prova' ? 'Anexar comprovante' : 'Lancei à mão', 'fiori', robo && s === 'fila' ? 'ghost' : 'primary') : '', ed && s === 'erro' && robo ? b('Pôr de novo na fila', 'refila') : ''].filter(Boolean).join('');
  return `<div class="fps">${e.semPapel ? '' : passo(o.arq, 'Papel assinado', o.arq ? '' : o.antes ? 'Feita antes de entrar no portal.' : 'Ainda não anexado.')}${pv}
    ${fora ? '' : passo(!!f, 'Lançamento no Fiori', f ? `Em ${fmtD(f.em)}${f.robo ? ', pelo robô' : f.por ? ', por ' + esc(f.por) : ''}.` : s === 'erro' ? `<span class="cb">${esc(o.fioriErro.motivo || 'Deu erro.')}</span>` : `${esc(R.itemFiori(e.id))}.${o.arq ? robo ? ' Na fila do robô.' : q ? ' Quem lança: ' + esc(q) + '.' : '' : ''}`) + passo(f && f.arq, 'Comprovante', f && !f.arq ? 'Marcado sem comprovante.' : '')}</div>${bt ? `<div class="actions">${bt}</div>` : ''}`;
}
/* fila do Fiori: de todos os novatos, o que falta entre a etapa feita e o comprovante */
function tFiori() {
  const L = R.filaFiori(D.ap, D.cfg), robo = D.cfg.fiori === 'robo', q = quemFiori();
  const G = [['erro', 'Deu erro: precisa de uma pessoa'], ['fila', robo ? 'Na fila do robô' : 'Para lançar'], ['prova', 'Falta o comprovante'], ['valida', 'Falta a gerência validar'], ['papel', 'Falta o papel assinado']];
  return `<p class="note" style="margin-top:0">${robo ? D.cfg.robo && D.cfg.robo.ligado ? 'O robô lança o que está na fila e guarda o comprovante. O que der erro volta para cá.' : '<b>O robô ainda não está ligado.</b> A fila já mostra o que ele vai lançar. Até lá, dá para lançar à mão e anexar o comprovante.' : q ? 'Quem lança: ' + esc(q) + '. Depois de lançar, anexe o comprovante (print ou PDF).' : 'Escolha em Ajustes quem lança no Fiori.'}</p>
    ${G.map(([k, t]) => { const M = L.filter(x => x.s === k); return M.length ? `<h3>${t} <span class="t2">(${M.length})</span></h3><div class="list">${M.map(x => { const pn = pnDe(fId(x.r.fid)); return `<div class="item ${k === 'erro' ? 'late' : ''}" style="cursor:default"><div class="main"><div class="t1">${esc(x.e.t)}</div><div class="t2"><button class="link" data-a="abre" data-v="${esc(x.r.id)}" type="button" style="padding:0">${esc(x.r.nome)}</button> · ${pn ? 'matrícula ' + esc(pn) : '<span class="cb">sem matrícula da ArcelorMittal</span>'} · feita em ${fmtD(x.o.data)}</div>
        ${k === 'erro' ? `<div class="av bad">${esc(x.o.fioriErro.motivo || 'Deu erro.')}</div>` : ''}<div class="nx">${esc(R.itemFiori(x.e.id))}</div>
        <div class="actions" style="justify-content:flex-start">${x.o.arq ? `<button class="btn sm ghost" data-a="arq" data-v="${esc(x.o.arq)}" type="button" style="flex:none">Abrir papel</button>` : ''}${PODE ? k === 'valida' ? R.podeValidar(D.cfg, EU()) ? `<button class="btn sm primary" data-a="valida" data-r="${esc(x.r.id)}" data-v="${x.e.id}" type="button" style="flex:none">Validar</button>` : '' : k === 'papel' ? `<button class="btn sm primary" data-a="anexa" data-r="${esc(x.r.id)}" data-v="${x.e.id}" type="button" style="flex:none">Anexar papel</button>` : `<button class="btn sm ${robo && k === 'fila' ? 'ghost' : 'primary'}" data-a="fiori" data-r="${esc(x.r.id)}" data-v="${x.e.id}" type="button" style="flex:none">${k === 'prova' ? 'Anexar comprovante' : 'Lancei à mão'}</button>${k === 'erro' && robo ? `<button class="btn sm ghost" data-a="refila" data-r="${esc(x.r.id)}" data-v="${x.e.id}" type="button" style="flex:none">Pôr de novo na fila</button>` : ''}` : ''}</div></div></div>`; }).join('')}</div>` : ''; }).join('') || '<div class="empty">Nada pendente no Fiori.</div>'}`;
}
/* tudo que o programa pede, com o modelo e o item do Fiori */
const trocaMod = k => { const x = (D.cfg.modelos || {})[k], m = PP.modelo(k); return m.troca && !(x && x.ppa) ? m.troca : ''; };
function tDocs() {
  const li = d => { const m = d.pap && PP.modelo(d.pap), x = d.pap && (D.cfg.modelos || {})[d.pap], tr = d.pap && !d.fora && trocaMod(d.pap);
    return `<div class="item" style="cursor:default"><div class="main"><div class="t1">${esc(d.t)}</div><div class="t2">${esc(d.q)} · ${esc(d.x)}</div><div class="nx">${d.f ? `Fiori: ${esc(d.f)}${d.duv ? ', a confirmar no sistema' : ''}` : 'Fiori: o manual não mostra um item só para este'}</div>${d.fora ? '<div class="t2">A PPA não pede. O manual do Fiori pede.</div>' : ''}${tr ? `<div class="av warn">${esc(tr)}</div>` : ''}
      ${x ? `<div class="actions" style="justify-content:flex-start"><button class="btn sm ghost" data-a="papelB" data-v="${d.pap}" type="button" style="flex:none">Baixar em branco</button></div>` : ''}</div>${m ? tr ? bd('warn', 'Modelo a trocar') : x ? bd('ok', 'Com modelo') : bd('warn', 'Falta o modelo') : bd('mut', 'Sem modelo')}</div>`; };
  return `<p class="note" style="margin-top:0">O que juntar em cada apadrinhamento de 365 dias, pela PPA.SST.056. Guarde o papel assinado aqui e anexe também no Fiori. Os itens do Fiori vêm do manual PO 0050 Rev. 3.</p>
    <h3>Do novato</h3><div class="list">${R.DOCS.map(li).join('')}</div><h3>Do padrinho</h3><div class="card"><ul class="docs">${R.DOCSPAD.map(([t, x]) => `<li><b>${esc(t)}:</b> ${esc(x)}</li>`).join('')}</ul></div><p class="tip">O programa de 30 dias pede o termo, a avaliação e a conclusão. A capacitação entra só se precisar.</p>`;
}
function tAgenda() {
  const h = hoje(), G = R.agenda(andamento().filter(novo).filter(passa), D.cfg, h);
  return `<div class="top2"><input id="buscag" type="search" placeholder="Buscar novato, padrinho ou área" aria-label="Buscar" value="${esc(V.busca)}" style="flex:1;min-width:180px"><button class="btn ghost" data-a="agendaT" type="button">Baixar agenda</button></div><div id="ag">${lAgenda(G)}</div>`;
}
const lAgenda = G => G.map(q => `<h3>${esc(q.g)} <span class="t2">(${q.L.length})</span></h3><div class="list">${q.L.map(i => `<button class="item ${i.s.k === 'bad' ? 'late' : ''}" data-a="abre" data-v="${esc(i.r.id)}" type="button"><div class="dd"><b>${i.d.slice(8, 10)}</b><span>${['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][+i.d.slice(5, 7) - 1]}</span></div><div class="main"><div class="t1">${esc(i.t)}</div><div class="t2">${esc(i.r.nome)}${i.r.padrinho ? ' · padrinho ' + esc(i.r.padrinho) : ''}</div>${i.e ? `<div class="t2">${esc(i.e.quem)}</div>` : ''}</div>${bd(i.s.k === 'mut' ? 'ok' : i.s.k, i.s.k === 'mut' ? 'No prazo' : i.s.l)}</button>`).join('')}</div>`).join('') || `<div class="empty">${V.busca ? 'Ninguém com esse nome.' : 'Nada para fazer.'}</div>`;
function baixaAgenda(L, quem) {
  const h = hoje(); PrevRel.escolher({ modelo: 'rel_painel', titulo: 'Agenda de apadrinhamento', cols: [{ t: 'Novato' }, { t: 'Etapa' }, { t: 'De', tipo: 'data' }, { t: 'Até', tipo: 'data' }, { t: 'Quem faz' }, { t: 'Papéis' }, { t: 'Padrinho' }, { t: 'Situação' }],
    linhas: L.flatMap(a => R.tarefas(a, D.cfg).map(e => [a.nome, e.t, e.a, e.b, e.quem, (e.pap || []).map(k => PP.modelo(k).nome).concat(e.docs).join(', '), a.padrinho || (R.semPadrinho(a) ? 'Falta escolher' : ''), (o => o ? 'Feita em ' + fmtD(o.data) : R.situacao(e, a, h, D.cfg).l)((a.et || {})[e.id])])), filtros: quem, arquivo: 'Agenda de apadrinhamento' });
}
function tAcomp(a, ed) {
  return `<div class="card"><div class="ct">Conversas com o padrinho</div>${(a.acomp || []).map(x => `<div class="ritem"><div class="main"><b>${fmtD(x.data)}</b> · ${esc(x.por)}<br>${esc(x.texto)}</div>${x.ok ? bd('ok', 'Evoluindo bem') : bd('warn', 'Precisa de atenção')}</div>`).join('') || '<p class="cs">Nenhuma conversa registrada.</p>'}
    ${ed ? '<textarea id="c-tx" rows="2" placeholder="O que foi conversado" aria-label="O que foi conversado"></textarea><label class="fi"><input type="checkbox" id="c-ok" checked><span>Evoluindo bem</span></label><div class="actions"><button class="btn sm ghost" data-a="acomp" type="button">Registrar conversa</button></div>' : ''}</div>`;
}
/* registro feito antes das etapas */
function tAntigo(a) {
  const ed = a.status === 'andamento' && PODE;
  return `<button class="link" data-a="volta" type="button">‹ ${a.status === 'andamento' ? 'Novatos' : 'Encerrados'}</button><div class="head"><h2>${esc(a.nome)}</h2></div>
    <div class="card"><dl class="kv"><dt>Padrinho</dt><dd>${esc(a.padrinho)}</dd><dt>Função</dt><dd>${esc(a.funcao || '—')}</dd><dt>Área</dt><dd>${esc(a.area || '—')}</dd><dt>Período</dt><dd>${fmtD(a.inicio)} a ${fmtD(a.fimPrevisto)}</dd><dt>Adesivo</dt><dd>${a.ident ? 'Entregue' : 'Sem registro de entrega'}</dd></dl>${a.obs ? `<p class="t2">${esc(a.obs)}</p>` : ''}
      ${a.status !== 'andamento' ? `<div class="av info">${a.status === 'liberado' ? 'Liberado' : 'Encerrado'} em ${fmtD(a.fim)}${a.encerradoPor ? ' por ' + esc(a.encerradoPor) : ''}. ${esc(a.obsFim || '')}</div>` : ''}</div>
    ${ed ? `<div class="card"><div class="ct">Passar para as etapas da PPA</div><p class="cs">As datas são calculadas pela entrada, e nada do registro atual se perde. Depois você registra o que já foi feito.</p>${sel('o-mot', 'Motivo', MOTS('adm').map(m => [m.id, m.nome]), 'adm')}<label for="o-ent">Data de entrada</label><input type="date" id="o-ent" value="${esc(a.inicio)}"><div class="actions"><button class="btn primary" data-a="migra" type="button">Passar para as etapas</button></div></div>` : ''}
    ${tAcomp(a, ed)}
    ${ed ? '<div class="card"><div class="ct">Encerrar</div><textarea id="e-ob" rows="2" placeholder="Observação" aria-label="Observação do encerramento"></textarea><div class="actions"><button class="btn primary" data-a="encerra" data-v="liberado" type="button">Liberar</button><button class="btn ghost" data-a="encerra" data-v="encerrado" type="button">Encerrar sem liberar</button></div><button class="link" data-a="exclui" type="button" style="color:var(--bad)">Excluir registro</button></div>' : ''}`;
}
function tPad() {
  const cont = new Map(); andamento().forEach(a => { if (a.padrinhoId) { if (!cont.has(a.padrinhoId)) cont.set(a.padrinhoId, []); cont.get(a.padrinhoId).push(a); } });
  const q = norm(V.bp), base = ativos().filter(f => q ? norm(f.nome + ' ' + f.funcao + ' ' + areaDe(f)).includes(q) : cont.has(f.id) || ((D.cfg.pad || {})[f.id] || {}).posto).slice(0, 30);
  D.func.filter(f => cont.has(f.id) && f.ativo === false && (!q || norm(f.nome).includes(q))).forEach(f => base.unshift(f));
  return `<p class="note" style="margin-top:0">Critérios da PPA: 2 anos no posto, sem medida disciplinar de segurança em 12 meses, Take Care 2, treinamentos em dia e até 3 afilhados. O crachá de atividades críticas você confere à parte. Busque qualquer funcionário para ver se ele pode ser padrinho.</p>
    <div class="top2"><input id="bp" type="search" placeholder="Buscar funcionário" aria-label="Buscar funcionário" value="${esc(V.bp)}" style="flex:1;min-width:180px"></div>
    <div class="list">${base.map(f => { const L = cont.get(f.id) || [], c = checa(f, { ja: true }), cheio = L.length >= 3, p = (D.cfg.pad || {})[f.id] || {};
      return `<div class="item" style="cursor:default"><div class="main"><div class="t1">${esc(f.nome)}</div><div class="t2">${esc(f.funcao || '')} · ${esc(areaDe(f))}${p.posto ? ' · no posto desde ' + fmtD(p.posto) : ''}</div>
        <div class="nx">${L.length} de 3 afilhados${L.length ? ': ' + L.map(a => `<button class="link" data-a="abre" data-v="${esc(a.id)}" type="button">${esc(a.nome)}</button>`).join(' ') : ''}</div>
        ${c.bloqueia.length ? `<div class="av bad">${c.bloqueia.map(esc).join('<br>')}</div>` : ''}${c.confere.length ? `<div class="av warn">${c.confere.map(esc).join('<br>')}</div>` : ''}
        ${PODE ? `<div class="actions" style="justify-content:flex-start"><button class="btn sm ghost" data-a="dpad" data-v="${esc(f.id)}" type="button" style="flex:none">Data no posto e afastamento</button></div>` : ''}</div>${c.bloqueia.length ? bd('bad', 'Bloqueado') : cheio ? bd('warn', 'Completo') : c.confere.length ? bd('warn', 'Conferir') : bd('ok', 'Pode apadrinhar')}</div>`; }).join('') || `<div class="empty">${q ? 'Ninguém com esse nome.' : 'Nenhum padrinho ainda.'}</div>`}</div>`;
}
function tAvisos(L) {
  const q = D.cfg.avisos || [];
  return `<p class="note" style="margin-top:0">A tela avisa ${R.AVISO} dias antes do prazo e quando ele vence. ${q.length ? 'No celular, recebem: ' + PERFIS.filter(p => q.includes(p[0])).map(p => p[1]).join(', ') + '.' : 'Ninguém recebe no celular ainda: escolha em Ajustes.'}</p>
    <div class="list">${L.map(a => `<button class="item ${a.k === 'bad' ? 'late' : ''}" data-a="abre" data-v="${esc(a.id)}" type="button"><div class="main"><div class="t1">${esc(a.t)}</div><div class="t2">${esc(a.x)}</div></div>${bd(a.k, a.k === 'bad' ? 'Agir agora' : a.k === 'warn' ? a.tipo === 'papel' ? 'Papel' : a.tipo === 'valida' ? 'Validar' : 'Chegando' : 'Fiori')}</button>`).join('') || '<div class="empty">Nenhum aviso.</div>'}</div>`;
}
function tEnc() {
  const L = D.ap.filter(a => a.status !== 'andamento').sort((a, b) => str(b.fim).localeCompare(str(a.fim)));
  return `<div class="top2"><span style="flex:1" class="note">Guarde os papéis por 24 meses a partir da entrada.</span><button class="btn ghost" data-a="exportar" type="button">Exportar</button></div><div class="list">${L.map(a => `<button class="item" data-a="abre" data-v="${esc(a.id)}" type="button"><div class="main"><div class="t1">${esc(a.nome)}</div><div class="t2">${esc(a.funcao || '')} · ${a.padrinho ? 'padrinho ' + esc(a.padrinho) : 'sem padrinho'} · entrada ${fmtD(a.inicio)}</div></div>${bd(a.status === 'liberado' ? 'ok' : 'mut', (a.status === 'liberado' ? 'Liberado ' : 'Encerrado ') + fmtD(a.fim))}</button>`).join('') || '<div class="empty">Nenhum encerrado.</div>'}</div>`;
}
const sel = (id, l, o, v, dis) => `<label for="${id}">${l}</label><select id="${id}" ${dis ? 'disabled' : ''}>${o.map(([a, b]) => `<option value="${esc(a)}" ${a === v ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>`;
function tAjustes() {
  const c = D.cfg, d = !CFG, areas = [...new Set(ativos().map(f => str(f.area).trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt')), U = usuarios();
  return `${d ? '<div class="ro-banner">Só Administrador e Gestão mudam os ajustes.</div>' : ''}
    <div class="card"><div class="ct">Quem recebe os avisos no celular</div><p class="cs">Sem ninguém marcado, os avisos ficam só na aba Avisos. O padrinho não aparece aqui porque não tem usuário no portal.</p>${PERFIS.map(([k, t]) => `<label class="fi"><input type="checkbox" data-cfg="avisos" value="${k}" ${(c.avisos || []).includes(k) ? 'checked' : ''} ${d ? 'disabled' : ''}><span>${t}</span></label>`).join('')}</div>
    <div class="card"><div class="ct">Quem lança no Fiori</div><p class="cs">O robô ainda vai ser criado; escolhido aqui, ele já ganha a fila. A PPA deixa o terceiro no papel, e o manual de contratadas pede o Fiori: aqui cada etapa guarda os dois.</p>${sel('cfg-fiori', 'Responsável', [['', 'Ainda não definido'], ['robo', 'Robô do portal']].concat(Object.entries(QUEM), U.map(u => ['u:' + u.uid, u.nome])), c.fiori || '', d)}
      <p class="cs" style="margin-top:12px">Etapas que precisam ir para o Fiori</p>${[...new Map(['mfa', 'r30'].concat(c.sf ? 'sf' : [], 'adm').flatMap(m => R.tarefas({ inicio: hoje(), mot: m, et: {} }, c)).map(e => [e.id, e.t]))].map(([k, t]) => `<label class="fi"><input type="checkbox" data-cfg="fioriFora" value="${k}" ${R.vaiFiori(k, c) ? 'checked' : ''} ${d ? 'disabled' : ''}><span>${esc(t)}<br><span class="t2">${esc(R.itemFiori(k))}</span></span></label>`).join('')}</div>
    <div class="card"><div class="ct">Quem valida as avaliações</div><p class="cs">A PPA pede que a gerência da empresa terceira valide as avaliações de 30, 90, 120 e 365 dias.</p>${sel('cfg-valida', 'Quem valida', [['', 'Administrador, Gestão ou Gerente']].concat(U.map(u => ['u:' + u.uid, u.nome])), c.valida || '', d)}</div>
    <div class="card"><div class="ct">O que não está na PPA</div><p class="cs">Vinha do PO 0058. Fica guardado aqui e não segura a liberação do novato.</p>${sel('cfg-tc2', 'Take Care 1 e 2 do afilhado', [['', 'Sem prazo'], ['0058', 'PO 0058: 5ª semana e da 13ª à 24ª'], ['0050', 'Manual de contratadas: 6 meses entre um e outro']], c.tc2 || '', d)}<label class="fi"><input type="checkbox" id="cfg-sf" ${c.sf ? 'checked' : ''} ${d ? 'disabled' : ''}><span>Permitir a regra reduzida entre Barra Mansa e Resende<br><span class="t2">A PPA pede 365 dias para quem vem de outra unidade.</span></span></label></div>
    <div class="card"><div class="ct">Gestor imediato de cada área</div><p class="cs">Ele faz as avaliações com o padrinho e acompanha o novato quando falta padrinho.</p><datalist id="dl-g">${ativos().map(f => `<option value="${esc(f.nome)}">`).join('')}</datalist>${areas.map((a, i) => { const g = gestorDe(a); return `<label for="g-${i}">${esc(a)}</label><input id="g-${i}" list="dl-g" data-gest="${esc(a)}" value="${esc(g ? g.nome : '')}" placeholder="A definir" ${d ? 'disabled' : ''}>${g && !U.some(u => u.uid === g.uid) ? '<div class="tip">Sem usuário no portal: não recebe aviso no celular.</div>' : ''}`; }).join('') || '<p class="cs">Nenhuma área no cadastro.</p>'}</div>
    <div class="card"><div class="ct">Modelos para baixar</div><p class="cs">Cada etapa oferece estes formulários já com os dados do novato. Os arquivos ficam guardados aqui, só para quem entra no portal.</p>${PP.MODELOS.map(m => { const x = (c.modelos || {})[m.id]; return `<div class="pap"><div class="main"><b>${esc(m.nome)}</b><div class="t2">${esc(m.ref)}${trocaMod(m.id) ? '. <b class="cw">' + esc(trocaMod(m.id)) + '</b>' : ''}${x ? ' · enviado em ' + fmtD(x.em) + (x.por ? ' por ' + esc(x.por) : '') : ''}</div></div>${x ? `<button class="btn sm ghost" data-a="papelB" data-v="${m.id}" type="button">Em branco</button>` : bd('warn', 'Falta o modelo')}</div>`; }).join('')}${PODE ? '<label for="m-arq">Enviar ou trocar modelos (PDF)</label><input type="file" id="m-arq" accept="application/pdf" multiple><p class="tip">Pode escolher os cinco de uma vez. A tela reconhece cada um.</p>' : ''}</div>
    <div class="card"><div class="ct">De onde vem cada informação</div><ul class="docs"><li><b>Medida disciplinar:</b> Avaliação de desempenho, aba Advertências. O motivo de segurança bloqueia o padrinho por 12 meses, salvo exceção aprovada.</li><li><b>Treinamentos do padrinho:</b> módulo Treinamentos, pelos obrigatórios da função. Vencido bloqueia; o que não consta pede conferência. O Take Care 2 também sai de lá.</li><li><b>Prazo das avaliações:</b> a PPA diz só depois de 30, 90, 120 e 365 dias. A tela dá 7 dias para fazer.</li><li><b>Fixo ou móvel:</b> escolhido na Admissão. O fixo entra aqui sozinho quando a admissão é concluída.</li></ul></div>`;
}
const usuarios = () => { const u = (window.__FB && window.__FB.users && window.__FB.users()) || {}; return Object.keys(u).map(uid => ({ uid, nome: u[uid].nome, papel: u[uid].papel, ativo: u[uid].ativo })).filter(x => x.ativo !== false && x.papel !== 'funcionario'); };
async function salvaCfg(d) { try { await db.doc('apadrinhamento/_cfg').set(Object.assign({}, d, { em: new Date().toISOString(), por: MEU }), { merge: true }); toast('Ajuste salvo.', 'ok'); } catch (e) { handle(e); render(); } }

/* ---------- cadastro e troca de padrinho ---------- */
const MOTS = v => R.MOTIVOS.filter(m => !m.fora || D.cfg.sf || m.id === v); // regra fora da PPA só aparece se liberada em Ajustes
function opcoes(area) {
  const q = norm(F.q), L = ativos().filter(f => f.id !== F.fid && f.id !== F.atual && (q ? norm(f.nome + ' ' + f.funcao).includes(q) : area && norm(f.area) === norm(area))).map(f => ({ f, c: checa(f, { area, exc: F.exc }) }))
    .sort((a, b) => a.c.bloqueia.length - b.c.bloqueia.length || a.c.confere.length - b.c.confere.length || str(a.f.nome).localeCompare(str(b.f.nome), 'pt'));
  const s = F.p && !L.slice(0, 12).some(x => x.f.id === F.p) && fId(F.p); const M = (s ? [{ f: s, c: checa(s, { area, exc: F.exc }) }] : []).concat(L.slice(0, 12));
  return (M.map(({ f, c }) => { const n = andamento().filter(a => a.padrinhoId === f.id).length, b = c.bloqueia.length, on = F.p === f.id && !b;
    return `<button type="button" class="opt ${on ? 'on' : ''}" data-a="pega" data-v="${esc(f.id)}" aria-pressed="${on}" ${b ? 'disabled' : ''}><span class="main"><b>${esc(f.nome)}</b><br><span class="t2">${esc(f.funcao || '')} · ${esc(areaDe(f))} · ${n} de 3 afilhados</span>${b ? `<br><span class="t2 cb">${c.bloqueia.map(esc).join('<br>')}</span>` : c.confere.length ? `<br><span class="t2 cw">${c.confere.map(esc).join('<br>')}</span>` : ''}</span>${bd(b ? 'bad' : on ? 'info' : c.confere.length ? 'warn' : 'ok', b ? 'Bloqueado' : on ? 'Escolhido' : c.confere.length ? 'Conferir' : 'Apto')}</button>`; }).join('') || `<div class="empty">${q ? 'Ninguém com esse nome.' : 'Busque o padrinho pelo nome.'}</div>`) + (L.length > 12 ? `<p class="tip">Mostrando 12 de ${L.length}. Busque pelo nome para achar os outros.</p>` : '');
}
const confere = area => { const f = F.p && fId(F.p); return f ? checa(f, { area, exc: F.exc }).confere : []; };
const blocoConf = area => { const L = confere(area); return L.length ? `<div class="av warn">${L.map(esc).join('<br>')}<label class="fi"><input type="checkbox" id="k-conf" ${F.conf ? 'checked' : ''}><span>Conferi os pontos acima</span></label></div>` : ''; };
const areaN = () => { const f = F.fid && fId(F.fid); return f ? str(f.area).trim() : ''; };
function jNovo() {
  const f = F.fid && fId(F.fid), v = R.VINCULOS.find(x => x.id === F.vin), m = R.motivo(F.mot), pd = R.pedePadrinho(F.mot);
  return topo('Cadastrar novato') + `<datalist id="dl-f">${ativos().map(x => `<option value="${esc(x.nome)}">`).join('')}</datalist><label for="k-nome">Funcionário</label><input id="k-nome" list="dl-f" value="${esc(F.nome)}" placeholder="Escolha da lista" autocomplete="off">${f ? `<div class="tip">${esc(f.funcao || 'sem função')} · ${esc(areaDe(f) || 'sem área')} · admissão ${fmtD(f.admissao)}</div>` : ''}
    ${sel('k-vin', 'Vínculo na ArcelorMittal', R.VINCULOS.map(x => [x.id, x.nome]), F.vin)}
    ${!v.dentro ? `<div class="av info">O móvel (spot) fica fora do apadrinhamento.</div>` : `
    ${sel('k-mot', 'Motivo', MOTS(F.mot).map(x => [x.id, x.nome]), F.mot)}${m.nota ? `<div class="tip">${esc(m.nota)}</div>` : ''}<label for="k-ini">${F.mot === 'tmp' ? 'Início como temporário' : /^r/.test(F.mot) ? 'Data do retorno' : 'Data de entrada'}</label><input type="date" id="k-ini" value="${esc(F.inicio)}">
    <h3>Datas calculadas</h3><div class="card">${F.inicio ? R.tarefas({ inicio: F.inicio, mot: F.mot, et: {} }, D.cfg).map(e => `<div class="dl"><span>${esc(e.t)}</span><span>${e.b ? e.a === e.b ? fmtD(e.a) : fmtD(e.a).slice(0, 5) + ' a ' + fmtD(e.b) : e.livre ? esc(e.livre.toLowerCase()) : e.a > F.inicio ? 'a partir de ' + fmtD(e.a) : 'sem prazo'}</span></div>`).join('') : 'Preencha a data.'}</div>
    ${jFeitas()}
    ${pd ? `<h3>Padrinho</h3><label class="fi"><input type="checkbox" id="k-exc" ${F.exc ? 'checked' : ''}><span>Exceção aprovada pelo gestor imediato e pela segurança</span></label><input id="k-q" type="search" placeholder="Buscar padrinho pelo nome ou função" aria-label="Buscar padrinho" value="${esc(F.q)}"><div class="list" id="k-ops" style="margin-top:8px">${opcoes(areaN())}</div><div id="k-cf">${blocoConf(areaN())}</div>`
      : m.tipo === 'sf' ? `<div class="av info">Não precisa de padrinho: um responsável local acompanha por pelo menos 1 semana.</div><label for="k-loc">Responsável local</label><input id="k-loc" list="dl-f" value="${esc(F.local)}">` : '<div class="av info">Este motivo não pede padrinho.</div>'}
    <label for="k-obs">Observações</label><textarea id="k-obs" rows="2">${esc(F.obs)}</textarea><button class="btn big primary" data-a="salva" type="button" style="margin-top:12px">Salvar cadastro</button>`}`;
}
/* quem já trabalha: as etapas que já abriram podem entrar com a data real em que foram feitas */
const jaAbertas = () => F.inicio && F.inicio < hoje() ? R.tarefas({ inicio: F.inicio, mot: F.mot, et: Object.fromEntries(Object.entries(F.feitas).filter(([, v]) => v.data).map(([k, v]) => [k, v])) }, D.cfg).filter(e => e.a <= hoje() && e.id !== 'rit') : [];
const jFeitas = () => { const L = jaAbertas(); return L.length ? `<h3>O que já foi feito</h3><p class="tip" style="margin-top:0">Para quem já trabalha: preencha a data real de cada etapa feita. O que ficar em branco entra como pendente.</p><div class="card">${L.map(e => { const q = F.feitas[e.id] || {}; return `<div class="ft"><label for="q-${e.id}">${esc(e.t)}</label><div class="fl"><input type="date" id="q-${e.id}" data-ft="${e.id}" max="${hoje()}" value="${esc(q.data || '')}">${e.av ? `<select data-ftr="${e.id}" aria-label="Resultado"><option value="">Resultado</option><option value="sim" ${q.res === 'sim' ? 'selected' : ''}>Satisfatório</option><option value="nao" ${q.res === 'nao' ? 'selected' : ''}>Não satisfatório</option></select>` : ''}<label class="fi" style="margin:0"><input type="checkbox" data-ftf="${e.id}" ${q.fiori ? 'checked' : ''}><span>No Fiori</span></label></div></div>`; }).join('')}</div>` : ''; };
function valFeitas() {
  const et = {}, agora = new Date().toISOString(); for (const e of jaAbertas()) { const q = F.feitas[e.id] || {}; if (!q.data) continue;
    if (q.data > hoje()) { toast(`${e.t}: a data não pode ser futura.`, 'bad'); return null; } if (!LIVRE.test(e.id) && q.data < e.a) { toast(`${e.t}: só a partir de ${fmtD(e.a)}.`, 'bad'); return null; } if (e.av && !q.res) { toast(`${e.t}: escolha o resultado.`, 'bad'); return null; }
    et[e.id] = { data: q.data, por: MEU, em: agora, arq: '', arqNome: '', antes: true, fiori: q.fiori ? { em: hoje(), por: MEU } : null, obs: '' }; if (e.av) et[e.id].res = q.res; }
  return et;
}
const jEscolher = () => { const a = D.ap.find(x => x.id === V.id);
  return topo('Escolher padrinho') + `<p style="margin:0 0 8px">${esc(a.nome)} · ${esc(a.funcao || '')} · na área desde ${fmtD(a.inicio)}</p><label class="fi"><input type="checkbox" id="k-exc" ${F.exc ? 'checked' : ''}><span>Exceção aprovada pelo gestor imediato e pela segurança</span></label>
    <input id="k-q" type="search" placeholder="Buscar padrinho pelo nome ou função" aria-label="Buscar padrinho" value="${esc(F.q)}"><div class="list" id="k-ops" style="margin-top:8px">${opcoes(areaBase(a))}</div><div id="k-cf">${blocoConf(areaBase(a))}</div><button class="btn big primary" data-a="defPad" type="button" style="margin-top:12px">Salvar padrinho</button>`; };
const jTrocar = () => { const a = D.ap.find(x => x.id === V.id), p = (D.cfg.pad || {})[a.padrinhoId] || {};
  return topo('Trocar padrinho') + `<p style="margin:0 0 8px">${esc(a.nome)} está com ${esc(a.padrinho)}.</p>${p.afIni ? `<div class="av warn">${esc(R.trocaPor(p.afIni, p.afFim))}</div>` : ''}
    ${sel('t-mot', 'Motivo da troca', [['Afastamento do padrinho', 'Afastamento do padrinho'], ['Deixou de atender aos critérios', 'Deixou de atender aos critérios'], ['Saiu da empresa', 'Saiu da empresa'], ['Mudança de área ou turno', 'Mudança de área ou turno']], F.tmot)}
    <label for="k-q">Novo padrinho</label><input id="k-q" type="search" placeholder="Buscar pelo nome ou função" value="${esc(F.q)}"><div class="list" id="k-ops" style="margin-top:8px">${opcoes(areaBase(a))}</div><div id="k-cf">${blocoConf(areaBase(a))}</div>
    <label for="t-arq">Novo termo assinado</label><input type="file" id="t-arq" accept="application/pdf,image/*"><button class="btn big primary" data-a="troca" type="button" style="margin-top:12px">Confirmar troca</button>`; };
const redes = () => { const s = $('#sheet'), y = s.scrollTop; s.innerHTML = F.t === 'novo' ? jNovo() : F.t === 'escolhe' ? jEscolher() : jTrocar(); s.scrollTop = y; };
const redesPad = () => { const ar = F.t === 'novo' ? areaN() : areaBase(D.ap.find(x => x.id === V.id)); $('#k-ops').innerHTML = opcoes(ar); $('#k-cf').innerHTML = blocoConf(ar); };
function valPad(area) {
  const f = F.p && fId(F.p); if (!f) { toast('Escolha o padrinho.', 'bad'); return null; }
  const c = checa(f, { area, exc: F.exc }); if (c.bloqueia.length) { toast('Esse padrinho está bloqueado: ' + c.bloqueia[0] + '.', 'bad'); return null; }
  if (c.confere.length && !F.conf) { toast('Confira os pontos do padrinho e marque a caixa.', 'bad'); return null; }
  return { f, conf: c.confere.length ? { por: MEU, em: new Date().toISOString(), itens: c.confere.map(t => /disciplinar/i.test(t) ? 'Medidas disciplinares conferidas' : t) } : null }; // sem detalhe: a equipe toda lê este registro
}

/* ---------- papel assinado (arquivos/{id} em partes, igual aos treinamentos) ---------- */
const PARTE = 700000, MAX = 12 * 1024 * 1024;
const lerURL = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(f); });
async function guardaArq(file, ref) {
  const img = /^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type), pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (!img && !pdf) throw { userMsg: 'Anexe uma foto ou um PDF.' }; if (file.size > MAX) throw { userMsg: 'Arquivo maior que 12 MB. Reduza o PDF ou mande uma foto.' };
  if (!navigator.onLine) throw { userMsg: 'Anexar o papel precisa de internet.' };
  let url = await lerURL(file);
  if (img) { const im = new Image(); await new Promise((ok, no) => { im.onload = ok; im.onerror = () => no({ userMsg: 'Não consegui abrir essa foto. Tente em JPG ou PDF.' }); im.src = url; }); const k = Math.min(1, 1800 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); url = c.toDataURL('image/jpeg', .82); }
  const b = url.slice(url.indexOf(',') + 1), partes = Math.max(1, Math.ceil(b.length / PARTE)), r = db.collection('arquivos').doc();
  try { for (let i = 0; i < partes; i++) await db.doc(`arquivos/${r.id}/p/${i}`).set({ i, d: b.slice(i * PARTE, (i + 1) * PARTE) });
    await r.set({ nome: str(file.name) || 'papel assinado', tipo: img ? 'image/jpeg' : 'application/pdf', tam: Math.round(b.length * .75), partes, ref, criadoEm: new Date().toISOString(), por: (window.__FB || {}).uid || '' }); }
  catch (e) { throw { userMsg: 'Não foi possível guardar o papel. Seu perfil pode não ter permissão em Treinamentos.' }; }
  return r.id;
}
async function abreArq(id) {
  const w = window.open('', '_blank'); if (w) w.document.write('<p style="font:16px system-ui;padding:20px">Abrindo o arquivo…</p>');
  try { const m = await db.doc('arquivos/' + id).get(); if (!m.exists) throw { userMsg: 'Arquivo não encontrado.' }; const meta = m.data(); let b = ''; for (let i = 0; i < +meta.partes; i++) { const p = await db.doc(`arquivos/${id}/p/${i}`).get(); if (!p.exists) throw { userMsg: 'Arquivo incompleto. Tente de novo em instantes.' }; b += p.data().d; }
    const bin = atob(b), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); const url = URL.createObjectURL(new Blob([u], { type: meta.tipo === 'image/jpeg' ? 'image/jpeg' : 'application/pdf' }));
    if (w && !w.closed) w.location.href = url; else { const l = document.createElement('a'); l.href = url; l.download = meta.nome; document.body.appendChild(l); l.click(); l.remove(); } setTimeout(() => URL.revokeObjectURL(url), 120000);
  } catch (e) { if (w) w.close(); handle(e, 'Não foi possível abrir o arquivo.'); }
}
/* ---------- formulários para baixar ---------- */
const bytes = async id => { const m = await db.doc('arquivos/' + id).get(); if (!m.exists) throw { userMsg: 'Modelo não encontrado. Envie de novo em Ajustes.' }; let b = ''; for (let i = 0; i < +m.data().partes; i++) { const p = await db.doc(`arquivos/${id}/p/${i}`).get(); if (!p.exists) throw { userMsg: 'Modelo incompleto. Envie de novo em Ajustes.' }; b += p.data().d; } return Uint8Array.from(atob(b), c => c.charCodeAt(0)); };
const pdfLib = () => window.PDFLib ? Promise.resolve(window.PDFLib) : new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js'; s.onload = () => ok(window.PDFLib); s.onerror = () => no({ userMsg: 'Baixar o formulário precisa de internet.' }); document.head.appendChild(s); });
function baixa(nome, u8) { const url = URL.createObjectURL(new Blob([u8], { type: 'application/pdf' })), l = document.createElement('a'); l.href = url; l.download = nome; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
/* matrícula na ArcelorMittal (PN); sem ela o campo sai em branco para preencher à mão */
const pnDe = f => { if (!f) return ''; for (const k of ['matCliente', 'pn', 'matriculaAM', 'matricula']) { const n = str(f[k]).replace(/\D/g, ''); if (/^70\d{6}$/.test(n)) return n; } return ''; };
const dadosPapel = (a, k) => { const f = fId(a.fid), p = fId(a.padrinhoId), g = gestorDe(areaBase(a)); return { nome: a.nome, pn: pnDe(f), funcao: a.funcao, empresa: D.emp || 'PREVINE', area: a.area, setor: str(a.area).split(' / ').pop(), unidade: a.unidade, admissao: fmtD((f && f.admissao) || a.inicio), data: k === 'termo' ? fmtD(a.inicio) : '', padrinho: a.padrinho || '', padrinhoPn: pnDe(p), padrinhoExc: a.exc ? a.padrinho : '', gestor: g ? g.nome : '', gestorContrato: '', ['mot_' + LE.linhaMot(a.mot)]: 'X' }; };
/* o código leva só o id do registro: quem ler o QR fora do portal não descobre de quem é */
const seloDe = async (a, k, et) => ({ qrcode: await LE.qrGen(), texto: i => LE.qrTexto({ reg: a.id, form: k, et, mot: a.mot, pag: i }) });
async function baixaPapel(k, a, b) {
  const x = (D.cfg.modelos || {})[k], t = b.textContent; if (!x) return; b.disabled = true; b.textContent = 'Preparando…';
  try { const u = await bytes(x.arq); await baixa(PP.modelo(k).nome + (a ? ' - ' + a.nome : ' (em branco)') + '.pdf', a ? await PP.preencher(await pdfLib(), u, dadosPapel(a, k), await seloDe(a, k, b.dataset.e || '')) : u); } catch (e) { handle(e, 'Não foi possível baixar o formulário.'); }
  b.disabled = false; b.textContent = t;
}
async function enviaModelos(files) {
  const novos = {}, sobra = []; toast('Enviando…');
  try { const L = await pdfLib(); for (const f of files) { const k = await PP.identifica(L, new Uint8Array(await f.arrayBuffer()), f.name).catch(() => ''); if (!k) { sobra.push(f.name); continue; } novos[k] = { arq: await guardaArq(f, 'apadrinhamento/modelo/' + k), nome: str(f.name), em: hoje(), por: MEU, ppa: await PP.daPPA(L, new Uint8Array(await f.arrayBuffer())) }; } }
  catch (e) { handle(e, 'Não foi possível enviar.'); }
  if (Object.keys(novos).length) { await salvaCfg({ modelos: novos }); GAB = null; D.cfg.modelos = Object.assign({}, D.cfg.modelos, novos); }
  render(); if (sobra.length) toast('Não reconheci: ' + sobra.join(', ') + '. Ponha no nome termo, orientação, carteirinha, avaliação ou percepção.', 'bad');
}
/* ---------- papel anexado: lê, sugere e quem anexa confirma ---------- */
let GAB = null, PAP = null; // PAP = { file, l, lendo, n }: papel escolhido na janela aberta
const gabarito = () => GAB || (GAB = (async () => { const x = (D.cfg.modelos || {}).checklist; if (!x) return null; const L = await pdfLib(), u = await bytes(x.arq); return LE.gabaritoDe(new File([await PP.preencher(L, u, {})], 'g.pdf', { type: 'application/pdf' }), await PP.caixas(L, u)); })().catch(e => { console.warn('gabarito', e); GAB = null; return null; }));
const pessoas = () => { const em = andamento().filter(novo); return em.map(a => ({ id: a.id, nome: a.nome, pn: pnDe(fId(a.fid)) })).concat(ativos().filter(f => !em.some(a => a.fid === f.id)).map(f => ({ id: 'f:' + f.id, nome: f.nome, pn: pnDe(f) }))); };
const nomeMot = m => R.motivo(m).nome;
async function lePapel(file, fim) {
  const n = (PAP ? PAP.n : 0) + 1; PAP = { file, l: null, lendo: !!file, n }; fim(); if (!file) return;
  const l = await LE.ler(file, pessoas(), t => { const x = $('#r-lt'); if (x && PAP && PAP.n === n) x.textContent = t; }, gabarito); if (!PAP || PAP.n !== n) return; PAP.l = l; PAP.lendo = false; fim();
}
const lendoH = '<div class="av info"><span id="r-lt">Lendo o papel…</span> <button class="link" data-a="semLer" type="button">Continuar sem ler</button></div>';
const avisosP = (a, e) => PAP && PAP.l ? LE.avisosDe(PAP.l, a, e.id, R, D.cfg) : [];
function leituraH(a, e) {
  if (!PAP || !PAP.file) return ''; if (PAP.lendo) return lendoH; const l = PAP.l; if (!l) return '';
  if (l.erro || !l.form) return `<div class="av info">${l.erro ? 'Não consegui ler este papel.' : 'Não reconheci este papel como um dos formulários.'} Dá para anexar assim mesmo: confira se é o certo.</div>`;
  const L = avisosP(a, e), via = l.via === 'qr' ? 'Reconhecido pelo código do portal.' : 'Lido pelo texto do papel; confira.', mt = l.form !== 'checklist' ? '' : l.mot ? ` · ${esc(nomeMot(l.mot))}` : `. ${l.motDois ? 'Parece ter mais de um motivo marcado.' : 'Não consegui ver qual motivo está marcado.'}`;
  return `<div class="av ${L.length ? 'warn' : 'info'}"><b>${esc(PP.modelo(l.form).nome)}</b>${mt}<br>${via}${L.length ? `<br>${L.map(esc).join('<br>')}<label class="fi"><input type="checkbox" id="r-cf"><span>Conferi, é este papel mesmo</span></label>` : ''}</div>`;
}
const campoPapel = () => PAP && PAP.file ? `<label>Papel assinado</label><div class="sel" style="background:#fff;border:1px solid #cfd4dc"><span class="main" style="overflow:hidden;text-overflow:ellipsis">${esc(PAP.file.name)}</span></div><div id="r-lei"></div>` : '<label for="r-arq">Papel assinado (foto ou PDF)</label><input type="file" id="r-arq" accept="application/pdf,image/*"><div id="r-lei"></div>';
const ligaPapel = (a, e) => { const m = () => { const x = $('#r-lei'); if (x) x.innerHTML = leituraH(a, e); const b = $('#r-ok'); if (b) b.disabled = !!(PAP && PAP.lendo); }, i = $('#r-arq'); if (i) i.onchange = () => lePapel(i.files[0], m); LIGA = m; m(); };
let LIGA = null;
/* papel conferido? devolve o que fica no registro, ou null se falta confirmar */
function valPapel(a, e) { if (!PAP || !PAP.l || !PAP.l.form) return {}; const L = avisosP(a, e); if (L.length && !($('#r-cf') || {}).checked) { toast('Confira os avisos do papel e marque a caixa.', 'bad'); return null; } return { leitura: { via: PAP.l.via, form: PAP.l.form, mot: PAP.l.mot || '', avisos: L } }; }
function jReg(a, e, pap) {
  const tcn = { tc1: 1, tc2: 2 }[e.id], tc = tcn && D.tc.get(a.fid + '|' + tcn), vaiF = R.vaiFiori(e.id, D.cfg); PAP = pap || null;
  sheet(topo(e.t) + `<p class="t2" style="margin:0">${esc(a.nome)} · ${esc(e.quem)}</p><label for="r-data">Data em que foi feita</label><input type="date" id="r-data" max="${hoje()}" value="${esc(tc || (e.id === 'ini' && a.inicio <= hoje() ? a.inicio : hoje()))}">
    ${e.av ? sel('r-res', 'Resultado', [['', 'Escolha'], ['sim', 'Satisfatório'], ['nao', 'Não satisfatório']], '') : ''}
    ${e.av >= 3 ? '<label for="r-pt">Pontos da avaliação do afilhado (se o formulário tiver)</label><input type="number" id="r-pt" min="0" max="100" inputmode="numeric">' : ''}
    ${e.id === 'av4' ? sel('r-tst', 'Quem aplicou a prova de percepção de risco', [['', 'Escolha'], ['ArcelorMittal', 'ArcelorMittal'], ['Segurança da Previne', 'Segurança da Previne']], '') + '<div class="tip">A PPA diz Segurança do Trabalho, sem dizer de qual empresa. O formulário pede mais de 80% de acerto.</div>' : ''}
    ${e.semPapel ? '' : `${campoPapel()}<div class="tip">${esc((e.pap || []).map(k => PP.modelo(k).nome).concat(e.docs).join(', '))}</div>${pap ? '' : '<label class="fi"><input type="checkbox" id="r-sp"><span>Anexar o papel depois</span></label>'}`}
    <label for="r-obs">Observação</label><textarea id="r-obs" rows="2"></textarea>${vaiF ? '<label for="r-fi">Comprovante do Fiori, se já lançou (print ou PDF)</label><input type="file" id="r-fi" accept="application/pdf,image/*">' : ''}<button class="btn big primary" id="r-ok" type="button" style="margin-top:10px">Registrar etapa</button>`);
  ligaPapel(a, e);
  $('#r-ok').onclick = async ev => {
    const d = $('#r-data').value, res = $('#r-res') && $('#r-res').value, tst = $('#r-tst') && $('#r-tst').value, fl = PAP && PAP.file, pf = $('#r-fi') && $('#r-fi').files[0];
    if (!d) return toast('Preencha a data.', 'bad'); if (d > hoje()) return toast('A data não pode ser futura.', 'bad');
    if (!LIVRE.test(e.id) && d < e.a) return toast('Esta etapa só pode ser feita a partir de ' + fmtD(e.a) + '.', 'bad');
    if (e.av && !res) return toast('Escolha o resultado.', 'bad'); if (e.id === 'av4' && !tst) return toast('Informe quem aplicou a prova.', 'bad'); if (!e.semPapel && !fl && !($('#r-sp') || {}).checked) return toast('Anexe o papel assinado ou marque que vai anexar depois.', 'bad');
    const le = fl ? valPapel(a, e) : {}; if (!le) return; const b = ev.target; b.disabled = true; b.textContent = 'Salvando…';
    try { const arq = fl ? await guardaArq(fl, `apadrinhamento/${a.id}/${e.id}`) : '', pq = pf ? await guardaArq(pf, `apadrinhamento/${a.id}/${e.id}/fiori`) : '', agora = new Date().toISOString();
      const o = { data: d, por: MEU, em: agora, arq, arqNome: fl ? str(fl.name) : '', fiori: pq ? { em: hoje(), por: MEU, arq: pq, arqNome: str(pf.name) } : null, obs: $('#r-obs').value.trim(), ...le }; if (e.av) o.res = res; if (tst) o.teste = tst; const pt = $('#r-pt') && $('#r-pt').value; if (pt) o.pontos = +pt;
      await db.doc('apadrinhamento/' + a.id).update({ ['et.' + e.id]: o }); a.et = Object.assign({}, a.et, { [e.id]: o }); toast(e.val && res === 'sim' ? 'Etapa registrada. Falta a gerência validar.' : arq && !pq && vaiF && res !== 'nao' ? D.cfg.fiori === 'robo' ? 'Etapa registrada. Foi para a fila do Fiori.' : 'Etapa registrada. Falta lançar no Fiori.' : 'Etapa registrada.', 'ok'); fechar();
    } catch (x) { b.disabled = false; b.textContent = 'Registrar etapa'; handle(x); }
  };
}
/* etapa já registrada, papel chegou depois */
function jAnexa(a, e, pap) { PAP = pap || null;
  sheet(topo('Anexar papel') + `<p class="t2" style="margin:0">${esc(e.t)} · ${esc(a.nome)}</p>${campoPapel()}<button class="btn big primary" id="r-ok" type="button" style="margin-top:12px">Anexar papel</button>`); ligaPapel(a, e);
  $('#r-ok').onclick = async ev => { const fl = PAP && PAP.file; if (!fl) return toast('Escolha a foto ou o PDF.', 'bad'); const le = valPapel(a, e); if (!le) return; const b = ev.target; b.disabled = true; b.textContent = 'Salvando…';
    try { const u = { arq: await guardaArq(fl, `apadrinhamento/${a.id}/${e.id}`), arqNome: str(fl.name), ...le }; await db.doc('apadrinhamento/' + a.id).update(Object.fromEntries(Object.entries(u).map(([k, v]) => [`et.${e.id}.${k}`, v]))); Object.assign(a.et[e.id], u); toast('Papel anexado.', 'ok'); fechar(); } catch (x) { b.disabled = false; b.textContent = 'Anexar papel'; handle(x); } };
}
/* lançado à mão no Fiori: só vale com o comprovante */
function jFiori(a, e) { const o = a.et[e.id], er = o.fioriErro;
  sheet(topo('Lançamento no Fiori') + `<p class="t2" style="margin:0">${esc(e.t)} · ${esc(a.nome)}</p>${er ? `<div class="av bad">${esc(er.motivo)}</div>` : ''}<div class="card" style="margin-top:12px"><div class="ct">No Fiori, em CHRContractors</div><ol class="docs"><li>Manutenção de Atividades: abra o terceiro${pnDe(fId(a.fid)) ? ' (matrícula ' + esc(pnDe(fId(a.fid))) + ')' : ''} e, em Dados do Exames, ${/^O manual/.test(R.itemFiori(e.id)) ? 'inclua o item desta etapa (o manual não mostra qual é)' : 'inclua: ' + esc(R.itemFiori(e.id))}.</li><li>Registro de Documentação: envie o papel assinado.</li></ol><p class="tip">Passos do manual PO 0050 Rev. 3.</p>${o.arq ? `<button class="btn sm ghost" data-a="arq" data-v="${esc(o.arq)}" type="button">Abrir papel</button>` : ''}</div>
    <label for="f-em">Data do lançamento</label><input type="date" id="f-em" max="${hoje()}" value="${esc((o.fiori && o.fiori.em) || hoje())}"><label for="f-arq">Comprovante (print ou PDF)</label><input type="file" id="f-arq" accept="application/pdf,image/*"><button class="btn big primary" id="f-ok" type="button" style="margin-top:12px">Guardar comprovante</button>`);
  $('#f-ok').onclick = async ev => { const fl = $('#f-arq').files[0], em = $('#f-em').value; if (!em || em > hoje()) return toast('Confira a data do lançamento.', 'bad'); if (!fl) return toast('Anexe o comprovante do Fiori.', 'bad'); const b = ev.target; b.disabled = true; b.textContent = 'Salvando…';
    try { const v = { em, por: MEU, arq: await guardaArq(fl, `apadrinhamento/${a.id}/${e.id}/fiori`), arqNome: str(fl.name) }; await db.doc('apadrinhamento/' + a.id).update({ [`et.${e.id}.fiori`]: v, [`et.${e.id}.fioriErro`]: null }); Object.assign(o, { fiori: v, fioriErro: null }); toast('Etapa fechada.', 'ok'); fechar(); } catch (x) { b.disabled = false; b.textContent = 'Guardar comprovante'; handle(x); } };
}
/* papel avulso: descobre de quem é e de que etapa */
function jLer() { const l = PAP && PAP.l, em = andamento().filter(novo).sort((a, b) => str(a.nome).localeCompare(str(b.nome), 'pt'));
  let h = topo('Ler um papel') + (PAP && PAP.file ? `<p class="t2" style="margin:0">${esc(PAP.file.name)}</p>` : '<p class="t2" style="margin:0">Escolha a foto ou o PDF do papel assinado. A tela sugere de quem é, o motivo e a etapa, e você confirma.</p><label for="l-arq">Papel (foto ou PDF)</label><input type="file" id="l-arq" accept="application/pdf,image/*">');
  if (PAP && PAP.lendo) h += lendoH;
  else if (PAP && PAP.file) { const a = D.ap.find(x => x.id === PAP.a), fora = l && l.pessoa && /^f:/.test(l.pessoa.id) && !a ? fId(l.pessoa.id.slice(2)) : null, T = a ? R.tarefas(a, D.cfg) : [];
    h += `<div class="av ${l && l.form ? 'info' : 'warn'}">${l && l.form ? `<b>${esc(PP.modelo(l.form).nome)}</b>${l.mot ? ' · ' + esc(nomeMot(l.mot)) : l.form === 'checklist' ? '. Não consegui ver qual motivo está marcado' : ''}<br>${l.via === 'qr' ? 'Reconhecido pelo código do portal.' : 'Lido pelo texto do papel; confira.'}` : 'Não consegui ler este papel. Escolha de quem é e a etapa.'}</div>
      ${fora ? `<div class="av warn">${esc(fora.nome)} ainda não está em apadrinhamento.</div><div class="actions"><button class="btn primary" data-a="novoLido" data-v="${esc(fora.id)}" type="button">Cadastrar${l.mot ? ' com este motivo' : ''}</button></div>` : ''}
      ${sel('l-a', 'Novato', [['', 'Escolha']].concat(em.map(x => [x.id, x.nome])), a ? a.id : '')}${a ? sel('l-e', 'Etapa', [['', 'Escolha']].concat(T.map(e => [e.id, e.t + (((a.et || {})[e.id] || {}).arq ? ' (já tem papel)' : (a.et || {})[e.id] ? ' (falta o papel)' : '')])), PAP.e || '') : ''}
      <button class="btn big primary" data-a="segue" type="button" style="margin-top:12px">Continuar</button>`; }
  sheet(h); const i = $('#l-arq'); if (i) i.onchange = () => lePapel(i.files[0], () => { if (PAP.l && !PAP.lendo) { const q = PAP.l; const a = D.ap.find(x => x.id === (q.reg || (q.pessoa && q.pessoa.id)) && x.status === 'andamento'); PAP.a = a ? a.id : ''; PAP.e = a && q.form ? LE.etapaDe(R, a, D.cfg, q.form, q.et, hoje()) : ''; } jLer(); });
}
function exportar() {
  const enc = V.tab === 'enc', h = hoje(), L = D.ap.filter(a => (a.status === 'andamento') !== enc).filter(a => enc || passa(a));
  PrevRel.escolher({ modelo: 'rel_painel', titulo: 'Apadrinhamento', cols: [{ t: 'Novato' }, { t: 'Função' }, { t: 'Área' }, { t: 'Motivo' }, { t: 'Entrada', tipo: 'data' }, { t: 'Padrinho' }, { t: 'Situação' }, { t: 'Próxima etapa' }, { t: 'Prazo', tipo: 'data' }, { t: 'Etapas feitas' }, { t: 'A fechar (papel, validação ou Fiori)', tipo: 'int' }],
    linhas: L.map(a => { const n = novo(a), p = n && !enc && R.proxima(a, D.cfg, h), T = n ? R.tarefas(a, D.cfg) : []; return [a.nome, a.funcao, a.area, n ? R.motivo(a.mot).nome : 'Registro antigo', a.inicio, a.padrinho || '', enc ? (a.status === 'liberado' ? 'Liberado' : 'Encerrado') + ' em ' + fmtD(a.fim) : { bad: 'Vencido', warn: 'Chegando', ok: 'Em dia', fim: 'Completo' }[sitDe(a)], p ? p.t : '', p ? p.b : n ? '' : a.fimPrevisto, n ? T.filter(e => (a.et || {})[e.id]).length + ' de ' + T.length : '', n ? R.semFiori(a, D.cfg).length : null]; }), filtros: enc ? 'Encerrados' : V.busca || 'Em andamento', arquivo: 'Apadrinhamento' });
}

/* ---------- ações ---------- */
const reg = () => D.ap.find(x => x.id === V.id), alvo = b => { const a = b.dataset.r ? D.ap.find(x => x.id === b.dataset.r) : reg(); return [a, a && R.tarefas(a, D.cfg).find(x => x.id === b.dataset.v)]; }, refA = () => db.doc('apadrinhamento/' + V.id);
const A = {
  fechar, exportar,
  filtro(b) { V.filtro = V.filtro === b.dataset.v ? '' : b.dataset.v; render(); },
  abre(b) { V.id = b.dataset.v; const a = reg(); V.tab = a && a.status !== 'andamento' ? 'enc' : 'nov'; render(); scrollTo(0, 0); },
  volta() { V.id = ''; render(); scrollTo(0, 0); },
  novo(b) { const f = fId(b.dataset.v); F = { t: 'novo', feitas: {}, fid: f ? f.id : '', nome: f ? f.nome : '', vin: 'fc', mot: 'adm', inicio: (f && f.admissao) || hoje(), exc: false, q: '', p: '', conf: false, local: '', obs: '' }; sheet(jNovo()); },
  pega(b) { F.p = b.dataset.v; F.conf = false; redesPad(); },
  async salva(b) {
    const f = F.fid && fId(F.fid); if (!f) return toast('Escolha o funcionário da lista.', 'bad'); if (!F.inicio) return toast('Preencha a data.', 'bad');
    if (andamento().some(a => a.fid === f.id)) return toast(f.nome + ' já está em apadrinhamento.', 'bad'); if (F.p === f.id) return toast('O padrinho não pode ser o próprio novato.', 'bad');
    const m = R.motivo(F.mot); let pd = null; if (R.pedePadrinho(F.mot)) { pd = valPad(areaN()); if (!pd) return; } if (m.tipo === 'sf' && !F.local.trim()) return toast('Informe o responsável local.', 'bad'); const ft = valFeitas(); if (!ft) return;
    const d = { v: 2, fid: f.id, nome: str(f.nome), funcao: str(f.funcao), area: areaDe(f), unidade: str(f.unidade), mot: F.mot, vin: F.vin, inicio: F.inicio, et: ft, padrinhoId: pd ? pd.f.id : '', padrinho: pd ? str(pd.f.nome) : '', exc: !!(pd && F.exc), conf: pd ? pd.conf : null, local: m.tipo === 'sf' ? F.local.trim() : '', padHist: [], acomp: [], obs: F.obs.trim(), status: 'andamento', criadoPor: MEU, criadoEm: new Date().toISOString() };
    b.disabled = true; try { const r = db.collection('apadrinhamento').doc(); await r.set(d); if (f.fixoSpot === 'spot') db.doc('funcionarios/' + f.id).update({ fixoSpot: 'fixo' }).catch(() => {}); V.id = r.id; V.tab = 'nov'; if (!D.ap.some(a => a.id === r.id)) D.ap.push(Object.assign({ id: r.id }, d)); toast('Novato cadastrado.', 'ok'); fechar(); scrollTo(0, 0); } catch (e) { b.disabled = false; handle(e); }
  },
  escolhe() { const a = reg(); F = { t: 'escolhe', fid: a.fid, exc: false, q: '', p: '', conf: false }; sheet(jEscolher()); },
  async defPad(b) { const a = reg(), pd = valPad(areaBase(a)); if (!pd) return; b.disabled = true; const u = { padrinhoId: pd.f.id, padrinho: str(pd.f.nome), conf: pd.conf, exc: !!F.exc }; try { await refA().update(u); Object.assign(a, u); toast('Padrinho escolhido. O termo já sai completo.', 'ok'); fechar(); } catch (e) { b.disabled = false; handle(e); } },
  papel(b) { return baixaPapel(b.dataset.v, reg(), b); }, papelB(b) { return baixaPapel(b.dataset.v, null, b); },
  agendaT() { baixaAgenda(andamento().filter(novo).filter(passa), V.busca || 'Em andamento'); }, agenda1() { const a = reg(); baixaAgenda([a], a.nome); },
  anexa(b) { const [a, e] = alvo(b); if (e) jAnexa(a, e); }, fiori(b) { const [a, e] = alvo(b); if (e) jFiori(a, e); },
  async valida(b) { const [a, e] = alvo(b); if (!e || !R.podeValidar(D.cfg, EU())) return; const o = a.et[e.id], v = { por: MEU, uid: EU().uid, em: hoje() }; if (!confirm(`Validar a ${e.t} de ${a.nome}? Resultado: ${o.res === 'nao' ? 'não satisfatório' : 'satisfatório'}.`)) return;
    try { await db.doc('apadrinhamento/' + a.id).update({ [`et.${e.id}.val`]: v }); o.val = v; toast('Avaliação validada.', 'ok'); } catch (x) { handle(x); } render(); },
  async refila(b) { const [a, e] = alvo(b); try { await db.doc('apadrinhamento/' + a.id).update({ [`et.${e.id}.fioriErro`]: null }); a.et[e.id].fioriErro = null; toast('Voltou para a fila.', 'ok'); } catch (x) { handle(x); } render(); },
  lerPapel() { PAP = null; jLer(); }, semLer() { if (!PAP) return; PAP.n++; PAP.lendo = false; PAP.l = null; if ($('#r-ok')) LIGA(); else jLer(); },
  segue() { const a = D.ap.find(x => x.id === PAP.a), e = a && R.tarefas(a, D.cfg).find(x => x.id === PAP.e); if (!a) return toast('Escolha o novato.', 'bad'); if (!e) return toast('Escolha a etapa.', 'bad'); const o = (a.et || {})[e.id]; if (o && o.arq) return toast('Esta etapa já tem papel. Para trocar, use Corrigir registro na ficha.', 'bad'); if (!o && e.id === 'ini' && R.semPadrinho(a)) return toast('Escolha o padrinho antes de registrar o início.', 'bad'); V.id = a.id; V.tab = 'nov'; o ? jAnexa(a, e, PAP) : jReg(a, e, PAP); },
  novoLido(b) { const m = PAP && PAP.l && PAP.l.mot; A.novo(b); if (m) { F.mot = m; redes(); } },
  trocar() { const a = reg(); F = { t: 'trocar', fid: a.fid, atual: a.padrinhoId, exc: false, q: '', p: '', conf: false, tmot: 'Afastamento do padrinho' }; sheet(jTrocar()); },
  async troca(b) { const a = reg(), pd = valPad(areaBase(a)); if (!pd) return; const fl = $('#t-arq').files[0]; b.disabled = true;
    try { const arq = fl ? await guardaArq(fl, `apadrinhamento/${a.id}/troca`) : ''; const u = { padrinhoId: pd.f.id, padrinho: str(pd.f.nome), conf: pd.conf, exc: false, padHist: (a.padHist || []).concat([{ id: a.padrinhoId, nome: a.padrinho, ate: hoje(), motivo: F.tmot, por: MEU, arq }]) }; await refA().update(u); Object.assign(a, u); toast('Padrinho trocado.', 'ok'); fechar(); } catch (e) { b.disabled = false; handle(e); } },
  reg(b) { const a = reg(), e = R.tarefas(a, D.cfg).find(x => x.id === b.dataset.v); if (e) jReg(a, e); },
  arq(b) { abreArq(b.dataset.v); },
  async desfaz(b) { const a = reg(), k = b.dataset.v, o = a.et[k], nao = o.res === 'nao'; if (!confirm((nao ? 'Refazer a avaliação?' : 'Corrigir este registro?') + ' A etapa volta a ficar aberta, e o registro atual fica guardado no histórico.')) return;
    const et = Object.assign({}, a.et); delete et[k]; const desf = (a.desf || []).concat([Object.assign({ etapa: k, desfPor: MEU, desfEm: new Date().toISOString() }, o)]); try { await refA().update({ et, desf }); Object.assign(a, { et, desf }); toast('Etapa reaberta.', 'ok'); } catch (e) { handle(e); } render(); },
  async acomp() { const a = reg(), t = $('#c-tx').value.trim(); if (!t) return toast('Escreva o que foi conversado.', 'bad'); const acomp = (a.acomp || []).concat([{ data: hoje(), por: MEU, texto: t, ok: $('#c-ok').checked }]); try { await refA().update({ acomp }); a.acomp = acomp; toast('Conversa registrada.', 'ok'); render(); } catch (e) { handle(e); } },
  async encerra(b) { const a = reg(), s = b.dataset.v; if (s === 'liberado' && novo(a) && !R.completo(a, D.cfg)) return toast('Ainda há etapas sem registro.', 'bad'); if (!confirm(s === 'liberado' ? 'Liberar ' + a.nome + '?' : 'Encerrar sem liberar ' + a.nome + '?')) return;
    const u = { status: s, fim: hoje(), resultado: s === 'liberado' ? 'Liberado' : 'Encerrado sem liberação', obsFim: $('#e-ob').value.trim(), encerradoPor: MEU }; try { await refA().update(u); Object.assign(a, u); V.id = ''; toast('Encerrado.', 'ok'); render(); } catch (e) { handle(e); } },
  async exclui() { const a = reg(); if (!confirm('Excluir de forma definitiva o apadrinhamento de ' + a.nome + '?')) return; try { await refA().delete(); D.ap = D.ap.filter(x => x.id !== a.id); V.id = ''; toast('Registro excluído.', 'ok'); render(); } catch (e) { handle(e); } },
  async migra() { const a = reg(), i = $('#o-ent').value; if (!i) return toast('Preencha a data de entrada.', 'bad'); const mot = $('#o-mot').value; const u = { v: 2, mot, vin: 'fc', inicio: i, et: a.et || {}, padHist: a.padHist || [], antigo: { inicio: a.inicio || '', dias: a.dias || 0, fimPrevisto: a.fimPrevisto || '' } }; try { await refA().update(u); Object.assign(a, u); toast('Agora o registro segue as etapas.', 'ok'); render(); } catch (e) { handle(e); } },
  dpad(b) { const f = fId(b.dataset.v), p = (D.cfg.pad || {})[f.id] || {}; sheet(topo(f.nome) + `<p class="t2" style="margin:0">Admissão ${fmtD(f.admissao)}</p><label for="p-posto">No posto de trabalho desde</label><input type="date" id="p-posto" max="${hoje()}" value="${esc(p.posto || '')}"><div class="grid2"><div><label for="p-ai">Afastado desde</label><input type="date" id="p-ai" value="${esc(p.afIni || '')}"></div><div><label for="p-af">Volta em</label><input type="date" id="p-af" value="${esc(p.afFim || '')}"></div></div><p class="tip">Não escreva o motivo do afastamento. Deixe as datas em branco quando a pessoa voltar.</p><button class="btn big primary" id="p-ok" type="button" style="margin-top:10px">Salvar</button>`);
    $('#p-ok').onclick = async () => { const d = { posto: $('#p-posto').value, afIni: $('#p-ai').value, afFim: $('#p-af').value }; if (d.afFim && (!d.afIni || d.afFim <= d.afIni)) return toast('A volta precisa ser depois do início do afastamento.', 'bad'); await salvaCfg({ pad: { [f.id]: d } }); D.cfg.pad = Object.assign({}, D.cfg.pad, { [f.id]: d }); fechar(); }; }
};
document.addEventListener('click', e => {
  const t = e.target.closest('#seg [data-tab]'); if (t) { V.tab = t.dataset.tab; V.id = ''; render(); return; }
  if (e.target.id === 'modal') { if (!F && !$('#r-ok') && !$('#p-ok') && !$('#f-ok') && !$('#l-a')) fechar(); return; }
  const b = e.target.closest('[data-a]'); if (b && b.type !== 'checkbox' && !b.disabled) A[b.dataset.a](b);
});
document.addEventListener('input', e => {
  const i = e.target.id, v = e.target.value;
  if (i === 'buscag') { V.busca = v; $('#ag').innerHTML = lAgenda(R.agenda(andamento().filter(novo).filter(passa), D.cfg, hoje())); return; }
  if (i === 'busca') { V.busca = v; $('#lst').innerHTML = lista(); }
  else if (i === 'bp') { clearTimeout(V.t); V.t = setTimeout(() => { V.bp = v; render(); const n = $('#bp'); n.focus(); n.setSelectionRange(v.length, v.length); }, 250); }
  else if (F && i === 'k-q') { F.q = v; redesPad(); } else if (F && i === 'k-obs') F.obs = v; else if (F && i === 'k-loc') F.local = v;
});
document.addEventListener('change', e => {
  const x = e.target, i = x.id;
  if (i === 'l-a') { PAP.a = x.value; const a = D.ap.find(q => q.id === x.value); PAP.e = a && PAP.l && PAP.l.form ? LE.etapaDe(R, a, D.cfg, PAP.l.form, PAP.l.et, hoje()) : ''; return jLer(); } if (i === 'l-e') { PAP.e = x.value; return; }
  if (i === 'm-arq') return enviaModelos([...x.files]);
  if (x.dataset.cfg === 'avisos') return salvaCfg({ avisos: $$('[data-cfg="avisos"]').filter(c => c.checked).map(c => c.value) });
  if (x.dataset.cfg === 'fioriFora') return salvaCfg({ fioriFora: $$('[data-cfg="fioriFora"]').filter(c => !c.checked).map(c => c.value) });
  if (i === 'cfg-fiori') { const u = usuarios().find(q => 'u:' + q.uid === x.value); return salvaCfg({ fiori: x.value, fioriNome: u ? u.nome : '' }); } if (i === 'cfg-valida') return salvaCfg({ valida: x.value }); if (i === 'cfg-sf') return salvaCfg({ sf: x.checked }); if (i === 'cfg-tc2') return salvaCfg({ tc2: x.value });
  if (x.dataset.gest !== undefined) { const ar = x.dataset.gest, n = x.value.trim(), f = n && fDe(n); if (n && !f) return toast('Escolha o gestor da lista.', 'bad'); const u = f && usuarios().find(q => norm(q.nome) === norm(f.nome)); return salvaCfg({ gestores: (D.cfg.gestores || []).filter(g => norm(g.area) !== norm(ar)).concat(f ? [{ area: ar, nome: str(f.nome), fid: f.id, uid: u ? u.uid : '' }] : []) }); }
  if (!F) return;
  const ft = x.dataset.ft || x.dataset.ftr || x.dataset.ftf; if (ft) { const q = F.feitas[ft] = F.feitas[ft] || {}; if (x.dataset.ft) q.data = x.value; else if (x.dataset.ftr) q.res = x.value; else q.fiori = x.checked; return; }
  if (i === 'k-conf') F.conf = x.checked;
  else if (i === 't-mot') F.tmot = x.value;
  else if (i === 'k-nome') { const f = fDe(x.value); F.nome = x.value; F.fid = f ? f.id : ''; if (f && f.admissao && F.mot === 'adm') F.inicio = f.admissao; F.p = ''; F.conf = false; redes(); }
  else if (i === 'k-vin') { F.vin = x.value; redes(); } else if (i === 'k-mot') { F.mot = x.value; redes(); } else if (i === 'k-ini') { F.inicio = x.value; redes(); }
  else if (i === 'k-exc') { F.exc = x.checked; F.p = ''; F.conf = false; redesPad(); }
});
/* Voltar do cabeçalho: fecha a janela ou a ficha antes de sair do módulo */
window.addEventListener('prev-voltar', e => { if (!$('#modal').hidden) { e.preventDefault(); fechar(); } else if (V.id) { e.preventDefault(); A.volta(); } });

(async () => {
  { const q = new URLSearchParams(location.search); V.id = q.get('id') || ''; if (['fio', 'doc'].includes(q.get('tab'))) V.tab = q.get('tab'); } if (!PP || !LE) return toast('Recarregue a página.', 'bad');
  db = await claude.use('db'); const B = window.__FB || {}; MEU = B.nome || ''; PODE = ['admin', 'gerente', 'gestao', 'tst', 'rh'].includes(B.papelGeral); CFG = ['admin', 'gestao'].includes(B.papelGeral);
  const re = () => { if ($('#modal').hidden && !(document.activeElement && /^(TEXTAREA|INPUT)$/.test(document.activeElement.tagName) && document.activeElement.type !== 'checkbox' && $('#body').contains(document.activeElement))) render(); };
  db.collection('apadrinhamento').onSnapshot(s => { const L = s.docs.map(d => Object.assign({}, d.data(), { id: d.id })); D.cfg = L.find(x => x.id === '_cfg') || {}; D.ap = L.filter(x => x.id !== '_cfg'); D.prontoAp = true; re(); }, () => toast('Sem permissão para ver o apadrinhamento.', 'bad'));
  db.cached('funcionarios', L => { D.func = L; re(); }, () => {}); db.doc('config/empresa').get().then(s => { D.emp = str(((s.exists && s.data()) || {}).nome); }, () => {});
  if (['admin', 'gerente', 'gestao', 'rh'].includes(B.papelGeral)) db.collection('advertencias').onSnapshot(s => { D.adv = s.docs.map(d => { const a = d.data(); return { fid: a.fid, data: a.data, motivo: a.motivo }; }); re(); }, () => { D.adv = null; });
  window.addEventListener('fb-users', re);
  const c = $('#conn'); c.textContent = 'Online'; c.className = 'conn ok'; render();
  try { const g = k => db.cachedGet(k); const [t, r, x] = await Promise.all([g('trein_tipos'), g('treinamentos'), g('trein_ext').catch(() => [])]), m = new Map();
    r.concat(x).forEach(a => { if (!a.funcionarioId || !a.tipoId || a.desconsiderar) return; const k = a.funcionarioId + '|' + a.tipoId, v = str(a.validade), u = m.get(k); if (u === undefined || (u && (!v || v > u))) m.set(k, v);
      if (a.tipoId === 'takecare' && +a.nivel > 0) { const q = a.funcionarioId + '|' + a.nivel, d = str(a.termino).slice(0, 10); if (d && d > str(D.tc.get(q))) D.tc.set(q, d); } });
    D.tt = t; D.trU = m; re(); } catch (e) { console.warn('treinamentos', e); }
})();
