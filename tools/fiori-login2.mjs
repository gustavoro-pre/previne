// PREVINE · Fiori, login 2: ver em qual tela aparecem os terceiros. SÓ LEITURA. Nenhum nome, matrícula ou texto de pessoa no log.
import { chromium } from 'playwright';
import { credencial, limpador, travaLeitura, entrar, sair } from './fiori-comum.mjs';
import { salvarRestrito, novoContexto } from './rdo-comum.mjs';
const TELAS = ['ContractorDashboard', 'ContractorReport', 'RequiredocContractor', 'RepContractorStatusD', 'RepActivityHistory', 'RepContractorDocumentD', 'RepContractorQual', 'RepPendencie', 'RepRestriction', 'ContractorStatus', 'RepContract', 'ContractDashboard', 'RequiredocContract', 'RepContractDocumentD', 'VendorDashboard', 'PreRegistrationReport', 'RequiredocVendor', 'RepVendorDocumentD', 'IntegrationReport', 'IntegrationConfirmation'];
const b = await chromium.launch(), c = credencial(2), L = limpador(c), cont = { login: 0, cortadas: 0, fora: 0, lista: [] }, rede = [], telas = []; let r = 'erro', quem = null, atual = '';
const ctx = await novoContexto(b); await travaLeitura(ctx, cont); const p = await ctx.newPage();
p.on('response', async x => { const u = x.url(); if (cont.login !== 2 || !/\/sap\/opu\/odata\/chrs\/|currentUser/i.test(u)) return; const t = await x.text().catch(() => ''); rede.push({ tela: atual, m: x.request().method(), url: L(u), st: x.status(), corpo: L(x.request().postData() || '').slice(0, 1500), t: L(t).slice(0, /metadata/.test(u) && x.ok() ? 200 : 60000) }); });
try {
  r = await entrar(p, c, cont); console.log('resultado:', r);
  if (r === 'entrou') {
    quem = await p.evaluate(() => { const u = sap.ushell.Container.getUser(); return { nome: u.getFullName(), email: u.getEmail && u.getEmail() }; }).catch(() => null);
    const confere = /gustavo/i.test(JSON.stringify(quem || '')); console.log('titular do login confere:', quem ? (confere ? 'sim' : 'NÃO') : 'não informado');
    if (confere) for (const t of TELAS) { atual = t; const n = rede.length; await p.evaluate(h => { location.hash = h; }, t + '-Display'); await p.waitForTimeout(9000);
      const txt = L(await p.locator('body').innerText().catch(() => '')), neg = /not have the sufficient authoriz|sem autoriza|n[aã]o (tem|possui) autoriza/i.test(txt), rs = rede.slice(n).map(x => x.st);
      telas.push({ t, hash: await p.evaluate(() => location.hash), txt: txt.slice(0, 5000) }); console.log('tela', t, neg ? '· sem autorização' : '· abriu', '· respostas', JSON.stringify(rs.reduce((o, k) => (o[k] = (o[k] || 0) + 1, o), {})));
      for (let k = 0; k < 3; k++) await p.locator('[id^="__mbox-btn"]:visible').first().click({ timeout: 1500 }).catch(() => {}); await p.evaluate(() => { location.hash = 'Shell-home'; }); await p.waitForTimeout(2000); }
  }
} catch (e) { console.log('erro:', L(e.message || e).split('\n')[0].slice(0, 160)); }
await salvarRestrito('crc-login2.json', JSON.stringify({ quando: new Date().toISOString(), r, quem, telas, rede, cortadas: cont.lista }));
console.log('cortados pela trava:', cont.cortadas, '· fora do domínio:', cont.fora);
if (r === 'entrou') await sair(ctx); await b.close();
