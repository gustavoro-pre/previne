// PREVINE · Manda para a LIXEIRA do Drive compartilhado o que o Gustavo liberou em 27/12/2026 (planilha "Candidatos a exclusão - 27-12-2026"):
// repetidos (menos os documentos de medição que a planilha sugere manter) e modelos baixados. Nunca exclui de vez, nunca esvazia lixeira.
// A seleção sai das listas gravadas em 27/12 (as mesmas da planilha) e só vale se bater com a impressão digital SELO.
// MODO=refs     só lê: procura no banco do portal (cópia do dia + cache) quem aponta para os arquivos; grava o achado numa pasta restrita
// MODO=lixeira  até MAX_ARQ por vez. Antes de cada um: a cópia que fica existe, está fora da lixeira e tem o mesmo md5; o arquivo é o mesmo da lista;
//               e nada no portal aponta para ele. Se qualquer coisa não bater, o arquivo FICA.
// MODO=voltar   tira da lixeira tudo o que este script mandou (pela marca prevLixeira)
// Repositório público: o log mostra só contagens.
import zlib from 'node:zlib'; import { createHash } from 'node:crypto'; import { Readable } from 'node:stream'; import fs from 'node:fs'; import { pathToFileURL } from 'node:url';
const SD = '0ACuRCZbhwVvDUk9PVA', LISTAS = '1Svp8A60yv7VdqUS2VtxtSr7XMYNuZdF6', L_DEST = '1IBIb6gdx2Y6AI5H0EsxhKLRcThy2SS47', L_ORIG = '1SFo3JtMYwQm934voPD6lG2qVJPVXxzqL';
export const SELO = 'e96b93d2535801ddaec222415dd7fdbec11f706f4b30c15f680d019ac60f6ba2', LOTE = '2026-12-27';

/* ---------- seleção: mesma regra da planilha ---------- */
const tab = b => { const [h, ...L] = zlib.gunzipSync(b).toString('utf8').split('\n'); const c = h.split('\t'); return L.map(l => { const v = l.split('\t'), o = {}; c.forEach((k, i) => o[k] = v[i] ?? ''); return o; }); };
const ROBO = /^(Robô RDO|ROLETA|Anexos de admiss|CARTEIRINHAS|projetos-code|Prospec|_BACKUP|MIGRAÇÃO DO DRIVE ANTIGO - listas|DOCUMENTAÇÃO PORTAL \/ _ocr_rh)|^$/;
const PACOTE = /Brindes_ePlanilhas|Gestao_e_Negocios|Pessoal_e_Diversas|Planilhas_Principais/i;
export function selecionar(bDest, bOrig) {
  const D = tab(bDest), R = tab(bOrig), mail = d => d.caminho.includes('/ E-MAILS ZOHO / _ANEXOS');
  const nota = d => { const c = d.caminho; return [!c.includes('ARQUIVO MORTO') && c.includes('/ 01 - RH') ? 0 : c.includes('/ 02 - ') || c.includes('/ 03 - ') ? 1 : c.includes('ARQUIVO MORTO') ? 2 : !c.includes('E-MAILS') ? 3 : 4, c.includes('Pastas antigas') ? 1 : 0, [...c].length]; };
  const dono = d => { const p = d.caminho.split(' / '); if (p.length > 3 && p[1] === '01 - RH') return ['F', p[3], p[4] || ''].join('|');
    if (p.length > 2 && p[1].startsWith('ARQUIVO MORTO')) return (p[2].startsWith('_SEM') && p.length > 3 ? ['M', p[3], p[4] || ''] : ['M', p[2], p[3] || '']).join('|'); return 'X|' + d.caminho; };
  const G = new Map(); for (const d of D) if (d.md5 && +d.tam) (G.get(d.md5) || G.set(d.md5, []).get(d.md5)).push(d);
  const rep = [], medicao = new Set(), saem = new Set();
  for (let L of G.values()) {
    L = L.filter(d => !ROBO.test(d.caminho)).map(d => [nota(d), d]).sort((a, b) => a[0][0] - b[0][0] || a[0][1] - b[0][1] || a[0][2] - b[0][2]).map(x => x[1]); if (L.length < 2) continue;
    const fora = L.filter(d => !mail(d)), visto = new Map();
    for (const d of L) { let f; if (mail(d) && fora.length) { f = fora[0]; if (/_ANEXOS \/ (BOLETINS|APONTAMENTOS|BRO)/.test(d.caminho) && /01 - RH|ARQUIVO MORTO/.test(f.caminho)) medicao.add(d.id); }
      else { const k = mail(d) ? 'mail' : dono(d); if (!visto.has(k)) { visto.set(k, d); continue; } f = visto.get(k); } rep.push({ ...d, g: 'repetido', fica: f.id }); saem.add(d.id); }
  }
  const pac = new Set(R.filter(r => PACOTE.test(r.caminho + ' / ' + r.nome) && r.md5 && +r.tam && !/\.(mp3|exe)$/i.test(r.nome) && +r.tam <= 1e9).map(r => r.md5));
  const mod = D.filter(d => pac.has(d.md5) && !saem.has(d.id)).map(d => ({ ...d, g: 'modelo', fica: '' })), sai = [...rep.filter(d => !medicao.has(d.id)), ...mod];
  const selo = createHash('sha256').update(sai.map(d => d.id + '>' + d.fica).sort().join('\n')).digest('hex');
  return { rep: rep.length, medicao: medicao.size, mod: mod.length, sai, selo, antigos: new Set(R.map(r => r.id)) };
}

async function principal() {
  const { google } = await import('googleapis'); const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
  const dv = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
  const MODO = ['lixeira', 'voltar'].includes(process.env.MODO) ? process.env.MODO : 'refs', MAX = Math.max(0, +(process.env.MAX_ARQ || 0)), A = { supportsAllDrives: true }, dorme = ms => new Promise(r => setTimeout(r, ms));
  async function tenta(fn, n = 6) { for (let i = 0; ; i++) try { return await fn(); } catch (e) { const c = +(e.code || e?.response?.status), m = e?.errors?.[0]?.reason || ''; if (i >= n || /insufficient|cannot/i.test(m) || ![403, 429, 500, 502, 503].includes(c)) throw e; await dorme(Math.min(60000, 1000 * 2 ** i + Math.random() * 1000)); } }
  const baixa = async id => Buffer.from((await tenta(() => dv.files.get({ fileId: id, alt: 'media', ...A }, { responseType: 'arraybuffer' }))).data);
  const grava = (nome, txt) => tenta(() => dv.files.create({ requestBody: { name: nome, parents: [LISTAS] }, media: { mimeType: 'application/gzip', body: Readable.from(zlib.gzipSync(txt, { level: 9 })) }, fields: 'id', ...A }));
  const lim = s => String(s ?? '').replace(/[\t\r\n]+/g, ' '), hora = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  async function emParalelo(L, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < L.length) await fn(L[i++]); })); }

  if (MODO === 'voltar') {
    const L = []; let pageToken; do { const r = (await tenta(() => dv.files.list({ q: `appProperties has { key='prevLixeira' and value='${LOTE}' } and trashed = true`, corpora: 'drive', driveId: SD, includeItemsFromAllDrives: true, pageSize: 1000, pageToken, fields: 'nextPageToken, files(id)', ...A }))).data; L.push(...r.files); pageToken = r.nextPageToken; } while (pageToken);
    let ok = 0, erro = 0; await emParalelo(MAX ? L.slice(0, MAX) : L, 6, async f => { try { await tenta(() => dv.files.update({ fileId: f.id, requestBody: { trashed: false, appProperties: { prevLixeira: null } }, fields: 'id', ...A })); ok++; } catch { erro++; } }); return console.log('Voltaram', ok, '· erros', erro);
  }

  const S = selecionar(await baixa(L_DEST), await baixa(L_ORIG)); console.log('Repetidos', S.rep, '· medição que fica', S.medicao, '· modelos', S.mod, '· para a lixeira', S.sai.length); if (S.selo !== SELO) throw new Error('a seleção não bate com a planilha liberada: nada foi feito');

  /* quem no portal aponta para os arquivos */
  const alvo = new Map(S.sai.map(d => [d.id, d])), ACHA = /[A-Za-z0-9_-]{25,60}/g, usados = new Map(), porCol = {}, velhos = {}; const vIds = new Set(); let docs = 0;
  const olha = (onde, txt) => { docs++; for (const m of new Set(txt.match(ACHA) || [])) { const c = onde.split('/')[0]; if (alvo.has(m)) { const u = usados.get(m) || usados.set(m, []).get(m); if (!u.includes(onde)) { u.push(onde); porCol[c] = (porCol[c] || 0) + 1; } } if (S.antigos.has(m) && c !== 'cache') { if (!vIds.has(m)) velhos[c] = (velhos[c] || 0) + 1; vIds.add(m); } } };
  const pasta = (await tenta(() => dv.files.list({ q: "appProperties has { key='prevBackup' and value='raiz' } and trashed = false", corpora: 'drive', driveId: SD, includeItemsFromAllDrives: true, fields: 'files(id)', ...A }))).data.files; if (pasta.length !== 1) throw new Error('sem a cópia do banco');
  const bk = (await tenta(() => dv.files.list({ q: `'${pasta[0].id}' in parents and name contains 'banco-diario' and trashed = false`, corpora: 'drive', driveId: SD, includeItemsFromAllDrives: true, fields: 'files(id, name)', ...A }))).data.files.sort((a, b) => b.name.localeCompare(a.name))[0];
  if (!bk || (Date.now() - Date.parse(bk.name.slice(13, 23))) / 864e5 > 3) throw new Error('a cópia do banco está velha ou não existe');
  let fecho = -1, lidas = 0; const texto = zlib.gunzipSync(await baixa(bk.id)); let ini = 0; for (let k = texto.indexOf(10); k >= 0; ini = k + 1, k = texto.indexOf(10, ini)) { const l = texto.toString('utf8', ini, k); if (l.startsWith('{"fim":')) { fecho = JSON.parse(l).fim; continue; } lidas++; if (l.startsWith('{"c":')) continue; const x = JSON.parse(l); if (x.p.startsWith('drive_inv/')) continue; olha(x.p, l); }
  if (fecho !== lidas) throw new Error('cópia do banco incompleta');
  // cache (fora da cópia do banco) e o que mudou desde a cópia nas coleções que guardam link do Drive
  const admin = (await import('firebase-admin')).default; admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
  const partes = {}; for (const d of (await db.collection('cache').get()).docs) { const x = d.data(), b = x.d; if (Buffer.isBuffer(b)) { const m = /^(.*)_(\d+)$/.exec(d.id); (partes[m ? m[1] : d.id] ??= [])[m ? +m[2] : 0] = b; } else olha('cache/' + d.id, JSON.stringify(x)); }
  let ilegivel = 0; for (const [n, B] of Object.entries(partes)) { if (/^(drivelista|drivesal|copia_pastas|copia_inv_plano)$/.test(n)) continue; const j = Buffer.concat(B.filter(Boolean)); let t; try { t = zlib.gunzipSync(j).toString('utf8'); } catch { try { t = j.toString('utf8'); } catch { ilegivel++; continue; } } olha('cache/' + n, t); }
  // a cópia do banco é da manhã: relê ao vivo as coleções que guardam link do Drive
  let vivos = 0; for (const c of ['treinamentos', 'bm_import', 'hh_import', 'cart', 'config', 'entregas', 'funcionarios', 'rh_docs']) { let ult = null; for (;;) { let q = db.collection(c).orderBy('__name__').limit(300); if (ult) q = q.startAfter(ult); const r = await q.get(); for (const d of r.docs) { vivos++; olha(c + '/' + d.id, JSON.stringify(d.data())); } if (r.size < 300) break; ult = r.docs[r.size - 1]; } } console.log('Documentos relidos ao vivo', vivos);
  const dura = [...usados].filter(([, L]) => L.some(o => !o.startsWith('cache/'))).length;
  console.log('Documentos do portal lidos', docs, '· arquivos da lista que o portal usa', usados.size, '(fora do cache:', dura + ')', '· por coleção', JSON.stringify(porCol), '· cache ilegível', ilegivel);
  console.log('Arquivos da conta antiga que o portal ainda usa:', vIds.size, '· por coleção', JSON.stringify(velhos));
  await grava(`_uso_no_portal_${hora()}.tsv.gz`, ['tipo\tid\tonde', ...[...usados].map(([i, L]) => ['lista', i, L.join(' ; ')].map(lim).join('\t')), ...[...vIds].map(i => ['antiga', i, ''].join('\t'))].join('\n'));
  if (MODO === 'refs') return;

  /* lixeira */
  const usaPortal = S.sai.filter(d => usados.has(d.id)), fazer = S.sai.filter(d => !usados.has(d.id)); const res = [], cont = {}, soma = (g, m) => { cont[g] ??= {}; cont[g][m] = (cont[g][m] || 0) + 1; }; let bytes = 0;
  usaPortal.forEach(d => { res.push([d, 'FICA: o portal usa']); soma(d.g, 'fica_portal'); });
  await grava(`_lixeira_antes_${hora()}.tsv.gz`, ['id\tgrupo\tfica\tmd5\ttam\tcaminho\tnome', ...fazer.map(d => [d.id, d.g, d.fica, d.md5, d.tam, d.caminho, d.nome].map(lim).join('\t'))].join('\n'));
  const pega = id => tenta(() => dv.files.get({ fileId: id, fields: 'id, md5Checksum, trashed, parents, driveId, appProperties, capabilities(canTrash)', ...A })).then(r => r.data, e => (+(e.code || e?.response?.status) === 404 ? null : Promise.reject(e))); const fica = new Map(); let feitos = 0;
  await emParalelo(fazer, 8, async d => {
    if (MAX && feitos >= MAX) return; feitos++; let m = '';
    try {
      const x = await pega(d.id); if (!x) m = 'nao_existe_mais'; else if (x.trashed) { m = 'ja_na_lixeira'; } else if (x.driveId !== SD || x.md5Checksum !== d.md5) m = 'fica_mudou'; else if (!x.capabilities?.canTrash) m = 'fica_sem_permissao';
      if (!m && d.g === 'repetido') { if (!fica.has(d.fica)) fica.set(d.fica, pega(d.fica)); const f = await fica.get(d.fica); if (alvo.has(d.fica) || !f || f.trashed || f.driveId !== SD || f.md5Checksum !== d.md5) m = 'fica_sem_outra_copia'; }
      if (!m) { const r = (await tenta(() => dv.files.update({ fileId: d.id, requestBody: { trashed: true, appProperties: { prevLixeira: LOTE } }, fields: 'trashed', ...A }))).data; m = r.trashed ? 'lixeira' : 'fica_nao_confirmou'; if (r.trashed) bytes += +d.tam; }
    } catch (e) { m = 'fica_erro'; }
    d.pais = ''; res.push([d, m]); soma(d.g, m); if (res.length % 1000 === 0) console.log('andamento', res.length);
  });
  await grava(`_lixeira_resultado_${hora()}.tsv.gz`, ['resultado\tid\tgrupo\tfica\tmd5\ttam\tcaminho\tnome', ...res.map(([d, m]) => [m, d.id, d.g, d.fica, d.md5, d.tam, d.caminho, d.nome].map(lim).join('\t'))].join('\n'));
  console.log('Resultado', JSON.stringify(cont), '· GB na lixeira', (bytes / 1e9).toFixed(3));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) principal().then(() => process.exit(0), e => { console.log('::error::' + String(e.message || e).replace(/\s+/g, ' ').slice(0, 140)); process.exit(1); });
