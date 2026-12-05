// PREVINE · Planilha de vencimento de ASO e integração (funcionários ativos). Fontes: cadastro (asoData/asoValidade/integracaoData do OCR do RH),
// drive_inv (ASO e INTEGRACAO lidos do Drive) e treinamentos (integração). ASO: validade escrita no documento ou data + 12 meses.
// Integração ArcelorMittal: a partir de 19/09/2025 indeterminada; antes, 24 meses. Sobe a planilha em E-MAILS ZOHO/_RESULTADOS. Log: só contagens.
import admin from 'firebase-admin';
import { google } from 'googleapis';
import ExcelJS from 'exceljs';
import { Readable } from 'stream';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
const A = { supportsAllDrives: true, includeItemsFromAllDrives: true };
const so = v => String(v ?? '').replace(/\D/g, '');
const HOJE = new Date().toISOString().slice(0, 10);
const addM = (s, n) => { const x = new Date(s + 'T12:00:00Z'); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); };
const dias = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 864e5);
const fmt = s => s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '';
const ok = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const F = []; (await db.collection('funcionarios').get()).forEach(d => F.push(Object.assign({ id: d.id }, d.data())));
const ativos = F.filter(f => f.ativo !== false && !['Desistiu', 'Em admissão'].includes(f.situacao) && String(f.nome || '').trim());
const porCpf = new Map(F.filter(f => so(f.cpf).length === 11).map(f => [so(f.cpf), f.id])); const ids = new Set(F.map(f => f.id));
const idDe = o => { const k = String(o.pkey || ''); if (k.startsWith('cpf_')) return porCpf.get(k.slice(4)); const i = k.slice(2); return ids.has(i) ? i : (ids.has(k) ? k : null); };
const ASO = new Map(), INT = new Map();
const guarda = (m, id, d, val, fonte) => { if (!id || !ok(d) || d > HOJE) return; const a = m.get(id); if (!a || d > a.d) m.set(id, { d, val: ok(val) ? val : '', fonte }); };
for (const f of ativos) { guarda(ASO, f.id, f.asoData, f.asoValidade, 'cadastro (OCR do RH)'); guarda(INT, f.id, f.integracaoData, '', 'cadastro (OCR do RH)'); }
for (const tipo of ['ASO', 'INTEGRACAO']) (await db.collection('drive_inv').where('tipo', '==', tipo).get()).forEach(d => { const o = d.data(); if (o.salario) return; guarda(tipo === 'ASO' ? ASO : INT, idDe(o), o.data, o.validade, 'Drive'); });
(await db.collection('treinamentos').get()).forEach(d => { const t = d.data(); if (t.tipoId === 'integracao_am') guarda(INT, t.funcionarioId, String(t.data || t.inicio || '').slice(0, 10), String(t.validade || '').slice(0, 10), t.origem === 'historico' ? 'treinamentos (histórico)' : 'treinamentos'); });
const sitAso = a => { if (!a) return ['Sem ASO', '']; const v = a.val && a.val > a.d ? a.val : addM(a.d, 12); const r = dias(HOJE, v); return [r < 0 ? 'Vencido' : r <= 30 ? 'Vence em 30 dias' : r <= 60 ? 'Vence em 60 dias' : 'Em dia', v]; };
const sitInt = a => { if (!a) return ['Sem integração', '']; if (a.d >= '2025-09-19') return ['Indeterminada', '']; const v = a.val && a.val > a.d ? a.val : addM(a.d, 24); const r = dias(HOJE, v); return [r < 0 ? 'Vencida' : r <= 30 ? 'Vence em 30 dias' : r <= 60 ? 'Vence em 60 dias' : 'Em dia', v]; };
const linhas = ativos.sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt')).map(f => { const a = ASO.get(f.id), i = INT.get(f.id), [sa_, va] = sitAso(a), [si, vi] = sitInt(i);
  return { f, nome: f.nome, mat: f.matCliente || '', fn: f.funcao || '', area: [f.area, f.subarea].filter(Boolean).join(' / '), un: f.unidade || '', adm: f.admissao || '', asoD: a ? a.d : '', asoV: va, asoS: sa_, asoF: a ? a.fonte : '', intD: i ? i.d : '', intV: vi, intS: si, intF: i ? i.fonte : '' }; });
const cnt = k => linhas.reduce((m, l) => (m[l[k]] = (m[l[k]] || 0) + 1, m), {});
console.log('ativos', linhas.length, '· ASO', JSON.stringify(cnt('asoS')), '· integração', JSON.stringify(cnt('intS')));
const wb = new ExcelJS.Workbook();
function aba(nome, L) { const ws = wb.addWorksheet(nome); const cols = [['Funcionário', 'nome', 34], ['Mat. cliente', 'mat', 12], ['Função', 'fn', 26], ['Área / subárea', 'area', 26], ['Unidade', 'un', 16], ['Admissão', 'adm', 12], ['Último ASO', 'asoD', 12], ['Vence em (ASO)', 'asoV', 14], ['Situação ASO', 'asoS', 18], ['Fonte ASO', 'asoF', 22], ['Integração em', 'intD', 12], ['Vence em (integração)', 'intV', 16], ['Situação integração', 'intS', 18], ['Fonte integração', 'intF', 22]];
  ws.columns = cols.map(([h, k, w]) => ({ header: h, key: k, width: w })); ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }; ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } }; ws.views = [{ state: 'frozen', ySplit: 1 }];
  L.forEach(l => { const r = ws.addRow(Object.assign({}, l, { adm: fmt(l.adm), asoD: fmt(l.asoD), asoV: fmt(l.asoV), intD: fmt(l.intD), intV: fmt(l.intV) })); [['asoS', 9], ['intS', 13]].forEach(([k, c]) => { const s = l[k]; const cor = /Venc(ido|ida)|Sem /.test(s) ? 'FFF8CBAD' : /Vence/.test(s) ? 'FFFFE699' : 'FFC6E0B4'; r.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: cor } }; }); });
  ws.autoFilter = { from: 'A1', to: 'N1' }; }
aba('Todos os ativos', linhas);
aba('ASO a vencer ou vencido', linhas.filter(l => /Vencido|Vence|Sem ASO/.test(l.asoS)).sort((a, b) => (a.asoV || '0').localeCompare(b.asoV || '0')));
aba('Integração a vencer ou sem', linhas.filter(l => /Vencida|Vence|Sem integra/.test(l.intS)).sort((a, b) => (a.intV || '0').localeCompare(b.intV || '0')));
const resumo = wb.addWorksheet('Resumo'); resumo.addRows([['Gerado em', fmt(HOJE)], ['Funcionários ativos', linhas.length], [], ['ASO', 'Quantidade'], ...Object.entries(cnt('asoS')), [], ['Integração', 'Quantidade'], ...Object.entries(cnt('intS')), [], ['Regras: ASO vale 12 meses a partir da data (ou a validade escrita no documento). Integração ArcelorMittal: a partir de 19/09/2025 é indeterminada; antes, 24 meses.']]); resumo.getColumn(1).width = 34; resumo.getColumn(2).width = 14;
const est = (await db.collection('config').doc('emails_estado').get()).data() || {}; const pasta = (est.pastasAnexos || {})._RES; if (!pasta) { console.log('Pasta _RESULTADOS não encontrada.'); process.exit(0); }
const NOME = 'Vencimento de ASO e integração - ativos.xlsx'; const buf = Buffer.from(await wb.xlsx.writeBuffer()); const media = { mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', body: Readable.from(buf) };
const ex = (await drive.files.list({ q: `'${pasta}' in parents and trashed = false and name = '${NOME}'`, fields: 'files(id)', ...A })).data.files;
if (ex && ex.length) await drive.files.update({ fileId: ex[0].id, media, supportsAllDrives: true }); else await drive.files.create({ requestBody: { name: NOME, parents: [pasta] }, media, fields: 'id', supportsAllDrives: true });
console.log('Planilha enviada ao Drive.');
