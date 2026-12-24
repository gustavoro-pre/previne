/* Leitura do papel de apadrinhamento anexado (foto ou PDF): diz qual formulário é, de quem, o motivo e a etapa. Só SUGERE; quem anexa confere e salva.
   1) QR: todo papel baixado do portal sai com um código no canto (só o id do registro, sem nome nem matrícula). É o caminho confiável.
   2) Sem QR (formulário antigo ou em branco): Tesseract lê o texto impresso, compara com os nomes do cadastro e mede a tinta entre os parênteses do motivo.
   Letra de mão não é lida: data, nota e resultado a pessoa digita. Tudo roda no aparelho; o papel não vai para nenhum serviço de fora.
   As contas não usam tela (testadas em tools/apad-leitura-teste.mjs); a parte do navegador é só paginas(), qrLib() e ocr(). */
(function (raiz) {
  'use strict';
  const str = v => v == null ? '' : String(v);
  const norm = s => str(s).toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]+/g, ' ').trim();
  const FORMS = { termo: 'T', checklist: 'C', carteirinha: 'K', avaliacao: 'A', percepcao: 'P' }, DEFORM = Object.fromEntries(Object.entries(FORMS).map(([k, v]) => [v, k]));
  /* ---------- QR ---------- */
  const qrTexto = o => ['PA1', o.reg, FORMS[o.form] || '', o.et || '', o.mot || '', o.pag || 1].join('|');
  function qrLer(t) { const p = str(t).split('|'); if (p[0] !== 'PA1' || p.length !== 6 || !/^[\w-]{1,60}$/.test(p[1]) || !DEFORM[p[2]]) return null; return { reg: p[1], form: DEFORM[p[2]], et: p[3], mot: p[4], pag: +p[5] || 1 }; }
  /* recorte e ampliação de uma imagem { data, width, height } */
  function corta(im, x, y, w, h, k) { x = Math.max(0, Math.round(x)); y = Math.max(0, Math.round(y)); w = Math.min(im.width - x, Math.round(w)); h = Math.min(im.height - y, Math.round(h)); const W = Math.round(w * k), H = Math.round(h * k), o = new Uint8ClampedArray(W * H * 4);
    if (k < .75) { for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x0 = Math.floor(i / k), x1 = Math.min(w, Math.max(x0 + 1, Math.floor((i + 1) / k))), y0 = Math.floor(j / k), y1 = Math.min(h, Math.max(y0 + 1, Math.floor((j + 1) / k))), q = (j * W + i) * 4; for (let c = 0; c < 3; c++) { let s = 0, n = 0; for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) { s += im.data[((y + v) * im.width + x + u) * 4 + c]; n++; } o[q + c] = s / n; } o[q + 3] = 255; } return { data: o, width: W, height: H }; }
    for (let j = 0; j < H; j++) { const fy = Math.min(h - 1, j / k), y0 = Math.floor(fy), y1 = Math.min(h - 1, y0 + 1), b = fy - y0; for (let i = 0; i < W; i++) { const fx = Math.min(w - 1, i / k), x0 = Math.floor(fx), x1 = Math.min(w - 1, x0 + 1), a = fx - x0, q = (j * W + i) * 4;
      for (let c = 0; c < 3; c++) { const g = (u, v) => im.data[((y + v) * im.width + x + u) * 4 + c]; o[q + c] = (g(x0, y0) * (1 - a) + g(x1, y0) * a) * (1 - b) + (g(x0, y1) * (1 - a) + g(x1, y1) * a) * b; } o[q + 3] = 255; } } return { data: o, width: W, height: H }; }
  function acharQR(jsQR, im) {
    const tenta = q => { const r = q.width > 40 && q.height > 40 && jsQR(q.data, q.width, q.height, { inversionAttempts: 'dontInvert' }); return r ? qrLer(r.data) : null; };
    const W = im.width, H = im.height, m = Math.max(W, H), L = Math.min(W, H) * .34;
    let r = tenta(m > 1700 ? corta(im, 0, 0, W, H, 1700 / m) : im); if (r) return r;
    for (const [x, y] of [[W - L, 0], [0, H - L], [0, 0], [W - L, H - L]]) for (const alvo of [900, 600, 1300, 450, 750]) { r = tenta(corta(im, x, y, L, L, alvo / L)); if (r) return r; } // o código fica num canto, em qualquer giro da folha
    return null;
  }
  /* ---------- texto lido ---------- */
  const lev = (a, b) => { if (Math.abs(a.length - b.length) > 2) return 9; const m = []; for (let i = 0; i <= a.length; i++) { m[i] = [i]; for (let j = 1; j <= b.length; j++) m[i][j] = i ? Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) : j; } return m[a.length][b.length]; };
  const igual = (a, b) => a === b || (a.length > 4 && lev(a, b) <= (a.length > 7 ? 2 : 1));
  function formDe(texto) { const T = norm(texto).split(' '), tem = p => p.split(' ').every(w => T.some(x => igual(w, x)));
    if (tem('ORIENTACAO') && tem('NOVATOS')) return 'checklist'; if (tem('TERMO') && tem('COMPROMISSO')) return 'termo'; if (tem('PERCEPCAO') && tem('RISCOS') && !tem('ORIENTACAO')) return 'percepcao'; if (tem('AVALIACAO') && tem('AFILHADO') && !tem('COMPROMISSO')) return 'avaliacao'; if (tem('QUESITO') && tem('CLASSIFICACAO') && tem('DEFINICAO')) return 'avaliacao'; if (tem('COMPROMETO') && tem('TREINAR') && tem('NOVATOS')) return 'carteirinha'; return ''; }
  const LIG = new Set(['DE', 'DA', 'DO', 'DOS', 'DAS', 'E']);
  /* 0 a 1: quanto do nome aparece no texto. O 1º nome precisa aparecer */
  function notaNome(nome, texto) { const T = norm(texto).split(' '), L = norm(nome).split(' ').filter(w => w && !LIG.has(w)); if (L.length < 2 || !T.some(x => igual(L[0], x))) return 0; return L.filter(w => T.some(x => igual(w, x))).length / L.length; }
  const pns = texto => [...new Set((str(texto).match(/(?<!\d)70[\d ]{6,8}(?!\d)/g) || []).map(x => x.replace(/ /g, '')).filter(x => /^70\d{6}$/.test(x)))];
  /* pessoas = [{ id, nome, pn }] → a que combina com o papel (matrícula vale mais que nome); empate ou nada = null */
  function quem(texto, pessoas) { const N = pns(texto), porPn = pessoas.filter(p => p.pn && N.includes(p.pn)); if (porPn.length === 1) return Object.assign({ nota: 1, por: 'matrícula' }, porPn[0]);
    const L = (porPn.length ? porPn : pessoas).map(p => Object.assign({ nota: notaNome(p.nome, texto), por: 'nome' }, p)).filter(p => p.nota >= .75).sort((a, b) => b.nota - a.nota || norm(b.nome).length - norm(a.nome).length);
    return L[0] && (!L[1] || L[1].nota < L[0].nota || norm(L[0].nome).split(' ').length > norm(L[1].nome).split(' ').length) ? L[0] : null; }
  /* ---------- limpeza ----------
     Tira a sombra da foto (divide pelo branco do papel ao redor) e apaga as linhas da tabela, que atrapalham o leitor de texto */
  function limpa(im) { const { width: W, height: H, data: d } = im, B = 32, bw = Math.ceil(W / B), bh = Math.ceil(H / B), bg = new Float32Array(bw * bh), g = new Uint8Array(W * H);
    for (let i = 0, q = 0; i < g.length; i++, q += 4) g[i] = (d[q] * 77 + d[q + 1] * 150 + d[q + 2] * 29) >> 8;
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const h = new Uint32Array(32); let n = 0; for (let j = y * B; j < Math.min(H, y * B + B); j += 2) for (let i = x * B; i < Math.min(W, x * B + B); i += 2) { h[g[j * W + i] >> 3]++; n++; } let s = 0, k = 31; while (k > 0 && (s += h[k]) < n * .2) k--; bg[y * bw + x] = k * 8 + 6; }
    const m = new Float32Array(bg.length); for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { let v = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) v = Math.max(v, bg[Math.min(bh - 1, Math.max(0, y + j)) * bw + Math.min(bw - 1, Math.max(0, x + i))]); m[y * bw + x] = Math.max(60, v); }
    for (let y = 0; y < H; y++) { const fy = Math.max(0, Math.min(bh - 1.001, (y + .5) / B - .5)), y0 = fy | 0, b = fy - y0, y1 = Math.min(bh - 1, y0 + 1); for (let x = 0; x < W; x++) { const fx = Math.max(0, Math.min(bw - 1.001, (x + .5) / B - .5)), x0 = fx | 0, a = fx - x0, x1 = Math.min(bw - 1, x0 + 1), v = (m[y0 * bw + x0] * (1 - a) + m[y0 * bw + x1] * a) * (1 - b) + (m[y1 * bw + x0] * (1 - a) + m[y1 * bw + x1] * a) * b; g[y * W + x] = Math.min(255, g[y * W + x] * 250 / v); } }
    const Lx = Math.round(Math.max(W, H) / 42), T = new Uint8Array(W * H), pass = (n, o, px, po) => { for (let j = 0; j < o; j++) { let r = 0; for (let i = 0; i <= n; i++) { const q = j * po + i * px; if (i < n && g[q] < 165) r++; else { if (r > Lx) for (let k = i - r; k < i; k++) T[j * po + k * px] = 1; r = 0; } } } }; pass(W, H, 1, W); pass(H, W, W, 1);
    const o = new Uint8ClampedArray(d.length); for (let i = 0, q = 0; i < g.length; i++, q += 4) { const v = T[i] || (i > W && T[i - W]) || T[i + W] || T[i - 1] || T[i + 1] ? 255 : g[i]; o[q] = o[q + 1] = o[q + 2] = v; o[q + 3] = 255; } return { data: o, width: W, height: H }; }
  /* ---------- X no motivo (1ª folha do checklist) ----------
     gabarito = o formulário em branco lido uma vez pelo mesmo leitor: { p: [[palavra, x, y]…], cx: { <motivo>: [x0, y0, x1, y1] }, tinta: { <motivo>: n } }, tudo em fração da largura.
     As palavras impressas do papel são casadas com as do gabarito; daí sai onde está cada parêntese, mesmo torto ou em perspectiva, e se mede a tinta que sobra em relação ao branco. */
  const palavras = (words, W) => words.map(w => ({ t: norm(w.text).replace(/ /g, ''), x: (w.bbox.x0 + w.bbox.x1) / 2 / W, y: (w.bbox.y0 + w.bbox.y1) / 2 / W })).filter(w => w.t.length > 3);
  const resolve = (A, b) => { const n = b.length, M = A.map((r, i) => r.concat(b[i])); for (let i = 0; i < n; i++) { let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j; [M[i], M[p]] = [M[p], M[i]]; if (Math.abs(M[i][i]) < 1e-12) return null; for (let j = 0; j < n; j++) if (j !== i) { const f = M[j][i] / M[i][i]; for (let k = i; k <= n; k++) M[j][k] -= f * M[i][k]; } } return M.map((r, i) => r[n] / r[i]); };
  const afim = P => { const A = [[1e-9, 0, 0], [0, 1e-9, 0], [0, 0, 1e-9]], u = [0, 0, 0], v = [0, 0, 0]; P.forEach(([x, y, X, Y, w = 1]) => { const r = [x, y, 1]; for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) A[i][j] += w * r[i] * r[j]; u[i] += w * r[i] * X; v[i] += w * r[i] * Y; } }); const a = resolve(A, u), b = resolve(A, v); return a && b && ((x, y) => [a[0] * x + a[1] * y + a[2], b[0] * x + b[1] * y + b[2]]); };
  const cinza = (im, x, y) => im.data[(y * im.width + x) * 4];
  function tintaEm(im, c, f) { const [ax, ay] = f(c[0], c[1]), [bx, by] = f(c[2], c[1]), [ex, ey] = f(c[0], c[3]), W = im.width, nx = Math.max(8, Math.round(Math.hypot(bx - ax, by - ay) * W)), ny = Math.max(8, Math.round(Math.hypot(ex - ax, ey - ay) * W)); let n = 0, t = 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const u = i / nx, v = j / ny, x = Math.round((ax + (bx - ax) * u + (ex - ax) * v) * W), y = Math.round((ay + (by - ay) * u + (ey - ay) * v) * W); if (x < 0 || y < 0 || x >= W || y >= im.height) continue; t++; if (cinza(im, x, y) < 150) n++; } return t ? n / t : 0; }
  function fazGabarito(words, im, cx) { const g = { p: palavras(words, im.width).map(w => [w.t, +w.x.toFixed(4), +w.y.toFixed(4)]), cx, tinta: {} }; for (const k in cx) g.tinta[k] = +tintaEm(im, cx[k], (x, y) => [x, y]).toFixed(3); return g; }
  function motivoMarcado(words, im, G) { const P = palavras(words, im.width), par = []; if (!G) return { mot: '' };
    G.p.forEach(([t, x, y]) => P.forEach(w => { if (w.t === t || (t.length > 6 && igual(t, w.t))) par.push([x, y, w.x, w.y]); })); if (par.length < 8) return { mot: '', achou: par.length };
    let bom = [], s = 12345; const al = n => (s = (s * 1103515245 + 12345) & 0x7fffffff) % n; // sorteio fixo: o mesmo papel dá sempre a mesma resposta
    for (let k = 0; k < 500; k++) { const q = [par[al(par.length)], par[al(par.length)], par[al(par.length)]]; if (Math.abs((q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1])) < .03) continue; const f = afim(q); if (!f) continue; const [a, b] = f(0, 0), [c, d] = f(1, 0); const z = Math.hypot(c - a, d - b); if (z < .4 || z > 1.6) continue; const L = par.filter(([x, y, X, Y]) => { const r = f(x, y); return Math.hypot(r[0] - X, r[1] - Y) < .02; }); if (L.length > bom.length) bom = L; }
    if (bom.length < 8) return { mot: '', achou: bom.length };
    const notas = Object.keys(G.cx).map(id => { const c = G.cx[id], x = (c[0] + c[2]) / 2, y = (c[1] + c[3]) / 2, f = afim(bom.map(p => p.concat(1 / (.004 + (p[1] - y) ** 2 * 6 + (p[0] - x) ** 2 * .6)))); return { id, n: tintaEm(im, c, f) - G.tinta[id] }; }), o = notas.slice().sort((a, b) => b.n - a.n), meio = o[o.length >> 1].n;
    const ok = o[0].n - meio > .06 && o[0].n - meio > 2 * (o[1].n - meio); return { mot: ok ? o[0].id : '', dois: !ok && o[1].n - meio > .06, achou: bom.length, notas }; }
  /* ---------- conclusão ---------- */
  /* etapa sugerida: a do código, se ainda está aberta; senão a próxima aberta que usa esse formulário (o checklist é a mesma folha do início à 4ª avaliação) */
  function etapaDe(R, a, cfg, form, et, hoje) { const T = R.tarefas(a, cfg), feita = e => (a.et || {})[e.id], usa = T.filter(e => (e.pap || []).includes(form)); const c = usa.find(e => e.id === et && (!feita(e) || !feita(e).arq)); if (c) return c.id;
    const s = usa.find(e => feita(e) && !feita(e).arq) || usa.find(e => !feita(e) && (!hoje || e.a <= hoje)) || usa.find(e => !feita(e)); return s ? s.id : ''; }
  /* tru e adm são a mesma linha do formulário; tmp e sf não têm linha própria */
  const linhaMot = m => m === 'tru' ? 'adm' : m;
  function avisosDe(l, a, etapa, R, cfg) { const L = []; if (!l || !l.form) return L; if (l.outros) L.push('Este arquivo tem papéis de mais de uma pessoa.');
    if (l.reg && l.reg !== a.id) L.push('Este papel é de outra pessoa.'); else if (!l.reg && l.pessoa && l.pessoa.id !== a.id) L.push(`O nome lido no papel é ${l.pessoa.nome}, e não ${a.nome}.`); else if (!l.reg && !l.pessoa) L.push('Não achei o nome no papel. Confira se é da pessoa certa.');
    if (l.mot && linhaMot(l.mot) !== linhaMot(a.mot)) L.push(`O motivo no papel é “${R.motivo(l.mot).nome}”, e no cadastro é “${R.motivo(a.mot).nome}”.`);
    const e = R.tarefas(a, cfg).find(x => x.id === etapa); if (e && !(e.pap || []).includes(l.form)) L.push(`Este formulário não é desta etapa (${e.t}).`); return L; }
  async function analisa(pag, F) { // pag = [{im}] ; F = { jsQR, ocr(im) → {text, words}, pessoas, prog }
    const l = { form: '', reg: '', et: '', mot: '', pessoa: null, via: '' };
    for (let i = 0; i < pag.length; i++) { const q = acharQR(F.jsQR, pag[i]); if (q) { l.outros = l.outros || (l.reg && l.reg !== q.reg); if (!l.reg) Object.assign(l, { form: q.form, reg: q.reg, et: q.et, mot: q.mot, via: 'qr' }); } }
    if (l.via) return l; if (!F.ocr) return l;
    for (let i = 0; i < Math.min(pag.length, 2); i++) { F.prog && F.prog('Lendo o texto do papel…'); const im = pag[i], m = Math.max(im.width, im.height), k = m < 1900 ? 1900 / m : m > 2600 ? 2600 / m : 1, g = limpa(k === 1 ? im : corta(im, 0, 0, im.width, im.height, k));
      let r = await F.ocr(g, 0), giro = 0; if (!l.form && !formDe(r.text)) for (const gr of [180, 90, 270]) { const x = await F.ocr(gira(g, gr), gr); if (formDe(x.text)) { r = x; giro = gr; break; } }
      const fo = formDe(r.text); if (!l.form && fo) { l.form = fo; l.via = 'ocr'; } if (fo) l.pessoa = l.pessoa || quem(r.text, F.pessoas || []);
      if (l.form === 'checklist' && !l.mot) { const x = motivoMarcado(r.words, giro ? gira(g, giro) : g, F.gabarito && await F.gabarito()); l.mot = x.mot; l.motDois = x.dois; l.notas = x.notas; } if (l.form && (l.form !== 'checklist' || l.mot || i)) break; }
    return l;
  }
  function gira(im, g) { const { width: W, height: H, data: d } = im, V = g === 180 ? [W, H] : [H, W], o = new Uint8ClampedArray(d.length), s = new Uint32Array(d.buffer, d.byteOffset, W * H), t = new Uint32Array(o.buffer); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [a, b] = g === 180 ? [W - 1 - x, H - 1 - y] : g === 90 ? [H - 1 - y, x] : [y, W - 1 - x]; t[b * V[0] + a] = s[y * W + x]; } return { data: o, width: V[0], height: V[1] }; }

  /* ---------- navegador ---------- */
  const lib = (src, ok) => new Promise((res, rej) => { if (ok()) return res(ok()); const s = document.createElement('script'); s.src = src; s.onload = () => ok() ? res(ok()) : rej(new Error('lib')); s.onerror = () => rej(new Error('Sem internet para carregar o leitor.')); document.head.appendChild(s); });
  const CDN = 'https://cdn.jsdelivr.net/npm/', lim = (p, ms, m) => Promise.race([p, new Promise((_, rj) => setTimeout(() => rj(new Error(m)), ms))]);
  async function paginas(file, max) { const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true }), pega = () => cx.getImageData(0, 0, cv.width, cv.height), fundo = () => { cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); };
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) { const L = await lib(CDN + 'pdfjs-dist@3.11.174/build/pdf.min.js', () => window.pdfjsLib); L.GlobalWorkerOptions.workerSrc = CDN + 'pdfjs-dist@3.11.174/build/pdf.worker.min.js'; const pdf = await L.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise, P = [];
      for (let i = 1; i <= Math.min(pdf.numPages, max || 8); i++) { const pg = await pdf.getPage(i), v0 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: 2200 / Math.max(v0.width, v0.height) }); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height); fundo(); await pg.render({ canvasContext: cx, viewport: vp }).promise; P.push(pega()); } return P; }
    const u = URL.createObjectURL(file), im = new Image(); try { await new Promise((ok, no) => { im.onload = ok; im.onerror = () => no(new Error('Não consegui abrir essa foto.')); im.src = u; }); const k = Math.min(1, 3200 / Math.max(im.width, im.height)); cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k); fundo(); cx.drawImage(im, 0, 0, cv.width, cv.height); return [pega()]; } finally { URL.revokeObjectURL(u); } }
  const jsQRlib = () => lib(CDN + 'jsqr@1.4.0/dist/jsQR.js', () => window.jsQR), qrGen = () => lib(CDN + 'qrcode-generator@1.4.4/qrcode.js', () => window.qrcode);
  let TESS = null;
  async function ocr(im) { await lib(CDN + 'tesseract.js@5.1.1/dist/tesseract.min.js', () => window.Tesseract);
    const o = { workerPath: CDN + 'tesseract.js@5.1.1/dist/worker.min.js', corePath: CDN + 'tesseract.js-core@5.1.1', langPath: CDN + '@tesseract.js-data/por@1.0.0/4.0.0_best_int' }, lg = window.APLER_POR ? [{ code: 'por', data: await window.APLER_POR() }] : 'por';
    if (!TESS) TESS = lim(window.Tesseract.createWorker(lg, 1, o), 90000, 'O leitor de texto não carregou.').catch(e => { TESS = null; throw e; });
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').putImageData(new ImageData(im.data, im.width, im.height), 0, 0); const r = await lim((await TESS).recognize(c), 90000, 'A leitura demorou demais.'); return { text: r.data.text || '', words: r.data.words || [] }; }
  /* lê um arquivo escolhido na tela. Nunca impede de anexar: em erro, devolve { erro } */
  async function gabaritoDe(file, cx) { if (!Object.keys(cx).length) return null; const im = limpa((await paginas(file, 1))[0]); return fazGabarito((await ocr(im)).words, im, cx); }
  async function ler(file, pessoas, prog, gabarito) { try { prog && prog('Lendo o papel…'); const [P, q] = await Promise.all([paginas(file), jsQRlib()]); return await analisa(P, { jsQR: q, ocr, pessoas, prog, gabarito }); } catch (e) { console.warn('leitura', e); return { erro: str(e && e.message) || 'Não consegui ler.' }; } }
  const API = { limpa, fazGabarito, qrTexto, qrLer, acharQR, formDe, notaNome, pns, quem, motivoMarcado, etapaDe, linhaMot, avisosDe, analisa, gira, corta, ler, gabaritoDe, qrGen };
  if (typeof module === 'object' && module.exports) module.exports = API; else raiz.APLER = API;
})(typeof self !== 'undefined' ? self : this);
