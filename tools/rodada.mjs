// PREVINE · Registro de cada rodada dos robôs (para o resumo diário das 6h). Roda no fim de cada workflow (if: always()).
// Grava config/rodadas.<ROBO> = { em, status (ok | falhou | cancelado), run, evento, cont } — só contagens, nunca nomes ou valores.
// STATUS: resultado do job (success/failure/cancelled) ou JSON de needs (toJSON(needs)) quando há vários jobs.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const ROBO = (process.env.ROBO || '').replace(/[^\w-]/g, ''); if (!ROBO) process.exit(0);
let st = String(process.env.STATUS || '').trim(); let jobs = null;
try { const n = JSON.parse(st); if (n && typeof n === 'object') { jobs = Object.fromEntries(Object.entries(n).map(([k, v]) => [k, v.result])); const rs = Object.values(jobs);
  st = rs.includes('failure') ? 'failure' : rs.includes('cancelled') ? 'cancelled' : 'success'; } } catch {}
const status = st === 'success' ? 'ok' : st === 'cancelled' ? 'cancelado' : 'falhou';
const ler = async p => ((await db.doc(p).get()).data() || null);
const cont = {};
try {
  if (ROBO === 'roleta-drive') { const x = await ler('config/roleta_imp'); Object.assign(cont, x?.cont || {}); cont.ultimaLeitura = x?.ultima || null; }
  if (ROBO === 'medicao-drive') { const x = await ler('config/medicao_imp'); Object.assign(cont, x?.cont || {}); cont.ultimaLeitura = x?.ultima || null; delete cont.meses; }
  if (ROBO === 'ca-concil') { const x = await ler('config/concil_ultima'); cont.decidir = x?.decidir ?? null; cont.rodada = x?.rodada || null; }
  if (ROBO === 'ca-contaia') { const x = await ler('config_priv/contaia_estado') || {};
    cont.anexados = Object.keys(x.feitos || x.anexados || {}).length; cont.falhasSeguidas = x.falhasSeguidas ?? x.falhas ?? null; cont.svFeitos = Object.keys(x.svFeitos || {}).length; cont.svCriados = Object.keys(x.svCriados || {}).length; }
  if (ROBO === 'rdo-diario') { const x = await ler('config/rdo_auto'); cont.lancados = x?.diario?.lancados ?? null; cont.pendenciasNovas = x?.diario?.pendenciasNovas ?? null; }
  if (ROBO === 'rdo-auto') { const x = await ler('config/rdo_auto'); cont.ultima = x?.ultima || null; }
} catch (e) { cont.erroLeitura = String(e.message || e).slice(0, 80); }
await db.doc('config/rodadas').set({ [ROBO]: { em: new Date().toISOString(), status, jobs, run: process.env.RUN || '', evento: process.env.EVENTO || '', cont } }, { merge: true });
console.log(`[rodada] ${ROBO} · ${status}`);
