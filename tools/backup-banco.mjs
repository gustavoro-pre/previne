// Backup do banco inteiro do portal e a volta dele. O log é público: só contagens.
//   MODO=rodar     cópia do dia (guardada 30 dias) e, na primeira do mês, a mensal (12 meses); depois limpa as vencidas
//   MODO=baixar + MODO=conferir   baixa a cópia mais nova, põe num banco de teste (emulador) e confere documento por documento
//   MODO=restaurar COLS=a,b  (depois de baixar) põe de volta só o que NÃO existe mais, nunca troca o que está no ar; sem GRAVAR=1 só conta
// Arquivos, numa pasta do Drive só deste backup:
//   banco-diario-AAAA-MM-DD / banco-mensal-AAAA-MM  todos os dados, uma linha por documento { p: caminho, d: dados }; o conteúdo dos anexos
//     (pesado e que quase não muda) entra como { c: caminho, u: versão, k: pacote }
//   conteudo-AAAA-MM-DD-HHMM  pacote com o conteúdo dos anexos novos daquele dia { p, u, d }. A cada 90 dias tudo é copiado de novo, para não depender de um pacote só
//   A última linha é o fecho { fim: total }: sem ela o arquivo está incompleto e não vale.
// A limpeza só enxerga arquivos com a marca deste backup, dentro da pasta dele, e manda para a lixeira do Drive (não apaga de vez).
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { createHash } from 'node:crypto'; import readline from 'node:readline'; import { pathToFileURL } from 'node:url';
const FORA = new Set(['cache', 'apagados']), SO_MENSAL = new Set(['drive_inv']); // o cache é refeito todo dia; o inventário do Drive antigo é grande e não muda
const GUARDA = { diario: 30, mensal: 12 }, MINIMO = { diario: 7, mensal: 3 }, RENOVA = 90; const NOME = { diario: /^banco-diario-(\d{4}-\d{2}-\d{2})\.ndjson\.gz$/, mensal: /^banco-mensal-(\d{4}-\d{2})\.ndjson\.gz$/, conteudo: /^conteudo-(\d{4}-\d{2}-\d{2})-\d{4}\.ndjson\.gz$/ };
export const vai = v => v == null || typeof v !== 'object' ? v : Array.isArray(v) ? v.map(vai) : typeof v.toDate === 'function' ? { $t: [v.seconds, v.nanoseconds] } : Buffer.isBuffer(v) || v instanceof Uint8Array ? { $b: Buffer.from(v).toString('base64') }
  : typeof v.path === 'string' && v.firestore ? { $r: v.path } : v.constructor && v.constructor.name === 'GeoPoint' ? { $g: [v.latitude, v.longitude] } : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, vai(x)]));
export const volta = (v, F, db) => v == null || typeof v !== 'object' ? v : Array.isArray(v) ? v.map(x => volta(x, F, db)) : v.$t ? new F.Timestamp(...v.$t) : '$b' in v ? Buffer.from(v.$b, 'base64') : v.$r ? db.doc(v.$r) : v.$g ? new F.GeoPoint(...v.$g) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, volta(x, F, db)]));
const dias = (a, b) => Math.round((Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / 864e5);

/* ---------- arquivos ---------- */
function gravador(arq) { const g = zlib.createGzip({ level: 6 }), out = fs.createWriteStream(arq); let n = 0; g.pipe(out); const fim = new Promise((ok, no) => { out.on('finish', ok); out.on('error', no); g.on('error', no); });
  const w = l => g.write(JSON.stringify(l) + '\n') || new Promise(r => g.once('drain', r)); return { por: l => { n++; return w(l); }, fechar: async () => { await w({ fim: n }); g.end(); await fim; return n; }, get n() { return n; } }; }
const linhas = arq => readline.createInterface({ input: fs.createReadStream(arq).pipe(zlib.createGunzip()), crlfDelay: Infinity });
export async function inteiro(arq) { let k = 0, fim = -1; for await (const l of linhas(arq)) if (l.startsWith('{"fim":')) fim = JSON.parse(l).fim; else k++; return fim === k; }

/* ---------- copiar ----------  sabe: Map caminho → { u, k } do que já está em algum pacote */
export async function copiar(db, F, { dir, dia, mensal, pacote, sabe }) {
  const id = F.FieldPath.documentId(), D = gravador(path.join(dir, dia)), M = mensal ? gravador(path.join(dir, mensal)) : null, r = { dados: 0, anexos: 0, novos: 0, pacotes: new Set() };
  async function paginas(q, lim, faz) { let u = null; for (;;) { let c = q.orderBy(id).limit(lim); if (u) c = c.startAfter(u); const s = await c.get(); await faz(s.docs); if (s.size < lim) return; u = s.docs[s.docs.length - 1]; } }
  const cols = (await db.listCollections()).filter(c => !FORA.has(c.id)), grupos = new Set(['p', 'd']);
  // subcoleções: o conteúdo dos anexos (p, d); uma amostra de cada coleção mostra se nasceu alguma com outro nome
  for (const c of cols) { const so = SO_MENSAL.has(c.id); if (so && !M) continue; await paginas(c, 300, async L => { for (const d of L) { const l = { p: d.ref.path, d: vai(d.data()) }; if (!so) { await D.por(l); r.dados++; } if (M) await M.por(l); } }); if (!so) await Promise.all((await c.limit(25).get()).docs.map(async d => (await d.ref.listCollections()).forEach(x => grupos.add(x.id)))); }
  const deRaiz = new Set(cols.map(c => c.id)), falta = []; const ref = async (c, u, k) => { const l = { c, u, k }; await D.por(l); if (M) await M.por(l); r.anexos++; r.pacotes.add(k); };
  // primeiro só a lista (sem baixar o conteúdo): o que não mudou desde o último pacote não é copiado de novo
  for (const g of grupos) { if (deRaiz.has(g)) throw new Error('coleção com o mesmo nome de uma subcoleção'); await paginas(db.collectionGroup(g).select(), 500, async L => { for (const d of L) { const s = sabe.get(d.ref.path), u = d.updateTime.toMillis() + '.' + d.updateTime.nanoseconds; if (s && s.u === u) await ref(d.ref.path, u, s.k); else falta.push(d.ref.path); } }); }
  if (falta.length) { const P = gravador(path.join(dir, pacote)); for (let i = 0; i < falta.length; i += 12) for (const s of await db.getAll(...falta.slice(i, i + 12).map(x => db.doc(x)))) { if (!s.exists) continue; const u = s.updateTime.toMillis() + '.' + s.updateTime.nanoseconds; await P.por({ p: s.ref.path, u, d: vai(s.data()) }); await ref(s.ref.path, u, pacote); r.novos++; } await P.fechar(); }
  await D.fechar(); if (M) await M.fechar(); r.pacotes = [...r.pacotes]; for (const a of [dia, mensal, r.novos ? pacote : null].filter(Boolean)) if (!await inteiro(path.join(dir, a))) throw new Error('cópia incompleta'); return r;
}

/* ---------- voltar ----------  lê o arquivo do dia e, para os anexos, o pacote certo de cada um */
async function percorre(dir, dia, quer, faz) {
  if (!await inteiro(path.join(dir, dia))) throw new Error('cópia incompleta'); let L = [], b = 0; const P = new Map(); const lote = async () => { if (L.length) await faz(L); L = []; b = 0; }, por = async (x, tam) => { if (b + tam > 6e6 || L.length >= 200) await lote(); L.push(x); b += tam; };
  for await (const l of linhas(path.join(dir, dia))) { const x = JSON.parse(l); if (x.c && quer(x.c)) { if (!P.has(x.k)) P.set(x.k, new Map()); P.get(x.k).set(x.c, x.u); } else if (x.p && quer(x.p)) await por(x, l.length); }
  for (const [k, M] of P) { let achou = 0; for await (const l of linhas(path.join(dir, k))) { const x = JSON.parse(l); if (x.p && M.get(x.p) === x.u) { achou++; await por(x, l.length); } } if (achou !== M.size) throw new Error('falta conteúdo num pacote'); } await lote();
}
const le = (db, L) => db.getAll(...L.map(x => db.doc(x.p)));
export async function restaurar(db, F, dir, dia, { cols, gravar }) {
  const r = { lidos: 0, existe: 0, volta: 0 }; await percorre(dir, dia, p => !cols || !cols.length || cols.includes(p.split('/')[0]), async L => { const S = await le(db, L), w = db.batch(); let k = 0; r.lidos += L.length; S.forEach((s, i) => { if (s.exists) return r.existe++; r.volta++; if (gravar) { w.create(s.ref, volta(L[i].d, F, db)); k++; } }); if (k) await w.commit(); }); return r;
}
const ord = v => v == null || typeof v !== 'object' ? v : Array.isArray(v) ? v.map(ord) : Object.fromEntries(Object.keys(v).sort().map(k => [k, ord(v[k])])); const igual = (a, b) => JSON.stringify(ord(a)) === JSON.stringify(ord(b));
export async function conferir(db, dir, dia) { const r = { ok: 0, ruim: 0 }; await percorre(dir, dia, () => true, async L => (await le(db, L)).forEach((s, i) => { s.exists && igual(vai(s.data()), L[i].d) ? r.ok++ : r.ruim++; })); return r; }

/* ---------- o que já venceu ----------  L = [{ id, nome, marca, pacotes }] · hoje = 'AAAA-MM-DD' */
const doTipo = (L, t) => L.filter(f => f.marca === t && NOME[t].test(f.nome)).map(f => ({ ...f, d: NOME[t].exec(f.nome)[1] })).sort((a, b) => b.d.localeCompare(a.d)); // da mais nova para a mais velha
export function vencidas(L, hoje) {
  const V = []; for (const t of ['diario', 'mensal']) { const x = new Date(hoje + 'T12:00:00Z'); if (t === 'diario') x.setUTCDate(x.getUTCDate() - GUARDA.diario); else { x.setUTCDate(1); x.setUTCMonth(x.getUTCMonth() - GUARDA.mensal); } const corte = x.toISOString().slice(0, t === 'diario' ? 10 : 7);
    V.push(...doTipo(L, t).slice(MINIMO[t]).filter(f => f.d < corte)); } // as mais novas ficam sempre, mesmo que o backup tenha parado por um tempo
  const sai = new Set(V.map(f => f.id)), ficam = [...doTipo(L, 'diario'), ...doTipo(L, 'mensal')].filter(f => !sai.has(f.id)); if (!ficam.length || ficam.some(f => !f.pacotes)) return V; // sem saber o que cada cópia usa, nenhum pacote sai
  const usa = new Set(ficam.flatMap(f => f.pacotes)); return V.concat(doTipo(L, 'conteudo').filter(f => !usa.has(f.nome) && dias(hoje, f.d) > 2));
}

/* ---------- Drive ---------- */
const A = { supportsAllDrives: true };
export async function pastaBackup(dv, driveId, criar) {
  const r = (await dv.files.list({ q: "appProperties has { key='prevBackup' and value='raiz' } and trashed = false", corpora: 'drive', driveId, includeItemsFromAllDrives: true, fields: 'files(id)', ...A })).data.files; if (r.length > 1) throw new Error('mais de uma pasta de backup');
  const id = r.length ? r[0].id : criar ? (await dv.files.create({ requestBody: { name: '_BACKUP DO PORTAL (restrito)', mimeType: 'application/vnd.google-apps.folder', parents: [driveId], appProperties: { prevBackup: 'raiz' }, description: 'Cópias do banco do portal. Têm salário e dados pessoais: não compartilhar.' }, fields: 'id', ...A })).data.id : null; if (!id) throw new Error('sem pasta de backup');
  // só vale se ninguém além de quem administra o drive inteiro alcança a pasta
  const P = []; let pageToken; do { const x = (await dv.permissions.list({ fileId: id, pageSize: 100, pageToken, fields: 'nextPageToken,permissions(type,role,permissionDetails(inherited))', ...A })).data; P.push(...x.permissions); pageToken = x.nextPageToken; } while (pageToken);
  if (!P.length || P.length > 3 || P.some(p => p.type !== 'user' || !['organizer', 'fileOrganizer'].includes(p.role) || (p.permissionDetails || []).some(d => !d.inherited))) throw new Error('a pasta do backup está aberta a mais gente (' + P.length + ' acessos): nada foi gravado'); return id;
}
const md5 = async arq => { const h = createHash('md5'); for await (const b of fs.createReadStream(arq)) h.update(b); return h.digest('hex'); };
export async function listar(dv, driveId, raiz) { const L = []; let pageToken; do { const r = (await dv.files.list({ q: `'${raiz}' in parents and trashed = false`, corpora: 'drive', driveId, includeItemsFromAllDrives: true, pageSize: 200, pageToken, fields: 'nextPageToken,files(id,name,md5Checksum,appProperties,description)', ...A })).data;
  L.push(...r.files.map(f => { const m = /pacotes: ?(.*)$/.exec(f.description || ''); return { id: f.id, nome: f.name, md5: f.md5Checksum, marca: (f.appProperties || {}).prevBackup, pacotes: m ? m[1].split(' ').filter(Boolean) : null }; })); pageToken = r.nextPageToken; } while (pageToken); return L; }
export async function baixar(dv, f, dir) { const arq = path.join(dir, f.nome), r = await dv.files.get({ fileId: f.id, alt: 'media', ...A }, { responseType: 'stream' }); await new Promise((ok, no) => { const o = fs.createWriteStream(arq); r.data.on('error', no).pipe(o); o.on('finish', ok); o.on('error', no); }); if (await md5(arq) !== f.md5) throw new Error('download diferente'); }
async function subir(dv, raiz, dir, nome, marca, description) { const arq = path.join(dir, nome), f = (await dv.files.create({ requestBody: { name: nome, parents: [raiz], appProperties: { prevBackup: marca }, description }, media: { mimeType: 'application/gzip', body: fs.createReadStream(arq) }, fields: 'id,md5Checksum', ...A })).data; if (f.md5Checksum !== await md5(arq)) { await dv.files.update({ fileId: f.id, requestBody: { trashed: true }, ...A }); throw new Error('a cópia chegou diferente no Drive'); } }

export async function rodar({ dv, driveId, banco, dir, agora }) {
  const local = agora.toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }), hoje = local.slice(0, 10), raiz = await pastaBackup(dv, driveId, true), L0 = await listar(dv, driveId, raiz); const dia = `banco-diario-${hoje}.ndjson.gz`, mes = `banco-mensal-${hoje.slice(0, 7)}.ndjson.gz`;
  if (L0.some(f => f.nome === dia && f.marca === 'diario')) return { jaTem: true };
  // o que já está guardado: pela última cópia do dia, só de pacotes que ainda existem e têm menos de 90 dias
  const sabe = new Map(), ult = doTipo(L0, 'diario')[0], vale = new Set(doTipo(L0, 'conteudo').filter(f => dias(hoje, f.d) < RENOVA).map(f => f.nome)); if (ult) { await baixar(dv, ult, dir); if (await inteiro(path.join(dir, ult.nome))) for await (const l of linhas(path.join(dir, ult.nome))) { const x = JSON.parse(l); if (x.c && vale.has(x.k)) sabe.set(x.c, { u: x.u, k: x.k }); } }
  const pacote = `conteudo-${hoje}-${local.slice(11, 16).replace(':', '')}.ndjson.gz`, mensal = L0.some(f => f.nome === mes && f.marca === 'mensal') ? null : mes, [db, F] = await banco(), r = await copiar(db, F, { dir, dia, mensal, pacote, sabe }), desc = `${r.dados} documentos e ${r.anexos} partes de anexos. pacotes: ${r.pacotes.join(' ')}`;
  if (r.novos) await subir(dv, raiz, dir, pacote, 'conteudo', r.novos + ' partes de anexos'); await subir(dv, raiz, dir, dia, 'diario', desc); if (mensal) await subir(dv, raiz, dir, mensal, 'mensal', desc);
  const L = await listar(dv, driveId, raiz), V = vencidas(L, hoje); for (const f of V) await dv.files.update({ fileId: f.id, requestBody: { trashed: true }, ...A });
  const mb = [r.novos ? pacote : null, dia, mensal].filter(Boolean).reduce((a, x) => a + fs.statSync(path.join(dir, x)).size, 0) / 1048576; return { ...r, mensal: !!mensal, mb, limpas: V.length, diarias: doTipo(L, 'diario').length, mensais: doTipo(L, 'mensal').length };
}
export async function trazer(dv, driveId, dir, nome) { const L = await listar(dv, driveId, await pastaBackup(dv, driveId, false)), f = nome ? L.find(x => x.nome === nome) : doTipo(L, 'diario')[0]; if (!f || !f.pacotes) throw new Error('nenhuma cópia'); for (const x of [f, ...f.pacotes.map(k => L.find(y => y.nome === k && y.marca === 'conteudo'))]) { if (!x) throw new Error('falta um pacote no Drive'); await baixar(dv, x, dir); } return f.nome; }

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const modo = process.env.MODO || 'rodar', sa = JSON.parse(process.env.FIREBASE_SA || '{}'), dir = process.env.DIR || '.', driveId = process.env.DRIVE_ID, aviso = t => console.log('::notice title=Backup do banco::' + t);
  const drive = async () => { const { google } = await import('googleapis'); return google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) }); };
  const banco = async () => { const admin = (await import('firebase-admin')).default; if (process.env.FIRESTORE_EMULATOR_HOST) admin.initializeApp({ projectId: 'demo-prova' }); else admin.initializeApp({ credential: admin.credential.cert(sa) }); return [admin.firestore(), admin.firestore]; };
  const baixada = () => fs.readdirSync(dir).filter(x => NOME.diario.test(x) || NOME.mensal.test(x)).sort().pop();
  try {
    if (!sa.project_id && modo !== 'conferir') throw new Error('sem FIREBASE_SA');
    if (modo === 'rodar') { const r = await rodar({ dv: await drive(), driveId, banco, dir, agora: new Date() }); aviso(r.jaTem ? 'a cópia de hoje já existe' : `${r.dados} documentos e ${r.anexos} partes de anexos (${r.novos} novas) · ${r.mb.toFixed(1)} MB${r.mensal ? ' · com a cópia do mês' : ''} · guardadas: ${r.diarias} do dia, ${r.mensais} do mês · vencidas para a lixeira: ${r.limpas}`); }
    else if (modo === 'baixar') { await trazer(await drive(), driveId, dir, process.env.ARQ); console.log('cópia baixada e conferida'); }
    else if (modo === 'conferir') { if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('a prova só roda no banco de teste'); const [db, F] = await banco(), r = await restaurar(db, F, dir, baixada(), { gravar: true }), c = await conferir(db, dir, baixada()); if (c.ruim || r.volta !== r.lidos) throw new Error(c.ruim + ' documentos voltaram diferentes'); aviso(`prova de volta ok: ${c.ok} documentos iguais no banco de teste`); }
    else if (modo === 'restaurar') { const [db, F] = await banco(); aviso('restauração ' + JSON.stringify(await restaurar(db, F, dir, baixada(), { cols: (process.env.COLS || '').split(',').filter(Boolean), gravar: process.env.GRAVAR === '1' }))); }
    process.exit(0);
  } catch (e) { console.log('::error title=Backup do banco::' + String(e.message || e).replace(/\s+/g, ' ').slice(0, 160)); process.exit(1); }
}
