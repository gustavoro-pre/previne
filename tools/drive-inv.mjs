// PREVINE · Inventário das pastas antigas do Drive (RH, SEGURANÇA DO TRABALHO, Mobilização…).
// Roda no GitHub Actions com a conta de serviço (segredo FIREBASE_SA). Só LÊ o Drive (escopo drive.readonly)
// e grava o resultado em Firestore drive_inv/{idDoArquivo}. Não copia, não move e não apaga nada.
// As cópias são feitas depois pelo script do Google (tools/inventario.gs, função copiarInventario),
// na conta previneime, a partir desta lista.
//
// O repositório é público: o log mostra só contagens, nunca nomes, CPFs ou caminhos.
import admin from 'firebase-admin';
import { google } from 'googleapis';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
console.log('Conta de serviço (compartilhe as pastas com este e-mail, como Leitor):', sa.client_email);
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] });
const drive = google.drive({ version: 'v3', auth });

const T0 = Date.now();
const LIMITE_MS = Number(process.env.LIMITE_MIN || 300) * 60e3; // job do GitHub vai até 6 h
const tempo = () => Date.now() - T0 < LIMITE_MS;
const IGNORAR = new Set(['1Ku5Qjo0J1Di1i_9B6VYk5XOcLbZ5hW0o', '0ACuRCZbhwVvDUk9PVA']); // DOCUMENTAÇÃO PORTAL (destino das cópias) e o Drive compartilhado da Previne (espelho)
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'inv-'));
const MAX_BAIXAR = 30 * 1024 * 1024;

const norm = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const so11 = v => String(v ?? '').replace(/\D/g, '');
const chavePessoa = (cpf, alt) => (so11(cpf).length === 11 ? 'cpf_' + so11(cpf) : alt);

/* ---------- pessoas do portal (mesma regra do script de backup) ---------- */
async function pessoas() {
  const P = {};
  (await db.collection('funcionarios').get()).forEach(d => {
    const f = d.data(); const k = chavePessoa(f.cpf, 'f_' + d.id);
    P[k] = { k, nome: f.nome || '', cpf: so11(f.cpf), st: f.ativo !== false ? 'ativos' : (f.situacao === 'Em admissão' ? 'admissao' : 'desligados') };
  });
  (await db.collection('admissoes').get()).forEach(d => {
    const a = d.data(); const k = chavePessoa(a.cpf, 'a_' + d.id);
    if (!P[k]) P[k] = { k, nome: a.nome || '', cpf: so11(a.cpf), st: a.status === 'aberto' ? 'admissao' : 'desligados' };
    else if (a.status === 'aberto' && P[k].st === 'desligados') P[k].st = 'admissao';
  });
  const lista = Object.values(P).filter(p => p.nome);
  lista.forEach(p => { p.n = norm(p.nome); p.tok = p.n.split(' ').filter(t => t.length > 1); });
  const porCpf = new Map(lista.filter(p => p.cpf.length === 11).map(p => [p.cpf, p]));
  return { lista, porCpf };
}

/* ---------- identificação ---------- */
const PALAVRAS_NAO_NOME = /\b(DOC|DOCS|DOCUMENT|DOCUMENTOS|ASO|ASOS|NR|NRS|RH|ADMISS|DEMISS|RESCIS|MOBILIZ|CERTIFIC|TREINAM|INTEGRA|SEGURAN|PASTA|ARQUIVO|FOTO|FOTOS|NOVATOS|RESENDE|BM|LISTA|PLANILHA|CONTRATO|FICHA|EPI|EPIS|TERMO|PADRAO|IPAR|OS|CANCELADOS|PEDREIRO|HANNA|SAFETY|TAKE|CARE|GERAL|ANTIGO|ANTIGOS|NOVO|NOVA|COPIA|SCAN|IMG|WHATSAPP|\d)/;
function pareceNomeDePessoa(nomePasta) {
  const n = norm(nomePasta).replace(/\bCPF\b.*$/, '').trim();
  if (!n || PALAVRAS_NAO_NOME.test(n)) return '';
  const t = n.split(' ').filter(Boolean);
  return t.length >= 2 && t.length <= 7 && t.every(x => /^[A-Z]+$/.test(x)) ? n : '';
}
function acharPorNome(texto, P) {
  const s = ' ' + norm(texto) + ' ';
  // nome completo dentro do texto
  let ach = P.lista.filter(p => p.tok.length >= 2 && s.includes(' ' + p.n + ' '));
  if (ach.length === 1) return ach[0];
  if (ach.length > 1) { ach.sort((a, b) => b.n.length - a.n.length); if (ach[0].n.length > ach[1].n.length) return ach[0]; return null; }
  // primeiro + último nome
  ach = P.lista.filter(p => p.tok.length >= 2 && s.includes(' ' + p.tok[0] + ' ') && s.includes(' ' + p.tok[p.tok.length - 1] + ' ')
    && s.indexOf(' ' + p.tok[0] + ' ') < s.lastIndexOf(' ' + p.tok[p.tok.length - 1] + ' '));
  return ach.length === 1 ? ach[0] : null;
}
function acharPorCpf(texto, P) {
  const achados = new Set();
  for (const m of String(texto).matchAll(/(?<!\d)(\d{3})\.?(\d{3})\.?(\d{3})[-\s.]?(\d{2})(?!\d)/g)) {
    const c = m[1] + m[2] + m[3] + m[4]; if (P.porCpf.has(c)) achados.add(c);
  }
  return achados.size === 1 ? P.porCpf.get([...achados][0]) : null;
}

/* ---------- tipo de documento ---------- */
const TIPOS = [
  // arquivos de medição/ponto (aproveitados pela Medição do portal)
  ['ROLETA', /\bROLETA\b|DATA ACESSO.{0,80}HORA ACESSO|CONTROLE DE ACESSO.{0,40}(CATRACA|PORTARIA)/],
  ['PONTO', /ESPELHO (DE )?PONTO|CARTAO (DE )?PONTO|FOLHA DE PONTO|\bRHID\b|APURACAO (DE )?PONTO/],
  ['MEDICAO', /BOLETIM (DE )?MEDICAO|\bMEDICAO\b|PORTAL ?RDO|ACOMPANHAMENTO (DOS )?APONTAMENTOS/],
  ['LISTA FUNCIONARIOS', /LISTA DE FUNCIONARIOS/],
  ['ASO', /\bA\s?S\s?O\b|ATESTADO DE SAUDE OCUPACIONAL/],
  ['FICHA EPI', /FICHA (DE )?(CONTROLE (DE )?)?(ENTREGA (DE )?)?EPI|FICHA DE EPI|CONTROLE DE ENTREGA DE EQUIPAMENTO/],
  ['TERMO EPI', /TERMO (DE )?(RESPONSABILIDADE|COMPROMISSO|RECEBIMENTO)?.{0,20}EPI/],
  ['ORDEM DE SERVICO', /ORDEM DE SERVICO|\bOS\b.{0,20}(SEGURANCA|NR ?1)/],
  ['INTEGRACAO', /INTEGRACAO/],
  ['TAKE CARE', /TAKE ?CARE/],
  ['SAFETY', /SAFETY/],
  ['CRC', /\bCRC\b|CARTEIRINHA/],
  ['NR', /\bNR ?-? ?\d{1,2}\b|NORMA REGULAMENTADORA/],
  ['CERTIFICADO', /CERTIFICADO|CERTIFICAMOS|TREINAMENTO|CAPACITACAO|RECICLAGEM/],
  ['CONTRACHEQUE / SALARIO', /CONTRA ?CHEQUE|HOLERITE|RECIBO DE PAGAMENTO|DEMONSTRATIVO DE PAGAMENTO|FOLHA DE PAGAMENTO/],
  ['RESCISAO', /RESCISAO|TRCT|AVISO PREVIO/],
  ['CONTRATO DE TRABALHO', /CONTRATO (INDIVIDUAL )?DE (TRABALHO|EXPERIENCIA)/],
  ['CTPS', /\bCTPS\b|CARTEIRA DE TRABALHO/],
  ['CNH', /\bCNH\b|HABILITACAO/],
  ['RG', /\bRG\b|IDENTIDADE|REGISTRO GERAL/],
  ['CPF', /\bCPF\b|CADASTRO DE PESSOAS FISICAS/],
  ['TITULO DE ELEITOR', /TITULO (DE )?ELEITOR/],
  ['RESERVISTA', /RESERVISTA|CERTIFICADO DE DISPENSA/],
  ['PIS', /\bPIS\b|\bNIS\b|PASEP/],
  ['CERTIDAO', /CERTIDAO DE (NASCIMENTO|CASAMENTO)|CERTIDAO/],
  ['COMPROVANTE DE RESIDENCIA', /COMPROVANTE DE (RESIDENCIA|ENDERECO)|CONTA DE (LUZ|AGUA)|\bLIGHT\b|\bENEL\b|\bCEDAE\b/],
  ['ESCOLARIDADE', /DIPLOMA|HISTORICO ESCOLAR|DECLARACAO ESCOLAR|ESCOLARIDADE/],
  ['VACINA', /VACINA/],
  ['FOTO', /\bFOTO\b|3X4/]
];
const SEG = new Set(['ASO', 'FICHA EPI', 'TERMO EPI', 'ORDEM DE SERVICO', 'INTEGRACAO', 'TAKE CARE', 'SAFETY', 'CRC', 'NR', 'CERTIFICADO']);
function tipoDe(nomeArq, caminho, texto) {
  const a = norm(nomeArq), b = norm(texto).slice(0, 3000), c = norm(caminho);
  for (const [t, rx] of TIPOS) if (rx.test(a)) return t;
  for (const [t, rx] of TIPOS) if (rx.test(b)) return t;
  for (const [t, rx] of TIPOS) if (rx.test(c)) return t;
  return 'OUTROS';
}
const nrsDe = s => [...new Set([...norm(s).matchAll(/\bNR ?-? ?(\d{1,2})\b/g)].map(m => 'NR-' + String(+m[1]).padStart(2, '0')))].slice(0, 6);
function datasDe(texto) {
  const out = []; const hoje = new Date();
  for (const m of String(texto).matchAll(/(?<!\d)(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})(?!\d)/g)) {
    let [d, mm, y] = [+m[1], +m[2], +m[3]]; if (y < 100) y += 2000;
    if (d < 1 || d > 31 || mm < 1 || mm > 12 || y < 1990 || y > hoje.getFullYear() + 6) continue;
    out.push({ iso: `${y}-${String(mm).padStart(2, '0')}-${String(d).padStart(2, '0')}`, i: m.index });
  }
  return out;
}
function datasDoc(texto) {
  const ds = datasDe(texto); const hoje = new Date().toISOString().slice(0, 10);
  let validade = '';
  const U = String(texto).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  const m = /VALID[A-Z]*\W{0,20}(?:ATE\W{0,5})?(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4})/.exec(U);
  if (m) { const v = datasDe(m[1]); if (v[0]) validade = v[0].iso; }
  const hojeIso = hoje;
  const passadas = ds.map(x => x.iso).filter(x => x <= hojeIso && x !== validade).sort();
  return { data: passadas.length ? passadas[passadas.length - 1] : '', validade };
}

/* ---------- texto do arquivo ---------- */
function rodar(cmd, args, timeout = 120e3) { try { return execFileSync(cmd, args, { timeout, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] }).toString(); } catch (e) { return ''; } }
async function baixar(f, dir) {
  const dst = path.join(dir, 'a');
  const r = await drive.files.get({ fileId: f.id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' });
  fs.writeFileSync(dst, Buffer.from(r.data)); return dst;
}
async function textoDe(f) {
  const mime = f.mimeType || ''; const dir = fs.mkdtempSync(path.join(TMP, 'w'));
  try {
    if (mime === 'application/vnd.google-apps.document') {
      const r = await drive.files.export({ fileId: f.id, mimeType: 'text/plain' }, { responseType: 'text' }); return { tx: String(r.data).slice(0, 20000), via: 'texto' };
    }
    if (mime === 'application/vnd.google-apps.spreadsheet') {
      const r = await drive.files.export({ fileId: f.id, mimeType: 'text/csv' }, { responseType: 'text' }); return { tx: String(r.data).slice(0, 20000), via: 'planilha' };
    }
    if (+f.size > MAX_BAIXAR) return { tx: '', via: 'grande' };
    if (mime === 'application/pdf') {
      const a = await baixar(f, dir);
      let tx = rodar('pdftotext', ['-l', '3', '-layout', a, '-']);
      if (tx.replace(/\s/g, '').length >= 60) return { tx, via: 'pdf' };
      rodar('pdftoppm', ['-r', '170', '-l', '2', '-gray', '-png', a, path.join(dir, 'p')]);
      tx = fs.readdirSync(dir).filter(x => /^p-\d+\.png$/.test(x)).sort().map(x => rodar('tesseract', [path.join(dir, x), '-', '-l', 'por'])).join('\n');
      return { tx, via: 'ocr' };
    }
    if (/^image\/(jpeg|png|tiff|bmp|webp)$/.test(mime)) {
      const a = await baixar(f, dir); return { tx: rodar('tesseract', [a, '-', '-l', 'por']), via: 'ocr' };
    }
    if (/wordprocessingml|msword/.test(mime)) {
      const a = await baixar(f, dir); fs.renameSync(a, a + '.docx');
      rodar('soffice', ['--headless', '--convert-to', 'txt:Text', '--outdir', dir, a + '.docx'], 180e3);
      const t = path.join(dir, 'a.txt'); return { tx: fs.existsSync(t) ? fs.readFileSync(t, 'utf8').slice(0, 20000) : '', via: 'docx' };
    }
    if (/spreadsheetml|ms-excel/.test(mime)) {
      const a = await baixar(f, dir); fs.renameSync(a, a + '.xlsx');
      rodar('soffice', ['--headless', '--convert-to', 'csv', '--outdir', dir, a + '.xlsx'], 180e3);
      const t = path.join(dir, 'a.csv'); return { tx: fs.existsSync(t) ? fs.readFileSync(t, 'utf8').slice(0, 20000) : '', via: 'xlsx' };
    }
  } catch (e) { return { tx: '', via: 'erro' }; }
  finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
  return { tx: '', via: 'so-nome' };
}

/* ---------- varredura ---------- */
async function listarFilhosTodos(pasta) {
  const out = []; let pageToken;
  do {
    const r = await drive.files.list({ q: `'${pasta}' in parents and trashed = false`, pageSize: 1000, pageToken,
      fields: 'nextPageToken, files(id, name, mimeType, md5Checksum)', supportsAllDrives: true, includeItemsFromAllDrives: true });
    out.push(...(r.data.files || [])); pageToken = r.data.nextPageToken;
  } while (pageToken);
  return out;
}
async function listarFilhos(pasta) {
  const out = []; let pageToken;
  do {
    const r = await drive.files.list({ q: `'${pasta}' in parents and trashed = false`, pageSize: 1000, pageToken,
      fields: 'nextPageToken, files(id, name, mimeType, size, md5Checksum, modifiedTime)', supportsAllDrives: true, includeItemsFromAllDrives: true });
    out.push(...(r.data.files || [])); pageToken = r.data.nextPageToken;
  } while (pageToken);
  return out;
}
async function raizes() {
  const cfg = (await db.doc('config/inventario').get()).data() || {};
  if (Array.isArray(cfg.pastas) && cfg.pastas.length) return cfg.pastas.map(p => ({ id: p.id || p, name: p.nome || '' }));
  const out = []; let pageToken;
  do {
    const r = await drive.files.list({ q: "sharedWithMe and trashed = false", pageSize: 1000, pageToken, fields: 'nextPageToken, files(id, name, mimeType, size, md5Checksum, modifiedTime)' });
    out.push(...(r.data.files || [])); pageToken = r.data.nextPageToken;
  } while (pageToken);
  return out.filter(f => !IGNORAR.has(f.id));
}

/* ---------- principal ---------- */
const P = await pessoas();
const R = await raizes();
console.log('Itens compartilhados (pastas e arquivos):', R.length, '· pessoas no portal:', P.lista.length);
if (!R.length) { console.log('Nada compartilhado com a conta de serviço ainda.'); console.log('::notice title=Inventario::nada compartilhado ainda'); process.exit(0); }

const ja = new Map(); // id -> mod já processado
/* Lista do que já foi lido: fica num arquivo guardado pelo cache do GitHub (inv-feitos.json), para NÃO ler o drive_inv inteiro
   do Firestore a cada rodada (31 mil leituras por rodada estouraram a cota diária gratuita em 28/11). Só lê do Firestore se o arquivo não existir. */
const CACHE = process.env.INV_CACHE || 'inv-feitos.json';
/* ficha leve de cada arquivo (é a "lista interna" do que foi lido, mostrada no portal em Documentação › Inventário do Drive) */
const LEVE = ['mod', 'v', 'arquivo', 'caminho', 'via', 'tipo', 'pnome', 'pkey', 'pst', 'metodo', 'destino', 'salario', 'tam', 'md5', 'mime', 'data', 'validade', 'proc'];
const leve = o => { const r = {}; LEVE.forEach(k => { if (o[k] !== undefined && o[k] !== '') r[k] = o[k]; }); return r; };
/* blocos simultâneos: cada bloco (SHARD de NSHARDS) lê só os arquivos cujo id cai no seu número; o job final (MODO=publicar) junta as listas */
const MODO = process.env.MODO || '', SHARD = +(process.env.SHARD || 0), NSH = +(process.env.NSHARDS || 1);
const doBloco = id => { if (NSH <= 1) return true; let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % NSH === SHARD; };
for (const extra of String(process.env.INV_CACHES || '').split(',').filter(Boolean)) if (fs.existsSync(extra)) {
  const o = JSON.parse(fs.readFileSync(extra, 'utf8')); Object.entries(o).forEach(([k, v]) => { const a = ja.get(k); if (!a || (v.arquivo !== undefined && String(v.mod || '') >= String(a.mod || ''))) ja.set(k, v); }); }
if (fs.existsSync(CACHE)) { const o = JSON.parse(fs.readFileSync(CACHE, 'utf8')); Object.entries(o).forEach(([k, v]) => { const x = ja.get(k); if (!x || (v.arquivo !== undefined && String(v.mod || '') >= String(x.mod || ''))) ja.set(k, v); }); console.log('Lista de já lidos (cache):', ja.size); }
const semFicha = (!ja.size && MODO !== 'publicar') || [...ja.values()].slice(0, 50).some(v => v.arquivo === undefined);
if (semFicha) { ja.clear(); (await db.collection('drive_inv').select(...LEVE).get()).forEach(d => ja.set(d.id, leve(d.data()))); console.log('Lista de já lidos (Firestore, uma vez só):', ja.size); }
const salvaCache = () => { try { fs.writeFileSync(CACHE, JSON.stringify(Object.fromEntries(ja))); } catch (e) { console.log('cache não salvo'); } };
process.on('exit', salvaCache);
const VERSAO = 1;

const cont = { arquivos: 0, novos: 0, pulados: 0, cpf: 0, nome: 0, pasta: 0, sem: 0, ocr: 0 };
let lote = db.batch(), nLote = 0;
const gravar = async (id, o) => { ja.set(id, leve(o)); lote.set(db.doc('drive_inv/' + id), o, { merge: true }); if (++nLote >= 200) { const l = lote; lote = db.batch(); nLote = 0; await l.commit(); } };

const pilha = R.filter(r => r.mimeType === 'application/vnd.google-apps.folder' || !r.mimeType).map(r => ({ id: r.id, caminho: [r.name], pessoaPasta: pareceNomeDePessoa(r.name) }));
const soltos = R.filter(r => r.mimeType && r.mimeType !== 'application/vnd.google-apps.folder');
const vistas = new Set();
async function processar(f, pz) {
  cont.arquivos++;
  const ant = ja.get(f.id);
  if (ant && ant.mod === f.modifiedTime && ant.v === VERSAO) { cont.pulados++; return; }
  const caminho = pz.caminho.join(' / ');
  const { tx, via } = await textoDe(f); if (via === 'ocr') cont.ocr++;
  // quem é: CPF no texto > nome no nome do arquivo/pastas > nome no texto > pasta com nome de pessoa (sem cadastro)
  let p = acharPorCpf(tx, P), metodo = p ? 'cpf' : '';
  if (!p) { p = acharPorNome(f.name + ' ' + caminho, P); if (p) metodo = 'nome-caminho'; }
  if (!p) { p = acharPorNome(tx.slice(0, 4000), P); if (p) metodo = 'nome-texto'; }
  const tipo = tipoDe(f.name, caminho, tx);
  const { data, validade } = datasDoc(tx);
  const limpo = tx.replace(/\s+/g, ' ').trim();
  const o = {
    id: f.id, arquivo: f.name, caminho, pasta: caminho, mime: f.mimeType, tam: +f.size || 0, md5: f.md5Checksum || '', mod: f.modifiedTime, v: VERSAO,
    tipo, area: SEG.has(tipo) ? 'Segurança' : 'RH', nrs: nrsDe(f.name + ' ' + tx.slice(0, 4000)), data, validade,
    salario: tipo === 'CONTRACHEQUE / SALARIO' || /SALARIO|REMUNERACAO/.test(norm(tx).slice(0, 4000)),
    via, tx: limpo.slice(0, 4000), resumo: limpo.slice(0, 300), proc: new Date().toISOString(),
    pkey: '', pnome: '', pcpf: '', pst: '', metodo: '', destino: 'sem_id', acao: 'revisar'
  };
  if (p) {
    Object.assign(o, { pkey: p.k, pnome: p.nome, pcpf: p.cpf, pst: p.st, metodo, destino: p.st === 'desligados' ? 'morto' : 'pessoa', acao: 'copiar' });
    cont[metodo === 'cpf' ? 'cpf' : 'nome']++;
  } else if (pz.pessoaPasta) {
    // pasta com nome de pessoa que não está no portal: ex-funcionário sem cadastro → arquivo morto
    Object.assign(o, { pnome: pz.pessoaPasta, metodo: 'pasta', destino: 'morto_semcad', acao: 'copiar' });
    cont.pasta++;
  } else cont.sem++;
  await gravar(f.id, o); cont.novos++;
}
async function emParalelo(itens, pz, n = 4) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < itens.length && tempo()) { const f = itens[i++]; try { await processar(f, pz); } catch (e) { cont.erros = (cont.erros || 0) + 1; } } }));
}
if (MODO === 'publicar') { pilha.length = 0; const n = [...ja.values()].filter(o => o.arquivo !== undefined).length; console.log('Lista juntada dos blocos:', n); if (n < 1000) { console.log('::error::Lista dos blocos vazia ou incompleta: não publico para não apagar a lista anterior.'); process.exit(1); } }
else await emParalelo(soltos.filter(f => doBloco(f.id)), { caminho: ['(arquivos compartilhados soltos)'], pessoaPasta: '' });
while (pilha.length && tempo()) {
  const pz = pilha.pop(); if (vistas.has(pz.id) || IGNORAR.has(pz.id)) continue; vistas.add(pz.id);
  let filhos; try { filhos = await listarFilhos(pz.id); } catch (e) { continue; }
  const arqs = [];
  for (const f of filhos) {
    if (f.mimeType === 'application/vnd.google-apps.folder') pilha.push({ id: f.id, caminho: pz.caminho.concat(f.name), pessoaPasta: pareceNomeDePessoa(f.name) || pz.pessoaPasta });
    else if (f.mimeType !== 'application/vnd.google-apps.shortcut') arqs.push(f);
  }
  await emParalelo(arqs.filter(f => doBloco(f.id)), pz);
}
if (nLote) await lote.commit();
if (MODO === 'bloco') {
  await db.doc('config/inv_blocos').set({ ['b' + SHARD]: { em: new Date().toISOString(), pendentes: pilha.length, novos: cont.novos, ocr: cont.ocr, erros: cont.erros || 0 } }, { merge: true });
  console.log(`::notice title=Bloco ${SHARD + 1} de ${NSH}::processados ${cont.novos} · OCR ${cont.ocr} · erros ${cont.erros || 0} · pastas pendentes ${pilha.length}`);
  process.exit(0);
}
// no job final: pendências e novos vêm dos blocos
let pendBlocos = pilha.length, novosBlocos = cont.novos;
if (MODO === 'publicar') { try { const b = (await db.doc('config/inv_blocos').get()).data() || {}; const v = Object.values(b); pendBlocos = Math.max(0, ...v.map(x => +x.pendentes || 0)); novosBlocos = v.reduce((a, x) => a + (+x.novos || 0), 0); cont.novos = novosBlocos; } catch (e) {} }

/* ---------- conferência das cópias: procura no DOCUMENTAÇÃO PORTAL um arquivo com o MESMO conteúdo (md5) ----------
   Só listagem do Drive (não lê o Firestore nem baixa nada). Cópia conferida = pode apagar a origem depois. */
const dest = new Map(); // md5 -> caminho no destino
async function varrerDestino(id, cam) {
  let filhos; try { filhos = await listarFilhosTodos(id); } catch (e) { return; }
  for (const f of filhos) {
    if (f.mimeType === 'application/vnd.google-apps.folder') await varrerDestino(f.id, cam.concat(f.name));
    else if (f.md5Checksum && !dest.has(f.md5Checksum)) dest.set(f.md5Checksum, cam.join(' / '));
  }
}
for (const id of IGNORAR) await varrerDestino(id, ['DOCUMENTAÇÃO PORTAL']);
const dec = new Map(); try { (await db.collection('drive_dec').get()).forEach(d => dec.set(d.id, d.data())); } catch (e) {}
const sit = (id, o) => {
  const d = dec.get(id) || {};
  if (o.md5 && dest.has(o.md5) && o.caminho && !String(o.caminho).startsWith('DOCUMENTAÇÃO PORTAL')) return 'pode_excluir';
  if (d.dec === 'excluir') return 'pode_excluir';
  if (d.dec === 'guardar') return 'guardar';
  // "pasta com nome de pessoa sem cadastro" só vale dentro das pastas de RH/Segurança/Mobilização; fora delas (ex.: arquivos do PC) fica para decidir
  if (o.destino === 'morto_semcad' && !/\b(RH|SEGURAN|MOBILIZA|ADMISS|FUNCION|COLABORADOR|EX.?FUNC|DEMITID|DESLIG|NOVATOS)/i.test(String(o.caminho || ''))) return 'decidir';
  if (o.acao === 'copiar' || ['pessoa', 'morto', 'morto_semcad'].includes(o.destino)) return o.md5 ? 'aguarda_copia' : 'conferir_manual';
  return 'decidir';
};
/* duplicados: mesmo conteúdo (md5) em mais de um lugar. Fica um principal (o que tem dono identificado, depois o caminho mais curto);
   os outros viram 'duplicado' e passam a 'pode_excluir' assim que o conteúdo estiver no DOCUMENTAÇÃO PORTAL. */
const grupos = new Map();
for (const [id, o] of ja) if (o.arquivo !== undefined && o.md5) { const g = grupos.get(o.md5) || []; g.push(id); grupos.set(o.md5, g); }
const principal = new Map(); let dupBytes = 0;
for (const [md5, g] of grupos) if (g.length > 1) {
  const pr = g.slice().sort((a, b) => { const A = ja.get(a), B = ja.get(b); return ((B.pkey ? 1 : 0) - (A.pkey ? 1 : 0)) || String(A.caminho || '').length - String(B.caminho || '').length; })[0];
  g.forEach(id => { if (id !== pr) { principal.set(id, pr); dupBytes += +ja.get(id).tam || 0; } });
}
const tot = { arquivos: 0, bytes: 0, via: {}, destino: {}, sit: {}, dup: principal.size, dupBytes, tipo: {} };
const L = [], LS = [];
for (const [id, o] of ja) {
  if (o.arquivo === undefined) continue;
  const ehDup = principal.has(id);
  const r = Object.assign({ id, area: SEG.has(o.tipo) ? 'Segurança' : 'RH' }, o, { sit: ehDup ? (dest.has(o.md5) ? 'pode_excluir' : 'duplicado') : sit(id, o), dupDe: ehDup ? principal.get(id) : undefined, copia: o.md5 && dest.has(o.md5) ? dest.get(o.md5) : '', dec: (dec.get(id) || {}).dec || '' });
  tot.arquivos++; tot.bytes += +o.tam || 0;
  [['via', o.via || '?'], ['destino', o.destino || '?'], ['sit', r.sit], ['tipo', o.tipo || 'OUTROS']].forEach(([k, v]) => tot[k][v] = (tot[k][v] || 0) + 1);
  (o.salario ? LS : L).push(r);
}
async function publicar(nome, lista) {
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(lista)), { level: 9 });
  const P0 = 900 * 1024, n = Math.max(1, Math.ceil(gz.length / P0));
  for (let i = 0; i < n; i++) await db.doc(`cache/${nome}_${i}`).set({ d: gz.subarray(i * P0, (i + 1) * P0) });
  for (let i = n; i < n + 20; i++) { const r = db.doc(`cache/${nome}_${i}`); if ((await r.get()).exists) await r.delete(); else break; }
  await db.doc(`cache/${nome}`).set({ em: admin.firestore.Timestamp.now(), partes: n, docs: lista.length, bytes: gz.length, versao: Date.now() });
}
await publicar('drivelista', L); await publicar('drivesal', LS);
/* histórico das rodadas (para o painel estimar quando a leitura e a cópia terminam) */
const estRef = db.doc('config/inventario_estado'); let ant = {}; try { ant = (await estRef.get()).data() || {}; } catch (e) { console.log('Sem leitura do estado (cota?)'); }
const hist = (ant.hist || []).concat([{ em: new Date().toISOString(), min: +((Date.now() - T0) / 6e4).toFixed(1), novos: cont.novos, vistos: MODO === 'publicar' ? tot.arquivos : cont.arquivos,
  pastasVistas: MODO === 'publicar' ? new Set([...ja.values()].map(o => o.caminho)).size : vistas.size, pastasPendentes: pendBlocos, pode: tot.sit.pode_excluir || 0, aguarda: tot.sit.aguarda_copia || 0, destino: dest.size }]).slice(-40);
await estRef.set({ lista: tot, destinoArquivos: dest.size, hist }, { merge: true });
// continua sozinho até terminar (o workflow dispara a próxima rodada); para se a rodada não leu nada novo
if (pendBlocos && novosBlocos > 0) fs.writeFileSync('continuar', '1');
console.log(`::notice title=Lista interna::arquivos ${tot.arquivos} · leitura ${JSON.stringify(tot.via)} · situacao ${JSON.stringify(tot.sit)} · copias no destino ${dest.size}`);
await db.doc('config/inventario_estado').set({ ultima: new Date().toISOString(), completo: !pendBlocos, pastasPendentes: pendBlocos, cont }, { merge: true });
console.log(`::notice title=Inventario::itens raiz ${R.length} · arquivos vistos ${cont.arquivos} · processados agora ${cont.novos} · ja feitos ${cont.pulados} · por CPF ${cont.cpf} · por nome ${cont.nome} · pasta sem cadastro ${cont.pasta} · sem identificacao ${cont.sem} · OCR ${cont.ocr} · erros ${cont.erros || 0} · pastas pendentes ${pilha.length}`);
console.log('Resumo:', JSON.stringify(cont), pilha.length ? `· faltam ${pilha.length} pastas (continua na próxima rodada)` : '· varredura completa');
