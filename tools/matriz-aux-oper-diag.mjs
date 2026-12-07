// Diagnóstico 3 (só leitura): quais funções (TST, auxiliar de segurança, operador de produção) já estão como obrigatórias em cada tipo de treinamento.
import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore(); const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const T = (await db.collection('trein_tipos').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const re = /tec.*seg|seguran|operador|aux.*prod|auxiliar/;
for (const t of T.filter(t => (t.obrig || []).length)) console.log('OBRIG', t.nome || t.norma, '|', (t.obrig || []).filter(o => re.test(norm(o))).join(' ; ') || '—');
