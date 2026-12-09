// Fotos enviadas pelo Gustavo: arquivos "FOTO__<NOME>.jpg" na pasta restrita do Drive compartilhado.
// Grava em cart/{funcionário}.foto (cadastro/carteirinha) e como foto de rosto da admissão (cand.docs.foto), sem substituir foto que já exista.
// MODO=teste só confere. Log sem nomes (repositório público): os arquivos são numerados pela ordem alfabética do título.
import admin from 'firebase-admin'; import { google } from 'googleapis'; import sharp from 'sharp'; import crypto from 'node:crypto';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] }) });
const PASTA = process.env.PASTA, GRAVAR = process.env.MODO === 'gravar', PARTE = 700000;
const nk = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
const acha = (L, alvo) => { const ex = L.filter(x => nk(x.nome) === alvo); if (ex.length) return ex; const t = alvo.split(' '); return L.filter(x => { const n = nk(x.nome).split(' '); return t.every(w => n.includes(w)) || n.every(w => t.includes(w)); }); };
const T = (await drive.files.list({ q: `'${PASTA}' in parents and trashed=false and name contains 'FOTO__'`, fields: 'files(id,name)', supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'allDrives', pageSize: 200 })).data.files.filter(f => /^FOTO__.+\.(jpe?g|png)$/i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name));
const F = (await db.collection('funcionarios').get()).docs.map(d => ({ id: d.id, ...d.data() })); const A = (await db.collection('admissoes').get()).docs.map(d => ({ id: d.id, ...d.data() }));
let i = 0;
for (const f of T) { i++; const alvo = nk(f.name.replace(/^FOTO__/i, '').replace(/\.[a-z]+$/i, '')); const r = [`arquivo ${i}/${T.length}`];
  const buf = Buffer.from((await drive.files.get({ fileId: f.id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' })).data); const agora = new Date().toISOString();
  const fs = acha(F, alvo).filter(x => x.ativo !== false); const as = acha(A, alvo); const ab = as.filter(a => a.status === 'aberto'); const adm = ab.length === 1 ? ab[0] : as.length === 1 ? as[0] : null;
  r.push(`funcionários ${fs.length}`, `admissões ${as.length} (abertas ${ab.length})`);
  const fids = new Set(fs.map(x => x.id)); if (adm && adm.funcionarioId) fids.add(adm.funcionarioId); F.filter(x => adm && x.admissaoId === adm.id).forEach(x => fids.add(x.id));
  for (const fid of fids) { const c = (await db.doc('cart/' + fid).get()).data() || {};
    if (c.foto) { r.push('carteirinha: já tinha foto (não troquei)'); continue; }
    if (GRAVAR) { const jpg = await sharp(buf).rotate().resize({ width: 520, height: 700, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
      await db.doc('cart/' + fid).set({ foto: 'data:image/jpeg;base64,' + jpg.toString('base64'), fotoOrigem: 'enviada pelo gerente', fotoArquivo: 'https://drive.google.com/file/d/' + f.id + '/view', fotoRevisar: false, fotoRecusada: false, atualizadoEm: agora }, { merge: true }); }
    r.push('carteirinha: ' + (GRAVAR ? 'gravada' : 'gravaria')); }
  if (!fids.size) r.push('carteirinha: sem funcionário no cadastro');
  if (adm) { const tem = (((adm.cand || {}).docs || {}).foto || []).length;
    if (tem) r.push('admissão: já tinha foto (não troquei)');
    else { if (GRAVAR) { const jpg = await sharp(buf).rotate().resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer(); const thumb = 'data:image/jpeg;base64,' + (await sharp(buf).rotate().resize({ width: 160, height: 160, fit: 'inside' }).jpeg({ quality: 60 }).toBuffer()).toString('base64');
        const b64 = jpg.toString('base64'), v = crypto.randomBytes(8).toString('hex').slice(0, 6), partes = Math.max(1, Math.ceil(b64.length / PARTE));
        for (let p = 0; p < partes; p++) await db.doc(`admissoes/${adm.id}/p/foto_${v}_${p}`).set({ d: b64.slice(p * PARTE, (p + 1) * PARTE) });
        await db.doc('admissoes/' + adm.id).update({ 'cand.docs.foto': [{ v, nome: 'foto.jpg', tipo: 'image/jpeg', tam: jpg.length, partes, em: agora, q: 'ok', prob: [], thumb, por: 'RH (foto enviada pelo gerente)' }] }); }
      r.push('admissão: ' + (GRAVAR ? 'gravada' : 'gravaria')); } }
  else r.push('admissão: ' + (as.length ? 'mais de uma, não gravei' : 'não encontrada'));
  console.log(r.join(' | ')); }
