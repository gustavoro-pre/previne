// PREVINE · Auditoria do faturamento: texto completo dos e-mails de medição, boletim e BRO (autorização de emissão de nota),
// para ligar cada nota fiscal à medição. MODO=ler (um zip, ARQ_ID) guarda em cache/aud_tx_<id>; MODO=juntar grava um arquivo no Drive.
// Só lê. Repositório público: o log mostra só contagens.
import admin from 'firebase-admin';
import { google } from 'googleapis';
import { simpleParser } from 'mailparser';
import zlib from 'zlib';
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { Readable } from 'stream';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] });
const drive = google.drive({ version: 'v3', auth });
const dorme = ms => new Promise(r => setTimeout(r, ms));
async function tenta(fn, n = 6) { for (let i = 0; ; i++) { try { return await fn(); } catch (e) { const c = e.code || (e.response && e.response.status); if (i >= n || ![403, 429, 500, 502, 503].includes(+c)) throw e; await dorme(1000 * 2 ** i); } } }
async function gravarCache(nome, obj) { const gz = zlib.gzipSync(Buffer.from(JSON.stringify(obj))); const P = 900000; const partes = Math.ceil(gz.length / P);
  for (let k = 0; k < partes; k++) await db.collection('cache').doc(nome + '_' + k).set({ d: gz.subarray(k * P, (k + 1) * P) }); await db.collection('cache').doc(nome).set({ partes, em: new Date().toISOString() }); }
async function lerCache(nome) { const m = (await db.collection('cache').doc(nome).get()).data(); if (!m || !m.partes) return null; const bufs = [];
  for (let k = 0; k < m.partes; k++) bufs.push(Buffer.from((await db.collection('cache').doc(nome + '_' + k).get()).data().d)); return JSON.parse(zlib.gunzipSync(Buffer.concat(bufs)).toString()); }
const est = (await db.doc('config/emails_estado').get()).data() || {};
const RX = /Emiss[aã]o Docto|URGENTE|\bBRO\b|Medi[cç][aã]o|\bBM\b|Boletim|Folha de Servi|Nota Fiscal|\bNF\b|faturamento|\bHH\b/i;
if (process.env.MODO === 'ler') {
  const ID = process.env.ARQ_ID; const z = (est.zips || []).find(x => x.id === ID) || { id: ID };
  const dir = '/tmp/em_' + ID; fs.mkdirSync(dir, { recursive: true }); const arq = path.join(dir, 'a.bin');
  const res = await tenta(() => drive.files.get({ fileId: ID, alt: 'media', supportsAllDrives: true }, { responseType: 'stream' }));
  await new Promise((ok, err) => res.data.pipe(fs.createWriteStream(arq)).on('finish', ok).on('error', err));
  const ex = path.join(dir, 'x'); fs.mkdirSync(ex);
  if (/\.zip$/i.test(z.nome || '.zip')) execSync(`unzip -qq -o "${arq}" -d "${ex}" || true`, { stdio: 'ignore', maxBuffer: 1e9 }); else fs.renameSync(arq, path.join(ex, z.nome || 'a.eml'));
  const arquivos = []; const anda = d => { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); const s = fs.statSync(p); if (s.isDirectory()) anda(p); else if (/\.eml$/i.test(n)) arquivos.push(p); } }; anda(ex);
  const out = []; let lidos = 0;
  for (const p of arquivos) {
    const fd = fs.openSync(p, 'r'); const cab = Buffer.alloc(16000); const n = fs.readSync(fd, cab, 0, 16000, 0); fs.closeSync(fd);
    const h = cab.subarray(0, n).toString('latin1'); const sm = h.match(/^Subject:([\s\S]*?)\r?\n(?=\S)/mi); let subj = sm ? sm[1] : '';
    try { subj = subj.replace(/=\?([^?]+)\?([BQ])\?([^?]*)\?=/gi, (_, cs, e, t) => e.toUpperCase() === 'B' ? Buffer.from(t, 'base64').toString(/utf/i.test(cs) ? 'utf8' : 'latin1') : t.replace(/_/g, ' ').replace(/=([0-9A-F]{2})/gi, (_, x) => String.fromCharCode(parseInt(x, 16)))); } catch (e) {}
    if (!RX.test(subj)) continue;
    try { const m = await simpleParser(fs.readFileSync(p), { skipTextLinks: true, skipImageLinks: true }); lidos++;
      const html = m.html ? String(m.html).replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<\/t[dh]>/gi, ' | ').replace(/<\/tr>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&[a-z#0-9]+;/gi, ' ') : '';
      const tx = (String(m.text || '').length > 80 ? String(m.text) : html).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
      const tab = /<table/i.test(m.html || '') ? html.replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim().slice(0, 5000) : '';
      const end = a => ((a && a.value) || []).map(x => (x.address || '').toLowerCase()).filter(Boolean);
      out.push({ id: m.messageId || '', d: m.date ? m.date.toISOString() : '', de: end(m.from)[0] || '', para: end(m.to).slice(0, 10), cc: end(m.cc).slice(0, 10), as: (m.subject || '').slice(0, 200),
        tx: tx.slice(0, 5000), tab: tab && !tx.includes(tab.slice(0, 60)) ? tab : '', anx: (m.attachments || []).filter(a => !a.related).map(a => a.filename || '').filter(Boolean).slice(0, 15), conta: z.conta || '' });
    } catch (e) {}
  }
  await gravarCache('aud_tx_' + ID, out); console.log('e-mails no zip:', arquivos.length, '· guardados', out.length);
}
if (process.env.MODO === 'juntar') {
  const todos = []; const vis = new Set(); for (const z of est.zips || []) { const c = await lerCache('aud_tx_' + z.id); for (const m of c || []) { const k = m.id || (m.d + m.as); if (vis.has(k)) continue; vis.add(k); todos.push(m); } }
  const RES = (est.pastasAnexos || {})._RES; const A = { supportsAllDrives: true, includeItemsFromAllDrives: true };
  const pa = (await drive.files.list({ q: `'${RES}' in parents and name = '_auditoria' and trashed = false`, fields: 'files(id)', ...A })).data.files[0];
  const NOME = 'emails_texto.json.gz'; const ex = (await drive.files.list({ q: `'${pa.id}' in parents and name = '${NOME}' and trashed = false`, fields: 'files(id)', ...A })).data.files[0];
  const media = { mimeType: 'application/gzip', body: Readable.from(zlib.gzipSync(Buffer.from(JSON.stringify(todos)))) };
  if (ex) await drive.files.update({ fileId: ex.id, media, supportsAllDrives: true }); else await drive.files.create({ requestBody: { name: NOME, parents: [pa.id] }, media, supportsAllDrives: true });
  console.log('::notice title=Texto dos e-mails de medição::' + todos.length + ' e-mails');
}
