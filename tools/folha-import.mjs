// PREVINE · importa o Extrato Mensal da folha e o Recibo de Pagamento (contracheques) do Drive compartilhado para o portal,
// com as MESMAS regras do importador do navegador (indicadores/pessoas.js e contracheques.js). Log só com contagens. MODO=teste não grava nada.
import admin from 'firebase-admin'; import { google } from 'googleapis'; import { createRequire } from 'module'; import fs from 'fs';
const require = createRequire(import.meta.url); const pdfjs = require('pdfjs-dist/legacy/build/pdf.js'); const { folhaParse } = require('../indicadores/folha-parse.js');
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
const GRAVAR = process.env.MODO === 'gravar'; const EXT = process.env.EXTRATO_ID, REC = process.env.RECIBO_ID;
const str = v => v == null ? '' : String(v), num = v => { const n = typeof v === 'number' ? v : parseFloat(str(v)); return isFinite(n) ? n : 0; };
const norm = s => str(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim(), soDig = s => str(s).replace(/\D/g, ''), fmtCpf = s => { const d = soDig(s); return d.length === 11 ? d.slice(0, 3) + '.' + d.slice(3, 6) + '.' + d.slice(6, 9) + '-' + d.slice(9) : str(s); };
const src = fs.readFileSync(new URL('../indicadores/pessoas.js', import.meta.url), 'utf8'); const a = src.indexOf('const RUB'), b = src.indexOf('const CALC_NOME');
const agrega = new Function('str', 'num', src.slice(a, b) + '\nreturn agrega;')(str, num);
const baixa = async id => Buffer.from((await drive.files.get({ fileId: id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' })).data);
const leItens = async buf => { const pdf = await pdfjs.getDocument({ data: new Uint8Array(buf), useSystemFonts: true, isEvalSupported: false }).promise; const pages = []; for (let i = 1; i <= pdf.numPages; i++) { const tc = await (await pdf.getPage(i)).getTextContent(); pages.push(tc.items.map(t => ({ x: t.transform[4], y: t.transform[5], s: t.str }))); } return pages; };
const FUNC = (await db.collection('funcionarios').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const now = new Date().toISOString(), por = 'robô (importação de ' + now.slice(0, 10) + ')';
if (process.env.DIAG) {
  const fi = (await db.collection('folha_imp').get()).docs.map(d => d.id + ': ' + [d.data().arquivo, 'n=' + d.data().n, d.data().em, d.data().por].join(' | ')); console.log('DIAG folha_imp:\n' + fi.join('\n'));
  const cc = (await db.collection('contracheques').get()).docs.map(d => d.data()); const g = {}; cc.forEach(x => { const k = `${x.comp}/${x.tipo}/${x.atual ? 'atual' : 'antigo'}`; g[k] = (g[k] || 0) + 1; }); console.log('DIAG contracheques por comp/tipo:', JSON.stringify(g));
  if (REC) { const pdf = await pdfjs.getDocument({ data: new Uint8Array(await baixa(REC)), useSystemFonts: true, isEvalSupported: false }).promise; const H = {}, VL = {}, CODS = {}; const mk = (o, k) => { o[k] = (o[k] || 0) + 1; };
    for (let pn = 1; pn <= pdf.numPages; pn++) { const tc = await (await pdf.getPage(pn)).getTextContent(); const L = {}; tc.items.forEach(t => { const y = Math.round(t.transform[5] / 3); (L[y] = L[y] || []).push({ x: t.transform[4], s: t.str }); }); const T = Object.keys(L).map(Number).sort((a, b) => b - a).map(y => L[y].sort((a, b) => a.x - b.x).map(o => o.s).join(' ').replace(/\s+/g, ' ')).filter(l => l.trim());
      T.filter(l => /^CNPJ:.*CC:|^Mensalista|^Estagi|Folha /i.test(l)).forEach(l => mk(H, l.replace(/\d/g, '#').slice(0, 90))); mk(VL, 'pág com ' + T.filter(l => /^Valor L/.test(l)).length + ' "Valor Líquido"');
      const m = T.findIndex(l => /^C.digo Nome do Funcion/.test(l)); const c = m >= 0 && T[m + 1] ? T[m + 1].split(' ')[0] : '?'; (CODS[c] = CODS[c] || []).push(pn); }
    console.log('DIAG cabeçalhos:', JSON.stringify(H)); console.log('DIAG valor líquido por página:', JSON.stringify(VL)); const rep = Object.entries(CODS).filter(([, v]) => v.length > 1); console.log('DIAG códigos em mais de uma página:', rep.length, '| exemplos (cod:páginas):', rep.slice(0, 5).map(([k, v]) => k + ':' + v.join('/')).join(' ; ')); console.log('DIAG códigos distintos:', Object.keys(CODS).length); } 
}
/* ---------- 1) EXTRATO ---------- */
if (EXT) {
  const buf = await baixa(EXT); const r = folhaParse(await leItens(buf)); console.log('EXTRATO: competência', r.comp, '| tipo', r.tipo, '| CNPJ ok:', soDig(r.cnpj) === '03052261000143', '| funcionários:', r.func.length, '| proventos:', Math.round(r.totalProv));
  if (!r.comp || !r.func.length) throw new Error('extrato não reconhecido');
  const porCpf = {}, porMat = {}, porNome = {}; FUNC.forEach(f => { const c = soDig(f.cpf); if (c.length === 11) porCpf[c] = f; if (str(f.matricula).trim()) porMat[str(f.matricula).trim().replace(/^0+/, '')] = f; const n = norm(f.nome).replace(/\s+/g, ' '); (porNome[n] = porNome[n] || []).push(f); });
  const M = r.func.map(x => { let f = porCpf[x.cpf], como = f ? 'CPF' : ''; if (!f) { const L = porNome[norm(x.nome).replace(/\s+/g, ' ')] || []; if (L.length === 1) { f = L[0]; como = 'nome'; } else if (L.length > 1) { f = L.find(y => str(y.matricula).replace(/^0+/, '') === x.cod) || L.find(y => y.ativo !== false) || L[0]; como = 'nome'; } } if (!f) { const m = porMat[x.cod]; if (m && norm(m.nome).split(' ')[0] === norm(x.nome).split(' ')[0]) { f = m; como = 'matrícula'; } } return { x, f, como }; });
  if (process.env.LISTA) { const sem = M.filter(m => !m.f).map(m => ({ cod: m.x.cod, nome: m.x.nome, cpf: m.x.cpf, admissao: m.x.adm || '', cargo: m.x.cargo || m.x.funcao || '' })); const nm = 'Folha - sem cadastro no portal (restrito).json', pa = '0ACuRCZbhwVvDUk9PVA'; const media = { mimeType: 'application/json', body: JSON.stringify({ competencia: r.comp, tipo: r.tipo || 'mensal', total: sem.length, lista: sem }, null, 1) }; const ex0 = (await drive.files.list({ q: `name='${nm}' and '${pa}' in parents and trashed=false`, fields: 'files(id)', supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'allDrives' })).data.files; if (ex0.length) await drive.files.update({ fileId: ex0[0].id, media, supportsAllDrives: true }); else await drive.files.create({ requestBody: { name: nm, parents: [pa] }, media, supportsAllDrives: true }); console.log('LISTA sem cadastro gravada no Drive (restrito): ' + sem.length); }
  const upd = M.filter(m => m.f).map(m => { const o = {}; if (soDig(m.f.cpf).length !== 11 && m.x.cpf.length === 11) o.cpf = fmtCpf(m.x.cpf); if (!str(m.f.matricula).trim()) o.matricula = m.x.cod; if (!m.f.admissao && m.x.adm) o.admissao = m.x.adm; return { f: m.f, o }; }).filter(u => Object.keys(u.o).length);
  const ex = r.tipo && r.tipo !== 'mensal'; const pre = ex ? r.comp + '_' + r.tipo + '_' : r.comp + '_';
  const exist = (await db.collection('folha').where('comp', '==', r.comp).get()).docs.map(d => ({ id: d.id, ...d.data() })); const velhos = ex ? exist.filter(x => x.calc === r.tipo) : exist.filter(x => !x.calc);
  console.log(`EXTRATO: casados ${M.filter(m => m.f).length}/${M.length} (CPF ${M.filter(m => m.como === 'CPF').length}, nome ${M.filter(m => m.como === 'nome').length}, matrícula ${M.filter(m => m.como === 'matrícula').length}) | sem cadastro ${M.filter(m => !m.f).length} | cadastros a completar ${upd.length} (CPF ${upd.filter(u => u.o.cpf).length}, matrícula ${upd.filter(u => u.o.matricula).length}, admissão ${upd.filter(u => u.o.admissao).length}) | já importado antes: ${velhos.length}`);
  { const ar = {}, em = {}; velhos.forEach(x => { ar[x.arquivo || '(sem nome)'] = (ar[x.arquivo || '(sem nome)'] || 0) + 1; const d = str(x.importadoEm).slice(0, 10); em[d] = (em[d] || 0) + 1; }); const pv = velhos.reduce((t, x) => t + num(x.proventos), 0); console.log('EXTRATO já no portal: arquivos', JSON.stringify(ar), '| importado em', JSON.stringify(em), '| proventos no portal', Math.round(pv), 'vs PDF', Math.round(r.func.reduce((t, x) => t + num(x.proventos), 0)), '| mesmo conjunto de códigos:', velhos.length === r.func.length && r.func.every(x => velhos.some(v => v.cod === x.cod))); }
  if (GRAVAR && !process.env.SO_RECIBO) {
    const exM = {}; velhos.forEach(x => { const o = {}; ['absExcl', 'heExcl', 'notExcl'].forEach(k => { if (x[k] === true) o[k] = true; }); if (Object.keys(o).length) exM[x.id] = o; });
    for (const v of velhos) { await db.doc('folha/' + v.id).delete(); await db.doc('apagados/folha__' + v.id).set({ col: 'folha', id: v.id, _upd: admin.firestore.FieldValue.serverTimestamp() }); }
    for (const m of M) { const x = m.x; await db.doc('folha/' + pre + x.cod).set(JSON.parse(JSON.stringify({ ...(ex ? { calc: r.tipo, calcNome: str(r.calc) } : (exM[r.comp + '_' + x.cod] || {})), comp: r.comp, cod: x.cod, nome: x.nome, cpf: x.cpf, adm: x.adm, situacao: x.situacao, demData: str(x.demData || ''), demMotivo: str(x.demMotivo || ''), demMotivoCod: str(x.demMotivoCod || ''), vinculo: str(x.vinculo), cargo: str(x.cargo), cbo: str(x.cbo), salario: num(x.salario), horasMes: num(x.horasMes), proventos: num(x.proventos), descontos: num(x.descontos), liquido: num(x.liquido), fgts: num(x.fgts), baseInss: num(x.baseInss), rub: x.rub, ag: agrega(x.rub), obs: str(x.obs), funcionarioId: m.f ? m.f.id : '', importadoEm: now, por, arquivo: 'Extrato Mensal - Nov 2026.pdf' }))); }
    for (const m of M) await db.doc('folha/' + pre + m.x.cod).update({ _upd: admin.firestore.FieldValue.serverTimestamp() }); // o app só vê mudanças com _upd (cache diário)
    let k = 0; for (const u of upd) { try { await db.doc('funcionarios/' + u.f.id).update({ ...u.o, _upd: admin.firestore.FieldValue.serverTimestamp() }); k++; } catch (e) { console.log('cadastro não atualizado:', e.message); } }
    await db.doc('folha_imp/' + (ex ? r.comp + '_' + r.tipo : r.comp)).set({ ...(ex ? { calc: r.tipo } : {}), comp: r.comp, arquivo: 'Extrato Mensal - Nov 2026.pdf', n: M.length, semCadastro: M.filter(m => !m.f).length, proventos: r.func.reduce((s, x) => s + num(x.proventos), 0), cadastroCompletado: k, em: now, por });
    console.log('EXTRATO gravado:', M.length, 'pessoas;', k, 'cadastros completados.');
  } else console.log('EXTRATO: nada gravado.');
}
/* ---------- 2) CONTRACHEQUES ---------- */
if (REC) {
  const buf = await baixa(REC); const nomeArq = process.env.RECIBO_NOME || 'Recibo de Pagamento - Nov 2026.pdf'; const meses = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const ccNum = s => s == null || s === '' ? null : Number(String(s).replace(/\./g, '').replace(',', '.')), ccNorm = s => norm(s).replace(/\s+/g, ' ').trim();
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(buf), useSystemFonts: true, isEvalSupported: false }).promise; const itens = []; const compl = /complem|diferen/i.test(nomeArq);
  const MES = meses.join('|');
  for (let i = 1; i <= pdf.numPages; i++) {
    const tc = await (await pdf.getPage(i)).getTextContent(); const L = {}; tc.items.forEach(t => { const y = Math.round(t.transform[5] / 3); (L[y] = L[y] || []).push({ x: t.transform[4], s: t.str }); });
    const Ls = Object.keys(L).map(Number).sort((a, b) => b - a).map(y => L[y].sort((a, b) => a.x - b.x).map(o => o.s).join(' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
    /* cada página traz o mesmo recibo impresso 2 vezes (vias): vale só a primeira via */
    const r = { pag: i - 1 }; let m; const ix = Ls.findIndex(l => /^C.digo Nome do Funcion/i.test(l));
    if (ix >= 0 && Ls[ix + 1]) {
      const tk = Ls[ix + 1].split(' '); r.cod = tk[0]; const k = tk.findIndex((t, j) => j > 1 && /^\d{6}$/.test(t)); r.nome = tk.slice(1, k > 0 ? k : undefined).join(' ');
      const cab = Ls.slice(0, ix + 1).join(' '); if ((m = cab.match(new RegExp('(' + MES + ') de (\\d{4})', 'i')))) r.comp = m[2] + '-' + String(meses.indexOf(m[1].toLowerCase()) + 1).padStart(2, '0');
      const fo = Ls.slice(0, ix + 1).find(l => /CC:.*Folha/i.test(l)) || ''; const fl0 = (fo.match(/Folha\s+(.*)$/i) || [, ''])[1]; const cc = Ls.slice(0, ix + 1).find(l => /CC:/i.test(l)) || ''; const a13 = /13[ºo°]?\.?\s*adiant/i.test(cc) || /13[ºo°]/.test(nomeArq); const fl = fl0 || (a13 ? '13 adiantamento' : '');
      const ia = Ls.findIndex((l, j) => j > ix && /^Admiss.o:/i.test(l)); if (ia > 0) { r.adm = (Ls[ia].match(/\d{2}\/\d{2}\/\d{4}/) || [''])[0]; const c = Ls[ia + 1]; if (c && !/^C.digo Descri/i.test(c)) r.cargo = c; }
      const iv = Ls.findIndex((l, j) => j > ix && /^Valor L.quido/i.test(l)); if (iv > 0) { const n = Ls[iv].match(/([\d.]+,\d{2})/); if (n) r.liq = ccNum(n[1]); }
      const it = Ls.findIndex((l, j) => j > ix && /^Total de Vencimentos/i.test(l)); if (it > 0 && Ls[it + 1]) { const n = Ls[it + 1].match(/([\d.]+,\d{2})\s+([\d.]+,\d{2})/); if (n) { r.venc = ccNum(n[1]); r.desc = ccNum(n[2]); } }
      const t13 = /13/.test(fl) || /13[ºo°]/i.test(fl); r.tipo = t13 ? (/adiant|1|primeira/i.test(fl) ? '13a' : '13') : /complem|diferen/i.test(fl) || compl ? 'complementar' : /estag|bolsa/i.test(fl) ? 'estagio' : 'folha';
      r.fl = fl;
    } else { const T = Ls.join('\n'); if ((m = T.replace(/\s+/g, ' ').match(/Prezad[oa]\(a\) ([A-ZÀ-Ú][A-ZÀ-Ú ]+)/))) { r.nome = m[1].trim(); r.tipo = 'comunicado'; if ((m = T.match(/compet.ncia (\d{2})\/(\d{4})/))) r.comp = m[2] + '-' + m[1]; } else continue; }
    if (r.tipo !== 'comunicado' && r.liq == null) continue;
    const dup = itens.find(p => p.cod && p.cod === r.cod && p.comp === r.comp && p.tipo === r.tipo); if (dup) { dup.np++; continue; }
    itens.push(Object.assign(r, { p0: i - 1, np: 1 }));
  }
  const casar = x => { const c = str(x.cod).replace(/^0+/, ''); let f = c && FUNC.find(y => str(y.matricula).trim().replace(/^0+/, '') === c); if (!f && x.nome) { const n = ccNorm(x.nome); const L = FUNC.filter(y => ccNorm(y.nome) === n); f = L.find(y => y.ativo !== false) || L[0]; } if (!f && x.nome) { const n = ccNorm(x.nome); const L = FUNC.filter(y => { const m = ccNorm(y.nome); return m.startsWith(n) || n.startsWith(m); }); if (L.length === 1) f = L[0]; } return f || null; };
  itens.forEach(x => { x.f = casar(x); }); const tipos = {}; itens.forEach(x => { tipos[x.tipo] = (tipos[x.tipo] || 0) + 1; });
  console.log(`RECIBOS: páginas ${pdf.numPages} | recibos ${itens.length} | cabeçalhos ${JSON.stringify([...new Set(itens.map(x => x.fl))])} | tipos ${JSON.stringify(tipos)} | competências ${[...new Set(itens.map(x => x.comp).filter(Boolean))].join(',')} | ligados ao cadastro ${itens.filter(x => x.f).length} | sem cadastro ${itens.filter(x => !x.f).length} | sem valor líquido (não comunicado) ${itens.filter(x => x.liq == null && x.tipo !== 'comunicado').length}`);
  if (GRAVAR) {
    const jaArq = (await db.collection('cc_arq').where('bytes', '==', buf.length).get()).docs[0]; let aid;
    if (jaArq) { aid = jaArq.id; console.log('arquivo já estava guardado; reaproveitando.'); } else { const PARTE = 700000, aref = db.collection('cc_arq').doc(); aid = aref.id; const b64 = buf.toString('base64'), partes = Math.ceil(b64.length / PARTE); for (let i = 0; i < partes; i++) await db.doc(`cc_arq/${aid}/p/${i}`).set({ i, d: b64.slice(i * PARTE, (i + 1) * PARTE) }); await aref.set({ nome: nomeArq, bytes: buf.length, partes, recibos: itens.length, em: now, por }); }
    let n = 0, dup = 0, corr = 0, fix = 0; const vazios = (await db.collection('contracheques').where('comp', '==', '').get()).docs.filter(d => d.data().origem === nomeArq || str(d.data().origem).startsWith('Recibo de Pagamento'));
    const usados = new Set(); console.log('RECIBOS com mês vazio vindos deste arquivo:', vazios.length);
    for (const x of itens) {
      const velho = x.f && vazios.find(d => !usados.has(d.id) && d.data().funcionarioId === x.f.id); if (velho) { usados.add(velho.id); await velho.ref.update({ cod: x.cod || '', nome: x.nome || '', cargo: x.cargo || '', comp: x.comp || '', tipo: x.tipo || 'folha', liq: x.liq == null ? null : x.liq, venc: x.venc == null ? null : x.venc, desc: x.desc == null ? null : x.desc, arq: aid, origem: nomeArq, p0: x.p0, np: x.np || 1, atual: true, corrigidoEm: now }); fix++; continue; }
      const doc = { funcionarioId: x.f ? x.f.id : '', cod: x.cod || '', nome: x.nome || '', cargo: x.cargo || '', comp: x.comp || '', tipo: x.tipo || 'folha', liq: x.liq == null ? null : x.liq, venc: x.venc == null ? null : x.venc, desc: x.desc == null ? null : x.desc, arq: aid, origem: nomeArq, p0: x.p0, np: x.np || 1, atual: true, em: now, por };
      if (doc.funcionarioId && doc.comp) { const ant = (await db.collection('contracheques').where('funcionarioId', '==', doc.funcionarioId).get()).docs; let achou = false;
        if (doc.tipo === '13a' || doc.tipo === '13') { for (const a of ant) { const v = a.data(); if (v.comp !== doc.comp) continue; if (v.tipo === doc.tipo && v.liq === doc.liq) achou = true; else if (v.tipo === 'folha' && v.liq === doc.liq && !achou) { await a.ref.update({ tipo: doc.tipo, atual: true }); achou = true; corr++; } } }
        else if (doc.tipo === 'folha') { for (const a of ant) { const v = a.data(); if (v.comp === doc.comp && v.tipo === 'folha' && v.atual) { if (v.liq === doc.liq) { achou = true; break; } await a.ref.update({ atual: false }); } } }
        else achou = ant.some(a => { const v = a.data(); return v.comp === doc.comp && v.tipo === doc.tipo && v.liq === doc.liq; });
        if (achou) { dup++; continue; } }
      await db.collection('contracheques').add(doc); n++;
    }
    console.log(`RECIBOS gravados: ${n} | corrigidos no lugar (mês vazio): ${fix} | já existiam (ignorados): ${dup} | corrigidos para 13º: ${corr}`);
  } else { const v = (await db.collection('contracheques').where('comp', '==', '').get()).docs; console.log('RECIBOS: teste, nada gravado. Já no portal com mês vazio:', v.length, '| origens:', JSON.stringify([...new Set(v.map(d => d.data().origem))]).slice(0, 200), '| com valor líquido:', v.filter(d => d.data().liq != null).length); }
}
