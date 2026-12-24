// Cópia do banco inteiro do portal num arquivo só, e a volta dela. Rascunho: só roda quando alguém manda (backup-banco.yml).
//   MODO=contar (padrão): só conta · MODO=copiar: gera banco-AAAA-MM-DD.ndjson.gz e põe na pasta BACKUP_PASTA do Drive
//   MODO=restaurar ARQ=<arquivo> COLS=a,b : põe de volta só o que NÃO existe mais (nunca troca o que está no ar); sem GRAVAR=1 só conta
// Uma linha por documento: { p: caminho, d: dados }. Log só com contagens (repositório público).
import fs from 'node:fs'; import zlib from 'node:zlib'; import { createHash } from 'node:crypto'; import readline from 'node:readline';
const FORA = new Set(['cache', 'apagados']); // o robô refaz
export const vai = v => v == null || typeof v !== 'object' ? v : Array.isArray(v) ? v.map(vai) : typeof v.toDate === 'function' ? { $t: [v.seconds, v.nanoseconds] } : Buffer.isBuffer(v) || v instanceof Uint8Array ? { $b: Buffer.from(v).toString('base64') }
  : typeof v.path === 'string' && v.firestore ? { $r: v.path } : v.constructor && v.constructor.name === 'GeoPoint' ? { $g: [v.latitude, v.longitude] } : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, vai(x)]));
export const volta = (v, F, db) => v == null || typeof v !== 'object' ? v : Array.isArray(v) ? v.map(x => volta(x, F, db)) : v.$t ? new F.Timestamp(...v.$t) : '$b' in v ? Buffer.from(v.$b, 'base64') : v.$r ? db.doc(v.$r) : v.$g ? new F.GeoPoint(...v.$g) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, volta(x, F, db)]));
/* percorre tudo pelo próprio banco (inclusive coleções dentro de documentos), em páginas, sem guardar na memória */
export async function copiar(db, arq, F) {
  const g = zlib.createGzip({ level: 6 }), out = fs.createWriteStream(arq); g.pipe(out); const n = {}; const esc = l => g.write(l) || new Promise(r => g.once('drain', r));
  const sub = new Set(); const cols = (await db.listCollections()).map(c => c.id).filter(c => !FORA.has(c));
  async function col(q, nome) { let ult = null; for (;;) { let c = q.orderBy(F.FieldPath.documentId()).limit(nome.endsWith('/p') || nome.endsWith('/d') ? 20 : 300); if (ult) c = c.startAfter(ult); const s = await c.get(); for (const d of s.docs) { await esc(JSON.stringify({ p: d.ref.path, d: vai(d.data()) }) + '\n'); n[nome] = (n[nome] || 0) + 1; } if (s.empty) return; ult = s.docs[s.docs.length - 1]; } }
  for (const c of cols) { await col(db.collection(c), c);
    // documento apagado pode ter deixado partes: listDocuments mostra também os que só existem como pasta
    const pais = await db.collection(c).listDocuments(); if (!pais.length) continue; for (let i = 0; i < pais.length; i += 40) await Promise.all(pais.slice(i, i + 40).map(async r => { for (const s of await r.listCollections()) { sub.add(c + '/' + s.id); await col(s, c + '/' + s.id); } })); }
  await new Promise((ok, no) => { out.on('finish', ok); out.on('error', no); g.end(); }); const h = createHash('sha256'); for await (const b of fs.createReadStream(arq)) h.update(b); return { n, total: Object.values(n).reduce((a, b) => a + b, 0), sha: h.digest('hex'), tam: fs.statSync(arq).size };
}
export async function restaurar(db, arq, F, { cols, gravar }) {
  const r = { lidos: 0, existe: 0, volta: 0 }; let L = []; const lote = async () => { if (!L.length) return; const S = await db.getAll(...L.map(x => db.doc(x.p))); const b = db.batch(); let k = 0; S.forEach((s, i) => { if (s.exists) return r.existe++; r.volta++; if (gravar) { b.create(s.ref, volta(L[i].d, F, db)); k++; } }); if (k) await b.commit(); L = []; };
  for await (const l of readline.createInterface({ input: fs.createReadStream(arq).pipe(zlib.createGunzip()) })) { const x = JSON.parse(l); if (cols && !cols.includes(x.p.split('/')[0])) continue; r.lidos++; L.push(x); if (L.length >= (l.length > 1e5 ? 8 : 200)) await lote(); } await lote(); return r;
}
if (process.argv[1] && process.argv[1].endsWith('backup-banco.mjs')) {
  const admin = (await import('firebase-admin')).default; const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
  admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore(), F = admin.firestore, modo = process.env.MODO || 'contar';
  if (modo === 'contar') { let t = 0; const L = []; for (const c of await db.listCollections()) { const n = (await c.count().get()).data().count; t += n; L.push(c.id + ' ' + n); } console.log(`::notice title=Banco::${t} documentos na raiz · ${L.length} coleções`); }
  else if (modo === 'copiar') { const cfg = ((await db.doc('config_priv/backup').get()).data()) || {}; if (!cfg.pasta || cfg.ligado !== true) { console.log('Backup desligado: falta a pasta ou o "ligado" em config_priv/backup.'); process.exit(0); }
    const nome = `banco-${new Date().toISOString().slice(0, 10)}.ndjson.gz`, r = await copiar(db, nome, F); const { google } = await import('googleapis'); const dv = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
    const f = (await dv.files.create({ requestBody: { name: nome, parents: [cfg.pasta], description: `${r.total} documentos · sha256 ${r.sha}` }, media: { mimeType: 'application/gzip', body: fs.createReadStream(nome) }, fields: 'id,size', supportsAllDrives: true })).data; if (Number(f.size) !== r.tam) throw new Error('o arquivo chegou incompleto no Drive'); console.log(`::notice title=Backup do banco::${r.total} documentos · ${(r.tam / 1048576).toFixed(1)} MB`); }
  else if (modo === 'restaurar') console.log('::notice title=Restauração::' + JSON.stringify(await restaurar(db, process.env.ARQ, F, { cols: (process.env.COLS || '').split(',').filter(Boolean), gravar: process.env.GRAVAR === '1' })));
}
