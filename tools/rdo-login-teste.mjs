// Teste de login no Portal RDO da ArcelorMittal (somente leitura): para cada matrícula (4200 e 4300),
// entra com RDO_<mat>_USUARIO / RDO_<mat>_SENHA, diz se entrou e se o cabeçalho mostra a matrícula, e fecha.
// Não lança nada, não gera nem envia RDS, não clica em nada além de Logon. Uma tentativa por matrícula (sem repetir, para não bloquear a conta).
// Log: sem usuário, senha, nomes de pessoas ou dados de apontamentos.
import { chromium } from 'playwright';
const URL0 = 'https://portalrdonovo.arcelormittal.com.br/';
const MATS = [
  { mat: '4200', dom: process.env.DOMINIO_4200 || 'AMERICAS' },
  { mat: '4300', dom: process.env.DOMINIO_4300 || 'AMERICAS' },
];
const b = await chromium.launch();
let falhas = 0;
// MODO=olhar: só abre a tela de login e lista o que aparece (textos curtos, campos, botões). Não digita nem clica em nada.
if (process.env.MODO === 'olhar') {
  const p = await (await b.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' })).newPage();
  const r = await p.goto(URL0, { waitUntil: 'networkidle', timeout: 60000 });
  console.log('HTTP', r ? r.status() : '?', '· título:', await p.title(), '· página:', new URL(p.url()).pathname);
  const linhas = (await p.locator('body').innerText()).split('\n').map(x => x.trim()).filter(x => x && x.length <= 140);
  console.log('textos curtos visíveis:'); linhas.slice(0, 60).forEach(x => console.log('  ' + x));
  const campos = await p.locator('input, select, button').evaluateAll(es => es.map(e => `${e.tagName.toLowerCase()} type=${e.type || ''} name=${e.name || ''} id=${e.id || ''} visível=${!!(e.offsetWidth || e.offsetHeight)}`));
  console.log('campos e botões:'); campos.forEach(x => console.log('  ' + x));
  console.log('frames:', p.frames().length);
  await b.close(); process.exit(0);
}
for (const { mat, dom } of MATS) {
  const U = process.env[`RDO_${mat}_USUARIO`], S = process.env[`RDO_${mat}_SENHA`];
  console.log(`\n== Matrícula ${mat} (domínio ${dom}) ==`);
  if (!U || !S) { console.log(`Secrets RDO_${mat}_USUARIO/RDO_${mat}_SENHA não encontrados.`); falhas++; continue; }
  const ctx = await b.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
  const p = await ctx.newPage();
  try {
    const r = await p.goto(URL0, { waitUntil: 'domcontentloaded', timeout: 60000 });
    console.log('abriu a tela de login: HTTP', r ? r.status() : '?');
    const user = p.locator('input[name="username"], input#input_1, input[type="text"]').first();
    if (!(await user.count())) { console.log('não achou o campo de usuário (página diferente do esperado):', (await p.title())); falhas++; continue; }
    const ck = p.locator('#acceptCookie'); if (await ck.isVisible().catch(() => false)) await ck.click().catch(() => {}); // aviso de cookies ("Ok, Entendi.")
    await user.fill(U);
    await p.locator('input[type="password"]').first().fill(S);
    const sel = p.locator('select').first();
    if (await sel.count()) await sel.selectOption({ label: dom });
    await Promise.all([p.waitForLoadState('domcontentloaded').catch(() => {}), p.locator('input[type="submit"]').first().click()]);
    await p.waitForTimeout(15000);
    const naLogin = await p.locator('input[type="password"]').count() > 0;
    const caminho = new URL(p.url()).pathname;
    const txt = (await p.locator('body').innerText().catch(() => '')).slice(0, 5000);
    if (naLogin) {
      falhas++;
      if (!/Login - Portal RDO/.test(txt)) console.log('entrou: NÃO (continua na tela de login)');
      if (/Login - Portal RDO/.test(txt)) {
        falhas--;
        // 2ª tela: login do próprio Portal RDO (mesmo usuário e senha). Escolhe o Local só se for informado ou se a lista tiver uma única opção.
        console.log('passou pela Plataforma de Acesso Seguro: SIM · agora está na tela "Login - Portal RDO"');
        const caixa = p.locator('.sapMMessageBox, .sapMDialog').first();
        if (await caixa.isVisible().catch(() => false)) {
          const t = (await caixa.innerText()).replace(/\s+/g, ' ').slice(0, 200);
          console.log('caixa de mensagem aberta:', t);
          const okb = caixa.locator('button').filter({ hasText: /^\s*(ok|ok, entendi|entendi|fechar|close)\s*$/i }).first();
          if (await okb.count()) { await okb.click(); await p.waitForTimeout(1000); console.log('  fechei a caixa (botão OK)'); }
        }
        let ops = [];
        try {
          await p.locator(`#portal_rdo---login--selDomains`).click({ timeout: 10000 }); await p.waitForTimeout(2000);
          ops = (await p.locator('.sapMSelectList li').allInnerTexts()).map(x => x.trim()).filter(x => x && !/^- Local do Portal RDO -$/.test(x));
          console.log('opções de "Local do Portal RDO":', ops.join(' | ') || '(nenhuma)');
        } catch (e) { console.log('não consegui abrir a lista de locais:', String(e.message).split('\n')[0].slice(0, 120)); }
        const pedido = (process.env[`LOCAL_${mat}`] || '').trim();
        const local = pedido ? ops.find(o => o.toLowerCase() === pedido.toLowerCase()) : (ops.length === 1 ? ops[0] : '');
        if (!local) {
          console.log(pedido ? `Local "${pedido}" não está na lista; não enviei a 2ª tela.` : 'Mais de uma opção de Local e nenhuma informada; não enviei a 2ª tela.');
          await p.keyboard.press('Escape').catch(() => {}); falhas++; continue;
        }
        await p.locator('.sapMSelectList li').filter({ hasText: local }).first().click(); await p.waitForTimeout(800);
        console.log('Local escolhido:', local);
        await p.locator('#portal_rdo---login--iptLogin-inner').fill(U);
        await p.locator('#portal_rdo---login--iptSenha-inner').fill(S);
        await p.locator('#portal_rdo---login--btnAccept').click();
        let cab = false, txt2 = '';
        for (let k = 0; k < 12 && !cab; k++) { await p.waitForTimeout(5000); txt2 = await p.locator('body').innerText().catch(() => ''); cab = new RegExp(`\\b${mat}\\s*-\\s*${mat}\\b`).test(txt2); }
        const aindaLogin = /Login - Portal RDO/.test(txt2) && await p.locator('#portal_rdo---login--iptSenha-inner').isVisible().catch(() => false);
        console.log('entrou no Portal RDO:', aindaLogin ? 'NÃO' : 'SIM');
        console.log(`cabeçalho mostra "${mat} - ${mat}":`, cab ? 'SIM' : 'NÃO');
        if (!cab) {
          falhas++;
          const curtas2 = txt2.split('\n').map(x => x.trim()).filter(x => x && x.length <= 140 && !/^(Política|Ok, entendi|Termos de Uso)/.test(x));
          console.log('textos curtos na tela:'); curtas2.slice(0, 30).forEach(x => console.log('  ' + x));
        }
        continue;
      }
      const curtas = txt.split('\n').map(x => x.trim()).filter(x => x && x.length <= 140);
      console.log('textos curtos na tela depois do Logon:'); curtas.slice(0, 40).forEach(x => console.log('  ' + x));
    } else {
      console.log('entrou: SIM · página:', caminho);
      // espera o app SAPUI5 carregar o cabeçalho
      let cab = false;
      for (let i = 0; i < 12 && !cab; i++) { await p.waitForTimeout(5000); cab = new RegExp(`\\b${mat}\\s*-\\s*${mat}\\b`).test(await p.locator('body').innerText().catch(() => '')); }
      console.log(`cabeçalho mostra "${mat} - ${mat}":`, cab ? 'SIM' : 'NÃO (não apareceu em 60 s)');
      if (!cab) falhas++;
    }
  } catch (e) { falhas++; console.log('erro:', String(e.message || e).split('\n')[0].slice(0, 200)); }
  finally { await ctx.close(); }
}
await b.close();
console.log(`\nResultado: ${falhas ? falhas + ' matrícula(s) com problema' : 'as duas matrículas entraram'}.`);
process.exit(falhas ? 1 : 0);
