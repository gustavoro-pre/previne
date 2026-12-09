// Recupera a OS que foi substituída depois de assinada (assinHist) e grava o PDF com o registro das assinaturas na pasta restrita do Drive.
// NOME = parte do nome (regex). Log sem nome/CPF.
import admin from 'firebase-admin'; import { google } from 'googleapis'; import crypto from 'node:crypto'; import { Readable } from 'stream'; import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
const PASTA = process.env.PASTA, re = new RegExp(process.env.NOME || '^$', 'i'); const n = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const sha = t => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
const fmt = iso => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }); const cpf = c => String(c || '').replace(/\D/g, '').replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
const png = d => Buffer.from(String(d).split(',')[1], 'base64');
const docs = (await db.collection('admissoes').get()).docs.filter(d => re.test(n(d.data().nome))); console.log('admissões:', docs.length);
for (const d of docs) { const a = d.data(); const H = Object.entries(a.assinHist || {}).filter(([k]) => k.startsWith('osepi_')); console.log('históricos:', H.length);
  const partes = (await db.collection(`admissoes/${d.id}/d`).get()).docs.filter(x => /^osepi_/.test(x.id)); const porV = {};
  partes.forEach(x => { const [, v, i] = x.id.split('_'); (porV[v] = porV[v] || [])[+i] = x.data().d; });
  const vers = Object.entries(porV).map(([v, L]) => ({ v, b64: L.join(''), hash: sha(L.join('')) })); console.log('versões da OS guardadas:', vers.length, '| atual:', (a.assinar.osepi || {}).v);
  let k = 0;
  for (const [hk, h] of H) { k++; const ver = vers.find(x => x.hash === h.hash); console.log(`histórico ${k}: cand=${!!h.cand} emp=${!!h.emp} | PDF antigo ${ver ? 'ENCONTRADO' : 'NÃO encontrado'}`); if (!ver || !h.cand) continue;
    const pdf = await PDFDocument.load(Buffer.from(ver.b64, 'base64')); const f = await pdf.embedFont(StandardFonts.Helvetica), fb = await pdf.embedFont(StandardFonts.HelveticaBold); const s = h.cand, e = h.emp;
    const lin = `Assinado eletronicamente por ${a.nome} em ${fmt(s.em)}${e ? ' e por ' + e.por + ' (empresa) em ' + fmt(e.em) : ''} · SHA-256 ${s.hash.slice(0, 16)}…`;
    const pgs = pdf.getPages(); pgs.forEach(pg => pg.drawText(lin, { x: 42, y: 31, size: 6.5, font: f, color: rgb(0.1, 0.35, 0.2) }));
    const im = await pdf.embedPng(png(s.img)); const imE = e && e.img ? await pdf.embedPng(png(e.img)) : null; const MM = 72 / 25.4;
    const sigs = (a.assinar.osepi || {}).sigs || []; const igual = pgs.length === (await PDFDocument.load(Buffer.from((vers.find(x => x.v === (a.assinar.osepi || {}).v) || ver).b64, 'base64'))).getPageCount();
    if (igual) sigs.forEach(sp => { const pg = pgs[sp.p - 1]; if (!pg) return; const dm = im.scaleToFit(sp.w * MM * 0.8, 34); pg.drawImage(im, { x: sp.x * MM + (sp.w * MM - dm.width) / 2, y: pg.getHeight() - sp.y * MM + 1, width: dm.width, height: dm.height }); });
    const pg = pdf.addPage([595.28, 841.89]); let y = 790; const tx = (t, o) => pg.drawText(t, Object.assign({ x: 50, y, size: 9, font: f, color: rgb(0.25, 0.27, 0.32) }, o));
    tx('REGISTRO DE ASSINATURA ELETRÔNICA', { size: 14, font: fb, color: rgb(0.08, 0.13, 0.24) }); y -= 18; tx('PREVINE INSTALAÇÃO E MANUTENÇÃO ELÉTRICA LTDA · CNPJ 03.052.261/0001-43'); y -= 16;
    tx('Documento: Ordem de Serviço de Segurança (versão assinada em ' + fmt(s.em).slice(0, 10) + ', substituída em ' + fmt(h.substituidoEm) + ')', { size: 9.5 }); y -= 30;
    const quebra = (t, m) => { const L = []; let l = ''; t.split(' ').forEach(w => { if ((l + ' ' + w).length > m) { L.push(l); l = w; } else l = l ? l + ' ' + w : w; }); if (l) L.push(l); return L; };
    const bloco = (img, nome, evs) => { const dm = img.scaleToFit(220, 70); pg.drawImage(img, { x: 50, y: y - dm.height, width: dm.width, height: dm.height }); y -= dm.height + 8; pg.drawLine({ start: { x: 50, y }, end: { x: 300, y }, thickness: 0.6, color: rgb(0.3, 0.3, 0.3) }); y -= 13; tx(nome, { size: 9.5, font: fb, color: rgb(0, 0, 0) }); y -= 18; evs.forEach(t => quebra(t, 105).forEach(l => { tx(l, { size: 8.5 }); y -= 12; })); y -= 18; };
    bloco(im, `${a.nome} · CPF ${cpf(a.cpf)} · Funcionário`, [`Assinado eletronicamente por ${a.nome}, CPF ${cpf(a.cpf)}, em ${fmt(s.em)} (horário de Brasília), pelo link individual enviado pelo RH, após confirmar o CPF.`, `Código do processo: ${d.id}. Impressão digital do documento (SHA-256): ${s.hash}.`, `Aparelho: ${String(s.ua || '').slice(0, 160)}.`, 'Assinatura eletrônica nos termos da MP 2.200-2/2001, art. 10, § 2º, aceita pelas partes.']);
    if (imE) bloco(imE, `${e.por} · Responsável pela empresa`, [`${e.fonte === 'cadastrada' ? 'De acordo dado' : 'Assinado eletronicamente'} por ${e.por}, em ${fmt(e.em)} (horário de Brasília), com usuário e senha pessoais no portal.`, `Mesma impressão digital do documento (SHA-256): ${e.hash}.`]);
    quebra(`Observação: esta versão da OS foi substituída no portal em ${fmt(h.substituidoEm)} por ${h.por || '—'}. As assinaturas acima valem para esta versão (mesma impressão digital).`, 105).forEach(l => { tx(l, { size: 8.5, color: rgb(0.6, 0.2, 0.1) }); y -= 12; });
    const out = Buffer.from(await pdf.save()); const r = await drive.files.create({ requestBody: { name: `OS_ANTIGA_ASSINADA__${d.id}_${k}.pdf`, parents: [PASTA] }, media: { mimeType: 'application/pdf', body: Readable.from(out) }, fields: 'id', supportsAllDrives: true });
    console.log('gravado no Drive:', r.data.id, out.length, 'bytes | hash confere com a assinatura:', s.hash === ver.hash, '| assinatura na página:', igual && sigs.length > 0); } }
