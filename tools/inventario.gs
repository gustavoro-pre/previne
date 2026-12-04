/**
 * PREVINE · Cópias do inventário das pastas antigas (colar como arquivo novo "inventario" no MESMO projeto
 * do Apps Script "PREVINE - Backup do portal para o Drive"; usa PASTA, lerControle, req e val de lá).
 *
 * A leitura e a identificação dos arquivos são feitas no GitHub (tools/drive-inv.mjs), que grava a lista em
 * Firestore drive_inv. Aqui só copiamos, com as funções do próprio Drive (não gastam a cota de UrlFetch):
 * 1 chamada ao Firestore por rodada. Nada é apagado nem movido: são cópias.
 *  - Funcionário ativo / em admissão → pasta da pessoa / RH ou Segurança / "Pastas antigas"
 *  - Ex-funcionário (desligado no portal) → ARQUIVO MORTO - EX-FUNCIONÁRIOS / NOME - CPF / RH ou Segurança
 *  - Pasta com nome de pessoa que não está no portal → ARQUIVO MORTO - EX-FUNCIONÁRIOS / _SEM CADASTRO NO PORTAL / NOME
 *  - Documento com salário → subpasta "Restrito - salário" (compartilhar só com quem pode ver salários)
 * Cada cópia vira uma linha na planilha "Inventário de cópias (origem → destino)" (pasta DOCUMENTAÇÃO PORTAL),
 * com a coluna "Conferido" (tamanho da cópia = tamanho da origem). Ela é o roteiro para apagar as pastas antigas depois.
 */
const INV_LIMITE_MS = 5 * 60 * 1000;
const INV_PLANILHA = 'Inventário de cópias (origem → destino)';
const INV_MORTO = 'ARQUIVO MORTO - EX-FUNCIONÁRIOS';
const INV_CAB = ['Data da cópia', 'Pessoa', 'CPF', 'Situação', 'Destino', 'Tipo', 'NRs', 'Data do documento', 'Validade', 'Arquivo',
  'Caminho de origem', 'Link da origem', 'ID da origem', 'Pasta de destino', 'Link da cópia', 'ID da cópia', 'Conferido (tamanho igual)', 'Identificado por'];

function instalarInventario() {
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'copiarInventario') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('copiarInventario').timeBased().everyMinutes(15).create();
  copiarInventario();
}

function copiarInventario() {
  const t0 = Date.now(); const tempo = () => Date.now() - t0 < INV_LIMITE_MS;
  const lock = LockService.getScriptLock(); if (!lock.tryLock(1000)) return;
  try {
    const sh = invPlanilha();
    const feitos = new Set(); const n = sh.getLastRow();
    if (n > 1) sh.getRange(2, 13, n - 1, 1).getValues().forEach(r => r[0] && feitos.add(String(r[0])));
    const lista = invListar().filter(d => !feitos.has(d.id));
    if (!lista.length) { Logger.log('Nada novo para copiar.'); return; }
    const ctl = lerControle(); const cache = {}; const linhas = []; let erros = 0;
    for (const d of lista) {
      if (!tempo()) break;
      try {
        const destino = invPastaDestino(d, ctl, cache); if (!destino) continue; // pasta da pessoa ainda não criada pelo sincronizar
        const orig = DriveApp.getFileById(d.id);
        const copia = orig.makeCopy(orig.getName(), destino);
        const ok = copia.getSize() === orig.getSize() ? 'S' : 'N';
        linhas.push([Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd/MM/yyyy HH:mm'), d.pnome || '', invCpf(d.pcpf), d.pst || '',
          ({ pessoa: 'Pasta do funcionário', morto: 'Arquivo morto', morto_semcad: 'Arquivo morto (sem cadastro)' })[d.destino] || d.destino,
          d.tipo || '', (d.nrs || []).join(', '), invData(d.data), invData(d.validade), orig.getName(), d.caminho || '', orig.getUrl(), d.id,
          invCaminhoPasta(destino), copia.getUrl(), copia.getId(), ok, d.metodo || '']);
      } catch (e) { erros++; }
      if (linhas.length >= 50) { invGravar(sh, linhas); linhas.length = 0; }
    }
    invGravar(sh, linhas);
    Logger.log('Copiados nesta rodada: ' + (sh.getLastRow() - 1 - feitos.size) + ' · erros: ' + erros + ' · faltam: ' + Math.max(0, lista.length - (sh.getLastRow() - 1 - feitos.size)));
  } finally { lock.releaseLock(); }
}

/* Lista dos arquivos: lê o resumo compactado que o inventário (GitHub) publica em cache/drivelista e cache/drivesal
   (3 a 5 leituras do banco por rodada, em vez de ler o drive_inv inteiro, que tem dezenas de milhares de documentos). */
let INV_LISTA = null;
function invLista() {
  if (INV_LISTA) return INV_LISTA;
  const get = path => { const r = UrlFetchApp.fetch(BASE + '/' + path, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (r.getResponseCode() === 404) return null; if (r.getResponseCode() !== 200) throw new Error('Firestore ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 300));
    return JSON.parse(r.getContentText()).fields || {}; };
  const ler = nome => {
    const meta = get('cache/' + nome); if (!meta) return [];
    const partes = +((meta.partes || {}).integerValue || 0); let bytes = [];
    for (let k = 0; k < partes; k++) { const f = get('cache/' + nome + '_' + k); bytes = bytes.concat(Utilities.base64Decode((f.d || {}).bytesValue || '')); }
    if (!bytes.length) return [];
    return JSON.parse(Utilities.ungzip(Utilities.newBlob(bytes, 'application/x-gzip')).getDataAsString('UTF-8'));
  };
  INV_LISTA = ler('drivelista').concat(ler('drivesal'));
  return INV_LISTA;
}
/* o que copiar: arquivo com dono (ativo, ex-funcionário ou sem cadastro), que ainda não está no destino e não é duplicado */
const INV_PRIORIDADE = o => o.destino === 'pessoa' ? (o.pst === 'ativos' || o.pst === 'admissao' ? 0 : 1) : o.destino === 'morto' ? 2 : 3;
function invListar() {
  return invLista().slice().sort((a, b) => INV_PRIORIDADE(a) - INV_PRIORIDADE(b)).filter(o => ['pessoa', 'morto', 'morto_semcad'].includes(o.destino) && ['aguarda_copia', 'conferir_manual'].includes(o.sit))
    .map(o => ({ id: o.id, pkey: o.pkey || '', pnome: o.pnome || '', pcpf: String(o.pkey || '').indexOf('cpf_') === 0 ? String(o.pkey).slice(4) : '', pst: o.pst || '',
      destino: o.destino, area: o.area || 'RH', tipo: o.tipo || '', nrs: [], data: o.data || '', validade: o.validade || '', caminho: o.caminho || '', metodo: o.metodo || '', salario: !!o.salario }));
}

function invPastaDestino(d, ctl, cache) {
  const area = d.area === 'Segurança' ? 'Segurança' : 'RH';
  let base;
  if (d.destino === 'pessoa') {
    const pp = (ctl.p || {})[d.pkey]; if (!pp) return null;
    base = invSub(DriveApp.getFolderById(area === 'Segurança' ? pp.seg : pp.rh), 'Pastas antigas', cache);
  } else if (d.destino === 'morto') {
    const raiz = invSub(DriveApp.getFolderById(PASTA.raiz), INV_MORTO, cache);
    base = invSub(invSub(raiz, String(d.pnome || 'SEM NOME').toUpperCase().trim() + (invCpf(d.pcpf) ? ' - CPF ' + invCpf(d.pcpf) : ''), cache), area, cache);
  } else if (d.destino === 'morto_semcad') {
    const raiz = invSub(invSub(DriveApp.getFolderById(PASTA.raiz), INV_MORTO, cache), '_SEM CADASTRO NO PORTAL', cache);
    base = invSub(invSub(raiz, String(d.pnome || 'SEM NOME').toUpperCase().trim(), cache), area, cache);
  } else return null;
  return d.salario ? invSub(base, 'Restrito - salário', cache) : base;
}
function invSub(pai, nome, cache) {
  const k = pai.getId() + '/' + nome; if (cache[k]) return cache[k];
  const it = pai.getFoldersByName(nome); return (cache[k] = it.hasNext() ? it.next() : pai.createFolder(nome));
}
function invCaminhoPasta(f) { const p = []; let x = f; for (let i = 0; i < 6 && x; i++) { p.unshift(x.getName()); const it = x.getParents(); x = it.hasNext() ? it.next() : null; } return p.join(' / '); }
function invPlanilha() {
  const it = DriveApp.getFolderById(PASTA.raiz).getFilesByName(INV_PLANILHA);
  let ss;
  if (it.hasNext()) ss = SpreadsheetApp.open(it.next());
  else {
    ss = SpreadsheetApp.create(INV_PLANILHA); DriveApp.getFileById(ss.getId()).moveTo(DriveApp.getFolderById(PASTA.raiz));
    const sh = ss.getSheets()[0]; sh.setName('Cópias'); sh.getRange(1, 1, 1, INV_CAB.length).setValues([INV_CAB]).setFontWeight('bold').setBackground('#1f4e9c').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  return ss.getSheetByName('Cópias') || ss.getSheets()[0];
}
function invGravar(sh, linhas) { if (linhas.length) sh.getRange(sh.getLastRow() + 1, 1, linhas.length, INV_CAB.length).setValues(linhas); }
function invCpf(c) { const d = String(c || '').replace(/\D/g, ''); return d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : ''; }
function invData(iso) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; }

/* Para parar as rotinas antigas que gastavam a cota (OCR e cópias do RH/Mobilização), rode uma vez: */
function pararRotinasAntigas() {
  const parar = ['lerDocsRH', 'consolidarRH', 'consolidarMob', 'refazerMob'];
  ScriptApp.getProjectTriggers().forEach(t => { if (parar.indexOf(t.getHandlerFunction()) >= 0) { ScriptApp.deleteTrigger(t); Logger.log('Parado: ' + t.getHandlerFunction()); } });
}

/* ---------- Mapa geral do Drive: tudo que NÃO é de funcionário, para o Gustavo dizer o que fazer e a finalidade ----------
 * Planilha "Mapa geral do Drive" (pasta DOCUMENTAÇÃO PORTAL), duas abas:
 *  - Pastas: uma linha por pasta (quantos arquivos, tipos, tamanho, última alteração) + colunas para preencher:
 *    "O que fazer" (lista) e "Finalidade". Decidir por pasta vale para todos os arquivos dela.
 *  - Arquivos: uma linha por arquivo (só acrescenta os novos; o que foi preenchido nunca é apagado).
 * 1 chamada ao Firestore por rodada. Instalar com instalarMapa (a cada 2 horas).
 */
const MAPA_NOME = 'Mapa geral do Drive';
const MAPA_ACOES = ['Manter onde está', 'Mover para Documentação (ISO)', 'Mover para pasta da área', 'Arquivo morto', 'Excluir depois', 'Ver depois'];
const MAPA_CAB_P = ['Pasta (caminho)', 'Arquivos', 'Tipos encontrados', 'Tamanho (MB)', 'Última alteração', 'O que fazer', 'Finalidade', 'Observação'];
const MAPA_CAB_A = ['Pasta (caminho)', 'Arquivo', 'Tipo detectado', 'Data no documento', 'Tamanho (KB)', 'Última alteração', 'Link', 'ID', 'Início do texto', 'O que fazer', 'Finalidade'];

function instalarMapa() {
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'mapaGeral') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('mapaGeral').timeBased().everyHours(2).create();
  mapaGeral();
}
function mapaGeral() {
  // arquivos sem dono (situação "decidir"), do resumo compactado (poucas leituras)
  const docs = invLista().filter(o => o.sit === 'decidir').map(o => ({ id: o.id, arquivo: o.arquivo, pasta: o.caminho, tipo: o.tipo, data: o.data, tam: o.tam, mod: o.mod, resumo: '' }));
  const ss = mapaPlanilha();
  // Arquivos: acrescenta só os novos
  const shA = ss.getSheetByName('Arquivos'); const ja = new Set(); const nA = shA.getLastRow();
  if (nA > 1) shA.getRange(2, 8, nA - 1, 1).getValues().forEach(v => v[0] && ja.add(String(v[0])));
  const novos = docs.filter(d => !ja.has(d.id)).sort((a, b) => String(a.pasta).localeCompare(String(b.pasta)) || String(a.arquivo).localeCompare(String(b.arquivo)))
    .map(d => [d.pasta || '', d.arquivo || '', d.tipo || '', invData(d.data), Math.round((+d.tam || 0) / 1024), invData(String(d.mod || '').slice(0, 10)),
      'https://drive.google.com/file/d/' + d.id + '/view', d.id, d.resumo || '', '', '']);
  for (let i = 0; i < novos.length; i += 2000) shA.getRange(shA.getLastRow() + 1, 1, Math.min(2000, novos.length - i), MAPA_CAB_A.length).setValues(novos.slice(i, i + 2000));
  // Pastas: refaz os números, preserva o que foi preenchido
  const shP = ss.getSheetByName('Pastas'); const nP = shP.getLastRow(); const prev = {};
  if (nP > 1) shP.getRange(2, 1, nP - 1, MAPA_CAB_P.length).getValues().forEach(v => prev[v[0]] = [v[5], v[6], v[7]]);
  const ag = {};
  docs.forEach(d => { const k = d.pasta || '(sem pasta)'; const g = ag[k] = ag[k] || { n: 0, tipos: {}, tam: 0, mod: '' };
    g.n++; g.tipos[d.tipo || 'OUTROS'] = (g.tipos[d.tipo || 'OUTROS'] || 0) + 1; g.tam += +d.tam || 0; if (String(d.mod) > g.mod) g.mod = String(d.mod); });
  const linhas = Object.keys(ag).sort().map(k => { const g = ag[k]; const p = prev[k] || ['', '', ''];
    return [k, g.n, Object.keys(g.tipos).sort((a, b) => g.tipos[b] - g.tipos[a]).map(t => t + ' (' + g.tipos[t] + ')').join(', '), Math.round(g.tam / 1048576 * 10) / 10, invData(g.mod.slice(0, 10)), p[0], p[1], p[2]]; });
  if (nP > 1) shP.getRange(2, 1, nP - 1, MAPA_CAB_P.length).clearContent();
  if (linhas.length) shP.getRange(2, 1, linhas.length, MAPA_CAB_P.length).setValues(linhas);
  const regra = SpreadsheetApp.newDataValidation().requireValueInList(MAPA_ACOES, true).setAllowInvalid(true).build();
  shP.getRange(2, 6, Math.max(linhas.length, 1), 1).setDataValidation(regra);
  if (shA.getLastRow() > 1) shA.getRange(2, 10, shA.getLastRow() - 1, 1).setDataValidation(regra);
  Logger.log('Mapa: ' + docs.length + ' arquivos em ' + linhas.length + ' pastas · novos: ' + novos.length);
  resumoApagar(ss);
}

/* Aba "O que apagar / copiar": uma linha por pasta (até 3 níveis), com o que já pode ser apagado e o que ainda vale copiar ou decidir. */
const RES_CAB = ['Pasta (até 3 níveis)', 'Arquivos', 'Tamanho (GB)', 'Pode apagar (copiado ou duplicado)', 'Aguardando cópia (ativos)', 'Aguardando cópia (ex-funcionários)',
  'Sem dono (decidir)', 'Tipos dos sem dono', 'Sugestão', 'Decisão do Gustavo'];
function resumoApagar(ss) {
  const L = invLista(); const ag = {};
  L.forEach(o => {
    const k = String(o.caminho || '(sem pasta)').split(' / ').slice(0, 3).join(' / ');
    const g = ag[k] = ag[k] || { n: 0, tam: 0, pode: 0, ativ: 0, ex: 0, dec: 0, tipos: {} };
    g.n++; g.tam += +o.tam || 0;
    if (o.sit === 'pode_excluir') g.pode++;
    else if (o.sit === 'decidir') { g.dec++; const t = o.tipo || 'OUTROS'; g.tipos[t] = (g.tipos[t] || 0) + 1; }
    else if (o.sit === 'duplicado' || o.sit === 'aguarda_copia' || o.sit === 'conferir_manual') { if (o.destino === 'pessoa' && (o.pst === 'ativos' || o.pst === 'admissao')) g.ativ++; else g.ex++; }
  });
  let sh = ss.getSheetByName('O que apagar / copiar');
  const prev = {};
  if (!sh) { sh = ss.insertSheet('O que apagar / copiar', 0); sh.getRange(1, 1, 1, RES_CAB.length).setValues([RES_CAB]).setFontWeight('bold').setBackground('#1f4e9c').setFontColor('#ffffff'); sh.setFrozenRows(1); }
  else if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, RES_CAB.length).getValues().forEach(v => prev[v[0]] = v[9]);
  const sug = g => g.pode === g.n ? 'Pode apagar a pasta inteira'
    : g.ativ ? 'Aguardar a cópia (funcionários ativos)' : g.ex ? 'Aguardar a cópia (arquivo morto)'
    : g.dec === g.n ? 'Decidir: só arquivos sem dono' : g.dec ? 'Decidir os sem dono; o resto já pode apagar' : 'Pode apagar';
  const linhas = Object.keys(ag).sort((a, b) => ag[b].tam - ag[a].tam).map(k => { const g = ag[k];
    return [k, g.n, Math.round(g.tam / 1073741824 * 100) / 100, g.pode, g.ativ, g.ex, g.dec,
      Object.keys(g.tipos).sort((a, b) => g.tipos[b] - g.tipos[a]).slice(0, 6).map(t => t + ' (' + g.tipos[t] + ')').join(', '), sug(g), prev[k] || '']; });
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, RES_CAB.length).clearContent();
  if (linhas.length) sh.getRange(2, 1, linhas.length, RES_CAB.length).setValues(linhas);
  const regra = SpreadsheetApp.newDataValidation().requireValueInList(['Apagar', 'Manter', 'Copiar para Documentação', 'Ver depois'], true).setAllowInvalid(true).build();
  sh.getRange(2, 10, Math.max(linhas.length, 1), 1).setDataValidation(regra);
  Logger.log('Resumo: ' + linhas.length + ' pastas');
}
function mapaPlanilha() {
  const it = DriveApp.getFolderById(PASTA.raiz).getFilesByName(MAPA_NOME);
  if (it.hasNext()) return SpreadsheetApp.open(it.next());
  const ss = SpreadsheetApp.create(MAPA_NOME); DriveApp.getFileById(ss.getId()).moveTo(DriveApp.getFolderById(PASTA.raiz));
  const p = ss.getSheets()[0]; p.setName('Pastas'); const a = ss.insertSheet('Arquivos');
  [[p, MAPA_CAB_P], [a, MAPA_CAB_A]].forEach(([sh, cab]) => { sh.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold').setBackground('#1f4e9c').setFontColor('#ffffff'); sh.setFrozenRows(1); });
  return ss;
}

/* ---------- Cópia de segurança diária do banco do portal (Firestore) para o Drive ----------
 * Pasta DOCUMENTAÇÃO PORTAL / _BACKUP DO BANCO / AAAA-MM-DD / <coleção>.json (só os documentos de primeiro nível;
 * os arquivos anexados já são copiados pelo sincronizar). Guarda os últimos 30 dias; as pastas mais antigas ficam
 * listadas no log para o Gustavo decidir (nada é apagado). Instalar com instalarBackupBanco (todo dia às 2h).
 * Custo: ~1 chamada por 300 documentos.
 */
const BK_PASTA = '_BACKUP DO BANCO';
const BK_PULAR = ['partes', 'push_estado', 'drive_inv', 'cache', 'apagados']; // drive_inv e cache são refeitos pelo inventário (dezenas de milhares de leituras) // pedaços de arquivo (base64) e controle interno
function instalarBackupBanco() {
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'backupBanco') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('backupBanco').timeBased().everyDays(1).atHour(2).create();
  backupBanco();
}
function backupBanco() {
  const t0 = Date.now(); const dia = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
  const raiz = invSub(DriveApp.getFolderById(PASTA.raiz), BK_PASTA, {}); const pasta = invSub(raiz, dia, {});
  const r = UrlFetchApp.fetch(BASE + ':listCollectionIds', { method: 'post', contentType: 'application/json', payload: JSON.stringify({ pageSize: 300 }),
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('Firestore ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 300));
  const cols = (JSON.parse(r.getContentText()).collectionIds || []).filter(c => BK_PULAR.indexOf(c) < 0);
  const feitos = {}; const it = pasta.getFiles(); while (it.hasNext()) feitos[it.next().getName()] = true;
  let n = 0;
  for (const c of cols) {
    if (Date.now() - t0 > 5 * 60 * 1000) { Logger.log('Tempo esgotado; continua na próxima execução.'); ScriptApp.newTrigger('backupBanco').timeBased().after(60 * 1000).create(); return; }
    if (feitos[c + '.json']) continue;
    const docs = listar(c); pasta.createFile(c + '.json', JSON.stringify(docs), 'application/json'); n += docs.length;
  }
  // antigos: só lista (não apaga)
  const antigas = []; const ps = raiz.getFolders(); const lim = Utilities.formatDate(new Date(Date.now() - 30 * 864e5), 'America/Sao_Paulo', 'yyyy-MM-dd');
  while (ps.hasNext()) { const p = ps.next(); if (p.getName() < lim) antigas.push(p.getName()); }
  Logger.log('Backup ' + dia + ': ' + cols.length + ' coleções, ' + n + ' documentos.' + (antigas.length ? ' Pastas com mais de 30 dias (apague se quiser): ' + antigas.join(', ') : ''));
}

/* ===== LIXEIRA (OK do Gustavo em 04/12/2026) =====
 * Manda para a LIXEIRA do Drive (não exclui de vez; dá para restaurar em 30 dias) só os arquivos da lista do inventário com
 * situação 'pode_excluir' (conteúdo já copiado e conferido por md5 no destino) ou 'duplicado' (o principal continua existindo).
 * Nunca mexe em 'decidir', 'aguarda_copia' nem 'conferir_manual'.
 * Passo 1: rodar lixeiraSimular (só conta, não mexe em nada). Passo 2: rodar lixeiraExecutar (repetir até dizer "FIM").
 * Cada arquivo enviado fica registrado na planilha "Lixeira - registro" (pasta DOCUMENTAÇÃO PORTAL) com o id, para restaurar. */
const LIX_PLANILHA = 'Lixeira - registro';
const LIX_SITS = ['pode_excluir', 'duplicado'];
function lixeiraSimular() {
  const L = invLista().filter(o => LIX_SITS.indexOf(o.sit) >= 0);
  const c = {}; L.forEach(o => { c[o.sit] = (c[o.sit] || 0) + 1; });
  Logger.log('SIMULAÇÃO (nada foi mexido). Iriam para a lixeira: ' + L.length + ' = ' + JSON.stringify(c));
}
function lixeiraExecutar() {
  const t0 = Date.now(); const L = invLista().filter(o => LIX_SITS.indexOf(o.sit) >= 0).sort((a, b) => a.id < b.id ? -1 : 1);
  const it = DriveApp.getFolderById(PASTA.raiz).getFilesByName(LIX_PLANILHA); let ss;
  if (it.hasNext()) ss = SpreadsheetApp.open(it.next());
  else { ss = SpreadsheetApp.create(LIX_PLANILHA); DriveApp.getFileById(ss.getId()).moveTo(DriveApp.getFolderById(PASTA.raiz));
    ss.getSheets()[0].getRange(1, 1, 1, 5).setValues([['Data', 'ID do arquivo', 'Nome', 'Situação', 'Caminho de origem']]).setFontWeight('bold'); }
  const sh = ss.getSheets()[0]; const props = PropertiesService.getScriptProperties();
  let pos = +(props.getProperty('lixeira_pos') || 0); // posição na lista ordenada por id (rodadas seguintes continuam de onde parou)
  let n = 0, erros = 0; const linhas = [];
  while (pos < L.length && Date.now() - t0 < INV_LIMITE_MS) {
    const o = L[pos++];
    try {
      const f = DriveApp.getFileById(o.id);
      if (!f.isTrashed()) { f.setTrashed(true); n++; linhas.push([new Date(), o.id, f.getName(), o.sit, o.caminho || '']); }
    } catch (e) { erros++; }
    if (linhas.length >= 200) { sh.getRange(sh.getLastRow() + 1, 1, linhas.length, 5).setValues(linhas); linhas.length = 0; props.setProperty('lixeira_pos', String(pos)); }
  }
  if (linhas.length) sh.getRange(sh.getLastRow() + 1, 1, linhas.length, 5).setValues(linhas);
  props.setProperty('lixeira_pos', String(pos));
  Logger.log((pos < L.length ? 'AINDA FALTA: rodar de novo. ' : 'FIM. ') + 'Enviados agora: ' + n + ' · sem permissão/erro: ' + erros + ' · posição: ' + pos + ' de ' + L.length);
}
function lixeiraRecomecar() { PropertiesService.getScriptProperties().deleteProperty('lixeira_pos'); Logger.log('Posição zerada.'); }
