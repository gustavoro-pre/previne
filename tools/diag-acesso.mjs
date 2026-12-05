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
