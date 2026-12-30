// PREVINE · Prepara a tela "Seu e-mail e seu celular" do Portal do Aluno com o que a empresa já tinha (admissão e formulário antigo). A pessoa confere e confirma; só então vai para o cadastro.
// Grava só em entrada_info/{funcionário}: não mexe no cadastro do funcionário e não envia nada. MODO=gravar grava; qualquer outra coisa só conta. Repositório público: o log só mostra contagens.
// DISPENSAR=sim guarda também a data do termo assinado na contratação: quem tem não é chamado a assinar a versão 1 do termo novo.
import admin from 'firebase-admin'; import { google } from 'googleapis';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] }) });
const GRAVAR = process.env.MODO === 'gravar', DISP = process.env.DISPENSAR === 'sim', PASTA = '1kX1RJ0zfZ9eMand9YHng4D4NbqqPATh5';
/* o relatório de contato-conta.mjs (rodado logo antes) já traz, por pessoa, o que há em cada fonte */
const f = (await drive.files.list({ q: `'${PASTA}' in parents and name='contato_termo.json' and trashed=false`, fields: 'files(id)', supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'allDrives' })).data.files[0]; if (!f) { console.log('Rode contato-conta.mjs antes.'); process.exit(1); }
const R = (await drive.files.get({ fileId: f.id, alt: 'media', supportsAllDrives: true })).data; if (Date.now() - Date.parse(R.geradoEm) > 2 * 864e5) { console.log('Relatório com mais de 2 dias: rode contato-conta.mjs de novo.'); process.exit(1); }
const L = R.ativos.map(x => ({ id: x.id, d: Object.fromEntries(Object.entries({ email: x.emailOk ? '' : (x.emailAdm || x.emailForm || '').toLowerCase(), telefone: x.telOk ? '' : x.telAdm || x.telForm || '', termoEm: DISP ? x.lgpdAdmissao : '' }).filter(([, v]) => v)) })).filter(x => Object.keys(x.d).length);
const n = k => L.filter(x => x.d[k]).length; console.log(`${GRAVAR ? 'GRAVAR' : 'SÓ CONTA'}: ${L.length} pessoas · e-mail ${n('email')} · celular ${n('telefone')} · termo da contratação ${n('termoEm')}`);
if (GRAVAR) { for (let i = 0; i < L.length; i += 400) { const b = db.batch(); L.slice(i, i + 400).forEach(x => b.set(db.doc('entrada_info/' + x.id), Object.assign({ em: new Date().toISOString() }, x.d))); await b.commit(); } console.log('gravados', (await db.collection('entrada_info').count().get()).data().count); }
