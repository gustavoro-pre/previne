// PREVINE · Fotos das etiquetas de bloqueio: para cada funcionário ATIVO sem foto em cart/{id}, procura no inventário do Drive (drive_inv)
// a foto dele (tipo FOTO, ou imagem com "foto"/"3x4" no nome, na pasta da pessoa), reduz para 520 px e grava em cart/{id}.foto
// com fotoRevisar=true (aparece na tela de Carteirinhas para conferir antes de imprimir). Não substitui foto já cadastrada.
// MODO=teste só conta; MODO=gravar grava. Log só com contagens (repositório público).
import admin from 'firebase-admin';
import { google } from 'googleapis';
import sharp from 'sharp';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] });
const drive = google.drive({ version: 'v3', auth }); google.options({ timeout: 60000 });
const GRAVAR = process.env.MODO === 'gravar';
const so = v => String(v || '').replace(/\D/g, '');
const F = new Map(), porCpf = new Map();
(await db.collection('funcionarios').get()).forEach(d => { const f = Object.assign({ id: d.id }, d.data()); F.set(d.id, f); if (so(f.cpf).length === 11) porCpf.set(so(f.cpf), f); });
const ativo = f => f && f.ativo !== false && !/DESLIG|DEMIT|INATIV/i.test(String(f.status || f.situacao || ''));
const comFoto = new Set(); (await db.collection('cart').get()).forEach(d => { const x = d.data() || {}; if (x.foto || x.fotoRecusada) comFoto.add(d.id); }); // foto recusada na revisão não volta
const q = await db.collection('drive_inv').where('destino', '==', 'pessoa').select('pkey', 'arquivo', 'mime', 'tipo', 'mod', 'tam', 'caminho').get();
const cand = new Map(); // fid -> melhor arquivo
const ehImg = o => /^image\/(jpeg|png|webp)/.test(o.mime || '') || /\.(jpe?g|png|webp)$/i.test(o.arquivo || '');
const nota = o => (o.tipo === 'FOTO' ? 4 : 0) + (/\bfoto\b|3x4/i.test(o.arquivo || '') ? 2 : 0) + (/\bfoto/i.test(String(o.caminho || '')) ? 1 : 0);
q.forEach(d => { const o = d.data(); if (!ehImg(o) || !(nota(o) > 0) || (+o.tam || 0) < 8000) return;
  const f = String(o.pkey || '').startsWith('cpf_') ? porCpf.get(o.pkey.slice(4)) : F.get(String(o.pkey || '').slice(2));
  if (!ativo(f) || comFoto.has(f.id)) return; const a = cand.get(f.id);
  if (!a || nota(o) > a.n || (nota(o) === a.n && String(o.mod) > String(a.o.mod))) cand.set(f.id, { id: d.id, o, n: nota(o) }); });
const ativos = [...F.values()].filter(ativo).length;
const cont = { ativos, jaTinhamFoto: [...comFoto].filter(id => ativo(F.get(id))).length, encontradas: cand.size, gravadas: 0, erros: 0 };
if (GRAVAR) for (const [fid, c] of cand) {
  try {
    const r = await drive.files.get({ fileId: c.id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' });
    const jpg = await sharp(Buffer.from(r.data)).rotate().resize({ width: 520, height: 700, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
    await db.doc('cart/' + fid).set({ foto: 'data:image/jpeg;base64,' + jpg.toString('base64'), fotoOrigem: 'drive', fotoArquivo: 'https://drive.google.com/file/d/' + c.id + '/view', fotoRevisar: true, atualizadoEm: new Date().toISOString() }, { merge: true });
    cont.gravadas++;
  } catch (e) { cont.erros++; }
}
console.log(`::notice title=Fotos das etiquetas (${GRAVAR ? 'gravar' : 'teste'})::ativos ${cont.ativos} · ja tinham foto ${cont.jaTinhamFoto} · foto encontrada no Drive ${cont.encontradas} · gravadas ${cont.gravadas} · erros ${cont.erros} · sem foto ${cont.ativos - cont.jaTinhamFoto - (GRAVAR ? cont.gravadas : cont.encontradas)}`);
