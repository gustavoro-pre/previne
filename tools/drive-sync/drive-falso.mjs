// Drive de mentira, na memória, para os testes: mesmas operações do Drive de verdade (drive-google.mjs).
import crypto from 'node:crypto'; const md5 = b => crypto.createHash('md5').update(b).digest('hex');
export function driveFalso() {
  let n = 0; const F = new Map(), log = [], chamadas = []; const PASTA = 'application/vnd.google-apps.folder';
  const pub = f => f && ({ id: f.id, nome: f.nome, mime: f.mime, md5: f.pasta ? '' : f.semMd5 ? '' : md5(f.buf), tam: f.pasta ? 0 : f.tam || f.buf.length, pais: [f.pai], lixeira: !!f.lixeira, marca: f.marca || '', pasta: !!f.pasta });
  const toca = id => log.push(id);
  const D = { F, chamadas,
    _pasta(nome, pai) { const id = 'P' + ++n; F.set(id, { id, nome, pai, pasta: true, mime: PASTA }); return id; },
    _por(nome, pai, txt, o) { const id = 'A' + ++n; F.set(id, { id, nome, pai, buf: Buffer.from(txt), mime: 'application/pdf', versoes: [], ...o }); toca(id); return id; },
    _mudar(id, o) { const f = F.get(id); if (o.txt) { f.versoes.push(f.buf); f.buf = Buffer.from(o.txt); } Object.assign(f, { ...o, txt: undefined }); toca(id); },
    async inicio() { return String(log.length); },
    async mudancas(t) { const ids = [...new Set(log.slice(Number(t)))]; return { itens: ids.map(i => pub(F.get(i))), token: String(log.length) }; },
    async listar(p) { return [...F.values()].filter(f => f.pai === p && !f.lixeira).map(pub); },
    async meta(id) { return pub(F.get(id)) || null; },
    async baixar(id) { return F.get(id).buf; },
    async subir({ nome, mime, pai, buf, marca }) { chamadas.push('subir'); const id = 'A' + ++n; F.set(id, { id, nome, mime, pai, buf, marca, versoes: [] }); toca(id); return { id, md5: md5(buf) }; },
    async trocar(id, { buf }) { chamadas.push('trocar'); const f = F.get(id); f.versoes.push(f.buf); f.buf = buf; toca(id); return { md5: md5(buf) }; },
    async pastaNova(pai, nome) { chamadas.push('pasta'); return D._pasta(nome, pai); },
    async mover(id, para) { chamadas.push('mover'); F.get(id).pai = para; toca(id); },
    async lixeira(id) { chamadas.push('lixeira'); F.get(id).lixeira = true; toca(id); }, async restaurar(id) { F.get(id).lixeira = false; toca(id); } };
  return D;
}
