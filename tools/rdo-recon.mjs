// PREVINE · Robô do Portal RDO: reconhecimento SOMENTE LEITURA da tela de Apontamentos.
// Entra na matrícula pedida, abre Apontamentos, pesquisa e abre uma OM, e grava num arquivo RESTRITO do Drive:
// textos da tela, controles SAPUI5 (ids), prints e as chamadas de rede do app (para saber se dá para lançar pela API).
// Não clica em Novo, Salvar, Gerar RDS, Enviar, Excluir. Log público: só contagens e passos.
import { chromium } from 'playwright';
import { novoContexto, entrar, clicarSeguro, salvarRestrito } from './rdo-comum.mjs';

const MAT = process.env.MATRICULA || '4300';
const OM = (process.env.OM || '').trim(); // opcional: OM a abrir (vai só para o arquivo restrito)
const rede = [], telas = [], prints = [];
let capturar = false, logado = false, totalBytes = 0;
const segredos = [process.env[`RDO_${MAT}_USUARIO`], process.env[`RDO_${MAT}_SENHA`]].filter(Boolean)
  .flatMap(x => [x, encodeURIComponent(x), encodeURIComponent(x).replace(/%20/g, '+'), JSON.stringify(x).slice(1, -1), Buffer.from(x).toString('base64')]);
const LOGIN = /login|logon|auth|senha|password|token/i;
const limpa = s => { let t = String(s || ''); for (const x of segredos) t = t.split(x).join('***'); return t; };

const b = await chromium.launch();
const ctx = await novoContexto(b);
const p = await ctx.newPage();
p.on('request', r => {
  if (!capturar || !['xhr', 'fetch'].includes(r.resourceType())) return;
  rede.push({ t: Date.now(), metodo: r.method(), url: limpa(r.url()), corpo: (!logado || LOGIN.test(r.url())) ? '(omitido: chamada de login)' : limpa(r.postData() || '').slice(0, 6000), cab: Object.fromEntries(Object.entries(r.headers()).filter(([k]) => /content-type|x-csrf|accept|sap|odata|dataservice/i.test(k))) });
});
p.on('response', async r => {
  if (!capturar || !['xhr', 'fetch'].includes(r.request().resourceType())) return;
  const reg = [...rede].reverse().find(x => x.url === limpa(r.url()) && x.status == null); if (!reg) return;
  reg.status = r.status(); reg.tipo = r.headers()['content-type'] || '';
  if (totalBytes < 4e6) { const t = limpa(await r.text().catch(() => '')).slice(0, 40000); totalBytes += t.length; reg.resposta = t; }
});

async function foto(nome) {
  await p.waitForTimeout(1500);
  const texto = limpa(await p.locator('body').innerText().catch(() => '')).slice(0, 40000);
  const controles = await p.locator('[id^="portal_rdo---"], [id^="__"], button, input, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="row"]').evaluateAll(es => es
    .filter(e => e.offsetWidth || e.offsetHeight)
    .slice(0, 1500)
    .map(e => ({ id: e.id, tag: e.tagName.toLowerCase(), role: e.getAttribute('role') || '', cls: (e.className && e.className.baseVal == null ? e.className : '').toString().split(' ').filter(c => /^sap(M|Ui)[A-Z]/.test(c)).slice(0, 3).join(' '), texto: (e.innerText || e.value || e.getAttribute('aria-label') || e.title || '').trim().slice(0, 120) }))
    .filter(x => x.id && !/-(inner|content|BDI-content|img)$/.test(x.id) || x.role || x.tag === 'button'));
  telas.push({ nome, url: limpa(p.url()), hash: new URL(p.url()).hash, texto, controles: controles.map(c => ({ ...c, texto: limpa(c.texto) })) });
  const png = await p.screenshot({ fullPage: true }).catch(() => null); if (png) prints.push({ nome, png });
  console.log(`tela "${nome}": ${controles.length} controles visíveis`);
}
async function clicarTexto(re, rotulo) {
  const cand = p.locator('.sapMTile, [role="option"], [role="button"], button, a, [role="link"], [role="menuitem"], [role="tab"], .sapMGT, .sapMSLI, .sapMLIB, .sapTntNavLIItem').filter({ hasText: re });
  const n = await cand.count();
  for (let i = 0; i < n; i++) { const c = cand.nth(i); if (await c.isVisible().catch(() => false)) { await clicarSeguro(c, rotulo); await p.waitForTimeout(6000); console.log('cliquei:', rotulo); return true; } }
  console.log('não achei:', rotulo); return false;
}

let ok = false;
try {
  capturar = true; // desde o início; usuário e senha são trocados por *** antes de gravar
  ok = await entrar(p, MAT); logado = ok;
  console.log('entrou:', ok ? 'SIM' : 'NÃO');
  if (ok) {
    await foto('inicio');
    if (!(await clicarTexto(/^\s*Apontamentos?\s*$/i, 'Apontamentos'))) {
      // menu lateral recolhido: tenta abrir o menu e procurar de novo
      await clicarTexto(/menu/i, 'menu'); await clicarTexto(/Apontamento/i, 'Apontamentos (menu)');
    }
    await foto('apontamentos');
    // pesquisa com o filtro que vier por padrão (só leitura)
    if (await clicarTexto(/^\s*(Ir|Pesquisar|Buscar|Filtrar|Go|Search)\s*$/i, 'Pesquisar')) await foto('apontamentos-pesquisa');
    if (OM) {
      const linha = p.getByText(OM, { exact: false }).first();
      if (await linha.isVisible().catch(() => false)) { await clicarSeguro(linha, 'abrir OM'); await p.waitForTimeout(8000); await foto('om'); }
      else console.log('OM pedida não apareceu na lista da primeira página');
    } else {
      const lk = p.locator('.sapMLnk, [role="link"]').filter({ hasText: /^\s*\d{6,}\s*$/ }).first();
      if (await lk.isVisible().catch(() => false)) { await clicarSeguro(lk, 'abrir primeira OM'); await p.waitForTimeout(8000); await foto('om'); }
      else console.log('nenhum link de OM visível na primeira página');
    }
  }
} catch (e) { console.log('erro:', limpa(String(e.message || e)).split('\n')[0].slice(0, 200)); }
finally {
  capturar = false;
  const servicos = {}; rede.forEach(r => { try { const u = new URL(r.url); const k = r.metodo + ' ' + u.pathname.replace(/\('[^']*'\)|\(\d+\)/g, '(…)'); servicos[k] = (servicos[k] || 0) + 1; } catch {} });
  console.log('chamadas de rede capturadas:', rede.length, '· caminhos distintos:', Object.keys(servicos).length);
  console.log('tipos:', JSON.stringify([...new Set(rede.map(r => (r.tipo || '').split(';')[0]))]));
  try {
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    await salvarRestrito(`recon-${MAT}-${stamp}.json`, JSON.stringify({ geradoEm: new Date().toISOString(), matricula: MAT, entrou: ok, servicos, telas, rede }, null, 1));
    for (const f of prints) await salvarRestrito(`recon-${MAT}-${stamp}-${f.nome}.png`, f.png, 'image/png');
    console.log('arquivo restrito gravado no Drive (', prints.length, 'prints )');
  } catch (e) { console.log('falha ao gravar no Drive:', String(e.message || e).split('\n')[0].slice(0, 160)); }
  await b.close();
}
process.exit(ok ? 0 : 1);
