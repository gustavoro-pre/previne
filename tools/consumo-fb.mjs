// PREVINE · Consumo do Firestore (leituras, gravações, exclusões por dia) pela API do Cloud Monitoring. Só contagens.
import { GoogleAuth } from 'google-auth-library';
const sa = JSON.parse(process.env.FIREBASE_SA); const proj = sa.project_id;
const auth = new GoogleAuth({ credentials: sa, scopes: ['https://www.googleapis.com/auth/monitoring.read'] });
const cli = await auth.getClient();
const fim = new Date(); const ini = new Date(fim.getTime() - 8 * 864e5);
const serie = async (metric, extra = '') => {
  const u = new URL(`https://monitoring.googleapis.com/v3/projects/${proj}/timeSeries`);
  u.searchParams.set('filter', `metric.type="${metric}"${extra}`);
  u.searchParams.set('interval.startTime', ini.toISOString()); u.searchParams.set('interval.endTime', fim.toISOString());
  u.searchParams.set('aggregation.alignmentPeriod', '3600s'); u.searchParams.set('aggregation.perSeriesAligner', 'ALIGN_SUM');
  u.searchParams.set('aggregation.crossSeriesReducer', 'REDUCE_SUM');
  const r = await cli.request({ url: u.toString() }); const d = {};
  for (const ts of r.data.timeSeries || []) for (const p of ts.points || []) {
    const t = new Date(new Date(p.interval.endTime).getTime() - 3 * 36e5 - 1); const k = t.toISOString().slice(0, 10); // dia em Brasília
    d[k] = (d[k] || 0) + Number(p.value.int64Value || p.value.doubleValue || 0); }
  return d;
};
const M = { leituras: 'firestore.googleapis.com/document/read_count', gravacoes: 'firestore.googleapis.com/document/write_count', exclusoes: 'firestore.googleapis.com/document/delete_count' };
const R = {};
for (const [k, m] of Object.entries(M)) { try { R[k] = await serie(m); } catch (e) { R[k] = { erro: String(e.response?.status || '') + ' ' + String(e.response?.data?.error?.message || e.message).slice(0, 160) }; } }
console.log('CONSUMO ' + JSON.stringify(R).replace(/[{}]/g, m => m === '{' ? '(' : ')'));
