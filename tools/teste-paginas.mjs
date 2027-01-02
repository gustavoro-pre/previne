// Teste automático antes de publicar: abre cada página do portal num navegador e falha se aparecer erro de JavaScript
// (erro de sintaxe, variável que não existe, script que não carrega). Roda no GitHub a cada push (.github/workflows/teste.yml).
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const PAGINAS = ['index.html', 'balcao/index.html', 'pessoas/index.html', 'ferramentas/index.html', 'treinamentos/index.html', 'indicadores/index.html', 'alocacao/index.html', 'admissao/index.html',
  'admissao/enviar.html', 'documentos/index.html', 'documentos/padrao.html', 'propostas/index.html', 'aluno/index.html', 'carteirinhas/index.html', 'vagas/index.html', 'matriz/index.html', 'ocorrencias/index.html', 'inventario/index.html', 'acessos/index.html', 'desligamento/index.html', 'direcao/index.html?antigo=1', 'legais/index.html', 'compras/index.html', 'pedidos/index.html', 'frota/index.html', 'financeiro/index.html', 'campo/index.html', 'avaliacao/index.html', 'assinaturas/index.html', 'apadrinhamento/index.html', 'pasta/index.html', 'ranking/index.html', 'cadastro/index.html', 'relatorios/index.html'];
const srv = spawn('python3', ['-m', 'http.server', '8799'], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 1500));
const nav = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ['--no-sandbox'] } : {}); let falhas = 0;
for (const p of PAGINAS) {
  const pg = await nav.newPage(); const erros = [];
  pg.on('pageerror', e => erros.push(String(e && e.message || e)));
  pg.on('requestfailed', r => { const u = r.url(); if (u.startsWith('http://localhost:8799/') && !/favicon/.test(u)) erros.push('não carregou: ' + u.replace('http://localhost:8799/', '')); });
  try { await pg.goto('http://localhost:8799/' + p, { waitUntil: 'load', timeout: 30000 }); await pg.waitForTimeout(2500); }
  catch (e) { erros.push('não abriu: ' + e.message); }
  // erros esperados sem login/sem internet do Firebase não contam
  const reais = erros.filter(e => !/firebase|firestore|auth\/|permission|network|Failed to fetch|ERR_|net::/i.test(e));
  console.log((reais.length ? '✗ ' : '✓ ') + p + (reais.length ? '\n   ' + reais.join('\n   ') : ''));
  falhas += reais.length; await pg.close();
}
/* o endereço do antigo Painel da direção tem de chegar ao resumo do mês no Painel da gestão */
{ const pg = await nav.newPage(); await pg.goto('http://localhost:8799/direcao/index.html').catch(() => {}); const ok = await pg.waitForURL(/\/painel\/(#resumo)?$/, { timeout: 15000 }).then(() => true, () => false);
  console.log((ok ? '✓ ' : '✗ ') + 'direcao/ leva ao Painel da gestão' + (ok ? '' : ': parou em ' + pg.url())); if (!ok) falhas++; await pg.close(); }
/* Relatórios: gera de verdade o Excel e o PDF com a linha Total e uma coluna fora da soma (dados inventados), entregues à página em vez de baixados */
{ const pg = await nav.newPage(); let ruim = '';
  try { await pg.goto('http://localhost:8799/relatorios/index.html', { waitUntil: 'load', timeout: 30000 });
    const r = await pg.evaluate(async () => { window.__fbUse = null; const o = {}; for (const f of ['xlsx', 'pdf']) await window.PrevRel.exportar({ modelo: 'rel_painel', titulo: 'Entregas de EPI', formato: f, totais: true, filtros: 'Período: janeiro', cols: [{ t: 'Nome', tipo: 'txt' }, { t: 'Data', tipo: 'data' }, { t: 'Custo por unidade', tipo: 'brl', soma: false }, { t: 'Total', tipo: 'brl' }], linhas: [['Item Ação', '2027-01-02', 10.5, 21], ['Item 2', '', null, 9]], entregar: (b, n) => { o[f] = [n, b.size, b.type]; } }); 
      const ids = window.RELS.R.map(x => x.id); return { o, rep: ids.filter((x, i) => ids.indexOf(x) !== i) }; });
    if (!r.o.xlsx || r.o.xlsx[1] < 5000 || !/xlsx$/.test(r.o.xlsx[0]) || !r.o.pdf || r.o.pdf[1] < 5000 || !/pdf$/.test(r.o.pdf[0]) || r.rep.length) ruim = JSON.stringify(r);
  } catch (e) { ruim = e.message; }
  console.log((ruim ? '✗ ' : '✓ ') + 'relatórios geram Excel e PDF' + (ruim ? '\n   ' + ruim : '')); if (ruim) falhas++; await pg.close(); }
/* KPI que abre: toca no número, confere a lista e gera de verdade o Excel e o PDF do botão Baixar (dados inventados) */
{ const pg = await nav.newPage({ acceptDownloads: true }); const ruim = [];
  try {
    await pg.goto('http://localhost:8799/legais/index.html', { waitUntil: 'load', timeout: 30000 });
    await pg.evaluate(() => { window.__fbUse = null; /* sem login o banco nunca responde: o arquivo sai com o código provisório */ const g = document.getElementById('gate'); if (g) g.remove(); const d = document.createElement('div'); d.id = 'tk'; d.style.cssText = 'position:fixed;left:0;top:0;z-index:80;background:#fff';
      d.innerHTML = window.kpiAbre('<div class="kpi "><div class="n">R$ 1.350,50</div><div class="t">Gasto de teste</div></div>', () => ['Soma dos itens.', [['Item Ação', 'Detalhe 1', 'R$ 1.250,00'], ['Item 2', '', 'R$ 100,50']]]); document.body.append(d); });
    for (const [f, ini] of [['xlsx', 'PK'], ['pdf', '%PDF']]) {
      await pg.click('#tk .kpi'); const n = await pg.$$eval('#jb .r', L => L.length); if (n !== 2) ruim.push('lista com ' + n + ' itens');
      await pg.click('#jb .e'); const esp = pg.waitForEvent('download', { timeout: 45000 }).catch(async () => { throw new Error(f + ' não baixou: ' + await pg.$eval('[data-st]', e => e.textContent).catch(() => 'janela fechada')); }); await pg.click(`[data-f="${f}"]`); const dl = await esp, b = fs.readFileSync(await dl.path());
      if (!b.subarray(0, 4).toString('latin1').startsWith(ini) || b.length < 2000) ruim.push(f + ' inválido'); console.log('  ' + f, dl.suggestedFilename(), b.length, 'bytes');
      if (f === 'xlsx') { const nomes = b.toString('latin1'); if (!/xl\/worksheets\/sheet1\.xml/.test(nomes)) ruim.push('planilha sem aba');
        const r = await pg.evaluate(async u8 => { const w = new ExcelJS.Workbook(); await w.xlsx.load(new Uint8Array(u8).buffer); const s = w.worksheets[0]; return [7, 8, 9].map(i => [1, 2, 3].map(c => s.getRow(i).getCell(c).value)); }, [...b]);
        console.log('  ' + JSON.stringify(r)); if (r[1][0] !== 'Item Ação' || r[1][2] !== 1250 || r[2][2] !== 100.5) ruim.push('conteúdo da planilha: ' + JSON.stringify(r)); }
      await pg.waitForTimeout(400); }
  } catch (e) { ruim.push(String(e.message || e).slice(0, 400)); }
  console.log((ruim.length ? '✗ ' : '✓ ') + 'KPI que abre e Baixar' + (ruim.length ? '\n   ' + ruim.join('\n   ') : '')); falhas += ruim.length; await pg.close(); }
await nav.close(); srv.kill();
if (falhas) { console.log(`::error title=Teste das páginas::${falhas} erro(s) de JavaScript. Veja o log.`); process.exit(1); }
console.log('Todas as páginas abriram sem erro de JavaScript.');
