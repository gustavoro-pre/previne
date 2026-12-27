// PREVINE · Migração das pastas antigas do Drive (conta antiga) para o Drive compartilhado "PREVINE – DOCUMENTAÇÃO".
// Roda no GitHub Actions com a conta de serviço (FIREBASE_SA): leitora na origem, Administradora de conteúdo no destino.
// Copia dentro do próprio Google (files.copy). NUNCA apaga, move nem renomeia nada, nem na origem nem no destino.
// MODO=simular → só lê as duas pontas, compara pelo conteúdo (md5) e grava a lista num arquivo do Drive compartilhado (restrito).
// MODO=copiar  → copia até MAX_ARQ arquivos que não existem em lugar nenhum do Drive compartilhado, na mesma árvore de pastas,
//                 dentro da pasta de migração; para se o total do destino passar de TETO_GB. Pode ser repetido: pula o que já está lá.
// SENSIVEL=sim inclui salário, folha, banco, documentos pessoais e saúde (só depois do lote sem eles).
// Repositório público: o log mostra só contagens, nunca nomes nem caminhos.
import { google } from 'googleapis';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';

const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] });
const drive = google.drive({ version: 'v3', auth });
const SD = '0ACuRCZbhwVvDUk9PVA';                      // Drive compartilhado (destino)
const PORTAL = '1Ku5Qjo0J1Di1i_9B6VYk5XOcLbZ5hW0o';    // DOCUMENTAÇÃO PORTAL antiga
const MODO = process.env.MODO === 'copiar' ? 'copiar' : 'simular';
const SENSIVEL = process.env.SENSIVEL === 'sim';
const MAX = Math.max(0, +(process.env.MAX_ARQ || 0)), TETO = +(process.env.TETO_GB || 28) * 1e9;
const TARDE = process.env.TARDE === 'sim'; // música, instalador, pacotes de modelos baixados e arquivo acima de 1 GB: só depois de decidido
const RX_TARDE = /Brindes_ePlanilhas|Gestao_e_Negocios|Pessoal_e_Diversas|Planilhas_Principais|\.mp3$|\.exe$/i;
const T0 = Date.now(), LIMITE = +(process.env.LIMITE_MIN || 320) * 60e3, tempo = () => Date.now() - T0 < LIMITE;
const PASTA = 'application/vnd.google-apps.folder', ATALHO = 'application/vnd.google-apps.shortcut';
const A = { supportsAllDrives: true, includeItemsFromAllDrives: true };
const dorme = ms => new Promise(r => setTimeout(r, ms));
const FATAIS = new Set(['storageQuotaExceeded', 'teamDriveFileLimitExceeded', 'cannotCopyFile', 'insufficientFilePermissions', 'teamDriveHierarchyTooDeep']);
const motivo = e => (e?.response?.data?.error?.errors?.[0]?.reason) || (e?.errors?.[0]?.reason) || String(e?.code || e?.response?.status || 'erro');
async function tenta(fn, n = 6) {
  for (let i = 0; ; i++) try { return await fn(); } catch (e) {
    const c = +(e.code || e?.response?.status);
    if (i >= n || FATAIS.has(motivo(e)) || ![403, 429, 500, 502, 503].includes(c)) throw e;
    await dorme(Math.min(60000, 1000 * 2 ** i + Math.random() * 1000));
  }
}
async function listar(params) {
  const out = []; let pageToken;
  do {
    const r = await tenta(() => drive.files.list({ pageSize: 1000, pageToken, ...A, ...params }));
    if (r.data.incompleteSearch) throw new Error('busca incompleta');
    out.push(...(r.data.files || [])); pageToken = r.data.nextPageToken;
  } while (pageToken);
  return out;
}
const CAMPOS = 'id, name, mimeType, md5Checksum, size, modifiedTime, createdTime, owners(emailAddress)';

/* ---------- destino: tudo o que já existe no Drive compartilhado ---------- */
const destino = await listar({ corpora: 'drive', driveId: SD, q: 'trashed = false', fields: `nextPageToken, incompleteSearch, files(${CAMPOS}, parents, appProperties)` });
const md5Dest = new Set(destino.map(f => f.md5Checksum).filter(Boolean));
let usado = destino.reduce((s, f) => s + (+f.size || 0), 0);
const filhosDest = new Map(); // pai -> Map(nome -> id) das pastas; e nomes de arquivos nativos do Google
const nativosDest = new Set();
for (const f of destino) {
  const p = (f.parents || [])[0];
  if (f.mimeType === PASTA) { if (!filhosDest.has(p)) filhosDest.set(p, new Map()); if (!filhosDest.get(p).has(f.name)) filhosDest.get(p).set(f.name, f.id); }
  else if (!f.md5Checksum) nativosDest.add(p + '|' + f.name);
}
console.log('Destino hoje: arquivos', destino.filter(f => f.mimeType !== PASTA).length, '· GB', (usado / 1e9).toFixed(2));

/* ---------- origem: pastas compartilhadas com a conta de serviço ---------- */
const raizes = (await listar({ q: 'sharedWithMe and trashed = false', fields: `nextPageToken, incompleteSearch, files(${CAMPOS})` })).filter(f => f.id !== SD);
const fila = raizes.filter(f => f.mimeType === PASTA).map(f => ({ id: f.id, cam: [f.name], portal: f.id === PORTAL }));
const arqs = raizes.filter(f => f.mimeType !== PASTA && f.mimeType !== ATALHO).map(f => ({ f, cam: ['ARQUIVOS SOLTOS'] }));
const vistas = new Set(); let falhasLeitura = 0, atalhos = 0;
// a DOCUMENTAÇÃO PORTAL pode estar dentro de outra pasta: é reconhecida pelo id e varrida uma vez só
async function trabalhador() {
  while (fila.length || ativos) {
    const pz = fila.shift(); if (!pz) { await dorme(50); continue; }
    if (vistas.has(pz.id)) continue; vistas.add(pz.id); ativos++;
    try {
      for (const f of await listar({ q: `'${pz.id}' in parents and trashed = false`, fields: `nextPageToken, incompleteSearch, files(${CAMPOS})` })) {
        if (f.mimeType === PASTA) fila.push({ id: f.id, cam: pz.cam.concat(f.name), portal: pz.portal || f.id === PORTAL });
        else if (f.mimeType === ATALHO) atalhos++;
        else arqs.push({ f, cam: pz.cam, portal: pz.portal });
      }
    } catch (e) { falhasLeitura++; }
    ativos--;
  }
}
let ativos = 0;
await Promise.all(Array.from({ length: 12 }, trabalhador));
const unicos = new Map(); for (const a of arqs) if (!unicos.has(a.f.id)) unicos.set(a.f.id, a);
const lista = [...unicos.values()];
const bytes = L => L.reduce((s, a) => s + (+a.f.size || 0), 0), gb = L => (bytes(L) / 1e9).toFixed(2);

/* ---------- comparação ---------- */
const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
const RX_SENS = /SALARI|CONTRA ?-?CHEQUE|HOLERITE|FOLHA|RESCIS|FERIAS|13 ?[ºO°]|DECIMO|\bBANCO|\bC6\b|EXTRATO|COMPROVANTE|FGTS|INSS|\bGPS\b|PENSAO|\bRH\b|FUNCIONARI|COLABORADOR|ADMISS|DEMISS|CONTRATA|MOBILIZA|CURRICUL|ATESTADO|\bASO\b|\bASOS\b|PCMSO|EXAME|SAUDE|ACIDENTE|\bCAT\b|\bRG\b|\bCPF\b|\bCNH\b|\bCTPS\b|CERTIDAO|TITULO DE ELEITOR|RESERVISTA|DOC(UMENTOS?|S)? PESSOA|PESSOAL|TRABALHISTA|PROCESSO|CONTABILIDADE|IMPOSTO|FINANCEIR|SENHA|\bCRC\b|ADVERT|CERTIFICADO|PREVINE \/ DOCUMENTACAO PORTAL|ESTAGIO|FOTO|WHATSAPP/;
const primeiro = new Map(); // md5 -> primeiro arquivo da origem que será copiado
lista.sort((a, b) => a.cam.length - b.cam.length || a.f.id.localeCompare(b.f.id));
for (const a of lista) {
  const { f } = a;
  a.sens = RX_SENS.test(norm(a.cam.join(' / ') + ' / ' + f.name));
  a.tarde = RX_TARDE.test(a.cam.join(' / ') + ' / ' + f.name) || +f.size > 1e9;
  if (f.md5Checksum) {
    if (md5Dest.has(f.md5Checksum)) a.sit = 'ja_esta';
    else if (primeiro.has(f.md5Checksum)) { a.sit = 'repetido'; a.de = primeiro.get(f.md5Checksum); }
    else { a.sit = 'falta'; primeiro.set(f.md5Checksum, f.id); }
  } else a.sit = 'google';  // Planilhas/Documentos do Google não têm md5: decide pela pasta e pelo nome na hora
}
// quem é cópia de um sensível também é sensível (mesmo conteúdo)
const md5Sens = new Set(lista.filter(a => a.sens && a.f.md5Checksum).map(a => a.f.md5Checksum));
for (const a of lista) if (a.f.md5Checksum && md5Sens.has(a.f.md5Checksum)) a.sens = true;
const por = s => lista.filter(a => a.sit === s);
console.log('Origem: pastas', vistas.size, '· arquivos', lista.length, '· GB', gb(lista), '· pastas sem leitura', falhasLeitura, '· atalhos', atalhos);
for (const s of ['ja_esta', 'falta', 'repetido', 'google']) console.log(s, por(s).length, '· GB', gb(por(s)), '· sensiveis', por(s).filter(a => a.sens).length);

/* ---------- pastas do destino ---------- */
const criando = new Map(); let criadas = 0;
async function sub(pai, nome) {
  const m = filhosDest.get(pai); if (m && m.has(nome)) return m.get(nome);
  const k = pai + '|' + nome; if (criando.has(k)) return criando.get(k);
  const p = tenta(() => drive.files.create({ requestBody: { name: nome, mimeType: PASTA, parents: [pai] }, fields: 'id', supportsAllDrives: true })).then(r => {
    if (!filhosDest.has(pai)) filhosDest.set(pai, new Map()); filhosDest.get(pai).set(nome, r.data.id); criadas++; return r.data.id; });
  criando.set(k, p); return p;
}
// pastas criadas por este script em 24/12; ids fixos porque a listagem do Google demora a mostrar o que é novo
const base = '1jy7HZiNSqptfjx6cLqHAXjPHDL8DEUwD', LISTAS = '1Svp8A60yv7VdqUS2VtxtSr7XMYNuZdF6';
console.log('Já na pasta de migração (pela marca de origem):', destino.filter(f => f.appProperties?.origemId).length);
async function pastaDe(cam) { let p = base; for (const c of cam) p = await sub(p, c); return p; }

if (MODO === 'simular') {
  await tenta(() => drive.files.update({ fileId: LISTAS, requestBody: { name: 'MIGRAÇÃO DO DRIVE ANTIGO - listas (restrito)' }, supportsAllDrives: true }));
  // lista completa num arquivo do Drive compartilhado (só quem já tem acesso a ele vê)
  const linhas = lista.map(a => [a.sit, a.sens ? 1 : 0, a.portal ? 1 : 0, a.f.id, a.de || '', a.f.md5Checksum || '', +a.f.size || 0, a.f.createdTime, a.f.modifiedTime, a.f.mimeType, a.cam.join(' / '), a.f.name, (a.f.owners || [])[0]?.emailAddress || ''].map(x => String(x).replace(/[\t\r\n]+/g, ' ')).join('\t'));
  const txt = ['sit\tsens\tportal\tid\tde\tmd5\ttam\tcriado\talterado\ttipo\tcaminho\tnome\tdono', ...linhas].join('\n');
  await tenta(() => drive.files.create({ requestBody: { name: `_lista_migracao_${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.tsv.gz`, parents: [LISTAS] }, media: { mimeType: 'application/gzip', body: Readable.from(zlib.gzipSync(txt, { level: 9 })) }, fields: 'id', supportsAllDrives: true }));
  // lista do destino, para achar conteúdo repetido dentro do próprio Drive compartilhado
  const porId = new Map(destino.map(f => [f.id, f]));
  const camDest = f => { const c = []; let p = (f.parents || [])[0], n = 0; while (porId.has(p) && n++ < 40) { c.unshift(porId.get(p).name); p = (porId.get(p).parents || [])[0]; } return c.join(' / '); };
  const ld = destino.filter(f => f.mimeType !== PASTA).map(f => [f.id, f.md5Checksum || '', +f.size || 0, f.createdTime, f.modifiedTime, f.mimeType, camDest(f), f.name].map(x => String(x).replace(/[\t\r\n]+/g, ' ')).join('\t'));
  const txd = ['id\tmd5\ttam\tcriado\talterado\ttipo\tcaminho\tnome', ...ld].join('\n');
  await tenta(() => drive.files.create({ requestBody: { name: `_lista_destino_${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.tsv.gz`, parents: [LISTAS] }, media: { mimeType: 'application/gzip', body: Readable.from(zlib.gzipSync(txd, { level: 9 })) }, fields: 'id', supportsAllDrives: true }));
  console.log('Lista gravada:', linhas.length, 'linhas · destino:', ld.length);
} else {
  const grupo = a => ((+a.f.size || 0) > 1e6 ? 2 : 0) + (a.sens ? 1 : 0); // até 1 MB primeiro; os sensíveis depois dos comuns
  const fazer = lista.filter(a => (a.sit === 'falta' || a.sit === 'google') && (SENSIVEL || !a.sens)).filter(a => a.tarde === TARDE).sort((a, b) => grupo(a) - grupo(b) || (+a.f.size || 0) - (+b.f.size || 0)).slice(0, MAX || undefined);
  let ok = 0, difere = 0, ja = 0, erros = 0, copBytes = 0, i = 0, parou = ''; const porMotivo = {};
  await Promise.all(Array.from({ length: 10 }, async () => {
    while (i < fazer.length && !parou) {
      if (!tempo()) { parou = 'tempo'; break; }
      const { f, cam } = fazer[i++]; const tam = +f.size || 0; let contou = false;
      if (usado + tam > TETO) { parou = 'teto de espaço'; break; }
      try {
        const pai = await pastaDe(cam);
        if (!f.md5Checksum && nativosDest.has(pai + '|' + f.name)) { ja++; continue; }
        usado += tam; contou = true;
        const r = await tenta(() => drive.files.copy({ fileId: f.id, requestBody: { name: f.name, parents: [pai], modifiedTime: f.modifiedTime, appProperties: { origemId: f.id } }, fields: 'id, md5Checksum, size', supportsAllDrives: true }));
        if (f.md5Checksum && r.data.md5Checksum !== f.md5Checksum) difere++; else { ok++; copBytes += tam; }
        if (ok % 500 === 0) console.log('copiados', ok, '· GB', (copBytes / 1e9).toFixed(2));
      } catch (e) { const m = motivo(e); porMotivo[m] = (porMotivo[m] || 0) + 1; erros++; if (contou) usado -= tam; if (m === 'storageQuotaExceeded' || m === 'teamDriveFileLimitExceeded') parou = m; }
    }
  }));
  console.log(`Copiados e conferidos ${ok} de ${fazer.length} · GB ${(copBytes / 1e9).toFixed(3)} · conteúdo diferente ${difere} · já existiam ${ja} · erros ${erros} ${JSON.stringify(porMotivo)} · pastas criadas ${criadas} · destino agora ${(usado / 1e9).toFixed(2)} GB${parou ? ' · parou por: ' + parou : ''}`);
}
