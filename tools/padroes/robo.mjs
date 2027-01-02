// PREVINE · Robô dos padrões operacionais (GitHub, sem IA). Três passos, cada um só se houver o que fazer:
//  1) máscara: padrão enviado em Documentação > Subir padrão (docs.mascara.st = 'fila') vira Word e PDF na máscara da Previne e entra na fila de aprovação (docs.pend).
//     Não aprova nada: a revisão vigente só muda quando o aprovador der o OK no portal.
//  2) levar: padrão aprovado vai para Treinamentos > Padrões, ligado às subáreas, onde a equipe lê e assina. A revisão anterior fica no histórico. Nada é apagado.
//  3) índice: guarda a "digital" do texto de cada padrão (docfiles/indice_padroes) para a tela conferir se o que chegou já existe.
// Repositório público: o log só mostra contagens; nome, código e texto nunca.
import { createRequire } from 'node:module'; import { spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';
const AQUI = path.dirname(fileURLToPath(import.meta.url)), C = createRequire(import.meta.url)('../../documentos/compara.js');
const PARTE = 700000, MAX_TENT = 3, str = v => v == null ? '' : String(v), br = d => { const p = str(d).slice(0, 10).split('-'); return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : ''; }, r3 = n => String(+n || 0).padStart(3, '0');
const LIMITE = 40 * 1048576;
export async function lerArq(db, col, id) { const m = await db.doc(`${col}/${id}`).get(); if (!m.exists || m.data().completo === false) throw new Error('arquivo_incompleto'); let b = ''; for (let i = 0; i < (m.data().partes || 1); i++) { const p = await db.doc(`${col}/${id}/p/${i}`).get(); if (!p.exists) throw new Error('arquivo_incompleto'); b += p.data().d; } return Buffer.from(b, 'base64'); }
async function gravarArq(db, buf, nome, tipo, extra) {
  const b64 = buf.toString('base64'), partes = Math.ceil(b64.length / PARTE) || 1, sha = crypto.createHash('sha256').update(buf).digest('hex'), r = db.collection('docfiles').doc();
  await r.set({ nome, tipo, tam: buf.length, partes, sha, em: new Date().toISOString(), por: 'Robô da máscara', completo: false, ...extra });
  for (let i = 0; i < partes; i++) await db.doc(`docfiles/${r.id}/p/${i}`).set({ i, d: b64.slice(i * PARTE, (i + 1) * PARTE) });
  await r.update({ completo: true }); return { id: r.id, nome, tipo, tam: buf.length, sha };
}
const nomeArq = (d, m, ext) => `${d.codigo} - ${str((m.dados || d).titulo).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim()} - Rev${r3(m.rev)}.${ext}`;
const ERROS = { papeis: 'Quem elabora, revisa ou aprova não está na lista, ou elaborou e revisou o mesmo padrão. Confira em Documentação › Configurar e suba de novo.', arquivo_incompleto: 'O arquivo não chegou inteiro. Suba de novo.', pdf_com_senha: 'O PDF tem senha. Suba uma cópia sem senha.', pdf_muito_longo: 'O PDF passa de 150 páginas. Divida o arquivo.', grande_demais: 'O Word é grande demais para abrir. Reduza as imagens e suba de novo.', nao_e_word: 'O arquivo não abriu como Word (.docx). Salve de novo como .docx e suba.', BadZipFile: 'O arquivo não abriu como Word (.docx). Salve de novo como .docx e suba.' };

export async function mascarar(db, log = console.log) {
  const agora = Date.now(), Q = (await db.collection('docs').where('mascara.st', 'in', ['fila', 'rodando']).get()).docs.filter(x => { const m = x.data().mascara; return m.st === 'fila' || agora - Date.parse(m.inicioEm || 0) > 25 * 6e4; });
  let ok = 0, ruim = 0; const P = Q.length ? await lerPapeis(db) : null;
  for (const x of Q.slice(0, 15)) {
    const ref = x.ref; let m = null, d = null;
    await db.runTransaction(async tx => { const s = await tx.get(ref); d = s.data(); m = d.mascara; if (!['fila', 'rodando'].includes(m.st)) { m = null; return; } tx.update(ref, { 'mascara.st': 'rodando', 'mascara.inicioEm': new Date().toISOString(), 'mascara.tent': (m.tent || 0) + 1 }); }); if (!m) continue;
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'pad-'));
    const mudou = async up => db.runTransaction(async tx => { const s = await tx.get(ref), a = s.exists && s.data(); if (!a || !a.mascara || a.mascara.em !== m.em) return false; tx.update(ref, up); return true; }); /* mandaram outro arquivo no meio do caminho: vale o novo */
    try {
      const pe = C.papelErrado(P, m.elaborador, m.verificador, m.aprovador); if (pe) throw new Error('papeis');
      const pdf = /pdf$/i.test(m.arquivo.nome) || /pdf/.test(m.arquivo.tipo || ''), src = path.join(pasta, 'original.' + (pdf ? 'pdf' : 'docx')); fs.writeFileSync(src, await lerArq(db, 'docfiles', m.arquivo.id));
      fs.writeFileSync(path.join(pasta, 'dados.json'), JSON.stringify({ src, cod: d.codigo, tit: str((m.dados || d).titulo).toUpperCase(), rev: r3(m.rev), hoje: br(m.data), data: br(m.dataElab), tipo: m.tipoTxt || 'Padrão Operacional', area: m.areaTxt || '—', unidade: m.unidade || '—', cliente: m.cliente || '', elaborador: m.elaborador, verificador: m.verificador || '', aprovador: m.aprovador, motivo: m.motivo, rev0: m.rev0 == null ? null : str(m.rev0) }));
      const env = {}; ['PATH', 'HOME', 'LANG'].forEach(k => { if (process.env[k]) env[k] = process.env[k]; }); /* quem abre o arquivo enviado não recebe a chave do banco */
      spawnSync('python3', [path.join(AQUI, 'mascarar.py'), path.join(pasta, 'dados.json'), path.join(pasta, 's')], { env, timeout: 6 * 6e4, stdio: 'ignore' });
      const rj = path.join(pasta, 's', 'resultado.json'), r = fs.existsSync(rj) ? JSON.parse(fs.readFileSync(rj, 'utf8')) : { ok: false, erro: 'demorou' }; if (!r.ok) throw new Error(r.erro || 'falha');
      const bp = fs.readFileSync(path.join(pasta, 's', 'padrao.pdf')), bw = r.docx ? fs.readFileSync(path.join(pasta, 's', 'padrao.docx')) : null; if (bp.length > LIMITE) throw new Error('grande_demais');
      const ex = { docId: x.id, rev: +m.rev, restrito: !!d.restrito }, arq = await gravarArq(db, bp, nomeArq(d, m, 'pdf'), 'application/pdf', ex), word = bw ? await gravarArq(db, bw, nomeArq(d, m, 'docx'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ex) : null;
      const em = new Date().toISOString(), comV = !!m.verificador;
      const foi = await mudou({ pend: { rev: +m.rev, data: m.data, motivo: m.motivo, por: m.por, elaborador: m.elaborador, verificador: m.verificador || '', final: m.aprovador, aprovador: comV ? m.verificador : m.aprovador, etapa: comV ? 'verificacao' : 'aprovacao', arquivo: arq, word, original: m.arquivo, conferencia: { texto: r.texto, figuras: r.figuras ? { mascara: r.figuras[0], original: r.figuras[1] } : null, paginas: r.paginas, avisos: r.avisos || [] }, em, enviadoEm: m.em, ...(m.dados ? { dados: m.dados } : {}) },
        mascara: { st: 'ok', em: m.em, feitaEm: em }, ...(d.rev == null ? { status: 'aprovacao' } : {}), atualizadoEm: em, atualizadoPor: 'Robô da máscara' });
      foi ? ok++ : 0;
    } catch (e) { ruim++; const k = e.message, def = ERROS[k] || (m.tent || 0) + 1 >= MAX_TENT; const em = new Date().toISOString();
      await mudou(def ? { 'mascara.st': 'erro', 'mascara.erro': ERROS[k] || 'Não consegui passar este arquivo para a máscara. Suba em Word (.docx) ou monte a máscara à mão e anexe em "Nova revisão".', 'mascara.erroEm': em, atualizadoEm: em } : { 'mascara.st': 'fila' }); log('falha na máscara:', /^[a-zA-Z_]+$/.test(k) ? k : 'outra'); }
    finally { fs.rmSync(pasta, { recursive: true, force: true }); }
  }
  log('máscara:', ok, 'pronto(s),', ruim, 'com falha'); return { ok, ruim };
}

/* mesma regra da tela, conferida de novo aqui: a lista de nomes vem do banco, e o técnico de segurança, do cargo */
async function lerPapeis(db) { const [c, f, u] = await Promise.all([db.doc('config/documentos').get(), db.collection('funcionarios').get(), db.collection('usuarios').where('papel', 'in', ['admin', 'gestao', 'gerente', 'tst', 'rh', 'almox']).get()]); return C.papeis(c.exists ? c.data() : {}, f.docs.map(x => x.data()), u.docs.map(x => x.data())); }
/* primeira vez: traz a lista da base de conferência (Drive restrito); depois vale o que for salvo em Documentação › Configurar */
export async function semearPapeis(db, pap) { if (!pap || !(pap.elabora || []).length || !(pap.aprova || []).length) return; const r = db.doc('config/documentos'), s = await r.get(); if (s.exists && s.data().papeis) return; await r.set({ papeis: { elabora: pap.elabora, revisa: pap.revisa || [], aprova: pap.aprova } }, { merge: true }); }

export async function levar(db, log = console.log) {
  const D = (await db.collection('docs').where('padrao', '==', true).get()).docs.filter(x => { const d = x.data(); return d.status === 'vigente' && d.rev != null && d.arquivo && d.arquivo.id && (d.trein || {}).rev !== d.rev; });
  if (!D.length) { log('aprovados para levar: 0'); return 0; }
  const P = (await db.collection('padroes').get()).docs.filter(p => p.data().teste !== true); let n = 0;
  const AP = C.papeis((await db.doc('config/documentos').get()).data()).aprova;
  for (const x of D) { const d = x.data(); try {
    if (d.origem === 'subir_padrao' || (d.mascara || {}).feitaEm) { if (C.mesmoNome(d.elaborador, d.aprovador) || C.mesmoNome(d.elaborador, d.verificador) || !C.naLista(AP, d.aprovador)) { log('aprovação fora da regra: não levado'); continue; } }
    const p = P.find(p => p.id === d.padraoId) || P.find(p => C.cod(p.data().codigo) === C.cod(d.codigo)), a = p && p.data(), rev = r3(d.rev), subs = (d.vinc || {}).subIds || [];
    if (a && C.revN(a.rev) >= +d.rev) { await x.ref.update({ trein: { padraoId: p.id, rev: d.rev, em: new Date().toISOString(), jaEstava: true } }); continue; }
    if (!a && (!d.areaId || !subs.length)) { log('sem subárea: fica para depois'); continue; }
    const buf = await lerArq(db, 'docfiles', d.arquivo.id), b64 = buf.toString('base64'), partes = Math.ceil(b64.length / PARTE) || 1, ar = db.collection('arquivos').doc();
    for (let i = 0; i < partes; i++) await db.doc(`arquivos/${ar.id}/p/${i}`).set({ i, d: b64.slice(i * PARTE, (i + 1) * PARTE) });
    await ar.set({ nome: d.arquivo.nome, tipo: 'application/pdf', tam: buf.length, partes, ref: 'padrao', criadoEm: new Date().toISOString(), por: 'Robô da máscara' });
    const novo = { codigo: d.codigo, titulo: d.titulo, rev, revData: d.dataRev, arquivoId: ar.id, arquivoNome: d.arquivo.nome, docId: x.id }; let id;
    if (a) { id = p.id; await p.ref.update({ ...novo, hist: (a.hist || []).concat([{ rev: a.rev, revData: a.revData || '', arquivoId: a.arquivoId || '' }]) }); }
    else { const r = db.collection('padroes').doc(); id = r.id; await r.set({ tipo: 'padrao', ...novo, areaId: d.areaId, subIds: subs, reciclMeses: 0, quiz: null, hist: [], inc: [], exc: [], ativo: true, criadoEm: new Date().toISOString(), por: 'Robô da máscara' }); }
    await x.ref.update({ padraoId: id, trein: { padraoId: id, rev: d.rev, em: new Date().toISOString() } }); n++;
  } catch (e) { log('falha ao levar:', /^[a-z_]+$/.test(e.message) ? e.message : 'outra'); } }
  log('aprovados levados para Treinamentos:', n); return n;
}

const IDX = 'docfiles/indice_padroes';
export async function lerIndice(db) { const s = await db.doc(IDX).get(); if (!s.exists) return { lista: [], textos: {} }; let t = ''; for (let i = 0; i < s.data().partes; i++) t += (await db.doc(`${IDX}/p/${i}`).get()).data().d; try { return JSON.parse(t); } catch (e) { return { lista: [], textos: {} }; } }
export async function gravarIndice(db, idx) { const t = JSON.stringify(idx), n = Math.ceil(t.length / PARTE) || 1, em = new Date().toISOString(); const b = db.batch(); for (let i = 0; i < n; i++) b.set(db.doc(`${IDX}/p/${i}`), { i, d: t.slice(i * PARTE, (i + 1) * PARTE) }); b.set(db.doc(IDX), { nome: 'indice-padroes.json', tipo: 'application/json', tam: t.length, partes: n, restrito: true, completo: true, em, por: 'Robô da máscara', padroes: Object.keys(idx.textos).length, lista: idx.lista.length, listaEm: idx.listaEm || '' }); await b.commit(); }
export function textoPdf(buf) { const f = path.join(os.tmpdir(), 'pad-' + crypto.randomUUID() + '.pdf'); fs.writeFileSync(f, buf); const r = spawnSync('pdftotext', ['-l', '60', f, '-'], { encoding: 'utf8', maxBuffer: 5e7, timeout: 6e4 }); fs.unlinkSync(f); return r.stdout || ''; }
/* lista: { em, linhas: [...] } vem da base de conferência guardada no Drive restrito (lista mestra com o código da Previne, o do cliente e a digital) */
export async function indice(db, lista, log = console.log) {
  const idx = await lerIndice(db); let mudou = false; if (lista && lista.em && lista.em !== idx.listaEm) { idx.lista = lista.linhas; idx.listaEm = lista.em; mudou = true; }
  const A = []; (await db.collection('padroes').get()).docs.forEach(p => { const d = p.data(); if (d.arquivoId && d.ativo !== false && d.tipo !== 'checklist' && d.teste !== true) A.push(['arquivos', d.arquivoId]); });
  (await db.collection('docs').get()).docs.forEach(x => { const d = x.data(); if (C.ehPadrao(d) && d.status !== 'obsoleto') { if ((d.arquivo || {}).id) A.push(['docfiles', d.arquivo.id]); } });
  const vivos = new Set(A.map(a => a[1])); Object.keys(idx.textos).forEach(k => { if (!vivos.has(k)) { delete idx.textos[k]; mudou = true; } });
  const falta = A.filter(a => !idx.textos[a[1]]); let n = 0; const t0 = Date.now();
  for (const [col, id] of falta) { if (Date.now() - t0 > 5 * 6e4) break; try { const b = await lerArq(db, col, id); idx.textos[id] = { sha: crypto.createHash('sha256').update(b).digest('hex'), dig: b.subarray(0, 4).toString() === '%PDF' ? C.digital(C.corpo(textoPdf(b).split('\f'))) : null }; n++; mudou = true; } catch (e) { log('texto não lido'); } }
  if (mudou) await gravarIndice(db, idx); await db.doc(IDX).set({ vistoEm: new Date().toISOString() }, { merge: true }).catch(() => {}); log('índice:', Object.keys(idx.textos).length, 'padrões do portal,', idx.lista.length, 'da lista mestra,', n, 'lido(s) agora,', falta.length - n, 'para a próxima'); return idx;
}
async function doDrive(sa, log) { try { const { google } = await import('googleapis'); const auth = new google.auth.GoogleAuth({ credentials: sa, scopes: ['https://www.googleapis.com/auth/drive.readonly'] }), dr = google.drive({ version: 'v3', auth });
  const q = await dr.files.list({ q: "name = 'base-de-conferencia-dos-padroes.json' and trashed = false", driveId: process.env.DRIVE_DOC, corpora: 'drive', includeItemsFromAllDrives: true, supportsAllDrives: true, fields: 'files(id,modifiedTime)', orderBy: 'modifiedTime desc', pageSize: 1 }); const f = (q.data.files || [])[0]; if (!f) { log('base de conferência: não encontrada'); return null; }
  const r = await dr.files.get({ fileId: f.id, alt: 'media', supportsAllDrives: true }, { responseType: 'json' }); return { em: f.modifiedTime, linhas: r.data.linhas || [], papeis: r.data.papeis }; } catch (e) { log('base de conferência: não lida'); return null; } }

/* só leitura: quem está em cada papel e se já consegue assinar. Com nomes só no Drive restrito; no log, contagens */
async function verPapeis(db, sa) {
  const [c, f, u] = await Promise.all([db.doc('config/documentos').get(), db.collection('funcionarios').get(), db.collection('usuarios').where('papel', 'in', ['admin', 'gestao', 'gerente', 'tst', 'rh', 'almox']).get()]), U = u.docs.map(x => x.data()), P = C.papeis(c.exists ? c.data() : {}, f.docs.map(x => x.data()), U), k = L => L.filter(x => x.acesso).length + ' de ' + L.length;
  console.log('papéis definidos:', P.definido ? 'sim' : 'não', '· elabora', k(P.elabora), '· revisa', k(P.revisa), '· aprova', k(P.aprova));
  const { google } = await import('googleapis'), { Readable } = await import('node:stream'), dv = google.drive({ version: 'v3', auth: new google.auth.GoogleAuth({ credentials: sa, scopes: ['https://www.googleapis.com/auth/drive'] }) });
  const doc = { em: new Date().toISOString(), papeis: P, usuarios: U.map(x => ({ nome: x.nome, papel: x.papel, ativo: x.ativo !== false, modulos: x.modulos || {} })) };
  await dv.files.create({ requestBody: { name: `_diag_papeis_padroes_${doc.em.slice(0, 16).replace(':', 'h')}.json`, parents: ['1kX1RJ0zfZ9eMand9YHng4D4NbqqPATh5'] }, media: { mimeType: 'application/json', body: Readable.from([JSON.stringify(doc, null, 1)]) }, supportsAllDrives: true, fields: 'id' }); console.log('relatório no Drive restrito');
}

if (process.argv[1] && process.argv[1].endsWith('robo.mjs')) {
  const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
  const admin = (await import('firebase-admin')).default; admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
  if (process.argv[2] === 'papeis') { await verPapeis(db, sa); process.exit(0); }
  if (process.argv[2] === 'fila') { /* só olha: instala o LibreOffice apenas quando há padrão esperando */
    const q = (await db.collection('docs').where('mascara.st', 'in', ['fila', 'rodando']).count().get()).data().count, ap = (await db.collection('docs').where('padrao', '==', true).get()).docs.some(x => { const d = x.data(); return d.status === 'vigente' && d.rev != null && (d.trein || {}).rev !== d.rev; });
    const i = await db.doc(IDX).get(), velho = !i.exists || Date.now() - Date.parse(i.data().vistoEm || i.data().em || 0) > 20 * 36e5;
    console.log('mascara=' + (q ? 'sim' : 'nao')); console.log('tem=' + (q || ap || velho ? 'sim' : 'nao')); process.exit(0); }
  const base = process.env.DRIVE_DOC ? await doDrive(sa, console.log) : null; if (base) await semearPapeis(db, base.papeis);
  await mascarar(db); await levar(db); await indice(db, base); process.exit(0);
}
