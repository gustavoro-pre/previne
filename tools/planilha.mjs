// Abre uma planilha num processo à parte, com prazo. O ExcelJS trava em arquivo com formato aplicado na folha inteira (mais de 1 milhão de linhas vazias),
// e um prazo comum não interrompe conta que não para: aqui o processo é encerrado. Devolve { worksheets: [{ name, eachRow }] }, o que o leitor de boletins usa.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
if (!isMainThread && workerData && workerData.planilha) {
  const { default: ExcelJS } = await import('exceljs'); const wb = new ExcelJS.Workbook(); await wb.xlsx.load(Buffer.from(workerData.planilha));
  const abas = []; for (const ws of workerData.soPrimeira ? wb.worksheets.slice(0, 1) : wb.worksheets) { const L = []; let fim = 0;
    // linhas com conteúdo, no lugar delas; as vazias do meio continuam, as do fim não
    ws.eachRow({ includeEmpty: false }, (row, n) => { if (n <= workerData.max) { L.push([n, row.values.slice(1).map(v => v === undefined ? null : v)]); fim = n; } }); abas.push({ name: ws.name, L, fim }); }
  parentPort.postMessage(JSON.parse(JSON.stringify(abas, function (k, v) { return this[k] instanceof Date ? { __d: this[k].getTime() } : v; })));
}
const volta = v => v && typeof v === 'object' ? ('__d' in v ? new Date(v.__d) : Array.isArray(v) ? v.map(volta) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, volta(x)]))) : v;
export function abrirPlanilha(buf, { ms = 45000, max = 20000, soPrimeira = false } = {}) {
  return new Promise((ok, no) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { planilha: new Uint8Array(buf), max, soPrimeira }, resourceLimits: { maxOldGenerationSizeMb: 2048 } });
    const t = setTimeout(() => { w.terminate(); no(Object.assign(new Error('tempo'), { travou: true })); }, ms); const fim = f => x => { clearTimeout(t); w.terminate(); f(x); };
    w.once('error', fim(no)); w.once('message', fim(abas => ok({ worksheets: abas.map(a => ({ name: a.name, eachRow(o, cb) {
      const M = new Map(a.L); for (let n = 1; n <= a.fim; n++) { const v = M.get(n); if (!v && !o.includeEmpty) continue; cb({ values: [undefined].concat((v || []).map(volta)) }, n); } } })) })));
  });
}
