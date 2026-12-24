// O que o portal tem para mandar ao Drive. Cada item: { chave, modulo, versao, nome, mime, classe, tipo, fid, pes, destino, excluido, ler() }
// destino: { area:'pessoa', classe } | { area:'documentacao'|'padroes'|'propostas'|'contracheques', sub }
import { tipoPeloNome, maisRestrita } from '../../pasta/nucleo.mjs';
const SLOT = { foto: 'Foto 3x4', rg: 'RG', cpf: 'CPF', cnh: 'CNH', ctps: 'Carteira de trabalho', pis: 'PIS-NIS', titulo: 'Título de eleitor', reservista: 'Reservista', residencia: 'Comprovante de residência', escolaridade: 'Escolaridade',
  certidao: 'Certidão de nascimento ou casamento', filhos: 'Filhos', cursos: 'Certificados de cursos', registro: 'Registro profissional', cnpj: 'Cartão CNPJ', contrato: 'Contrato social ou MEI' };
const SLOT_CLASSE = { ctps: 'sal', cursos: 'sst', contrato: 'rh' };
export const limpo = s => String(s ?? '').replace(/[\\/:*?"<>|\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150);
export const ext = (mime, nome) => { const m = /\.[a-z0-9]{2,5}$/i.exec(String(nome || '')); return m ? m[0].toLowerCase() : ({ 'application/pdf': '.pdf', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' })[mime] || ''; };
export async function juntar(db, base, n, campo = 'd') {
  let b64 = ''; for (let i = 0; i < (Number(n) || 1); i++) { const s = await db.doc(base + i).get(); if (!s.exists || s.data()[campo] == null) return null; b64 += s.data()[campo]; }
  return Buffer.from(b64, 'base64');
}
const todos = async (db, c) => (await db.collection(c).get()).docs.map(d => ({ ...d.data(), id: d.id }));

export async function coletar(db, { pdfTexto } = {}) {
  const L = []; const add = o => L.push({ mime: 'application/pdf', versao: '1', ...o });
  // 1. pasta do funcionário (documentos anexados no portal)
  for (const p of await todos(db, 'pdocs')) if (p.arq && p.arq.id) add({ chave: 'pdocs:' + p.id, modulo: 'pdocs', versao: String(p.ver || 1), nome: limpo(p.nome) + (/\.[a-z0-9]{2,5}$/i.test(p.nome || '') ? '' : ext(p.arq.tipo, p.arq.nome)), mime: p.arq.tipo, classe: p.classe, tipo: p.tipo, fid: p.funcionarioId, md5: p.arq.md5 || '',
    destino: { area: 'pessoa', classe: p.classe }, excluido: !!p.excluido, ler: () => juntar(db, `pdocfiles/${p.arq.id}/p/`, p.arq.partes) });
  // 2. admissão
  for (const a of await todos(db, 'admissoes')) {
    const pes = { fid: a.funcionarioId || '', adm: a.id, nome: a.nome, cpf: a.cpf }, cand = a.cand || {}, ass = cand.assin || {};
    const pessoa = (chave, nome, classe, ler, o) => add({ chave: `adm:${a.id}:${chave}`, modulo: 'admissao', nome: limpo(nome), classe, fid: pes.fid, pes, destino: { area: 'pessoa', classe }, ler, ...o });
    for (const [slot, arqs] of Object.entries(cand.docs || {})) (arqs || []).forEach((q, i) => pessoa(slot + ':' + q.v, (SLOT[slot] || slot) + (arqs.length > 1 ? ' ' + (i + 1) : '') + ext(q.tipo, q.nome), SLOT_CLASSE[slot] || 'rh', () => juntar(db, `admissoes/${a.id}/p/${slot}_${q.v}_`, q.partes), { mime: q.tipo }));
    (((a.etapas || {}).aso || {}).arq || []).forEach((q, i, A) => pessoa('aso:' + q.v, 'ASO admissional' + (A.length > 1 ? ' ' + (i + 1) : '') + ext(q.tipo, q.nome), 'sst', () => juntar(db, `admissoes/${a.id}/p/aso_${q.v}_`, q.partes), { mime: q.tipo }));
    if (pdfTexto) for (const id of ['lgpd', 'carta']) { const t = (a.textos || {})[id], s = ass[id]; if (!t || !s || s.hash !== t.hash) continue; const tit = id === 'carta' ? 'Carta-convite' : 'Termo LGPD';
      pessoa(`txt:${id}:${t.hash}`, tit + ' (assinado).pdf', id === 'carta' ? 'sal' : 'rh', async () => { const d = await db.doc(`admissoes/${a.id}/d/${id}`).get(); return d.exists && d.data().texto ? pdfTexto(tit, d.data().texto, a, s) : null; }); }
    const daContab = (a.contabDocs || {}).arq || {}, assinar = a.assinar || {};
    for (const [id, q] of [...Object.entries(assinar), ...Object.entries(daContab).filter(([i]) => !assinar[i])]) {
      const tit = id === 'osepi' ? 'OS de segurança e termo de EPI' : String(q.titulo || q.nome || 'Documento'), t = tipoPeloNome(tit);
      const classe = /^ct/.test(id) ? 'sal' : id === 'osepi' || id === 'fichaepi' ? 'sst' : t ? t.classe : 'sal';
      pessoa(`ass:${id}:${q.v}`, tit + '.pdf', classe, () => juntar(db, `admissoes/${a.id}/d/${id}_${q.v}_`, q.partes));
      const s = ass[id]; if (pdfTexto && s && s.hash === q.hash) pessoa(`ass:${id}:${q.v}:reg`, tit + ' - registro de assinatura.pdf', classe, () => pdfTexto('Registro de assinatura eletrônica', 'Documento: ' + tit, a, s));
    }
  }
  // 3. Documentação controlada (todas as revisões aprovadas). Restrito só vai se houver pasta restrita configurada.
  for (const d of await todos(db, 'docs')) { const H = (d.hist || []).filter(h => h.arquivo && h.arquivo.id); if (d.arquivo && d.arquivo.id && !H.some(h => h.arquivo.id === d.arquivo.id)) H.push({ rev: d.rev, arquivo: d.arquivo });
    for (const h of H) add({ chave: 'docs:' + h.arquivo.id, modulo: 'docs', nome: limpo(`${d.codigo || ''} - ${d.titulo || h.arquivo.nome} - Rev${String(h.rev ?? 0).padStart(3, '0')}`.replace(/^ - /, '')) + ext(h.arquivo.tipo, h.arquivo.nome), mime: h.arquivo.tipo, classe: 'doc', destino: { area: d.restrito ? 'documentacaoRestrita' : 'documentacao', sub: limpo(d.tipo || 'Outros') },
      ler: async () => { const m = await db.doc('docfiles/' + h.arquivo.id).get(); return m.exists && m.data().completo !== false ? juntar(db, `docfiles/${h.arquivo.id}/p/`, m.data().partes) : null; } }); }
  // 4. padrões do EAD, por área
  const areas = Object.fromEntries((await todos(db, 'areas')).map(a => [a.id, a.nome]));
  const doArq = id => async () => { const m = await db.doc('arquivos/' + id).get(); return m.exists ? juntar(db, `arquivos/${id}/p/`, m.data().partes) : null; };
  for (const p of await todos(db, 'padroes')) for (const h of [{ rev: p.rev, arquivoId: p.arquivoId }, ...(p.hist || [])]) if (h.arquivoId) add({ chave: 'arq:' + h.arquivoId, modulo: 'padroes', nome: limpo(`${p.codigo || ''} - ${p.titulo || 'Padrão'} - Rev${String(h.rev ?? '00').padStart(3, '0')}`.replace(/^ - /, '')) + '.pdf', classe: 'doc', destino: { area: 'padroes', sub: limpo(areas[p.areaId] || 'Geral') }, ler: doArq(h.arquivoId) });
  // 5. certificados anexados em Treinamentos
  for (const c of ['trein_ext', 'treinamentos']) for (const x of await todos(db, c)) if (x.arquivoId && x.funcionarioId) add({ chave: 'arq:' + x.arquivoId + ':' + x.funcionarioId, modulo: 'treinamentos', nome: limpo(`${x.tipoNome || x.tipo || x.curso || 'Certificado'}${x.termino || x.data ? ' - ' + String(x.termino || x.data).split('-').reverse().join('.') : ''}`) + ext(x.arquivoTipo || 'application/pdf', x.arquivoNome), classe: 'sst', fid: x.funcionarioId, destino: { area: 'pessoa', classe: 'sst' }, ler: doArq(x.arquivoId) });
  // 6. propostas (anexos) e contracheques importados
  const props = Object.fromEntries((await todos(db, 'propostas')).map(p => [p.id, p.codigo || p.numero || p.id]));
  for (const x of await todos(db, 'prop_arq')) add({ chave: 'prop:' + x.id, modulo: 'propostas', nome: limpo(x.nome), mime: x.tipo, classe: 'prop', destino: { area: 'propostas', sub: limpo(props[x.propostaId] || 'Sem proposta') }, ler: () => juntar(db, `prop_arq/${x.id}/p/`, x.partes) });
  for (const x of await todos(db, 'cc_arq')) add({ chave: 'cc:' + x.id, modulo: 'contracheques', nome: limpo(x.nome), classe: 'sal', destino: { area: 'contracheques', sub: '' }, ler: () => juntar(db, `cc_arq/${x.id}/p/`, x.partes) });
  return L;
}
export { maisRestrita };
