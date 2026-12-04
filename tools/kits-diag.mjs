// PREVINE · Diagnóstico de kits: catálogo de EPIs e cabeçalho (sem texto longo) dos kits de OS. Só lê.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const epis = (await db.collection('epis').get()).docs.map(d => ({ id: d.id, ...d.data() }));
console.log('EPIS', epis.length);
epis.sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt')).forEach(p => console.log('EPI', JSON.stringify({ id: p.id, nome: p.nome, ca: p.ca || '', vida: p.vidaUtilDias || '', cat: p.categoria || p.tipo || '' })));
const kits = (await db.collection('kits').get()).docs.map(d => ({ id: d.id, ...d.data() }));
kits.forEach(k => { const os = k.os || {}; const cab = {}; ['ghe', 'setor', 'local', 'base', 'codigo', 'revisao', 'assinante', 'assinanteCargo'].forEach(c => cab[c] = os[c] || ''); cab.exames = String(os.exames || '').slice(0, 160); cab.treinamentos = String(os.treinamentos || '').slice(0, 200);
  console.log('KITOS', JSON.stringify({ nome: k.nome, cab, epis: (k.epis || []).map(x => [x.epiId, x.qtd]) })); });
