// RHiD (SOMENTE LEITURA): gera o espelho de ponto em PDF (tela "Processamento de espelho") das pessoas pedidas num lote restrito
// (lote-espelho-*.json na pasta "Robô RDO (restrito)": {"pessoas":[{"busca":"nome","de":"AAAA-MM-DD","ate":"AAAA-MM-DD","arquivo":"folha-x.pdf"}]}).
// O PDF e o relatório vão só para a pasta restrita; o log público mostra só contagens.
import { chromium } from 'playwright';
import { lerRestrito, salvarRestrito } from './rdo-comum.mjs';
const U = process.env.RHID_USUARIO, S = process.env.RHID_SENHA, LOTE = /^lote-espelho[\w.-]*\.json$/.test(process.env.LOTE || '') ? process.env.LOTE : 'lote-espelho.json';
const lote = JSON.parse((await lerRestrito(LOTE)) || '{"pessoas":[]}');
const b = await chromium.launch(); const ctx = await b.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', acceptDownloads: true }); let p = await ctx.newPage();
const out = { gerado: new Date().toISOString(), lote: LOTE, pessoas: [] };
const chamadas = [];
const escuta = pg => pg.on('request', r => { const u = new URL(r.url()); if (/rhid\.com\.br/.test(u.host) && !/\.(js|css|png|svg|woff2?|html)$/.test(u.pathname)) chamadas.push(r.method() + ' ' + u.pathname); }); escuta(p);
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();
const grupo = rot => p.locator('.form-group, div').filter({ has: p.locator('label', { hasText: new RegExp('^\\s*' + rot + '\\s*$') }) }).last();
try {
  await p.goto('https://www.rhid.com.br/v2/#/login', { waitUntil: 'networkidle' });
  await p.locator('input[type="email"], input[type="text"]').first().fill(U); await p.locator('input[type="password"]').first().fill(S);
  await p.getByRole('button', { name: /entrar/i }).click(); await p.waitForTimeout(8000);
  for (const q of lote.pessoas || []) {
    const reg = { busca: q.busca, de: q.de, ate: q.ate }; chamadas.length = 0;
    if (out.pessoas.length) { await p.close().catch(() => {}); p = await ctx.newPage(); escuta(p); }
    try {
      await p.goto('https://www.rhid.com.br/v2/#/processamento_espelho', { waitUntil: 'networkidle' }); await p.waitForTimeout(4000);
      const g = grupo('Funcionários'); const inp = g.locator('input.ui-select-search, input[type="search"]').first();
      const palavras = norm(q.busca).split(/\s+/).filter(Boolean);
      try { await p.locator('[ng-click*="updateFilterPersonStatus(\'tudo\')"]').first().click(); await p.waitForTimeout(2500); } catch {}
      let opcoes = [];
      for (const termo of [palavras[0], palavras.join(' ')]) {
        await inp.click(); await inp.fill(''); await inp.type(termo, { delay: 80 }); await p.waitForTimeout(4000);
        opcoes = await p.locator('.ui-select-choices-row').allInnerTexts();
        if (opcoes.length) break;
      }
      if (!opcoes.length) await salvarRestrito(`tela-espelho-busca-${Date.now()}.png`, await p.screenshot({ fullPage: true }), 'image/png');
      reg.opcoes = opcoes.map(t => t.trim()).slice(0, 40);
      const exatas = reg.opcoes.filter(t => palavras.every(w => norm(t).split(/\s+/).includes(w)));
      if (exatas.length !== 1) { reg.parou = 'funcionário não é único (' + exatas.length + ')'; throw new Error('parou'); }
      await p.locator('.ui-select-choices-row').filter({ hasText: exatas[0] }).first().click(); await p.waitForTimeout(800);
      reg.escolhido = [...new Set((await g.locator('.ui-select-match-item').allInnerTexts()).map(t => t.replace(/×/g, '').trim()).filter(Boolean))];
      if (reg.escolhido.length !== 1 || norm(reg.escolhido[0]) !== norm(exatas[0])) { reg.parou = 'seleção não confere'; throw new Error('parou'); }
      await p.locator('input[type="date"]').nth(0).fill(q.de); await p.locator('input[type="date"]').nth(1).fill(q.ate); await p.waitForTimeout(500);
      reg.formato = (await grupo('Formato de Saída').innerText()).replace(/\s+/g, ' ').trim().slice(0, 80);
      reg.destino = (await grupo('Destino do Relatório').innerText()).replace(/\s+/g, ' ').trim().slice(0, 80);
      const dl = p.waitForEvent('download', { timeout: 180000 }).catch(() => null);
      const pop = ctx.waitForEvent('page', { timeout: 180000 }).catch(() => null);
      await p.getByRole('button', { name: /processar/i }).click();
      const d = await Promise.race([dl, pop.then(async np => { if (!np) return null; await np.waitForLoadState().catch(() => {}); reg.popup = np.url().replace(/\?.*/, ''); return null; })]);
      let pdf = null;
      if (d) pdf = await (await import('node:fs/promises')).readFile(await d.path());
      if (!pdf) { const d2 = await dl; if (d2) pdf = await (await import('node:fs/promises')).readFile(await d2.path()); }
      if (pdf && pdf.slice(0, 4).toString() === '%PDF') {
        const nome = /^[\w.-]+\.pdf$/.test(q.arquivo || '') ? q.arquivo : `folha-${Date.now()}.pdf`;
        reg.arquivoId = await salvarRestrito(nome, pdf, 'application/pdf'); reg.arquivo = nome; reg.bytes = pdf.length;
        console.log('pdf salvo, bytes', pdf.length);
      } else {
        reg.parou = 'nenhum PDF baixado'; reg.tela = (await p.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 1500);
        await salvarRestrito(`tela-espelho-${Date.now()}.png`, await p.screenshot({ fullPage: true }), 'image/png');
        console.log('sem PDF (tela salva no restrito)');
      }
    } catch (e) { if (!reg.parou) reg.erro = String(e.message || e).split('\n')[0].slice(0, 200); console.log('pessoa:', reg.parou || 'erro'); }
    reg.chamadas = [...new Set(chamadas)].slice(0, 60);
    out.pessoas.push(reg);
  }
} catch (e) { out.erro = String(e.message || e).slice(0, 300); console.log('erro geral'); }
finally {
  await salvarRestrito(`resultado-espelho-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}-${Math.random().toString(36).slice(2, 6)}.json`, JSON.stringify(out, null, 1));
  console.log('resultado gravado no arquivo restrito'); await b.close();
}
