/* Arquivos do Drive: painel do andamento do inventário das pastas antigas (lê só 2 documentos: config/inventario_estado e config/roleta_imp;
   atualiza sozinho quando uma rodada grava). Sem nomes de pessoas nem de arquivos: só contagens. */
'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const n0 = v => (+v || 0).toLocaleString('pt-BR');
const quando = iso => { if (!iso) return '—'; const d = new Date(iso); return isNaN(d) ? '—' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
let INV = null, ROL = null;

const VIA = { pdf: ['Texto do PDF', '#2a78d6'], ocr: ['OCR (imagem ou PDF escaneado)', '#6250d6'], texto: ['Documento Google', '#4fa3e0'], planilha: ['Planilha Google', '#4fa3e0'],
  docx: ['Word', '#4fa3e0'], xlsx: ['Excel', '#4fa3e0'], 'so-nome': ['Só pelo nome (vídeo, zip…)', '#9aa3b2'], grande: ['Grande demais (> 30 MB)', '#c98a00'], erro: ['Não abriu', '#b3261e'] };
const DEST = { pessoa: ['Funcionário ativo', '#1f7a45'], morto: ['Ex-funcionário (arquivo morto)', '#5b6474'], morto_semcad: ['Ex-funcionário sem cadastro', '#9aa3b2'], sem_id: ['Não identificado', '#c98a00'] };
const SIT = { pode_excluir: ['Copiado e conferido: pode excluir a origem', '#1f7a45'], aguarda_copia: ['Identificado, aguardando a cópia', '#2a78d6'],
  conferir_manual: ['Identificado, conferir a cópia à mão (sem md5)', '#6250d6'], guardar: ['Guardar (decisão)', '#4fa3e0'], duplicado: ['Duplicado (sai quando o original for copiado)', '#9aa3b2'], decidir: ['Decidir o que fazer (sem dono)', '#c98a00'] };

function barra(obj, rot) {
  const tot = Object.values(obj || {}).reduce((a, b) => a + b, 0); if (!tot) return '<p class="cs">Ainda sem dados (aparece depois da próxima rodada).</p>';
  const it = Object.entries(obj).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ k, v, t: (rot[k] || [k])[0], c: (rot[k] || [0, '#9aa3b2'])[1] }));
  return `<div class="bar">${it.map(x => `<i style="width:${(x.v / tot * 100).toFixed(2)}%;background:${x.c}" title="${esc(x.t)}: ${n0(x.v)}"></i>`).join('')}</div>
    <div class="leg">${it.map(x => `<span style="--c:${x.c}">${esc(x.t)}: <b>${n0(x.v)}</b> (${Math.round(x.v / tot * 100)}%)</span>`).join('')}</div>`;
}

/* estimativas a partir do histórico das rodadas (config/inventario_estado.hist) */
const durTxt = min => { min = Math.max(0, Math.round(min)); if (min < 60) return min + ' min'; const h = min / 60; return h < 48 ? (Math.round(h * 10) / 10).toLocaleString('pt-BR') + ' h' : Math.round(h / 24 * 10) / 10 + ' dias'; };
const quandoMin = min => quando(new Date(Date.now() + min * 6e4).toISOString());
function estLeitura(e) {
  if (e.completo) return { ok: true, txt: 'Leitura concluída.' };
  const H = (e.hist || []).filter(h => h.novos > 0 && h.min > 0); const u = (e.hist || []).slice(-1)[0];
  if (!H.length || !u) return { txt: 'Sem base ainda: a estimativa aparece depois da primeira rodada completa com o registro novo.' };
  const ritmo = H.reduce((a, h) => a + h.novos, 0) / H.reduce((a, h) => a + h.min, 0); // arquivos novos por minuto
  const porPasta = u.pastasVistas ? u.vistos / u.pastasVistas : 0; const falta = Math.round((u.pastasPendentes || 0) * porPasta);
  if (!falta) return { txt: 'Faltam ' + n0(u.pastasPendentes) + ' pastas; ainda sem como estimar o tamanho delas.' };
  const min = falta / ritmo;
  return { txt: `Faltam cerca de <b>${n0(falta)}</b> arquivos (${n0(u.pastasPendentes)} pastas, média de ${Math.round(porPasta)} arquivos por pasta). Ritmo: ${n0(Math.round(ritmo * 60))} arquivos/h. Tempo estimado: <b>${durTxt(min)}</b> → termina por volta de <b>${quandoMin(min)}</b>. As rodadas continuam sozinhas até terminar.` };
}
function estCopia(e, sit) {
  const aguarda = sit.aguarda_copia || 0; if (!aguarda) return { txt: (sit.pode_excluir ? 'Todas as cópias identificadas estão conferidas.' : 'Nada aguardando cópia.') };
  const H = (e.hist || []).filter(h => h.pode != null); if (H.length < 2) return { txt: `<b>${n0(aguarda)}</b> arquivos aguardando cópia. A estimativa aparece depois de duas rodadas.` };
  const a = H[0], b = H[H.length - 1]; const horas = (Date.parse(b.em) - Date.parse(a.em)) / 36e5; const ganho = b.pode - a.pode;
  if (horas <= 0 || ganho <= 0) return { txt: `<b>${n0(aguarda)}</b> arquivos aguardando cópia e a cópia não andou entre as rodadas. Ela é feita pelo script do Google (inventario.gs): falta colar e ligar no Apps Script.` };
  const ritmo = ganho / horas; const min = aguarda / ritmo * 60;
  return { txt: `<b>${n0(aguarda)}</b> arquivos aguardando cópia. Ritmo: ${n0(Math.round(ritmo))} cópias conferidas/h. Tempo estimado: <b>${durTxt(min)}</b> → por volta de <b>${quandoMin(min)}</b>.` };
}

function render() {
  const e = INV || {}; const c = e.cont || {}; const L = e.lista || {}; const sit = L.sit || {};
  const total = L.arquivos || c.arquivos || 0; const pode = sit.pode_excluir || 0;
  const pct = total ? Math.round(pode / total * 100) : 0;
  const r = ROL || {}; const rc = r.cont || {};
  $('#body').innerHTML = `
    <div class="cardx"><h3>${e.completo ? 'Varredura completa' : 'Varredura em andamento'}</h3>
      <p class="cs" style="margin:0">Última rodada: <b>${quando(e.ultima)}</b> · pastas que faltam: <b>${n0(e.pastasPendentes)}</b>${e.completo ? '' : ' (continua na próxima rodada)'}</p></div>
    <div class="cardx"><h3>Previsão de término</h3>
      <p style="margin:4px 0"><b>Leitura:</b> ${estLeitura(e).txt}</p>
      <p style="margin:4px 0"><b>Cópia:</b> ${estCopia(e, sit).txt}</p>
      <p class="cs" style="margin:6px 0 0">Estimativa pelo ritmo das últimas rodadas; muda conforme o tamanho das pastas que faltam (vídeos e PDFs escaneados demoram mais).</p></div>
    <div class="kp">
      <div><b>${n0(total)}</b><span>arquivos no registro</span></div>
      <div><b>${n0(c.novos)}</b><span>lidos na última rodada</span></div>
      <div><b>${n0((L.via || {}).ocr || c.ocr)}</b><span>passaram por OCR</span></div>
      <div><b>${n0(total - ((L.destino || {}).sem_id || 0))}</b><span>com dono identificado</span></div>
      <div><b>${n0(pode)}</b><span>prontos para excluir a origem (${pct}%)</span></div>
      <div><b>${n0(e.destinoArquivos)}</b><span>arquivos já no DOCUMENTAÇÃO PORTAL</span></div>
      <div><b>${n0(L.dup)}</b><span>duplicados (${((+L.dupBytes || 0) / 1073741824).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} GB a liberar)</span></div>
    </div>
    <div class="cardx"><h3>1. Leitura — como cada arquivo foi lido</h3>${barra(L.via, VIA)}</div>
    <div class="cardx"><h3>2. Identificação — de quem é</h3>${barra(L.destino, DEST)}</div>
    <div class="cardx"><h3>Tipos de documento</h3>${(() => { const T = Object.entries(L.tipo || {}).sort((a, b) => b[1] - a[1]); return T.length ? `<div class="leg">${T.map(([k, v]) => `<span style="--c:${/ROLETA|PONTO|MEDICAO|LISTA FUNC/.test(k) ? '#eb6834' : '#2a78d6'}">${esc(k)}: <b>${n0(v)}</b></span>`).join('')}</div><p class="cs" style="margin:6px 0 0">Em laranja: arquivos de medição, ponto e roleta (vão para a Medição do portal).</p>` : '<p class="cs">Aparece depois da próxima rodada.</p>'; })()}</div>
    <div class="cardx"><h3>3. Situação — o que falta para excluir as pastas antigas</h3>${barra(sit, SIT)}
      <p class="cs" style="margin:8px 0 0">"Pode excluir" só aparece quando existe no DOCUMENTAÇÃO PORTAL um arquivo com o mesmo conteúdo (mesma impressão digital md5). Nada é apagado sem o seu OK.</p></div>
    <div class="cardx"><h3>Roletas da ArcelorMittal (pasta ROLETA - ARCELOR → Medição)</h3>
      ${r.ultima ? `<p class="cs" style="margin:0">Última leitura: <b>${quando(r.ultima)}</b> · ${n0(rc.arquivos)} arquivos na pasta · ${n0(Object.keys(r.feitos || {}).length)} já importados · ${n0(rc.comDesconto)} dias com saída acima da tolerância na última leitura${rc.erros ? ` · <b style="color:var(--bad)">${n0(rc.erros)} não abriram</b>` : ''}${rc.semCabecalho ? ` · ${n0(rc.semCabecalho)} sem as colunas da roleta` : ''}</p>` : '<p class="cs" style="margin:0">Ainda não rodou.</p>'}</div>
    <p class="cs">Esta página se atualiza sozinha. Ela mostra só contagens; o registro de cada arquivo fica no sistema.</p>`;
}

(async () => {
  const db = await claude.use('db'); const F = window.__FB || {};
  if (!['admin', 'gerente', 'gestao'].includes(F.papelGeral)) { $('#body').innerHTML = '<div class="cardx">Só a gerência vê este painel.</div>'; return; }
  const c = $('#conn'); c.textContent = 'Online'; c.className = 'conn ok';
  db.doc('config/inventario_estado').onSnapshot(d => { INV = d.exists ? d.data() : {}; render(); }, () => { $('#body').innerHTML = '<div class="cardx">Sem permissão para ler o andamento.</div>'; });
  db.doc('config/roleta_imp').onSnapshot(d => { ROL = d.exists ? d.data() : {}; render(); }, () => {});
  render();
})();
