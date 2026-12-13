/* Página do QR dos formulários: /doc/?cod=FOR-SST-105&rev=000[&f=1]
   Exige login (mesmo acesso do módulo Documentação), abre sempre a revisão vigente do código,
   avisa quando a folha impressa é de revisão obsoleta e mostra revisões antigas só para quem edita a Documentação. */
"use strict";
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = v => v == null ? '' : String(v);
const z2 = n => String(n).padStart(2, '0');
const fmtD = s => { s = str(s).slice(0, 10); const p = s.split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : '—'; };
const fmtTam = b => b > 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const revTxt = n => 'Rev. ' + z2(+n || 0);
let tt; const toast = (t, k) => { const e = $('#toast'); e.textContent = t; e.className = 'show ' + (k || ''); clearTimeout(tt); tt = setTimeout(() => e.className = '', 3200); };

const Q = new URLSearchParams(location.search);
const COD = str(Q.get('cod')).trim().toUpperCase();
const REVQ = str(Q.get('rev')).trim(), REV = /^\d{1,3}$/.test(REVQ) ? +REVQ : null;
const FOLHA = str(Q.get('f')).replace(/\D/g, '').slice(0, 2);
let db = null, EDITA = false, DOC = null;

const corpo = h => { $('#body').innerHTML = h; };
const aviso = (k, t, txt) => `<div class="aviso ${k}"><b>${t}</b>${txt || ''}</div>`;

/* arquivo guardado em partes (docfiles/{id}/p/{n}) → Blob */
async function lerArquivo(arq) {
  const m = await db.doc('docfiles/' + arq.id).get(); if (!m.exists) throw new Error('arquivo não encontrado');
  let b64 = ''; for (let i = 0; i < (m.data().partes || 1); i++) { const p = await db.doc(`docfiles/${arq.id}/p/${i}`).get(); if (!p.exists) throw new Error('arquivo incompleto'); b64 += p.data().d; }
  const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Blob([u8], { type: arq.tipo || 'application/pdf' });
}
/* abrir (para imprimir) ou baixar; a janela é aberta antes da leitura para o celular não bloquear */
async function pegar(arq, baixar, btn) {
  if (!arq || !arq.id) return toast('Sem arquivo anexado.', 'bad');
  const w = baixar ? null : window.open('', '_blank'); const t0 = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Carregando…'; }
  try {
    const url = URL.createObjectURL(await lerArquivo(arq));
    if (w) w.location.href = url;
    else { const a = document.createElement('a'); a.href = url; a.download = arq.nome || (COD + '.pdf'); if (!baixar) a.target = '_blank'; document.body.appendChild(a); a.click(); a.remove(); }
    setTimeout(() => URL.revokeObjectURL(url), 120000);
  } catch (e) {
    if (w) w.close(); console.warn(e);
    toast(e && e.code === 'invalid_argument' ? 'Sem permissão para este arquivo.' : 'Não foi possível abrir o arquivo. Verifique a conexão.', 'bad');
  } finally { if (btn) { btn.disabled = false; btn.textContent = t0; } }
}

function render() {
  const d = DOC;
  if (!COD) return corpo(aviso('warn', 'Link incompleto', 'Falta o código do documento no endereço (…/doc/?cod=FOR-SST-105&rev=000).'));
  if (!d) return corpo(aviso('warn', `${esc(COD)} não encontrado`, 'Este código não está cadastrado na Documentação do portal, ou não está liberado para o seu usuário. Fale com a Segurança do Trabalho.'));
  const folha = REV != null ? `Folha impressa: <b style="display:inline;font-size:inherit">${revTxt(REV)}</b>${FOLHA ? ' · folha ' + esc(FOLHA) : ''}` : '';
  let topo = '';
  if (d.status === 'obsoleto') topo = aviso('bad', 'Documento obsoleto: não use esta folha', `${esc(d.codigo)} foi cancelado na Documentação e não tem revisão vigente. Fale com a Segurança do Trabalho.`);
  else if (d.rev == null) topo = aviso('warn', 'Documento ainda não aprovado', `${esc(d.codigo)} está cadastrado, mas ainda não tem revisão aprovada no portal.`);
  else if (REV == null) topo = aviso('ok', 'Revisão vigente', `A revisão vigente é a ${revTxt(d.rev)} de ${fmtD(d.dataRev)}.`);
  else if (REV < +d.rev) topo = aviso('bad', 'Folha obsoleta: não use', `Esta folha é da ${revTxt(REV)}, que está obsoleta. A revisão vigente é a <b style="display:inline;font-size:inherit">${revTxt(d.rev)} de ${fmtD(d.dataRev)}</b>. Imprima a vigente abaixo e descarte esta folha.`);
  else if (REV === +d.rev) topo = aviso('ok', 'Folha vigente', `Esta folha está na revisão vigente (${revTxt(d.rev)} de ${fmtD(d.dataRev)}).`);
  else topo = aviso('warn', 'Revisão ainda não aprovada no portal', `Esta folha diz ${revTxt(REV)}, mas a vigente no portal é a ${revTxt(d.rev)} de ${fmtD(d.dataRev)}${d.pend && +d.pend.rev === REV ? ` (a ${revTxt(REV)} está aguardando aprovação)` : ''}. Confirme com a Segurança do Trabalho antes de usar.`);
  const a = d.status !== 'obsoleto' && d.rev != null ? (d.arquivo || {}) : {};
  const H = (d.hist || []).slice().sort((x, y) => (+y.rev || 0) - (+x.rev || 0)).filter(h => h.arquivo && h.arquivo.id && h.arquivo.id !== a.id);
  corpo(`${topo}
    <div class="card"><div class="dcod">${esc(d.codigo)}</div><h2 style="margin:2px 0 8px">${esc(d.titulo)}</h2>
      <div class="meta"><div><b>Revisão vigente</b>${d.rev == null || d.status === 'obsoleto' ? '—' : revTxt(d.rev) + ' de ' + fmtD(d.dataRev)}</div><div><b>Aprovado por</b>${esc(d.aprovador || '—')}${d.aprovadoEm ? ' em ' + fmtD(d.aprovadoEm) : ''}</div>
        <div><b>Elaborado por</b>${esc(d.elaborador || '—')}</div>${d.verificador ? `<div><b>Verificado por</b>${esc(d.verificador)}</div>` : ''}</div>
      ${folha ? `<p class="note" style="margin:6px 0 0">${folha}</p>` : ''}
      ${a.id ? `<div class="hrow" style="margin-top:8px"><div class="ext pdf">PDF</div><div class="main"><b>${esc(a.nome)}</b><div class="note">${fmtTam(a.tam || 0)} · ${revTxt(d.rev)} (vigente)</div></div></div>
        <div class="actions"><button class="btn primary" id="abrir">Abrir para imprimir</button><button class="btn ghost" id="baixar">Baixar</button></div>` : ''}</div>
    ${EDITA ? `<div class="card"><p class="ct">Revisões anteriores</p><p class="cs">Só quem cuida da Documentação vê esta parte.</p>
      ${H.map((h, i) => `<div class="hrow"><div class="main"><b>${revTxt(h.rev)}</b> · ${fmtD(h.data)}${h.obsoletaEm ? ' <span class="badge b-bad">obsoleta</span>' : ''}<div class="note">${esc(h.motivo || '')}</div></div><button class="btn sm ghost" data-h="${i}">Abrir</button></div>`).join('') || '<p class="note">Nenhuma revisão anterior.</p>'}
      <div class="actions"><a class="btn ghost" href="../documentos/" style="text-align:center;text-decoration:none">Abrir a Documentação</a></div></div>` : ''}`);
  if ($('#abrir')) $('#abrir').onclick = e => pegar(a, false, e.target);
  if ($('#baixar')) $('#baixar').onclick = e => pegar(a, true, e.target);
  $$('[data-h]').forEach(b => b.onclick = () => pegar(H[+b.dataset.h].arquivo, false, b));
}

(async () => {
  db = await claude.use('db'); /* só chega aqui com login e acesso ao módulo Documentação (fb.js mostra a tela de login / sem acesso) */
  const F = window.__FB || {}; EDITA = ['admin', 'gestao', 'editor'].includes(F.papel);
  const c = $('#conn'); c.textContent = 'Online'; c.className = 'conn ok';
  document.title = (COD || 'Documento') + ' · PREVINE';
  db.doc('config/empresa').get().then(s => { const e = s.exists ? s.data() : {}; if (/^data:image\/(png|jpeg);base64,/.test(str(e.logo))) { const l = $('header .logo'); l.classList.add('img'); l.innerHTML = `<img src="${e.logo}" alt="Logo">`; } }).catch(() => {});
  if (!COD) return render();
  try {
    let q = db.collection('docs').where('codigo', '==', COD); if (!EDITA) q = q.where('restrito', '==', false);
    const s = await q.get(); const L = s.docs.map(x => Object.assign({}, x.data(), { id: x.id }));
    DOC = L.find(x => x.status !== 'obsoleto') || L[0] || null;
  } catch (e) { console.warn(e); return corpo(aviso('warn', 'Não foi possível ler o documento', 'Verifique a internet e tente de novo.')); }
  render();
})();
