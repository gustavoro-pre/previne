/* Papéis do apadrinhamento para baixar, imprimir e assinar. Os formulários são da ArcelorMittal: NÃO vão para este repositório (público).
   Ficam em arquivos/{id} (atrás do login), enviados em Apadrinhamento › Ajustes, e apadrinhamento/_cfg.modelos = { <id>: { arq, nome, em, por } } diz qual vale.
   O PDF traz campos com nome (nome, pn, funcao, empresa, area, setor, unidade, admissao, data, padrinho, padrinhoPn, padrinhoExc, gestor, gestorContrato;
   repetido = nome__2). preencher() escreve os dados nesses campos; PDF sem campos sai em branco, como veio. */
(function (raiz) {
  'use strict';
  const MODELOS = [
    { id: 'termo', nome: 'Termo de compromisso', ref: 'Anexo 1 do PO 0058' },
    { id: 'checklist', nome: 'Checklist de orientação', ref: 'Anexo 2 do PO 0058' },
    { id: 'carteirinha', nome: 'Carteirinha do padrinho', ref: 'Anexo 3 do PO 0058' },
    { id: 'avaliacao', nome: 'Avaliação do afilhado', ref: 'Anexo 4 do PO 0058' },
    { id: 'percepcao', nome: 'Teste de percepção de risco', ref: 'Rev. 02; não é anexo do PO 0058' }];
  const modelo = id => MODELOS.find(m => m.id === id);
  const str = v => v == null ? '' : String(v);
  const semAcento = s => str(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  /* de qual formulário é este PDF: pela marca gravada nele; sem marca, pelo nome do arquivo */
  function qual(marcas, arquivo) {
    const p = str(marcas).split(/[\s,;]+/), i = p.indexOf('previne-apad'); if (i >= 0 && modelo(p[i + 1])) return p[i + 1];
    const n = semAcento(arquivo); return /percep/.test(n) ? 'percepcao' : /carteirinha/.test(n) ? 'carteirinha' : /termo/.test(n) ? 'termo' : /orienta/.test(n) ? 'checklist' : /avalia/.test(n) ? 'avaliacao' : '';
  }
  async function identifica(L, bytes, arquivo) { const d = await L.PDFDocument.load(bytes, { updateMetadata: false }); return qual(d.getKeywords(), arquivo); }
  const limpo = s => str(s).normalize('NFC').replace(/[^\x20-\x7e\u00a0-\u00ff]/g, ' '); // a fonte padrão do PDF só tem letras latinas
  async function preencher(L, bytes, v) {
    const d = await L.PDFDocument.load(bytes, { updateMetadata: false }), N = L.PDFName.of.bind(L.PDFName);
    if (!d.catalog.get(N('AcroForm'))) return bytes;
    const ft = await d.embedFont(L.StandardFonts.Helvetica), pgs = d.getPages(), form = d.getForm();
    for (const f of form.getFields()) {
      const tx = limpo(v[f.getName().replace(/__\d+$/, '')]).trim(), varias = !!(f.isMultiline && f.isMultiline());
      for (const w of f.acroField.getWidgets()) {
        const p = pgs.find(q => q.ref === w.P()); if (!p || !tx) continue; const r = w.getRectangle(), lim = r.width - 4;
        let s = varias ? 7.5 : 9, L1 = [tx];
        if (varias && ft.widthOfTextAtSize(tx, s) > lim) { L1 = ['']; tx.split(' ').forEach(q => { const t = (L1[L1.length - 1] + ' ' + q).trim(); if (ft.widthOfTextAtSize(t, s) <= lim || !L1[L1.length - 1]) L1[L1.length - 1] = t; else L1.push(q); }); }
        while (s > 4 && L1.some(q => ft.widthOfTextAtSize(q, s) > lim)) s -= .25;
        while (s > 4 && L1.length * s * 1.15 > r.height + 1) s -= .25;
        const alto = L1.length * s * 1.15; L1.forEach((q, i) => p.drawText(q, { x: r.x + 2, y: r.y + (r.height + alto) / 2 - s * .95 - i * s * 1.15, size: s, font: ft }));
      }
    }
    pgs.forEach(p => p.node.delete(N('Annots'))); d.catalog.delete(N('AcroForm'));
    return d.save();
  }
  const API = { MODELOS, modelo, qual, identifica, preencher };
  if (typeof module === 'object' && module.exports) module.exports = API; else raiz.APPAPEIS = API;
})(typeof self !== 'undefined' ? self : this);
