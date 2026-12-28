// PREVINE · Marca de reparo no cadastro (campos reparo e efetivadoEm), com a lista aprovada que está na pasta restrita do Drive.
// MODO=teste só confere; gravar guarda o estado anterior no Drive, grava só esses campos e relê; voltar desfaz. O log público só mostra contagens.
import admin from 'firebase-admin'; import { google } from 'googleapis'; import { Readable } from 'stream';
const MODO = process.env.MODO || 'teste', LISTA = process.env.LISTA, sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
const PASTA = '1kX1RJ0zfZ9eMand9YHng4D4NbqqPATh5', FV = admin.firestore.FieldValue, str = v => v == null ? '' : String(v);
const L = JSON.parse(Buffer.from((await drive.files.get({ fileId: LISTA, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' })).data).toString());
const alvo = MODO === 'voltar' ? L.map(x => ({ p: x.p, reparo: x.antes.reparo, efetivadoEm: x.antes.efetivadoEm }))
  : L.flatMap(m => [m.func && { p: 'funcionarios/' + m.func, reparo: m.reparo, efetivadoEm: m.efetivadoEm }, m.folha && { p: 'folha/' + m.folha, reparo: m.reparo, efetivadoEm: m.efetivadoEm }].filter(Boolean));
if (new Set(alvo.map(a => a.p)).size !== alvo.length) throw new Error('registro repetido na lista');
const snaps = await db.getAll(...alvo.map(a => db.doc(a.p))); const prob = { sumiu: 0, jaMarcado: 0, naoDemitido: 0, dataRuim: 0 };
snaps.forEach((s, i) => { const d = s.data() || {}, a = alvo[i]; if (!s.exists) { prob.sumiu++; return; } if (MODO === 'voltar') return;
  if (str(d.reparo) && (d.reparo !== a.reparo || str(d.efetivadoEm) !== a.efetivadoEm)) prob.jaMarcado++; if (a.p.startsWith('folha/') && !/demit|rescis|deslig/i.test(str(d.situacao))) prob.naoDemitido++;
  if (!/^(\d{4}-\d{2}-\d{2})?$/.test(str(a.efetivadoEm)) || !str(a.reparo)) prob.dataRuim++; });
console.log(`modo ${MODO} · pessoas ${L.length} · registros ${alvo.length} (cadastro ${alvo.filter(a => a.p.startsWith('func')).length}, folha ${alvo.filter(a => a.p.startsWith('folha')).length}) · com efetivação ${alvo.filter(a => a.efetivadoEm).length} · problemas ${JSON.stringify(prob)}`);
if (Object.values(prob).some(Boolean)) { console.log('nada gravado'); process.exit(1); }
if (MODO === 'teste') process.exit(0);
if (MODO === 'gravar') { const antes = snaps.map((s, i) => { const d = s.data(); return { p: alvo[i].p, antes: { reparo: d.reparo ?? null, efetivadoEm: d.efetivadoEm ?? null } }; });
  const r = await drive.files.create({ requestBody: { name: `turnover_marcas_antes_${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`, parents: [PASTA] }, media: { mimeType: 'application/json', body: Readable.from(Buffer.from(JSON.stringify(antes))) }, fields: 'id', supportsAllDrives: true }); console.log('estado anterior guardado: ' + r.data.id); }
const b = db.batch(); alvo.forEach((a, i) => b.update(db.doc(a.p), { reparo: a.reparo ?? FV.delete(), efetivadoEm: a.efetivadoEm ?? FV.delete(), _upd: FV.serverTimestamp() }, { lastUpdateTime: snaps[i].updateTime })); await b.commit();
const dep = await db.getAll(...alvo.map(a => db.doc(a.p))); let ok = 0, outros = 0; const sem = o => { const { reparo, efetivadoEm, _upd, ...r } = o; return JSON.stringify(Object.fromEntries(Object.entries(r).sort(([x], [y]) => x < y ? -1 : 1))); };
dep.forEach((s, i) => { const d = s.data(), a = alvo[i]; if ((d.reparo ?? null) === (a.reparo ?? null) && (d.efetivadoEm ?? null) === (a.efetivadoEm ?? null)) ok++; if (sem(d) !== sem(snaps[i].data())) outros++; });
console.log(`gravados e relidos ${ok} de ${alvo.length} · com outro campo diferente ${outros}`); if (ok !== alvo.length || outros) process.exit(1);
