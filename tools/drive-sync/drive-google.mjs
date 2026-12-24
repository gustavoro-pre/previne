// O Drive de verdade, pela conta de serviço (FIREBASE_SA). Só lixeira, nunca exclusão definitiva.
import { google } from 'googleapis'; import { Readable } from 'node:stream';
export function driveGoogle(sa, driveId) {
  const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
  const A = { supportsAllDrives: true }, CAMPOS = 'id,name,mimeType,md5Checksum,size,parents,trashed,appProperties,driveId'; const PASTA = 'application/vnd.google-apps.folder';
  const dorme = ms => new Promise(r => setTimeout(r, ms));
  const tenta = async (fn, n = 5) => { for (let i = 0; ; i++) try { return await fn(); } catch (e) { const c = Number(e.code || (e.response && e.response.status)); const razao = JSON.stringify((e.errors || []).map(x => x.reason)); if (i >= n || !([429, 500, 502, 503].includes(c) || (c === 403 && /rateLimit/i.test(razao)))) throw e; await dorme(1000 * 2 ** i + Math.random() * 800); } };
  const pub = f => ({ id: f.id, nome: f.name, mime: f.mimeType, md5: f.md5Checksum || '', tam: Number(f.size || 0), pais: f.parents || [], lixeira: !!f.trashed, marca: (f.appProperties || {}).prevApp || '', pasta: f.mimeType === PASTA });
  // appProperties aceita até 124 bytes (chave + valor)
  const marcaDe = m => ({ prevApp: String(m).slice(0, 110) });
  return {
    async inicio() { return (await tenta(() => drive.changes.getStartPageToken({ driveId, ...A }))).data.startPageToken; },
    async mudancas(token) {
      const M = new Map(); let t = token, novo = '';
      do { const r = (await tenta(() => drive.changes.list({ pageToken: t, driveId, includeItemsFromAllDrives: true, includeRemoved: true, pageSize: 1000, fields: `nextPageToken,newStartPageToken,changes(fileId,removed,changeType,file(${CAMPOS}))`, ...A }))).data;
        for (const c of r.changes || []) { if (c.changeType && c.changeType !== 'file') continue; M.delete(c.fileId); M.set(c.fileId, c.removed || !c.file ? { id: c.fileId, nome: '', pais: [], lixeira: true, removido: true } : pub(c.file)); }
        t = r.nextPageToken; novo = r.newStartPageToken || novo; } while (t);
      return { itens: [...M.values()], token: novo };
    },
    async listar(p) { const L = []; let pageToken; do { const r = (await tenta(() => drive.files.list({ q: `'${p}' in parents and trashed = false`, corpora: 'drive', driveId, includeItemsFromAllDrives: true, pageSize: 1000, pageToken, fields: `nextPageToken,files(${CAMPOS})`, ...A }))).data; L.push(...(r.files || []).map(pub)); pageToken = r.nextPageToken; } while (pageToken); return L; },
    async meta(id) { try { const f = (await tenta(() => drive.files.get({ fileId: id, fields: CAMPOS, ...A }))).data; return f.driveId === driveId || id === driveId ? pub(f) : null; } catch (e) { if (Number(e.code) === 404) return null; throw e; } },
    async baixar(id) { return Buffer.from((await tenta(() => drive.files.get({ fileId: id, alt: 'media', ...A }, { responseType: 'arraybuffer' }))).data); },
    async subir({ nome, mime, pai, buf, marca }) { const f = (await tenta(() => drive.files.create({ requestBody: { name: nome, parents: [pai], appProperties: marcaDe(marca) }, media: { mimeType: mime || 'application/octet-stream', body: Readable.from(buf) }, fields: 'id,md5Checksum', ...A }))).data; return { id: f.id, md5: f.md5Checksum }; },
    async trocar(id, { buf, mime }) { return { md5: (await tenta(() => drive.files.update({ fileId: id, media: { mimeType: mime || 'application/octet-stream', body: Readable.from(buf) }, fields: 'md5Checksum', ...A }))).data.md5Checksum }; },
    async pastaNova(pai, nome) { return (await tenta(() => drive.files.create({ requestBody: { name: nome, mimeType: PASTA, parents: [pai] }, fields: 'id', ...A }))).data.id; },
    async mover(id, para) { const f = (await tenta(() => drive.files.get({ fileId: id, fields: 'parents', ...A }))).data; await tenta(() => drive.files.update({ fileId: id, addParents: para, removeParents: (f.parents || []).join(','), fields: 'id', ...A })); },
    async lixeira(id) { await tenta(() => drive.files.update({ fileId: id, requestBody: { trashed: true }, ...A })); }, async restaurar(id) { await tenta(() => drive.files.update({ fileId: id, requestBody: { trashed: false }, ...A })); }
  };
}
