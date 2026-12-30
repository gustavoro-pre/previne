// PREVINE · Fiori: primeiro acesso, SÓ LEITURA, com cada login. Abre as telas de consulta de terceiros e busca, sem gravar.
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
  p.on('response', async x => { const q = x.request(); if (cont.login !== 2 || !['xhr', 'fetch'].includes(q.resourceType()) || /\.(js|css|properties|json|wasm|hpb)(\?|$)/.test(x.url()) && !/odata/i.test(x.url())) return; const t = bytes < 2e7 ? L(await x.text().catch(() => '')).slice(0, 4000000) : ''; bytes += t.length; rede.push({ m: q.method(), url: L(x.url()), st: x.status(), corpo: L(q.postData() || '').slice(0, 4000), t }); });
  try {
    r = await entrar(p, c, cont); console.log('  resultado:', r);
    if (r === 'entrou') {
      const telas = [];
      for (const h of (process.env.TELAS || 'RepContract-Display,ContractorReport-Display,RequiredocContractor-Display,RepContractorDocumentD-Display').split(',')) {
        const i0 = rede.length; await p.evaluate(x => { location.hash = '#' + x; }, h); await p.waitForTimeout(16000);
        const olha = async quando => {
          const d = await p.evaluate(() => { const q = document.querySelectorAll('.sapUshellApplicationContainer,#viewPortContainer'); return { hash: location.hash.slice(0, 120), quadros: document.querySelectorAll('iframe').length, botoes: [...document.querySelectorAll('.sapMBtn')].filter(e => e.offsetWidth).map(e => [e.id, e.innerText.trim() || e.title || e.getAttribute('aria-label') || '']), campos: [...document.querySelectorAll('input,textarea')].filter(e => e.offsetWidth).map(e => [e.id, e.placeholder, e.getAttribute('aria-labelledby')]), tabelas: [...document.querySelectorAll('.sapMList,.sapUiTable,.sapMListTbl')].filter(e => e.offsetWidth).map(e => [e.id, e.innerText.split('\n')[0].slice(0, 60), e.querySelectorAll('.sapMLIB,.sapUiTableRow').length]) }; });
          const png = await p.screenshot().catch(() => null); if (png) await salvarRestrito(`fiori-recon-${n}-${stamp}-${h}-${quando}.png`, png, 'image/png');
          telas.push({ h, quando, ...d, txt: L(await p.locator('body').innerText().catch(() => '')).slice(0, 20000) }); return d;
        };
        const d = await olha('abriu'); let ir = false;
        const bt = p.locator('[id$="filterBar-btnGo"]:visible').last(); // botão "Início" do filtro: só busca
        if (await bt.isVisible().catch(() => false)) { ir = true; await bt.click({ timeout: 8000 }).catch(() => { ir = 'não clicou'; }); await p.waitForTimeout(45000); await olha('buscou'); }
        console.log(`  tela ${h}: campos ${d.campos.length} · botões ${d.botoes.length} · tabelas ${d.tabelas.length} · botão de busca: ${ir} · chamadas: ${rede.length - i0}`);
      }
      await salvarRestrito(`fiori-recon-${n}-${stamp}.json`, JSON.stringify({ login: n, r, telas, rede, cortadas: cont.lista }, null, 1));
    }
  } catch (e) { console.log('  erro:', L(e.message || e).split('\n')[0].slice(0, 160)); }
  console.log('  pedidos cortados pela trava de leitura:', cont.cortadas, '· para fora do domínio:', cont.fora);
  if (r === 'entrou') await sair(ctx); await ctx.close();
  if (r !== 'entrou' && r !== 'usuário ou senha recusados') { console.log('  parei aqui: os outros logins não foram tentados'); break; }
}
await b.close();
