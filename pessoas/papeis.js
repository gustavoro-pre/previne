/* Papéis da pessoa: os PDFs que o app gera (ficha de EPI, OS, termo, certificados, crachá e o dossiê com tudo), as fichas de EPI antigas
   e a lista em Excel ou PDF com as colunas escolhidas. Quem monta os PDFs é a tela de Ferramentas e EPI, aberta escondida:
   o modelo de cada documento fica num lugar só. Não grava nada. Uso em pessoas.js: PAPEIS.docs, PAPEIS.epi e PAPEIS.baixar. */
window.PAPEIS = (() => {
  'use strict';
  const { $, $$, esc, str, norm, hoje, fmtD, pl, ic, sec, aviso, abrir, fechar } = window.UI;
  const LIM = 60000, arq = s => str(s).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  function bytes(hash, tipo) {
    return new Promise((ok, no) => {
      const fr = document.createElement('iframe'); fr.style.cssText = 'position:fixed;width:1px;height:1px;left:-9999px;top:0;border:0'; fr.title = 'Gerando o documento';
      const fim = () => { clearTimeout(t); window.removeEventListener('message', on); fr.remove(); }, t = setTimeout(() => { fim(); no(new Error('Demorou demais. Tente de novo.')); }, LIM);
      const on = ev => { if (ev.origin !== location.origin || ev.source !== fr.contentWindow || !ev.data || ev.data.tipo !== tipo) return; fim(); if (ev.data.erro) return no(new Error(ev.data.erro)); ok(Uint8Array.from(atob(ev.data.b64), c => c.charCodeAt(0))); };
      window.addEventListener('message', on); fr.src = new URL('../ferramentas/' + hash, location.href).href; document.body.appendChild(fr);
    });
  }
  function salva(b, nome) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([b], { type: 'application/pdf' })); a.download = arq(nome); document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); }
  const certs = (f, S) => S.tr.filter(r => r.funcionarioId === f.id && r.codigo && str(r.inicio) <= hoje()).sort((a, b) => str(a.inicio).localeCompare(str(b.inicio)));
  const DOC = { os: ['Ordem de serviço de segurança', 'NR-1, pela função da pessoa', 'OS'], ficha: ['Ficha de EPI', 'NR-6, com as entregas e as assinaturas', 'Ficha de EPI'], termo: ['Termo de EPI', 'Responsabilidade pelo EPI recebido', 'Termo de EPI'], cracha: ['Crachá com QR', 'Etiqueta para colar no crachá', 'Cracha'] };
  const linha = (k, t, s) => `<button class="row" type="button" data-papel="${k}"><span class="ico">${ic(k === 'cracha' ? 'qr' : 'doc')}</span><span class="m"><b>${t}</b><small>${s}</small></span><span class="tag az">Baixar</span></button>`;
  let ATUAL = null;
  function docs(f, S, o) {
    ATUAL = { f, S }; const n = o.dossie ? certs(f, S).length : 0;
    return sec('Gerar em PDF', '', `<div class="card">${o.dossie ? linha('dossie', 'Dossiê de mobilização', 'Tudo num PDF só: capa, OS, ficha, termo e certificados válidos') : ''}${Object.entries(DOC).map(([k, d]) => linha(k, d[0], d[1])).join('')}${n ? linha('cert', 'Certificados', pl(n, 'treinamento', 'treinamentos')) : ''}</div>`);
  }
  async function dossie(f, S, diz) {
    if (!window.PDFLib) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js'; s.onload = ok; s.onerror = () => no(new Error('Sem internet para gerar o PDF.')); document.head.appendChild(s); });
    const { PDFDocument, StandardFonts, rgb } = window.PDFLib, out = await PDFDocument.create(), fn = await out.embedFont(StandardFonts.Helvetica), nb = await out.embedFont(StandardFonts.HelveticaBold), P = [], sem = [];
    for (const k of ['os', 'ficha', 'termo']) { diz(DOC[k][0]); try { P.push([DOC[k][0], await bytes(`#gerar-func=${f.id}.${k}`, 'previne-func-doc')]); } catch (e) { console.warn('dossie', k, e); sem.push(DOC[k][0]); } }
    const V = certs(f, S).filter(r => !r.validade || r.validade >= hoje()); if (V.length) { diz('Certificados'); try { P.push(['Certificados', await bytes('#gerar-cert=' + V.map(r => r.id).join(','), 'previne-cert')]); } catch (e) { console.warn('dossie', e); sem.push('Certificados'); } }
    if (!P.length) throw new Error('Nenhum documento saiu. Tente de novo com internet.');
    const pg = out.addPage([595.28, 841.89]); let y = 790; const tx = (t, x, z, b, c) => pg.drawText(str(t).replace(/[^\x20-\x7e\xa0-\xff]/g, ' '), { x, y, size: z, font: b ? nb : fn, color: c || rgb(.1, .12, .2) });
    tx('PREVINE INSTALAÇÃO E MANUTENÇÃO ELÉTRICA LTDA · CNPJ 03.052.261/0001-43', 50, 9, 1); y -= 30; tx('DOSSIÊ DE MOBILIZAÇÃO', 50, 20, 1, rgb(.12, .31, .61)); y -= 34;
    [['Nome', f.nome], ['Matrícula', f.matricula], ['CPF', f.cpf], ['Função', f.funcao], ['Área', [f.area, f.subarea].filter(Boolean).join(' / ')], ['Trabalho em altura', f.altura ? 'Sim' : 'Não'], ['Gerado em', fmtD(hoje())]].forEach(([k, v]) => { tx(k + ':', 50, 11, 1); tx(v || 'Não informado', 170, 11); y -= 18; });
    y -= 14; tx('Treinamentos válidos', 50, 13, 1); y -= 20; (V.length ? V : [{ tipoNome: 'Nenhum treinamento válido no portal' }]).slice(0, 22).forEach(r => { tx('- ' + str(r.tipoNome).slice(0, 80) + (r.validade ? '  (até ' + fmtD(r.validade) + ')' : ''), 60, 10); y -= 15; });
    y -= 14; tx('O que está aqui', 50, 13, 1); y -= 20; P.forEach(([n]) => { tx('- ' + n, 60, 10); y -= 15; }); tx('- ASO: juntar o atestado de saúde ocupacional válido, que não sai do portal.', 60, 10); y -= 15; if (sem.length) { y -= 6; tx('Não saiu agora: ' + sem.join(', '), 60, 9, 0, rgb(.7, .1, .1)); }
    for (const [, b] of P) { const d = await PDFDocument.load(b); (await out.copyPages(d, d.getPageIndices())).forEach(p => out.addPage(p)); }
    return { b: await out.save(), sem };
  }
  document.addEventListener('click', async ev => {
    const b = ev.target.closest('[data-papel]'); if (!b || !ATUAL || document.querySelector('[data-papel][aria-busy]')) return; const { f, S } = ATUAL, k = b.dataset.papel, diz = t => { const s = b.querySelector('small'); if (s) s.textContent = 'Gerando: ' + t + '…'; }, s0 = b.querySelector('small').textContent;
    b.setAttribute('aria-busy', 'true'); diz(k === 'dossie' ? 'capa' : b.querySelector('b').textContent.toLowerCase());
    try {
      if (k === 'dossie') { const r = await dossie(f, S, diz); salva(r.b, `Dossie de mobilizacao - ${f.nome}.pdf`); aviso(r.sem.length ? 'Dossiê pronto, mas sem: ' + r.sem.join(', ') + '.' : 'Dossiê pronto.', r.sem.length ? { mal: 1 } : {}); }
      else if (k === 'cert') { salva(await bytes('#gerar-cert=' + certs(f, S).map(r => r.id).join(','), 'previne-cert'), `Certificados - ${f.nome}.pdf`); aviso('PDF pronto.'); }
      else { salva(await bytes(`#gerar-func=${f.id}.${k}`, 'previne-func-doc'), `${DOC[k][2]} - ${f.nome}.pdf`); aviso('PDF pronto.'); }
    } catch (e) { console.warn('papel', k, e); aviso(str(e && e.message) || 'Não foi possível gerar agora.', { mal: 1 }); }
    b.removeAttribute('aria-busy'); const s = b.querySelector('small'); if (s) s.textContent = s0;
  });

  /* fichas e termo de EPI do sistema antigo: o papel assinado que já existia, no Drive */
  const ANT = {}; const url = id => 'https://drive.google.com/file/d/' + encodeURIComponent(id) + '/view';
  function epi(f) {
    if (!ANT[f.id]) { ANT[f.id] = { L: null }; window.claude.use('db').then(db => db.collection('entregas').where('funcionarioId', '==', f.id).get()).then(q => { const m = new Map(); q.docs.forEach(d => { const e = d.data(); if (d.id.startsWith('hist_') && e.arquivoDrive && e.arquivoDrive.id) m.set(e.arquivoDrive.id, e.arquivoDrive); }); ANT[f.id].L = [...m.values()]; const el = $('#antigas'); if (el && el.dataset.f === f.id) el.outerHTML = antigas(f); }).catch(e => { console.warn('fichas antigas', e); delete ANT[f.id]; }); }
    return antigas(f);
  }
  function antigas(f) {
    const L = (ANT[f.id] || {}).L || [], t = f.termoEpi || null, R = [...(t && t.arquivoDrive && t.arquivoDrive.id ? [['Termo de EPI assinado', t.data ? 'Em ' + fmtD(t.data) : 'No sistema antigo', t.arquivoDrive.id]] : []), ...L.map((a, i) => ['Ficha de EPI antiga' + (L.length > 1 ? ' ' + (i + 1) : ''), 'O papel assinado, no Drive', a.id])];
    return `<div id="antigas" data-f="${esc(f.id)}">${R.length ? sec('Papéis antigos', '', `<div class="card">${R.map(x => `<a class="row" href="${url(x[2])}" target="_blank" rel="noopener"><span class="ico">${ic('doc')}</span><span class="m"><b>${x[0]}</b><small>${x[1]}</small></span>${ic('seta')}</a>`).join('')}</div>`) : ''}</div>`;
  }

  /* ---------- a lista em Excel ou PDF, com as colunas escolhidas ---------- */
  const anos = f => { if (!f.admissao) return null; const a = new Date(f.admissao + 'T12:00'), b = f.ativo === false && f.demissao ? new Date(str(f.demissao).slice(0, 10) + 'T12:00') : new Date(); const n = (b - a) / 315576e5; return isFinite(n) ? Math.max(0, Math.round(n * 10) / 10) : null; };
  /* [chave, nome, tipo, valor, marcada de início] */
  const COLS = o => [
    ['mat', 'Matrícula', 'txt', f => f.matricula, 1], ['fun', 'Função', 'txt', f => f.funcao, 1], ['area', 'Área', 'txt', f => f.area, 1], ['sub', 'Subárea', 'txt', f => f.subarea, 1], ['uni', 'Unidade', 'txt', f => f.unidade, 1], ['adm', 'Admissão', 'data', f => f.admissao, 1],
    ['sit', 'Situação', 'txt', f => ({ ativos: f.situacao || 'Trabalhando', saindo: 'Em saída', entrando: 'Em admissão', sairam: 'Desligado' })[o.est(f)], 1], ['casa', 'Tempo de casa (anos)', 'num', anos], ['tam', 'Tamanhos', 'txt', f => [[f.tamCamisa || f.tamRoupa, 'camisa '], [f.tamCalca, 'calça '], [f.tamCalcado, 'calçado ']].filter(x => x[0]).map(x => x[1] + x[0]).join(', ')], ['alt', 'Trabalho em altura', 'txt', f => f.altura ? 'Sim' : ''], ['que', 'Trabalho a quente', 'txt', f => f.quente ? 'Sim' : ''],
    ...(o.RH ? [['falta', 'Falta no cadastro', 'txt', f => o.falta(f).join(', '), 1], ['cargo', 'Cargo', 'txt', f => f.cargo], ['cpf', 'CPF', 'txt', f => f.cpf], ['nasc', 'Nascimento', 'data', f => f.nascimento], ['sexo', 'Sexo', 'txt', f => f.sexo], ['cel', 'Celular', 'txt', f => f.telefone], ['mail', 'E-mail', 'txt', f => f.email], ['vinc', 'Vínculo', 'txt', f => f.vinculo || 'CLT'], ['fixo', 'Fixo ou móvel', 'txt', f => ({ fixo: 'Fixo', spot: 'Móvel' })[f.fixoSpot] || ''], ['hor', 'Horário', 'txt', f => [f.horario, f.horarioLetra].filter(Boolean).join(' ')], ['mcli', 'Matrícula na ArcelorMittal', 'txt', f => f.matCliente], ['ped', 'Pedido', 'txt', f => f.pedidoCad], ['rep', 'Reparo', 'txt', f => f.reparo], ['sai', 'Saída', 'data', f => f.demissao], ['sait', 'Tipo da saída', 'txt', f => f.demissaoTipo], ['saim', 'Motivo da saída', 'txt', f => f.demissaoMotivo]] : []),
    ...(o.treinDe ? [['tven', 'Treinamentos vencidos', 'txt', f => o.treinDe(f).filter(x => x.st === 'vencido').map(x => x.r.norma || x.r.tipoNome).join(', ')], ['tvai', 'Treinamentos vencendo em 60 dias', 'txt', f => o.treinDe(f).filter(x => x.st === 'vence').map(x => x.r.norma || x.r.tipoNome).join(', ')]] : []),
    ...(o.ferrDe ? [['ferr', 'Ferramentas com a pessoa', 'txt', f => o.ferrDe(f).map(x => x.i.descricao || x.i.codigo).join(', ')]] : [])];
  const K = 'pessoasColunas';
  function baixar(L, o) {
    if (!L.length) return aviso('A lista está vazia.', { mal: 1 }); const C = COLS(o); let g = null; try { g = JSON.parse(localStorage.getItem(K)); } catch (e) {} const on = c => Array.isArray(g) ? g.includes(c[0]) : !!c[4];
    abrir('Baixar a lista', `<p class="nota" style="margin:0 0 4px">${pl(L.length, 'pessoa', 'pessoas')}${o.filtros ? ', com ' + esc(o.filtros) : ''}. O nome sempre vai.</p><div class="cols">${C.map(c => `<label class="camp sim" style="margin:0"><input type="checkbox" data-cb="${c[0]}" ${on(c) ? 'checked' : ''}><span>${esc(c[1])}</span></label>`).join('')}</div><div class="acoes2"><button class="b p" type="button" id="bx-go">Continuar</button></div>`);
    $('#bx-go').onclick = () => { const ids = $$('.cols [data-cb]').filter(i => i.checked).map(i => i.dataset.cb), E = C.filter(c => ids.includes(c[0])); try { localStorage.setItem(K, JSON.stringify(ids)); } catch (e) {} fechar();
      window.PrevRel.escolher({ modelo: 'rel_funcionarios', titulo: 'Pessoas: ' + o.titulo, filtros: o.filtros, arquivo: 'Pessoas ' + o.titulo, cols: [{ t: 'Nome', w: 34 }, ...E.map(c => ({ t: c[1], tipo: c[2] }))], linhas: L.map(f => [str(f.nome), ...E.map(c => { const v = c[3](f); return v === undefined || v === '' ? null : v; })]) }); };
  }
  return { docs, epi, baixar };
})();
