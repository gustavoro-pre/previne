// PREVINE · Uso dos anexos dos e-mails do Zoho (pedido do Gustavo em 30/11/2026, 23h58).
// MODO=trein  → certificados (NR, integração, Take Care, Safety, CRC, certificados de curso) → treinamentos/email_<md5> (origem 'historico', arquivoDrive).
//               Válidos com validade; vencidos como histórico. Rodar de novo não duplica.
// MODO=desl   → documentos de desligamento → cópia no ARQUIVO MORTO - EX-FUNCIONÁRIOS do Drive compartilhado (NOME - CPF / RH / Restrito - salário).
// MODO=bmhh   → lê as planilhas de BOLETINS E HH e diz quais funcionários aparecem em cada boletim/HH e em que mês → planilha em _RESULTADOS.
// MODO=gap    → treinamentos esperados (NR-06 e NR-12 para todos; NR-10 para eletricistas; certificado de curso para cargos profissionais) → planilha em _RESULTADOS.
// MODO=fin    → (um zip, ARQ_ID) contas de fornecedores que não vêm por NF-e: valor, vencimento, nº da nota, linha digitável → cache/emails_fin_<id>.
// MODO=finjuntar → junta e sobe "Lançamentos sugeridos para o Conta Azul.xlsx" em _RESULTADOS (nada é lançado no Conta Azul).
// Nada é apagado. Repositório público: o log mostra só contagens.
import admin from 'firebase-admin';
import { google } from 'googleapis';
import ExcelJS from 'exceljs';
import { simpleParser } from 'mailparser';
import zlib from 'zlib';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Readable } from 'stream';
import { execSync } from 'child_process';

const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore(); db.settings({ ignoreUndefinedProperties: true });
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] });
const drive = google.drive({ version: 'v3', auth });
const A = { supportsAllDrives: true, includeItemsFromAllDrives: true };
const MODO = process.env.MODO || '';
const GRAVAR = process.env.GRAVAR === '1';
const PASTA = 'application/vnd.google-apps.folder';
const SD = '0ACuRCZbhwVvDUk9PVA';
const dorme = ms => new Promise(r => setTimeout(r, ms));
async function tenta(fn, n = 7) { for (let i = 0; ; i++) { try { return await fn(); } catch (e) { const c = e.code || (e.response && e.response.status); if (i >= n || ![403, 429, 500, 502, 503].includes(+c)) throw e; await dorme(Math.min(60000, 1000 * 2 ** i + Math.random() * 1000)); } } }
async function filhos(pasta, campos = 'id, name, mimeType, size, md5Checksum') { const out = []; let pageToken; do { const r = await tenta(() => drive.files.list({ q: `'${pasta}' in parents and trashed = false`, pageSize: 1000, pageToken, fields: `nextPageToken, files(${campos})`, ...A })); out.push(...(r.data.files || [])); pageToken = r.data.nextPageToken; } while (pageToken); return out; }
const esc = s => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
const cachePasta = {};
async function sub(pai, nome) { const k = pai + '/' + nome; if (cachePasta[k]) return cachePasta[k];
  const ex = (await tenta(() => drive.files.list({ q: `'${pai}' in parents and trashed = false and mimeType = '${PASTA}' and name = '${esc(nome)}'`, fields: 'files(id)', ...A }))).data.files;
  if (ex && ex.length) return (cachePasta[k] = ex[0].id);
  return (cachePasta[k] = (await tenta(() => drive.files.create({ requestBody: { name: nome, mimeType: PASTA, parents: [pai] }, fields: 'id', supportsAllDrives: true }))).data.id); }
async function gravarCache(nome, obj) { const gz = zlib.gzipSync(Buffer.from(JSON.stringify(obj))); const P = 900000; const partes = Math.ceil(gz.length / P);
  for (let k = 0; k < partes; k++) await db.collection('cache').doc(nome + '_' + k).set({ d: gz.subarray(k * P, (k + 1) * P) }); await db.collection('cache').doc(nome).set({ partes, em: new Date().toISOString() }); }
async function lerCache(nome) { const m = (await db.collection('cache').doc(nome).get()).data(); if (!m || !m.partes) return null; const bufs = [];
  for (let k = 0; k < m.partes; k++) bufs.push(Buffer.from((await db.collection('cache').doc(nome + '_' + k).get()).data().d)); return JSON.parse(zlib.gunzipSync(Buffer.concat(bufs)).toString()); }
const norm = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const so = v => String(v ?? '').replace(/\D/g, '');
const cpfF = c => { const d = so(c); return d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : ''; };
const HOJE = new Date().toISOString().slice(0, 10);
const addMeses = (s, n) => { const x = new Date(s + 'T12:00:00Z'); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); };
const est = (await db.collection('config').doc('emails_estado').get()).data() || {};
const P = est.pastasAnexos || {};
async function porMd5(pasta) { const m = new Map(); for (const f of await filhos(pasta)) if (f.md5Checksum && !m.has(f.md5Checksum)) m.set(f.md5Checksum, f); return m; }
async function subirXlsx(wb, NOME) { const buf = Buffer.from(await wb.xlsx.writeBuffer()); const ex = (await filhos(P._RES)).find(f => f.name === NOME);
  const media = { mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', body: Readable.from(buf) };
  if (ex) await tenta(() => drive.files.update({ fileId: ex.id, media, supportsAllDrives: true })); else await tenta(() => drive.files.create({ requestBody: { name: NOME, parents: [P._RES] }, media, fields: 'id', supportsAllDrives: true })); }
function aba(wb, nome, cols, rows) { const ws = wb.addWorksheet(nome); ws.columns = cols.map(([h, k, w]) => ({ header: h, key: k, width: w || 16 }));
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }; ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } }; ws.getRow(1).alignment = { wrapText: true, vertical: 'middle' };
  rows.forEach(r => ws.addRow(r)); ws.autoFilter = { from: 'A1', to: { row: 1, column: cols.length } }; ws.views = [{ state: 'frozen', ySplit: 1 }]; return ws; }
const funcs = async () => { const F = []; (await db.collection('funcionarios').get()).forEach(d => { const f = d.data(); F.push({ id: d.id, ...f, n: norm(f.nome) }); }); return F; };

// ============ certificados → treinamentos ============
if (MODO === 'trein') {
  const L = (await lerCache('emails_anx')) || [];
  const F = new Map((await funcs()).map(f => [f.id, f]));
  const TT = []; (await db.collection('trein_tipos').get()).forEach(d => TT.push({ id: d.id, ...d.data() }));
  const porNome = k => TT.find(t => norm(t.nome).includes(k));
  const ja = new Set(); (await db.collection('treinamentos').select('funcionarioId', 'tipoNome', 'termino').get()).forEach(d => { const x = d.data(); ja.add(x.funcionarioId + '|' + norm(x.tipoNome) + '|' + x.termino); });
  const md5 = await porMd5(P.DOC);
  const ACEITA = /^(NR-|INTEGRA|TAKE CARE|SAFETY|CRC|CERTIFICADO)/;
  const cont = { linhas: 0, semPessoa: 0, naoTreino: 0, semData: 0, semArquivo: 0, repetido: 0, gravados: 0, validos: 0, vencidos: 0, comTipo: 0 };
  const vistos = new Set(); let lote = db.batch(), n = 0;
  for (const l of L.filter(x => x.cat === 'DOCUMENTO')) {
    cont.linhas++;
    if (!l.funcId || !F.has(l.funcId)) { cont.semPessoa++; continue; }
    if (!ACEITA.test(l.tipoDoc || '')) { cont.naoTreino++; continue; }
    const data = l.emissao && l.emissao >= '2005-01-01' && l.emissao <= HOJE ? l.emissao : '';
    if (!data) { cont.semData++; continue; }
    const arq = md5.get(l.md5); if (!arq) { cont.semArquivo++; continue; }
    const f = F.get(l.funcId); const td = l.tipoDoc;
    let t = null, nome = '';
    if (/^NR-/.test(td)) { const nr = td.replace('NR-', 'NR ').replace(' SEP', ''); const sep = /SEP/.test(td);
      let C = TT.filter(x => norm(x.norma).replace(/ /g, '') === norm(nr).replace(/ /g, '') || norm(x.norma).startsWith(norm(nr) + ' '));
      C = sep ? (C.filter(x => norm(x.nome).includes('SEP')).length ? C.filter(x => norm(x.nome).includes('SEP')) : C) : C.filter(x => !norm(x.nome).includes('SEP'));
      C = C.filter(x => !norm(x.nome).includes('RECICLAGEM')).concat(C.filter(x => norm(x.nome).includes('RECICLAGEM'))); t = C[0] || null; nome = t ? t.nome : td + ' (e-mail)'; }
    else if (/^INTEGRA/.test(td)) { t = porNome('INTEGRA'); nome = t ? t.nome : 'Integração de segurança ArcelorMittal'; }
    else if (td === 'TAKE CARE') { t = porNome('TAKE CARE'); nome = t ? t.nome : 'Take Care'; }
    else if (td === 'SAFETY') { t = porNome('SAFETY'); nome = t ? t.nome : 'Safety'; }
    else if (td === 'CRC') { t = porNome('CRC'); nome = t ? t.nome : 'CRC'; }
    else { nome = 'Certificado: ' + String(l.arquivo || '').replace(/\.[a-z0-9]+$/i, '').slice(0, 80); }
    const chave = f.id + '|' + norm(nome) + '|' + data;
    if (ja.has(chave) || vistos.has(chave) || vistos.has(f.id + '|' + l.md5)) { cont.repetido++; continue; }
    vistos.add(chave); vistos.add(f.id + '|' + l.md5);
    const validade = l.validade && l.validade > data && l.validade !== addMeses(data, 0) ? l.validade : (t && +t.validadeMeses ? addMeses(data, +t.validadeMeses) : '');
    const r = { origem: 'historico', funcionarioId: f.id, nome: String(f.nome || '').trim(), matricula: String(f.matricula || ''), cpf: String(f.cpf || ''), funcao: String(f.funcao || ''),
      tipoId: t ? t.id : '', tipoNome: nome, norma: String((t && t.norma) || (/^NR-/.test(td) ? td.replace(' SEP', '') : '')), cargaHoraria: t ? +t.cargaHoraria || 0 : 0, conteudo: '',
      inicio: data, termino: data, validade, local: '', instrutor: '', codigo: 'MAIL-' + l.md5.slice(0, 8),
      arquivoDrive: { id: arq.id, nome: arq.name, caminho: 'E-MAILS ZOHO/_ANEXOS/' + 'CERTIFICADOS E DOCUMENTOS DE FUNCIONÁRIOS' }, validadeOrigem: validade ? (validade === l.validade ? 'certificado' : 'padrao do tipo') : '',
      _upd: admin.firestore.FieldValue.serverTimestamp(), criadoEm: new Date().toISOString(), por: 'importacao-emails (aprovado por Gustavo Rogel de Almeida em 30/11/2026)' };
    cont.gravados++; if (t) cont.comTipo++; if (validade && validade >= HOJE) cont.validos++; else cont.vencidos++;
    if (GRAVAR) { lote.set(db.doc('treinamentos/email_' + l.md5), r, { merge: true }); if (++n >= 300) { await lote.commit(); lote = db.batch(); n = 0; } }
  }
  if (GRAVAR && n) await lote.commit();
  await db.doc('config/trein_email').set({ em: new Date().toISOString(), gravar: GRAVAR, cont });
  console.log((GRAVAR ? 'GRAVADO' : 'TESTE') + ' ·', JSON.stringify(cont));
}

// ============ desligamentos → arquivo morto ============
if (MODO === 'desl') {
  const L = ((await lerCache('emails_anx')) || []).filter(x => x.cat === 'DESLIGAMENTO');
  const F = new Map((await funcs()).map(f => [f.id, f]));
  const mapa = await lerCache('copia_pastas'); const raiz = mapa && mapa['1Ku5Qjo0J1Di1i_9B6VYk5XOcLbZ5hW0o'];
  if (!raiz) { console.log('sem mapa de pastas'); process.exit(1); }
  const MORTO = await sub(raiz, 'ARQUIVO MORTO - EX-FUNCIONÁRIOS');
  const md5 = await porMd5(P.DESL);
  let TEM = true; try { execSync('which pdftotext', { stdio: 'ignore' }); } catch { TEM = false; }
  async function nomeDoPdf(id) { if (!TEM) return ''; const f = '/tmp/d_' + id + '.pdf';
    const r = await tenta(() => drive.files.get({ fileId: id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' })); fs.writeFileSync(f, Buffer.from(r.data));
    let t = ''; try { t = execSync(`pdftotext -l 2 -q "${f}" -`, { maxBuffer: 2e7, timeout: 30000 }).toString(); } catch {} fs.unlinkSync(f);
    const m = t.match(/(?:NOME(?: DO (?:EMPREGADO|TRABALHADOR|FUNCION[AÁ]RIO))?|EMPREGADO|TRABALHADOR)\s*[:\n]\s*([A-ZÀ-Ü][A-ZÀ-Ü ]{8,60})/) ; return m ? m[1].replace(/\s+/g, ' ').trim() : ''; }
  const cont = { linhas: L.length, copiados: 0, jaTinha: 0, ex: 0, ativoConferir: 0, semCadastro: 0, semNome: 0, semArquivo: 0 };
  const feitos = new Set();
  for (const l of L) {
    const arq = md5.get(l.md5); if (!arq) { cont.semArquivo++; continue; }
    if (feitos.has(l.md5)) continue; feitos.add(l.md5);
    let dest;
    const f = l.funcId && F.get(l.funcId);
    if (f && f.ativo === false) { cont.ex++; dest = await sub(await sub(await sub(MORTO, String(f.nome).toUpperCase().trim() + (cpfF(f.cpf) ? ' - CPF ' + cpfF(f.cpf) : '')), 'RH'), 'Restrito - salário'); }
    else if (f) { cont.ativoConferir++; dest = await sub(await sub(MORTO, '_CONFERIR - DESLIGAMENTO DE QUEM ESTÁ ATIVO NO PORTAL'), String(f.nome).toUpperCase().trim()); }
    else { const nm = /\.pdf$/i.test(arq.name) ? (await nomeDoPdf(arq.id)) : '';
      if (nm) { cont.semCadastro++; dest = await sub(await sub(await sub(await sub(MORTO, '_SEM CADASTRO NO PORTAL'), nm.toUpperCase()), 'RH'), 'Restrito - salário'); }
      else { cont.semNome++; dest = await sub(MORTO, '_DESLIGAMENTOS SEM IDENTIFICAÇÃO (e-mails)'); } }
    const tem = (await tenta(() => drive.files.list({ q: `'${dest}' in parents and trashed = false and name = '${esc(arq.name)}'`, fields: 'files(id, md5Checksum)', ...A }))).data.files || [];
    if (tem.some(x => x.md5Checksum === arq.md5Checksum)) { cont.jaTinha++; continue; }
    await tenta(() => drive.files.copy({ fileId: arq.id, requestBody: { name: arq.name, parents: [dest] }, supportsAllDrives: true, fields: 'id' })); cont.copiados++;
  }
  await db.doc('config/emails_estado').set({ desl: { ...cont, em: new Date().toISOString() } }, { merge: true });
  console.log(JSON.stringify(cont));
}

// ============ boletins e HH: quem aparece e em que mês ============
if (MODO === 'bmhh') {
  const F = (await funcs()).filter(f => f.n.split(' ').length >= 2);
  for (const f of F) { const t = f.n.split(' ').filter(x => x.length > 2 && !['DOS', 'DAS', 'DES'].includes(x)); f.pri = t[0]; f.ult = t[t.length - 1]; f.t = t; }
  const MES = { JANEIRO: '01', FEVEREIRO: '02', MARCO: '03', ABRIL: '04', MAIO: '05', JUNHO: '06', JULHO: '07', AGOSTO: '08', SETEMBRO: '09', OUTUBRO: '10', NOVEMBRO: '11', DEZEMBRO: '12' };
  function mesDe(s) { const N = norm(s); for (const [k, v] of Object.entries(MES)) { const m = N.match(new RegExp(k + '\\D{0,6}(20\\d\\d)')); if (m) return m[1] + '-' + v; }
    const p = s.match(/(\d{1,2})[-./](\d{1,2})[-./](\d{2,4})\s*(?:a|até|-)\s*(\d{1,2})[-./](\d{1,2})[-./](\d{2,4})/i); if (p) { const y = p[6].length === 2 ? '20' + p[6] : p[6]; return y + '-' + p[5].padStart(2, '0'); }
    const q = N.match(/\b(0?[1-9]|1[0-2])[ \/-](20\d\d)\b/); if (q) return q[2] + '-' + q[1].padStart(2, '0'); return ''; }
  const arqs = (await filhos(P.BM)).filter(f => /\.(xlsx|xlsm)$/i.test(f.name));
  const linhas = []; const cont = { arquivos: arqs.length, lidos: 0, erros: 0, comPessoa: 0, xls: (await filhos(P.BM)).filter(f => /\.xls$/i.test(f.name)).length };
  for (const a of arqs) {
    let wb; try { const r = await tenta(() => drive.files.get({ fileId: a.id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' })); wb = new ExcelJS.Workbook(); await wb.xlsx.load(Buffer.from(r.data)); } catch { cont.erros++; continue; }
    cont.lidos++;
    const textoCab = []; const achados = new Map();
    wb.eachSheet(ws => { let k = 0; ws.eachRow({ includeEmpty: false }, (row, rn) => { if (++k > 3000) return; const vals = []; row.eachCell({ includeEmpty: false }, c => { let v = c.value; if (v && typeof v === 'object') v = v.result ?? v.text ?? (v.richText ? v.richText.map(x => x.text).join('') : ''); if (v instanceof Date) v = isNaN(v) ? '' : v.toISOString().slice(0, 10); vals.push(v); });
      const txt = vals.filter(v => typeof v === 'string').join(' | '); if (rn <= 15) textoCab.push(txt);
      const N = ' ' + norm(txt) + ' ';
      for (const f of F) { if (achados.has(f.id)) continue; if (N.includes(' ' + f.n + ' ') || (f.t.length >= 3 && N.includes(' ' + f.pri + ' ') && N.includes(' ' + f.ult + ' ') && f.t.filter(x => N.includes(' ' + x + ' ')).length >= 3)) {
        const nums = vals.filter(v => typeof v === 'number' && v > 0 && v < 1000); achados.set(f.id, { aba: ws.name, linha: rn, nums: nums.slice(0, 6).join(' / ') }); } } }); });
    const cab = textoCab.join(' '); const mes = mesDe(a.name) || mesDe(cab);
    const pedido = (a.name.match(/\b(57\d{8}|44\d{8}|45\d{8})\b/) || cab.match(/\b(57\d{8}|44\d{8}|45\d{8})\b/) || [])[1] || '';
    const tipo = /\bHH\b|HTT|HOMEM/i.test(a.name) ? 'HH' : 'Boletim';
    if (!achados.size) linhas.push({ arquivo: a.name, tipo, mes, pedido, pessoa: '(nenhum funcionário do cadastro encontrado)', funcao: '', ativo: '', aba: '', valores: '' });
    for (const [id, x] of achados) { const f = F.find(y => y.id === id); cont.comPessoa++; linhas.push({ arquivo: a.name, tipo, mes, pedido, pessoa: f.nome, funcao: f.funcao || '', ativo: f.ativo === false ? 'Não' : 'Sim', aba: x.aba, valores: x.nums }); }
  }
  const wb = new ExcelJS.Workbook();
  // resumo pessoa × mês
  const meses = [...new Set(linhas.map(l => l.mes).filter(Boolean))].sort();
  const porP = {}; linhas.filter(l => l.funcao !== '' || l.ativo).forEach(l => { if (/^\(/.test(l.pessoa)) return; const p = porP[l.pessoa] = porP[l.pessoa] || { pessoa: l.pessoa, funcao: l.funcao, ativo: l.ativo }; if (l.mes) p[l.mes] = (p[l.mes] ? p[l.mes] + ', ' : '') + l.tipo + (l.pedido ? ' ' + l.pedido : ''); });
  for (const p of Object.values(porP)) for (const m of meses) if (p[m]) p[m] = [...new Set(p[m].split(', '))].join(', ');
  aba(wb, 'Pessoa × mês', [['Funcionário', 'pessoa', 36], ['Função', 'funcao', 24], ['Ativo', 'ativo', 7], ...meses.map(m => [m, m, 22])], Object.values(porP).sort((a, b) => a.pessoa.localeCompare(b.pessoa)));
  aba(wb, 'Detalhe por arquivo', [['Arquivo', 'arquivo', 60], ['Tipo', 'tipo', 9], ['Mês', 'mes', 9], ['Pedido', 'pedido', 13], ['Funcionário', 'pessoa', 36], ['Função', 'funcao', 22], ['Ativo', 'ativo', 7], ['Aba', 'aba', 16], ['Números na linha', 'valores', 26]], linhas.sort((a, b) => (b.mes || '').localeCompare(a.mes || '') || a.arquivo.localeCompare(b.arquivo)));
  await subirXlsx(wb, 'Funcionários nos boletins e HH (por mês).xlsx');
  console.log(JSON.stringify({ ...cont, pessoas: Object.keys(porP).length, meses: meses.length }));
}

// ============ treinamentos esperados × o que existe ============
if (MODO === 'gap') {
  const F = (await funcs()).filter(f => f.ativo !== false);
  const T = new Map(); (await db.collection('treinamentos').get()).forEach(d => { const x = d.data(); if (!x.funcionarioId) return; (T.get(x.funcionarioId) || T.set(x.funcionarioId, []).get(x.funcionarioId)).push(x); });
  const CUR = {}; (await db.collection('cursos').get()).forEach(d => { const c = d.data(); const N = norm(c.nome + ' ' + (c.norma || '')); for (const nr of [6, 10, 12]) if (new RegExp('NR ?0?' + nr + '\\b').test(N)) CUR[d.id] = nr; });
  const EAD = new Map(); (await db.collection('matriculas').get()).forEach(d => { const m = d.data(); const cid = m.cursoId || d.id.split('_')[0]; const fid = m.funcionarioId || d.id.split('_').slice(1).join('_'); const nr = CUR[cid]; if (!nr) return;
    const k = fid + '|' + nr; const atual = EAD.get(k); const st = m.concluidoEm ? 'Concluído no EAD ' + String(m.concluidoEm).slice(0, 10) : 'Matriculado no EAD (não concluiu)'; if (!atual || m.concluidoEm) EAD.set(k, st); });
  const temNR0 = (lst, nr) => { const r = lst.filter(x => new RegExp('NR.?\\s?0?' + nr + '\\b').test(norm(x.norma + ' ' + x.tipoNome)) && !(nr === 10 && /SEP/.test(norm(x.tipoNome)) && false)); if (!r.length) return { s: 'Não tem', v: '' };
    const v = r.map(x => x.validade || '').sort().pop(); return { s: !v ? 'Tem (sem validade)' : v >= HOJE ? 'Válido' : 'Vencido', v }; };
  // arquivos do inventário do Drive que citam cada NR (para ver o que existe e não virou treinamento)
  const DI = new Map(); const porCpfG = new Map(F.map(f => [so(f.cpf), f]));
  for (const tp of ['NR', 'CERTIFICADO']) (await db.collection('drive_inv').where('tipo', '==', tp).get()).forEach(d => { const o = d.data(); if (o.destino !== 'pessoa') return;
    const f = String(o.pkey || '').startsWith('cpf_') ? porCpfG.get(o.pkey.slice(4)) : F.find(x => x.id === String(o.pkey || '').slice(2)); if (!f) return;
    for (const nr of o.nrs || []) { const k = f.id + '|' + nr; const a = DI.get(k) || { n: 0, semData: 0 }; a.n++; if (!o.data) a.semData++; DI.set(k, a); } });
  const PROF = /ELETRIC|MEC[AÂ]N|T[EÉ]CNIC|ANALIST|ENGENH|SOLDAD|CALDEIR|TORNEIR|PEDREIR|PINTOR|ENCARREG|SUPERVIS|OPERADOR DE PONTE|MA[CÇ]ARIQ|MONTADOR|REFRAT|PLANEJ|ALMOXARIF|CONSULTOR|L[IÍ]DER/;
  const rows = [];
  for (const f of F.sort((a, b) => String(a.nome).localeCompare(String(b.nome)))) {
    const lst = (T.get(f.id) || []).filter(x => !x.desconsiderar); const fn = norm(f.funcao + ' ' + f.cargo);
    const temNR = (l, nr) => { const r = temNR0(l, nr); const e = EAD.get(f.id + '|' + nr); if ((r.s === 'Não tem' || r.s === 'Vencido') && e) return { s: e.startsWith('Concluído') ? e : r.s + ' · ' + e, v: r.v }; return r; };
    const nr06 = temNR(lst, 6), nr12 = temNR(lst, 12), nr10 = /ELETRIC/.test(fn) ? temNR(lst, 10) : { s: 'Não exigido', v: '' };
    const cert = PROF.test(fn) ? (lst.some(x => x.tipoId === 'cert_prof') ? 'Tem' : 'Não achado') : 'Não exigido';
    const ruim = x => /^(Não tem|Vencido)/.test(x.s);
    const falta = [ruim(nr06) ? 'NR-06' : '', ruim(nr12) ? 'NR-12' : '', ruim(nr10) ? 'NR-10' : '', cert === 'Não achado' ? 'Certificado do curso' : ''].filter(Boolean).join(', ');
    const di = nr => { const a = DI.get(f.id + '|' + nr); return a ? a.n + (a.semData ? ' (' + a.semData + ' sem data)' : '') : ''; };
    const nv = id => { const l = lst.filter(x => x.tipoId === id); if (!l.length) return 'Não tem'; const m = Math.max(0, ...l.map(x => +x.nivel || 0)); return m ? 'Nível ' + m : 'Tem (nível não identificado)'; };
    rows.push({ tc: nv('takecare'), sf: nv('safety'), d06: di('NR-06'), d12: di('NR-12'), d10: di('NR-10'), nome: f.nome, funcao: f.funcao, area: f.area || '', sub: f.subarea || '', nr06: nr06.s, v06: nr06.v, nr12: nr12.s, v12: nr12.v, nr10: nr10.s, v10: nr10.v, cert, falta: falta || 'OK', total: lst.length });
  }
  const wb = new ExcelJS.Workbook();
  aba(wb, 'Treinamentos esperados', [['Funcionário', 'nome', 36], ['Função', 'funcao', 26], ['Área', 'area', 12], ['Subárea', 'sub', 14], ['NR-06', 'nr06', 14], ['Validade NR-06', 'v06', 11], ['NR-12', 'nr12', 14], ['Validade NR-12', 'v12', 11], ['NR-10 (eletricistas)', 'nr10', 14], ['Validade NR-10', 'v10', 11], ['Certificado do curso (cargos profissionais)', 'cert', 16], ['Take Care (maior nível)', 'tc', 16], ['Safety (maior nível)', 'sf', 16], ['O que falta', 'falta', 34], ['Treinamentos no portal', 'total', 10], ['Arquivos no Drive citando NR-06', 'd06', 12], ['… NR-12', 'd12', 10], ['… NR-10', 'd10', 10]], rows);
  await subirXlsx(wb, 'Treinamentos esperados por funcionário.xlsx');
  const c = k => rows.filter(r => r.falta.includes(k)).length;
  console.log(JSON.stringify({ comArqNR06: rows.filter(r => r.d06).length, comArqNR12: rows.filter(r => r.d12).length, ativos: rows.length, ok: rows.filter(r => r.falta === 'OK').length, faltaNR06: c('NR-06'), faltaNR12: c('NR-12'), faltaNR10: c('NR-10'), faltaCert: c('Certificado') }));
}

// ============ BRO e contas de fornecedores (lê os zips de novo, com o texto inteiro) ============
const RX_BRO = /(\d{7})\s+(\d{2}\/\d{2}\/\d{4})\s+PREVINE[\s\S]{0,80}?R\$\s*([\d.]+,\d{2})\s+(\d{10})\s+(\d{10})\s+(?:\d{1,4}\s+)?(\d{10})\s+(\d{4})/g;
const brl = s => +String(s).replace(/\./g, '').replace(',', '.');
function pdfTxt(buf) { const f = '/tmp/_q_' + crypto.randomBytes(4).toString('hex') + '.pdf'; fs.writeFileSync(f, buf);
  try { return execSync(`pdftotext -layout -l 3 -q "${f}" -`, { maxBuffer: 2e7, timeout: 30000 }).toString(); } catch { return ''; } finally { try { fs.unlinkSync(f); } catch {} } }
function extraiConta(t) {
  const T = t.replace(/\s+/g, ' ');
  const vals = [...T.matchAll(/(?:valor (?:total|do documento|cobrado|a pagar|l[ií]quido|dos servi[cç]os|da nota)|total (?:a pagar|da nota|geral)|\(=\) valor do documento)\D{0,25}([\d.]{1,12},\d{2})/gi)].map(m => brl(m[1])).filter(v => v > 0);
  const todos = [...T.matchAll(/R\$\s*([\d.]{1,12},\d{2})/g)].map(m => brl(m[1])).filter(v => v > 0);
  const valor = vals.length ? Math.max(...vals) : todos.length ? Math.max(...todos) : 0;
  const venc = (T.match(/vencimento\D{0,20}(\d{2}\/\d{2}\/\d{4})/i) || [])[1] || '';
  const emis = (T.match(/(?:data (?:de |da )?emiss[aã]o|emitida em|data e hora da emiss[aã]o)\D{0,20}(\d{2}\/\d{2}\/\d{4})/i) || [])[1] || '';
  const nf = (T.match(/(?:n[uú]mero da (?:nota|nfs-?e)|nfs-?e\s*(?:n[ºo°.]*)?|nota fiscal(?: de servi[cç]os?)?(?: eletr[oô]nica)?\s*(?:n[ºo°.]*)?)\s*:?\s*(\d{2,12})/i) || [])[1] || '';
  const linha = (T.match(/\b(\d{5}\.?\d{5}\s?\d{5}\.?\d{6}\s?\d{5}\.?\d{6}\s?\d\s?\d{14})\b/) || [])[1] || '';
  const cnpjs = [...T.matchAll(/\b(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})\b/g)].map(m => m[1]).filter(c => c !== '03.052.261/0001-43');
  const razao = (T.match(/(?:raz[aã]o social|prestador(?: de servi[cç]os)?|benefici[aá]rio|cedente)\s*:?\s*([A-ZÀ-Ü0-9][A-ZÀ-Ü0-9 .&\-]{4,70}?)(?=\s+(?:CNPJ|CPF|E-?mail|Endere|Inscri|CCM|Ag[eê]ncia|\d{2}\.\d{3}))/i) || [])[1] || '';
  return { valor, venc, emis, nf, linha: linha.replace(/\s/g, ''), cnpj: cnpjs[0] || '', razao: razao.trim() };
}
if (MODO === 'ler2') {
  const ID = process.env.ARQ_ID; const z = (est.zips || []).find(x => x.id === ID) || { id: ID };
  const dir = '/tmp/em2_' + ID; fs.mkdirSync(dir, { recursive: true }); const arq = path.join(dir, 'a.bin');
  const res = await tenta(() => drive.files.get({ fileId: ID, alt: 'media', supportsAllDrives: true }, { responseType: 'stream' }));
  await new Promise((ok, err) => res.data.pipe(fs.createWriteStream(arq)).on('finish', ok).on('error', err));
  const ex = path.join(dir, 'x'); fs.mkdirSync(ex); execSync(`unzip -qq -o "${arq}" -d "${ex}" || true`, { stdio: 'ignore' }); fs.unlinkSync(arq);
  const arquivos = []; const anda = d => { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (fs.statSync(p).isDirectory()) anda(p); else if (/\.eml$/i.test(n)) arquivos.push(p); } }; anda(ex);
  const bro = [], fin = []; const cont = { msgs: 0, bro: 0, fin: 0 };
  const FORA = /previneeletrica|arcelormittal|amcontratos|mercadolivre|zapsign|docusign|substack|linkedin|google\.com|microsoft|firjan|educacao\.sp/i;
  const CONTA = /\b(boleto|fatura|nfs-?e|nota fiscal de servi|cobran[cç]a|mensalidade|vencimento|faturamento)\b/i;
  for (const p of arquivos) {
    let m; try { m = await simpleParser(fs.readFileSync(p)); } catch { continue; } cont.msgs++;
    const assunto = m.subject || ''; const d = m.date ? m.date.toISOString().slice(0, 10) : '';
    const html = m.html ? String(m.html).replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#36;/g, '$').replace(/&[a-z#0-9]+;/gi, ' ') : '';
    const texto = String(m.text || '') + ' \n ' + html;
    const de = ((m.from && m.from.value && m.from.value[0]) || {}); const deE = (de.address || '').toLowerCase(); const deN = de.name || '';
    const pdfs = (m.attachments || []).filter(a => /pdf/i.test(a.contentType) || /\.pdf$/i.test(a.filename || ''));
    // BRO
    if (/\bBRO\b/.test(assunto + ' ' + texto)) {
      for (const x of texto.replace(/\s+/g, ' ').matchAll(RX_BRO)) { bro.push({ bro: x[1], dataBase: x[2], valor: brl(x[3]), contrato: x[4], pedido: x[5], folha: x[6], centro: x[7], data: d, assunto: assunto.slice(0, 150), fonte: 'e-mail' }); cont.bro++; }
      const T1 = texto.replace(/\s+/g, ' ');
      for (const x of T1.matchAll(/CONTRATO:\s*(\d{10})?\s*PEDIDO:\s*(\d{10})\s+Folha de Servi[cç]o:\s*(\d{10})\s+BRO:\s*0*(\d{7})\s+VALOR:\s*([\d.,]+)[\s\S]{0,160}?APROVADO DIA:\s*(\d{2})\.(\d{2})\.(\d{4})/gi)) {
        const v = /,/.test(x[5]) ? brl(x[5]) : +x[5]; bro.push({ bro: x[4], dataBase: x[6] + '/' + x[7] + '/' + x[8], valor: v, contrato: x[1] || '', pedido: x[2], folha: x[3], data: d, assunto: assunto.slice(0, 150), fonte: 'autorização' }); cont.bro++; }
      for (const x of (assunto + ' ' + texto).matchAll(/BRO\D{0,4}(\d{7})(?:\s*-\s*([^\n\r]{3,60}))?/g)) bro.push({ bro: x[1], ref: (x[2] || '').trim(), data: d, assunto: assunto.slice(0, 150), fonte: 'citado' });
      for (const a of pdfs) { const t = pdfTxt(a.content); if (!/BRO|Boletim de Registro/i.test(t)) continue; const n = (t.match(/BRO\D{0,15}(\d{7})/) || [])[1]; if (!n) continue;
        const v = extraiConta(t); const ped = (t.match(/\b(4[45]\d{8}|57\d{8})\b/) || [])[1] || ''; bro.push({ bro: n, valor: v.valor, pedido: ped, data: d, assunto: assunto.slice(0, 150), fonte: 'PDF ' + (a.filename || '') }); cont.bro++; }
    }
    // contas de fornecedores (o que não vem por NF-e de produto)
    if (!FORA.test(deE) && CONTA.test(assunto + ' ' + (m.attachments || []).map(a => a.filename).join(' ') + ' ' + texto.slice(0, 3000)) && !/\bNF-?e\b.*\b\d{44}\b/i.test(assunto)) {
      let achou = false;
      for (const a of pdfs) { const t = pdfTxt(a.content); if (!t.trim()) continue; const v = extraiConta(t); if (!v.valor && !v.linha && !v.nf) continue;
        fin.push({ data: d, de: deE, deN, assunto: assunto.slice(0, 160), anexo: a.filename || '', ...v, md5: crypto.createHash('md5').update(a.content).digest('hex') }); achou = true; cont.fin++; }
      if (!achou) { const v = extraiConta(texto); if (v.valor || v.venc) { fin.push({ data: d, de: deE, deN, assunto: assunto.slice(0, 160), anexo: '', ...v }); cont.fin++; } }
    }
  }
  await gravarCache('emails_l2_' + ID, { bro, fin });
  console.log(JSON.stringify(cont));
}
if (MODO === 'juntar2') {
  const bro = [], fin = []; for (const z of est.zips || []) { const c = await lerCache('emails_l2_' + z.id); if (c) { bro.push(...c.bro); fin.push(...c.fin); } }
  // BRO: uma linha por número, juntando o que se sabe
  const B = {};
  for (const b of bro.sort((x, y) => (x.data || '').localeCompare(y.data || ''))) { const o = B[b.bro] = B[b.bro] || { bro: b.bro, refs: new Set(), emails: 0 };
    for (const k of ['dataBase', 'valor', 'contrato', 'pedido', 'folha', 'centro']) if (b[k] && !o[k]) o[k] = b[k];
    if (b.ref) o.refs.add(b.ref); o.emails++; o.primeiro = o.primeiro || b.data; o.ultimo = b.data; o.assunto = o.assunto || b.assunto; }
  const rowsB = Object.values(B).filter(o => /^\d{7}$/.test(o.bro)).map(o => ({ ...o, refs: [...o.refs].slice(0, 3).join(' | ') })).sort((a, b) => (b.dataBase || b.primeiro || '').split('/').reverse().join('').localeCompare((a.dataBase || a.primeiro || '').split('/').reverse().join('')));
  const wb = new ExcelJS.Workbook();
  aba(wb, 'BROs', [['BRO', 'bro', 11], ['Data base', 'dataBase', 11], ['Valor (R$)', 'valor', 14], ['Contrato', 'contrato', 13], ['Pedido', 'pedido', 13], ['Folha', 'folha', 13], ['Centro', 'centro', 8], ['Referência', 'refs', 40], ['1º e-mail', 'primeiro', 11], ['Último e-mail', 'ultimo', 11], ['E-mails', 'emails', 8], ['Assunto', 'assunto', 50]], rowsB);
  wb.getWorksheet('BROs').getColumn(3).numFmt = '#,##0.00';
  await subirXlsx(wb, 'BROs (número, contrato, valor, data).xlsx');
  // contas: tira repetidas (mesmo anexo ou mesma nota/valor)
  const vis = new Set(); const rowsF = fin.filter(f => { const k = f.md5 || (f.de + '|' + f.nf + '|' + f.valor + '|' + f.venc); if (vis.has(k)) return false; vis.add(k); return true; })
    .sort((a, b) => (b.data || '').localeCompare(a.data || ''));
  const wb2 = new ExcelJS.Workbook();
  aba(wb2, 'Contas encontradas', [['Data do e-mail', 'data', 11], ['Fornecedor (no documento)', 'razao', 34], ['CNPJ', 'cnpj', 19], ['Remetente', 'deN', 26], ['E-mail', 'de', 30], ['Nº nota', 'nf', 11], ['Emissão', 'emis', 11], ['Vencimento', 'venc', 11], ['Valor (R$)', 'valor', 13], ['Linha digitável', 'linha', 50], ['Anexo', 'anexo', 36], ['Assunto', 'assunto', 50]], rowsF);
  wb2.getWorksheet('Contas encontradas').getColumn(9).numFmt = '#,##0.00';
  await subirXlsx(wb2, 'Contas de fornecedores nos e-mails (para conferir no Conta Azul).xlsx');
  console.log(JSON.stringify({ bros: rowsB.length, comValor: rowsB.filter(r => r.valor).length, contas: rowsF.length }));
}

if (MODO === 'brodbg') {
  const out = [];
  for (const ID of (process.env.IDS || '').split(',')) {
    const dir = '/tmp/dbg_' + ID; fs.mkdirSync(dir, { recursive: true }); const arq = path.join(dir, 'a.bin');
    const res = await tenta(() => drive.files.get({ fileId: ID, alt: 'media', supportsAllDrives: true }, { responseType: 'stream' }));
    await new Promise((ok, err) => res.data.pipe(fs.createWriteStream(arq)).on('finish', ok).on('error', err));
    const ex = path.join(dir, 'x'); fs.mkdirSync(ex); execSync(`unzip -qq -o "${arq}" -d "${ex}" || true`, { stdio: 'ignore' });
    const arquivos = []; const anda = d => { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (fs.statSync(p).isDirectory()) anda(p); else if (/\.eml$/i.test(n)) arquivos.push(p); } }; anda(ex);
    for (const p of arquivos) { let m; try { m = await simpleParser(fs.readFileSync(p)); } catch { continue; }
      const html = m.html ? String(m.html).replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ') : '';
      const t = String(m.text || '').replace(/\s+/g, ' ') + ' ||HTML|| ' + html;
      if (!/Conclus[aã]o do Processamento|Emiss[aã]o Docto|BRO \d{7}/i.test(m.subject || '')) continue;
      out.push('=== ' + (m.subject || '') + '\n' + JSON.stringify(t.slice(0, 2500)) + '\n'); if (out.length > 12) break; }
    if (out.length > 12) break;
  }
  const NOME = '_debug_bro_' + (process.env.IDS || '').slice(0, 8) + '.txt'; const ex = (await filhos(P._RES)).find(f => f.name === NOME); const media = { mimeType: 'text/plain', body: Readable.from(Buffer.from(out.join('\n'))) };
  if (ex) await tenta(() => drive.files.update({ fileId: ex.id, media, supportsAllDrives: true })); else await tenta(() => drive.files.create({ requestBody: { name: NOME, parents: [P._RES] }, media, supportsAllDrives: true }));
  console.log('amostras', out.length);
}

// ============ treinamentos sem tipo (para organizar os tipos) ============
if (MODO === 'semtipo') {
  const TT = []; (await db.collection('trein_tipos').get()).forEach(d => TT.push({ id: d.id, ...d.data() }));
  const F = new Map((await funcs()).map(f => [f.id, f]));
  const L = []; (await db.collection('treinamentos').get()).forEach(d => { const t = d.data(); if (t.tipoId) return;
    const f = F.get(t.funcionarioId) || {};
    L.push({ id: d.id, nome: t.tipoNome || '', norma: t.norma || '', pessoa: t.nome || f.nome || '', funcao: t.funcao || f.funcao || '', ativo: f.ativo === false ? 'Não' : 'Sim',
      data: t.termino || '', validade: t.validade || '', origem: t.origem || '', fonte: String(d.id).startsWith('email_') ? 'E-mail' : String(d.id).startsWith('hist_') ? 'Pastas do Drive' : 'Portal',
      arquivo: (t.arquivoDrive && t.arquivoDrive.nome) || '', pendente: t.dataPendente ? 'Sim' : '' }); });
  const chave = r => r.norma ? r.norma.replace(/^NR ?-?/i, 'NR-').toUpperCase() : (/^Certificado/i.test(r.nome) ? 'Certificado (curso / outros)' : r.nome);
  const G = {}; for (const r of L) { const k = chave(r); const g = G[k] = G[k] || { grupo: k, n: 0, pessoas: new Set(), ex: new Set(), semData: 0 }; g.n++; g.pessoas.add(r.pessoa); if (g.ex.size < 4) g.ex.add(r.nome); if (r.pendente) g.semData++; }
  const rowsG = Object.values(G).map(g => ({ grupo: g.grupo, n: g.n, pessoas: g.pessoas.size, semData: g.semData, ex: [...g.ex].join(' | ') })).sort((a, b) => b.n - a.n);
  const wb = new ExcelJS.Workbook();
  aba(wb, 'Resumo (agrupado)', [['Grupo (NR / tipo)', 'grupo', 34], ['Registros', 'n', 10], ['Pessoas', 'pessoas', 9], ['Sem data', 'semData', 10], ['Exemplos de nome', 'ex', 90], ['Tipo a criar / ligar (preencher)', 'acao', 30], ['Validade em meses (preencher)', 'val', 14]], rowsG);
  aba(wb, 'Tipos já cadastrados', [['Nome', 'nome', 40], ['Norma', 'norma', 12], ['Validade (meses)', 'validadeMeses', 14], ['Carga (h)', 'cargaHoraria', 10]], TT.map(t => ({ nome: t.nome, norma: t.norma, validadeMeses: t.validadeMeses, cargaHoraria: t.cargaHoraria })));
  aba(wb, 'Todos sem tipo', [['Grupo', 'grupo', 22], ['Nome do treinamento', 'nome', 44], ['Funcionário', 'pessoa', 34], ['Função', 'funcao', 22], ['Ativo', 'ativo', 7], ['Data', 'data', 11], ['Validade', 'validade', 11], ['Sem data', 'pendente', 9], ['De onde veio', 'fonte', 14], ['Arquivo', 'arquivo', 50]],
    L.map(r => ({ ...r, grupo: chave(r) })).sort((a, b) => a.grupo.localeCompare(b.grupo) || a.pessoa.localeCompare(b.pessoa)));
  await subirXlsx(wb, 'Treinamentos sem tipo (para organizar).xlsx');
  console.log(JSON.stringify({ semTipo: L.length, grupos: rowsG.length, tipos: TT.length }));
}

// ============ área e subárea de todos (para planilhas) ============
if (MODO === 'areas') {
  const F = (await funcs()).map(f => ({ nome: f.nome || '', codFolha: f.codFolha || '', matricula: f.matricula || '', area: f.area || '', subarea: f.subarea || '', unidade: f.unidade || '', ativo: f.ativo !== false }));
  const ml = []; (await db.collection('med_lista').get()).forEach(d => ml.push({ mes: d.id, ...d.data() }));
  const NOME = '_areas_funcionarios.json'; const buf = Buffer.from(JSON.stringify({ F, ml }));
  const ex = (await filhos(P._RES)).find(f => f.name === NOME); const media = { mimeType: 'application/json', body: Readable.from(buf) };
  if (ex) await tenta(() => drive.files.update({ fileId: ex.id, media, supportsAllDrives: true })); else await tenta(() => drive.files.create({ requestBody: { name: NOME, parents: [P._RES] }, media, supportsAllDrives: true }));
  console.log(JSON.stringify({ func: F.length, comArea: F.filter(f => f.area).length, medLista: ml.length }));
}
