// Só leitura: documentos que aguardam revisão/aprovação (sem dados pessoais).
import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) }); const db = admin.firestore();
const D = (await db.collection('docs').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const cont = {}; D.forEach(d => cont[d.status || '?'] = (cont[d.status || '?'] || 0) + 1); console.log('DOCS total', D.length, JSON.stringify(cont));
D.filter(d => ['rascunho', 'revisao', 'aprovacao'].includes(d.status) || d.pend).sort((a, b) => String(a.codigo).localeCompare(String(b.codigo)))
  .forEach(d => console.log('DOC|' + [d.codigo, d.titulo || d.nome, d.status, d.tipo || '', d.area || '', d.pend ? 'rev em aprovação ' + (d.pend.rev ?? '') : ''].join('|')));
for (const c of ['matriz_funcao', 'kits', 'os_modelos', 'trein_tipos']) { try { const s = await db.collection(c).get(); const st = {}; s.docs.forEach(x => { const v = x.data().status || (x.data().aprovado ? 'aprovado' : '-'); st[v] = (st[v] || 0) + 1; }); console.log('COL|' + c + '|' + s.size + '|' + JSON.stringify(st));
  if (c === 'matriz_funcao') s.docs.filter(x => x.data().status !== 'aprovada' && x.data().status !== 'aprovado').forEach(x => console.log('MAT|' + (x.data().funcao || x.id) + '|' + (x.data().status || ''))); } catch (e) { console.log('COL|' + c + '|erro'); } }
