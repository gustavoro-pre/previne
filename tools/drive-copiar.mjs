// PREVINE · Cópia da pasta DOCUMENTAÇÃO PORTAL (Drive da previneime) para o Drive compartilhado "PREVINE – DOCUMENTAÇÃO".
// Roda no GitHub Actions com a conta de serviço (segredo FIREBASE_SA), que é Administrador de conteúdo do Drive compartilhado.
// A cópia é feita no próprio Google (files.copy), sem baixar os arquivos. Nada é apagado nem movido na origem.
// MODO=pastas  → recria a árvore de pastas no destino (uma vez) e grava o mapa origem→destino em cache/copia_pastas (gzip).
// MODO=bloco   → copia os arquivos das pastas do bloco SHARD de NSHARDS (pula o que já existe no destino com o mesmo nome e md5).
// Repositório público: o log mostra só contagens.
import admin from 'firebase-admin';
import { google } from 'googleapis';
import zlib from 'zlib';

const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] });
const drive = google.drive({ version: 'v3', auth });

const ORIGEM = process.env.ORIGEM || '1Ku5Qjo0J1Di1i_9B6VYk5XOcLbZ5hW0o'; // DOCUMENTAÇÃO PORTAL
const DESTINO = process.env.DESTINO || '0ACuRCZbhwVvDUk9PVA';             // Drive compartilhado PREVINE – DOCUMENTAÇÃO
const MODO = process.env.MODO || 'bloco';
const SHARD = +(process.env.SHARD || 0), NSHARDS = +(process.env.NSHARDS || 6);
const T0 = Date.now(), LIMITE = (+process.env.LIMITE_MIN || 320) * 60e3; const tempo = () => Date.now() - T0 < LIMITE;
const PASTA = 'application/vnd.google-apps.folder', ATALHO = 'application/vnd.google-apps.shortcut';
const dorme = ms => new Promise(r => setTimeout(r, ms));
const A = { supportsAllDrives: true, includeItemsFromAllDrives: true };

async function tenta(fn, n = 7) {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) {
      const c = e.code || (e.response && e.response.status);
      if (i >= n || ![403, 429, 500, 502, 503].includes(+c)) throw e;
      await dorme(Math.min(60000, 1000 * 2 ** i + Math.random() * 1000));
    }
  }
}
async function filhos(pasta, campos = 'id, name, mimeType, md5Checksum, size') {
  const out = []; let pageToken;
  do {
    const r = await tenta(() => drive.files.list({ q: `'${pasta}' in parents and trashed = false`, pageSize: 1000, pageToken, fields: `nextPageToken, files(${campos})`, ...A }));
    out.push(...(r.data.files || [])); pageToken = r.data.nextPageToken;
  } while (pageToken);
  return out;
}
async function gravarCache(nome, obj) {
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(obj))); const P = 900000; const partes = Math.ceil(gz.length / P);
  for (let k = 0; k < partes; k++) await db.collection('cache').doc(nome + '_' + k).set({ d: gz.subarray(k * P, (k + 1) * P) });
  await db.collection('cache').doc(nome).set({ partes, em: new Date().toISOString() });
}
async function lerCache(nome) {
  const m = (await db.collection('cache').doc(nome).get()).data(); if (!m) return null;
  const bufs = []; for (let k = 0; k < m.partes; k++) bufs.push(Buffer.from((await db.collection('cache').doc(nome + '_' + k).get()).data().d));
  return JSON.parse(zlib.gunzipSync(Buffer.concat(bufs)).toString());
}
const estado = o => db.collection('config').doc('inventario_estado').set({ copiaSD: o }, { merge: true }).catch(() => {});

if (MODO === 'pastas') {
  // raiz: pasta "DOCUMENTAÇÃO PORTAL" dentro do Drive compartilhado
  const mapa = {}; let criadas = 0, pastas = 0;
  async function garantir(pai, nome) {
    const ex = (await tenta(() => drive.files.list({ q: `'${pai}' in parents and trashed = false and mimeType = '${PASTA}' and name = '${nome.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`, fields: 'files(id)', ...A }))).data.files;
    if (ex && ex.length) return ex[0].id;
    criadas++; return (await tenta(() => drive.files.create({ requestBody: { name: nome, mimeType: PASTA, parents: [pai] }, fields: 'id', supportsAllDrives: true }))).data.id;
  }
  const raiz = (await tenta(() => drive.files.get({ fileId: ORIGEM, fields: 'name', supportsAllDrives: true }))).data.name;
  mapa[ORIGEM] = await garantir(DESTINO, raiz);
  const fila = [ORIGEM];
  while (fila.length) {
    const o = fila.shift(); pastas++;
    const subs = (await filhos(o, 'id, name, mimeType')).filter(f => f.mimeType === PASTA);
    for (const s of subs) { mapa[s.id] = await garantir(mapa[o], s.name); fila.push(s.id); }
    if (pastas % 200 === 0) console.log('pastas lidas', pastas, '· criadas', criadas);
  }
  await gravarCache('copia_pastas', mapa);
  await estado({ pastas, criadas, mapaEm: new Date().toISOString() });
  console.log('Pastas na origem:', pastas, '· criadas no destino:', criadas);
} else {
  const mapa = await lerCache('copia_pastas'); if (!mapa) { console.log('Rode antes o modo pastas.'); process.exit(1); }
  const hash = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
  const minhas = Object.keys(mapa).filter(id => hash(id) % NSHARDS === SHARD);
  let copiados = 0, jaTinha = 0, erros = 0, atalhos = 0, feitasPastas = 0, bytes = 0;
  for (const o of minhas) {
    if (!tempo()) break;
    const [orig, dest] = await Promise.all([filhos(o), filhos(mapa[o], 'id, name, md5Checksum, mimeType')]);
    const tem = new Set(dest.map(d => d.name + '|' + (d.md5Checksum || '')));
    const temNome = new Set(dest.map(d => d.name));
    const fazer = orig.filter(f => f.mimeType !== PASTA);
    // até 4 cópias ao mesmo tempo por bloco
    for (let i = 0; i < fazer.length && tempo(); i += 4) {
      await Promise.all(fazer.slice(i, i + 4).map(async f => {
        if (f.mimeType === ATALHO) { atalhos++; return; }
        if (f.md5Checksum ? tem.has(f.name + '|' + f.md5Checksum) : temNome.has(f.name)) { jaTinha++; return; }
        try { await tenta(() => drive.files.copy({ fileId: f.id, requestBody: { name: f.name, parents: [mapa[o]] }, fields: 'id', supportsAllDrives: true })); copiados++; bytes += +f.size || 0; }
        catch (e) { erros++; }
      }));
    }
    feitasPastas++;
    if (feitasPastas % 50 === 0) console.log(`bloco ${SHARD}: pastas ${feitasPastas}/${minhas.length} · copiados ${copiados} · já tinha ${jaTinha} · erros ${erros}`);
  }
  const fim = feitasPastas >= minhas.length;
  await db.collection('config').doc('inventario_estado').set({ copiaSD: { blocos: { ['b' + SHARD]: { pastas: minhas.length, feitas: feitasPastas, copiados, jaTinha, erros, atalhos, mb: Math.round(bytes / 1048576), fim, em: new Date().toISOString() } } } }, { merge: true }).catch(() => {});
  console.log(`bloco ${SHARD} ${fim ? 'TERMINOU' : 'parou no limite de tempo'}: pastas ${feitasPastas}/${minhas.length} · copiados ${copiados} · já tinha ${jaTinha} · atalhos ${atalhos} · erros ${erros} · ${Math.round(bytes / 1048576)} MB`);
}
