// Anexa na admissão os PDFs da contabilidade que estão na pasta restrita do Drive compartilhado
// "Anexos de admissão da contabilidade (restrito)", nomeados "<idDaAdmissão>__<arquivo>.pdf". Mesmo formato do contab-mail.mjs.
// Idempotente (confere pelo hash). Log só com contagens. Não envia nada ao candidato: o RH clica "Enviar para assinar" no portal.
import admin from 'firebase-admin'; import { google } from 'googleapis'; import crypto from 'node:crypto'; import AdmZip from 'adm-zip';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] }) });
const PASTA = process.env.PASTA, PARTE = 700000;
const rand = n => crypto.randomBytes(16).toString('hex').slice(0, n); const sha = t => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
const tituloDe = nome => String(nome || 'Documento').replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'Documento';
const T = (await drive.files.list({ q: `'${PASTA}' in parents and trashed=false`, fields: 'files(id,name,size)', supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'allDrives', pageSize: 1000 })).data.files;
const baixar = async id => Buffer.from((await drive.files.get({ fileId: id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' })).data);
const por = {}; const add = (nm, x) => { if (!/^[a-z0-9]{20}__.+\.pdf$/i.test(nm)) return; const [aid, ...r] = nm.split('__'); (por[aid] = por[aid] || []).push({ ...x, nome: r.join('__') }); };
T.forEach(f => add(f.name, { id: f.id }));
// Lotes: um .zip "lote__*.zip" com PDFs nomeados "<idDaAdmissão>__<arquivo>.pdf"
for (const z of T.filter(f => /^lote__.+\.zip$/i.test(f.name))) for (const e of new AdmZip(await baixar(z.id)).getEntries()) if (!e.isDirectory) add(e.entryName.split('/').pop(), { buf: e.getData() });
// Se veio versão "(retificado)", a anterior com o mesmo título não entra
for (const aid of Object.keys(por)) { const tt = new Set(por[aid].map(f => tituloDe(f.nome))); por[aid] = por[aid].filter(f => !tt.has(tituloDe(f.nome) + ' (retificado)')); }
let novos = 0, jaTinha = 0, trocados = 0;
for (const [aid, arqs] of Object.entries(por)) {
  const ref = db.doc('admissoes/' + aid); const s = await ref.get(); if (!s.exists) { console.log('Admissão não encontrada:', aid); continue; }
  const a = s.data(), cd = a.contabDocs || {}, arq = { ...(cd.arq || {}) }; const hashes = new Set(Object.values(arq).map(x => x.hash)); const agora = new Date().toISOString();
  for (const f of arqs) {
    const buf = f.buf || await baixar(f.id); const b64 = buf.toString('base64'); const h = sha(b64);
    if (hashes.has(h)) { jaTinha++; continue; }
    const id = 'ct' + rand(6), v = rand(6), partes = Math.max(1, Math.ceil(b64.length / PARTE));
    for (let i = 0; i < partes; i++) await db.doc(`admissoes/${aid}/d/${id}_${v}_${i}`).set({ d: b64.slice(i * PARTE, (i + 1) * PARTE) });
    const titulo = tituloDe(f.nome); if (/\(retificado\)/i.test(titulo)) { const velho = titulo.replace(/\s*\(retificado\)/i, ''); for (const [oid, o] of Object.entries(arq)) if (o.titulo === velho) { for (let i = 0; i < (o.partes || 1); i++) await db.doc(`admissoes/${aid}/d/${oid}_${o.v}_${i}`).delete().catch(() => {}); delete arq[oid]; trocados++; } }
    arq[id] = { v, partes, nome: f.nome, tipo: 'application/pdf', tam: buf.length, em: agora, q: 'ok', prob: [], thumb: '', hash: h, titulo, por: 'contabilidade (e-mail do DP, anexado a pedido do Gustavo)' }; novos++;
  }
  for (const [oid, o] of Object.entries(arq)) if (Object.values(arq).some(x => x.titulo === o.titulo + ' (retificado)')) { for (let i = 0; i < (o.partes || 1); i++) await db.doc(`admissoes/${aid}/d/${oid}_${o.v}_${i}`).delete().catch(() => {}); delete arq[oid]; trocados++; }
  await ref.update({ contabDocs: { ...cd, arq, recebidoEm: cd.recebidoEm || agora, ultimoEm: agora, emails: [...(cd.emails || []), { de: 'dp@olfirrogedo.com.br', assunto: 'Re: Admissão – ' + a.nome + ' – ' + a.funcao, em: agora }] } });
}
console.log(`Admissões: ${Object.keys(por).length} · anexados: ${novos} · já estavam: ${jaTinha} · versões antigas trocadas por retificadas: ${trocados}`);
