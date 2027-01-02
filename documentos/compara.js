/* Conferência de padrão operacional: lê o cabeçalho, tira a "digital" do texto e diz se o padrão já existe.
   Roda no aparelho de quem envia e no robô (tools/padroes), sem servidor e sem IA. Nada aqui grava. */
(function (raiz, f) { const m = f(); if (typeof module === 'object' && module.exports) module.exports = m; else raiz.Compara = m; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const str = v => v == null ? '' : String(v);
  const limpo = s => str(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  /* código sem espaço, hífen, ponto nem zero à esquerda no número: "ABCD REF PO 0614" = "ABCD-REF-PO-614" */
  const cod = s => limpo(s).replace(/[^A-Z0-9]+/g, ' ').trim().replace(/\b0+(?=\d)/g, '').replace(/([A-Z])0+(?=\d)/g, '$1').replace(/ /g, '');
  const revN = s => { const m = /\d{1,3}/.exec(str(s)); return m ? +m[0] : null; };
  const revTxt = n => n == null ? '?' : 'Rev. ' + String(n).padStart(3, '0');
  const data = s => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(str(s)); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
  const palavras = s => limpo(s).replace(/[^A-Z0-9]+/g, ' ').trim().split(' ').filter(Boolean);

  /* ---------- digital do texto: 64 números tirados das sequências de 3 palavras (minhash) ---------- */
  const N = 64, A = [], B = []; { let x = 2463534242; const r = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x; }; for (let i = 0; i < N; i++) { A.push((r() | 1) >>> 0); B.push(r() >>> 0); } }
  const fnv = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  function digital(txt) {
    const p = palavras(txt); if (p.length < 40) return null; /* imagem escaneada ou texto curto: não dá para comparar */
    const h = new Array(N).fill(4294967295), vis = new Set();
    for (let i = 0; i + 2 < p.length; i++) { const k = fnv(p[i] + ' ' + p[i + 1] + ' ' + p[i + 2]); if (vis.has(k)) continue; vis.add(k);
      for (let j = 0; j < N; j++) { let v = (Math.imul(k, A[j]) + B[j]) >>> 0; v ^= v >>> 15; v = Math.imul(v, 2246822519) >>> 0; v = (v ^ (v >>> 13)) >>> 0; if (v < h[j]) h[j] = v; } }
    return h;
  }
  const parecenca = (a, b) => { if (!a || !b || a.length !== b.length) return null; let n = 0; for (let i = 0; i < a.length; i++) if (a[i] === b[i]) n++; return n / a.length; };
  /* tira o que é da folha e não do padrão: capa da máscara, histórico de revisões e as linhas que se repetem em quase toda página */
  function corpo(paginas) {
    let P = (Array.isArray(paginas) ? paginas : [paginas]).map(str); const q = P.findIndex(p => /Homero Leite,? *198/i.test(p)); if (q === 0) P[0] = P[0].slice(P[0].search(/Homero Leite/i) + 50);
    if (P.length > 2) { const c = new Map(), L = P.map(p => p.split('\n').map(l => l.replace(/\s+/g, ' ').trim())); L.forEach(x => new Set(x).forEach(l => l && c.set(l, (c.get(l) || 0) + 1))); const lim = Math.max(2, Math.ceil(P.length * 0.5)); P = L.map(x => x.filter(l => (c.get(l) || 0) < lim).join('\n')); }
    let t = P.join('\n'); const h = t.search(/HIST[ÓO]RICO DE REVIS[ÕO]ES(?![\s\S]*HIST[ÓO]RICO DE REVIS[ÕO]ES)/i); if (h > t.length * 0.5) t = t.slice(0, h); return t;
  }
  /* título: fração de palavras em comum, sem as de ligação */
  const LIG = new Set(['DE', 'DA', 'DO', 'DAS', 'DOS', 'E', 'EM', 'NA', 'NO', 'NAS', 'NOS', 'A', 'O', 'AS', 'OS', 'COM', 'PARA', 'PADRAO', 'OPERACIONAL', 'PROCEDIMENTO']);
  const tit = s => new Set(palavras(s).filter(w => !LIG.has(w)).map(w => w.length > 5 ? w.replace(/(OES|AO|S)$/, '') : w));
  const parTitulo = (a, b) => { const x = tit(a), y = tit(b); if (!x.size || !y.size) return 0; let n = 0; x.forEach(w => y.has(w) && n++); return 2 * n / (x.size + y.size); };

  /* ---------- cabeçalho: modelo da Previne (novo e antigo) e modelo da ArcelorMittal ---------- */
  const ROT = 'T[ÍI]TULO|[ÁA]REA DO DOCUMENTO|UNIDADE|ELABORADOR|ELABORADO POR|EMITENTE|C[ÓO]DIGO|DATA\\s*(?:DE\\s*)?(?:ELABORA[ÇC][ÃA]O|EMISS[ÃA]O|REVIS[ÃA]O|APROVA[ÇC][ÃA]O)|VERIFICADOR|VERIFICADO POR|N[º°O]?\\.?\\s*(?:DA\\s*)?REVIS[ÃA]O|REVIS[ÃA]O|P[ÁA]G(?:INAS?)?\\b|APROVADOR(?:\\(ES\\))?|APROVADO POR|AGENTES? DE RISCO|DATA';
  const RE_COD = /\b[A-Z]{2,8}(?:[ .\-–]+[A-Z][A-Za-z]{1,7}){0,4}[ .\-–]*\d{2,4}(?:\.\d{1,3})*\b/g;
  /* no PDF, dois campos da mesma linha da tabela vêm juntos: separa antes de cada rótulo com dois-pontos */
  const SEPARA = new RegExp('[ \\t]+(?=(?:' + ROT + ')\\s*:)', 'gi');
  function cabecalho(txt) {
    const L = str(txt).replace(/\u00a0/g, ' ').replace(SEPARA, '\n').split(/[|\n]+/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean), o = {}, R = new RegExp('^(' + ROT + ')\\s*:?\\s*(.*)$', 'i'), so = new RegExp('^(?:' + ROT + ')\\s*:?$', 'i');
    /* título comprido quebrado em mais de uma linha */
    const junta = (v, j) => { if (v !== v.toUpperCase()) return v; for (let n = 0; n < 2; n++) { const x = L[++j]; if (!x || R.test(x) || x !== x.toUpperCase() || x.length > 90 || !/[A-ZÀ-Ü]{2}/.test(x) || /\d{2}\/\d{2}\/\d{4}|^[A-Z .\-]{2,24}\d{2,4}$|PREVINE|ARCELOR|CNPJ|^\d+\.? /.test(x)) break; v += ' ' + x; } return v; };
    L.forEach((l, i) => { const m = R.exec(l); if (!m || !(/:/.test(l.slice(0, m[1].length + 3)) || so.test(l))) return; const r = limpo(m[1]);
      let v = m[2].trim(); if (!v) v = (L.slice(i + 1, i + 3).find(x => !R.test(x) || !so.test(x)) || ''); if (so.test(v)) v = '';
      const k = /^TITULO/.test(r) ? 'titulo' : /^CODIGO/.test(r) ? 'codigo' : /^AREA/.test(r) ? 'area' : /^UNIDADE/.test(r) ? 'unidade' : /^DATA.*(ELAB|EMIS)/.test(r) ? 'dataElab' : /^DATA.*REV/.test(r) ? 'dataRev' : /^N.*REVISAO/.test(r) ? 'rev' : /^REVISAO/.test(r) && /^\d{1,3}$/.test(v) ? 'rev' : '';
      if (k === 'rev' && !/\d/.test(v)) v = L.slice(i + 1, i + 7).find(x => /^\d{1,3}$/.test(x)) || ''; /* rótulo numa linha e número mais adiante */
      if (k === 'titulo' && v) { const j = L.indexOf(v, i); v = junta(v, j < 0 ? i : j); }
      if (k && v && (o[k] == null || (k === 'rev' && /^N/.test(r)))) o[k] = v; });
    /* modelos em que o rótulo fica numa linha e os valores vêm depois: pega o que parece código e a linha maior como título */
    if (o.codigo && !/\d/.test(o.codigo)) delete o.codigo; if (!o.codigo) { const m = /C[ÓO]DIGO\s*:?\s*[|\n\s]*([A-Z][A-Za-z0-9 .\-–]{3,40}?\d{2,4})(?=\s*[|\n])/i.exec(str(txt)); if (m) o.codigo = m[1].trim(); }
    if (o.titulo && cod(o.titulo) === cod(o.codigo)) { const q = L.find(l => l.length > 14 && !R.test(l) && !/PREVINE|ARCELOR|CNPJ/i.test(l) && palavras(l).length > 2); if (q) o.titulo = q; }
    if (o.titulo && so.test(o.titulo)) delete o.titulo;
    /* máscara nova da Previne: na capa, o título fica entre o tipo e a linha "CÓDIGO · Revisão 000"; no cabeçalho, logo depois do CNPJ */
    { const i = L.findIndex(l => /^[A-Z]{2,4}-[A-Z0-9]{2,5}-\d{2,4}\s*·\s*Revis[ãa]o\s*\d+/.test(l)), x = []; for (let j = i - 1; i > 0 && j >= 0 && j > i - 6 && !/^(PADR[ÃA]O OPERACIONAL|PROCEDIMENTO DE GEST[ÃA]O|PROCEDIMENTO|FORMUL[ÁA]RIO|ESPECIFICA[ÇC][ÃA]O T[ÉE]CNICA|INSTRU[ÇC][ÃA]O DE TRABALHO)$|CNPJ|PREVINE INSTALA/i.test(L[j]); j--) x.unshift(L[j]); if (x.length) o.titulo = x.join(' '); }
    if (!o.titulo) { const kc = cod(o.codigo), i = L.findIndex((l, i) => kc && cod(l) === kc && /^CNPJ\s*03\.052\.261/.test(L[i - 1] || '') && L[i + 1] && !R.test(L[i + 1]) && !/^Rev\./i.test(L[i + 1]) || cod(L[i + 1]) !== kc && /^CNPJ\s*03\.052\.261/.test(l) && L[i + 1] && !/^(PADR[ÃA]O OPERACIONAL|PROCEDIMENTO DE GEST[ÃA]O|FORMUL[ÁA]RIO|ESPECIFICA[ÇC][ÃA]O T[ÉE]CNICA|PREVINE.*LTDA)$/i.test(L[i + 1]) && !R.test(L[i + 1])); if (i >= 0) o.titulo = junta(L[i + 1], i + 1); }
    return { codigo: str(o.codigo).replace(/\s*[-–]\s*/g, '-').slice(0, 60), titulo: str(o.titulo).slice(0, 200), rev: o.rev != null ? revN(o.rev) : null, dataElab: data(o.dataElab), dataRev: data(o.dataRev), area: str(o.area).slice(0, 80), unidade: str(o.unidade).slice(0, 80) };
  }
  /* nome do arquivo: "PO-REF-002 - TÍTULO - Rev007.docx" ou só o título */
  function doNome(nome) {
    let n = str(nome).normalize('NFC').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' '); const r = /\bREV(?:IS[ÃA]O)?\.?\s*[-_]?\s*(\d{1,3})\b/i.exec(n); if (r) n = n.replace(r[0], ' ');
    const c = n.match(RE_COD) || []; const x = c[0] || ''; const t = n.replace(x, ' ').replace(/^[\s\-–]+|[\s\-–]+$/g, '').replace(/\s+/g, ' ').replace(/\b\d{8}\b.*$/, '').trim();
    return { codigo: x.replace(/\s*[-–]\s*/g, '-'), titulo: t, rev: r ? +r[1] : null };
  }
  /* códigos do cabeçalho e do nome, sem repetir */
  const codigosDe = (...L) => [...new Map(L.map(str).filter(s => /\d{2,}/.test(s)).map(s => [cod(s), s])).entries()].filter(([k]) => k.length >= 5);

  /* ---------- comparação ----------
     n: { codigos: [texto], titulo, rev, sha, dig }
     base: [{ id, onde: 'portal' | 'andamento' | 'lista', c: código Previne, t: título, r: revisão, ant: código anterior, ca: código do cliente, ra: revisão do cliente, sha: [..], dig }]
     volta { caso, alvo, por, pct, aviso, outros }
     caso: igual | antiga | revisao | mesma_rev | sem_rev | parecido | novo */
  function comparar(n, base) {
    const C = codigosDe(...(n.codigos || [])).map(x => x[0]);
    const V = base.map(b => { const pct = parecenca(n.dig, b.dig), pt = parTitulo(n.titulo, b.t); const pc = b.c && C.includes(cod(b.c)), pa = b.ant && C.includes(cod(b.ant)), pk = b.ca && C.includes(cod(b.ca));
      return { b, pct, pt, por: pc ? 'codigo' : pk ? 'cliente' : pa ? 'anterior' : '', sha: !!(n.sha && (b.sha || []).includes(n.sha)) }; });
    const ORD = { portal: 0, andamento: 1, lista: 2 }, forca = x => (x.sha ? 8 : 0) + (x.por === 'codigo' ? 4 : x.por ? 3 : 0) + (x.pct || 0) * 2 + x.pt;
    const L = V.slice().sort((x, y) => forca(y) - forca(x) || ORD[x.b.onde] - ORD[y.b.onde]);
    const q = L.find(x => x.sha); if (q) return { caso: 'igual', alvo: q.b, por: 'arquivo', pct: 1, aviso: '', outros: [] };
    const peso = x => (x.por === 'codigo' ? 1 : 0) + (x.pct || 0) * 3 + x.pt; /* dois padrões com o mesmo código antigo: vale o de texto mais parecido */
    const x = L.filter(x => x.por).sort((a, b) => peso(b) - peso(a) || ORD[a.b.onde] - ORD[b.b.onde])[0];
    const par = y => (y.pct || 0) >= 0.6 || y.pt >= 0.8 || (y.pt >= 0.55 && (y.pct == null || y.pct >= 0.25)) || (y.pt >= 0.35 && (y.pct || 0) >= 0.45); /* medido com os padrões reais: mesmo padrão dá de 0,55 para cima; irmãos da mesma oficina, até 0,5 */
    const outros = L.filter(y => y !== x && par(y)).sort((a, b) => ((b.pct || 0) * 2 + b.pt) - ((a.pct || 0) * 2 + a.pt)).slice(0, 4).map(y => ({ b: y.b, pct: y.pct, pt: y.pt }));
    if (x) {
      const atual = x.por === 'codigo' ? x.b.r : x.por === 'cliente' && x.b.ra != null ? x.b.ra : x.b.r != null ? Math.max(0, x.b.r - 1) : null; /* a nossa revisão é a do original mais um */
      const difere = (x.pct != null && x.pct < 0.12 && x.pt < 0.6) || (x.pct == null && x.pt < 0.25 && !!n.titulo)
        || (x.pct != null && V.some(y => y !== x && (y.pct || 0) >= 0.5 && y.pct - x.pct > 0.35)); /* cabeçalho de um padrão e texto de outro: acontece nos arquivos antigos */
      const o = { alvo: x.b, por: x.por, pct: x.pct, atual, aviso: difere ? 'codigo_trocado' : '', outros: difere ? outros : [] };
      if (difere) return Object.assign(o, { caso: 'parecido', outros: [{ b: x.b, pct: x.pct, pt: x.pt, codigo: true }].concat(outros).sort((a, b) => ((b.pct || 0) * 2 + b.pt) - ((a.pct || 0) * 2 + a.pt)) });
      if (n.rev == null || atual == null) return Object.assign(o, { caso: 'sem_rev' });
      if (n.rev > atual) return Object.assign(o, { caso: 'revisao' }); if (n.rev < atual) return Object.assign(o, { caso: 'antiga' });
      return Object.assign(o, { caso: x.pct != null && x.pct < 0.5 ? 'mesma_rev' : 'igual' });
    }
    if (outros.length) return { caso: 'parecido', alvo: null, por: '', pct: null, aviso: '', outros };
    return { caso: 'novo', alvo: null, por: '', pct: null, aviso: n.dig ? '' : 'sem_texto', outros: [] };
  }
  /* próximo número livre de uma família de código (PO-REF) contando portal, lista mestra e o que está em andamento */
  const proximo = (fam, base) => { const k = fam + '-'; const L = base.map(b => str(b.c).toUpperCase()).filter(c => c.startsWith(k)).map(c => parseInt(c.slice(k.length), 10) || 0); return k + String(Math.max(0, ...L) + 1).padStart(3, '0'); };
  const familias = base => { const m = new Map(); base.forEach(b => { const q = /^([A-Z]{2,4}-[A-Z]{2,4})-\d{2,4}$/.exec(str(b.c).toUpperCase()); if (!q) return; const x = m.get(q[1]) || { fam: q[1], n: 0, areas: {} }; x.n++; if (b.area) x.areas[b.area] = (x.areas[b.area] || 0) + 1; m.set(q[1], x); });
    return [...m.values()].map(x => ({ fam: x.fam, n: x.n, area: (Object.entries(x.areas).sort((a, b) => b[1] - a[1])[0] || [''])[0] })).sort((a, b) => a.fam.localeCompare(b.fam)); };
  /* junta tudo o que já existe: lista mestra (idx.lista), Treinamentos > Padrões (padroes) e Documentação (docs). O que está ao vivo vale mais que a lista.
     idx: { lista: [{c,t,r,ant,ca,ra,area,dig}], textos: { idDoArquivo: { dig, sha } } } */
  function montarBase(docs, padroes, idx) {
    const M = new Map(), T = (idx || {}).textos || {}, tx = id => T[id] || {};
    const poe = (c, o) => { const k = cod(c); if (!k) return; const a = M.get(k) || {}; const n = Object.assign({}, a); Object.keys(o).forEach(x => { if (o[x] != null && o[x] !== '') n[x] = o[x]; }); n.sha = [...new Set((a.sha || []).concat(o.sha || []).filter(Boolean))]; M.set(k, n); };
    ((idx || {}).lista || []).forEach(l => poe(l.c, Object.assign({ onde: 'lista' }, l)));
    (padroes || []).filter(p => p.ativo !== false && p.tipo !== 'checklist').forEach(p => { const k = M.get(cod(p.codigo)); const r = revN(p.rev);
      /* a revisão do cliente anotada na lista só vale se a nossa revisão ainda é a mesma da lista */
      if (k && k.ra != null && k.r !== r) k.ra = null; poe(p.codigo, { onde: 'portal', c: p.codigo, t: p.titulo, r, padraoId: p.id, areaId: p.areaId, subIds: p.subIds, sha: [tx(p.arquivoId).sha], dig: tx(p.arquivoId).dig }); });
    (docs || []).filter(ehPadrao).forEach(d => { const a = d.arquivo || {}, p = d.pend || {}, m = d.mascara || {}, and = ['fila', 'rodando', 'erro'].includes(m.st) ? m : d.pend ? p : null;
      const sha = [a.sha, (a.original || {}).sha, (p.arquivo || {}).sha, (p.original || {}).sha, (m.arquivo || {}).sha].concat((d.hist || []).map(h => ((h.arquivo || {}).original || {}).sha), (d.hist || []).map(h => (h.fonte || {}).sha));
      if (d.status === 'obsoleto') return; const vig = d.rev != null;
      poe(d.codigo, { onde: and ? 'andamento' : 'portal', c: d.codigo, t: d.titulo, r: vig ? revN(d.rev) : and ? revN(and.rev) : null, docId: d.id, areaId: d.areaId, subIds: ((d.vinc || {}).subIds || []).length ? d.vinc.subIds : null, ant: d.codAnterior, ca: d.codCliente, ra: d.revCliente, sha, dig: tx(a.id).dig, and: and ? { rev: revN(and.rev), st: m.st === 'fila' || m.st === 'rodando' ? 'mascara' : m.st === 'erro' ? 'erro' : p.recusa ? 'recusa' : p.etapa === 'verificacao' ? 'verificacao' : 'aprovacao', quem: p.aprovador || '', motivo: p.recusa ? p.recusa.motivo : '' } : null }); });
    return [...M.values()];
  }
  /* Quem elabora, revisa e aprova padrão. Os nomes ficam no banco (config/documentos.papeis: { elabora, aprova, revisa }), nunca aqui; técnico de segurança entra pelo cargo, em elaborar e revisar.
     acesso = tem usuário que edita a Documentação; sem isso o nome aparece, mas não dá para escolher para revisar ou aprovar, porque a pessoa não conseguiria dar o de acordo. */
  const nn = s => str(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
  const ehTST = f => /^tec(nico)?\.? (de |em )?seg/.test(nn(f));
  const bonito = s => s === s.toUpperCase() ? s.toLowerCase().replace(/(^|\s)(?!(?:de|da|do|dos|das|e)\s)\S/g, x => x.toUpperCase()) : s;
  const editaDoc = u => u.ativo !== false && (u.papel === 'admin' || ((u.modulos || {}).documentos ? u.modulos.documentos === 'editor' : ['gestao', 'gerente'].includes(u.papel)));
  function papeis(cfg, func, usu) {
    const c = (cfg || {}).papeis || {}, U = new Map((usu || []).filter(u => u.ativo !== false && u.papel !== 'funcionario').map(u => [nn(u.nome), u]));
    const um = n => { const u = U.get(nn(n)); return { n: bonito(str(u ? u.nome : n).trim()), acesso: !!u && editaDoc(u), usuario: !!u }; };
    const T = (func || []).filter(f => f.ativo !== false && ehTST(f.funcao || f.cargo)).map(f => f.nome), L = (...a) => [...new Map(a.flat().filter(Boolean).map(n => [nn(n), um(n)])).values()].sort((a, b) => a.n.localeCompare(b.n, 'pt'));
    return { definido: !!((c.elabora || []).length && (c.aprova || []).length), elabora: L(c.elabora || [], T), revisa: L(c.revisa || [], T), aprova: L(c.aprova || []), tst: L(T) };
  }
  /* por que a pessoa indicada ainda não consegue dar o de acordo ('' = consegue) */
  const semAcesso = (n, usu) => { const u = (usu || []).find(x => x.ativo !== false && x.papel !== 'funcionario' && nn(x.nome) === nn(n)); return !u ? 'ainda não tem usuário no app' : editaDoc(u) ? '' : 'ainda não tem acesso à Documentação'; };
  /* quem elaborou não revisa nem aprova; só quem está na lista do papel */
  const naLista = (L, n) => !!nn(n) && L.some(x => nn(x.n) === nn(n));
  function papelErrado(P, el, rev, apr) {
    if (!P.definido) return 'Falta definir em Documentação › Configurar quem elabora e quem aprova.';
    if (!naLista(P.elabora, el)) return 'Escolha quem elaborou.'; if (!naLista(P.revisa, rev)) return 'Escolha quem revisa.'; if (!naLista(P.aprova, apr)) return 'Escolha quem aprova.';
    if (nn(rev) === nn(el)) return 'Quem elaborou não pode revisar.'; if (nn(apr) === nn(el)) return 'Quem elaborou não pode aprovar.'; return '';
  }
  const ehPadrao = d => !!d && (d.padrao === true || /^(PO|ET|IT)-[A-Z0-9]{2,5}-\d{2,4}$/i.test(str(d.codigo).trim()));
  return { montarBase, ehPadrao, corpo, cod, revN, revTxt, palavras, digital, parecenca, parTitulo, cabecalho, doNome, codigosDe, comparar, proximo, familias, papeis, papelErrado, semAcesso, naLista, mesmoNome: (a, b) => !!nn(a) && nn(a) === nn(b) };
});
