// PREVINE · Pedido do Gustavo 09/12/2026: pessoal da medição do ARMP — teve afastamento ou falta entre 01/11 e 30/11/2026? (SOMENTE LEITURA)
// Fontes: med_lista/2026-11 (quem é do ARMP), funcionarios (situação), folha (faltas e afastamentos do mês). Lista com nomes vai para JSON restrito no Drive; log só com contagens.
import admin from 'firebase-admin'; import { google } from 'googleapis';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim(); const num = v => Number(v) || 0;
const F = (await db.collection('funcionarios').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const NOME = process.env.NOME || ''; const arm = F.filter(f => NOME ? new RegExp(NOME, 'i').test(norm(f.nome)) : /armp/i.test(String(f.subarea || ''))); console.log('Funcionários da subárea ARMP:', arm.length, '| ativos:', arm.filter(f => f.ativo !== false).length);
const fo = (await db.collection('folha').where('comp', '==', '2026-11').get()).docs.map(d => d.data()); const agk = new Set(); fo.forEach(x => Object.keys(x.ag || {}).forEach(k => agk.add(k))); console.log('Folha 11/2026:', fo.length, 'registros | chaves ag:', [...agk].join(','));
const mm = (await db.collection('med_mes').where('mes', '==', '2026-11').get()).docs.map(d => d.data()); let amostra = null;
const matAM = f => String(f.matCliente || f.pn || f.matriculaAM || '').trim();
const L = [];
for (const f of arm) { const fl = fo.filter(x => x.funcionarioId === f.id); const ag = k => fl.reduce((a, x) => a + num((x.ag || {})[k]), 0);
  const m = mm.find(x => matAM(f) && String(x.pn) === matAM(f)) || mm.find(x => norm(x.nome) === norm(f.nome)); if (m && !amostra) amostra = Object.entries(m.dias || {}).slice(0, 2);
  const dias = m ? Object.entries(m.dias || {}).sort() : [];
  L.push({ area: f.area, subarea: f.subarea, nome: f.nome, funcao: f.funcao, ativo: f.ativo !== false, situacaoCadastro: f.situacao || '', admissao: f.admissao || f.dataAdmissao || '', demissao: f.demissao || f.dataDemissao || '', folha: { registros: fl.length, situacao: [...new Set(fl.map(x => x.situacao).filter(Boolean))].join(' | '), demData: fl.map(x => x.demData).filter(Boolean).join(','), demMotivo: fl.map(x => x.demMotivo).filter(Boolean).join(','), horasMes: fl[0] ? fl[0].horasMes : null, ag: Object.fromEntries([...agk].map(k => [k, ag(k)]).filter(([, v]) => v)) }, medicao: m ? (() => { const reg = new Set(dias.map(([d]) => +d)); const sem = [], semUt = []; for (let d = 1; d <= 30; d++) if (!reg.has(d)) { sem.push(d); const w = new Date(Date.UTC(2026, 10, d)).getUTCDay(); if (w >= 1 && w <= 5) semUt.push(d); } const so1 = dias.filter(([, v]) => v && v.rol && v.rol.so1).map(([d]) => +d); const med = dias.filter(([, v]) => v && v.med).length; return { pn: m.pn, diasComRegistro: dias.length, diasSemRegistro: sem.join(','), semRegistroDiaUtil: semUt.join(','), diasSoUmaBatida: so1.join(','), diasComMedicao: med }; })() : null }); }
console.log('AMOSTRA dias (estrutura):', JSON.stringify(amostra).slice(0, 600));
console.log('ARMP — com medição no mês:', L.filter(x => x.medicao).length, '| na folha de nov:', L.filter(x => x.folha.registros).length, '| situação não vazia na folha:', L.filter(x => x.folha.situacao).length, '| com chave de falta/afast na folha:', L.filter(x => Object.keys(x.folha.ag).some(k => /falta|afast/i.test(k))).length);

const nm = NOME ? 'Faltas e afastamentos nov-2026 - ' + NOME.replace(/[^a-z0-9]/gi, '') + ' (restrito).json' : 'ARMP faltas e afastamentos nov-2026 (restrito).json', pa = '0ACuRCZbhwVvDUk9PVA', media = { mimeType: 'application/json', body: JSON.stringify({ geradoEm: new Date().toISOString(), total: L.length, lista: L }, null, 1) };
const ex = (await drive.files.list({ q: `name='${nm}' and '${pa}' in parents and trashed=false`, fields: 'files(id)', supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'allDrives' })).data.files;
if (ex.length) await drive.files.update({ fileId: ex[0].id, media, supportsAllDrives: true }); else await drive.files.create({ requestBody: { name: nm, parents: [pa] }, media, supportsAllDrives: true });
console.log('Arquivo restrito gravado.');
