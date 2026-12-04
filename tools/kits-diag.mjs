// PREVINE · Diagnóstico: kits adicionais e EPIs de trabalho a quente (só nomes de catálogo). Só lê.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const kits = (await db.collection('kits').get()).docs.map(d => d.data());
console.log('KITS', JSON.stringify(kits.map(k => ({ n: k.nome, f: k.funcao, ad: k.adicional || '', e: (k.epis || []).length, fe: (k.ferramentas || []).length }))));
const kad = kits.find(k => k.adicional); if (kad) console.log('KIT_AD_EX', JSON.stringify({ nome: kad.nome, funcao: kad.funcao, adicional: kad.adicional, os: Object.keys(kad.os || {}), epis: kad.epis }));
const epis = (await db.collection('epis').get()).docs.map(d => ({ id: d.id, ...d.data() }));
console.log('EPIS_QUENTE', JSON.stringify(epis.filter(e => /solda|raspa|avental|perneira|mangote|facial|ocular|respirador|pff|balaclava|capuz|luva|manga|calcado|bota|botina|capacete|abafador|auricular/i.test(String(e.nome || ''))).map(e => ({ id: e.id, n: e.nome, ca: e.ca, est: e.estoque }))));
