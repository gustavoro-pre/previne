// RHiD (somente leitura): abre a tela de espelho de ponto e lista os campos, botões e chamadas de API (só caminhos, sem dados).
import { chromium } from 'playwright';
const U = process.env.RHID_USUARIO, S = process.env.RHID_SENHA;
const b = await chromium.launch(); const ctx = await b.newContext({ locale: 'pt-BR', acceptDownloads: true }); const p = await ctx.newPage();
const chamadas = new Set();
p.on('request', r => { const u = new URL(r.url()); if (/rhid\.com\.br/.test(u.host) && /api|svc|report/i.test(u.pathname)) chamadas.add(r.method() + ' ' + u.pathname + ' ?' + [...u.searchParams.keys()].join(',')); });
await p.goto('https://www.rhid.com.br/v2/#/login', { waitUntil: 'networkidle' });
await p.locator('input[type="email"], input[type="text"]').first().fill(U); await p.locator('input[type="password"]').first().fill(S);
await p.getByRole('button', { name: /entrar/i }).click(); await p.waitForTimeout(8000);
for (const rota of ['espelho_ponto', 'processamento_espelho']) {
  chamadas.clear();
  await p.goto('https://www.rhid.com.br/v2/#/' + rota, { waitUntil: 'networkidle' }); await p.waitForTimeout(5000);
  const info = await p.evaluate(() => {
    const vis = e => e.offsetParent !== null;
    const lab = e => (e.getAttribute('placeholder') || e.getAttribute('ng-model') || e.getAttribute('name') || e.id || e.type || '').slice(0, 60);
    return {
      campos: [...document.querySelectorAll('input,select,textarea')].filter(vis).map(e => e.tagName.toLowerCase() + ':' + (e.type || '') + ':' + lab(e)),
      botoes: [...document.querySelectorAll('button,a.btn,[ng-click]')].filter(vis).map(e => ((e.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 40) + ' {' + (e.getAttribute('ng-click') || '').slice(0, 60) + '}')).filter(t => t.length > 3),
      rotulos: [...document.querySelectorAll('label')].filter(vis).map(e => e.innerText.trim().slice(0, 40)).filter(Boolean),
    };
  });
  console.log('== ' + rota);
  console.log('campos:', info.campos.join(' | ').slice(0, 1500));
  console.log('rótulos:', [...new Set(info.rotulos)].join(' | ').slice(0, 800));
  console.log('botões:', [...new Set(info.botoes)].join(' | ').slice(0, 1500));
  console.log('chamadas:', [...chamadas].join(' ; ').slice(0, 1500));
}
await b.close();
