// PREVINE · Diagnóstico: EPIs impressos nos documentos das admissões de eletricista (só contagens e nomes de EPI).
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
const ads = (await db.collection('admissoes').get()).docs.filter(d => /ELETRIC/.test(norm(d.data().funcao)));
console.log('admissões de eletricista:', ads.length);
const cont = {};
for (const d of ads) { const a = d.data(); const o = (a.assinar || {}).osepi; const k = 'status ' + a.status + ' | epis no PDF: ' + (o ? o.epis : 'sem osepi') + ' | modelo: ' + (o ? !!o.modelo : '-') + ' | gerado ' + (o && o.em ? String(o.em).slice(0, 10) : '-'); cont[k] = (cont[k] || 0) + 1; }
console.log(JSON.stringify(cont, null, 1));
const sep = (await db.collection('epi_separacao').get()).docs.filter(d => ads.some(x => x.id === d.id));
const nomes = {}; sep.forEach(d => (d.data().itens || d.data().epis || []).forEach(i => { const n = i.nome || i.epiNome || i.epi; nomes[n] = (nomes[n] || 0) + 1; })); console.log('separação (itens):', JSON.stringify(nomes));
