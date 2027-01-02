// Portal ⇄ Drive: as decisões da sincronização, sem rede (dá para testar com arquivos inventados: teste-nucleo.mjs).
// Princípios:
//  1. Nada é apagado de um lado porque sumiu do outro: vira item na fila e uma pessoa decide.
//  2. "Sumiu" só existe quando o Drive diz que o arquivo foi para a lixeira. Arquivo que não veio na leitura não conta.
//  3. Na dúvida (de quem é, o que é, quem mudou por último) o arquivo vai para a fila.
//  4. A classe só sobe sozinha (fica mais restrita). Para baixar, uma pessoa confirma.
//  5. O que o portal mandou leva uma marca (prevApp) e um vínculo; por isso não volta como arquivo novo.

/* ---------- classes: da mais restrita para a mais aberta ---------- */
export const CLASSES = ['sal', 'saude', 'rh', 'sst'];
export const CLASSE_NOME = { sal: 'Salário e contrato', saude: 'Atestados', rh: 'Pessoais e RH', sst: 'Segurança do Trabalho' };
export const maisRestrita = (...cs) => CLASSES[Math.min(...cs.filter(Boolean).map(c => { const i = CLASSES.indexOf(c); return i < 0 ? 0 : i; }))];
export const menosRestrita = (nova, atual) => CLASSES.indexOf(nova) > CLASSES.indexOf(atual);

export const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[_\-–—.,;()[\]]+/g, ' ').replace(/\s+/g, ' ').trim();

/* ---------- tipo do documento pelo nome do arquivo (a ordem importa: a primeira regra que bate vale) ---------- */
export const TIPOS = [
  // têm salário
  ['contracheque', 'Contracheque', 'sal', /\b(contra ?cheques?|holerites?|recibos? de (pagamento|salario)|folha de pagamento)\b/],
  ['rescisao', 'Rescisão', 'sal', /\b(rescis\w+|trct|homologacao|aviso previo)\b/],
  ['ferias', 'Férias', 'sal', /\bferias\b/],
  ['ficha_registro', 'Ficha de registro', 'sal', /\bficha (de |do )?(registro|empregado|cadastral)\b|\bregistro de empregado\b/],
  ['esocial', 'eSocial', 'sal', /\be ?social\b/],
  ['ctps', 'Carteira de trabalho', 'sal', /\b(ctps|carteira de trabalho)\b/],
  ['carta', 'Carta-convite', 'sal', /\bcarta (convite|proposta|oferta)\b/],
  ['salario', 'Salário ou reajuste', 'sal', /\b(salari\w+|reajuste|promocao|pro labore|adiantamento)\b/],
  // saúde ocupacional (segurança) vem antes de atestado
  ['aso', 'ASO', 'sst', /\baso\b|\batestado de saude ocupacional\b/],
  ['atestado', 'Atestado', 'saude', /\b(atestados?|afastamento|laudo medico|inss|licenca (medica|maternidade))\b/],
  // segurança
  ['epi', 'Ficha ou termo de EPI', 'sst', /\b(ficha|termo|entrega|recibo)( e termo)? (de |do )?epi\b|\bficha epi\b/],
  ['cautela', 'Cautela de ferramenta', 'sst', /\bcautela\b/], ['apadrinhamento', 'Papel de apadrinhamento', 'sst', /\b(apadrinhamento|padrinho)\b/],
  ['os_seg', 'OS de segurança', 'sst', /\bordem de servico\b|\bos (de )?seguranca\b|^os\b/],
  ['integracao', 'Integração', 'sst', /\bintegracao\b/],
  ['takecare', 'Take Care', 'sst', /\btake ?care\b/],
  ['safety', 'Safety', 'sst', /\bsafety\b/],
  ['crc', 'CRC', 'sst', /\bcrc\b/],
  ['nr', 'Certificado de NR', 'sst', /\bnr ?\d{1,2}\b/],
  ['cert', 'Outro certificado', 'sst', /\b(certificados?|diploma de curso)\b/],
  // contrato por último entre os de salário: "contrato" sozinho é tratado como contrato de trabalho
  ['contrato', 'Contrato de trabalho', 'sal', /\bcontratos?\b/],
  // pessoais e RH
  ['advertencia', 'Advertência ou suspensão', 'rh', /\b(advertencias?|suspensao)\b/],
  ['lgpd', 'Termo LGPD', 'rh', /\blgpd\b/],
  ['foto', 'Foto', 'rh', /\bfoto\b/], ['cnh', 'CNH', 'rh', /\bcnh\b|\bhabilitacao\b/], ['rg', 'RG', 'rh', /\b(rg|identidade)\b/], ['cpf', 'CPF', 'rh', /\bcpf\b/],
  ['pis', 'PIS', 'rh', /\bpis\b|\bnis\b/], ['titulo', 'Título de eleitor', 'rh', /\btitulo\b/], ['reservista', 'Reservista', 'rh', /\b(reservista|dispensa de incorporacao)\b/],
  ['residencia', 'Comprovante de residência', 'rh', /\b(residencia|endereco)\b/], ['escolaridade', 'Escolaridade', 'rh', /\b(escolaridade|historico escolar|diploma)\b/],
  ['certidao', 'Certidão', 'rh', /\bcertidao\b/], ['dependentes', 'Dependentes', 'rh', /\b(dependentes?|filhos?|vacina\w*)\b/], ['vt', 'Vale-transporte', 'rh', /\b(vt|vale transporte)\b/],
  ['banco_horas', 'Banco de horas', 'rh', /\bbanco de horas\b/]
];
export const tipoDe = id => { const t = TIPOS.find(x => x[0] === id); return t ? { id: t[0], nome: t[1], classe: t[2] } : null; };
export function tipoPeloNome(nome) {
  const n = norm(String(nome || '').replace(/\.[a-z0-9]{2,5}$/i, '')); const t = TIPOS.find(x => x[3].test(n)); return t ? { id: t[0], nome: t[1], classe: t[2] } : null;
}
/* texto do PDF que indica salário: sobe a classe mesmo que o nome do arquivo não diga */
export const textoTemSalario = t => /\b(salario (base|contratual|mensal|de|bruto|liquido)|remuneracao|total de vencimentos|valor liquido|a titulo de salario)\b/.test(norm(t));

/* ---------- de quem é: nome completo do funcionário dentro do nome do arquivo ---------- */
export function pessoaPeloNome(nomeArq, pessoas) {
  const n = ' ' + norm(nomeArq) + ' '; const L = pessoas.filter(p => { const x = norm(p.nome); return x.split(' ').length >= 2 && n.includes(' ' + x + ' '); });
  // "Ana Souza" também aparece em "Ana Souza Lima": fica o nome mais comprido, se for um só
  const max = Math.max(0, ...L.map(p => norm(p.nome).length)); const M = L.filter(p => norm(p.nome).length === max);
  return M.length === 1 ? { fid: M[0].fid } : M.length > 1 ? { opcoes: M.map(p => p.fid) } : {};
}

/* ---------- o que não entra ---------- */
export const ignorar = f => /^(~\$|\.)/.test(f.nome || '') || /\.(tmp|crdownload|part|lnk|ini|db)$/i.test(f.nome || '') || /^desktop\.ini$/i.test(f.nome || '') || f.mime === 'application/vnd.google-apps.shortcut' || String(f.nome || '').startsWith('_controle');
export const MAX_APP = 15 * 1024 * 1024;

/* DOCUMENTAÇÃO controlada: "FOR-SST-126 - VEÍCULO LEVE - Rev001.pdf" */
const COD = /^([A-Z]{2,5}-[A-Z]{2,5}-\d{2,4})\b.*?\brev\.?\s*(\d{1,3})\b/i;
export const codigoRev = nome => { const m = COD.exec(String(nome || '')); return m ? { codigo: m[1].toUpperCase(), rev: Number(m[2]) } : null; };

/* ---------- Drive → portal ----------
   f = { id, nome, mime, md5, tam, lixeira, marca, local: { area:'pessoa'|'entrada'|'documentacao'|'outra', classe, fid } | null, texto? }
   v = vínculo deste arquivo (ou null) · ctx = { pessoas, porMd5(md5) → [vínculos], docs: Map codigo → { id, rev, pend } } */
export function doDrive(f, v, ctx) {
  const fila = (motivo, extra) => ({ acao: 'fila', motivo, driveId: f.id, nome: f.nome, md5: f.md5 || '', ...extra });
  if (v) {
    const base = { chave: v.chave, fid: v.fid || '', classe: v.classe || 'sal' };
    if (f.lixeira) return v.estado === 'sumiu_drive' || v.estado === 'desligado' ? { acao: 'nada' } : fila('sumiu_drive', base);
    if (v.estado === 'desligado') return { acao: 'nada' };
    if (!f.local) return fila('saiu_da_pasta', base);
    if (f.local.area === 'pessoa' && v.fid && f.local.fid && f.local.fid !== v.fid) return fila('mudou_pessoa', { ...base, novoFid: f.local.fid });
    const mudou = f.md5 && v.md5 && f.md5 !== v.md5;
    if (mudou) {
      if (v.modulo === 'docs') return docControlado(f, ctx, fila, v);
      if (v.modulo !== 'pdocs') return fila('mudou_copia', base); // cópia de algo que nasce no portal (admissão, padrão…): o portal não é trocado por fora
      if (v.versaoApp !== v.versao) return fila('conflito', base);
      return { acao: 'nova_versao_app', driveId: f.id, chave: v.chave, nome: f.nome, md5: f.md5 };
    }
    // mudou de pasta (a pasta em que já estava foi vista antes): pasta restrita sobe a classe; pasta mais aberta pede confirmação
    if (v.modulo === 'pdocs' && f.local.classe && f.local.classe !== v.pasta) {
      if (f.local.classe === 'sal' && v.classe !== 'sal') return { acao: 'subir_classe', driveId: f.id, chave: v.chave, classe: 'sal', pasta: 'sal' };
      if (menosRestrita(f.local.classe, v.classe)) return fila('pasta_mais_aberta', { ...base, pasta: f.local.classe });
    }
    if (v.estado === 'sumiu_drive') return { acao: 'voltou', driveId: f.id, chave: v.chave };
    if (f.nome !== v.nome) return { acao: 'renomear_vinculo', driveId: f.id, chave: v.chave, nome: f.nome, noApp: v.modulo === 'pdocs' && v.origem === 'drive' };
    return { acao: 'nada' };
  }
  if (f.lixeira || !f.local || ignorar(f)) return { acao: 'nada' };
  if (f.marca) return { acao: 'religar', driveId: f.id, chave: f.marca }; // o portal mandou e o vínculo se perdeu: não é novo
  if (f.local.area === 'documentacao') return docControlado(f, ctx, fila, null);
  if (!['pessoa', 'entrada'].includes(f.local.area)) return { acao: 'nada' };
  const t = tipoPeloNome(f.nome), classePasta = f.local.classe || 'sal';
  // sem tipo conhecido numa pasta do RH pode ter salário: até alguém dizer o que é, só quem vê salários enxerga
  // tipo conhecido manda (um ASO guardado na pasta do RH continua sendo da segurança), menos na pasta de salários, onde tudo é restrito
  let classe = classePasta === 'sal' ? 'sal' : t ? t.classe : classePasta === 'sst' ? 'sst' : 'sal';
  const comSal = f.texto && textoTemSalario(f.texto); if (comSal) classe = 'sal';
  const p = f.local.fid ? { fid: f.local.fid } : pessoaPeloNome(f.nome, ctx.pessoas || []);
  const base = { fid: p.fid || '', classe, tipo: t ? t.id : '' };
  if (!f.md5) return fila('formato_google', base);
  if (f.tam > MAX_APP) return fila('grande', base);
  const iguais = (ctx.porMd5 ? ctx.porMd5(f.md5) : []).filter(x => x.estado !== 'desligado');
  if (p.fid && iguais.some(x => x.fid === p.fid)) return { acao: 'repetido', driveId: f.id, chave: iguais.find(x => x.fid === p.fid).chave, nome: f.nome, md5: f.md5, fid: p.fid, classe };
  if (iguais.some(x => x.fid && p.fid && x.fid !== p.fid)) return fila('igual_outra_pessoa', { ...base, classe: 'sal' });
  if (!p.fid) return fila('de_quem', { ...base, opcoes: p.opcoes || [] });
  if (!t) return fila('que_tipo', base);
  const novo = { acao: 'criar_app', driveId: f.id, nome: f.nome, md5: f.md5, tipo: t.id, ...base };
  // salário (ou documento pessoal na pasta da segurança) num lugar que outras pessoas abrem: entra restrito no portal e alguém confirma a mudança de pasta
  if (menosRestrita(classePasta, classe) && (classe === 'sal' || classePasta === 'sst')) novo.avisar = 'pasta_mais_aberta';
  return novo;
}
function docControlado(f, ctx, fila, v) {
  const c = codigoRev(f.nome), d = c && ctx.docs && ctx.docs.get(c.codigo); const base = { classe: 'doc', codigo: c ? c.codigo : '', rev: c ? c.rev : null, chave: v ? v.chave : '' };
  if (!d) return fila('doc_novo', base);
  if (c.rev <= (d.rev ?? -1)) return v || c.rev < (d.rev ?? -1) ? fila('doc_rev_antiga', base) : fila('doc_mesma_rev', base);
  if (d.pend) return fila('doc_ja_tem_pendente', base);
  return { acao: 'nova_revisao', driveId: f.id, docId: d.id, codigo: c.codigo, rev: c.rev, nome: f.nome, md5: f.md5 }; // fica aguardando o aprovador do documento
}

/* ---------- portal → Drive ----------
   a = { chave, modulo, versao, nome, classe, tipo, fid, excluido } · v = vínculo pela chave (ou null) · d = estado do arquivo no Drive ({ md5, lixeira }) */
export function doApp(a, v, d) {
  if (a.excluido) return v && !['sumiu_app', 'desligado'].includes(v.estado) ? { acao: 'fila', motivo: 'sumiu_app', chave: a.chave, driveId: v.driveId, nome: v.nome, fid: a.fid || '', classe: a.classe || 'sal' } : { acao: 'nada' };
  if (!v) return { acao: 'subir', chave: a.chave };
  if (v.estado === 'sumiu_app') return { acao: 'voltou', driveId: v.driveId, chave: a.chave }; // restaurado da lixeira do portal
  if (v.estado === 'desligado' || v.estado === 'sumiu_drive') return { acao: 'nada' };
  if (v.versao === a.versao) return { acao: 'nada' };
  if (d && d.lixeira) return { acao: 'nada' };
  if (d && d.md5 && d.md5 !== v.md5) return { acao: 'fila', motivo: 'conflito', chave: a.chave, driveId: v.driveId, nome: a.nome, md5: d.md5, fid: a.fid || '', classe: a.classe || 'sal' };
  return { acao: 'trocar', chave: a.chave, driveId: v.driveId }; // o Drive guarda a versão anterior no histórico do arquivo
}

/* ---------- freio: muita coisa sumindo de uma vez é acidente ou maldade, não rotina ---------- */
export const FREIO = { min: 15, parte: 0.1 };
export const passouDoFreio = (sumiram, totalVinculos) => sumiram > FREIO.min || (totalVinculos >= 20 && sumiram > totalVinculos * FREIO.parte);

/* id da fila: o mesmo problema no mesmo arquivo e na mesma versão não entra duas vezes, mesmo depois de resolvido */
export const idFila = x => [x.motivo, x.driveId || String(x.chave || '').replace(/[^\w-]+/g, '_'), (x.md5 || '').slice(0, 10)].filter(Boolean).join('__');
export const MOTIVOS = {
  de_quem: ['De quem é este arquivo?', ['escolher', 'ignorar']], que_tipo: ['Que documento é este?', ['escolher', 'ignorar']],
  igual_outra_pessoa: ['O mesmo arquivo já está em outra pessoa', ['escolher', 'ignorar']],
  conflito: ['Mudou no portal e no Drive ao mesmo tempo', ['app', 'drive']], sumiu_drive: ['Foi apagado no Drive', ['repor', 'tirar']], sumiu_app: ['Foi apagado no portal', ['manter', 'lixeira']],
  mudou_pessoa: ['Foi movido para a pasta de outra pessoa', ['mudar', 'voltar']], saiu_da_pasta: ['Saiu das pastas acompanhadas', ['voltar', 'visto']], pasta_mais_aberta: ['Está numa pasta que mais gente abre', ['mover', 'deixar']],
  mudou_copia: ['A cópia no Drive foi alterada', ['app', 'visto']], formato_google: ['Arquivo do Google: salve em PDF para entrar', ['visto']], grande: ['Maior que 15 MB: fica só no Drive', ['visto']],
  doc_novo: ['Documento novo na pasta controlada', ['visto']], doc_rev_antiga: ['Revisão antiga alterada ou repetida', ['visto']], doc_mesma_rev: ['Já existe esta revisão no portal', ['visto']], doc_ja_tem_pendente: ['Já há uma revisão aguardando aprovação', ['visto']],
  freio: ['Muitos arquivos sumiram de uma vez', ['liberar', 'visto']]
};
