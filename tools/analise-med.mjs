// PREVINE · Cruzamento medição (portalRDO) × roleta por mês e unidade. Grava o resumo em config/analise_med (lido no portal)
// e mostra no log só contagens de dias e horas (sem nomes nem valores; repositório público).
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
const DE = process.env.DE || '2025-11', ATE = process.env.ATE || '2026-11';
const ENV = /ENVIADO SAP|CONSOLIDADO/i, APR = /APROVADO/i, REP = /REPROVADO/i;
const meses = []; for (let d = new Date(DE + '-01T12:00:00Z'); d.toISOString().slice(0, 7) <= ATE; d.setUTCMonth(d.getUTCMonth() + 1)) meses.push(d.toISOString().slice(0, 7));
const res = {};
for (const mes of meses) {
  const q = await db.collection('med_mes').where('mes', '==', mes).get();
  for (const doc of q.docs) {
    const x = doc.data(); const dias = x.dias || {};
    // unidade da pessoa no mês: a da maioria dos dias de roleta (BM/RES); sem roleta: '?'
    const c = {}; Object.values(dias).forEach(d => { const l = (d.rol || {}).loc; if (l) c[l] = (c[l] || 0) + 1; });
    const base = Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0] || '?';
    for (const [dd, d] of Object.entries(dias)) {
      const r = d.rol, m = d.med; if (!r && !m) continue;
      const un = (r && r.loc) || base; const k = mes + '|' + un;
      const t = res[k] = res[k] || { mes, un, diasRoleta: 0, hRoleta: 0, diasMed: 0, hMed: 0, enviado: 0, aprovado: 0, pendente: 0, reprovado: 0, reprovadoSemOutro: 0, roletaSemLanc: 0, lancSemRoleta: 0, hFaltando: 0 };
      if (r && !r.so1) { t.diasRoleta++; t.hRoleta += +r.h || 0; }
      if (m) {
        t.diasMed++; t.hMed += +m.h || 0; const st = Object.keys(m.st || {}).join(' ');
        if (ENV.test(st)) t.enviado++; else if (APR.test(st)) t.aprovado++; else if (REP.test(st) && !(+m.h > 0)) t.reprovado++; else t.pendente++;
        if (REP.test(st)) t.reprovadoSemOutro += (+m.h > 0 ? 0 : 1);
        if (!r) t.lancSemRoleta++;
      }
      if (r && !r.so1 && (!m || !(+m.h > 0))) { t.roletaSemLanc++; t.hFaltando += +r.h || 0; }
    }
  }
}
const L = Object.values(res).sort((a, b) => a.mes.localeCompare(b.mes) || a.un.localeCompare(b.un));
L.forEach(t => ['hRoleta', 'hMed', 'hFaltando'].forEach(k => t[k] = Math.round(t[k])));
await db.doc('config/analise_med').set({ em: new Date().toISOString(), de: DE, ate: ATE, linhas: L });
console.log('mes | unidade | dias roleta | dias medidos | enviados SAP | aprovados | pendentes | reprovados | roleta sem lancamento | lancado sem roleta | h roleta | h medidas | h sem lancamento');
L.forEach(t => console.log([t.mes, t.un, t.diasRoleta, t.diasMed, t.enviado, t.aprovado, t.pendente, t.reprovado, t.roletaSemLanc, t.lancSemRoleta, t.hRoleta, t.hMed, t.hFaltando].join(' | ')));
