// PREVINE · Fiori: primeiro acesso, SÓ LEITURA, com cada login. Lista os aplicativos do painel de entrada.
// Nomes de pessoas, telas e respostas vão só para a pasta restrita do Drive. No log: motivo, contagens e nomes dos aplicativos.
import { chromium } from 'playwright';
import { credencial, limpador, travaLeitura, entrar, sair } from './fiori-comum.mjs';
import { salvarRestrito, novoContexto } from './rdo-comum.mjs';
const b = await chromium.launch(), stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-'), vistos = new Set();
for (const n of (process.env.LOGINS || '1,2,3').split(',')) {
  const c = credencial(n); console.log(`\n== login ${n}`);
  if (c.falta.length) { console.log('  Secret vazio ou ausente:', c.falta.join(', ')); continue; }
  if (c.aparou) console.log('  havia espaço sobrando no começo ou no fim do Secret; ignorei');
  if (vistos.has(c.u.toUpperCase())) { console.log('  usuário repetido de outro par; não tentei'); continue; } vistos.add(c.u.toUpperCase());
  const L = limpador(c), cont = { login: 0, cortadas: 0, fora: 0, lista: [] }, rede = []; let bytes = 0, r = 'erro';
  const ctx = await novoContexto(b); await travaLeitura(ctx, cont); const p = await ctx.newPage();
  p.on('response', async x => { const q = x.request(); if (cont.login !== 2 || !['xhr', 'fetch'].includes(q.resourceType()) || /\.(js|css|properties|json)(\?|$)/.test(x.url()) && !/odata/i.test(x.url())) return; const t = bytes < 6e6 ? L(await x.text().catch(() => '')).slice(0, 300000) : ''; bytes += t.length; rede.push({ m: q.method(), url: L(x.url()), st: x.status(), corpo: L(q.postData() || '').slice(0, 4000), t }); });
  try {
    r = await entrar(p, c, cont); console.log('  resultado:', r);
    if (r === 'entrou') {
      const apps = await p.evaluate(() => { const o = []; document.querySelectorAll('.sapUshellTile,.sapMGT,.sapUshellLinkTile,.sapMLnk').forEach(e => { if (!e.offsetWidth) return; const t = (e.querySelector('.sapMGTHdrTxt,.sapMGTHdrContent') || e).innerText.split('\n')[0].trim(); if (t) o.push(t.slice(0, 80)); }); return [...new Set(o)]; });
      const grupos = await p.evaluate(() => [...document.querySelectorAll('.sapUshellAnchorItem,.sapUshellTileContainerHeader,.sapUshellContainerTitle,.sapMITBText')].filter(e => e.offsetWidth).map(e => e.innerText.trim().slice(0, 60)).filter(Boolean));
      const png = await p.screenshot({ fullPage: true }).catch(() => null), txt = L(await p.locator('body').innerText().catch(() => ''));
      await salvarRestrito(`fiori-recon-${n}-${stamp}.json`, JSON.stringify({ login: n, r, titulo: await p.title(), url: L(p.url()), apps, grupos: [...new Set(grupos)], txt, rede, cortadas: cont.lista }, null, 1));
      if (png) await salvarRestrito(`fiori-recon-${n}-${stamp}.png`, png, 'image/png');
      console.log('  aplicativos no painel:', apps.length, '· grupos:', new Set(grupos).size, '· chamadas lidas:', rede.length, '· gravado na pasta restrita');
    }
  } catch (e) { console.log('  erro:', L(e.message || e).split('\n')[0].slice(0, 160)); }
  console.log('  pedidos cortados pela trava de leitura:', cont.cortadas, '· para fora do domínio:', cont.fora);
  if (r === 'entrou') await sair(ctx); await ctx.close();
  if (r !== 'entrou' && r !== 'usuário ou senha recusados') { console.log('  parei aqui: os outros logins não foram tentados'); break; }
}
await b.close();
