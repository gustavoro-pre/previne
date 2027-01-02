// PREVINE · Relógio das atualizações. Desde 23/12/2026 a agenda do GitHub só dispara cada rotina umas 3 vezes por dia, com horas de atraso.
// Este passo olha quando cada rotina de LEITURA rodou pela última vez e dispara as que já passaram da hora. Pode ser chamado quantas vezes for: nunca repete antes do intervalo.
// De propósito, NÃO dispara o que envia e-mail, lança no Portal RDO ou lança no Conta Azul: essas seguem só com a agenda delas.
const R = process.env.GITHUB_REPOSITORY, H = { Authorization: 'Bearer ' + process.env.GH_TOKEN, Accept: 'application/vnd.github+json' };
const api = (p, o = {}) => fetch('https://api.github.com/repos/' + R + p, Object.assign({ headers: H }, o));
/* min: intervalo mínimo entre rodadas; de/ate: horas de Brasília; dias: 1 = segunda … 7 = domingo; diaria: uma vez por dia depois da hora "de" */
export const ROTINAS = [
  { w: 'push.yml', min: 12, de: 6, ate: 22 },                       // avisos no celular
  { w: 'fin-rotina.yml', min: 50, de: 6, ate: 22 },                 // contas a pagar (só leitura no Conta Azul)
  { w: 'roleta-drive.yml', min: 50, de: 5, ate: 23 },               // roleta nova no Drive
  { w: 'medicao-drive.yml', min: 50, de: 5, ate: 23 },              // relatório novo do Portal RDO no Drive
  { w: 'bm-drive.yml', min: 230, de: 6, ate: 20 },                  // boletins de medição no Drive
  { w: 'padroes.yml', min: 12, de: 5, ate: 23 },                    // padrão enviado → máscara da Previne e fila de aprovação
  { w: 'cache.yml', diaria: 1, de: 5 },                             // foto do dia (economia de leituras)
  { w: 'caepi.yml', diaria: 1, de: 6 }                              // validade dos CAs
];
export function deve(r, ult, agora = Date.now()) {
  const b = new Date(agora - 3 * 36e5), h = b.getUTCHours(); if (h < r.de || (r.ate && h > r.ate)) return false;
  if (r.dias && !r.dias.includes(b.getUTCDay() || 7)) return false; if (!ult) return true; const u = Date.parse(ult);
  if (r.diaria) { const c = Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate(), r.de + 3); return u < c; }
  return agora - u >= r.min * 6e4;
}
if (process.argv[1] && process.argv[1].endsWith('relogio.mjs')) {
  let falhas = 0; const foram = [], t0 = Date.now();
  for (const r of ROTINAS) { try {
    const q = await api(`/actions/workflows/${r.w}/runs?branch=main&per_page=1`); if (!q.ok) throw new Error('ler ' + q.status);
    const x = ((await q.json()).workflow_runs || [])[0]; if (x && x.status !== 'completed') { console.log('[r]', r.w, 'em andamento'); continue; }
    if (!deve(r, x && x.created_at)) { console.log('[r]', r.w, 'em dia'); continue; }
    if (process.env.ENSAIO === '1') { console.log('[r]', r.w, 'dispararia'); continue; }
    const d = await api(`/actions/workflows/${r.w}/dispatches`, { method: 'POST', body: JSON.stringify({ ref: 'main' }) }); if (!d.ok) throw new Error('disparar ' + d.status); foram.push(r.w); console.log('[r]', r.w, 'disparada');
  } catch (e) { falhas++; console.log('[r]', r.w, 'falhou:', String(e.message).slice(0, 60)); } }
  // espera as rápidas terminarem (até 4 min), para as datas gravadas em seguida já contarem com elas
  const espera = new Set(foram.filter(w => w !== 'bm-drive.yml')); if (espera.size) await new Promise(r => setTimeout(r, 15000));
  while (espera.size && Date.now() - t0 < 24e4) { for (const w of [...espera]) { try { const x = ((await (await api(`/actions/workflows/${w}/runs?branch=main&per_page=1`)).json()).workflow_runs || [])[0]; if (x && Date.parse(x.created_at) > t0 - 6e4 && x.status === 'completed') { espera.delete(w); console.log('[r]', w, 'terminou:', x.conclusion); } } catch (e) {} } if (espera.size) await new Promise(r => setTimeout(r, 10000)); }
  if (falhas === ROTINAS.length) process.exit(1);
}
