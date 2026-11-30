// PREVINE · Leitura dos e-mails exportados do Zoho (pasta "E-MAILS ZOHO" do Drive compartilhado).
// MODO=listar → lista os .zip (por conta/pasta) e escreve a matriz em $GITHUB_OUTPUT.
// MODO=ler    → baixa UM zip (ARQ_ID), abre os .eml/.mbox, monta o índice (data, de, para, assunto, anexos, tipo) e grava em cache/emails_<id>.
// MODO=juntar → junta os índices de todos os zips em cache/emails (sem repetir Message-ID) e grava o resumo em config/emails_estado.
// Repositório público: o log mostra só contagens.
import admin from 'firebase-admin';
import { google } from 'googleapis';
import { simpleParser } from 'mailparser';
import zlib from 'zlib';
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] });
const drive = google.drive({ version: 'v3', auth });
const A = { supportsAllDrives: true, includeItemsFromAllDrives: true };
const RAIZ = process.env.RAIZ || '1x7t4DUB2DJG8LmcxdzXlzOIDTfj_omct'; // E-MAILS ZOHO
const MODO = process.env.MODO || 'listar';
const PASTA = 'application/vnd.google-apps.folder';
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
async function filhos(pasta) {
  const out = []; let pageToken;
  do {
    const r = await tenta(() => drive.files.list({ q: `'${pasta}' in parents and trashed = false`, pageSize: 1000, pageToken, fields: 'nextPageToken, files(id, name, mimeType, size)', ...A }));
    out.push(...(r.data.files || [])); pageToken = r.data.nextPageToken;
  } while (pageToken);
  return out;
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

// ---------- classificação (assunto + nomes dos anexos + começo do texto) ----------
const TIPOS = [
  ['NF', /\b(nf-?e|nfs-?e|nota fiscal|danfe|nfse|xml da nota|fatura)\b/i],
  ['BOLETIM DE MEDIÇÃO', /\b(boletim|bm\s*\d|medi[cç][aã]o|folha de medi)/i],
  ['PEDIDO / CONTRATO', /\b(pedido de compra|purchase order|\bpo\s*\d|pedido\s*n|contrato|aditivo|ordem de compra|requisi[cç][aã]o)\b/i],
  ['PROPOSTA / ORÇAMENTO', /\b(proposta|or[cç]amento|cota[cç][aã]o|rfq|anexo ii)\b/i],
  ['ADMISSÃO', /\b(admiss|aso\b|atestado de sa[uú]de|ctps|contrato de experi|ficha de registro|ficha de empregado|esocial|exame admissional|vale.transporte)/i],
  ['DESLIGAMENTO', /\b(rescis|demiss|desligamento|aviso pr[eé]vio|trct|exame demissional)/i],
  ['FOLHA / PONTO', /\b(folha de pagamento|holerite|contracheque|recibo de pagamento|ponto|rhid|banco de horas|f[eé]rias|13[ºo°]|fgts|inss|guia)\b/i],
  ['TREINAMENTO / CERTIFICADO', /\b(certificado|treinamento|nr-?\s?\d{1,2}\b|integra[cç][aã]o|take care|safety|crc)/i],
  ['SEGURANÇA / EPI', /\b(epi\b|ficha de epi|apr\b|pt\b|permiss[aã]o de trabalho|acidente|incidente|quase.acidente|ordem de servi[cç]o)/i],
  ['APONTAMENTO / OM', /\b(apontamento|portalrdo|\bom\s*\d|ordem de manuten|roleta|sap)\b/i],
  ['FINANCEIRO', /\b(boleto|pagamento|cobran[cç]a|conta azul|transfer[eê]ncia|pix|comprovante|reembolso)\b/i],
];
const classe = s => { const t = []; for (const [n, re] of TIPOS) if (re.test(s)) t.push(n); return t.length ? t : ['OUTROS']; };
const end = a => (a && a.value || []).map(x => (x.address || '').toLowerCase()).filter(Boolean);

if (MODO === 'listar') {
  const zips = [];
  async function anda(id, cam) {
    for (const f of await filhos(id)) {
      if (f.mimeType === PASTA) await anda(f.id, cam.concat(f.name));
      else if (/\.(zip|eml|mbox)$/i.test(f.name)) zips.push({ id: f.id, nome: f.name, conta: cam[0] || '', pasta: cam.slice(1).join('/'), tam: +f.size || 0 });
    }
  }
  await anda(RAIZ, []);
  zips.sort((a, b) => b.tam - a.tam);
  await db.collection('config').doc('emails_estado').set({ zips: zips.map(z => ({ ...z })), listadoEm: new Date().toISOString() }, { merge: true });
  console.log(`zips: ${zips.length} · ${(zips.reduce((s, z) => s + z.tam, 0) / 1e9).toFixed(2)} GB`);
  const mat = JSON.stringify(zips.map(z => z.id));
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `ids=${mat}\n`);
}

if (MODO === 'ler') {
  const ID = process.env.ARQ_ID;
  const est = (await db.collection('config').doc('emails_estado').get()).data() || {};
  const z = (est.zips || []).find(x => x.id === ID) || { id: ID, conta: '', pasta: '' };
  const dir = '/tmp/em_' + ID; fs.mkdirSync(dir, { recursive: true });
  const arq = path.join(dir, 'a.bin');
  const res = await tenta(() => drive.files.get({ fileId: ID, alt: 'media', supportsAllDrives: true }, { responseType: 'stream' }));
  await new Promise((ok, err) => res.data.pipe(fs.createWriteStream(arq)).on('finish', ok).on('error', err));
  const ex = path.join(dir, 'x'); fs.mkdirSync(ex);
  if (/\.zip$/i.test(z.nome || '.zip')) execSync(`unzip -qq -o "${arq}" -d "${ex}" || true`, { stdio: 'ignore', maxBuffer: 1e9 });
  else fs.renameSync(arq, path.join(ex, z.nome || 'a.eml'));
  const arquivos = []; const anda = d => { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); const s = fs.statSync(p); if (s.isDirectory()) anda(p); else arquivos.push(p); } }; anda(ex);
  const ext = {}; arquivos.forEach(p => { const e = (path.extname(p) || '(sem)').toLowerCase(); ext[e] = (ext[e] || 0) + 1; });
  console.log('arquivos no zip por extensão:', JSON.stringify(ext));

  const msgs = []; let erros = 0;
  async function uma(buf, sub) {
    try {
      const m = await simpleParser(buf, { skipHtmlToText: false, skipTextLinks: true, skipImageLinks: true });
      const anexos = (m.attachments || []).filter(a => !a.related || /pdf|sheet|excel|word|zip|xml/i.test(a.contentType)).map(a => ({ n: a.filename || '', t: a.contentType || '', b: a.size || 0 }));
      const texto = String(m.text || '').replace(/\s+/g, ' ').trim();
      const base = [m.subject || '', anexos.map(a => a.n).join(' '), texto.slice(0, 1500)].join(' ');
      msgs.push({ id: m.messageId || '', d: m.date ? m.date.toISOString() : '', de: end(m.from)[0] || '', deN: (m.from && m.from.value && m.from.value[0] && m.from.value[0].name) || '',
        para: end(m.to).slice(0, 15), cc: end(m.cc).slice(0, 15), as: (m.subject || '').slice(0, 300), tx: texto.slice(0, 400), anx: anexos, tipo: classe(base),
        conta: z.conta, pasta: z.pasta || '', sub, zip: ID });
    } catch (e) { erros++; }
  }
  for (const p of arquivos) {
    const e = path.extname(p).toLowerCase(); const rel = path.relative(ex, path.dirname(p));
    if (e === '.eml' || e === '.msg' || e === '') { await uma(fs.readFileSync(p), rel); }
    else if (e === '.mbox' || /mbox/i.test(path.basename(p))) {
      const txt = fs.readFileSync(p, 'latin1'); const partes = txt.split(/\r?\n(?=From [^\r\n]* \d{4}\r?\n)/);
      for (const pt of partes) if (pt.trim()) await uma(Buffer.from(pt.replace(/^From [^\n]*\n/, ''), 'latin1'), rel);
    }
  }
  await gravarCache('emails_' + ID, msgs);
  const porTipo = {}; msgs.forEach(m => m.tipo.forEach(t => porTipo[t] = (porTipo[t] || 0) + 1));
  const nAnx = msgs.reduce((s, m) => s + m.anx.length, 0);
  const datas = msgs.map(m => m.d).filter(Boolean).sort();
  await db.collection('config').doc('emails_estado').set({ lidos: { [ID]: { msgs: msgs.length, erros, anexos: nAnx, porTipo, de: datas[0] || '', ate: datas[datas.length - 1] || '', em: new Date().toISOString() } } }, { merge: true });
  console.log(`mensagens: ${msgs.length} · erros: ${erros} · anexos: ${nAnx}`);
  console.log('por tipo:', JSON.stringify(porTipo));
}

if (MODO === 'juntar') {
  const est = (await db.collection('config').doc('emails_estado').get()).data() || {};
  const vistos = new Set(); const todos = []; let rep = 0;
  for (const z of est.zips || []) {
    const l = await lerCache('emails_' + z.id); if (!l) continue;
    for (const m of l) { const k = m.id || (m.d + m.de + m.as); if (vistos.has(k + '|' + m.conta)) { rep++; continue; } vistos.add(k + '|' + m.conta); todos.push(m); }
  }
  todos.sort((a, b) => (b.d || '').localeCompare(a.d || ''));
  await gravarCache('emails', todos);
  const res = { total: todos.length, repetidos: rep, porConta: {}, porTipo: {}, porAno: {}, anexos: 0, comAnexo: 0, remetentes: 0 };
  const rem = new Set();
  for (const m of todos) {
    res.porConta[m.conta + ' / ' + m.pasta] = (res.porConta[m.conta + ' / ' + m.pasta] || 0) + 1;
    m.tipo.forEach(t => res.porTipo[t] = (res.porTipo[t] || 0) + 1);
    const a = (m.d || '????').slice(0, 4); res.porAno[a] = (res.porAno[a] || 0) + 1;
    res.anexos += m.anx.length; if (m.anx.length) res.comAnexo++; rem.add(m.de);
  }
  res.remetentes = rem.size; res.em = new Date().toISOString();
  await db.collection('config').doc('emails_estado').set({ resumo: res }, { merge: true });
  console.log(JSON.stringify({ total: res.total, repetidos: rep, anexos: res.anexos, comAnexo: res.comAnexo, porTipo: res.porTipo, porAno: res.porAno }));
}
