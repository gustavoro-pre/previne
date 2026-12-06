// PREVINE · Auditoria do faturamento: lê as planilhas de boletim/HH (anexos dos e-mails e pastas de medição do Drive) e guarda,
// de cada arquivo, os valores em dinheiro que aparecem e os totais, para casar com BRO e nota fiscal. Só lê. Log só com contagens.
import admin from 'firebase-admin';
import { google } from 'googleapis';
import ExcelJS from 'exceljs';
import zlib from 'zlib';
import { Readable } from 'stream';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] });
const drive = google.drive({ version: 'v3', auth }); google.options({ timeout: 90000 });
const A = { supportsAllDrives: true, includeItemsFromAllDrives: true };
const dorme = ms => new Promise(r => setTimeout(r, ms));
async function tenta(fn, n = 5) { for (let i = 0; ; i++) { try { return await fn(); } catch (e) { const c = e.code || (e.response && e.response.status); if (i >= n || ![403, 429, 500, 502, 503].includes(+c)) throw e; await dorme(1000 * 2 ** i); } } }
async function filhos(p) { const out = []; let pageToken; do { const r = await tenta(() => drive.files.list({ q: `'${p}' in parents and trashed = false`, pageSize: 1000, pageToken, fields: 'nextPageToken, files(id, name, mimeType, modifiedTime, size, md5Checksum)', ...A })); out.push(...(r.data.files || [])); pageToken = r.data.nextPageToken; } while (pageToken); return out; }
async function lista(q) { const out = []; let pageToken; do { const r = await tenta(() => drive.files.list({ q, pageSize: 1000, pageToken, fields: 'nextPageToken, files(id, name, mimeType, modifiedTime, size, md5Checksum)', corpora: 'allDrives', ...A })); out.push(...(r.data.files || [])); pageToken = r.data.nextPageToken; } while (pageToken); return out; }
async function baixa(id) { const r = await tenta(() => drive.files.get({ fileId: id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' })); return Buffer.from(r.data); }
async function lerCache(nome) { const m = (await db.collection('cache').doc(nome).get()).data(); if (!m || !m.partes) return null; const bufs = [];
  for (let k = 0; k < m.partes; k++) bufs.push(Buffer.from((await db.collection('cache').doc(nome + '_' + k).get()).data().d)); return JSON.parse(zlib.gunzipSync(Buffer.concat(bufs)).toString()); }
const est = (await db.doc('config/emails_estado').get()).data() || {}; const P = est.pastasAnexos || {};
const arqs = new Map();
for (const k of ['BM', 'APT', 'BRO']) if (P[k]) for (const f of await filhos(P[k])) if (/\.(xlsx|xlsm)$/i.test(f.name)) arqs.set(f.id, { ...f, origem: 'e-mail/' + k });
const dl = ((await lerCache('drivelista')) || []).filter(x => /\.(xlsx|xlsm)$/i.test(x.arquivo || '') && (x.mod || '') >= '2025-09' && /boletim|medi[cç][aã]o|\bHH\b|HHT|\bBM\b/i.test(x.arquivo || ''));
for (const x of dl) if (!arqs.has(x.id)) arqs.set(x.id, { id: x.id, name: x.arquivo, modifiedTime: x.mod, md5Checksum: x.md5, origem: 'Drive/' + (x.caminho || '').slice(0, 80) });
for (const f of await lista("(name contains 'Boletim' or name contains 'HH') and name contains '.xlsx' and modifiedTime > '2025-09-01T00:00:00' and trashed = false")) if (!arqs.has(f.id)) arqs.set(f.id, { ...f, origem: 'Drive' });
const cel = c => c && typeof c === 'object' && !(c instanceof Date) ? (c.result !== undefined ? c.result : c.text !== undefined ? c.text : (c.richText ? c.richText.map(x => x.text).join('') : '')) : c;
const vistos = new Set(); const out = []; let ok = 0, falha = 0, rep = 0;
for (const f of arqs.values()) {
  if (f.md5Checksum && vistos.has(f.md5Checksum)) { out.push({ id: f.id, nome: f.name, mod: f.modifiedTime, origem: f.origem, dup: f.md5Checksum }); rep++; continue; } if (f.md5Checksum) vistos.add(f.md5Checksum);
  if (+f.size > 15e6) continue;
  try { const wb = new ExcelJS.Workbook(); await Promise.race([wb.xlsx.load(await baixa(f.id)), new Promise((_, no) => setTimeout(() => no(new Error('tempo')), 60000))]);
    const vals = new Set(); const tot = []; const abas = []; const txt = [];
    for (const ws of wb.worksheets) { abas.push(ws.name); let n = 0;
      ws.eachRow({ includeEmpty: false }, (row, ri) => { if (ri > 4000) return; const R = row.values.slice(1, 60).map(cel);
        R.forEach((v, j) => { if (typeof v === 'number' && isFinite(v) && Math.abs(v) >= 300 && Math.abs(v) < 5e6 && vals.size < 4000) vals.add(Math.round(v * 100) / 100);
          if (typeof v === 'string' && /^\s*(valor\s+)?total/i.test(v)) { const nx = R.slice(j + 1).filter(x => typeof x === 'number' && x > 0); if (nx.length) tot.push([ws.name, v.trim().slice(0, 30), Math.round(nx[nx.length - 1] * 100) / 100]); }
          if (typeof v === 'string' && n < 40 && /contrato|pedido|m[eê]s|per[ií]odo|escopo|57000\d{5}|72002\d{5}|44008\d{5}/i.test(v)) { txt.push(v.trim().slice(0, 80)); n++; } }); }); }
    out.push({ id: f.id, nome: f.name, mod: f.modifiedTime, origem: f.origem, md5: f.md5Checksum, abas, vals: [...vals], tot: tot.slice(0, 60), txt: txt.slice(0, 60) }); ok++;
  } catch (e) { falha++; out.push({ id: f.id, nome: f.name, mod: f.modifiedTime, origem: f.origem, erro: String(e.message || e).slice(0, 60) }); }
}
console.log('planilhas:', arqs.size, '· lidas', ok, '· repetidas', rep, '· falhas', falha);
const RES = P._RES; const PASTA = 'application/vnd.google-apps.folder';
const pa = (await lista(`'${RES}' in parents and name = '_auditoria' and mimeType = '${PASTA}' and trashed = false`))[0];
const NOME = 'valores.json.gz'; const ex = (await lista(`'${pa.id}' in parents and name = '${NOME}' and trashed = false`))[0];
const media = { mimeType: 'application/gzip', body: Readable.from(zlib.gzipSync(Buffer.from(JSON.stringify(out)))) };
if (ex) await tenta(() => drive.files.update({ fileId: ex.id, media, supportsAllDrives: true })); else await tenta(() => drive.files.create({ requestBody: { name: NOME, parents: [pa.id] }, media, supportsAllDrives: true }));
console.log('::notice title=Valores das planilhas::' + ok + ' planilhas lidas');
