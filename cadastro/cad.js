/* Quem já confirmou o e-mail e o celular e assinou o termo de proteção de dados no Portal do Aluno, e quem falta. Só mostra: quem confirma e assina é a própria pessoa. */
"use strict";
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = v => v == null ? '' : String(v), norm = s => str(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const fmtD = v => { const d = v && v.toDate ? v.toDate() : new Date(v); return !v || isNaN(d) ? '' : d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }); };
const V = { busca: '', f: '' }; let F = [], T = {}, I = {}, LOGO = '';
const linha = f => { const c = f.contato || {}, t = T[f.id], i = I[f.id] || {}; return { f, em: str(f.email), emEm: fmtD(c.emailEm), tel: str(f.telefone || f.celular || f.fone), telEm: fmtD(c.telEm), termo: t, termoEm: t ? fmtD(t.ts || t.em) : '', antigo: !t && i.termoEm && TERMO.V === 1 ? fmtD(i.termoEm) : '' }; };
const FIL = { email: ['Falta confirmar o e-mail', x => !x.emEm], tel: ['Falta confirmar o celular', x => !x.telEm], termo: ['Falta assinar o termo', x => !x.termo && !x.antigo], ok: ['Tudo certo', x => x.emEm && x.telEm && (x.termo || x.antigo)] };
function render() {
  const L = F.filter(f => f.ativo !== false).map(linha).sort((a, b) => str(a.f.nome).localeCompare(str(b.f.nome), 'pt')), n = g => L.filter(g).length; let X = L.filter(V.f ? FIL[V.f][1] : () => true);
  if (V.busca) { const q = norm(V.busca); X = X.filter(x => norm([x.f.nome, x.f.matricula, x.f.area, x.f.funcao].join(' ')).includes(q)); }
  const cel = (v, em) => v ? `${esc(v)}<br><span class="badge ${em ? 'b-ok">Confirmado em ' + em : 'b-warn">Falta confirmar'}</span>` : '<span class="badge b-bad">Falta</span>';
  $('#body').innerHTML = `<div class="kpis" style="margin-bottom:12px">${[['Ativos', L.length], ['E-mail confirmado', n(x => x.emEm)], ['Celular confirmado', n(x => x.telEm)], ['Termo assinado', n(x => x.termo || x.antigo)]].map(k => `<div class="kpi"><b style="display:block;font-size:24px;line-height:1.2">${k[1]}</b><span class="cs" style="margin:0">${k[0]}</span></div>`).join('')}</div>
    <div class="card"><p class="cs" style="margin-top:0">A própria pessoa confirma e assina quando entra no Portal do Aluno. Se alguém mudou de e-mail ou de celular, ela mesma corrige lá.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><select id="fil" style="padding:8px;border:1px solid #cfd4dc;border-radius:8px"><option value="">Todos</option>${Object.entries(FIL).map(([k, v]) => `<option value="${k}" ${V.f === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select>
    <input id="busca" placeholder="Buscar pessoa, área ou função" value="${esc(V.busca)}" style="flex:1;min-width:160px;padding:8px;border:1px solid #cfd4dc;border-radius:8px"><button class="btn sm ghost" id="exp" type="button">Exportar</button></div><p class="cs" style="margin:8px 0 0">${X.length} pessoa(s).</p></div>
    <div class="card" style="overflow:auto"><table class="tb" style="font-size:13px"><thead><tr>${['Nome', 'E-mail', 'Celular', 'Termo de dados (LGPD)'].map(h => `<th style="text-align:left">${h}</th>`).join('')}</tr></thead>
    <tbody>${X.map(x => `<tr><td>${esc(x.f.nome)}<br><span style="font-size:11px;color:var(--muted)">${esc([x.f.funcao, x.f.area].filter(Boolean).join(' · '))}</span></td><td style="word-break:break-word">${cel(x.em, x.emEm)}</td><td style="white-space:nowrap">${cel(x.tel, x.telEm)}</td><td>${x.termo ? `<span class="badge b-ok">Assinado em ${x.termoEm}</span><br><button class="btn sm ghost" style="margin-top:4px" data-t="${esc(x.f.id)}" type="button">Ver ou imprimir</button>` : x.antigo ? `<span class="badge b-info">Assinou na contratação em ${x.antigo}</span>` : '<span class="badge b-bad">Falta</span>'}</td></tr>`).join('') || '<tr><td colspan="4" style="color:var(--muted)">Ninguém neste filtro.</td></tr>'}</tbody></table></div>`;
  $('#fil').onchange = e => { V.f = e.target.value; render(); };
  const b = $('#busca'); b.oninput = () => { clearTimeout(b._t); b._t = setTimeout(() => { V.busca = b.value; render(); const c = $('#busca'); c.focus(); c.setSelectionRange(c.value.length, c.value.length); }, 250); };
  $$('[data-t]').forEach(x => x.onclick = () => { const t = T[x.dataset.t]; if (!TERMO.imprimir(Object.assign({}, t, t.ts && t.ts.toDate ? { em: t.ts.toDate().toISOString() } : {}), LOGO)) alert('O navegador bloqueou a janela. Libere as janelas deste site e tente de novo.'); });
  $('#exp').onclick = () => window.PrevRel && PrevRel.escolher({ modelo: 'rel_funcionarios', titulo: 'E-mail, celular e termo de proteção de dados', cols: ['Nome', 'Matrícula', 'Função', 'Área', 'E-mail', 'E-mail confirmado em', 'Celular', 'Celular confirmado em', 'Termo'].map(t => ({ t })), linhas: X.map(x => [x.f.nome, x.f.matricula, x.f.funcao, x.f.area, x.em, x.emEm || 'Falta', x.tel, x.telEm || 'Falta', x.termo ? 'Assinado em ' + x.termoEm : x.antigo ? 'Na contratação, em ' + x.antigo : 'Falta'].map(str)), filtros: (V.f ? FIL[V.f][0] : 'Todos os ativos') + (V.busca ? ' · ' + V.busca : ''), arquivo: 'E-mail, celular e termo' });
}
(async () => {
  const db = await claude.use('db'), P = (window.__FB || {}).perfil || {}, ma = (P.modulos || {}).admissao;
  if (!['admin', 'gestao', 'gerente', 'rh'].includes(P.papel) && ma !== 'rh') { $('#body').innerHTML = '<div class="card">Esta lista é do RH e da gestão.</div>'; return; }
  try { const [t, i, e] = await Promise.all([db.collection('termos_lgpd').get(), db.collection('entrada_info').get(), db.doc('config/empresa').get().catch(() => null)]);
    t.docs.map(d => d.data()).filter(d => d.funcionarioId && d.versao === TERMO.V).forEach(d => { T[d.funcionarioId] = d; }); i.docs.forEach(d => { I[d.id] = d.data(); }); LOGO = e && e.exists ? str(e.data().logo) : ''; }
  catch (e) { $('#body').innerHTML = '<div class="card">Esta tela ainda não foi liberada no banco. Fale com o administrador.</div>'; return; }
  db.cached('funcionarios', L => { F = L; const a = document.activeElement; if (!a || a.id !== 'busca') render(); });
  const c = $('#conn'); c.textContent = 'Online'; c.className = 'conn ok';
})();
