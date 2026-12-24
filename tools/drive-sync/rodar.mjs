// Portal ⇄ Drive no GitHub Actions. MODO=simular (só conta) ou gravar. Log público: só contagens.
import admin from 'firebase-admin'; import { execFile } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'; import { rodada } from './motor.mjs'; import { driveGoogle } from './drive-google.mjs';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); if (!sa.project_id) { console.log('Sem FIREBASE_SA.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore(); const conf = ((await db.doc('config_priv/drive_sync').get()).data()) || {};
if (!conf.ligado || !conf.driveId) { console.log('Sincronização desligada (config_priv/drive_sync).'); process.exit(0); }
const T0 = Date.now(), gravar = process.env.MODO === 'gravar' && conf.gravar === true; // dois interruptores: o do workflow e o do banco
const lim = t => String(t == null ? '' : t).normalize('NFC').replace(/[–—]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\t/g, '  ').replace(/[^\n\u0020-\u00ff]/g, '');
async function pdfTexto(titulo, texto, a, s) {
  const pdf = await PDFDocument.create(), f = await pdf.embedFont(StandardFonts.Helvetica), b = await pdf.embedFont(StandardFonts.HelveticaBold); let pg, y; const nova = () => { pg = pdf.addPage([595, 842]); y = 790; }; nova();
  const linha = (t, sz = 10.5, fo = f) => { for (const par of lim(t).split('\n')) { let l = ''; for (const w of par.split(' ')) { if (fo.widthOfTextAtSize(l + w, sz) > 500) { pinta(l, sz, fo); l = ''; } l += w + ' '; } pinta(l, sz, fo); } }; const pinta = (l, sz, fo) => { if (y < 60) nova(); pg.drawText(l, { x: 46, y, size: sz, font: fo, color: rgb(.1, .1, .12) }); y -= sz * 1.45; };
  linha('PREVINE INSTALAÇÃO E MANUTENÇÃO ELÉTRICA LTDA · CNPJ 03.052.261/0001-43', 9, b); linha(titulo, 14, b); y -= 8; linha(texto); y -= 14;
  const m = /^data:image\/(png|jpeg);base64,(.+)$/.exec(String(s.img || '')); if (m) try { const im = m[1] === 'png' ? await pdf.embedPng(m[2]) : await pdf.embedJpg(m[2]); const k = Math.min(240 / im.width, 80 / im.height); if (y < 150) nova(); pg.drawImage(im, { x: 46, y: y - im.height * k, width: im.width * k, height: im.height * k }); y -= im.height * k + 12; } catch (e) { }
  linha(`${a.nome} · CPF ${a.cpf || ''}`, 10, b); linha(`Assinado eletronicamente em ${new Date(s.em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })} (horário de Brasília), pelo link individual enviado pelo RH, após confirmar o CPF. Código do processo: ${a.id}. Impressão digital do documento (SHA-256): ${s.hash || ''}. Aparelho: ${String(s.ua || '').slice(0, 160)}. Assinatura eletrônica nos termos da MP 2.200-2/2001, art. 10, § 2º.`, 8.5);
  pdf.setCreationDate(new Date(s.em || 0)); pdf.setModificationDate(new Date(s.em || 0)); return Buffer.from(await pdf.save());
}
const textoPdf = buf => new Promise(ok => { const p = path.join(os.tmpdir(), 'x' + process.pid + '.pdf'); fs.writeFileSync(p, buf); execFile('pdftotext', ['-l', '5', p, '-'], { timeout: 20000, maxBuffer: 5e6 }, (e, o) => { fs.rmSync(p, { force: true }); ok(e ? '' : o); }); });
try { const c = await rodada({ db, drive: driveGoogle(sa, conf.driveId), gravar, pdfTexto, textoPdf, max: Number(process.env.MAX || 400), relogio: () => Date.now() - T0 < 20 * 60e3 }); console.log((gravar ? 'GRAVADO ' : 'SIMULAÇÃO ') + JSON.stringify(c)); }
catch (e) { console.log('::error::Falha na sincronização: ' + (e.code || e.name || 'erro')); process.exit(1); }
