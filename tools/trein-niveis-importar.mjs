// PREVINE · Lança as conclusões de Take Care e Safety aprovadas pelo Gustavo em 24/12/2026 (JSON de decisões no Drive compartilhado).
// Cria o mesmo registro da tela Treinamentos > Take Care / Safety > "+ Registrar nível". Só cria: nunca altera nem apaga registro que já existe.
// Não cria quando a pessoa já tem o mesmo nível no portal, ou um registro do mesmo treinamento sem nível lido com data parecida: esses vão no relatório para decisão.
// MODO=datas-teste | datas-gravar (aprovado em 26/12/2026): acerta só a data de registro que já existe com o mesmo nível, quando a data atual é a esperada
// (vazia, ou a que vem depois da sigla: "T1 aaaa-mm-dd sigla dataAtual"). Guarda a data anterior no próprio registro e a cópia completa no Drive.
// MODO=teste (só confere) | gravar. O relatório (com a cópia do que já existia) vai para o Drive; repositório público: o log só mostra contagens.
import admin from 'firebase-admin'; import { google } from 'googleapis'; import { Readable } from 'stream';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
const PASTA = '1kX1RJ0zfZ9eMand9YHng4D4NbqqPATh5', MODO = process.env.MODO || 'teste', DATAS = MODO.startsWith('datas-'), GRAVAR = MODO === 'gravar';
const D = (await drive.files.get({ fileId: process.env.DEC, alt: 'media', supportsAllDrives: true }, { responseType: 'json' })).data;
// formato do JSON: fontes { sigla: texto } e linhas "codFolha|nome|matrícula AM|matrícula no portal (= igual, vazio = sem)|T1 aaaa-mm-dd sigla;S2 …" (T = Take Care, S = Safety)
const ITENS = (D.linhas || []).flatMap(l => { const [cod, nome, pn, pm, cs] = l.split('|');
  return cs.split(';').map(c => { const [k, data, sg, de] = c.split(' '); return { de: de || '', cod, nome, pn, portMat: pm === '=' ? [pn] : pm.split(',').filter(Boolean), tipo: { T: 'takecare', S: 'safety' }[k[0]], nivel: +k[1], data, fonte: (D.fontes || {})[sg] || '' }; }); });
const str = v => v == null ? '' : String(v), dig = v => str(v).replace(/\D/g, '');
const nm = v => str(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const TP = { takecare: { nome: 'Take Care', norma: 'TAKE CARE', max: 3 }, safety: { nome: 'Safety', norma: 'SAFETY', max: 3 } };
const dias = (a, b) => Math.abs(new Date(a + 'T12:00:00Z') - new Date(b + 'T12:00:00Z')) / 864e5;
const matAM = f => [...new Set(['matCliente', 'pn', 'matriculaAM', 'matricula'].map(k => dig(f[k])).filter(x => /^70\d{6}$/.test(x)))];
const F = (await db.collection('funcionarios').get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(f => f.ativo !== false);
const lerTr = async () => { const L = []; for (const t of Object.keys(TP)) (await db.collection('treinamentos').where('tipoId', '==', t).get()).forEach(d => L.push({ id: d.id, ...d.data() })); return L; };
const TR = await lerTr();
const resumo = r => ({ id: r.id, tipoId: r.tipoId, tipoNome: r.tipoNome || '', nivel: r.nivel ?? null, termino: r.termino || '', origem: r.origem || '', dataPendente: !!r.dataPendente, desconsiderar: !!r.desconsiderar, arquivo: !!((r.arquivoDrive && r.arquivoDrive.id) || r.arquivoId) });
// a pessoa vale quando o código da folha e o nome batem; sem código, quando o nome completo é único entre os ativos e a matrícula da ArcelorMittal bate
function achar(x) {
  const n = nm(x.nome), toks = n.split(' ');
  if (x.cod) {
    const c = F.filter(f => str(f.codFolha) === x.cod); if (c.length !== 1) return { erro: c.length ? 'código da folha repetido' : 'código da folha não achado' };
    const m = nm(c[0].nome), t2 = m.split(' '); const comuns = toks.filter(t => t2.includes(t)).length;
    if (m !== n && !(toks[0] === t2[0] && comuns >= Math.min(toks.length, t2.length) - 1 && comuns >= 2)) return { erro: 'nome diferente no portal' };
    const am = matAM(c[0]); if (am.length && x.pn && !am.includes(x.pn) && !am.some(a => (x.portMat || []).includes(a))) return { erro: 'matrícula mudou no portal' };
    return { f: c[0] };
  }
  const c = F.filter(f => nm(f.nome) === n); if (c.length !== 1) return { erro: 'nome não é único ou não foi achado' };
  return matAM(c[0]).includes(x.pn) ? { f: c[0] } : { erro: 'matrícula não confere' };
}
if (DATAS) {
  const GRAVA = MODO === 'datas-gravar', rel = { modo: MODO, geradoEm: new Date().toISOString(), acertar: [], fora: [], antes: [] }, alvos = [], semCpf = r => { const { cpf, assinAluno, ...o } = r; return o; };
  for (const x of ITENS) {
    const { f, erro } = achar(x); if (!f || !TP[x.tipo] || !/^20\d\d-\d\d-\d\d$/.test(x.data)) { rel.fora.push({ ...x, erro: erro || 'item inválido' }); continue; }
    const L = TR.filter(r => r.funcionarioId === f.id && r.tipoId === x.tipo && +r.nivel === x.nivel && !r.desconsiderar && str(r.termino) === x.de);
    if (!L.length) { rel.fora.push({ ...x, erro: 'sem registro com a data esperada' }); continue; }
    for (const r of L) { alvos.push([r.id, x]); rel.acertar.push({ id: r.id, nome: f.nome, tipo: x.tipo, nivel: x.nivel, de: x.de, para: x.data }); rel.antes.push(semCpf(r)); }
  }
  const sobe = async () => (await drive.files.create({ requestBody: { name: `take_care_safety_${MODO}_${rel.geradoEm.slice(0, 16).replace(/[:T]/g, '-')}.json`, parents: [PASTA] }, media: { mimeType: 'application/json', body: Readable.from(Buffer.from(JSON.stringify(rel, null, 1))) }, fields: 'id', supportsAllDrives: true })).data.id;
  const idRel = await sobe(); let certos = 0, depois = TR.length; // a cópia vai para o Drive antes de gravar
  if (GRAVA && alvos.length && !rel.fora.length) {
    await db.runTransaction(async t => {
      const S = await t.getAll(...alvos.map(([id]) => db.doc('treinamentos/' + id)));
      S.forEach((d, i) => { if (!d.exists || str(d.data().termino) !== alvos[i][1].de) throw new Error('registro mudou desde a conferência'); });
      S.forEach((d, i) => { const x = alvos[i][1]; t.update(d.ref, { inicio: x.data, termino: x.data, dataPendente: false, dataAnterior: x.de, dataFonte: x.fonte, dataAcertadaEm: rel.geradoEm, dataAcertadaPor: 'Acerto aprovado pelo Gustavo (26/12/2026)', _upd: admin.firestore.FieldValue.serverTimestamp() }); });
    });
    const D2 = await lerTr(), M = new Map(D2.map(r => [r.id, r])); depois = D2.length; certos = alvos.filter(([id, x]) => { const r = M.get(id); return r && r.termino === x.data && r.dataPendente === false && +r.nivel === x.nivel; }).length;
  }
  console.log(`${GRAVA ? 'DATAS GRAVAR' : 'DATAS TESTE'} itens ${ITENS.length} · registros a acertar ${alvos.length} · acertados e relidos ${certos} · fora ${rel.fora.length} · registros ${TR.length} -> ${depois} · relatório ${idRel}`);
  process.exit(0);
}
// MODO=certificados: só leitura. Lista no Drive cada registro de Take Care / Safety dos ativos e o nome do arquivo ligado, para saber quem está sem certificado.
if (MODO === 'certificados') {
  const at = new Map(F.map(f => [f.id, f])), L = TR.filter(r => at.has(r.funcionarioId)), ids = [...new Set(L.map(r => r.arquivoId).filter(Boolean))], A = {};
  for (const d of ids.length ? await db.getAll(...ids.map(i => db.doc('arquivos/' + i))) : []) A[d.id] = d.exists ? { nome: d.data().nome || '', tipo: d.data().tipo || '' } : null;
  const rel = { modo: MODO, geradoEm: new Date().toISOString(), ativos: F.length, pessoas: F.map(f => ({ id: f.id, cod: str(f.codFolha), nome: f.nome, funcao: str(f.funcao), area: str(f.area), subarea: str(f.subarea) })), registros: L.map(r => ({ id: r.id, funcionarioId: r.funcionarioId, cod: str(at.get(r.funcionarioId).codFolha), nome: at.get(r.funcionarioId).nome, tipoId: r.tipoId, nivel: r.nivel ?? null, termino: r.termino || '', origem: r.origem || '', desconsiderar: !!r.desconsiderar, arquivoDrive: r.arquivoDrive || null, arquivoId: r.arquivoId || '', anexo: A[r.arquivoId] || null })) };
  const id = (await drive.files.create({ requestBody: { name: `take_care_safety_certificados_${rel.geradoEm.slice(0, 16).replace(/[:T]/g, '-')}.json`, parents: [PASTA] }, media: { mimeType: 'application/json', body: Readable.from(Buffer.from(JSON.stringify(rel, null, 1))) }, fields: 'id', supportsAllDrives: true })).data.id;
  console.log(`CERTIFICADOS TESTE registros de ativos ${L.length} · com arquivo ligado ${rel.registros.filter(r => (r.arquivoDrive && r.arquivoDrive.id) || r.arquivoId).length} · relatório ${id}`); process.exit(0);
}
// MODO=fixo-teste | fixo-gravar: marca no cadastro quem é fixo ou móvel (fixoSpot: fixo | spot) e, quando o cargo do portal não diz o nível certo, nivelAM. Só preenche campo vazio; o resto do cadastro não muda.
if (MODO.startsWith('fixo-')) {
  const G = MODO === 'fixo-gravar', M = new Map(F.map(f => [f.id, f])), rel = { modo: MODO, geradoEm: new Date().toISOString(), marcar: [], jaIgual: [], fora: [], antes: [] }, TS = admin.firestore.FieldValue.serverTimestamp();
  // forma curta do JSON: codigos { fixo: 'cod cod …', spot: '…' } (código da folha, que precisa ser de um ativo só) + fixo [{ id, cod, nome, fixoSpot, nivelAM }]
  const L = [...(D.fixo || [])];
  for (const [v, cs] of Object.entries(D.codigos || {})) for (const cod of cs.split(' ')) { const c = F.filter(f => str(f.codFolha) === cod); if (c.length !== 1) { rel.fora.push({ cod, erro: 'código não é de um ativo só' }); continue; }
    const j = L.find(x => x.id === c[0].id); if (j) j.fixoSpot = v; else L.push({ id: c[0].id, cod, nome: c[0].nome, fixoSpot: v }); }
  for (const x of L) {
    const f = M.get(x.id), d = {}; if (x.fixoSpot) d.fixoSpot = x.fixoSpot; if (x.nivelAM) d.nivelAM = x.nivelAM;
    if (!f || nm(f.nome) !== nm(x.nome) || str(f.codFolha) !== str(x.cod) || (x.fixoSpot && !['fixo', 'spot'].includes(x.fixoSpot)) || (x.nivelAM && !['PNM', 'SUP', 'PNS'].includes(x.nivelAM))) { rel.fora.push({ ...x, erro: 'pessoa ou valor não confere' }); continue; }
    if (Object.keys(d).every(k => f[k] === d[k])) { rel.jaIgual.push(x.id); continue; }
    if (Object.keys(d).some(k => f[k] && f[k] !== d[k])) { rel.fora.push({ ...x, erro: 'campo já preenchido com outro valor', atual: { fixoSpot: f.fixoSpot || '', nivelAM: f.nivelAM || '' } }); continue; }
    rel.marcar.push({ id: x.id, nome: f.nome, ...d }); rel.antes.push({ id: x.id, fixoSpot: f.fixoSpot ?? null, nivelAM: f.nivelAM ?? null });
  }
  rel.semMarca = F.filter(f => !f.fixoSpot && !L.some(x => x.id === f.id && x.fixoSpot)).map(f => ({ id: f.id, cod: str(f.codFolha), nome: f.nome, funcao: str(f.funcao) }));
  const idRel = (await drive.files.create({ requestBody: { name: `fixo_movel_${MODO}_${rel.geradoEm.slice(0, 16).replace(/[:T]/g, '-')}.json`, parents: [PASTA] }, media: { mimeType: 'application/json', body: Readable.from(Buffer.from(JSON.stringify(rel, null, 1))) }, supportsAllDrives: true, fields: 'id' })).data.id;
  const resto = f => { const { fixoSpot, nivelAM, _upd, ...o } = f; return JSON.stringify(Object.keys(o).sort().map(k => [k, o[k]])); };
  let certos = 0, mudou = 0;
  if (G && rel.marcar.length && !rel.fora.length) {
    const b = db.batch(); rel.marcar.forEach(({ id, nome, ...d }) => b.update(db.doc('funcionarios/' + id), { ...d, _upd: TS })); await b.commit();
    const dep = new Map((await db.collection('funcionarios').get()).docs.map(d => [d.id, { id: d.id, ...d.data() }]));
    certos = rel.marcar.filter(x => { const f = dep.get(x.id); return f && (!x.fixoSpot || f.fixoSpot === x.fixoSpot) && (!x.nivelAM || f.nivelAM === x.nivelAM); }).length;
    mudou = F.filter(f => !dep.has(f.id) || resto(dep.get(f.id)) !== resto(f)).length;
  }
  const c = v => L.filter(x => x.fixoSpot === v).length;
  console.log(`${G ? 'FIXO GRAVAR' : 'FIXO TESTE'} ativos ${F.length} · fixos ${c('fixo')} · móveis ${c('spot')} · com nível próprio ${L.filter(x => x.nivelAM).length} · a marcar ${rel.marcar.length} · já iguais ${rel.jaIgual.length} · fora ${rel.fora.length} · sem marcação ${rel.semMarca.length} · gravados e relidos ${certos} · outro dado mudou em ${mudou} · relatório ${idRel}`); process.exit(0);
}
// MODO=ligar-teste | ligar-gravar: liga ao registro que já existe o certificado que estava no Drive (só quando o registro ainda não tem arquivo). Não muda nível nem data.
if (MODO.startsWith('ligar-')) {
  const G = MODO === 'ligar-gravar', M = new Map(TR.map(r => [r.id, r])), at = new Set(F.map(f => f.id)), rel = { modo: MODO, geradoEm: new Date().toISOString(), ligar: [], jaLigado: [], fora: [], antes: [] };
  for (const x of D.ligar || []) {
    const r = M.get(x.id), a = x.arquivoDrive || {};
    if (!r || !at.has(r.funcionarioId) || nm(r.nome) !== nm(x.nome) || r.tipoId !== x.tipoId || +r.nivel !== +x.nivel || r.termino !== x.termino || !/^[\w-]{20,}$/.test(str(a.id))) { rel.fora.push(x); continue; }
    if (r.arquivoId || (r.arquivoDrive && r.arquivoDrive.id)) { rel.jaLigado.push(x); continue; }
    const { cpf, assinAluno, ...o } = r; rel.ligar.push(x); rel.antes.push(o);
  }
  const idRel = (await drive.files.create({ requestBody: { name: `take_care_safety_${MODO}_${rel.geradoEm.slice(0, 16).replace(/[:T]/g, '-')}.json`, parents: [PASTA] }, media: { mimeType: 'application/json', body: Readable.from(Buffer.from(JSON.stringify(rel, null, 1))) }, fields: 'id', supportsAllDrives: true })).data.id;
  let certos = 0;
  if (G && rel.ligar.length && !rel.fora.length) {
    await db.runTransaction(async t => {
      const S = await t.getAll(...rel.ligar.map(x => db.doc('treinamentos/' + x.id)));
      S.forEach(d => { if (!d.exists || d.data().arquivoId || (d.data().arquivoDrive || {}).id) throw new Error('registro mudou desde a conferência'); });
      S.forEach((d, i) => t.update(d.ref, { arquivoDrive: { id: rel.ligar[i].arquivoDrive.id, nome: str(rel.ligar[i].arquivoDrive.nome), caminho: str(rel.ligar[i].arquivoDrive.caminho) }, certificadoPor: 'Certificado que já estava no Drive', certificadoEm: rel.geradoEm, _upd: admin.firestore.FieldValue.serverTimestamp() }));
    });
    const D2 = new Map((await lerTr()).map(r => [r.id, r])); certos = rel.ligar.filter(x => { const r = D2.get(x.id), o = M.get(x.id); return r && (r.arquivoDrive || {}).id === x.arquivoDrive.id && r.termino === o.termino && +r.nivel === +o.nivel; }).length;
  }
  console.log(`${G ? 'LIGAR GRAVAR' : 'LIGAR TESTE'} certificados a ligar ${rel.ligar.length} · ligados e relidos ${certos} · já ligados ${rel.jaLigado.length} · fora ${rel.fora.length} · relatório ${idRel}`); process.exit(0);
}
const R = { modo: GRAVAR ? 'gravar' : 'teste', geradoEm: new Date().toISOString(), criar: [], jaTem: [], jaTemSemData: [], semNivelMesmaData: [], naoAchou: [], outrosSemNivel: [], antes: [] };
const agora = new Date().toISOString(), tocados = new Set(), vistos = new Set(), novos = [];
for (const x of ITENS) {
  const t = TP[x.tipo], chave = [x.cod || x.nome, x.tipo, x.nivel].join('|');
  if (!t || !(x.nivel >= 1 && x.nivel <= t.max) || !/^20\d\d-\d\d-\d\d$/.test(x.data) || vistos.has(chave)) { R.naoAchou.push({ ...x, erro: 'item inválido ou repetido' }); continue; } vistos.add(chave);
  const { f, erro } = achar(x); if (!f) { R.naoAchou.push({ ...x, erro }); continue; }
  tocados.add(f.id);
  const L = TR.filter(r => r.funcionarioId === f.id && r.tipoId === x.tipo && !r.desconsiderar), base = { cod: x.cod, nome: f.nome, tipo: x.tipo, nivel: x.nivel, data: x.data, funcionarioId: f.id };
  const mesmo = L.filter(r => +r.nivel === x.nivel);
  if (mesmo.some(r => r.termino)) { R.jaTem.push({ ...base, portal: mesmo.map(resumo) }); continue; }
  if (mesmo.length) { R.jaTemSemData.push({ ...base, portal: mesmo.map(resumo) }); continue; }
  const sn = L.filter(r => !(+r.nivel > 0)), perto = sn.filter(r => r.termino && dias(r.termino, x.data) <= 7 && !/\/ PONTO( |$)/.test(str((r.arquivoDrive || {}).caminho))); // folha de ponto guardada como treinamento não é certificado
  if (perto.length) { R.semNivelMesmaData.push({ ...base, portal: perto.map(resumo) }); continue; }
  if (sn.length) R.outrosSemNivel.push({ ...base, portal: sn.map(resumo) });
  const id = `tcs_${f.id}_${x.tipo}_${x.nivel}`; R.criar.push({ ...base, id });
  novos.push([id, { origem: 'manual', funcionarioId: f.id, nome: str(f.nome).trim(), matricula: str(f.matricula), cpf: str(f.cpf), funcao: str(f.funcao), tipoId: x.tipo, tipoNome: t.nome + ' ' + x.nivel, norma: t.norma, nivel: x.nivel,
    inicio: x.data, termino: x.data, validade: '', cargaHoraria: 0, arquivoId: '', criadoEm: agora, por: `Importação aprovada pelo Gustavo (${/^\d\d\/\d\d\/\d{4}$/.test(str(D.aprovadoEm)) ? D.aprovadoEm : '24/12/2026'})`, fonte: str(x.fonte).slice(0, 160), _upd: admin.firestore.FieldValue.serverTimestamp() }]);
}
R.antes = TR.filter(r => tocados.has(r.funcionarioId)).map(r => { const { cpf, assinAluno, ...o } = r; return o; });
const salvar = async () => { const nome = `take_care_safety_${R.modo}_${R.geradoEm.slice(0, 16).replace(/[:T]/g, '-')}.json`;
  return (await drive.files.create({ requestBody: { name: nome, parents: [PASTA] }, media: { mimeType: 'application/json', body: Readable.from(Buffer.from(JSON.stringify(R, null, 1))) }, fields: 'id', supportsAllDrives: true })).data.id; };
let gravados = 0, rel = '';
if (GRAVAR && novos.length) {
  rel = await salvar(); // a cópia do que já existia fica no Drive antes de gravar
  const lote = db.batch(); for (const [id, d] of novos) lote.create(db.doc('treinamentos/' + id), d); await lote.commit(); // create: falha se o id já existir, tudo ou nada
  const dep = new Map((await lerTr()).map(r => [r.id, r]));
  gravados = novos.filter(([id, d]) => { const r = dep.get(id); return r && r.funcionarioId === d.funcionarioId && +r.nivel === d.nivel && r.termino === d.termino; }).length;
} else rel = await salvar();
const cont = {}; R.criar.forEach(x => { const k = x.tipo + x.nivel; cont[k] = (cont[k] || 0) + 1; });
console.log(`${GRAVAR ? 'GRAVAR' : 'TESTE'} itens ${ITENS.length} · criar ${R.criar.length} ${JSON.stringify(cont)} · gravados e relidos ${gravados} · já tem ${R.jaTem.length} · já tem sem data ${R.jaTemSemData.length} · sem nível com a mesma data ${R.semNivelMesmaData.length} · não achou ${R.naoAchou.length} · registros no portal antes ${TR.length} · relatório ${rel}`);
