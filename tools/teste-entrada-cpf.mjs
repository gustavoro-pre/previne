// Teste da entrada da equipe por CPF, com pessoas inventadas, no emulador do Firebase (nada toca o banco de verdade).
// Roda em .github/workflows/teste-entrada-cpf.yml: firebase emulators:exec --only auth,firestore "node tools/teste-entrada-cpf.mjs"
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import admin from 'firebase-admin'; import { chromium } from 'playwright';
const RAIZ = path.resolve(new URL('..', import.meta.url).pathname), PROJ = process.env.GCLOUD_PROJECT || 'demo-x', CPF = '11144477735';
admin.initializeApp({ projectId: PROJ }); const db = admin.firestore(), au = admin.auth();
const TIPO = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/json' };
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(RAIZ, p);
  if (!f.startsWith(RAIZ) || !fs.existsSync(f) || p === '/sw.js') { r.writeHead(404); return r.end(); }
  let b = fs.readFileSync(f);
  if (p === '/fb.js') { b = b.toString().replace('const auth = getAuth(app);', "const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });")
    .replace("const a2 = getAuth(tmp); let u2;", "const a2 = getAuth(tmp); connectAuthEmulator(a2, 'http://127.0.0.1:9099', { disableWarnings: true }); let u2;")
    .replace('setPersistence(auth, browserLocalPersistence)', "connectFirestoreEmulator(fs, '127.0.0.1', 8085); setPersistence(auth, browserLocalPersistence)")
    .replace('import { getAuth,', 'import { connectAuthEmulator, getAuth,').replace('import { initializeFirestore,', 'import { connectFirestoreEmulator, initializeFirestore,')
    .replace('https://identitytoolkit.googleapis.com/v1/', 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/'); }
  if (p === '/termo.js') b = b.toString().replace(/LIGADO:\s*true/, 'LIGADO: false').replace(/LIGADO\s*=\s*true/, 'LIGADO = false'); // o convite do termo abriria por cima
  if (p === '/firebase-config.js') b = b.toString().replace(/projectId:\s*(['"]).*?\1/, `projectId: '${PROJ}'`).replace(/"projectId":\s*".*?"/, `"projectId": "${PROJ}"`);
  r.writeHead(200, { 'Content-Type': TIPO[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); r.end(b);
}).listen(8798);
const URLB = 'http://localhost:8798/'; let falhas = 0; setTimeout(() => { console.log('✗ passou de 150 s'); process.exit(1); }, 150000); process.on('unhandledRejection', e => { console.log('✗ parou:', String(e).slice(0, 400)); process.exit(1); });
const ok = (c, t, x) => { console.log((c ? '✓ ' : '✗ ') + t + (c || x === undefined ? '' : ' → ' + String(x).slice(0, 300))); if (!c) falhas++; };
const conta = async (email, senha, d) => { const u = await au.createUser({ email, password: senha }); await db.doc('usuarios/' + u.uid).set({ email, ativo: true, ...d }); return u.uid; };
await conta('chefe@exemplo.com', 'Chefe1234', { nome: 'Ana Chefe', papel: 'admin' }); await conta('gestao@exemplo.com', 'Gestao1234', { nome: 'Gil Gestor', papel: 'gestao' });
await db.doc('config/setup').set({ adminUid: 'x' }); await db.doc('funcionarios/f1').set({ nome: 'Beto Almox', funcao: 'ALMOXARIFE', ativo: true, cpf: CPF });
const ead = await conta(CPF + '@aluno.previne.app', CPF, { nome: 'Beto Almox', papel: 'funcionario', funcionarioId: 'f1', trocarSenha: true }); await db.doc('login/' + CPF).set({ email: CPF + '@aluno.previne.app', uid: ead, funcionarioId: 'f1' });
const foto = async () => JSON.stringify([(await db.doc('usuarios/' + ead).get()).data(), (await db.doc('login/' + CPF).get()).data()]); const eadAntes = await foto();
const nav = await chromium.launch(); const cx = () => nav.newContext({ viewport: { width: 400, height: 800 }, serviceWorkers: 'block' });
fs.mkdirSync('/tmp/telas', { recursive: true });
const abre = async (c, p = '') => { const pg = await c.newPage(); pg.on('pageerror', e => { console.log('   erro na página', p, String(e).slice(0, 200)); falhas++; }); pg.setDefaultTimeout(15000); await pg.goto(URLB + p); return pg; };
const entra = async (pg, q, s) => { await pg.waitForSelector('#g-email', { timeout: 20000 }); await pg.fill('#g-email', q); await pg.fill('#g-pass', s); await pg.click('#g-form button[type=submit]'); };
const espera = (pg, t, ms = 15000) => pg.waitForFunction(x => document.getElementById('gate') && !document.getElementById('gate').hidden && document.getElementById('gate').innerText.includes(x), t, { timeout: ms }).then(() => true, () => false);
const dentro = pg => pg.waitForFunction(() => document.getElementById('gate').hidden, null, { timeout: 20000 }).then(() => true, () => false);

const cA = await cx(), A = await abre(cA, '#g=ges'); await entra(A, 'chefe@exemplo.com', 'Chefe1234'); ok(await dentro(A), 'entrada por e-mail continua funcionando');
const cadastra = async (pg, nome, quem) => { await pg.waitForSelector('#pu-n', { state: 'visible', timeout: 15000 }); await pg.fill('#pu-n', nome); await pg.fill('#pu-e', quem); await pg.selectOption('#pu-p', 'almox'); await pg.click('#pu-add'); };
await cadastra(A, 'Beto Almox', '111.444.777-34'); await A.waitForTimeout(800); ok((await db.collection('usuarios').get()).size === 3, 'CPF com dígito errado não cadastra');
await cadastra(A, 'Beto Almox', '111.444.777-35'); await A.waitForSelector('#pu-provs', { timeout: 15000 }); const S1 = await A.innerText('#pu-provs'); ok(/^\d{8}$/.test(S1), 'mostra a senha provisória de 8 números');
const cabe = (pg, sel) => pg.evaluate(q => { const r = document.querySelector(q).getBoundingClientRect(); return r.width > 40 && r.left >= 0 && r.right <= innerWidth + 1; }, sel); ok(await cabe(A, '#pu-provs') && await cabe(A, '#pu-provx'), 'a senha e o botão Fechar cabem na tela do celular');
await A.locator('#p-users').screenshot({ path: '/tmp/telas/1-cadastro.png' });
const eq = async () => (await db.collection('usuarios').where('papel', '==', 'almox').get()).docs.map(d => ({ uid: d.id, ...d.data() })); let E = await eq();
ok(E.length === 1 && E[0].ativo === true && Object.values(E[0].modulos).every(x => x === 'nenhum') && !E[0].verSalarios && !E[0].verRanking, 'conta com perfil Almoxarifado e os outros módulos fechados'); ok(!JSON.stringify(E).includes(S1), 'a senha não fica gravada no banco');
ok(await foto() === eadAntes, 'conta do Portal do Aluno igual');
await A.click('#pu-provx'); await A.waitForTimeout(300); ok(!(await A.locator('#pu-provs').count()), 'a senha some ao fechar'); ok((await A.innerText('#p-ubody')).includes('***.444.777-**'), 'a lista mostra o CPF escondido');
await cadastra(A, 'Beto Almox', CPF); await A.waitForTimeout(1500); ok((await eq()).length === 1, 'o mesmo CPF não cadastra duas vezes');

const cB = await cx(), B = await abre(cB); await entra(B, CPF, '11144'); ok(await espera(B, 'CPF ou senha incorretos'), 'os 5 primeiros números do CPF não entram na tela da equipe');
await entra(B, '529.982.247-25', S1); ok(await espera(B, 'CPF ou senha incorretos'), 'CPF sem acesso dá a mesma mensagem'); await B.fill('#g-email', CPF); await B.click('#g-forgot'); ok(await espera(B, 'pede uma senha nova ao administrador'), 'esqueci a senha com CPF explica a quem pedir'); await B.screenshot({ path: '/tmp/telas/2-entrada.png' });
await entra(B, '111.444.777-35', S1); ok(await espera(B, 'Crie a sua senha'), 'primeiro acesso pede a senha nova'); await B.screenshot({ path: '/tmp/telas/3-senha.png' }); ok(await cabe(B, '#g-n1') && await cabe(B, '#g-form button'), 'a tela da senha nova cabe no celular');
await B.reload(); ok(await espera(B, 'Crie a sua senha'), 'recarregar a página não pula a troca'); const F0 = await abre(cB, 'ferramentas/'); ok(await espera(F0, 'Crie a sua senha'), 'abrir o módulo direto também não pula'); await F0.close();
await B.fill('#g-n1', '12345678'); await B.fill('#g-n2', '12345678'); await B.click('#g-form button[type=submit]'); ok(await espera(B, 'com letra e número'), 'senha só de números é recusada');
await B.fill('#g-n1', 'Almox2027'); await B.fill('#g-n2', 'Almox2027'); await B.click('#g-form button[type=submit]'); await B.waitForTimeout(2500); const d1 = await dentro(B); ok(d1, 'entra depois de criar a senha'); if (!d1) { const t = (await au.listUsers()).users.filter(x => /acesso/.test(x.email)).map(x => x.toJSON()); console.log('   tela:', (await B.innerText('#gate')).replace(/\n/g, ' / ').slice(0, 300), JSON.stringify(t).slice(0, 500)); process.exit(1); }
await B.waitForFunction(() => document.querySelectorAll('#p-mods .mod').length, null, { timeout: 15000 }).catch(() => {}); console.log('   áreas:', (await B.$$eval('#p-mods .mod h3', h => h.map(x => x.innerText))).join(' | '));
await B.goto(URLB + '#g=sst'); await B.reload(); await dentro(B); await B.waitForTimeout(1000); console.log('   dentro de Segurança:', (await B.$$eval('#p-mods .mod h3', h => h.map(x => x.innerText))).join(' | ')); await B.screenshot({ path: '/tmp/telas/4-portal.png' });
ok(!(await B.locator('#p-users').isVisible()), 'não vê o cadastro de usuários');
const M = await abre(cB, 'ferramentas/'); ok(await dentro(M), 'abre Ferramentas & EPI'); await M.waitForTimeout(1500); console.log('   abas:', (await M.$$eval('.tabs button', b => b.filter(x => !x.hidden).map(x => x.innerText.trim()))).join(' | '), '· cadastros:', (await M.$$eval('#c-seg button', b => b.filter(x => !x.hidden).map(x => x.innerText.trim()))).join(' | ')); await M.screenshot({ path: '/tmp/telas/5-epi.png' });
for (const m of ['treinamentos/', 'indicadores/', 'alocacao/', 'admissao/', 'documentos/', 'propostas/', 'pasta/']) { const p = await abre(cB, m); ok(await espera(p, 'Sem acesso a este módulo'), 'fechado: ' + m); await p.close(); }
await M.close();
const cC = await cx(), C = await abre(cC); await entra(C, CPF, S1); ok(await espera(C, 'CPF ou senha incorretos'), 'a senha provisória não vale mais'); await entra(C, CPF, 'Almox2027'); ok(await dentro(C), 'em outro aparelho entra direto com a senha dele');
await A.waitForTimeout(500); const bt = A.locator('[data-pnova]'); await bt.click(); await bt.click(); await A.waitForSelector('#pu-provs', { timeout: 15000 }); const S2 = await A.innerText('#pu-provs'); E = await eq(); const nova = E.find(x => x.ativo); ok(E.length === 2 && nova && nova.papel === 'almox' && !nova.trocadaPor && E.find(x => !x.ativo).trocadaPor === nova.uid, 'gerar senha nova mantém o acesso e desativa a conta antiga');
await A.waitForTimeout(500); ok((await A.locator('.urow').count()) === 3, 'a conta trocada não aparece na lista'); await C.reload(); ok(await espera(C, 'Acesso não liberado', 20000), 'quem estava com a senha antiga não entra mais');
const cD = await cx(), D = await abre(cD); await entra(D, CPF, S2); ok(await espera(D, 'Crie a sua senha'), 'a senha nova pede troca de novo');
const cG = await cx(), G = await abre(cG, '#g=ges'); await entra(G, 'gestao@exemplo.com', 'Gestao1234'); await dentro(G); await cadastra(G, 'Caio Teste', '529.982.247-25'); ok(await G.waitForSelector('#pu-provs', { timeout: 15000 }).then(() => true, () => false), 'quem é da Gestão também cadastra por CPF');
ok(await foto() === eadAntes, 'conta do Portal do Aluno igual no fim');
await nav.close(); srv.close(); console.log(falhas ? falhas + ' falha(s)' : 'Tudo certo.'); process.exit(falhas ? 1 : 0);
