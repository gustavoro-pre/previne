/* Alocação › Importar OM: planilha mensal (mês, pessoa, OM, dias, tipo, obs) → lançamentos por dia em "alocacoes" (origem 'import').
   Importar de novo o mesmo mês substitui só as linhas importadas dessas pessoas nesse mês; lançamentos feitos à mão nunca são apagados. */
"use strict";
(function () {
  const I = { res: null, nome: '' };
  const diasDoMes = mes => { const [y, m] = mes.split('-').map(Number); return new Date(y, m, 0).getDate(); };
  const cel = c => c && typeof c === 'object' && !(c instanceof Date) ? (c.result !== undefined ? c.result : c.text !== undefined ? c.text : (c.richText ? c.richText.map(x => x.text).join('') : '')) : c;
  const mesDe = v => { if (v instanceof Date) return v.getFullYear() + '-' + z2(v.getMonth() + 1); const s = str(v).trim(); let m = /^(\d{4})-(\d{1,2})/.exec(s); if (m) return m[1] + '-' + z2(m[2]); m = /^(\d{1,2})\/(\d{4})$/.exec(s); return m ? m[2] + '-' + z2(m[1]) : ''; };
  function dias(txt, mes) {
    const n = diasDoMes(mes), t = norm(txt); if (!t || t === 'todos' || t === 'todo o mes' || t === 'mes todo') return { ok: Array.from({ length: n }, (_, i) => i + 1) };
    const set = new Set();
    for (const p of t.split(/[,;]+/).map(x => x.trim()).filter(Boolean)) {
      const m = /^(\d{1,2})(?:\s*(?:-|a|ate)\s*(\d{1,2}))?$/.exec(p); if (!m) return { erro: `dias "${p}" não entendido` };
      const a = +m[1], b = m[2] ? +m[2] : a; if (a < 1 || b > n || a > b) return { erro: `dias "${p}" fora do mês (1 a ${n})` };
      for (let d = a; d <= b; d++) set.add(d);
    }
    return { ok: [...set].sort((a, b) => a - b) };
  }
  async function ler(file) {
    const buf = await file.arrayBuffer();
    if (!window.ExcelJS) await new Promise((ok, err) => { const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js'; sc.onload = ok; sc.onerror = err; document.head.appendChild(sc); });
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf);
    const ws = wb.worksheets.find(w => /aloca/i.test(w.name)) || wb.worksheets[0]; const out = [];
    ws.eachRow({ includeEmpty: false }, (row, i) => { if (i > 1) out.push({ linha: i, v: row.values.slice(1).map(cel) }); });
    return out;
  }
  function analisar(L) {
    const ativosL = D.func.filter(f => f.ativo !== false);
    const porMat = new Map(), porNome = new Map();
    ativosL.forEach(f => { const m = str(f.matricula).trim(); if (m) porMat.set(m, f); const k = norm(f.nome); porNome.set(k, (porNome.get(k) || []).concat(f)); });
    const docs = [], erros = [], avisos = []; const usados = new Map(); let linhas = 0;
    for (const { linha, v } of L) {
      const [mesR, pes, omR, diasR, tipoR, obsR] = v; if (![mesR, pes, omR].some(x => str(x).trim())) continue;
      if (/^nome do funcion/i.test(str(pes))) continue; linhas++;
      const mes = mesDe(mesR); if (!mes) { erros.push([linha, 'mês inválido (use AAAA-MM)']); continue; }
      const p = str(pes).trim(); let f = porMat.get(p); if (!f) { const c = porNome.get(norm(p)) || []; if (c.length > 1) { erros.push([linha, 'nome repetido no cadastro, use a matrícula']); continue; } f = c[0]; }
      if (!f) { erros.push([linha, 'pessoa não encontrada no cadastro de ativos']); continue; }
      const omN = str(omR).replace(/\D/g, ''); if (!omN) { erros.push([linha, 'OM vazia']); continue; }
      const dd = dias(diasR, mes); if (dd.erro) { erros.push([linha, dd.erro]); continue; }
      const t = norm(tipoR); const tipo = TIPOS[t] ? t : 'fixa'; if (t && !TIPOS[t]) avisos.push([linha, `tipo "${tipoR}" desconhecido, usei "fixa"`]);
      const om = omByNum(omN); if (!om) avisos.push([linha, `OM ${omN} não está cadastrada em OMs (local e horário ficaram padrão)`]);
      for (const d of dd.ok) { const data = mes + '-' + z2(d); const k = f.id + '_' + data; usados.set(k, (usados.get(k) || 0) + 1);
        const fx = fixaEm(f.id, data);
        docs.push({ data, fid: f.id, nome: f.nome || '', matricula: str(f.matricula), areaId: f.areaId || '', omId: om ? om.id : '', omNumero: omN, semOm: false, local: om ? str(om.local) : '', inicio: om && om.inicio ? om.inicio : '07:00', fim: om && om.fim ? om.fim : '17:00', tipo, obs: str(obsR).trim(),
          fixaNumero: fx ? fx.numero : '', desloc: !fx || norm(fx.numero) !== norm(omN), origem: 'import', mesImp: mes }); }
    }
    const multi = [...usados.values()].filter(n => n > 1).length;
    if (multi) avisos.push(['—', `${multi} dia(s) de pessoas com mais de uma OM no mesmo dia`]);
    return { docs, erros, avisos, linhas, pessoas: new Set(docs.map(d => d.fid)).size, meses: [...new Set(docs.map(d => d.mesImp))].sort() };
  }
  const tabela = (tit, R, cor) => R.length ? `<h3 style="margin:12px 0 4px;color:${cor}">${tit} (${R.length})</h3><div style="max-height:200px;overflow:auto"><table class="tb" style="font-size:13px"><tbody>${R.slice(0, 60).map(r => `<tr><td style="padding:3px 8px;white-space:nowrap">linha ${esc(r[0])}</td><td style="padding:3px 8px">${esc(r[1])}</td></tr>`).join('')}${R.length > 60 ? `<tr><td colspan="2" style="padding:3px 8px">… e mais ${R.length - 60}</td></tr>` : ''}</tbody></table></div>` : '';
  function render() {
    const r = I.res;
    $('#body').innerHTML = `<h2>Importar OM por planilha</h2>
      <p class="note" style="margin-top:-8px">Uma linha por pessoa, OM e período do mês (mês, matrícula ou nome, OM, dias, tipo, observação). Importar o mesmo mês de novo substitui só o que foi importado dessas pessoas; lançamentos feitos à mão não são tocados.</p>
      ${PODE ? `<div class="card"><button class="btn primary" id="im-esc">Escolher planilha (.xlsx)</button><input type="file" id="im-file" accept=".xlsx" hidden> <span class="cs">${esc(I.nome)}</span></div>` : '<p class="cs">Só quem tem acesso de edição importa.</p>'}
      ${r ? `<div class="card" style="margin-top:12px"><div class="kpis k5">${kpiAbre(kpi('Linhas lidas', r.linhas), () => ['Linhas preenchidas da planilha.', [['Entram', 'viram dias a lançar', Math.max(0, r.linhas - new Set(r.erros.map(x => x[0])).size)], ['Com erro', 'não entram', new Set(r.erros.map(x => x[0])).size]]])}${kpiAbre(kpi('Pessoas', r.pessoas), () => ['Pessoas da planilha achadas no cadastro.', kpiAbre.g(r.docs, x => x.nome, () => 1, n => kpiAbre.s(n, 'dia', 'dias'))])}${kpiAbre(kpi('Dias a lançar', r.docs.length, 'ok'), () => ['Um lançamento por pessoa, dia e OM.', r.docs.map(x => [x.nome, 'OM ' + x.omNumero, x.data.split('-').reverse().join('/')])])}${kpiAbre(kpi('Erros', r.erros.length, r.erros.length ? 'warn' : ''), () => ['Linhas que não entram.', r.erros.map(x => ['Linha ' + x[0], x[1]])])}${kpiAbre(kpi('Avisos', r.avisos.length), () => ['Entram, mas vale conferir.', r.avisos.map(x => ['Linha ' + x[0], x[1]])])}</div>
        <p class="cs">Mês(es): ${r.meses.map(m => esc(m)).join(', ') || '—'}</p>${tabela('Erros (essas linhas não entram)', r.erros, '#b42318')}${tabela('Avisos', r.avisos, '#b54708')}
        ${r.docs.length ? `<button class="btn big primary" id="im-ok" style="margin-top:12px">Importar ${r.docs.length} lançamento(s)</button>` : ''}</div>` : ''}`;
    const e = $('#im-esc'); if (e) e.onclick = () => { const f = $('#im-file'); f.value = ''; f.click(); };
    const f = $('#im-file'); if (f) f.onchange = async () => { const a = f.files[0]; if (!a) return; I.nome = a.name; try { I.res = analisar(await ler(a)); } catch (x) { I.res = null; toast('Não consegui ler a planilha.', 'bad'); } render(); };
    const ok = $('#im-ok'); if (ok) ok.onclick = () => gravar(ok);
  }
  async function gravar(btn) {
    const r = I.res; if (!r || !PODE) return;
    if (r.erros.length && !confirm(`${r.erros.length} linha(s) com erro ficam de fora. Importar o restante?`)) return;
    btn.disabled = true; btn.textContent = 'Importando…';
    try {
      const agora = new Date().toISOString(), lote = 'I' + Date.now().toString(36); const fids = new Set(r.docs.map(d => d.fid)); let apag = 0;
      for (const mes of r.meses) {
        const q = await db.collection('alocacoes').where('data', '>=', mes + '-01').where('data', '<=', mes + '-31').get();
        const velhos = q.docs.filter(d => { const x = d.data(); return x.origem === 'import' && fids.has(x.fid); });
        for (let i = 0; i < velhos.length; i += 40) await Promise.all(velhos.slice(i, i + 40).map(d => { D.aloc.delete(d.id); return db.doc('alocacoes/' + d.id).delete(); })); apag += velhos.length;
      }
      const col = db.collection('alocacoes');
      for (let i = 0; i < r.docs.length; i += 40) await Promise.all(r.docs.slice(i, i + 40).map(x => { const ref = col.doc(); const doc = Object.assign({}, x, { lote, criadoPor: MEU, criadoEm: agora }); if (doc.data >= JANELA) D.aloc.set(ref.id, Object.assign({ id: ref.id }, doc)); return ref.set(doc); }));
      toast(`${r.docs.length} lançamento(s) importados${apag ? ` (${apag} anteriores substituídos)` : ''}.`, 'ok'); I.res = null; I.nome = '';
    } catch (e) { toast('Não foi possível importar: ' + ((e && e.message) || e), 'bad'); }
    render();
  }
  window.IMPOM = { render, _t: { analisar, dias } };
})();
