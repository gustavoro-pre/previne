// Junta num arquivo só os resultados restritos cujo nome começa com PREFIXO (só lê e grava na pasta restrita). Log: só contagens.
import { listarRestritos, lerRestrito, salvarRestrito } from './rdo-comum.mjs';
const PREF = String(process.env.PREFIXO || '').replace(/[^\w.-]/g, '');
if (PREF.length < 8 || !PREF.startsWith('resultado-')) { console.log('prefixo inválido'); process.exit(1); }
const fs = (await listarRestritos(PREF)).sort((a, b) => a.name.localeCompare(b.name));
const junto = [];
for (const f of fs) { const t = await lerRestrito(f.name); let j = null; try { j = JSON.parse(t); } catch {} junto.push({ arquivo: f.name, criado: f.createdTime, conteudo: j }); }
await salvarRestrito(`junto-${PREF}-${Date.now()}.json`, JSON.stringify(junto));
console.log('arquivos juntados:', junto.length);
