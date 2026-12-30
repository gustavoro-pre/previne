/* Papéis do apadrinhamento para baixar, imprimir e assinar. Os formulários são da ArcelorMittal: NÃO vão para este repositório (público).
   Ficam em arquivos/{id} (atrás do login), enviados em Apadrinhamento › Ajustes, e apadrinhamento/_cfg.modelos = { <id>: { arq, nome, em, por } } diz qual vale.
   O PDF traz campos com nome (nome, pn, funcao, empresa, area, setor, unidade, admissao, data, padrinho, padrinhoPn, padrinhoExc, gestor, gestorContrato;
   repetido = nome__2; mot_<motivo> = parênteses do motivo, que saem com X). preencher() escreve os dados nesses campos; PDF sem campos sai em branco.
   selo = { qrcode, texto(página) }: código QR em dois cantos de cada folha, só com o id do registro (leitura.js lê na volta). Sem nome nem matrícula no código. */
(function (raiz) {
  'use strict';
  const MODELOS = [
    { id: 'termo', nome: 'Termo de compromisso', ref: 'Anexo B da PPA.SST.056', troca: 'O arquivo atual é o do PO 0058: trocar pelo anexo B' },
    { id: 'checklist', nome: 'Checklist de orientação', ref: 'Anexo 2 do PO 0058', troca: 'A PPA pede um checklist da unidade para 30, 90, 120 e 365 dias' },
    { id: 'carteirinha', nome: 'Carteirinha do padrinho', ref: 'Anexo 3 do PO 0058; a PPA não pede' },
    { id: 'avaliacao', nome: 'Avaliação do afilhado', ref: 'Anexo 4 do PO 0058', troca: 'A PPA pede um checklist da unidade para 30, 90, 120 e 365 dias' },
    { id: 'percepcao', nome: 'Prova de percepção de risco', ref: 'Rev. 02; a PPA pede no fim do programa' }];
  const modelo = id => MODELOS.find(m => m.id === id);
  const str = v => v == null ? '' : String(v);
  const semAcento = s => str(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  /* de qual formulário é este PDF: pela marca gravada nele; sem marca, pelo nome do arquivo */
  function qual(marcas, arquivo) {
    const p = str(marcas).split(/[\s,;]+/), i = p.indexOf('previne-apad'); if (i >= 0 && modelo(p[i + 1])) return p[i + 1];
    const n = semAcento(arquivo); return /percep/.test(n) ? 'percepcao' : /carteirinha/.test(n) ? 'carteirinha' : /termo/.test(n) ? 'termo' : /orienta/.test(n) ? 'checklist' : /avalia/.test(n) ? 'avaliacao' : '';
  }
  async function identifica(L, bytes, arquivo) { const d = await L.PDFDocument.load(bytes, { updateMetadata: false }); return qual(d.getKeywords(), arquivo); }
  /* modelo já feito pela PPA traz 'ppa056' nas palavras-chave do PDF; sem isso, a tela mostra que falta trocar */
  async function daPPA(L, bytes) { const d = await L.PDFDocument.load(bytes, { updateMetadata: false }); return str(d.getKeywords()).split(/[\s,;]+/).includes('ppa056'); }
  const limpo = s => str(s).normalize('NFC').replace(/[^\x20-\x7e\u00a0-\u00ff]/g, ' '); // a fonte padrão do PDF só tem letras latinas
  function carimba(L, d, selo) {
    const T = d.getPages(); T.forEach((p, i) => { const q = selo.qrcode(0, 'M'); q.addData(selo.texto(i + 1)); q.make(); const n = q.getModuleCount(), lado = 40, m = lado / n;
      for (const [X, Y] of [[p.getWidth() - 32 - lado, p.getHeight() - 11], [p.getWidth() - 32 - lado, 11 + lado]]) for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { if (!q.isDark(r, c)) continue; let k = c; while (k + 1 < n && q.isDark(r, k + 1)) k++; p.drawRectangle({ x: X + c * m, y: Y - (r + 1) * m, width: (k - c + 1) * m + .02, height: m + .02, color: L.rgb(0, 0, 0) }); c = k; } });
  }
  /* onde ficam os parênteses do motivo (campos mot_), em fração da largura da folha: usado por leitura.js para achar o X */
  async function caixas(L, bytes) { const d = await L.PDFDocument.load(bytes, { updateMetadata: false }), p = d.getPage(0), W = p.getWidth(), H = p.getHeight(), o = {}; if (!d.catalog.get(L.PDFName.of('AcroForm'))) return o;
    d.getForm().getFields().forEach(f => { if (!/^mot_/.test(f.getName())) return; const r = f.acroField.getWidgets()[0].getRectangle(); o[f.getName().slice(4)] = [r.x / W, (H - r.y - r.height) / W, (r.x + r.width) / W, (H - r.y) / W]; }); return o; }
  async function preencher(L, bytes, v, selo) {
    const d = await L.PDFDocument.load(bytes, { updateMetadata: false }), N = L.PDFName.of.bind(L.PDFName);
    if (!d.catalog.get(N('AcroForm'))) { if (!selo) return bytes; carimba(L, d, selo); return d.save(); }
    const ft = await d.embedFont(L.StandardFonts.Helvetica), neg = await d.embedFont(L.StandardFonts.HelveticaBold), pgs = d.getPages(), form = d.getForm();
    for (const f of form.getFields()) {
      const tx = limpo(v[f.getName().replace(/__\d+$/, '')]).trim(), varias = !!(f.isMultiline && f.isMultiline());
      for (const w of f.acroField.getWidgets()) {
        const p = pgs.find(q => q.ref === w.P()); if (!p || !tx) continue; const r = w.getRectangle(), lim = r.width - 4;
        if (/^mot_/.test(f.getName())) { p.drawText(tx, { x: r.x + r.width / 2 - neg.widthOfTextAtSize(tx, 10) / 2, y: r.y + r.height / 2 - 3.6, size: 10, font: neg }); continue; }
        let s = varias ? 7.5 : 9, L1 = [tx];
        if (varias && ft.widthOfTextAtSize(tx, s) > lim) { L1 = ['']; tx.split(' ').forEach(q => { const t = (L1[L1.length - 1] + ' ' + q).trim(); if (ft.widthOfTextAtSize(t, s) <= lim || !L1[L1.length - 1]) L1[L1.length - 1] = t; else L1.push(q); }); }
        while (s > 4 && L1.some(q => ft.widthOfTextAtSize(q, s) > lim)) s -= .25;
        while (s > 4 && L1.length * s * 1.15 > r.height + 1) s -= .25;
        const alto = L1.length * s * 1.15; L1.forEach((q, i) => p.drawText(q, { x: r.x + 2, y: r.y + (r.height + alto) / 2 - s * .95 - i * s * 1.15, size: s, font: ft }));
      }
    }
    pgs.forEach(p => p.node.delete(N('Annots'))); d.catalog.delete(N('AcroForm')); if (selo) carimba(L, d, selo);
    return d.save();
  }
  const API = { MODELOS, modelo, qual, identifica, daPPA, caixas, preencher };
  if (typeof module === 'object' && module.exports) module.exports = API; else raiz.APPAPEIS = API;
})(typeof self !== 'undefined' ? self : this);
