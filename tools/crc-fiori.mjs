// PREVINE · CRC (carteirinha da ArcelorMittal, baixada do SAP Fiori) × cadastro e treinamentos do portal.
// Pedido do Gustavo em 10/12/2026 (procedimento fiori.docx).
// MODO=exportar: grava no Drive compartilhado, pasta "CARTEIRINHAS CRC FIORI", o arquivo _ativos_treinamentos.json
//   (ativos, matrícula AM, função, marcações altura/quente e treinamentos), para a conferência das CRCs.
// Repositório público: o log mostra só contagens.
import admin from 'firebase-admin';
import { google } from 'googleapis';
import { Readable } from 'node:stream';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] });
const drive = google.drive({ version: 'v3', auth });
const A = { supportsAllDrives: true, includeItemsFromAllDrives: true };
const SD = '0ACuRCZbhwVvDUk9PVA';
const PASTA = 'application/vnd.google-apps.folder';
const NOME_PASTA = 'CARTEIRINHAS CRC FIORI';
const MODO = process.env.MODO || 'exportar';
const so = v => String(v ?? '').replace(/\D/g, '');
const pnOk = p => /^70\d{6}$/.test(p);

async function pasta() {
  const ex = (await drive.files.list({ q: `'${SD}' in parents and trashed = false and mimeType = '${PASTA}' and name = '${NOME_PASTA}'`, fields: 'files(id)', corpora: 'drive', driveId: SD, ...A })).data.files;
  if (ex && ex.length) return ex[0].id;
  return (await drive.files.create({ requestBody: { name: NOME_PASTA, mimeType: PASTA, parents: [SD] }, fields: 'id', supportsAllDrives: true })).data.id;
}
async function gravaArquivo(pai, nome, texto, mime = 'text/plain') {
  const media = { mimeType: mime, body: Readable.from(Buffer.from(texto)) };
  const ex = (await drive.files.list({ q: `'${pai}' in parents and trashed = false and name = '${nome}'`, fields: 'files(id)', ...A })).data.files || [];
  if (ex.length) await drive.files.update({ fileId: ex[0].id, media, supportsAllDrives: true });
  else await drive.files.create({ requestBody: { name: nome, parents: [pai] }, media, fields: 'id', supportsAllDrives: true });
}

if (MODO === 'exportar') {
  const F = []; (await db.collection('funcionarios').get()).forEach(d => F.push(Object.assign({ id: d.id }, d.data())));
  { const sit = {}; F.forEach(f => { const k = (f.ativo === false ? 'inativo' : 'ativo') + ' · ' + (f.situacao || '(sem situação)'); sit[k] = (sit[k] || 0) + 1; }); console.log('Cadastro por situação:', JSON.stringify(sit)); }
  const ativos = F.filter(f => (f.ativo !== false && f.situacao !== 'Desistiu') || f.situacao === 'Em admissão');
  const ids = new Set(ativos.map(f => f.id));
  const TR = {}; (await db.collection('treinamentos').get()).forEach(d => { const r = d.data(); if (!ids.has(r.funcionarioId)) return;
    (TR[r.funcionarioId] = TR[r.funcionarioId] || []).push({ id: d.id, tipoId: r.tipoId || '', tipoNome: r.tipoNome || '', norma: r.norma || '', inicio: r.inicio || '', termino: r.termino || '', validade: r.validade || '', origem: r.origem || '', desconsiderar: !!r.desconsiderar, dataPendente: !!r.dataPendente, nivel: r.nivel || null }); });
  const EX = {}; (await db.collection('trein_ext').get()).forEach(d => { const r = d.data(); if (!ids.has(r.funcionarioId)) return; (EX[r.funcionarioId] = EX[r.funcionarioId] || []).push({ tipo: r.tipo || '', termino: r.termino || '', validade: r.validade || '' }); });
  const CA = {}; (await db.collection('cart').select('crc.validade', 'crc.numero', 'atualizadoEm').get()).forEach(d => { const c = d.data().crc; if (c) CA[d.id] = { validade: c.validade || '', numero: c.numero || '' }; });
  const tipos = []; (await db.collection('trein_tipos').get()).forEach(d => { const t = d.data(); tipos.push({ id: d.id, nome: t.nome || '', norma: t.norma || '', validadeMeses: t.validadeMeses || 0, obrig: t.obrig || [], ativo: t.ativo !== false, desconsiderar: !!t.desconsiderar }); });
  const out = ativos.map(f => { const mats = [...new Set(['matCliente', 'pn', 'matriculaAM'].map(k => so(f[k])).filter(pnOk))];
    return { id: f.id, nome: f.nome || '', funcao: f.funcao || '', area: f.area || '', subareas: f.subareas || [], situacao: f.situacao || '', emAdmissao: f.situacao === 'Em admissão', matAM: mats, matricula: f.matricula || '', asoData: f.asoData || '', asoValidade: f.asoValidade || '', altura: !!f.altura, quente: !!f.quente, crcPortal: CA[f.id] || null, treinamentos: TR[f.id] || [], ext: EX[f.id] || [] }; })
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
  const p = await pasta();
  await gravaArquivo(p, '_ativos_treinamentos.json', JSON.stringify({ geradoEm: new Date().toISOString(), tipos, ativos: out }));
  console.log('Ativos:', out.length, '· com matrícula AM:', out.filter(a => a.matAM.length === 1).length, '· com mais de uma:', out.filter(a => a.matAM.length > 1).length, '· altura:', out.filter(a => a.altura).length, '· quente:', out.filter(a => a.quente).length, '· tipos:', tipos.length);
}

async function pdfs(p) { const out = []; let pageToken; do { const r = await drive.files.list({ q: `'${p}' in parents and trashed = false and mimeType = 'application/pdf'`, pageSize: 1000, pageToken, fields: 'nextPageToken, files(id, name, modifiedTime)', ...A }); out.push(...(r.data.files || [])); pageToken = r.data.nextPageToken; } while (pageToken); return out; }
async function baixa(id, arq) { const r = await drive.files.get({ fileId: id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' }); fs.writeFileSync(arq, Buffer.from(r.data)); }
const texto = (arq, modo) => execFileSync('pdftotext', [...(modo ? [modo] : []), arq, '-'], { encoding: 'utf8' });

if (MODO === 'amostra') {
  const p = await pasta(); const L = await pdfs(p); console.log('PDFs na pasta:', L.length);
  let out = '';
  for (const f of L.filter(x => /^70071061|^70213328/.test(x.name)).concat(L.slice(0, 2))) { await baixa(f.id, '/tmp/a.pdf');
    for (const m of ['', '-layout', '-raw']) out += `===== ${f.name} ${m || 'padrão'}\n` + texto('/tmp/a.pdf', m) + '\n';
    out += '===== pdfimages\n' + execFileSync('pdfimages', ['-list', '/tmp/a.pdf'], { encoding: 'utf8' }) + '\n'; }
  await gravaArquivo(p, '_amostra_texto.txt', out);
}

/* ===================== conferência ===================== */
const normT = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const dBR = s => { const m = String(s || '').match(/(\d{2})\.(\d{2})\.(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
const fmt = iso => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '';
const HOJE = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const NOME_T = { nr10: 'NR-10', nr10sep: 'NR-10 SEP', nr12: 'NR-12', nr35: 'NR-35 (trabalho em altura)', nr33: 'NR-33 (espaço confinado)', nr34: 'NR-34 / trabalho a quente', nr11: 'NR-11', nr18: 'NR-18', nr20: 'NR-20', nr06: 'NR-06', qualif: 'Qualificação' };
function chaveTrein(t) { const T = normT(t);
  if (/QUALIFICA/.test(T)) return 'qualif';
  if (/\bNR ?10\b/.test(T) && /\bSEP\b/.test(T)) return 'nr10sep';
  if (/\bSEP\b/.test(T) && /ELETRIC/.test(T)) return 'nr10sep';
  if (/\bNR ?10\b/.test(T) || /ELETRICIDADE/.test(T)) return 'nr10';
  if (/\bNR ?12\b/.test(T)) return 'nr12';
  if (/\bNR ?35\b|ALTURA/.test(T)) return 'nr35';
  if (/\bNR ?33\b|CONFINAD/.test(T)) return 'nr33';
  if (/\bNR ?34\b|QUENTE/.test(T)) return 'nr34';
  if (/\bNR ?11\b|PONTE ROLANTE/.test(T)) return 'nr11';
  if (/\bNR ?18\b/.test(T)) return 'nr18';
  if (/\bNR ?20\b|INFLAMAV/.test(T)) return 'nr20';
  if (/\bNR ?0?6\b/.test(T)) return 'nr06';
  return 'outro'; }
const APTO_T = { 'TRABALHO EM ALTURA': ['nr35'], 'TRABALHO A QUENTE': ['nr34'], 'NR10 E NR10 SEP': ['nr10', 'nr10sep'] };
const aptoDe = k => ({ nr35: 'TRABALHO EM ALTURA', nr34: 'TRABALHO A QUENTE', nr10: 'NR10 E NR10 SEP', nr10sep: 'NR10 E NR10 SEP' }[k]);
const APTO_NOME = { 'TRABALHO EM ALTURA': 'Apto para Trabalho em altura', 'TRABALHO A QUENTE': 'Apto para Trabalho a Quente', 'ESPACO CONFINADO': 'Apto para Espaço Confinado', 'NR10 E NR10 SEP': 'Apto para NR10 e NR10 SEP' };

function palavras(arq) {
  const html = execFileSync('pdftotext', ['-bbox', arq, '-'], { encoding: 'utf8' });
  const pg = html.match(/<page width="([\d.]+)" height="([\d.]+)"/); const W = [];
  for (const m of html.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)) W.push({ x0: +m[1], y0: +m[2], x1: +m[3], y1: +m[4], t: m[5].replace(/&amp;/g, '&') });
  return { W, pw: pg ? +pg[1] : 0, ph: pg ? +pg[2] : 0 };
}
function lerCrc(arq) {
  const raw = texto(arq, '-raw'), pad = texto(arq);
  if (/Houve um erro/i.test(raw) || !/CARTEIRA DE/.test(raw)) return { erroFiori: true };
  const L = pad.split('\n').map(s => s.trim());
  const depois = rot => { const i = L.findIndex(s => normT(s) === rot); if (i < 0) return ''; for (let k = i + 1; k < L.length; k++) if (L[k]) return L[k]; return ''; };
  let funcao = ''; { const i = L.findIndex(s => /^Função:/.test(s)); if (i >= 0) { funcao = L[i].replace(/^Função:\s*/, ''); for (let k = i + 1; k < L.length && L[k] && !/^(Apto|Responsável)/.test(L[k]); k++) funcao += ' ' + L[k]; } }
  const r = { area: depois('AREA'), pn: so(depois('PN')), nome: ((raw.match(/Nome:[ \t]*(.*)/) || [])[1] || '').trim(), aso: dBR((raw.match(/VALIDADE DO ASO:\s*([\d.]+)/) || [])[1]),
    cnh: dBR((raw.match(/Val\. CNH:\s*([\d.]{10})/) || [])[1]), funcao: funcao.trim(), aptos: [...raw.matchAll(/^Apto para (.+)$/gm)].map(m => normT(m[1])), primeiro: dBR((raw.match(/vencer:\s*([\d.]+)/) || [])[1]), trein: [] };
  // verso pela posição das palavras: a data fica na mesma altura da 1ª linha da descrição
  const { W, pw, ph } = palavras(arq); r.pw = pw; r.ph = ph;
  const desc = W.find(w => w.t === 'Descrição'), dd = W.find(w => w.t === 'DD/MM/AA'), prim = W.find(w => w.t === 'Primeiro'), cart = W.find(w => w.t === 'CARTEIRA'), val = W.find(w => w.t === 'Validade'), resp = W.find(w => /^Responsável/.test(w.t));
  if (desc && dd) {
    const xMax = dd.x1 + 15, yTop = Math.max(desc.y1, dd.y1) + 1, yBot = prim && prim.x0 < xMax ? prim.y0 - 1 : 1e9;
    const area = W.filter(w => w.x0 >= desc.x0 - 3 && w.x1 <= xMax && w.y0 >= yTop && w.y1 <= yBot);
    const datas = area.filter(w => /^\d{2}\.\d{2}\.\d{4}$/.test(w.t)).sort((a, b) => a.y0 - b.y0);
    const itens = datas.map(d => ({ y: d.y0, data: dBR(d.t), ws: [] }));
    for (const w of area.filter(w => !/^\d{2}\.\d{2}\.\d{4}$/.test(w.t)).sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0)) { let it = null; for (const i of itens) if (i.y <= w.y0 + 2) it = i; (it || itens[0] || { ws: [] }).ws.push(w); }
    r.trein = itens.map(i => { const d = i.ws.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0).map(w => w.t).join(' '); return { desc: d, data: i.data, k: chaveTrein(d) }; });
    r.box = { frente: cart ? [cart.x0 - 8, (val || desc).y0 - 6, desc.x0 - 4, (resp ? resp.y1 + 14 : desc.y0 + 260)] : null, verso: [desc.x0 - 4, (val || desc).y0 - 6, xMax + 6, (resp ? resp.y1 + 14 : desc.y0 + 260)] };
  }
  return r;
}
function appTrein(a) { const M = {}; for (const t of a.treinamentos || []) { if (t.desconsiderar) continue; const k = chaveTrein(t.norma + ' ' + t.tipoNome); if (k === 'outro') continue;
    const m = M[k] || (M[k] = { tem: true, validade: '', semData: false }); if (t.validade && t.validade > m.validade) m.validade = t.validade; if (!t.validade) m.semData = true; }
  for (const x of a.ext || []) { const k = chaveTrein(x.tipo); if (k === 'outro') continue; const m = M[k] || (M[k] = { tem: true, validade: '', semData: false }); if (x.validade && x.validade > m.validade) m.validade = x.validade; }
  return M; }
const eletrica = a => /ELETRIC|ELETROTEC|ELETRO TEC/.test(normT(a.funcao));
const quente = a => a.quente || /SOLDADOR|CALDEIREIRO|MACARIQUEIRO/.test(normT(a.funcao));
function conferir(a, c) {
  const E = [], O = []; const T = appTrein(a); const CK = {}; c.trein.forEach(t => { (CK[t.k] = CK[t.k] || []).push(t); });
  // identificação
  const na = normT(a.nome).split(' '), nc = normT(c.nome).split(' ').filter(Boolean);
  if (!nc.length) E.push('Nome em branco no crachá');
  else if (nc[0] !== na[0]) E.push(`Nome não confere com o APP: crachá "${c.nome}", APP "${a.nome}"`);
  else if (nc.length < na.filter(x => !['DA', 'DE', 'DO', 'DAS', 'DOS', 'E'].includes(x)).length && normT(a.nome) !== normT(c.nome)) O.push(`Nome incompleto no crachá: "${c.nome}" (APP: ${a.nome})`);
  if (c.pnArq && c.pn && c.pn !== c.pnArq) E.push(`PN do crachá (${c.pn}) diferente da matrícula buscada (${c.pnArq})`);
  if (/manutençao/i.test(c.funcao)) O.push('Erro de digitação na função: "manutençao"');
  // ASO
  if (!c.aso) E.push('Sem validade do ASO no crachá'); else if (c.aso < HOJE) E.push(`ASO vencido no crachá (${fmt(c.aso)})`);
  if (c.aso && a.asoValidade && a.asoValidade.slice(0, 10) !== c.aso) O.push(`Validade do ASO diferente: crachá ${fmt(c.aso)}, APP ${fmt(a.asoValidade.slice(0, 10))}`);
  // verso
  const reais = c.trein.filter(t => t.k !== 'qualif');
  if (!reais.length) E.push('Verso sem nenhum treinamento');
  if (!CK.nr12) E.push('Falta NR-12 no verso (todos devem ter)');
  for (const t of c.trein) {
    if (t.k === 'qualif') { if (t.data !== '9999-12-31') E.push(`${t.desc}: data ${fmt(t.data)}, deve ser 31/12/9999`); continue; }
    if (t.data && t.data < HOJE) E.push(`${t.desc}: vencido no crachá (${fmt(t.data)})`);
    if (t.k === 'outro') continue;
    const ap = T[t.k];
    if (!ap) O.push(`${t.desc} (${fmt(t.data)}) está no crachá mas não consta no APP`);
    else if (ap.validade && ap.validade !== t.data) E.push(`${t.desc}: data diferente do APP (crachá ${fmt(t.data)}, APP ${fmt(ap.validade)})`);
    else if (!ap.validade) O.push(`${t.desc}: no APP está sem validade (crachá ${fmt(t.data)})`);
  }
  if (!c.trein.some(t => t.k === 'qualif')) O.push('Sem a linha de Qualificação (31/12/9999) no verso');
  for (const [k, ap] of Object.entries(T)) if (['nr10', 'nr10sep', 'nr12', 'nr35', 'nr33', 'nr34', 'nr11', 'nr18', 'nr20'].includes(k) && !CK[k] && ap.validade && ap.validade >= HOJE) E.push(`Falta no crachá: ${NOME_T[k]} (válido no APP até ${fmt(ap.validade)})`);
  const prim = reais.map(t => t.data).filter(Boolean).sort()[0];
  if (prim && c.primeiro && c.primeiro !== prim) E.push(`"Primeiro treinamento a vencer" ${fmt(c.primeiro)} não bate com o verso (${fmt(prim)})`);
  if (!prim && c.primeiro === '9999-12-31') E.push('"Primeiro treinamento a vencer" 31/12/9999 porque não há treinamento');
  // frente × verso
  for (const ap of c.aptos) { const ks = APTO_T[ap]; if (!ks) continue; const falta = ks.filter(k => !CK[k]); if (falta.length) E.push(`Frente diz "${APTO_NOME[ap]}" mas falta no verso: ${falta.map(k => NOME_T[k]).join(', ')}`); }
  const precisa = new Set(); for (const k of Object.keys(CK)) { const ap = aptoDe(k); if (ap) precisa.add(ap); }
  if (eletrica(a) || T.nr10sep) precisa.add('NR10 E NR10 SEP'); if (quente(a) || (T.nr34 && T.nr34.validade >= HOJE)) precisa.add('TRABALHO A QUENTE'); if (a.altura || (T.nr35 && T.nr35.validade >= HOJE)) precisa.add('TRABALHO EM ALTURA');
  for (const ap of precisa) if (!c.aptos.includes(ap)) E.push(`Falta na frente: "${APTO_NOME[ap]}"`);
  if ((eletrica(a) || T.nr10sep) && !(CK.nr10 && CK.nr10sep)) E.push(`Elétrica (${a.funcao || 'NR-10 SEP no APP'}): precisa de NR-10 e NR-10 SEP no verso`);
  if (quente(a) && !CK.nr34) E.push(`Trabalho a quente (${a.funcao}): precisa do treinamento de trabalho a quente no verso`);
  return { E: [...new Set(E)], O: [...new Set(O)] };
}

async function lerJson(p, nome) { const f = (await drive.files.list({ q: `'${p}' in parents and trashed = false and name = '${nome}'`, fields: 'files(id)', ...A })).data.files || []; if (!f.length) return null; const r = await drive.files.get({ fileId: f[0].id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' }); return Buffer.from(r.data).toString('utf8'); }

if (MODO === 'conferir' || MODO === 'gravar') {
  const p = await pasta();
  const base = JSON.parse(await lerJson(p, '_ativos_treinamentos.json'));
  const porMat = new Map(); base.ativos.forEach(a => a.matAM.forEach(m => porMat.set(m, a)));
  const extra = new Map(); // matrícula achada pelo nome no Fiori → id do APP
  const csv = await lerJson(p, '_matriculas_por_nome.csv');
  const csvSit = new Map(); // id do APP → { mat, situacao } da busca pelo nome
  if (csv) for (const ln of csv.replace(/^\uFEFF/, '').split(/\r?\n/).slice(1)) { const c = ln.split(';').map(x => x.trim().replace(/^"|"$/g, '').replace(/""/g, '"')); const m = so(c[2]); const id = (c[0] || '').trim(); if (id && pnOk(m)) extra.set(m, id); if (id) csvSit.set(id, { mat: pnOk(m) ? m : '', sit: normT(c[4]), nomeFiori: (c[3] || '').trim() }); }
  for (const [m, a] of [...porMat]) { const cs = csvSit.get(a.id); if (cs && cs.mat && cs.mat !== m) porMat.delete(m); }
  const porId = new Map(base.ativos.map(a => [a.id, a]));
  const L = await pdfs(p); const R = []; const visto = new Set();
  for (const f of L) {
    const mat = so(f.name.replace(/\.pdf$/i, '')); if (!pnOk(mat)) continue;
    const a = porMat.get(mat) || porId.get(extra.get(mat)); await baixa(f.id, '/tmp/c.pdf'); const c = lerCrc('/tmp/c.pdf'); c.pnArq = mat;
    if (!a) { R.push({ mat, nome: c.nome || '', situacao: 'Crachá sem funcionário ativo no APP', arquivo: f.id, E: [], O: [] }); continue; }
    visto.add(a.id);
    if (c.erroFiori) { R.push({ a, mat, situacao: 'ERRO NO FIORI (crachá não carrega)', arquivo: f.id, E: ['O Fiori devolve "Houve um erro ao carregar o crachá"'], O: [] }); continue; }
    const { E, O } = conferir(a, c);
    R.push({ a, c, mat, arquivo: f.id, situacao: E.length ? 'COM ERRO' : 'CORRETA', E, O, matNova: !a.matAM.includes(mat) });
  }
  for (const a of base.ativos) if (!visto.has(a.id)) { const cs = csvSit.get(a.id);
    if (cs && /ERRO/.test(cs.sit)) R.push({ a, mat: cs.mat, situacao: 'ERRO NO FIORI (crachá não carrega)', E: ['O Fiori devolve "Houve um erro ao carregar o crachá" (também pela tela)'], O: [], matNova: !a.matAM.includes(cs.mat) });
    else R.push({ a, mat: (cs && cs.mat) || a.matAM[0] || '', situacao: 'NÃO ENCONTRADO NO FIORI', E: [], O: cs && cs.mat ? [`Parecido no Fiori: ${cs.mat} ${cs.nomeFiori} (não confirmado)`] : [] }); }
  for (const r of R) if (r.matNova && r.a && r.a.matAM.length) r.O.push(`Matrícula AM errada no APP: está ${r.a.matAM.join(', ')}, no Fiori é ${r.mat}`);
    else if (r.matNova && r.a) r.O.push(`Matrícula AM não cadastrada no APP: ${r.mat} (achada pelo nome)`);
  const cont = {}; R.forEach(r => cont[r.situacao] = (cont[r.situacao] || 0) + 1);
  console.log('PDFs:', L.length, '· resultado:', JSON.stringify(cont));
  const freq = {}; R.forEach(r => r.E.forEach(e => { const k = e.replace(/\(.*?\)|".*?"|\d{2}\/\d{2}\/\d{4}/g, '').replace(/\s+/g, ' ').trim().slice(0, 70); freq[k] = (freq[k] || 0) + 1; }));
  console.log('Erros por tipo (pessoas):'); Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 40).forEach(([k, v]) => console.log(String(v).padStart(4), k));
  // planilha
  const ExcelJS = (await import('exceljs')).default; const wb = new ExcelJS.Workbook();
  const ws1 = wb.addWorksheet('Resumo'); ws1.addRow(['Conferência das CRCs (SAP Fiori × APP Previne)', '']); ws1.addRow(['Gerado em', new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })]); ws1.addRow([]);
  Object.entries(cont).forEach(([k, v]) => ws1.addRow([k, v])); ws1.addRow([]); ws1.addRow(['Erro mais comum', 'Pessoas']); Object.entries(freq).sort((a, b) => b[1] - a[1]).forEach(([k, v]) => ws1.addRow([k, v])); ws1.getColumn(1).width = 80;
  const ws = wb.addWorksheet('Por funcionário'); ws.columns = [{ header: 'Nome (APP)', width: 38 }, { header: 'Matrícula AM', width: 13 }, { header: 'Situação APP', width: 14 }, { header: 'Resultado', width: 26 }, { header: 'O que corrigir', width: 80 }, { header: 'Observações', width: 60 }, { header: 'Função (APP)', width: 28 }, { header: 'Função (crachá)', width: 28 }, { header: 'Nome (crachá)', width: 30 }, { header: 'Frente: Apto para', width: 40 }, { header: 'Verso: treinamentos', width: 60 }, { header: 'ASO (crachá)', width: 12 }, { header: 'Matrícula achada pelo nome', width: 14 }];
  const ordem = { 'COM ERRO': 0, 'ERRO NO FIORI (crachá não carrega)': 1, 'NÃO ENCONTRADO NO FIORI': 2, 'NÃO ENCONTRADO (sem matrícula AM no APP)': 3, 'Crachá sem funcionário ativo no APP': 4, 'CORRETA': 5 };
  R.sort((x, y) => (ordem[x.situacao] ?? 9) - (ordem[y.situacao] ?? 9) || String(x.a?.nome || x.nome).localeCompare(String(y.a?.nome || y.nome), 'pt'));
  for (const r of R) { const row = ws.addRow([r.a ? r.a.nome : '', r.mat, r.a ? r.a.situacao : '', r.situacao, r.E.map(e => '• ' + e).join('\n'), r.O.map(e => '• ' + e).join('\n'), r.a ? r.a.funcao : '', r.c ? r.c.funcao : '', r.c ? r.c.nome : r.nome || '', r.c ? (r.c.aptos || []).map(x => APTO_NOME[x] || x).join('\n') : '', r.c ? (r.c.trein || []).map(t => `${t.desc} — ${fmt(t.data)}`).join('\n') : '', r.c ? fmt(r.c.aso) : '', r.matNova ? 'sim' : ''] );
    row.alignment = { wrapText: true, vertical: 'top' }; const cor = { 'CORRETA': 'FFD9F2DD', 'COM ERRO': 'FFFDE2E1' }[r.situacao] || 'FFFFF4CC'; row.getCell(4).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: cor } }; }
  ws.getRow(1).font = { bold: true }; ws.views = [{ state: 'frozen', ySplit: 1 }]; ws.autoFilter = { from: 'A1', to: 'M1' };
  const we = wb.addWorksheet('Erros (um por linha)'); we.columns = [{ header: 'Nome', width: 38 }, { header: 'Matrícula AM', width: 13 }, { header: 'Erro', width: 100 }];
  R.forEach(r => r.E.forEach(e => we.addRow([r.a ? r.a.nome : r.nome, r.mat, e]))); we.getRow(1).font = { bold: true }; we.autoFilter = { from: 'A1', to: 'C1' };
  const buf = await wb.xlsx.writeBuffer();
  await gravaArquivo(p, 'Conferência das CRCs - ' + HOJE + '.xlsx', Buffer.from(buf), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  await gravaArquivo(p, '_conferencia.json', JSON.stringify(R.map(r => ({ id: r.a?.id, nome: r.a?.nome || r.nome, mat: r.mat, situacao: r.situacao, E: r.E, O: r.O, arquivo: r.arquivo || '' }))));

  if (MODO === 'gravar') { // só as CORRETAS: imagem da frente e do verso no módulo Carteirinhas (cart/{id}.crc)
    const sharp = (await import('sharp')).default; let n = 0;
    const ok = new Set(String(process.env.IDS || '').split(',').map(s => s.trim()).filter(Boolean));
    for (const r of R.filter(r => r.situacao === 'CORRETA' && (!ok.size || ok.has(r.a.id)))) {
      await baixa(r.arquivo, '/tmp/g.pdf'); const c = lerCrc('/tmp/g.pdf'); if (!c.box) continue; const DPI = 300, k = DPI / 72;
      execFileSync('pdftoppm', ['-r', String(DPI), '-png', '-singlefile', '/tmp/g.pdf', '/tmp/g']);
      const meta = await sharp('/tmp/g.png').metadata();
      const corta = async b => { const l = Math.max(0, Math.round(b[0] * k)), t = Math.max(0, Math.round(b[1] * k)); const w = Math.min(meta.width - l, Math.round((b[2] - b[0]) * k)), h = Math.min(meta.height - t, Math.round((b[3] - b[1]) * k));
        return 'data:image/jpeg;base64,' + (await sharp('/tmp/g.png').extract({ left: l, top: t, width: w, height: h }).resize({ width: 1000, height: 1000, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer()).toString('base64'); };
      const frente = c.box.frente ? await corta(c.box.frente) : '', verso = await corta(c.box.verso);
      const venc = c.trein.filter(t => t.k !== 'qualif').map(t => t.data).filter(Boolean).sort()[0] || '';
      await db.doc('cart/' + r.a.id).set({ crc: { frente, verso, numero: r.mat, validade: [venc, c.aso].filter(Boolean).sort()[0] || '', origem: 'fiori', arquivoDrive: 'https://drive.google.com/file/d/' + r.arquivo + '/view', conferidaEm: new Date().toISOString() }, atualizadoEm: new Date().toISOString() }, { merge: true });
      n++; }
    console.log('CRCs gravadas no APP:', n);
    // matrículas AM confirmadas pelo nome no Fiori (situação "encontrado"): aprovado pelo Gustavo em 10/12/2026
    let nm = 0; for (const [id, cs] of csvSit) { if (!cs.mat || !/^ENCONTRADO$/.test(cs.sit)) continue; const a = porId.get(id); if (!a || (a.matAM.length === 1 && a.matAM[0] === cs.mat)) continue;
      await db.doc('funcionarios/' + id).update({ matCliente: cs.mat, matClienteOrigem: 'busca pelo nome no SAP Fiori (10/12/2026)', ...(a.matAM.length ? { matClienteAnterior: a.matAM.join(',') } : {}), _upd: admin.firestore.FieldValue.serverTimestamp() }); nm++; }
    console.log('Matrículas AM gravadas:', nm);
  }
}
