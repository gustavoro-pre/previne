// PREVINE · Organiza a pasta de salário (pedido do Gustavo, 28/12/2026): Folha e Contracheque por ano e mês, 13º por parcela, fora da árvore do RH.
// Parte da lista lida por salario-ler.mjs (_folhas_lidas_*). MOVE o que já está no Drive novo (o id do arquivo não muda) e COPIA o que só existe nas pastas antigas.
// Não apaga, não renomeia e não muda acesso. O que é de uma pessoa só fica na pasta dela. Também copia para "ROLETA - ARCELOR" as roletas que só existem nas pastas
// antigas e já as marca como lidas, para a Medição não mudar. MODO=org_ver só grava o plano; org_fazer executa; org_voltar devolve cada arquivo à pasta de origem.
// Repositório público: o log mostra só contagens.
import { google } from 'googleapis'; import zlib from 'node:zlib'; import { Readable } from 'node:stream';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'), dv = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
const MODO = process.env.MODO, SD = '0ACuRCZbhwVvDUk9PVA', LISTAS = '1Svp8A60yv7VdqUS2VtxtSr7XMYNuZdF6', ROL = '14oxwsXYKm4qabkHuFI4XxqbsipnswhCp', RAIZ = 'Salário (restrito)', PASTA = 'application/vnd.google-apps.folder', S = { supportsAllDrives: true }, A = { ...S, includeItemsFromAllDrives: true };
const dorme = ms => new Promise(r => setTimeout(r, ms)); async function tenta(fn, n = 6) { for (let i = 0; ; i++) try { return await fn(); } catch (e) { const c = +(e.code || e?.response?.status), m = e?.errors?.[0]?.reason || ''; if (i >= n || /insufficient|cannot|Quota|Limit.*Exceeded$/i.test(m) && !/rate/i.test(m) || ![403, 429, 500, 502, 503].includes(c)) throw e; await dorme(Math.min(60000, 1000 * 2 ** i + Math.random() * 1000)); } }
async function listar(p) { const o = []; let pageToken; do { const r = (await tenta(() => dv.files.list({ pageSize: 1000, pageToken, ...A, ...p }))).data; o.push(...(r.files || [])); pageToken = r.nextPageToken; } while (pageToken); return o; }
const baixa = async id => Buffer.from((await tenta(() => dv.files.get({ fileId: id, alt: 'media', ...S }, { responseType: 'arraybuffer' }))).data), lim = s => String(s ?? '').replace(/[\t\r\n]+/g, ' '), hora = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
const ler = b => { const [h, ...L] = zlib.gunzipSync(b).toString('utf8').split('\n'), c = h.split('\t'); return L.map(l => { const v = l.split('\t'), o = {}; c.forEach((k, i) => o[k] = v[i] ?? ''); return o; }); }, tsv = (c, L) => [c.join('\t'), ...L.map(o => c.map(k => lim(o[k])).join('\t'))].join('\n');
const grava = (nome, txt) => tenta(() => dv.files.create({ requestBody: { name: `${nome}_${hora()}.tsv.gz`, parents: [LISTAS] }, media: { mimeType: 'application/gzip', body: Readable.from(zlib.gzipSync(txt, { level: 9 })) }, fields: 'id', ...S }));
const ultima = async p => (await listar({ corpora: 'drive', driveId: SD, q: `'${LISTAS}' in parents and name contains '${p}' and trashed = false`, fields: 'nextPageToken, files(id, name)' })).sort((a, b) => b.name.localeCompare(a.name))[0], conta = (o, k) => o[k] = (o[k] || 0) + 1;

if (MODO === 'org_voltar') { const L = ler(await baixa((await ultima('_salario_feito_')).id)).filter(o => o.acao === 'mover' && o.res === 'ok'); let ok = 0; for (const o of L) { const f = (await tenta(() => dv.files.get({ fileId: o.id, fields: 'parents', ...S }))).data; await tenta(() => dv.files.update({ fileId: o.id, addParents: o.pai, removeParents: f.parents.join(','), fields: 'id', ...S })); ok++; } console.log('Voltaram', ok); process.exit(0); }

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'], F = ler(await baixa((await ultima('_folhas_lidas_')).id)), plano = [];
for (const f of F) { f.pessoas = +f.pessoas; f.comp = JSON.parse(f.comp || '{}'); f.cab = Object.keys(JSON.parse(f.cab || '{}')).join(' | '); f.mes = Object.entries(f.comp).sort((a, b) => b[1] - a[1])[0]?.[0] || ''; }
const G = new Map(); for (const f of F) (G.get(f.md5) || G.set(f.md5, []).get(f.md5)).push(f);
for (const g of G.values()) {
  const r = g[0]; if (!['extrato', 'recibo'].includes(r.tipo) || !/^20\d\d-\d\d$/.test(r.mes)) continue; const [ano, mm] = r.mes.split('-');
  // 13º: o extrato diz no cálculo; no recibo, a folha mensal traz "Folha Mensal" e o 13º não traz (o nome confirma)
  const t13 = r.tipo === 'extrato' ? /13o/i.test(r.cab) : !/Folha Mensal/i.test(r.cab) && /^(11|12)$/.test(mm) && g.some(x => /13/.test(x.nome) || x.caminho.includes('E-MAILS')), sub = t13 ? ['13º salário', ano, /Adiant/i.test(r.cab) || (r.tipo === 'recibo' && mm === '11') ? '1ª parcela' : '2ª parcela'] : [r.tipo === 'extrato' ? 'Folha' : 'Contracheque', ano, `${mm} - ${MESES[mm - 1]}`];
  const novos = g.filter(x => x.onde === 'novo' && !x.caminho.includes('E-MAILS ZOHO')), daRH = novos.filter(x => /RH \/ SALARIOS \/ CONTRA-CHEQUES/.test(x.caminho) && !/ALESSANDRO DULCELINO$/.test(x.caminho));
  if (r.pessoas < 2 && !daRH.length) continue;
  const m = r.pessoas < 2 ? daRH[0] : novos.sort((a, b) => /_CONFERIR/.test(a.caminho) - /_CONFERIR/.test(b.caminho))[0], email = g.find(x => x.onde === 'novo');
  if (m) plano.push({ acao: 'mover', ...m, destino: sub.join(' / ') }); else if (g.some(x => x.onde === 'antiga') && !email) plano.push({ acao: 'copiar', ...g.find(x => x.onde === 'antiga'), destino: sub.join(' / ') }); else plano.push({ acao: 'so_no_email', ...email, destino: sub.join(' / ') });
  novos.filter(x => x !== m).forEach(x => plano.push({ acao: 'repetido', ...x, destino: sub.join(' / ') }));
}
// contracheques da 2ª parcela já separados por pessoa pelo RH
const arv = new Map((await listar({ corpora: 'drive', driveId: SD, q: `mimeType = '${PASTA}' and trashed = false`, fields: 'nextPageToken, files(id, name, parents)' })).map(f => [f.id, f])), sep = [...arv.values()].filter(f => /^13. 2. PARCELA - Separados$/i.test(f.name.normalize('NFC')));
if (sep.length > 1) throw new Error('mais de uma pasta de separados'); if (sep[0]) plano.push({ acao: 'mover', id: sep[0].id, nome: sep[0].name, pai: sep[0].parents[0], tipo: 'pasta', caminho: 'RH / SALARIOS / ... / 13º SALARIO DE 2026', destino: '13º salário / 2026 / 2ª parcela' });
/* roletas só nas antigas */
const admin = (await import('firebase-admin')).default; admin.initializeApp({ credential: admin.credential.cert(sa) }); const est = admin.firestore().doc('config/roleta_imp'), feitos = ((await est.get()).data() || {}).feitos || {};
const RX = f => /\.(xlsx|xls|csv|slk)$/i.test(f.name) && (/roleta/i.test(f.name) || /previne\s*\d{4,}/i.test(f.name) || /^PREVINE (\d\d-\d\d|NOVEMBRO)/i.test(f.name)) && !/^~\$/.test(f.name), CR = 'nextPageToken, files(id, name, mimeType, md5Checksum, size, modifiedTime, driveId, parents, owners(emailAddress))';
const md5n = new Set((await listar({ corpora: 'drive', driveId: SD, q: `trashed = false and mimeType != '${PASTA}'`, fields: 'nextPageToken, files(md5Checksum)' })).map(f => f.md5Checksum)), rol = new Map(); for (const t of ['ROLETA', 'PREVINE']) for (const f of await listar({ corpora: 'user', q: `name contains '${t}' and trashed = false and mimeType != '${PASTA}'`, fields: CR })) if (!f.driveId && f.md5Checksum && !md5n.has(f.md5Checksum) && RX(f) && !rol.has(f.md5Checksum)) rol.set(f.md5Checksum, f);
for (const f of rol.values()) plano.push({ acao: 'roleta', id: f.id, md5: f.md5Checksum, tam: f.size, alterado: f.modifiedTime, dono: f.owners?.[0]?.emailAddress, nome: f.name, pai: f.parents?.[0], destino: 'ROLETA - ARCELOR', tipo: feitos[f.id] ? 'ja importada' : 'nunca importada' });
const cp = {}; plano.forEach(o => conta(cp, o.acao)); console.log('Plano', JSON.stringify(cp), '· MB a copiar', (plano.filter(o => /copiar|roleta/.test(o.acao)).reduce((s, o) => s + +o.tam, 0) / 1e6).toFixed(1), '· roletas já importadas', plano.filter(o => o.tipo === 'ja importada').length);
const COL = ['acao', 'res', 'id', 'novoId', 'pai', 'destino', 'tipo', 'mes', 'pessoas', 'pags', 'md5', 'tam', 'alterado', 'dono', 'caminho', 'nome', 'titulo']; await grava('_salario_plano', tsv(COL, plano)); if (MODO !== 'org_fazer') process.exit(0);

/* execução */
const filhas = new Map(); for (const f of arv.values()) filhas.set((f.parents || [])[0] + '|' + f.name, f.id);
async function pastaDe(cam) { let p = SD; for (const n of cam) { const k = p + '|' + n; if (!filhas.has(k)) filhas.set(k, (await tenta(() => dv.files.create({ requestBody: { name: n, mimeType: PASTA, parents: [p] }, fields: 'id', ...S }))).data.id); p = filhas.get(k); } return p; }
const raiz = await pastaDe([RAIZ]), r0 = {};
for (const o of plano) {
  if (!['mover', 'copiar', 'roleta'].includes(o.acao)) continue; try {
    const dest = o.acao === 'roleta' ? ROL : await pastaDe([RAIZ, ...o.destino.split(' / ')]);
    if (o.acao === 'mover') { const f = (await tenta(() => dv.files.get({ fileId: o.id, fields: 'parents, md5Checksum, trashed', ...S }))).data; if (f.trashed || (o.md5 && f.md5Checksum !== o.md5) || f.parents[0] !== o.pai) { o.res = 'mudou'; conta(r0, o.acao + '_mudou'); continue; }
      const u = (await tenta(() => dv.files.update({ fileId: o.id, addParents: dest, removeParents: o.pai, fields: 'id, parents', ...S }))).data; o.novoId = u.id; o.res = u.id === o.id && u.parents.includes(dest) && u.parents.length === 1 ? 'ok' : 'conferir'; }
    else { const c = (await tenta(() => dv.files.copy({ fileId: o.id, requestBody: { name: o.nome, parents: [dest], modifiedTime: o.alterado, appProperties: { origemId: o.id } }, fields: 'id, md5Checksum, modifiedTime', ...S }))).data; if (o.acao === 'roleta') await est.set({ feitos: { [c.id]: c.modifiedTime } }, { merge: true }); o.novoId = c.id; o.res = c.md5Checksum === o.md5 ? 'ok' : 'conferir'; }
  } catch (e) { o.res = 'erro ' + (e?.errors?.[0]?.reason || e.code || ''); } conta(r0, o.acao + '_' + o.res);
}
const perm = (await tenta(() => dv.permissions.list({ fileId: raiz, fields: 'permissions(role, type)', ...S }))).data.permissions; await grava('_salario_feito', tsv(COL, plano)); console.log('Feito', JSON.stringify(r0), '· quem abre a pasta', JSON.stringify(perm.map(p => p.type + ':' + p.role)));
process.exit(0);
