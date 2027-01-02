/* Peças comuns das telas novas (ver ui.css): ícones, busca, listas, aviso com desfazer, janela, assinatura, leitor de QR e os menus.
   Uso: const { $, esc, ic, ... } = window.UI. As telas antigas não usam este arquivo. */
window.UI = (() => {
  const I = {casa:'<path d="M3 11l9-8 9 8M5 9v11h14V9"/>',gente:'<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6M17 4a4 4 0 0 1 0 8M22 21c0-3-1-5-4-6"/>',epi:'<path d="M4 15a8 8 0 0 1 16 0M2 15h20v3H2zM12 7V4"/>',volta:'<path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/>',caixa:'<path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"/>',menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',sino:'<path d="M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',graf:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',lupa:'<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.5-4.5"/>',qr:'<path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M8 8h3v3H8zM13 13h3v3h-3zM13 8h3M8 14h2"/>',cap:'<path d="M2 9l10-5 10 5-10 5zM6 11v5c3 3 9 3 12 0v-5"/>',esc:'<path d="M12 3l8 3v6c0 5-3 8-8 9-5-1-8-4-8-9V6z"/>',cal:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',din:'<circle cx="12" cy="12" r="9"/><path d="M15 9c-1-2-6-2-6 0 0 3 6 2 6 5 0 2-5 2-6 0M12 6v12"/>',doc:'<path d="M6 2h9l4 4v16H6zM14 2v5h5M9 13h7M9 17h7"/>',aj:'<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',seta:'<path d="M9 5l7 7-7 7"/>',vt:'<path d="M15 5l-7 7 7 7"/>',ok:'<path d="M5 12l5 5L20 7"/>',mais:'<path d="M12 5v14M5 12h14"/>',pasta:'<path d="M3 6h7l2 2h9v11H3z"/>',func:'<path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5"/>',carro:'<path d="M3 16v-4l2-5h12l3 5v4zM3 12h18"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>',ent:'<path d="M12 4v11M7 11l5 5 5-5M4 20h16"/>',cel:'<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',rel:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',compra:'<path d="M3 4h2l3 12h10l3-8H6"/><circle cx="9" cy="20" r="1.5"/><circle cx="17" cy="20" r="1.5"/>'};
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const str = v => typeof v === 'string' ? v : v == null ? '' : String(v);
  const norm = s => str(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  const num = v => { const n = typeof v === 'number' ? v : parseFloat(str(v).replace(/\./g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
  const z2 = n => String(n).padStart(2, '0'), ymd = d => d.getFullYear() + '-' + z2(d.getMonth() + 1) + '-' + z2(d.getDate()), hoje = () => ymd(new Date());
  const maisDias = (n, base) => { const d = base ? new Date(base + 'T12:00:00') : new Date(); d.setDate(d.getDate() + n); return ymd(d); };
  const diaLocal = v => { if (str(v).length <= 10) return str(v); const d = new Date(v); return isNaN(d) ? '' : ymd(d); };
  const dias = v => { const a = diaLocal(v); return a ? Math.round((new Date(hoje() + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5) : 0; };
  const fmtD = v => { const p = diaLocal(v).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : '—'; };
  const hora = v => { const d = new Date(v); return isNaN(d) ? '' : z2(d.getHours()) + ':' + z2(d.getMinutes()); };
  const pl = (n, um, mais) => n + ' ' + (n === 1 ? um : mais);
  const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${I[n] || I.doc}</svg>`;
  const ini = n => str(n).trim().split(/\s+/).filter((x, i, a) => !i || i === a.length - 1).map(x => x[0] || '').join('').toUpperCase();
  const tag = (t, k) => `<span class="tag ${k || ''}">${t}</span>`;
  const busca = (ph, id, o = {}) => `<div class="busca">${ic('lupa')}<input id="${id}" type="search" enterkeyhint="search" placeholder="${esc(ph)}" value="${esc(o.v)}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="${esc(ph)}">${o.qr ? `<button type="button" data-qr aria-label="Ler QR com a câmera" title="Ler QR">${ic('qr')}</button>` : ''}</div>`;
  const chips = (L, at, on) => `<div class="chips">${L.map(([k, t]) => `<button type="button" class="${on === k ? 'on' : ''}" aria-pressed="${on === k}" data-${at}="${esc(k)}">${esc(t)}</button>`).join('')}</div>`;
  const sec = (t, dir, corpo) => `<div class="sec"><div class="h"><h2>${t}</h2>${dir || ''}</div>${corpo}</div>`;
  const vazio = t => `<div class="vazio">${t}</div>`;
  /* aviso embaixo da tela, com um botão opcional (ex.: Desfazer) */
  let tAv = 0; const aviso = (t, o = {}) => { const el = $('#aviso'); el.querySelector('span').textContent = t; const b = el.querySelector('button'); b.hidden = !o.acao; b.textContent = o.nome || 'Desfazer'; b.onclick = () => { el.className = ''; o.acao && o.acao(); }; el.className = 'on' + (o.mal ? ' ruimb' : ''); clearTimeout(tAv); tAv = setTimeout(() => { el.className = ''; }, o.acao ? 9000 : o.mal ? 6000 : 4000); };
  const erro = e => { console.error(e); aviso(e && e.userMsg || ({ invalid_argument: 'Não gravou: sem permissão ou dado inválido.', resource_exhausted: 'Muitas operações seguidas. Espere alguns segundos.', unavailable: 'Falha de conexão. Tente de novo.', revoked: 'O seu acesso mudou. Entre de novo.' })[e && e.code] || 'Erro: ' + (e && e.message || e), { mal: 1 }); };
  /* janela por cima da tela; aoFechar roda quando ela some, por qualquer caminho */
  let fecha = null; const fechar = () => { const j = $('#jan'); if (!j || j.hidden) return; j.hidden = true; j.innerHTML = ''; const f = fecha; fecha = null; f && f(); };
  const abrir = (tit, html, aoFechar) => { fechar(); const j = $('#jan'); fecha = aoFechar || null; j.innerHTML = `<div class="cx" role="dialog" aria-modal="true" aria-label="${esc(tit)}"><div class="tp"><h2>${esc(tit)}</h2><button type="button" data-fecha aria-label="Fechar">×</button></div>${html}</div>`; j.hidden = false; };
  document.addEventListener('click', e => { if (e.target.id === 'jan' || e.target.closest('[data-fecha]')) fechar(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') fechar(); });
  /* quadro de assinatura com o dedo, a caneta ou o mouse. dados(): PNG 480×170, o mesmo formato que as fichas já usam */
  function quadro(cv, mudou) {
    const r = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1; cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d);
    const x = cv.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); x.lineWidth = 2.6; x.lineCap = x.lineJoin = 'round'; x.strokeStyle = '#14213d'; let on = false, pts = 0, u = null;
    const xy = e => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    cv.onpointerdown = e => { on = true; u = xy(e); try { cv.setPointerCapture(e.pointerId); } catch (_) {} e.preventDefault(); };
    cv.onpointermove = e => { if (!on) return; const p = xy(e); x.beginPath(); x.moveTo(...u); x.lineTo(...p); x.stroke(); u = p; if (++pts === 8 && mudou) mudou(true); e.preventDefault(); };
    cv.onpointerup = cv.onpointercancel = () => { on = false; };
    return { vazio: () => pts < 8, limpar: () => { x.clearRect(0, 0, cv.width, cv.height); pts = 0; mudou && mudou(false); },
      dados: () => { const W = 480, H = 170, o = document.createElement('canvas'); o.width = W; o.height = H; const c = o.getContext('2d'), k = Math.min(W / cv.width, H / cv.height); c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); c.drawImage(cv, (W - cv.width * k) / 2, (H - cv.height * k) / 2, cv.width * k, cv.height * k); return o.toDataURL('image/png'); } };
  }
  /* leitor de QR pela câmera: chama lido(texto) a cada etiqueta; se lido devolver true, fecha */
  const script = (src, ok) => new Promise((s, n) => { if (ok()) return s(); const e = document.createElement('script'); e.src = src; e.onload = () => ok() ? s() : n(); e.onerror = n; document.head.appendChild(e); });
  async function camera(dica, lido) {
    if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.isSecureContext)) return aviso('Este aparelho não abriu a câmera. Digite o nome ou o código.', { mal: 1 });
    let st; try { st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); } catch (e) { return aviso('Câmera não liberada. Permita a câmera no navegador ou digite o código.', { mal: 1 }); }
    const para = () => { vivo = false; st.getTracks().forEach(t => t.stop()); }; let vivo = true;
    try { await script('https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js', () => window.jsQR); } catch (e) { para(); return aviso('O leitor não carregou. Confira a internet ou digite o código.', { mal: 1 }); }
    abrir('Ler QR', `<div class="cam"><video playsinline muted></video><i></i></div><p class="nota" id="cam-n">${esc(dica)}</p><button class="b g" type="button" data-fecha style="margin-top:12px">Fechar</button>`, para);
    const v = $('#jan video'), c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); v.srcObject = st; try { await v.play(); } catch (e) {} let ult = '', quando = 0;
    const passo = () => { if (!vivo) return; if (v.readyState >= 2 && v.videoWidth) { const k = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight)); c.width = v.videoWidth * k; c.height = v.videoHeight * k; x.drawImage(v, 0, 0, c.width, c.height);
      const r = window.jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'dontInvert' }); if (r && r.data && (r.data !== ult || Date.now() - quando > 3000)) { ult = r.data; quando = Date.now(); try { navigator.vibrate && navigator.vibrate(60); } catch (e) {} if (lido(r.data)) return fechar(); } } requestAnimationFrame(passo); };
    passo();
  }
  /* menus: itens = [{ k, nome, ic, href?, n? }]. Lateral no tablet e no computador, embaixo no celular */
  function menus(lado, baixo, atual) {
    const it = x => `<${x.href ? `a href="${esc(x.href)}"` : 'button type="button"'} ${x.href ? '' : `data-v="${x.k}"`} class="${atual === x.k ? 'on' : ''}" ${atual === x.k ? 'aria-current="page"' : ''}><span class="nbt">${ic(x.ic)}${x.n ? `<span class="pt">${x.n > 99 ? '99+' : x.n}</span>` : ''}</span>${esc(x.nome)}</${x.href ? 'a' : 'button'}>`;
    const l = $('#lado'), b = $('#baixo'), logo = (window.LOGO_PADRAO || {}).logo; l.innerHTML = `<div class="marca">${logo ? `<img src="${logo}" alt="PREVINE">` : 'PREVINE'}</div>` + lado.map(it).join(''); b.innerHTML = baixo.map(it).join('');
  }
  return { $, $$, esc, str, norm, num, hoje, maisDias, diaLocal, dias, fmtD, hora, pl, ic, ini, tag, busca, chips, sec, vazio, aviso, erro, abrir, fechar, quadro, camera, menus };
})();
