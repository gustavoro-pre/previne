// PREVINE · Robô do Portal RDO: SOMENTE LEITURA. Entra no portal, guarda os scripts que a página carrega e
// procura neles as chamadas de API (para saber o caminho de ações como excluir um RDS reprovado). Não chama nenhuma API de gravação.
// Resultado: arquivo restrito "fontes-rdo-<ts>.json". Log público: só contagens.
import { chromium } from 'playwright';
import { novoContexto, entrar, salvarRestrito } from './rdo-comum.mjs';
const MAT = process.env.MATRICULA || '4300';
const b = await chromium.launch();
const ctx = await novoContexto(b);
const p = await ctx.newPage();
const scripts = {};
p.on('response', async r => { try { const u = r.url(); if (/\.js(\?|$)/.test(u) || /preload/i.test(u)) { const t = await r.text(); if (t && t.length < 8e6) scripts[u] = t; } } catch {} });
const ok = await entrar(p, MAT);
console.log('entrou:', ok ? 'SIM' : 'NÃO');
await p.waitForTimeout(8000);
// tenta também o preload do componente, se não veio
for (const c of ['Component-preload.js', 'portal_rdo/Component-preload.js']) {
  try { const r = await p.request.get(new URL(c, p.url()).toString()); if (r.ok()) scripts['extra:' + c] = await r.text(); } catch {}
}
const achados = []; const caminhos = new Set();
const RX = /(api\/[A-Za-z0-9_\/{}\-.+"' ]{3,120})/g;
for (const [u, t] of Object.entries(scripts)) {
  if (/sap-ui-core|openui5|\/resources\/sap\//i.test(u)) continue;
  let m; while ((m = RX.exec(t))) caminhos.add(m[1].slice(0, 120));
  const rx2 = /(DELETE|Exclu|Remov|Delet|Cancel)/g; let n;
  while ((n = rx2.exec(t))) { const i = Math.max(0, n.index - 400); achados.push({ u: u.slice(0, 200), trecho: t.slice(i, n.index + 400) }); if (achados.length > 600) break; }
}
await salvarRestrito('fontes-rdo-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json', JSON.stringify({ urls: Object.keys(scripts), caminhos: [...caminhos].sort(), achados }, null, 1));
for (const [u, t] of Object.entries(scripts)) if (/Component-preload/.test(u)) { await salvarRestrito('fontes-rdo-component-' + Date.now() + '.js', t, 'text/plain'); break; }
console.log('scripts:', Object.keys(scripts).length, '· caminhos de api:', caminhos.size, '· trechos:', achados.length);
await b.close();
