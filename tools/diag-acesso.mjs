// PREVINE · Diagnóstico de acesso (só booleanos no log): perfil do e-mail do Gustavo e regras publicadas.
import admin from 'firebase-admin';
import fs from 'fs';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const EMAIL = 'gustavo.rogel@previneeletrica.com.br';
try { const u = await admin.auth().getUserByEmail(EMAIL); const d = await db.doc('usuarios/' + u.uid).get(); console.log('Auth: existe · desativado:', u.disabled, '· perfil em usuarios:', d.exists, d.exists ? '· papel ' + d.data().papel + ' · ativo ' + d.data().ativo : ''); } catch (e) { console.log('Auth: não achou o e-mail', e.code || e.message); }
const us = (await db.collection('usuarios').get()).docs.map(d => d.data()); console.log('perfis:', us.length, '· ativos:', us.filter(x => x.ativo === true).length, '· admins ativos:', us.filter(x => x.papel === 'admin' && x.ativo === true).length, '· e-mails com previneeletrica.com.br:', us.filter(x => /@previneeletrica\.com\.br$/i.test(x.email || '')).length);
try { const rs = await admin.securityRules().getFirestoreRuleset(); const src = rs.source[0].content; const local = fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'); console.log('Regras publicadas · tamanho', src.length, '· local', local.length, '· tem vagas:', src.includes('match /vagas/'), '· tem vagas_sal:', src.includes('vagas_sal'), '· igual ao repo:', src.trim() === local.trim(), '· criado em', rs.createTime); } catch (e) { console.log('Regras: sem permissão para ler', e.code || String(e.message).slice(0, 120)); }

const todos = []; let tk; do { const r = await admin.auth().listUsers(1000, tk); todos.push(...r.users); tk = r.pageToken; } while (tk);
const gus = todos.filter(x => /gustavo/i.test(x.email || ''));
for (const x of gus) { const d = await db.doc('usuarios/' + x.uid).get(); console.log('Auth gustavo:', (x.email || '').replace(/^(.{3}).*@/, '$1***@'), '· provedores', x.providerData.map(p => p.providerId).join(','), '· desativado', x.disabled, '· perfil', d.exists, d.exists ? 'papel ' + d.data().papel + ' ativo ' + d.data().ativo + ' email ' + String(d.data().email).replace(/^(.{3}).*@/, '$1***@') : '', '· criado', x.metadata.creationTime, '· último login', x.metadata.lastSignInTime); }
const sem = todos.filter(x => !us.some(u => (u.email || '').toLowerCase() === (x.email || '').toLowerCase())); console.log('contas Auth sem perfil (por e-mail):', sem.length, 'de', todos.length);
