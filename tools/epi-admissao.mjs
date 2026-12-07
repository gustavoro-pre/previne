// PREVINE · Exporta para o Drive compartilhado os EPIs de quem está em admissão (status aberto): kit da função (+ adicionais altura/quente), tamanhos do candidato e marcações da separação.
// Sem salário. Arquivo: PREVINE – DOCUMENTAÇÃO / _epi_admissao.txt (JSON). Log só com contagens. (rodar de novo: 07/12 10h50)
import admin from 'firebase-admin';
import { google } from 'googleapis';
import { Readable } from 'stream';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] });
const drive = google.drive({ version: 'v3', auth });
const SD = '0ACuRCZbhwVvDUk9PVA';
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const kits = (await db.collection('kits').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const epis = new Map((await db.collection('epis').get()).docs.map(d => [d.id, d.data()]));
const sep = new Map((await db.collection('epi_separacao').get()).docs.map(d => [d.id, d.data()]));
const adm = (await db.collection('admissoes').get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(a => a.status === 'aberto');
const kitDe = f => kits.find(k => !k.adicional && [k.funcao].concat(k.funcoesAlt || []).map(norm).includes(norm(f)));
const out = adm.map(a => {
  const dd = (a.cand || {}).dados || {}; const s = sep.get(a.id) || {}; const k = kitDe(a.funcao);
  const ks = [k].concat(a.altura ? kits.filter(x => x.adicional === 'altura') : [], a.quente ? kits.filter(x => x.adicional === 'quente') : []).filter(Boolean);
  const itens = []; ks.forEach(kk => (kk.epis || []).forEach(e => { const p = epis.get(e.epiId) || {}; itens.push({ kit: kk.nome, epiId: e.epiId, nome: p.nome || '(EPI removido)', ca: p.ca || '', qtd: Number(e.qtd) || 1, marc: (s.marc || {})[e.epiId] || '', estoque: p.estoque ?? null, tamanhos: p.tamanhos || p.estoqueTam || null }); }));
  return { id: a.id, nome: a.nome, funcao: a.funcao, area: a.area, subarea: a.subarea || '', unidade: a.unidade || '', altura: !!a.altura, quente: !!a.quente, abertoEm: a.abertoEm || '',
    tamCamisa: dd.tamCamisa || s.tamCamisa || '', tamCalca: dd.tamCalca || s.tamCalca || '', tamCalcado: dd.tamCalcado || s.tamCalcado || '', asoApto: !!s.asoApto, kit: k ? k.nome : null, itens };
});
const corpo = JSON.stringify({ geradoEm: new Date().toISOString(), adicionais: kits.filter(k => k.adicional).map(k => ({ adicional: k.adicional, nome: k.nome })), pessoas: out }, null, 1);
const nome = '_epi_admissao.txt';
const ex = (await drive.files.list({ q: `'${SD}' in parents and name = '${nome}' and trashed = false`, corpora: 'drive', driveId: SD, supportsAllDrives: true, includeItemsFromAllDrives: true, fields: 'files(id)' })).data.files[0];
const media = { mimeType: 'text/plain', body: Readable.from([corpo]) };
if (ex) await drive.files.update({ fileId: ex.id, media, supportsAllDrives: true }); else await drive.files.create({ requestBody: { name: nome, parents: [SD], mimeType: 'text/plain' }, media, supportsAllDrives: true });
console.log('admissões abertas', out.length, '· sem kit', out.filter(x => !x.kit).length, '· itens', out.reduce((a, x) => a + x.itens.length, 0));
