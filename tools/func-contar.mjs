// PREVINE · Leitura do cadastro para conferir o turnover (só leitura no Firestore; nenhum salário, CPF ou documento).
// O relatório fica na pasta restrita _RESULTADOS do Drive; o log público só mostra contagens.
import admin from 'firebase-admin'; import { google } from 'googleapis'; import { Readable } from 'stream'; import { randomBytes, createHash } from 'crypto';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
const PASTA = '1kX1RJ0zfZ9eMand9YHng4D4NbqqPATh5', sal = randomBytes(16).toString('hex');
const str = v => v == null ? '' : String(v), h = c => { const d = str(c).replace(/\D/g, ''); return d ? createHash('sha256').update(sal + d).digest('hex').slice(0, 16) : ''; };
const all = async c => (await db.collection(c).get()).docs.map(d => ({ id: d.id, ...d.data() }));
const [F, L, A, AR] = await Promise.all(['funcionarios', 'folha', 'admissoes', 'areas'].map(all));
const pega = (o, ks) => Object.fromEntries(ks.filter(k => o[k] != null && o[k] !== '').map(k => [k, o[k]]));
const out = { geradoEm: new Date().toISOString(),
  func: F.map(f => ({ id: f.id, k: h(f.cpf), ...pega(f, ['nome', 'codFolha', 'matricula', 'funcao', 'cargo', 'area', 'subarea', 'subareas', 'unidade', 'ativo', 'situacao', 'admissao', 'demissao', 'demissaoTipo', 'demissaoMotivo', 'vinculo', 'fixoSpot', 'reparo', 'efetivadoEm', 'origem', 'admissaoId', 'pedidoCad']) })),
  folha: L.filter(x => !x.calc).map(x => ({ id: x.id, k: h(x.cpf), ...pega(x, ['comp', 'cod', 'nome', 'funcionarioId', 'cargo', 'adm', 'situacao', 'reparo', 'efetivadoEm', 'demData', 'demMotivo', 'demMotivoCod']), obs: (str(x.obs).match(/MOTIVO\s*\d+\s*-.*?(?=\s{2,}|$)|DEMITIDO EM\s*\d{2}\/\d{2}\/\d{4}/gi) || []).join('  ') })),
  adm: A.map(a => ({ k: h(a.cpf), ...pega(a, ['id', 'nome', 'status', 'area', 'subarea', 'funcao', 'unidade', 'admissao', 'dataAdmissao', 'criadoEm', 'concluidoEm', 'motivo', 'vaga', 'vagaId', 'funcionarioId', 'pedidoCad']) })),
  areas: AR.map(a => ({ id: a.id, nome: a.nome, subs: (a.subs || []).map(s => ({ id: s.id, nome: s.nome })) })) };
const r = await drive.files.create({ requestBody: { name: `turnover_leitura_${out.geradoEm.slice(0, 16).replace(/[:T]/g, '-')}.json`, parents: [PASTA] }, media: { mimeType: 'application/json', body: Readable.from(Buffer.from(JSON.stringify(out))) }, fields: 'id', supportsAllDrives: true });
console.log(`cadastro ${out.func.length} · folha ${out.folha.length} · admissões ${out.adm.length} · relatório ${r.data.id}`);
