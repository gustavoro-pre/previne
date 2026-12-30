// PREVINE · Fiori: aprende a tela "Dashboard do Terceiro" (onde fica a carteirinha), SÓ LEITURA, com 1 funcionário e o login 1.
// Telas, respostas e matrícula vão só para a pasta restrita do Drive. O log mostra só etapas e contagens.
import { chromium } from 'playwright';
import { credencial, limpador, travaLeitura, entrar, sair, URL0 } from './fiori-comum.mjs';
import { salvarRestrito, lerRestritoBuffer, novoContexto } from './rdo-comum.mjs';
const base = JSON.parse((await lerRestritoBuffer('crc-base-ativos.json')).toString('utf8')), alvo = base.ativos.find(a => a.matAM.length === 1 && a.situacao === 'Trabalhando');
const b = await chromium.launch(), c = credencial(1), L = limpador(c), cont = { login: 0, cortadas: 0, fora: 0, lista: [] }, rede = [], fotos = [], est = [];
const ctx = await novoContexto(b); await travaLeitura(ctx, cont); const p = await ctx.newPage(); let r = 'erro', bytes = 0;
ctx.on('response', async x => { const u = x.url(); if (cont.login !== 2 || !/\/sap\/opu\/|\/sap\/bc\/(?!ui5_ui5|ui2)|crach|badge|card|\/chrs\/|bcgcou|bccou/i.test(u) || /\.(css|properties|woff2?|png|gif|svg)(\?|$)/.test(u)) return;
  const ct = (await x.headerValue('content-type').catch(() => '')) || ''; let t = ''; try { const bf = await x.body(); t = /pdf|octet|image/.test(ct) ? `[binário ${bf.length}]` : bf.toString('utf8').slice(0, 400000); } catch {} bytes += t.length; rede.push({ m: x.request().method(), url: L(u), st: x.status(), ct, corpo: L(x.request().postData() || '').slice(0, 6000), t: bytes < 9e6 ? L(t) : '' }); });
const foto = async n => { fotos.push(n); const g = await p.screenshot().catch(() => null); if (g) await salvarRestrito(`crc-painel-${n}.png`, g, 'image/png'); est.push({ n, url: L(p.url()), txt: L(await p.locator('body').innerText().catch(() => '')).slice(0, 8000), ctl: await p.evaluate(() => [...document.querySelectorAll('input,button,[role=button],iframe,object,embed,[role=tab],[role=option],[role=row],.sapMLIB')].filter(e => e.offsetWidth).slice(0, 200).map(e => [e.tagName, e.id, e.className.toString().slice(0, 80), e.getAttribute('title') || e.getAttribute('aria-label') || '', (e.innerText || e.value || '').slice(0, 60), e.src || e.data || ''])).catch(() => []) }); };
try {
  r = await entrar(p, c, cont); console.log('resultado:', r);
  if (r === 'entrou') {
    await p.evaluate(() => { location.hash = 'ContractorDashboard-Display'; }); await p.waitForTimeout(20000); await foto('1-aberta');
    const cp = p.locator('.sapUshellApplicationContainer input:visible, .sapUiComponentContainer input:visible'); console.log('campos na tela:', await cp.count());
    if (await cp.count()) { const i = cp.first(); await i.click({ timeout: 8000 }).catch(() => {}); await i.fill(alvo.matAM[0]).catch(() => {}); await p.waitForTimeout(3000); await foto('2-digitada'); await p.keyboard.press('Enter'); await p.waitForTimeout(12000); await foto('3-enter');
      const li = p.locator('.sapUiComponentContainer [role=row]:visible, .sapUiComponentContainer .sapMLIB:visible, .sapMDialog .sapMLIB:visible, .sapMPopover .sapMLIB:visible').filter({ hasText: alvo.matAM[0] }); console.log('linhas com a matrícula:', await li.count()); if (await li.count()) { await li.first().click({ timeout: 8000 }).catch(() => {}); await p.waitForTimeout(12000); await foto('4-linha'); } }
    const fr = await p.locator('iframe:visible,object:visible,embed:visible').count(); console.log('quadros:', fr, '· respostas lidas:', rede.length, '· com PDF:', rede.filter(x => /pdf/.test(x.ct)).length);
  }
} catch (e) { console.log('erro:', L(e.message || e).split('\n')[0].slice(0, 160)); }
await salvarRestrito('crc-painel.json', JSON.stringify({ r, est, rede, cortadas: cont.lista }, null, 1));
console.log('cortados pela trava:', cont.cortadas, '· fora do domínio:', cont.fora, '· telas:', fotos.length);
if (r === 'entrou') await sair(ctx); await b.close();
