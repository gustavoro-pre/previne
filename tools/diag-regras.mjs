// Confere se as regras publicadas no Firebase são iguais ao firestore.rules deste branch e conta usuários por perfil.
// SÓ LEITURA no Firestore e nas regras. O resultado vai para a pasta _RESULTADOS do Drive compartilhado (3 contas têm acesso);
// o log (público) só diz que terminou.
import admin from 'firebase-admin'; import { google } from 'googleapis'; import fs from 'node:fs';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); if (!sa.project_id) { console.log('Sem FIREBASE_SA.'); process.exit(0); }
const cred = admin.credential.cert(sa); admin.initializeApp({ credential: cred }); const db = admin.firestore();
const tok = (await cred.getAccessToken()).access_token; const R = 'https://firebaserules.googleapis.com/v1/';
const get = async u => { const r = await fetch(R + u, { headers: { Authorization: 'Bearer ' + tok } }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
const res = { em: new Date().toISOString() };
try {
  const rel = await get('projects/' + sa.project_id + '/releases/cloud.firestore'); const rs = await get(rel.rulesetName);
  const pub = rs.source.files[0].content.replace(/\r/g, ''), aqui = fs.readFileSync('../firestore.rules', 'utf8').replace(/\r/g, '');
  const L = t => new Set(t.split('\n').map(x => x.trim()).filter(x => x && !x.startsWith('//'))); const a = L(pub), b = L(aqui);
  res.regras = { publicadasEm: rel.updateTime, iguais: pub.trim() === aqui.trim(), soNoAr: [...a].filter(x => !b.has(x)), soNoRepo: [...b].filter(x => !a.has(x)) };
} catch (e) { res.regras = { erro: String(e.message) }; }
const us = (await db.collection('usuarios').get()).docs.map(d => d.data()).filter(u => u.ativo !== false && u.papel !== 'funcionario');
res.equipe = us.map(u => ({ nome: u.nome, papel: u.papel, modulos: u.modulos || {}, verSalarios: u.verSalarios === true }));
const ids = async c => (await db.collection(c).listDocuments()).map(r => r.id);
const ca = await ids('cache'); res.cacheNomes = [...new Set(ca.map(x => x.replace(/_\d+$/, '').replace(/_[A-Za-z0-9-]{20,}$/, '_<id>')))].sort();
const lg = await ids('login'); res.login = { total: lg.length, onzeDigitos: lg.filter(x => /^\d{11}$/.test(x)).length };
const n = async (c) => (await db.collection(c).count().get()).data().count;
for (const c of ['arquivos', 'trein_ext', 'treinamentos', 'docs', 'docfiles', 'admissoes', 'rh_docs', 'contracheques', 'apagados', 'acessos', 'contab_mail', 'padroes', 'advertencias']) { try { res[c] = await n(c); } catch (e) { res[c] = 'erro'; } }
try { const c = {}; (await db.collection('arquivos').select('ref', 'por', 'tam').get()).forEach(d => { const r = String(d.data().ref || '(vazio)').split('/')[0]; const o = c[r] = c[r] || { n: 0, mb: 0 }; o.n++; o.mb += (d.data().tam || 0) / 1048576; }); res.arquivosPorOrigem = c; } catch (e) { }
try { const c = {}; (await db.collection('rh_docs').get()).forEach(d => Object.keys(d.data().tipos || {}).forEach(k => { c[k] = (c[k] || 0) + 1; })); res.rhDocsTipos = c; } catch (e) { }
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
await drive.files.create({ requestBody: { name: '_diag_acessos_portal_' + res.em.slice(0, 16).replace(':', 'h') + '.json', parents: [process.env.PASTA] }, media: { mimeType: 'application/json', body: JSON.stringify(res, null, 1) }, fields: 'id', supportsAllDrives: true });
console.log('Conferência gravada no Drive restrito.');
