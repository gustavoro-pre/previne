/* Pendências: uma conta só para o que falta fazer. Usada pelo Início (inicio.js), pela página Assinaturas (assinaturas/ass.js) e pelo Balcão (balcao/balcao.js).
   Aqui não há tela. Cada função recebe os dados já lidos e devolve a lista; os números dos indicadores vêm de contas.js, os mesmos do Painel da gestão.
   Endereços saem a partir da raiz do app (quem está numa pasta põe ../ na frente). */
(function () {
  'use strict';
  const C = window.CONTAS, str = v => v == null ? '' : String(v), num = v => { const n = typeof v === 'number' ? v : parseFloat(str(v).replace(/\./g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
  const nr = v => str(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
  const pl = (n, um, mais) => n + ' ' + (n === 1 ? um : mais), br = d => { const p = str(d).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : ''; };
  const local = v => { if (str(v).length <= 10) return str(v); const d = new Date(v); return isNaN(d) ? '' : d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const iso = n => { const d = new Date(); d.setDate(d.getDate() + (n || 0)); return local(d.toISOString()); };
  const diasDe = v => { const a = local(v); return a ? Math.round((new Date(iso() + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5) : 0; };

  /* ---------- EPI e ferramentas: as regras do Balcão ---------- */
  const caKey = c => str(c).replace(/\D/g, '').replace(/^0+/, '');
  /* validade do CA: a base do Ministério do Trabalho (ca.json) corrige o cadastro na hora, sem gravar; se o cadastro foi conferido depois do arquivo, ele vale */
  function caDe(p, base) {
    const c = { v: str(p.validadeCA), s: str(p.caSituacao) }, r = base && base.ca && base.ca[caKey(p.ca)]; if (!r || p.semCA) return c; const b = { v: str(r[0]), s: str(r[1]) };
    if (b.s && !/^(V[ÁA]LIDO|VENCIDO)$/i.test(b.s.trim())) return b; const conf = str(p.caConferidoEm || p.criadoEm).slice(0, 10);
    return c.v && b.v && c.v > b.v && conf > str(base.dataArquivo) ? { v: c.v, s: 'VÁLIDO' } : { v: b.v || c.v, s: b.s || c.s };
  }
  function caSt(p, base) { if (p.semCA) return 'semca'; const c = caDe(p, base); if (c.s && !/^V[ÁA]LIDO/i.test(c.s)) return 'vencido'; if (!caKey(p.ca)) return 'falta'; if (!c.v) return 'sem'; return c.v < iso() ? 'vencido' : c.v <= iso(60) ? 'vence' : 'ok'; }
  const total = p => num(p.estoque) + Object.values(p.saldos || {}).reduce((a, v) => a + num(v), 0), baixos = epis => epis.filter(p => num(p.estoqueMin) > 0 && total(p) < num(p.estoqueMin));
  const atrasadas = caut => caut.filter(c => c.status === 'aberta' && str(c.previsaoDevolucao) && str(c.previsaoDevolucao) < iso());
  function faltaAss(ent, caut, func) {
    const M = new Map(), P = new Map(func.map(f => [f.id, f])), por = (e, k, q) => { if (e.assinStatus !== 'pendente') return; const g = M.get(e.funcionarioId) || { fid: e.funcionarioId, epi: [], caut: [], desde: str(q) }; g[k].push(e); if (str(q) < g.desde) g.desde = str(q); M.set(e.funcionarioId, g); };
    ent.forEach(e => por(e, 'epi', e.data)); caut.forEach(c => por(c, 'caut', c.retiradaEm));
    return [...M.values()].map(g => { const a = g.epi[0] || g.caut[0], f = P.get(g.fid); return Object.assign(g, { f, nome: str(f && f.nome || a.funcionarioNome), dias: Math.max(0, diasDe(g.desde)) }); }).sort((a, b) => a.desde.localeCompare(b.desde) || a.nome.localeCompare(b.nome, 'pt'));
  }
  const kitFuncs = k => [k.funcao].concat(Array.isArray(k.funcoesAlt) ? k.funcoesAlt : []).map(nr).filter(Boolean);
  const semLista = (f, kits) => !kits.some(k => !k.adicional && (k.epis || []).length && nr(f.funcao) && kitFuncs(k).includes(nr(f.funcao)));
  const funSemLista = (func, kits) => { const M = new Map(); func.filter(f => f.ativo !== false && semLista(f, kits)).forEach(f => { const k = str(f.funcao).trim() || 'Sem função no cadastro'; M.set(k, (M.get(k) || 0) + 1); }); return [...M].sort((a, b) => b[1] - a[1]); };
  const EPI = { caKey, caDe, caSt, total, baixos, atrasadas, faltaAss, semLista, funSemLista };

  /* ---------- o que espera a assinatura, o de acordo ou a aprovação de quem está usando ----------
     eu: { nome, email, papel, tem(modulo) }. D: trein, matr, cursos, docs, admis, envios, aprov (e-mails que aprovam), aut, dec, matriz. O que não foi lido vem vazio.
     t: o que fazer, para o Início. titulo e det: como a página Assinaturas mostra. */
  function assinar(D, eu) {
    const EU = nr(eu.nome), k = EU.replace(/[^a-z0-9]+/g, '_'), L = [], chefe = ['admin', 'gerente'].includes(eu.papel), h7 = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10), nomes = r => [r.instrutor, r.rt, r.tst];
    if (EU && D.trein) { const P = D.trein.filter(r => !((r.origem === 'ead' || r.assinPortal) && !(r.assinAluno && r.assinAluno.img)) && nomes(r).some(n => nr(n) === EU) && !((r.aprov || {})[k])), T = [...new Set(P.map(r => str(r.tipoNome)))];
      if (P.length) L.push({ tipo: 'cert', bt: 'Assinar', t: 'Assinar ' + pl(P.length, 'certificado', 'certificados') + (T.length === 1 ? ' de ' + T[0] : ''), titulo: P.length + (P.length === 1 ? ' certificado aguardando' : ' certificados aguardando') + ' o seu de acordo', det: T.slice(0, 4).join(', ') + (P.length > 1 ? ' · ' + P.slice(0, 3).map(r => str(r.nome).split(' ')[0]).join(', ') + (P.length > 3 ? '…' : '') : ' · ' + str(P[0].nome)), s: P.slice(0, 3).map(r => str(r.nome).split(' ')[0]).join(', ') + (P.length > 3 ? ' e mais ' + (P.length - 3) : ''), em: P.map(r => str(r.termino || r.inicio)).sort().pop(), href: 'treinamentos/#aprov', n: P.length }); }
    if (D.matr && D.cursos && ['admin', 'gerente', 'gestao'].includes(eu.papel)) { const cp = {}; D.cursos.filter(c => c.pratica).forEach(c => { cp[c.id] = c; });
      D.matr.filter(m => cp[m.cursoId] && m.concluidoEm && !m.praticaOk && !(m.praticaNegadaEm && m.praticaNegadaEm > h7)).forEach(m => { const cu = str(cp[m.cursoId].nome).split(' · ')[0], t = 'Houve a prática de ' + cu + '? ' + str(m.nome); L.push({ tipo: 'pra', bt: 'Responder', t, mid: m.id, titulo: t, s: 'Fez a teoria em ' + br(local(m.concluidoEm)) + '. O certificado sai com o seu de acordo', det: 'Teoria concluída em ' + br(local(m.concluidoEm)) + ' · só depois do seu de acordo sai o certificado', em: m.concluidoEm, href: 'assinaturas/' }); }); }
    if (EU && D.docs) D.docs.filter(d => d.pend && !d.pend.recusa && nr(d.pend.aprovador) === EU).forEach(d => { const t = [d.codigo, d.titulo].filter(Boolean).join(' – '); L.push({ tipo: 'doc', bt: 'Revisar', t: (d.pend.etapa === 'verificacao' ? 'Conferir ' : 'Aprovar ') + [d.codigo, d.titulo].filter(Boolean).join(', '), titulo: t, det: 'Rev. ' + str(d.pend.rev) + ' · enviada por ' + str(d.pend.por || '—'), em: d.pend.data, href: 'documentos/#aprov' }); });
    if (chefe && D.admis) D.admis.forEach(x => { const as = (x.cand || {}).assin || {}, em = x.assinEmp || {}; Object.entries(x.assinar || {}).forEach(([id, d]) => { const c = as[id], e = em[id]; if (!c || !d || c.hash !== d.hash || (e && e.hash === d.hash)) return;
      const tit = id === 'osepi' ? 'OS, ficha e termo de EPI' : str(d.titulo || 'Documento'); L.push({ tipo: 'adm', bt: 'Assinar', t: 'Assinar pela empresa: ' + tit + ' de ' + str(x.nome), titulo: 'De acordo da empresa: ' + tit, s: 'O funcionário já assinou', det: str(x.nome) + ' · o funcionário já assinou', em: c.em, href: 'admissao/?deacordo=1' }); }); });
    if (D.envios && eu.email && (D.aprov || []).includes(eu.email)) D.envios.filter(x => x.status === 'aprovacao').forEach(x => L.push({ tipo: 'adm', bt: 'Ver', t: 'Aprovar a contratação de ' + str(x.nome), titulo: 'Contratação de ' + str(x.nome), det: 'Pedido por ' + str(x.por || '—') + (x.dataAdmissao ? ' · admissão ' + br(x.dataAdmissao) : ''), em: x.criadoEm, href: 'admissao/?aprov=' + x.id }));
    if (chefe && D.aut) { const dec = new Set((D.dec || []).map(d => d.id)); D.aut.filter(a => !dec.has(a.id)).forEach(a => { const n = (a.epiNome || a.tipoFerr || 'item') + (a.qtd > 1 ? ' (' + a.qtd + ')' : '') + ' para ' + str(a.funcionarioNome); L.push({ tipo: 'aut', bt: 'Autorizar', t: 'Autorizar ' + n, titulo: n, det: a.excecao ? 'Fora da lista de ' + str(a.funcao || 'sua função') : 'Item que pede autorização', em: a.em, href: 'balcao/#pend' }); }); }
    if (eu.papel === 'admin' && D.matriz) D.matriz.filter(m => m.status === 'revisada').forEach(m => L.push({ tipo: 'mat', bt: 'Ver', t: 'Aprovar a matriz de ' + str(m.funcao || m.id), titulo: 'Matriz de ' + str(m.funcao || m.id), det: 'Revisada por ' + str(m.revisadoPor || '—'), em: m.revisadoEm, href: 'matriz/' }));
    return L.sort((a, b) => str(b.em).localeCompare(str(a.em)));
  }

  /* ---------- o que cada área tem para resolver ----------
     item: { area, k: 'bad'|'warn', ic, t, s, href, bt, L: [[nome, detalhe, endereço]] }. D: func, av, adm, tt, tr, ext, oc, lic, docs, ped, ent, caut, epis, kits, ferr, sep, ca */
  const ficha = f => 'pessoas/?f=' + encodeURIComponent(f.id), onde = f => [str(f.funcao), str(f.area)].filter(Boolean).join(', ');
  function area(nome, D) {
    const h = C.hoje(), at = D.func ? C.ativos(C.quadro(D.func, null)) : [], O = [], add = (k, ic, t, s, bt, href, L) => O.push({ area: nome, k, ic, t, s, bt, href, L });
    if (nome === 'rh') {
      if (D.func) { const T = at.filter(f => f.asoValidade).sort((a, b) => str(a.asoValidade).localeCompare(str(b.asoValidade))), v = T.filter(f => C.dia(f.asoValidade) < h), b = T.filter(f => C.dia(f.asoValidade) >= h && C.dia(f.asoValidade) <= C.mais(h, 30)), l = f => [str(f.nome), (C.dia(f.asoValidade) < h ? 'Venceu em ' : 'Vence em ') + br(f.asoValidade), ficha(f)];
        if (v.length) add('bad', 'esc', pl(v.length, 'exame (ASO) vencido', 'exames (ASO) vencidos'), 'Sem exame em dia a pessoa não pode trabalhar', 'Ver quem', 'pessoas/', v.map(l)); if (b.length) add('warn', 'esc', pl(b.length, 'exame (ASO) vence', 'exames (ASO) vencem') + ' em até 30 dias', 'Dá tempo de marcar', 'Ver quem', 'pessoas/', b.map(l)); }
      if (D.func && D.av) { const E = C.experiencias(at, D.av).sort((a, b) => a.d.localeCompare(b.d)), v = E.filter(x => x.d < h).length; if (E.length) add(v ? 'bad' : 'warn', 'cal', pl(E.length, 'experiência para avaliar', 'experiências para avaliar'), v ? pl(v, 'já passou da data', 'já passaram da data') : 'Avaliar antes de completar 45 ou 90 dias', 'Avaliar', 'avaliacao/', E.map(x => [str(x.f.nome), 'Completa ' + x.t + ' em ' + br(x.d), 'avaliacao/'])); }
      if (D.adm) { const A = D.adm.filter(a => a.status === 'aberto' && !C.integrado(a) && a.abertoEm && C.diasMob(a) > C.PRAZO_MOB).sort((a, b) => C.diasMob(b) - C.diasMob(a)); if (A.length) add('warn', 'gente', pl(A.length, 'admissão passou', 'admissões passaram') + ' de ' + C.PRAZO_MOB + ' dias', 'Ainda sem a integração feita', 'Ver quem', 'admissao/', A.map(a => [str(a.nome), 'Aberta há ' + C.diasMob(a) + ' dias', 'admissao/?a=' + encodeURIComponent(a.id)])); }
    }
    if (nome === 'seg') {
      if (D.func && D.tt && D.tr && D.ext) { const o = C.obrigatorios(at, D.tt, D.tr, D.ext), F = C.apto(o).filter(x => x.falta.length).sort((a, b) => str(a.f.nome).localeCompare(str(b.f.nome), 'pt')), V = o.filter(x => x.st === 'vence').sort((a, b) => a.v.localeCompare(b.v));
        if (F.length) add('bad', 'cap', pl(F.length, 'pessoa sem treinamento obrigatório em dia', 'pessoas sem treinamento obrigatório em dia'), 'Falta fazer ou já venceu', 'Ver quem', 'treinamentos/', F.map(x => [str(x.f.nome), x.falta.map(y => y.nome + (y.st === 'vencido' ? ' vencido' : '')).join(', '), ficha(x.f)]));
        if (V.length) add('warn', 'cap', pl(V.length, 'treinamento vence', 'treinamentos vencem') + ' em até 60 dias', 'Dá tempo de marcar a turma', 'Ver quem', 'treinamentos/', V.map(x => [str(x.f.nome), x.nome + ', vence em ' + br(x.v), ficha(x.f)])); }
      if (D.oc) { const A = D.oc.flatMap(o => (o.acoes || []).filter(a => a.status !== 'feita' && a.prazo && a.prazo < h).map(a => ({ o, a }))).sort((a, b) => a.a.prazo.localeCompare(b.a.prazo)); if (A.length) add('bad', 'sino', pl(A.length, 'ação de ocorrência atrasada', 'ações de ocorrência atrasadas'), 'O prazo já passou', 'Ver quais', 'ocorrencias/', A.map(x => [str(x.a.o || x.o.titulo || 'Ação'), [str(x.a.resp) || 'Sem responsável', 'prazo ' + br(x.a.prazo)].filter(Boolean).join(', '), 'ocorrencias/'])); }
    }
    if (nome === 'epi') {
      if (D.func && D.ent && D.caut) { const G = faltaAss(D.ent, D.caut, D.func), v = G.filter(g => g.dias >= 3).length; if (G.length) add(v ? 'bad' : 'warn', 'epi', pl(G.length, 'pessoa não assinou o que recebeu', 'pessoas não assinaram o que receberam'), 'EPI ou ferramenta' + (v ? ', ' + v + ' há 3 dias ou mais' : ''), 'Cobrar', 'balcao/#pend', G.map(g => [g.nome, [g.epi.length ? pl(g.epi.length, 'EPI', 'EPIs') : '', g.caut.length ? pl(g.caut.reduce((a, c) => a + (c.itens || []).length, 0), 'ferramenta', 'ferramentas') : ''].filter(Boolean).join(' e ') + ', desde ' + br(g.desde), 'balcao/#pend'])); }
      if (D.caut) { const T = C.fora(D.caut).filter(x => x.dias > 0).sort((a, b) => b.dias - a.dias); if (T.length) add('bad', 'volta', pl(T.length, 'ferramenta passou', 'ferramentas passaram') + ' da data de devolver', 'Cobrar quem está com ela', 'Ver quais', 'ferramentas/#devolucao', T.map(x => [str(x.i.descricao || x.i.codigo), 'Com ' + str(x.c.funcionarioNome) + ', atraso de ' + pl(x.dias, 'dia', 'dias'), 'ferramentas/#devolucao'])); }
      if (D.sep) { const S = D.sep.filter(x => x.status === 'aberto'); if (S.length) add('warn', 'gente', 'Separar EPI de ' + pl(S.length, 'pessoa em admissão', 'pessoas em admissão'), 'Lista feita pela admissão', 'Separar', 'ferramentas/#painel', null); }
      if (D.epis) { const E = D.epis.filter(p => p.ativo !== false), V = E.filter(p => caSt(p, D.ca) === 'vencido' && total(p) > 0), W = E.filter(p => caSt(p, D.ca) === 'vence'), F = E.filter(p => caSt(p, D.ca) === 'falta'), B = baixos(E), l = t => p => [str(p.nome), t(p), 'balcao/#estoque'], vd = p => 'CA ' + str(p.ca) + ', ' + br(caDe(p, D.ca).v);
        if (V.length) add('bad', 'esc', pl(V.length, 'item com CA vencido no estoque', 'itens com CA vencido no estoque'), 'O app não deixa entregar', 'Ver quais', 'balcao/?ver=ca#estoque', V.map(l(vd)));
        if (W.length) add('warn', 'esc', 'CA de ' + pl(W.length, 'item vence', 'itens vence') + ' em até 60 dias', 'Comprar do CA renovado', 'Ver quais', 'balcao/?ver=ca#estoque', W.map(l(vd)));
        if (E.length && !E.some(p => total(p) > 0)) add('warn', 'caixa', 'Contar o estoque de EPI', 'Está todo zerado no app, e sem a contagem não dá para saber o que comprar', 'Contar', 'balcao/#contar', null); /* zerado = ninguém contou ainda: não vira lista de compra */
        else if (B.length) add('bad', 'caixa', pl(B.length, 'item abaixo do mínimo', 'itens abaixo do mínimo'), 'Hora de comprar', 'Ver quais', 'balcao/?ver=baixo#estoque', B.map(l(p => 'Tem ' + total(p) + ', mínimo ' + num(p.estoqueMin))));
        if (F.length) add('warn', 'esc', pl(F.length, 'item sem o número do CA', 'itens sem o número do CA'), 'O número está na etiqueta do produto', 'Ver quais', 'balcao/?ver=semca#estoque', F.map(l(() => 'Falta o CA'))); }
      if (D.func && D.kits) { const F = funSemLista(D.func, D.kits); if (F.length) add('warn', 'func', pl(F.length, 'função sem lista de EPI', 'funções sem lista de EPI'), 'Sem a lista, o balcão não sabe o que entregar', 'Ver quais', 'balcao/#funcoes', F.map(x => [x[0], pl(x[1], 'pessoa', 'pessoas'), 'balcao/#funcoes'])); }
      if (D.ferr) { const T = D.ferr.filter(f => f.requerCalibracao && f.status !== 'baixada' && (!f.validadeCalibracao || C.dia(f.validadeCalibracao) < h)); if (T.length) add('bad', 'aj', pl(T.length, 'instrumento com calibração vencida', 'instrumentos com calibração vencida'), 'Não usar até calibrar', 'Ver quais', 'ferramentas/#cadastros', T.map(f => [[f.codigo, f.descricao].filter(Boolean).map(str).join(' '), f.validadeCalibracao ? 'Venceu em ' + br(f.validadeCalibracao) : 'Sem data de calibração', 'ferramentas/#cadastros'])); }
    }
    if (nome === 'emp') {
      const V = [...(D.lic || []).filter(x => x.validade).map(x => ({ n: str(x.item), v: C.dia(x.validade), h: 'legais/' })), ...(D.docs || []).filter(x => x.validade && x.status === 'vigente').map(x => ({ n: [x.codigo, x.titulo].filter(Boolean).join(', '), v: C.dia(x.validade), h: 'documentos/' }))].sort((a, b) => a.v.localeCompare(b.v)), v = V.filter(x => x.v < h), w = V.filter(x => x.v >= h && x.v <= C.mais(h, 60)), l = t => x => [x.n, t + br(x.v), x.h];
      if (v.length) add('bad', 'doc', pl(v.length, 'licença ou documento vencido', 'licenças ou documentos vencidos'), 'Renovar', 'Ver quais', v[0].h, v.map(l('Venceu em '))); if (w.length) add('warn', 'doc', pl(w.length, 'licença ou documento vence', 'licenças ou documentos vencem') + ' em até 60 dias', 'Começar a renovar', 'Ver quais', w[0].h, w.map(l('Vence em ')));
      if (D.ped) { const B = C.boletins(D.ped).filter(x => !x.b.nf && !x.b.recebidoEm && x.desde && C.entre(x.desde, h) > 15).sort((a, b) => a.desde.localeCompare(b.desde)); if (B.length) add('bad', 'rel', pl(B.length, 'medição há mais de 15 dias sem nota', 'medições há mais de 15 dias sem nota'), 'Cobrar o de acordo ou emitir a nota', 'Ver quais', 'pedidos/', B.map(x => ['Pedido ' + str(x.p.numero), 'Parada há ' + C.entre(x.desde, h) + ' dias', 'pedidos/'])); }
    }
    return O.sort((a, b) => (a.k === 'bad' ? 0 : 1) - (b.k === 'bad' ? 0 : 1));
  }
  /* auditorias do mês de quem está usando, se a função dele pede (encarregado, supervisor ou técnico de segurança) */
  function minhasAud(D, eu) {
    if (!D.func || !D.campo || !nr(eu.nome)) return []; const f = C.ativos(C.quadro(D.func, null)).find(x => nr(x.nome) === nr(eu.nome)); if (!f || !C.auditor(f)) return [];
    const m = C.hoje().slice(0, 7), a = C.auditorias([f], D.campo, [m]).L[0], n = a ? a.meta - a.n : 0; return n > 0 ? [{ tipo: 'aud', bt: 'Auditar', ic: 'sino', t: 'Fazer ' + pl(n, 'auditoria', 'auditorias') + ' neste mês', det: a.n + ' de ' + a.meta + ' feitas, até ' + br(C.fimMes(m)), href: 'campo/' }] : [];
  }
  /* quem cuida do quê. dono: a área conta como tarefa da pessoa; ve: a área aparece para acompanhar. Perfil novo (ex.: supervisao) entra aqui e no menu de inicio.js */
  const AREAS = { rh: 'RH', seg: 'Segurança', epi: 'EPI e ferramentas', emp: 'Empresa' };
  const PERFIS = { admin: { dono: [], ve: ['rh', 'seg', 'epi', 'emp'] }, gerente: { dono: [], ve: ['rh', 'seg', 'epi', 'emp'] }, gestao: { dono: [], ve: ['rh', 'seg', 'epi', 'emp'] }, rh: { dono: ['rh'], ve: ['rh'] }, tst: { dono: ['seg'], ve: ['seg', 'epi'] }, almox: { dono: ['epi'], ve: ['epi'] }, supervisao: { dono: [], ve: ['seg'] } };
  const perfil = (papel, rhAdm) => PERFIS[papel] || (rhAdm ? PERFIS.rh : { dono: [], ve: [] });
  const LE = { rh: ['func', 'av', 'adm'], seg: ['func', 'tt', 'tr', 'ext', 'oc'], epi: ['func', 'ent', 'caut', 'sep', 'epis', 'kits', 'ferr', 'ca'], emp: ['lic', 'docs', 'ped'] };

  window.PEND = { EPI, assinar, area, minhasAud, AREAS, PERFIS, perfil, LE, nr };
})();
