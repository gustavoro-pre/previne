// PREVINE · Cria em lote o acesso ao EAD (portal do aluno) para os funcionários ativos sem acesso. Pedido do Gustavo em 27/12/2026.
// MODO conferir: só leitura no banco; congela a lista aprovada e aponta quem não dá para criar. MODO teste: um registro de teste, do começo ao fim, apagado no final.
// MODO gravar: cria só quem está na lista congelada, continua ativo e continua sem acesso. ENTRADA diz qual é a senha provisória: 'cpf' ou 'sorteada'.
// A senha provisória nunca é gravada nem impressa; no primeiro acesso o portal exige uma senha própria (trocarSenha: true). Log público: só contagens.
import admin from 'firebase-admin'; import crypto from 'crypto'; import fs from 'fs'; import { google } from 'googleapis'; import { Readable } from 'stream';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore(), auth = admin.auth();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
const MODO = process.env.MODO || 'conferir', ENTRADA = process.env.ENTRADA || '', PASTA = '1kX1RJ0zfZ9eMand9YHng4D4NbqqPATh5', LISTA = 'ead_lote_lista.json', ORIGEM = '1RRY30GgJ0ulyHdWfiw5urweS09rRfG7N';
const str = v => v == null ? '' : String(v), dig = v => str(v).replace(/\D/g, '');
const chaveDe = m => str(m).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
const cpfOk = v => { const c = dig(v); if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false; for (const n of [9, 10]) { let s = 0; for (let i = 0; i < n; i++) s += +c[i] * (n + 1 - i); if ((s * 10) % 11 % 10 !== +c[n]) return false; } return true; };
const all = async c => (await db.collection(c).get()).docs.map(d => ({ id: d.id, ...d.data() }));
const achar = async nome => (await drive.files.list({ q: `'${PASTA}' in parents and name='${nome}' and trashed=false`, fields: 'files(id)', supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'allDrives' })).data.files[0];
const ler = async id => { const r = await drive.files.get({ fileId: id, alt: 'media', supportsAllDrives: true }, { responseType: 'text' }); return typeof r.data === 'string' ? JSON.parse(r.data) : r.data; };
const gravarDrive = async (nome, obj) => { const media = { mimeType: 'application/json', body: Readable.from(Buffer.from(JSON.stringify(obj))) }; const ex = await achar(nome); return (ex ? await drive.files.update({ fileId: ex.id, media, supportsAllDrives: true, fields: 'id' }) : await drive.files.create({ requestBody: { name: nome, parents: [PASTA] }, media, fields: 'id', supportsAllDrives: true })).data.id; };

/* cria uma conta: Auth + usuarios + login, tudo ou nada; nunca passa por cima de um login que já existe */
async function criar({ chave, nome, funcionarioId, senha }) {
  const lref = db.doc('login/' + chave); if ((await lref.get()).exists) throw new Error('login já existe');
  let u = null, email = '', v = 0; while (!u && v < 6) { v++; email = chave + (v > 1 ? '.v' + v : '') + '@aluno.previne.app'; try { u = await auth.createUser({ email, password: senha }); } catch (e) { if (e.code !== 'auth/email-already-exists') throw new Error(e.code || 'auth'); } }
  if (!u) throw new Error('sem e-mail interno livre');
  try { const em = new Date().toISOString(), b = db.batch(); b.create(db.doc('usuarios/' + u.uid), { nome, email, papel: 'funcionario', funcionarioId, login: chave, ativo: true, trocarSenha: true, criadoEm: em, por: 'lote-ead' }); b.create(lref, { email, v, uid: u.uid, funcionarioId, em }); await b.commit(); }
  catch (e) { await auth.deleteUser(u.uid).catch(() => {}); throw new Error('banco: ' + (e.code || 'erro')); }
  return { uid: u.uid, email };
}

if (MODO === 'teste') {
  const KEY = fs.readFileSync(new URL('../firebase-config.js', import.meta.url), 'utf8').match(/apiKey:\s*"([^"]+)"/)[1]; const post = async (m, body) => { const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:${m}?key=${KEY}`, { method: 'POST', headers: { 'content-type': 'application/json', referer: 'https://app.previneeletrica.com.br/' }, body: JSON.stringify(body) }); return { ok: r.ok, d: await r.json() }; };
  const R = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/`; const sorte = () => String(crypto.randomInt(1e10, 1e11 - 1)); const chave = 'testeead' + crypto.randomInt(1e5, 1e6), fid = 'teste-ead-' + chave, s1 = sorte(), s2 = sorte(); let c = null; const res = {};
  try {
    c = await criar({ chave, nome: 'TESTE EAD (apagar)', funcionarioId: fid, senha: s1 }); res.criou = true;
    try { await criar({ chave, nome: 'x', funcionarioId: fid, senha: s1 }); res.naoSobrescreve = false; } catch { res.naoSobrescreve = true; }
    const l = await fetch(R + 'login/' + chave); res.achaLogin = l.ok && (await l.json()).fields.uid.stringValue === c.uid;
    const e1 = await post('signInWithPassword', { email: c.email, password: s1, returnSecureToken: true }); res.entraProvisoria = e1.ok; const H = { authorization: 'Bearer ' + e1.d.idToken };
    const p = await fetch(R + 'usuarios/' + c.uid, { headers: H }); res.exigeSenhaNova = p.ok && (await p.json()).fields.trocarSenha.booleanValue === true;
    const t = await post('update', { idToken: e1.d.idToken, password: s2, returnSecureToken: true }); res.trocaSenha = t.ok; const H2 = { authorization: 'Bearer ' + (t.d.idToken || e1.d.idToken), 'content-type': 'application/json' };
    const w = await fetch(R + 'usuarios/' + c.uid + '?updateMask.fieldPaths=trocarSenha&updateMask.fieldPaths=senhaTrocadaEm', { method: 'PATCH', headers: H2, body: JSON.stringify({ fields: { trocarSenha: { booleanValue: false }, senhaTrocadaEm: { stringValue: new Date().toISOString() } } }) }); res.registraTroca = w.ok;
    res.provisoriaMorre = !(await post('signInWithPassword', { email: c.email, password: s1, returnSecureToken: true })).ok; res.entraNova = (await post('signInWithPassword', { email: c.email, password: s2, returnSecureToken: true })).ok;
    const o = (await db.collection('funcionarios').limit(1).get()).docs[0]; res.naoVeOutro = (await fetch(R + 'funcionarios/' + o.id, { headers: H2 })).status === 403;
  } finally { if (c) { await db.doc('login/' + chave).delete(); await db.doc('usuarios/' + c.uid).delete(); await auth.deleteUser(c.uid); res.apagou = !(await db.doc('login/' + chave).get()).exists && !(await db.doc('usuarios/' + c.uid).get()).exists && !(await auth.getUser(c.uid).catch(() => null)); } }
  console.log('TESTE', JSON.stringify(res)); process.exit(Object.keys(res).length === 11 && Object.values(res).every(Boolean) ? 0 : 1);
}

if (MODO === 'tela') { // abre a tela do rascunho (pasta TELA) no endereço real do portal, com um registro de teste apagado no fim
  const { chromium } = await import('playwright'); const TELA = process.env.TELA, ORI = 'https://app.previneeletrica.com.br/'; const n9 = String(crypto.randomInt(1e8, 1e9)); const dv = b => { let s = 0; for (let i = 0; i < b.length; i++) s += +b[i] * (b.length + 1 - i); return (s * 10) % 11 % 10; }; const c10 = n9 + dv(n9), cpf = c10 + dv(c10), fmt = cpf.replace(/(...)(...)(...)(..)/, '$1.$2.$3-$4');
  const chave = 'testeead' + crypto.randomInt(1e5, 1e6), nova = 'Teste#' + crypto.randomInt(1e6, 1e7); let c = null, cpfTeste = ''; const res = {}, erros = []; const nav = await chromium.launch();
  const TIPO = { html: 'text/html', js: 'text/javascript', png: 'image/png', webmanifest: 'application/json' };
  const abrir = async () => { const ctx = await nav.newContext({ viewport: { width: 390, height: 780 }, serviceWorkers: 'block' }); if (!process.env.NOAR) await ctx.route(ORI + '**', r => { let p = new URL(r.request().url()).pathname; if (p.endsWith('/')) p += 'index.html'; const f = TELA + p; return fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: TIPO[p.split('.').pop()] || 'application/octet-stream' }) : r.fulfill({ status: 404, body: '' }); }); const pg = await ctx.newPage(); pg.on('pageerror', e => erros.push(String(e.message).slice(0, 120))); return pg; };
  const h1 = pg => pg.locator('#gate h1').innerText().catch(() => ''); const msg = pg => pg.locator('#gate .msg').innerText().catch(() => ''); const espera = async (fn, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn().catch(() => false)) return true; await new Promise(r => setTimeout(r, 200)); } return false; };
  const foto = async (pg, n) => { const b = await pg.screenshot({ type: 'jpeg', quality: 45 }); console.log('FOTO ' + n + ' ' + b.toString('base64')); };
  try {
    c = await criar({ chave, nome: 'TESTE EAD (apagar)', funcionarioId: 'teste-ead-' + chave, senha: cpf }); if ((await db.doc('login/' + cpf).get()).exists) throw new Error('CPF sorteado já existe'); await db.doc('login/' + cpf).create({ email: c.email, v: 1, uid: c.uid, funcionarioId: 'teste-ead-' + chave, em: new Date().toISOString() }); cpfTeste = cpf;
    let pg = await abrir(); const p5 = cpf.slice(0, 5), login = async pg => espera(async () => (await h1(pg)) === 'Meus treinamentos'); await pg.goto(ORI + 'aluno/#primeiro'); res.abre = await login(pg); await foto(pg, 'login');
    const tenta = async (m, x) => { await pg.evaluate(() => { const m = document.querySelector('#gate .msg'); if (m) m.textContent = ''; }); await pg.fill('#lm', m); await pg.fill('#ls', x); await pg.click('#lf .btn.primary'); await espera(async () => /incorretos|Muitas|Digite/.test(await msg(pg)) || (await h1(pg)) !== 'Meus treinamentos'); return msg(pg); };
    const e1 = await tenta(cpf, p5 === '52998' ? '11144' : '52998'), e2 = await tenta('529.982.247-25', '52998'), e3 = await tenta(chave, p5); res.erroIgual = e1 === e2 && e1 === e3 && /incorretos/.test(e1); await foto(pg, 'erro');
    await tenta(fmt, p5); res.pedeSenhaNova = await espera(async () => (await h1(pg)) === 'Crie a sua senha'); await foto(pg, 'senha');
    const troca = async x => { await pg.fill('#t1', x); await pg.fill('#t2', x); await pg.click('#tf .btn'); await new Promise(r => setTimeout(r, 600)); return msg(pg); };
    res.recusaCpf = /Não use o CPF/.test(await troca(cpf)); res.recusaCpfPontuado = /Não use o CPF/.test(await troca(fmt)); res.recusaPedaco = /Não use o CPF|fácil demais/.test(await troca(cpf.slice(0, 6))); res.recusaMatricula = /Não use o CPF/.test(await troca(chave));
    await troca(nova); res.entrou = await espera(async () => /Olá, TESTE/.test(await pg.locator('#app h1').innerText())); await foto(pg, 'inicio'); res.gravouTroca = (await db.doc('usuarios/' + c.uid).get()).data().trocarSenha === false;
    pg = await abrir(); await pg.goto(ORI + 'aluno/'); await login(pg); res.inicialNaoAbreMais = /incorretos/.test(await tenta(cpf, p5)) && /incorretos/.test(await tenta(cpf, cpf));
    await tenta(fmt, nova); res.entraComCpf = await espera(async () => /Olá, TESTE/.test(await pg.locator('#app h1').innerText())); pg = await abrir(); await pg.goto(ORI + 'aluno/'); await login(pg); await tenta(chave.toUpperCase(), nova); res.entraComMatricula = await espera(async () => /Olá, TESTE/.test(await pg.locator('#app h1').innerText()));
    { const K = fs.readFileSync(TELA + '/firebase-config.js', 'utf8').match(/apiKey:\s*"([^"]+)"/)[1], fid = 'teste-ead-' + chave, B = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/cart_nova/`; /* a foto com as regras que estão no ar */
      const t = (await (await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + K, { method: 'POST', headers: { 'content-type': 'application/json', referer: ORI }, body: JSON.stringify({ email: c.email, password: nova, returnSecureToken: true }) })).json()).idToken;
      const manda = async (id, n) => (await fetch(B + id, { method: 'PATCH', headers: { authorization: 'Bearer ' + t, 'content-type': 'application/json' }, body: JSON.stringify({ fields: { foto: { stringValue: 'data:image/jpeg;base64,' + 'A'.repeat(n) }, situacao: { stringValue: 'nova' }, em: { stringValue: new Date().toISOString() } } }) })).status; const le = async id => (await fetch(B + id, { headers: { authorization: 'Bearer ' + t } })).status;
      try { res.fotoGrandeDemaisNao = (await manda(fid, 210000)) === 403; res.fotoSobe = (await manda(fid, 194000)) === 200; res.fotoLeASua = (await le(fid)) === 200; res.fotoNaoTroca = (await manda(fid, 1000)) === 403; res.fotoDeOutroNao = (await manda(fid + 'x', 1000)) === 403 && (await le(fid + 'x')) === 403; }
      finally { await db.doc('cart_nova/' + fid).delete(); await db.doc('cart_nova/' + fid + 'x').delete(); } }
    const KEY = fs.readFileSync(TELA + '/firebase-config.js', 'utf8').match(/apiKey:\s*"([^"]+)"/)[1]; let k = 0, bloq = 0; for (; k < 40 && !bloq; k++) { const r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + KEY, { method: 'POST', headers: { 'content-type': 'application/json', referer: ORI }, body: JSON.stringify({ email: c.email, password: String(crypto.randomInt(1e10, 1e11 - 1)), returnSecureToken: true }) }); if (/TOO_MANY/.test(JSON.stringify(await r.json()))) bloq = k + 1; } console.log('Bloqueio do Firebase após tentativas erradas:', bloq || 'não veio em ' + k); res.bloqueia = bloq > 0; res.semErroJs = !erros.length; if (erros.length) console.log('ERROS JS', erros.join(' | '));
  } finally { await nav.close(); if (cpfTeste) await db.doc('login/' + cpfTeste).delete(); if (c) { await db.doc('login/' + chave).delete(); await db.doc('usuarios/' + c.uid).delete(); await auth.deleteUser(c.uid); res.apagou = !(await db.doc('login/' + chave).get()).exists && !(await db.doc('login/' + cpf).get()).exists && !(await db.doc('usuarios/' + c.uid).get()).exists; } }
  console.log('TELA', Object.entries(res).map(([k, v]) => k + '=' + v).join(' ')); process.exit(Object.keys(res).length === 20 && Object.values(res).every(Boolean) ? 0 : 1);
}

let ex = await achar(LISTA); if (!ex) { const o = await ler(ORIGEM); await gravarDrive(LISTA, { de: o.geradoEm, ids: o.ativos.filter(x => x.acesso === 'sem').map(x => x.id) }); ex = await achar(LISTA); }
const aprov = new Set((await ler(ex.id)).ids);
const foto = async () => { const [F, U, L] = await Promise.all([all('funcionarios'), all('usuarios'), all('login')]); return { F, U, L, at: F.filter(f => f.ativo !== false), com: new Set(U.filter(u => u.papel === 'funcionario' && u.ativo !== false).map(u => u.funcionarioId)) }; };
const resumo = x => ({ ativos: x.at.length, com: x.at.filter(f => x.com.has(f.id)).length, contas: x.U.filter(u => u.papel === 'funcionario').length, logins: x.L.length });
const A = await foto(), antes = resumo(A); const cont = {}, cpfs = {}; A.at.forEach(f => { const k = chaveDe(f.matricula), c = dig(f.cpf); if (k) cont[k] = (cont[k] || 0) + 1; if (c) cpfs[c] = (cpfs[c] || 0) + 1; }); const lg = new Set(A.L.map(x => x.id));
const alvo = A.at.filter(f => aprov.has(f.id) && !A.com.has(f.id)), pode = [], nao = [];
for (const f of alvo) { const k = chaveDe(f.matricula), m = []; if (!k) m.push('sem matrícula'); else if (cont[k] > 1) m.push('matrícula repetida'); if (k && lg.has(k)) m.push('a matrícula já é login de outra conta'); if (!dig(f.cpf)) m.push('sem CPF'); else if (!cpfOk(f.cpf)) m.push('CPF inválido no cadastro'); else if (cpfs[dig(f.cpf)] > 1) m.push('CPF repetido'); (m.length ? nao : pode).push({ f, k, m }); }
const motivos = {}; nao.forEach(x => x.m.forEach(q => { motivos[q] = (motivos[q] || 0) + 1; })); const foraDaLista = A.at.filter(f => !A.com.has(f.id) && !aprov.has(f.id)).length;
console.log(`LISTA APROVADA ${aprov.size} · ainda ativos e sem acesso ${alvo.length} · dá para criar ${pode.length} · não dá ${nao.length} ${JSON.stringify(motivos)} · sem acesso fora da lista ${foraDaLista}`); console.log('ANTES', JSON.stringify(antes));
const rel = { em: new Date().toISOString(), modo: MODO, naoDa: nao.map(x => ({ nome: str(x.f.nome), matricula: str(x.f.matricula), motivo: x.m.join('; ') })), criados: [], erros: [] };
if (MODO === 'gravar') {
  if (!['cpf', 'sorteada'].includes(ENTRADA)) { console.log('Falta ENTRADA (cpf ou sorteada).'); process.exit(1); }
  for (const x of pode) { try { await criar({ chave: x.k, nome: str(x.f.nome), funcionarioId: x.f.id, senha: ENTRADA === 'cpf' ? dig(x.f.cpf) : String(crypto.randomInt(1e10, 1e11 - 1)) }); rel.criados.push({ nome: str(x.f.nome), matricula: str(x.f.matricula) }); } catch (e) { rel.erros.push({ nome: str(x.f.nome), matricula: str(x.f.matricula), motivo: e.message }); } await new Promise(r => setTimeout(r, 120)); }
  const D = await foto(), depois = resumo(D); const intactas = A.U.filter(u => u.papel === 'funcionario').every(u => { const d = D.U.find(y => y.id === u.id); return d && d.email === u.email && d.ativo === u.ativo && d.login === u.login; });
  console.log('DEPOIS', JSON.stringify(depois)); console.log(`CRIADOS ${rel.criados.length} · erros ${rel.erros.length} · contas antigas intactas: ${intactas} · conta certa: ${depois.contas === antes.contas + rel.criados.length && depois.logins === antes.logins + rel.criados.length}`);
}
console.log('Relatório (nomes, sem CPF e sem senha):', await gravarDrive(`ead_lote_${MODO}.json`, rel));
