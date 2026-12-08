// PREVINE · Observação em cada admissão em aberto: se o pacote já foi enviado à contabilidade (ou está agendado / aguardando de acordo) ou ainda não.
// Pedido do Gustavo 08/12/2026. Escreve/atualiza uma linha "[Contabilidade] ..." no campo obs (observação do RH), sem apagar o resto. Lista restrita no Drive. Log só com contagens.
import admin from 'firebase-admin'; import { google } from 'googleapis';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
const str = v => v == null ? '' : String(v); const fd = s => { if (/^\d{4}-\d{2}-\d{2}$/.test(str(s))) return str(s).split('-').reverse().join('/'); const d = new Date(s); return isNaN(d) ? '' : d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }); }; const fdh = s => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }); };
const A = (await db.collection('admissoes').where('status', '==', 'aberto').get()).docs;
const E = (await db.collection('envios_contab').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const cont = {}, L = [];
for (const d of A) { const a = d.data(); const es = E.filter(e => e.admissaoId === d.id && e.status !== 'cancelado').sort((x, y) => str(y.criadoEm).localeCompare(str(x.criadoEm)));
  const ult = es[0]; let linha, k;
  if (!ult) { k = 'nao_enviado'; linha = '[Contabilidade] Ainda NÃO enviado à contabilidade (' + fd(new Date()) + ')'; }
  else if (ult.status === 'aprovacao') { k = 'aguardando_de_acordo'; linha = '[Contabilidade] Pedido feito em ' + fd(ult.criadoEm) + ', aguardando o de acordo para enviar (' + fd(new Date()) + ')'; }
  else if (ult.status === 'agendado') { k = 'agendado'; linha = '[Contabilidade] Envio agendado para ' + fdh(ult.quando) + (new Date(ult.quando) < new Date() ? ' (o horário já passou: conferir se o e-mail saiu)' : '') + ' (' + fd(new Date()) + ')'; }
  else if (/enviado/.test(ult.status)) { k = 'enviado'; linha = '[Contabilidade] Já enviado à contabilidade em ' + fdh(ult.enviadoEm || ult.quando) + (ult.dataAdmissao ? ' · admissão ' + fd(ult.dataAdmissao) : '') + (a.contabDocs && a.contabDocs.recebidoEm ? ' · retorno da contabilidade recebido em ' + fd(a.contabDocs.recebidoEm) : '') + ' (' + fd(new Date()) + ')'; }
  else { k = 'outro_' + ult.status; linha = '[Contabilidade] Envio com situação "' + ult.status + '"' + (ult.erro ? ' (erro: ' + ult.erro + ')' : '') + ' (' + fd(new Date()) + ')'; }
  const resto = str(a.obs).split('\n').filter(l => !/^\[Contabilidade\]/.test(l.trim())).join('\n').trim();
  await d.ref.update({ obs: (linha + (resto ? '\n' + resto : '')) }); cont[k] = (cont[k] || 0) + 1; L.push({ id: d.id, nome: a.nome, funcao: a.funcao, situacao: k, linha }); }
console.log('Observações gravadas:', A.length, JSON.stringify(cont));
const nm = 'Admissões × contabilidade (restrito).json', pa = '0ACuRCZbhwVvDUk9PVA', media = { mimeType: 'application/json', body: JSON.stringify(L, null, 1) };
const ex = (await drive.files.list({ q: `name='${nm}' and '${pa}' in parents and trashed=false`, fields: 'files(id)', supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'allDrives' })).data.files;
if (ex.length) await drive.files.update({ fileId: ex[0].id, media, supportsAllDrives: true }); else await drive.files.create({ requestBody: { name: nm, parents: [pa] }, media, supportsAllDrives: true });
