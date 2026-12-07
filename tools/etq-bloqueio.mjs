// PREVINE · Etiquetas de bloqueio das admissões em aberto (mesmo desenho de carteirinhas/cart.js), em PDF A4, 2 por folha.
// Grava o PDF numa pasta restrita do Drive compartilhado (tem foto e nome de pessoas). Log só com contagens. IDS opcional = ids de admissão separados por vírgula.
import admin from 'firebase-admin'; import { google } from 'googleapis'; import fs from 'fs';
import { createCanvas, loadImage } from '@napi-rs/canvas'; import { PDFDocument } from 'pdf-lib'; import { Readable } from 'stream';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
const str = v => v == null ? '' : String(v);
const COPIAS = +process.env.COPIAS || 2, PX = 12, FW = 90, FH = 135, AZ = '#2f5597';
const ids = str(process.env.IDS).split(',').map(s => s.trim()).filter(Boolean);
let adms = (await db.collection('admissoes').where('status', '==', 'aberto').get()).docs.map(d => ({ id: d.id, ...d.data() }));
if (ids.length) adms = adms.filter(a => ids.includes(a.id));
adms.sort((a, b) => str(a.nome).localeCompare(str(b.nome), 'pt'));
const cfg = (await db.doc('cart_cfg/geral').get()).data() || {}; const TEL = cfg.telefone || '(24) 98855-7273';
let logoSrc = str(((await db.doc('config/empresa').get()).data() || {}).logo); if (!/^data:image\/(png|jpeg);base64,/.test(logoSrc)) { const m = fs.readFileSync('logo.js', 'utf8').match(/logo:\s*'(data:image\/[a-z]+;base64,[^']+)'/); logoSrc = m ? m[1] : ''; }
const logoImg = logoSrc ? await loadImage(Buffer.from(logoSrc.split(',')[1], 'base64')) : null;
const fontSans = 'Liberation Sans, Arial, sans-serif', fontSerif = 'Liberation Serif, "Times New Roman", serif';
function contorno(x) { const w = FW * PX, h = FH * PX, c = 12 * PX, m = 3; x.beginPath(); x.moveTo(c, m); x.lineTo(w - c, m); x.lineTo(w - m, c); x.lineTo(w - m, h - m - 20); x.quadraticCurveTo(w - m, h - m, w - m - 20, h - m); x.lineTo(m + 20, h - m); x.quadraticCurveTo(m, h - m, m, h - m - 20); x.lineTo(m, c); x.closePath(); x.lineWidth = 6; x.strokeStyle = AZ; x.stroke(); }
function caixaAtencao(x, y, alt) { const w = FW * PX, bw = 78 * PX, bh = (alt || 17) * PX, bx = (w - bw) / 2;
  x.fillStyle = '#000'; x.beginPath(); x.roundRect(bx, y, bw, bh, 30); x.fill();
  x.fillStyle = '#e10600'; x.beginPath(); x.ellipse(w / 2, y + bh / 2, bw / 2 - 30, bh / 2 - 24, 0, 0, Math.PI * 2); x.fill(); x.lineWidth = 5; x.strokeStyle = '#fff'; x.stroke();
  x.fillStyle = '#fff'; x.font = `bold ${(alt ? alt * 0.6 : 10) * PX}px ${fontSerif}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('ATENÇÃO', w / 2, y + bh / 2 + 6); return y + bh; }
function logo(x, y, alt) { if (!logoImg) return y; const h = (alt || 13) * PX, w = h * logoImg.width / logoImg.height; x.drawImage(logoImg, (FW * PX - w) / 2, y, w, h); return y + h; }
function textoCentro(x, t, y, fonte) { x.fillStyle = '#000'; x.font = fonte; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillText(t, FW * PX / 2, y); }
const forte = t => `900 ${t * PX}px ${fontSans}`;
async function frente(a, foto) {
  const cv = createCanvas(FW * PX, FH * PX), x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); contorno(x);
  let y = logo(x, 4 * PX, 10); y = caixaAtencao(x, y + 2.5 * PX, 13) + 6.5 * PX;
  textoCentro(x, 'ESTE DISPOSITIVO SOMENTE', y, `bold ${4.1 * PX}px ${fontSans}`); textoCentro(x, 'PODERÁ SER LIGADO POR:', y + 5 * PX, `bold ${4.1 * PX}px ${fontSans}`);
  y += 8 * PX; const pw = 42 * PX, ph = 53 * PX, px = (FW * PX - pw) / 2, rr = 3 * PX; const moldura = () => { x.beginPath(); x.roundRect(px, y, pw, ph, rr); };
  if (foto) { const im = await loadImage(Buffer.from(foto.split(',')[1], 'base64')); const k = Math.max(pw / im.width, ph / im.height), sw = pw / k, sh = ph / k;
    x.save(); moldura(); x.clip(); x.drawImage(im, (im.width - sw) / 2, Math.max(0, (im.height - sh) * 0.3), sw, sh, px, y, pw, ph); x.restore(); moldura(); x.lineWidth = 0.6 * PX; x.strokeStyle = AZ; x.stroke(); }
  else { moldura(); x.strokeStyle = '#999'; x.lineWidth = 3; x.stroke(); x.fillStyle = '#999'; x.font = `${3.5 * PX}px ${fontSans}`; x.textAlign = 'center'; x.fillText('FOTO', FW * PX / 2, y + ph / 2); }
  y += ph + 6 * PX; const linhas = [['Nome:', str(a.nome).trim().toUpperCase()], ['Matrícula:', str(a.matricula)], ['Função:', str(a.funcao)], ['Empresa:', 'PREVINE'], ['Telefone:', TEL]];
  x.textAlign = 'left'; const lx = 11 * PX;
  for (const [k, v] of linhas) { x.font = `bold ${3.5 * PX}px ${fontSerif}`; x.fillStyle = '#000'; x.fillText(k, lx, y); const kw = x.measureText(k + ' ').width;
    x.font = `${3.5 * PX}px ${fontSerif}`; let t = v; while (x.measureText(t).width > FW * PX - lx - kw - 6 * PX && t.length > 3) t = t.slice(0, -2); x.fillText(t === v ? v : t + '…', lx + kw, y); y += 4.3 * PX; }
  textoCentro(x, 'VIDE VERSO', FH * PX - 4.5 * PX, forte(7)); return cv;
}
function verso() {
  const cv = createCanvas(FW * PX, FH * PX), x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); contorno(x);
  let y = logo(x, 5 * PX); y = caixaAtencao(x, y + 4 * PX); textoCentro(x, 'EQUIPAMENTO', y + 30 * PX, forte(11.5)); textoCentro(x, 'BLOQUEADO', y + 46 * PX, forte(13)); textoCentro(x, 'VIDE VERSO', FH * PX - 6 * PX, forte(8.2));
  const r = createCanvas(cv.width, cv.height), rx = r.getContext('2d'); rx.translate(r.width, r.height); rx.rotate(Math.PI); rx.drawImage(cv, 0, 0); return r;
}
const mm = v => v * 72 / 25.4; const pdf = await PDFDocument.create(); const vsB = await pdf.embedJpg(verso().toBuffer('image/jpeg', 90));
const itens = []; let semFoto = 0;
for (const a of adms) { const fid = a.funcionarioId; let foto = ''; if (fid) { const c = (await db.doc('cart/' + fid).get()).data() || {}; foto = c.foto || ''; if (!foto) semFoto++; } else semFoto++;
  for (let i = 0; i < COPIAS; i++) itens.push({ a, foto }); }
let pg, fcache = new Map();
for (let i = 0; i < itens.length; i++) { if (i % 2 === 0) pg = pdf.addPage([mm(210), mm(297)]); const col = i % 2, x0 = col ? 112 : 8, y0 = (297 - 2 * FH) / 2; const it = itens[i];
  if (!fcache.has(it.a.id)) fcache.set(it.a.id, await pdf.embedJpg((await frente(it.a, it.foto)).toBuffer('image/jpeg', 92)));
  pg.drawImage(vsB, { x: mm(x0), y: mm(297 - y0 - FH), width: mm(FW), height: mm(FH) }); pg.drawImage(fcache.get(it.a.id), { x: mm(x0), y: mm(297 - y0 - 2 * FH), width: mm(FW), height: mm(FH) }); }
const bytes = Buffer.from(await pdf.save());
const nm = 'Etiquetas de bloqueio - admissões em aberto (restrito).pdf', pa = '0ACuRCZbhwVvDUk9PVA';
const media = { mimeType: 'application/pdf', body: Readable.from(bytes) };
const ex = (await drive.files.list({ q: `name='${nm}' and '${pa}' in parents and trashed=false`, fields: 'files(id)', supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'allDrives' })).data.files;
const r = ex.length ? await drive.files.update({ fileId: ex[0].id, media, fields: 'id', supportsAllDrives: true }) : await drive.files.create({ requestBody: { name: nm, parents: [pa] }, media, fields: 'id', supportsAllDrives: true });
console.log(`Etiquetas geradas: ${adms.length} pessoas · ${itens.length} etiquetas · sem foto ${semFoto} · folhas ${Math.ceil(itens.length / 2)} · Drive id ${r.data.id}`);
