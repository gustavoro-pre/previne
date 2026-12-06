// PREVINE · Auditoria do faturamento: junta os dados brutos para conferência (roleta/ponto/medição por pessoa e dia, lista por área,
// apontamentos do portalRDO linha a linha, boletins, índice dos e-mails e BROs) e grava pacotes .json.gz em E-MAILS ZOHO/_RESULTADOS/_auditoria.
// Só lê o portal e o Drive; não grava nada no portal. Não leva salário. Repositório público: o log mostra só contagens.
import admin from 'firebase-admin';
import { google } from 'googleapis';
import zlib from 'zlib';
import { Readable } from 'stream';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] });
const drive = google.drive({ version: 'v3', auth }); google.options({ timeout: 120000 });
const A = { supportsAllDrives: true, includeItemsFromAllDrives: true };
const dorme = ms => new Promise(r => setTimeout(r, ms));
async function tenta(fn, n = 6) { for (let i = 0; ; i++) { try { return await fn(); } catch (e) { const c = e.code || (e.response && e.response.status); if (i >= n || ![403, 429, 500, 502, 503].includes(+c)) throw e; await dorme(1000 * 2 ** i); } } }
async function lista(q) { const out = []; let pageToken; do { const r = await tenta(() => drive.files.list({ q, pageSize: 1000, pageToken, fields: 'nextPageToken, files(id, name, mimeType, modifiedTime, size, parents)', corpora: 'allDrives', ...A })); out.push(...(r.data.files || [])); pageToken = r.data.nextPageToken; } while (pageToken); return out; }
async function baixa(id) { const r = await tenta(() => drive.files.get({ fileId: id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' })); return Buffer.from(r.data); }
async function lerCache(nome) { const m = (await db.collection('cache').doc(nome).get()).data(); if (!m || !m.partes) return null; const bufs = [];
  for (let k = 0; k < m.partes; k++) bufs.push(Buffer.from((await db.collection('cache').doc(nome + '_' + k).get()).data().d)); return JSON.parse(zlib.gunzipSync(Buffer.concat(bufs)).toString()); }
const est = (await db.doc('config/emails_estado').get()).data() || {}; const RES = (est.pastasAnexos || {})._RES;
const PASTA = 'application/vnd.google-apps.folder';
let pastaAud = (await lista(`'${RES}' in parents and name = '_auditoria' and mimeType = '${PASTA}' and trashed = false`))[0];
if (!pastaAud) pastaAud = (await tenta(() => drive.files.create({ requestBody: { name: '_auditoria', mimeType: PASTA, parents: [RES] }, fields: 'id', supportsAllDrives: true }))).data;
async function grava(nome, obj) { const NOME = nome + '.json.gz'; const buf = zlib.gzipSync(Buffer.from(JSON.stringify(obj)));
  const ex = (await lista(`'${pastaAud.id}' in parents and name = '${NOME}' and trashed = false`))[0];
  const media = { mimeType: 'application/gzip', body: Readable.from(buf) };
  if (ex) await tenta(() => drive.files.update({ fileId: ex.id, media, supportsAllDrives: true })); else await tenta(() => drive.files.create({ requestBody: { name: NOME, parents: [pastaAud.id] }, media, supportsAllDrives: true }));
  console.log(nome, '·', (buf.length / 1024).toFixed(0), 'KB'); }
const PARTE = process.env.PARTE || 'tudo'; const quer = p => PARTE === 'tudo' || PARTE.split(',').includes(p);

// 1. med_mes (roleta, ponto, medição por pessoa e dia)
if (quer('med')) {
  const meses = []; for (let d = new Date('2025-10-01T12:00:00Z'); d.toISOString().slice(0, 7) <= '2026-12'; d.setUTCMonth(d.getUTCMonth() + 1)) meses.push(d.toISOString().slice(0, 7));
  const out = []; let nr = 0, np = 0, nm = 0;
  for (const mes of meses) { const q = await db.collection('med_mes').where('mes', '==', mes).get();
    for (const doc of q.docs) { const x = doc.data(); const dias = {};
      for (const [dd, d] of Object.entries(x.dias || {})) { const o = {};
        if (d.rol) { o.r = [d.rol.h || 0, d.rol.e || '', d.rol.s || '', d.rol.loc || '', d.rol.so1 ? 1 : 0, d.rol.neg || 0]; nr++; }
        if (d.pto) { o.p = d.pto; np++; }
        if (d.med) { o.m = d.med; nm++; }
        if (Object.keys(o).length) dias[dd] = o; }
      out.push({ mes, pn: x.pn, nome: x.nome || '', fid: x.fid || '', dias }); } }
  console.log('med_mes: docs', out.length, '· roleta', nr, '· ponto', np, '· medição', nm);
  await grava('med_mes', out);
  const ml = []; (await db.collection('med_lista').get()).forEach(d => ml.push({ id: d.id, ...d.data() }));
  const cfg = {}; (await db.collection('med_cfg').get()).forEach(d => cfg[d.id] = d.data());
  const F = []; (await db.collection('funcionarios').get()).forEach(d => { const f = d.data(); const o = { id: d.id };
    for (const k of Object.keys(f)) if (!/sal|remun|vencim|banco|^conta|pix|cpf|^rg|pis|ctps|nasc|ender|^mae|^pai|^tel|celular|email|foto|ocr|termo|depend/i.test(k) && (typeof f[k] !== 'object' || f[k] === null)) o[k] = f[k]; F.push(o); });
  console.log('med_lista', ml.length, '· funcionarios', F.length);
  await grava('pessoal', { med_lista: ml, med_cfg: cfg, funcionarios: F, analise: (await db.doc('config/analise_med').get()).data() || null, roleta_imp: (await db.doc('config/roleta_imp').get()).data() || null, medicao_imp: (await db.doc('config/medicao_imp').get()).data() || null });
}
// 2. portalRDO linha a linha
if (quer('rdo')) {
  const csvs = (await lista("name contains 'Acompanhamento' and trashed = false")).filter(f => /\.(csv|txt)$/i.test(f.name) && /apontamentos/i.test(f.name));
  const visto = new Set(); const rows = []; let cab = null; const arqs = [];
  for (const f of csvs) { let t = (await baixa(f.id)).toString('utf8'); const L = t.replace(/^﻿/, '').split(/\r?\n/);
    const h = L[0].split(';').map(s => s.replace(/"/g, '').trim()); if (h.indexOf('Status') < 0) continue; if (!cab) cab = h; let n = 0;
    for (const ln of L.slice(1)) { const c = ln.split(';').map(s => s.replace(/^"|"$/g, '').trim()); if (!c[0]) continue; const o = {}; h.forEach((k, i) => o[k] = c[i]);
      const k = [o['Data'], o['PN'], o['N° Documento'], o['N° Item'], o['Hora Início'], o['Status'], o['RDS']].join('|'); if (visto.has(k)) continue; visto.add(k);
      rows.push(cab.map(k => (o[k] || '').slice(0, 160))); n++; }
    arqs.push({ nome: f.name, mod: f.modifiedTime, novas: n }); }
  console.log('portalRDO: arquivos', csvs.length, '· linhas', rows.length);
  await grava('portalrdo', { cab, rows, arqs });
}
// 3. boletins e HH
if (quer('bol')) {
  const B = []; (await db.collection('bm_import').get()).forEach(d => B.push({ id: d.id, ...d.data() }));
  const H = []; (await db.collection('hh_import').get()).forEach(d => H.push({ id: d.id, ...d.data() }));
  const P = []; try { (await db.collection('pedidos').get()).forEach(d => P.push({ id: d.id, ...d.data() })); } catch (e) {}
  console.log('boletins', B.length, '· HH', H.length, '· pedidos', P.length);
  await grava('boletins', { bm: B, hh: H, pedidos: P });
}
// 4. e-mails (índice) e BROs
if (quer('mail')) {
  const todos = (await lerCache('emails')) || []; const sel = todos.filter(m => (m.d || '') >= '2025-09-01');
  const BRO = [], FIN = []; for (const z of est.zips || []) { const c = await lerCache('emails_l2_' + z.id); if (c) { BRO.push(...c.bro); } }
  console.log('e-mails', todos.length, '· desde set/25', sel.length, '· BRO', BRO.length);
  await grava('emails', sel); await grava('bros', BRO);
  const dl = ((await lerCache('drivelista')) || []).filter(x => /ROLETA|PONTO|MEDICAO|LISTA FUNC|BOLETIM|HH/i.test((x.tipo || '') + ' ' + (x.nome || x.n || '')));
  console.log('arquivos do Drive ligados à medição:', dl.length); await grava('drive_med', dl);
}

// 5. listas de funcionários por área (xlsx) e folhas de ponto do RHiD (PDF → texto)
if (quer('lst')) {
  const ExcelJS = (await import('exceljs')).default;
  const fs2 = (await lista("name contains 'LISTA' and name contains 'FUNCION' and trashed = false")).filter(f => /\.xlsx$/i.test(f.name) && !/^~\$/.test(f.name));
  const out = [];
  for (const f of fs2) { try { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await baixa(f.id)); const abas = {};
      for (const ws of wb.worksheets) { if (/sal[aá]rio/i.test(ws.name)) continue; const R = []; ws.eachRow({ includeEmpty: false }, row => { if (R.length < 600) R.push(row.values.slice(1, 30).map(c => c && typeof c === 'object' && !(c instanceof Date) ? (c.result !== undefined ? c.result : c.text !== undefined ? c.text : (c.richText ? c.richText.map(x => x.text).join('') : '')) : (c instanceof Date ? c.toISOString().slice(0, 10) : c))); }); abas[ws.name] = R; }
      out.push({ id: f.id, nome: f.name, mod: f.modifiedTime, abas }); } catch (e) { out.push({ id: f.id, nome: f.name, erro: String(e.message || e).slice(0, 100) }); } }
  console.log('listas de funcionários:', out.length); await grava('listas', out);
}
if (quer('pto')) {
  const { execFileSync } = await import('child_process'); const fsn = await import('fs');
  const dl = ((await lerCache('drivelista')) || []).filter(x => x.tipo === 'PONTO' && /PONTO - |RH \/ PONTO|rhid/i.test((x.caminho || '') + ' ' + (x.arquivo || '')) && /\.(pdf|csv)$/i.test(x.arquivo || ''));
  const out = []; let ok = 0, falha = 0; const md5 = new Set();
  for (const x of dl) { if (x.md5 && md5.has(x.md5)) continue; if (x.md5) md5.add(x.md5);
    try { const buf = await baixa(x.id); let t = '';
      if (/\.csv$/i.test(x.arquivo)) t = buf.toString('utf8'); else { fsn.writeFileSync('/tmp/_p.pdf', buf); t = execFileSync('pdftotext', ['-layout', '/tmp/_p.pdf', '-'], { maxBuffer: 1 << 26 }).toString(); }
      out.push({ id: x.id, arq: x.arquivo, cam: x.caminho, pn: x.pnome || '', t: t.slice(0, 60000) }); ok++; } catch (e) { falha++; } }
  console.log('folhas de ponto: arquivos', dl.length, '· lidas', ok, '· falhas', falha); await grava('ponto', out);
}
console.log('::notice title=Auditoria do faturamento::pacotes gravados em _RESULTADOS/_auditoria');
