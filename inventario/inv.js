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
  conferir_manual: ['Identificado, conferir a cópia à mão (sem md5)', '#6250d6'], guardar: ['Guardar (decisão)', '#4fa3e0'], decidir: ['Decidir o que fazer (sem dono)', '#c98a00'] };

function barra(obj, rot) {
  const tot = Object.values(obj || {}).reduce((a, b) => a + b, 0); if (!tot) return '<p class="cs">Ainda sem dados (aparece depois da próxima rodada).</p>';
  const it = Object.entries(obj).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ k, v, t: (rot[k] || [k])[0], c: (rot[k] || [0, '#9aa3b2'])[1] }));
  return `<div class="bar">${it.map(x => `<i style="width:${(x.v / tot * 100).toFixed(2)}%;background:${x.c}" title="${esc(x.t)}: ${n0(x.v)}"></i>`).join('')}</div>
    <div class="leg">${it.map(x => `<span style="--c:${x.c}">${esc(x.t)}: <b>${n0(x.v)}</b> (${Math.round(x.v / tot * 100)}%)</span>`).join('')}</div>`;
}

function render() {
  const e = INV || {}; const c = e.cont || {}; const L = e.lista || {}; const sit = L.sit || {};
  const total = L.arquivos || c.arquivos || 0; const pode = sit.pode_excluir || 0;
  const pct = total ? Math.round(pode / total * 100) : 0;
  const r = ROL || {}; const rc = r.cont || {};
  $('#body').innerHTML = `
    <div class="cardx"><h3>${e.completo ? 'Varredura completa' : 'Varredura em andamento'}</h3>
      <p class="cs" style="margin:0">Última rodada: <b>${quando(e.ultima)}</b> · pastas que faltam: <b>${n0(e.pastasPendentes)}</b>${e.completo ? '' : ' (continua na próxima rodada)'}</p></div>
    <div class="kp">
      <div><b>${n0(total)}</b><span>arquivos no registro</span></div>
      <div><b>${n0(c.novos)}</b><span>lidos na última rodada</span></div>
      <div><b>${n0((L.via || {}).ocr || c.ocr)}</b><span>passaram por OCR</span></div>
      <div><b>${n0(total - ((L.destino || {}).sem_id || 0))}</b><span>com dono identificado</span></div>
      <div><b>${n0(pode)}</b><span>prontos para excluir a origem (${pct}%)</span></div>
      <div><b>${n0(e.destinoArquivos)}</b><span>arquivos já no DOCUMENTAÇÃO PORTAL</span></div>
    </div>
    <div class="cardx"><h3>1. Leitura — como cada arquivo foi lido</h3>${barra(L.via, VIA)}</div>
    <div class="cardx"><h3>2. Identificação — de quem é</h3>${barra(L.destino, DEST)}</div>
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
