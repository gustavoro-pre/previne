/* Quem chega a uma tela pelos Relatórios (?rel=<id do botão>&aba=<aba>) cai na aba certa, com o botão de baixar em destaque.
   Carregado por fb.js só quando o endereço pede. Não baixa nada sozinho: a tela pode ainda estar lendo os dados. */
const q = new URLSearchParams(location.search), id = q.get('rel'), aba = q.get('aba'), visto = e => !!e && e.getClientRects().length > 0;
let n = 0, abriu = !aba;
const t = setInterval(() => {
  if (++n > 60) return clearInterval(t); const g = document.getElementById('gate'); if (g && !g.hidden) return;
  if (!abriu) { const b = document.querySelector(`#seg [data-tab="${CSS.escape(aba)}"]`); if (!visto(b)) return; b.click(); abriu = true; return; }
  if (!id) return clearInterval(t);
  const e = document.getElementById(id); if (!visto(e)) return; clearInterval(t);
  setTimeout(() => { const b = document.getElementById(id); if (!b) return; b.scrollIntoView({ block: 'center' }); b.focus({ preventScroll: true }); b.style.outline = '4px solid #f2a900'; b.style.outlineOffset = '3px';
    const d = document.createElement('div'); d.setAttribute('role', 'status'); d.textContent = 'Escolha os filtros e toque em ' + b.textContent.trim() + '.'; d.style.cssText = 'position:fixed;left:50%;bottom:84px;transform:translateX(-50%);z-index:80;background:#14213d;color:#fff;border-radius:14px;padding:12px 18px;font:600 15px/1.35 system-ui,sans-serif;max-width:88vw;width:max-content;box-shadow:0 8px 28px rgba(0,0,0,.3)';
    document.body.appendChild(d); setTimeout(() => d.remove(), 6000); }, 400);
}, 300);
