// PREVINE · CRC (carteirinha da ArcelorMittal, baixada do SAP Fiori) × cadastro e treinamentos do portal.
// Pedido do Gustavo em 10/12/2026 (procedimento fiori.docx).
// MODO=exportar: grava no Drive compartilhado, pasta "CARTEIRINHAS CRC FIORI", o arquivo _ativos_treinamentos.json
//   (ativos, matrícula AM, função, marcações altura/quente e treinamentos), para a conferência das CRCs.
// Repositório público: o log mostra só contagens.
import admin from 'firebase-admin';
import { google } from 'googleapis';
import { Readable } from 'node:stream';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] });
const drive = google.drive({ version: 'v3', auth });
const A = { supportsAllDrives: true, includeItemsFromAllDrives: true };
const SD = '0ACuRCZbhwVvDUk9PVA';
const PASTA = 'application/vnd.google-apps.folder';
const NOME_PASTA = 'CARTEIRINHAS CRC FIORI';
const MODO = process.env.MODO || 'exportar';
const so = v => String(v ?? '').replace(/\D/g, '');
const pnOk = p => /^70\d{6}$/.test(p);

async function pasta() {
  const ex = (await drive.files.list({ q: `'${SD}' in parents and trashed = false and mimeType = '${PASTA}' and name = '${NOME_PASTA}'`, fields: 'files(id)', corpora: 'drive', driveId: SD, ...A })).data.files;
  if (ex && ex.length) return ex[0].id;
  return (await drive.files.create({ requestBody: { name: NOME_PASTA, mimeType: PASTA, parents: [SD] }, fields: 'id', supportsAllDrives: true })).data.id;
}
async function gravaArquivo(pai, nome, texto, mime = 'text/plain') {
  const media = { mimeType: mime, body: Readable.from(Buffer.from(texto)) };
  const ex = (await drive.files.list({ q: `'${pai}' in parents and trashed = false and name = '${nome}'`, fields: 'files(id)', ...A })).data.files || [];
  if (ex.length) await drive.files.update({ fileId: ex[0].id, media, supportsAllDrives: true });
  else await drive.files.create({ requestBody: { name: nome, parents: [pai] }, media, fields: 'id', supportsAllDrives: true });
}

if (MODO === 'exportar') {
  const F = []; (await db.collection('funcionarios').get()).forEach(d => F.push(Object.assign({ id: d.id }, d.data())));
  { const sit = {}; F.forEach(f => { const k = (f.ativo === false ? 'inativo' : 'ativo') + ' · ' + (f.situacao || '(sem situação)'); sit[k] = (sit[k] || 0) + 1; }); console.log('Cadastro por situação:', JSON.stringify(sit)); }
  const ativos = F.filter(f => (f.ativo !== false && f.situacao !== 'Desistiu') || f.situacao === 'Em admissão');
  const ids = new Set(ativos.map(f => f.id));
  const TR = {}; (await db.collection('treinamentos').get()).forEach(d => { const r = d.data(); if (!ids.has(r.funcionarioId)) return;
    (TR[r.funcionarioId] = TR[r.funcionarioId] || []).push({ id: d.id, tipoId: r.tipoId || '', tipoNome: r.tipoNome || '', norma: r.norma || '', inicio: r.inicio || '', termino: r.termino || '', validade: r.validade || '', origem: r.origem || '', desconsiderar: !!r.desconsiderar, dataPendente: !!r.dataPendente, nivel: r.nivel || null }); });
  const EX = {}; (await db.collection('trein_ext').get()).forEach(d => { const r = d.data(); if (!ids.has(r.funcionarioId)) return; (EX[r.funcionarioId] = EX[r.funcionarioId] || []).push({ tipo: r.tipo || '', termino: r.termino || '', validade: r.validade || '' }); });
  const CA = {}; (await db.collection('cart').select('crc.validade', 'crc.numero', 'atualizadoEm').get()).forEach(d => { const c = d.data().crc; if (c) CA[d.id] = { validade: c.validade || '', numero: c.numero || '' }; });
  const tipos = []; (await db.collection('trein_tipos').get()).forEach(d => { const t = d.data(); tipos.push({ id: d.id, nome: t.nome || '', norma: t.norma || '', validadeMeses: t.validadeMeses || 0, obrig: t.obrig || [], ativo: t.ativo !== false, desconsiderar: !!t.desconsiderar }); });
  const out = ativos.map(f => { const mats = [...new Set(['matCliente', 'pn', 'matriculaAM'].map(k => so(f[k])).filter(pnOk))];
    return { id: f.id, nome: f.nome || '', funcao: f.funcao || '', area: f.area || '', subareas: f.subareas || [], situacao: f.situacao || '', emAdmissao: f.situacao === 'Em admissão', matAM: mats, matricula: f.matricula || '', altura: !!f.altura, quente: !!f.quente, crcPortal: CA[f.id] || null, treinamentos: TR[f.id] || [], ext: EX[f.id] || [] }; })
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
  const p = await pasta();
  await gravaArquivo(p, '_ativos_treinamentos.json', JSON.stringify({ geradoEm: new Date().toISOString(), tipos, ativos: out }));
  console.log('Ativos:', out.length, '· com matrícula AM:', out.filter(a => a.matAM.length === 1).length, '· com mais de uma:', out.filter(a => a.matAM.length > 1).length, '· altura:', out.filter(a => a.altura).length, '· quente:', out.filter(a => a.quente).length, '· tipos:', tipos.length);
}

async function pdfs(p) { const out = []; let pageToken; do { const r = await drive.files.list({ q: `'${p}' in parents and trashed = false and mimeType = 'application/pdf'`, pageSize: 1000, pageToken, fields: 'nextPageToken, files(id, name, modifiedTime)', ...A }); out.push(...(r.data.files || [])); pageToken = r.data.nextPageToken; } while (pageToken); return out; }
async function baixa(id, arq) { const r = await drive.files.get({ fileId: id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' }); fs.writeFileSync(arq, Buffer.from(r.data)); }
const texto = (arq, modo) => execFileSync('pdftotext', [...(modo ? [modo] : []), arq, '-'], { encoding: 'utf8' });

if (MODO === 'amostra') {
  const p = await pasta(); const L = await pdfs(p); console.log('PDFs na pasta:', L.length);
  let out = '';
  for (const f of L.filter(x => /^70071061|^70213328/.test(x.name)).concat(L.slice(0, 2))) { await baixa(f.id, '/tmp/a.pdf');
    for (const m of ['', '-layout', '-raw']) out += `===== ${f.name} ${m || 'padrão'}\n` + texto('/tmp/a.pdf', m) + '\n';
    out += '===== pdfimages\n' + execFileSync('pdfimages', ['-list', '/tmp/a.pdf'], { encoding: 'utf8' }) + '\n'; }
  await gravaArquivo(p, '_amostra_texto.txt', out);
}
