// PREVINE · Anexos dos e-mails exportados do Zoho → pastas do Drive compartilhado (E-MAILS ZOHO/_ANEXOS/...) + índice.
// MODO=preparar → cria as pastas fixas e lista os zips (matriz).
// MODO=ler      → um zip (ARQ_ID): separa boletins/HH, certificados e documentos de funcionários, desligamentos, financeiro/NF,
//                 apontamentos e e-mails do BRO; sobe os anexos (sem repetir conteúdo) e grava o índice em cache/emails_anx_<id>.
// MODO=juntar   → junta os índices e sobe a planilha "Índice dos anexos dos e-mails.xlsx" em E-MAILS ZOHO/_RESULTADOS.
// Nada é apagado. Repositório público: o log mostra só contagens.
import admin from 'firebase-admin';
import { google } from 'googleapis';
import { simpleParser } from 'mailparser';
import ExcelJS from 'exceljs';
import zlib from 'zlib';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Readable } from 'stream';
import { execSync } from 'child_process';

const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore(); db.settings({ ignoreUndefinedProperties: true });
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] });
const drive = google.drive({ version: 'v3', auth });
const A = { supportsAllDrives: true, includeItemsFromAllDrives: true };
const RAIZ = process.env.RAIZ || '1x7t4DUB2DJG8LmcxdzXlzOIDTfj_omct'; // E-MAILS ZOHO
const MODO = process.env.MODO || 'preparar';
const PASTA = 'application/vnd.google-apps.folder';
const CATS = { BM: 'BOLETINS E HH', DOC: 'CERTIFICADOS E DOCUMENTOS DE FUNCIONÁRIOS', DESL: 'DESLIGAMENTOS (RESTRITO)', FIN: 'FINANCEIRO E NF', APT: 'APONTAMENTOS', BRO: 'BRO' };
const dorme = ms => new Promise(r => setTimeout(r, ms));
async function tenta(fn, n = 7) {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) {
      const c = e.code || (e.response && e.response.status);
      if (i >= n || ![403, 429, 500, 502, 503].includes(+c)) throw e;
      await dorme(Math.min(60000, 1000 * 2 ** i + Math.random() * 1000));
    }
  }
}
async function filhos(pasta, campos = 'id, name, mimeType, size, md5Checksum') {
  const out = []; let pageToken;
  do {
    const r = await tenta(() => drive.files.list({ q: `'${pasta}' in parents and trashed = false`, pageSize: 1000, pageToken, fields: `nextPageToken, files(${campos})`, ...A }));
    out.push(...(r.data.files || [])); pageToken = r.data.nextPageToken;
  } while (pageToken);
  return out;
}
async function garantir(pai, nome) {
  const ex = (await filhos(pai, 'id, name, mimeType')).find(f => f.mimeType === PASTA && f.name === nome);
  if (ex) return ex.id;
  return (await tenta(() => drive.files.create({ requestBody: { name: nome, mimeType: PASTA, parents: [pai] }, fields: 'id', supportsAllDrives: true }))).data.id;
}
async function gravarCache(nome, obj) {
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(obj))); const P = 900000; const partes = Math.ceil(gz.length / P);
  for (let k = 0; k < partes; k++) await db.collection('cache').doc(nome + '_' + k).set({ d: gz.subarray(k * P, (k + 1) * P) });
  await db.collection('cache').doc(nome).set({ partes, em: new Date().toISOString() });
}
async function lerCache(nome) {
  const m = (await db.collection('cache').doc(nome).get()).data(); if (!m) return null;
  const bufs = []; for (let k = 0; k < m.partes; k++) bufs.push(Buffer.from((await db.collection('cache').doc(nome + '_' + k).get()).data().d));
  return JSON.parse(zlib.gunzipSync(Buffer.concat(bufs)).toString());
}
const norm = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const limpa = s => String(s || '').replace(/[\\/:*?"<>|\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
const end = a => (a && a.value || []).map(x => (x.address || '').toLowerCase()).filter(Boolean);

// ---------- regras ----------
const R = {
  BM: /\b(boletim|bm\b|bm ?\d|hh\b|homem.hora|medi[cç][aã]o|folha de medi)/i,
  DOC: /\b(certificad|treinamento|nr.?\s?\d{1,2}\b|integra[cç][aã]o|take care|safety|crc\b|aso\b|atestado de sa[uú]de|exame (admissional|peri[oó]dico)|ctps|carteira de trabalho|rg\b|cpf\b|cnh\b|comprovante de resid|t[ií]tulo de eleitor|reservista|certid[aã]o|pis\b|diploma|curr[ií]culo|ficha de (registro|empregado|epi)|termo de (responsabilidade|epi)|contrato de experi)/i,
  DESL: /\b(rescis|demiss|desligamento|aviso pr[eé]vio|trct|exame demissional|homologa)/i,
  FIN: /\b(nf-?e|nfs-?e|nota fiscal|danfe|nfse|fatura|boleto|cobran[cç]a|vencimento|pagamento|comprovante de pagamento|recibo|condom[ií]nio|aluguel|internet|telefon|energia|conta de (luz|[aá]gua)|mensalidade|assinatura|plano)\b/i,
  APT: /\b(apontamento|portalrdo|rdo\b|ordem de manuten|\bom\s*\d{6,}|roleta|ponto eletr|rhid)/i,
  BRO: /\bBRO\b/,
};
const FORN = [['Internet / telefonia', /\b(vivo|claro|tim\b|oi\b|net\b|fibra|internet|provedor|telecom|telefonia|algar|brisanet|sky)\b/i],
  ['Condomínio', /condom[ií]nio/i], ['Aluguel', /aluguel|locat[aá]ri|imobili[aá]ria/i], ['Energia', /\b(light|enel|energia el[eé]trica|cemig|ampla)\b/i],
  ['Água', /\b(saae|cedae|[aá]guas do|saneamento)\b/i], ['Software / assinatura', /\b(google|microsoft|zoho|adobe|conta ?azul|autodesk|office 365|aws|github|openai|anthropic|claude|dropbox|canva)\b/i],
  ['Impostos / guias', /\b(das\b|darf|gps\b|fgts|iss\b|inss|simples nacional|receita federal|prefeitura)\b/i], ['Combustível / veículos', /\b(combust|posto|ipva|licenciamento|ped[aá]gio|sem parar|veloe|multa)\b/i],
  ['Saúde / benefícios', /\b(unimed|amil|bradesco sa[uú]de|plano de sa[uú]de|odonto|vale.?(alimenta|refei)|alelo|sodexo|ticket|vr\b)\b/i],
  ['Cliente (faturamento)', /arcelor|mittal/i], ['Contabilidade', /contab/i]];
const fornCat = s => { for (const [n, re] of FORN) if (re.test(s)) return n; return 'Outros'; };
const VALID = [[/NR.?\s?10\b.*SEP|SEP\b/i, 'NR-10 SEP', 24], [/NR.?\s?10\b/i, 'NR-10', 24], [/NR.?\s?35\b/i, 'NR-35', 24], [/NR.?\s?33\b/i, 'NR-33', 12], [/NR.?\s?34\b/i, 'NR-34', 12],
  [/NR.?\s?12\b/i, 'NR-12', 24], [/NR.?\s?11\b/i, 'NR-11', 12], [/NR.?\s?18\b/i, 'NR-18', 12], [/NR.?\s?20\b/i, 'NR-20', 12], [/NR.?\s?06\b|NR.?\s?6\b/i, 'NR-06', 0],
  [/NR.?\s?05\b|CIPA/i, 'NR-05', 12], [/NR.?\s?23\b|brigad/i, 'NR-23', 12], [/NR.?\s?01\b|NR.?\s?1\b/i, 'NR-01', 24], [/take care/i, 'TAKE CARE', 12], [/safety/i, 'SAFETY', 12],
  [/integra[cç][aã]o/i, 'INTEGRAÇÃO', 12], [/\baso\b|atestado de sa[uú]de/i, 'ASO', 12], [/\bcrc\b/i, 'CRC', 12],
  [/ctps|carteira de trabalho/i, 'CTPS', 0], [/\bcnh\b/i, 'CNH', 0], [/\brg\b|identidade/i, 'RG', 0], [/\bcpf\b/i, 'CPF', 0], [/certid[aã]o/i, 'CERTIDÃO', 0],
  [/resid[eê]ncia/i, 'COMPROVANTE DE RESIDÊNCIA', 0], [/ficha de epi|termo de epi/i, 'FICHA / TERMO DE EPI', 0], [/curr[ií]culo/i, 'CURRÍCULO', 0], [/certificad/i, 'CERTIFICADO', 12]];
const tipoDoc = s => { for (const [re, n, m] of VALID) if (re.test(s)) return { tipo: n, meses: m }; return { tipo: 'DOCUMENTO', meses: 0 }; };
function datasBR(s) { const out = []; const re = /\b(\d{1,2})[\/.](\d{1,2})[\/.](20\d\d)\b/g; let m; while ((m = re.exec(s))) { const d = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; if (+m[2] >= 1 && +m[2] <= 12 && +m[1] <= 31) out.push(d); } return out; }
const hoje = new Date().toISOString().slice(0, 10);
const addMeses = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); };
let TEM_PDFTOTEXT = true; try { execSync('which pdftotext', { stdio: 'ignore' }); } catch { TEM_PDFTOTEXT = false; }
function pdfTexto(buf) { if (!TEM_PDFTOTEXT) return ''; const f = '/tmp/_p_' + crypto.randomBytes(4).toString('hex') + '.pdf'; fs.writeFileSync(f, buf);
  try { return execSync(`pdftotext -l 3 -q "${f}" -`, { maxBuffer: 2e7, timeout: 30000 }).toString(); } catch { return ''; } finally { try { fs.unlinkSync(f); } catch {} } }

if (MODO === 'preparar') {
  const anx = await garantir(RAIZ, '_ANEXOS'); const pastas = {};
  for (const [k, n] of Object.entries(CATS)) pastas[k] = await garantir(anx, n);
  pastas._RES = await garantir(RAIZ, '_RESULTADOS');
  const est = (await db.collection('config').doc('emails_estado').get()).data() || {};
  await db.collection('config').doc('emails_estado').set({ pastasAnexos: pastas }, { merge: true });
  const ids = (est.zips || []).map(z => z.id);
  console.log(`pastas prontas · zips: ${ids.length} · pdftotext: ${TEM_PDFTOTEXT}`);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `ids=${JSON.stringify(ids)}\n`);
}

if (MODO === 'ler') {
  const ID = process.env.ARQ_ID;
  const est = (await db.collection('config').doc('emails_estado').get()).data() || {};
  const P = est.pastasAnexos; const z = (est.zips || []).find(x => x.id === ID) || { id: ID };
  // funcionários (todos, inclusive desligados) para identificar a pessoa
  const F = (await db.collection('funcionarios').get()).docs.map(d => { const f = d.data(); const n = norm(f.nome); const t = n.split(' ').filter(x => x.length > 2 && !['DOS', 'DAS', 'DES'].includes(x));
    return { id: d.id, nome: f.nome || '', n, cpf: String(f.cpf || '').replace(/\D/g, ''), ativo: f.ativo !== false, pri: t[0] || '', ult: t[t.length - 1] || '', t }; }).filter(f => f.n);
  const pessoa = (texto, nomeArq) => {
    const dig = String(texto).replace(/[.\-\s]/g, ''); for (const f of F) if (f.cpf.length === 11 && dig.includes(f.cpf)) return f;
    const N = ' ' + norm(nomeArq + ' ' + texto) + ' '; let best = null, bs = 0;
    for (const f of F) { if (N.includes(' ' + f.n + ' ')) return f; if (f.t.length >= 2 && N.includes(' ' + f.pri + ' ') && N.includes(' ' + f.ult + ' ')) { const s = f.t.filter(x => N.includes(' ' + x + ' ')).length; if (s > bs) { bs = s; best = f; } } }
    return bs >= 2 ? best : null;
  };
  // o que já existe em cada pasta (md5) para não repetir
  const md5s = {}; for (const k of Object.keys(CATS)) md5s[k] = new Set((await filhos(P[k])).map(f => f.md5Checksum).filter(Boolean));
  const dir = '/tmp/em_' + ID; fs.mkdirSync(dir, { recursive: true }); const arq = path.join(dir, 'a.bin');
  const res = await tenta(() => drive.files.get({ fileId: ID, alt: 'media', supportsAllDrives: true }, { responseType: 'stream' }));
  await new Promise((ok, err) => res.data.pipe(fs.createWriteStream(arq)).on('finish', ok).on('error', err));
  const ex = path.join(dir, 'x'); fs.mkdirSync(ex); execSync(`unzip -qq -o "${arq}" -d "${ex}" || true`, { stdio: 'ignore' }); fs.unlinkSync(arq);
  const arquivos = []; const anda = d => { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (fs.statSync(p).isDirectory()) anda(p); else if (/\.eml$/i.test(n)) arquivos.push(p); } }; anda(ex);
  const linhas = []; const cont = { msgs: 0, sel: 0, subidos: 0, repetidos: 0, erros: 0 };
  async function subir(cat, nome, buf, mime) {
    const md5 = crypto.createHash('md5').update(buf).digest('hex');
    if (md5s[cat].has(md5)) { cont.repetidos++; return { md5, novo: false }; }
    md5s[cat].add(md5);
    const r = await tenta(() => drive.files.create({ requestBody: { name: nome, parents: [P[cat]] }, media: { mimeType: mime || 'application/octet-stream', body: Readable.from(buf) }, fields: 'id', supportsAllDrives: true }));
    cont.subidos++; return { md5, novo: true, id: r.data.id };
  }
  for (const p of arquivos) {
    let m; try { m = await simpleParser(fs.readFileSync(p)); } catch { cont.erros++; continue; }
    cont.msgs++;
    const assunto = m.subject || ''; const texto = String(m.text || '').replace(/\s+/g, ' ').trim(); const d = m.date ? m.date.toISOString().slice(0, 10) : '';
    const de = end(m.from)[0] || ''; const deN = (m.from && m.from.value && m.from.value[0] && m.from.value[0].name) || '';
    const anexos = (m.attachments || []).filter(a => a.size > 0 && !(/^image\//.test(a.contentType) && (a.related || a.size < 30000)));
    const nomesAnx = anexos.map(a => a.filename || '').join(' ');
    const base = assunto + ' ' + nomesAnx + ' ' + texto.slice(0, 3000);
    const cats = Object.keys(R).filter(k => R[k].test(k === 'BRO' ? assunto + ' ' + nomesAnx + ' ' + texto : base));
    if (!cats.length) continue; cont.sel++;
    const comum = { data: d, de, deN, assunto: assunto.slice(0, 250), conta: z.conta || '', pasta: z.pasta || '', msgId: m.messageId || '' };
    if (cats.includes('BRO')) {
      linhas.push({ cat: 'BRO', ...comum, para: end(m.to).join(', ').slice(0, 300), texto: texto.slice(0, 2500), anexos: nomesAnx.slice(0, 300) });
      for (const a of anexos) { const s = await subir('BRO', limpa(`${d} - ${a.filename || 'anexo'}`), a.content, a.contentType); linhas.push({ cat: 'BRO-ANEXO', ...comum, arquivo: a.filename, md5: s.md5, novo: s.novo }); }
    }
    if (cats.includes('FIN')) {
      const val = (texto.match(/R\$\s*([\d.]{1,12},\d{2})/) || [])[1] || ''; const venc = (texto.match(/venc[a-zç]*\W{0,5}(\d{2}\/\d{2}\/\d{4})/i) || [])[1] || '';
      const nf = (base.match(/\b(?:nf-?e?|nfs-?e|nota fiscal)\D{0,15}(\d{3,9})/i) || [])[1] || '';
      linhas.push({ cat: 'FINANCEIRO', ...comum, fornecedor: deN || de, categoria: fornCat(de + ' ' + deN + ' ' + assunto + ' ' + texto.slice(0, 800)), valor: val, vencimento: venc, nf, anexos: nomesAnx.slice(0, 300), texto: texto.slice(0, 400) });
      for (const a of anexos) if (/pdf|xml|image|sheet|excel/i.test(a.contentType) || /\.(pdf|xml|xlsx?|jpe?g|png)$/i.test(a.filename || '')) await subir('FIN', limpa(`${d} - ${deN || de} - ${a.filename || 'anexo'}`), a.content, a.contentType);
    }
    for (const a of anexos) {
      const fn = a.filename || 'anexo'; const ehPlan = /\.(xlsx|xlsm|xls)$/i.test(fn);
      if (cats.includes('BM') && ehPlan && R.BM.test(fn + ' ' + assunto)) {
        const s = await subir('BM', limpa(fn), a.content, a.contentType); // nome original: o leitor de boletins (bm-drive) usa o nome
        linhas.push({ cat: 'BOLETIM/HH', ...comum, arquivo: fn, md5: s.md5, novo: s.novo });
      }
      if (cats.includes('APT') && (ehPlan || /\.(pdf|csv)$/i.test(fn))) { const s = await subir('APT', limpa(`${d} - ${fn}`), a.content, a.contentType); linhas.push({ cat: 'APONTAMENTO', ...comum, arquivo: fn, md5: s.md5, novo: s.novo }); }
      const ehDoc = /\.(pdf|jpe?g|png|heic|tiff?)$/i.test(fn) || /pdf|image/.test(a.contentType);
      if ((cats.includes('DOC') || cats.includes('DESL')) && ehDoc) {
        const txt = /pdf/i.test(a.contentType) || /\.pdf$/i.test(fn) ? pdfTexto(a.content) : '';
        const fp = pessoa(txt + ' ' + assunto, fn); const td = tipoDoc(fn + ' ' + assunto + ' ' + txt.slice(0, 1500));
        const ds = datasBR(txt).filter(x => x <= hoje).sort(); const emis = ds.length ? ds[ds.length - 1] : '';
        const vEsc = (txt.match(/validade\D{0,20}(\d{1,2}\/\d{1,2}\/20\d\d)/i) || [])[1]; const valid = vEsc ? datasBR(vEsc)[0] : (emis && td.meses ? addMeses(emis, td.meses) : '');
        const desl = cats.includes('DESL') && R.DESL.test(fn + ' ' + assunto + ' ' + txt.slice(0, 1500));
        const cat = desl ? 'DESL' : 'DOC';
        const nome = limpa(`${fp ? fp.nome : '_SEM IDENTIFICAÇÃO'} - ${td.tipo} - ${emis || d} - ${fn}`);
        const s = await subir(cat, nome, a.content, a.contentType);
        linhas.push({ cat: desl ? 'DESLIGAMENTO' : 'DOCUMENTO', ...comum, arquivo: fn, pessoa: fp ? fp.nome : '', funcId: fp ? fp.id : '', ativo: fp ? fp.ativo : '', tipoDoc: td.tipo,
          emissao: emis, validade: valid, situacao: !valid ? (td.meses ? 'sem data' : 'documento') : valid >= hoje ? 'válido' : 'vencido (histórico)', md5: s.md5, novo: s.novo });
      }
    }
  }
  await gravarCache('emails_anx_' + ID, linhas);
  const porCat = {}; linhas.forEach(l => porCat[l.cat] = (porCat[l.cat] || 0) + 1);
  await db.collection('config').doc('emails_estado').set({ anexosLidos: { [ID]: { ...cont, porCat, em: new Date().toISOString() } } }, { merge: true });
  console.log(`mensagens ${cont.msgs} · selecionadas ${cont.sel} · anexos subidos ${cont.subidos} · repetidos ${cont.repetidos} · erros ${cont.erros}`);
  console.log('linhas por categoria:', JSON.stringify(porCat));
}

if (MODO === 'juntar') {
  const est = (await db.collection('config').doc('emails_estado').get()).data() || {};
  const todos = []; for (const z of est.zips || []) { const l = await lerCache('emails_anx_' + z.id); if (l) todos.push(...l); }
  // tira repetições do mesmo e-mail (mesma mensagem em mais de um zip)
  const vis = new Set(); const L = todos.filter(l => { const k = [l.cat, l.msgId, l.arquivo || '', l.md5 || ''].join('|'); if (vis.has(k)) return false; vis.add(k); return true; });
  await gravarCache('emails_anx', L);
  const wb = new ExcelJS.Workbook();
  const aba = (nome, cols, rows) => { const ws = wb.addWorksheet(nome); ws.columns = cols.map(([h, k, w]) => ({ header: h, key: k, width: w || 18 }));
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }; ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };
    rows.sort((a, b) => String(b.data).localeCompare(String(a.data))).forEach(r => ws.addRow(r)); ws.autoFilter = { from: 'A1', to: { row: 1, column: cols.length } }; ws.views = [{ state: 'frozen', ySplit: 1 }]; };
  const C = (...x) => x;
  aba('Boletins e HH', [C('Data', 'data', 11), C('Arquivo', 'arquivo', 50), C('Assunto', 'assunto', 50), C('De', 'de', 28), C('Conta', 'conta', 28)], L.filter(l => l.cat === 'BOLETIM/HH'));
  aba('Financeiro', [C('Data', 'data', 11), C('Fornecedor', 'fornecedor', 30), C('Categoria', 'categoria', 20), C('Valor (R$)', 'valor', 12), C('Vencimento', 'vencimento', 12), C('NF', 'nf', 10), C('Assunto', 'assunto', 50), C('Anexos', 'anexos', 40), C('De', 'de', 28), C('Conta', 'conta', 28), C('Trecho', 'texto', 60)], L.filter(l => l.cat === 'FINANCEIRO'));
  aba('Documentos de funcionários', [C('Pessoa', 'pessoa', 34), C('Ativo', 'ativo', 7), C('Tipo', 'tipoDoc', 18), C('Emissão', 'emissao', 11), C('Validade', 'validade', 11), C('Situação', 'situacao', 16), C('Arquivo', 'arquivo', 40), C('Data do e-mail', 'data', 11), C('Assunto', 'assunto', 45), C('De', 'de', 28)], L.filter(l => l.cat === 'DOCUMENTO'));
  aba('Desligamentos', [C('Pessoa', 'pessoa', 34), C('Tipo', 'tipoDoc', 18), C('Arquivo', 'arquivo', 40), C('Data do e-mail', 'data', 11), C('Assunto', 'assunto', 45), C('De', 'de', 28)], L.filter(l => l.cat === 'DESLIGAMENTO'));
  aba('Apontamentos', [C('Data', 'data', 11), C('Arquivo', 'arquivo', 45), C('Assunto', 'assunto', 50), C('De', 'de', 28)], L.filter(l => l.cat === 'APONTAMENTO'));
  aba('BRO', [C('Data', 'data', 11), C('Assunto', 'assunto', 50), C('De', 'de', 28), C('Para', 'para', 40), C('Anexos', 'anexos', 40), C('Texto', 'texto', 100), C('Conta', 'conta', 28)], L.filter(l => l.cat === 'BRO'));
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  const P = est.pastasAnexos; const NOME = 'Índice dos anexos dos e-mails.xlsx';
  const ex = (await filhos(P._RES)).find(f => f.name === NOME);
  const media = { mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', body: Readable.from(buf) };
  if (ex) await tenta(() => drive.files.update({ fileId: ex.id, media, supportsAllDrives: true }));
  else await tenta(() => drive.files.create({ requestBody: { name: NOME, parents: [P._RES] }, media, fields: 'id', supportsAllDrives: true }));
  const porCat = {}; L.forEach(l => porCat[l.cat] = (porCat[l.cat] || 0) + 1);
  const docs = L.filter(l => l.cat === 'DOCUMENTO'); const sit = {}; docs.forEach(l => sit[l.situacao] = (sit[l.situacao] || 0) + 1);
  console.log('linhas:', JSON.stringify(porCat)); console.log('documentos por situação:', JSON.stringify(sit), '· com pessoa:', docs.filter(l => l.pessoa).length);
}
