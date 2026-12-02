// PREVINE · Conferência do cadastro de funcionários com a relação de empregados da contabilidade (JSON no Drive compartilhado).
// MODO=teste: só gera o relatório (JSON no Drive, mesma pasta). MODO=gravar: aplica o arquivo de decisões aprovado pelo Gustavo (DEC).
// Repositório público: o log só mostra contagens.
import admin from 'firebase-admin';
import { google } from 'googleapis';
import { Readable } from 'stream';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] });
const drive = google.drive({ version: 'v3', auth });
const baixar = async id => (await drive.files.get({ fileId: id, alt: 'media', supportsAllDrives: true }, { responseType: 'json' })).data;
const nm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
const MODO = process.env.MODO || 'teste';
const s = await db.collection('funcionarios').get();
const F = s.docs.map(d => ({ id: d.id, ref: d.ref, ...d.data() }));
if (MODO === 'teste') {
  const L = await baixar(process.env.ARQ); const meta = await drive.files.get({ fileId: process.env.ARQ, fields: 'parents', supportsAllDrives: true });
  const usados = new Set(); const R = { emissao: L.emissao, origem: L.origem, portal: { total: F.length, ativos: F.filter(f => f.ativo !== false).length }, lista: L.lista.length, novos: [], reativar: [], dif: [], semNaLista: [], iguais: 0 };
  const sim = (a, b) => { const A = a.split(' '), B = b.split(' '); const c = A.filter(x => B.includes(x)).length; return A[0] === B[0] && c / Math.max(A.length, B.length); };
  for (const [cod, nome, cargo, adm, sit, dst, vin] of L.lista) {
    const n = nm(nome);
    let f = F.find(x => !usados.has(x.id) && String(x.codFolha || '') === String(cod) && sim(nm(x.nome), n) >= 0.5) || F.find(x => !usados.has(x.id) && nm(x.nome) === n && x.ativo !== false) || F.find(x => !usados.has(x.id) && nm(x.nome) === n);
    let aprox = false;
    if (!f) { const c = F.filter(x => !usados.has(x.id)).map(x => [sim(nm(x.nome), n) || 0, x]).filter(x => x[0] >= 0.75).sort((a, b) => b[0] - a[0]); if (c.length) { f = c[0][1]; aprox = true; } }
    if (!f) { R.novos.push({ cod, nome, cargo, adm, sit }); continue; }
    usados.add(f.id);
    const d = {};
    if (String(f.codFolha || '') !== String(cod)) d.codFolha = [f.codFolha || '', cod];
    if (nm(f.funcao) !== nm(cargo)) d.funcao = [f.funcao || '', cargo];
    if (String(f.admissao || '').slice(0, 10) !== adm) d.admissao = [f.admissao || '', adm];
    const sp = f.situacao || ''; const afast = sit !== 'Trabalhando';
    if (afast ? nm(sp) !== nm(sit) : (sp && !/trabalh|admiss/i.test(sp))) d.situacao = [sp, sit];
    if (aprox) d.nome = [f.nome || '', nome];
    if (f.ativo === false) R.reativar.push({ id: f.id, nome: f.nome, nomeLista: nome, cod, cargo, adm, demissao: f.demissao || '', dif: d });
    else if (Object.keys(d).length) R.dif.push({ id: f.id, nome: f.nome, cod, dif: d, aprox });
    else R.iguais++;
  }
  R.semNaLista = F.filter(f => f.ativo !== false && !usados.has(f.id)).map(f => ({ id: f.id, nome: f.nome || '', funcao: f.funcao || '', vinculo: f.vinculo || '', situacao: f.situacao || '', admissao: f.admissao || '', codFolha: f.codFolha || '', area: f.area || '', origem: f.origem || '' }));
  const nome = `_conferencia_empregados_${L.emissao}.json`;
  const r = await drive.files.create({ supportsAllDrives: true, requestBody: { name: nome, parents: meta.data.parents, mimeType: 'application/json' }, media: { mimeType: 'application/json', body: Readable.from([JSON.stringify(R)]) }, fields: 'id' });
  console.log(`CONFERENCIA lista ${R.lista} · portal ${R.portal.total} (ativos ${R.portal.ativos}) · iguais ${R.iguais} · com diferença ${R.dif.length} · novos ${R.novos.length} · reativar ${R.reativar.length} · ativos fora da lista ${R.semNaLista.length} · relatório ${r.data.id}`);
} else {
  // decisões aprovadas: { atualizar:[{id, campos:{...}}], criar:[{...campos}], desativar:[{id, demissao?}] }
  const D = await baixar(process.env.DEC); const ts = admin.firestore.FieldValue.serverTimestamp(); const now = new Date().toISOString(); let a = 0, c = 0, x = 0;
  const OK = new Set(['codFolha', 'funcao', 'cargo', 'admissao', 'situacao', 'nome', 'ativo', 'demissao', 'vinculo']);
  for (const u of D.atualizar || []) { const f = F.find(y => y.id === u.id); if (!f) continue; const o = {}; for (const [k, v] of Object.entries(u.campos || {})) if (OK.has(k)) o[k] = v; if (!Object.keys(o).length) continue; await f.ref.update({ ...o, conferidoEm: now, conferidoOrigem: D.origem || '', _upd: ts }); a++; }
  for (const n of D.criar || []) { await db.collection('funcionarios').doc().set({ matricula: '', area: '', areaId: '', subarea: '', subareaId: '', subareas: [], unidade: '', vinculo: 'CLT', ativo: true, ...n, origem: D.origem || '', criadoEm: now, _upd: ts }); c++; }
  for (const u of D.desativar || []) { const f = F.find(y => y.id === u.id); if (!f) continue; await f.ref.update({ ativo: false, situacao: 'Desligado', ...(u.demissao ? { demissao: u.demissao } : {}), conferidoEm: now, conferidoOrigem: D.origem || '', _upd: ts }); x++; }
  console.log(`GRAVADO atualizados ${a} · criados ${c} · desativados ${x}`);
}
