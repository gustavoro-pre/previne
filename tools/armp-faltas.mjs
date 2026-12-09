// PREVINE · Pedido do Gustavo 09/12/2026: pessoal da medição do ARMP — teve afastamento ou falta entre 01/11 e 30/11/2026? (SOMENTE LEITURA)
// Fontes: med_lista/2026-11 (quem é do ARMP), funcionarios (situação), folha (faltas e afastamentos do mês). Lista com nomes vai para JSON restrito no Drive; log só com contagens.
import admin from 'firebase-admin'; import { google } from 'googleapis';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim(); const num = v => Number(v) || 0;
const ml = (await db.doc('med_lista/2026-11').get()).data() || {}; const P = Object.entries(ml.pessoas || {}).map(([pn, p]) => ({ pn, ...p }));
const cont = {}; P.forEach(p => { const k = (p.area || '-') + ' / ' + (p.subarea || '-') + ' / ' + (p.unidade || '-'); cont[k] = (cont[k] || 0) + 1; }); console.log('Lista 11/2026:', P.length, 'pessoas | áreas:', JSON.stringify(cont));
const arm = P.filter(p => /armp/i.test([p.area, p.subarea, p.unidade, p.om].join(' '))); console.log('Do ARMP:', arm.length);
const F = (await db.collection('funcionarios').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const fo = (await db.collection('folha').where('comp', '==', '2026-11').get()).docs.map(d => d.data()); console.log('Folha 11/2026:', fo.length, 'registros | chaves ag:', fo[0] ? Object.keys(fo[0].ag || {}).join(',') : '-', '| chaves:', fo[0] ? Object.keys(fo[0]).join(',') : '-');
const matAM = f => norm(f.matCliente || f.matriculaAM || f.pn || '');
const L = [];
for (const p of arm) { const f = F.find(x => matAM(x) && matAM(x) === norm(p.pn)) || F.find(x => norm(x.nome) === norm(p.nome));
  const fl = f ? fo.filter(x => x.funcionarioId === f.id) : []; const ag = k => fl.reduce((a, x) => a + num((x.ag || {})[k]), 0);
  L.push({ pn: p.pn, nome: p.nome, funcao: p.funcao, area: p.area, subarea: p.subarea, unidade: p.unidade, statusLista: p.status || '', cadastro: f ? { situacao: f.situacao || '', ativo: f.ativo !== false, afastamento: f.afastamento || f.afastado || '', demissao: f.demissao || f.dataDemissao || '' } : null, folha: f ? { registros: fl.length, faltasH: ag('faltash'), faltasV: ag('faltasv'), dsrV: ag('faltasDsrv'), afastH: ag('afasth'), situacao: [...new Set(fl.map(x => x.situacao).filter(Boolean))].join(' | ') } : null }); }
const comFalta = L.filter(x => x.folha && (x.folha.faltasH > 0 || x.folha.faltasV > 0)), comAf = L.filter(x => (x.folha && x.folha.afastH > 0) || (x.cadastro && (x.cadastro.afastamento || /afast|inss|licen/i.test(x.cadastro.situacao + x.statusLista + (x.folha ? x.folha.situacao : '')))));
console.log('ARMP — sem cadastro ligado:', L.filter(x => !x.cadastro).length, '| sem folha:', L.filter(x => !x.folha || !x.folha.registros).length, '| com falta na folha:', comFalta.length, '| com afastamento:', comAf.length);
const nm = 'ARMP faltas e afastamentos nov-2026 (restrito).json', pa = '0ACuRCZbhwVvDUk9PVA', media = { mimeType: 'application/json', body: JSON.stringify({ geradoEm: new Date().toISOString(), total: L.length, lista: L }, null, 1) };
const ex = (await drive.files.list({ q: `name='${nm}' and '${pa}' in parents and trashed=false`, fields: 'files(id)', supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'allDrives' })).data.files;
if (ex.length) await drive.files.update({ fileId: ex[0].id, media, supportsAllDrives: true }); else await drive.files.create({ requestBody: { name: nm, parents: [pa] }, media, supportsAllDrives: true });
console.log('Arquivo restrito gravado.');
