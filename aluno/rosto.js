/* Confere a foto no próprio celular: acha o rosto, vê se está claro, nítido, de frente e inteiro. Só encontra o rosto: não compara nem reconhece ninguém, e nada sai do aparelho.
   Usa a biblioteca aberta face-api (licença MIT), guardada em aluno/rosto/. Se ela não carregar (internet ruim, celular antigo), confere só a luz e a nitidez e a foto segue. */
(() => {
  "use strict";
  const BASE = new URL('rosto/', document.currentScript.src).href; let carga = null;
  const lim = (p, ms) => Promise.race([p, new Promise((_, j) => setTimeout(() => j(new Error('tempo')), ms))]);
  const carregar = () => carga || (carga = (async () => {
    if (!window.faceapi) await new Promise((ok, er) => { const s = document.createElement('script'); s.src = BASE + 'face-api.js'; s.onload = ok; s.onerror = er; document.head.appendChild(s); });
    let ok = false; for (const b of ['webgl', 'cpu']) { try { ok = await faceapi.tf.setBackend(b); await faceapi.tf.ready(); } catch (_) { ok = false; } if (ok) break; } if (!ok) throw new Error('sem motor'); /* placa de vídeo; sem ela, o processador */
    await Promise.all([faceapi.nets.tinyFaceDetector.loadFromUri(BASE), faceapi.nets.faceLandmark68TinyNet.loadFromUri(BASE)]);
    const c = document.createElement('canvas'); c.width = c.height = 64; c.getContext('2d').fillRect(0, 0, 64, 64); await faceapi.detectAllFaces(c, op()); /* a primeira conta é a mais lenta: faz antes da foto */
  })().catch(e => { carga = null; throw e; }));
  const op = (n = 320, s = .35) => new faceapi.TinyFaceDetectorOptions({ inputSize: n, scoreThreshold: s });
  /* luz média e nitidez de um pedaço da imagem. A nitidez é dividida pelo contraste, para não depender do tom de pele nem da luz */
  function medir(cv, b) {
    const n = 160, c = document.createElement('canvas'); c.width = n; c.height = Math.max(8, Math.round(n * b.height / b.width)); const h = c.height, x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high'; x.drawImage(cv, b.x, b.y, b.width, b.height, 0, 0, n, h); const d = x.getImageData(0, 0, n, h).data, g = new Float32Array(n * h); let s = 0;
    for (let i = 0; i < g.length; i++) { g[i] = .299 * d[i * 4] + .587 * d[i * 4 + 1] + .114 * d[i * 4 + 2]; s += g[i]; }
    const luz = s / g.length; let v = 0; for (let i = 0; i < g.length; i++) v += (g[i] - luz) ** 2; v /= g.length; let l = 0, l2 = 0, k = 0;
    for (let y = 1; y < h - 1; y++) for (let q = 1; q < n - 1; q++) { const i = y * n + q, t = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - n] - g[i + n]; l += t; l2 += t * t; k++; }
    return { luz, contraste: Math.sqrt(v), nitidez: 1000 * (l2 / k - (l / k) ** 2) / (v + 25) };
  }
  const fora = (a, b) => { const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x), h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y); return w <= 0 || h <= 0 || w * h < .3 * a.width * a.height; };
  const centro = cv => ({ x: cv.width * .25, y: cv.height * .2, width: cv.width * .5, height: cv.height * .5 });
  const LIM = { escura: 38, clara: 238, nitidez: 9, rosto: 160 };
  const ler = async (c, o, m) => (await faceapi.detectAllFaces(c, o).withFaceLandmarks(true)).map(r => { const b = r.detection.box; return { b: { x: b.x - m, y: b.y - m, width: b.width, height: b.height }, s: r.detection.score, p: r.landmarks.positions.map(t => ({ x: t.x - m, y: t.y - m })) }; }).sort((a, b) => b.b.width - a.b.width);
  /* o achador falha conforme o tamanho do rosto no quadro: tenta de quatro jeitos (com e sem margem em volta) e para no primeiro que achar. Medido nas fotos das etiquetas: acha em 98% ou mais */
  async function achar(cv) {
    let c = null; for (const [m, n] of [[0, 224], [.35, 224], [0, 320], [.35, 416], [0, 608]]) { const p = Math.round(cv.width * m); let q = cv;
      if (p) { if (!c) { c = document.createElement('canvas'); c.width = cv.width + 2 * p; c.height = cv.height + 2 * p; const x = c.getContext('2d'); x.fillStyle = '#8a8f96'; x.fillRect(0, 0, c.width, c.height); x.drawImage(cv, p, p); } q = c; }
      const L = await ler(q, op(n), p); if (L.length) return L; }
    return []; }
  async function analisar(cv) {
    let L = null, falha = ''; try { await lim(carregar(), 8000); L = await lim(achar(cv), 14000); } catch (e) { L = null; falha = String((e && e.message) || e).slice(0, 80); }
    const luzDe = m => m.luz < LIM.escura ? 'escura' : m.luz > LIM.clara ? 'clara' : '';
    if (!L) { const m = medir(cv, centro(cv)); return { conferiu: false, falha, caixa: null, problema: luzDe(m) || (m.nitidez < LIM.nitidez / 2 ? 'tremida' : ''), m }; }
    if (!L.length) { const m = medir(cv, centro(cv)); return { conferiu: true, caixa: null, problema: luzDe(m) || 'sem', m }; }
    const r = L[0], b = r.b, x0 = Math.max(0, b.x), y0 = Math.max(0, b.y), dentro = { x: x0, y: y0, width: Math.min(cv.width, b.x + b.width) - x0, height: Math.min(cv.height, b.y + b.height) - y0 }, m = medir(cv, dentro);
    const meio = (i, f) => { const q = r.p.slice(i, f); return { x: q.reduce((s, t) => s + t.x, 0) / q.length, y: q.reduce((s, t) => s + t.y, 0) / q.length }; };
    const oe = meio(36, 42), od = meio(42, 48), nz = r.p[30], dx = od.x - oe.x, dy = od.y - oe.y, giro = Math.abs(Math.atan2(dy, dx)) * 180 / Math.PI, lado = ((nz.x - oe.x) * dx + (nz.y - oe.y) * dy) / (dx * dx + dy * dy || 1);
    Object.assign(m, { giro, lado, largura: b.width, parte: b.width / cv.width, pontos: r.s, rostos: L.length });
    const f = .04 * b.width, cortado = b.x < -f || b.y < -f || b.x + b.width > cv.width + f || b.y + b.height > cv.height + f;
    const problema = luzDe(m) || (L.slice(1).some(o => o.s > .5 && o.b.width > .5 * b.width && fora(o.b, b)) ? 'outros' : cortado ? 'cortado' : b.width < LIM.rosto ? 'longe' : lado < .2 || lado > .8 || giro > 22 ? 'lado' : m.nitidez < LIM.nitidez ? 'tremida' : '');
    return { conferiu: true, caixa: { x: b.x, y: b.y, width: b.width, height: b.height }, problema, m };
  }
  window.ROSTO = { carregar: () => carregar().catch(() => {}), analisar, nitidez: cv => medir(cv, centro(cv)).nitidez, medir, LIM };
})();
