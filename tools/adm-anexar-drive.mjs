// Anexa na admissão os PDFs da contabilidade que estão na pasta restrita do Drive compartilhado
// "Anexos de admissão da contabilidade (restrito)", nomeados "<idDaAdmissão>__<arquivo>.pdf". Mesmo formato do contab-mail.mjs.
// Idempotente (confere pelo hash). Log só com contagens. Não envia nada ao candidato: o RH clica "Enviar para assinar" no portal.
import admin from 'firebase-admin'; import { google } from 'googleapis'; import crypto from 'node:crypto';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] }) });
const PASTA = process.env.PASTA, PARTE = 700000;
const rand = n => crypto.randomBytes(16).toString('hex').slice(0, n); const sha = t => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
const tituloDe = nome => String(nome || 'Documento').replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'Documento';
const L = (await drive.files.list({ q: `'${PASTA}' in parents and trashed=false`, fields: 'files(id,name,size)', supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'allDrives' })).data.files.filter(f => /^[a-z0-9]{20}__.+\.pdf$/i.test(f.name));
const por = {}; L.forEach(f => { const [aid, ...r] = f.name.split('__'); (por[aid] = por[aid] || []).push({ id: f.id, nome: r.join('__') }); });
let novos = 0, jaTinha = 0, trocados = 0;
for (const [aid, arqs] of Object.entries(por)) {
  const ref = db.doc('admissoes/' + aid); const s = await ref.get(); if (!s.exists) { console.log('Admissão não encontrada:', aid); continue; }
  const a = s.data(), cd = a.contabDocs || {}, arq = { ...(cd.arq || {}) }; const hashes = new Set(Object.values(arq).map(x => x.hash)); const agora = new Date().toISOString();
  for (const f of arqs) {
    const buf = Buffer.from((await drive.files.get({ fileId: f.id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' })).data); const b64 = buf.toString('base64'); const h = sha(b64);
    if (hashes.has(h)) { jaTinha++; continue; }
    const id = 'ct' + rand(6), v = rand(6), partes = Math.max(1, Math.ceil(b64.length / PARTE));
    for (let i = 0; i < partes; i++) await db.doc(`admissoes/${aid}/d/${id}_${v}_${i}`).set({ d: b64.slice(i * PARTE, (i + 1) * PARTE) });
    const titulo = tituloDe(f.nome); if (/\(retificado\)/i.test(titulo)) { const velho = titulo.replace(/\s*\(retificado\)/i, ''); for (const [oid, o] of Object.entries(arq)) if (o.titulo === velho) { for (let i = 0; i < (o.partes || 1); i++) await db.doc(`admissoes/${aid}/d/${oid}_${o.v}_${i}`).delete().catch(() => {}); delete arq[oid]; trocados++; } }
    arq[id] = { v, partes, nome: f.nome, tipo: 'application/pdf', tam: buf.length, em: agora, q: 'ok', prob: [], thumb: '', hash: h, titulo, por: 'contabilidade (e-mail do DP, anexado a pedido do Gustavo)' }; novos++;
  }
  await ref.update({ contabDocs: { ...cd, arq, recebidoEm: cd.recebidoEm || agora, ultimoEm: agora, emails: [...(cd.emails || []), { de: 'dp@olfirrogedo.com.br', assunto: 'Re: Admissão – ' + a.nome + ' – ' + a.funcao, em: agora }] } });
}
console.log(`Admissões: ${Object.keys(por).length} · anexados: ${novos} · já estavam: ${jaTinha} · versões antigas trocadas por retificadas: ${trocados}`);
