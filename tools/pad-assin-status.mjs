// PREVINE · Situação das assinaturas de padrões e checklists (só leitura no Firestore).
// Por padrão ativo: quantos precisam (mesma regra da tela Treinamentos > Padrões), quantos assinaram a revisão atual, quantos pelo portal do aluno desde DESDE,
// e quantos acessos de aluno foram criados desde DESDE (sinal de link com senha provisória). Relatório no Drive (_RESULTADOS); log só com totais.
import admin from 'firebase-admin'; import { google } from 'googleapis'; import { Readable } from 'stream';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
const PASTA = '1kX1RJ0zfZ9eMand9YHng4D4NbqqPATh5', DESDE = process.env.DESDE || '2026-12-19T23:39:00Z';
const str = v => v == null ? '' : String(v);
const all = async c => (await db.collection(c).get()).docs.map(d => ({ id: d.id, ...d.data() }));
const [P, F, R, U] = await Promise.all([all('padroes'), all('funcionarios'), all('padrao_reg'), all('usuarios')]);
const ativos = F.filter(f => f.ativo !== false); const subsDe = f => Array.isArray(f.subareas) ? f.subareas : [];
const precisa = (p, f) => { if ((p.exc || []).includes(f.id)) return false; if ((p.inc || []).includes(f.id)) return true; const ss = subsDe(f); return (p.subIds || []).some(s => ss.includes(s)); };
const lista = P.filter(p => p.ativo !== false).map(p => {
  const L = ativos.filter(f => precisa(p, f)); const regs = R.filter(r => r.padraoId === p.id);
  const ok = L.filter(f => regs.some(r => r.funcionarioId === f.id && str(r.rev) === str(p.rev))).length;
  const ead = regs.filter(r => r.forma === 'ead' && str(r.em || r.data) >= DESDE);
  return { codigo: p.codigo, titulo: p.titulo, tipo: p.tipo || 'padrao', rev: p.rev, precisam: L.length, assinaram: ok, faltam: L.length - ok, assinaturasPortalDesde: ead.length, ultimaPortal: ead.map(r => str(r.em || r.data)).sort().pop() || '' };
}).sort((a, b) => str(a.codigo).localeCompare(str(b.codigo), 'pt', { numeric: true }));
const acessos = U.filter(u => u.papel === 'funcionario' && str(u.criadoEm) >= DESDE).length;
const eadTot = R.filter(r => r.forma === 'ead' && str(r.em || r.data) >= DESDE).length;
const out = { geradoEm: new Date().toISOString(), desde: DESDE, acessosAlunoCriadosDesde: acessos, assinaturasPortalDesde: eadTot, padroes: lista };
const nome = 'situacao_assinaturas_padroes.json', media = { mimeType: 'application/json', body: Readable.from(Buffer.from(JSON.stringify(out, null, 1))) };
const ex = (await drive.files.list({ q: `'${PASTA}' in parents and name='${nome}' and trashed=false`, fields: 'files(id)', supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'allDrives' })).data.files[0];
const r = ex ? await drive.files.update({ fileId: ex.id, media, supportsAllDrives: true, fields: 'id' }) : await drive.files.create({ requestBody: { name: nome, parents: [PASTA] }, media, fields: 'id', supportsAllDrives: true });
console.log(`PADROES ativos ${lista.length} · com assinatura pelo portal desde ${DESDE.slice(0, 10)}: ${lista.filter(x => x.assinaturasPortalDesde).length} · assinaturas pelo portal ${eadTot} · acessos de aluno criados ${acessos} · relatório ${r.data.id}`);
