// Diagnóstico (só leitura): convite ao portal de Josilaine e Jaiane (Firebase Auth). O log é público: só domínio do e-mail e situação.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const us = (await db.collection('usuarios').get()).docs.filter(d => /josilaine|josi|jaiane/.test(norm(d.data().nome)));
for (const d of us) { const u = d.data(); const em = String(u.email || ''); let a = null; try { a = await admin.auth().getUserByEmail(em.trim()); } catch (e) { a = { erro: e.code }; }
  console.log('USUARIO', (u.nome || '').split(' ')[0], '| ativo:', u.ativo, '| papel:', u.papel, '| domínio:', em.split('@')[1], '| espaços/maiúsculas:', em !== em.trim() || em !== em.toLowerCase(), '| auth:', a.erro || ('existe, criado ' + a.metadata.creationTime + ', último login ' + (a.metadata.lastSignInTime || 'nunca') + ', desativado=' + a.disabled)); }
const todos = (await db.collection('usuarios').get()).docs.map(d => String(d.data().email || '').split('@')[1]); const c = {}; todos.forEach(x => c[x] = (c[x] || 0) + 1); console.log('DOMÍNIOS dos usuários:', JSON.stringify(c));
