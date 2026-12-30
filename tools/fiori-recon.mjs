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
      // Usa o filtro da própria tela (fornecedor, depois uma pessoa) e repete a MESMA consulta GET com mais linhas. Nada é gravado.
      const telas = [], dados = {}, base = 'https://sapfiori.arcelormittal.com.br';
      const corpoOData = t => { const i = t.indexOf('{"d"'), k = t.lastIndexOf('}'); try { return JSON.parse(t.slice(i, k + 1)).d; } catch { return null; } };
      const abre = async h => { await p.evaluate(x => { location.hash = '#' + x; }, h); await p.waitForTimeout(15000); };
      const usuario = () => { for (const r of [...rede].reverse()) if (/UserLoggedSet/.test(r.corpo)) { const d = corpoOData(r.t); const u = d && (d.results || [d])[0]; if (u) return u; } return null; };
      const buscar = async (h, campo, chave) => {
        await abre(h);
        const pos = await p.evaluate(({ campo, chave }) => { const e = [...document.querySelectorAll(`[id$="multiInput${campo}"]`)].filter(x => x.offsetWidth).pop(), c = e && sap.ui.getCore().byId(e.id); if (!c) return false; const T = sap.ui.require('sap/m/Token'); c.setTokens([new T({ key: chave, text: chave })]); return true; }, { campo, chave });
        const i0 = rede.length; await p.locator('[id$="filterBar-btnGo"]:visible').last().click({ timeout: 8000 }).catch(() => {}); for (let k = 0; k < 36; k++) { await p.waitForTimeout(5000); if (k > 1 && rede.slice(i0).some(r => /inlinecount/.test(r.corpo))) break; } await p.waitForTimeout(4000);
        const novos = rede.slice(i0), ult = novos.filter(r => /batch/.test(r.url) && /inlinecount/.test(r.corpo)).pop(), d = ult && corpoOData(ult.t);
        const png = await p.screenshot().catch(() => null); if (png) await salvarRestrito(`fiori-recon-${n}-${stamp}-${h}-lista.png`, png, 'image/png');
        telas.push({ h, pos, txt: L(await p.locator('body').innerText().catch(() => '')).slice(0, 30000), corpo: ult && ult.corpo, resp: ult && ult.t.slice(0, 20000) });
        console.log(`  tela ${h}: filtro aceito: ${pos} · total que a tela informa: ${d && d.__count}`);
        if (!d || !+d.__count) return null;
        const g = (ult.corpo.match(/^GET (\S+) HTTP/m) || [])[1]; if (!g) return null;
        const srv = ult.url.replace(/\$batch.*/, ''), todas = [];
        for (let k = 0; k < 40 && todas.length < +d.__count; k++) {
          const u = srv + g.replace(/\$skip=\d+/, '$skip=' + todas.length).replace(/\$top=\d+/, '$top=200');
          const r2 = await p.evaluate(async x => { const r = await fetch(x, { headers: { Accept: 'application/json', 'Accept-Language': 'pt' } }); return { st: r.status, t: await r.text() }; }, u.startsWith('http') ? u : base + u);
          let l = []; try { l = JSON.parse(r2.t).d.results; } catch {} if (!l.length) { console.log('  consulta seguinte parou, HTTP', r2.st); break; } todas.push(...l);
        }
        console.log('  linhas lidas:', todas.length); return (dados[h] = todas);
      };
      await abre('ContractorReport-Display'); const u = usuario(); const forn = u && u.Vendors.results[0] && u.Vendors.results[0].Lifnr;
      console.log('  fornecedores:', u && u.Vendors.results.length, '· contratos:', u && u.Contracts.results.length, '· terceiros:', u && u.Contractors.results.length);
      await abre('Shell-home');
      const m = await buscar('ContractorReport-Display', 'Lifnr', forn);
      const pn = JSON.stringify(m || []).match(/"Pernr":"0*([1-9]\d+)"/);
      if (pn) { await buscar('RequiredocContractor-Display', 'Pernr', pn[1]); await buscar('RepContractorDocumentD-Display', 'Pernr', pn[1]); }
      await salvarRestrito(`fiori-recon-${n}-${stamp}.json`, JSON.stringify({ login: n, r, telas, dados, rede: rede.map(x => ({ ...x, t: x.t.slice(0, 200000) })), cortadas: cont.lista }, null, 1));
    }
  } catch (e) { console.log('  erro:', L(e.message || e).split('\n')[0].slice(0, 160)); }
  console.log('  pedidos cortados pela trava de leitura:', cont.cortadas, '· para fora do domínio:', cont.fora);
  if (r === 'entrou') await sair(ctx); await ctx.close();
  if (r !== 'entrou' && r !== 'usuário ou senha recusados') { console.log('  parei aqui: os outros logins não foram tentados'); break; }
}
await b.close();
