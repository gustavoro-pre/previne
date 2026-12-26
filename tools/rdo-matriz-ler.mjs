// Só leitura: copia rdo_matriz/{MES} para a pasta restrita do Drive (rdo-matriz-copia-*.json), para conferir a matriz
// contra o portal. Não grava nada no Firestore. O log mostra só contagens (repositório público).
import admin from 'firebase-admin';
import { salvarRestrito } from './rdo-comum.mjs';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const MES = process.env.MES || new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 7);
const snap = await admin.firestore().doc('rdo_matriz/' + MES).get();
if (!snap.exists) { console.log('Sem matriz de ' + MES); process.exit(0); }
const M = snap.data();
await salvarRestrito(`rdo-matriz-copia-${MES}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`, JSON.stringify(M));
console.log(`Matriz ${MES}: ${(M.pessoas || []).length} linhas copiadas para a pasta restrita (só leitura)`);
