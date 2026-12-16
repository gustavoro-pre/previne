// Conta Azul › Compras › Notas de compra: "Gerar" a compra a partir da NF-e importada (regra da rotina: natureza Uso e consumo, sem "Informar à Receita";
// retorno/remessa/devolução/conserto/bonificação/comodato NÃO são compra).
// MODO=olhar  só lê: lista as notas pendentes (sem compra gerada), lê a natureza da operação no XML, procura no código da tela o endereço que o
//             botão "Gerar" usa e abre o formulário de UMA nota (sem salvar) para registrar os campos. Grava em config_priv/nfe_gerar_plano.
// Repositório público: o log só mostra contagens, nomes de campos e endereços de API (sem fornecedores nem valores).
import admin from 'firebase-admin'; import { caEntrar } from './ca-login.mjs';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore(), MODO = (process.env.MODO || 'olhar').trim().toLowerCase();
const SVC = 'https://services.contaazul.com', TELA = 'https://pro.contaazul.com/#/ca/compras/notas-de-compras';
const molde = u => { try { const x = new URL(u); return x.hostname.replace('.contaazul.com', '') + x.pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id').replace(/\d{6,}/g, ':n') + (x.search ? '?' + [...x.searchParams.keys()].join('&') : ''); } catch { return '?'; } };
const conta = (a, f) => a.reduce((o, x) => { const k = f(x); o[k] = (o[k] || 0) + 1; return o; }, {});
const NAO_COMPRA = /RETORNO|REMESSA|DEVOLU|CONSERTO|BONIFICA|COMODATO|AMOSTRA|DEMONSTRA|EMPRESTIMO|TRANSFER/i;

const ca = await caEntrar();
const vistos = new Set();
ca.p.on('request', r => { const u = r.url(); if (/services\.contaazul\.com/.test(u) && !/\.(js|css|svg|png|woff2?)(\?|$)/.test(u)) vistos.add(r.method() + ' ' + molde(u)); });
await ca.p.waitForTimeout(3000);
await ca.p.evaluate(u => { location.href = u; }, TELA); await ca.p.waitForLoadState('networkidle').catch(() => {}); await ca.p.waitForTimeout(8000);
console.log('chamadas ao abrir a tela:'); for (const v of vistos) console.log('  ', v);
console.log('tela:', ca.onde(), '| hash:', (await ca.p.evaluate(() => location.hash)).replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id'));

// 1) Notas importadas dos últimos 120 dias
const ini = Date.now() - 120 * 864e5, notas = [];
for (let pg = 0; pg < 30; pg++) { // páginas começam em 0
  const r = await ca.api('GET', `${SVC}/app/productinvoice/v1/imported?page=${pg}&pageSize=100&modifiedAfter=${ini}`);
  if (r.status !== 200) { console.log('lista de notas: status', r.status); break; }
  if (pg === 0) console.log('metadados da lista:', JSON.stringify(r.j?._metadata || {}).replace(/[\w.-]+@[\w.-]+/g, '…').slice(0, 300));
  if (pg === 0) console.log('resposta da lista (chaves):', Array.isArray(r.j) ? 'lista ' + r.j.length : Object.keys(r.j || {}).map(k => k + (Array.isArray(r.j[k]) ? '[' + r.j[k].length + ']' : '')).join(','));
  const L = Array.isArray(r.j) ? r.j : (r.j?.items || r.j?.content || r.j?.data || r.j?.itens || Object.values(r.j || {}).find(Array.isArray) || []); notas.push(...L); const tp = r.j?._metadata?.pagination?.totalPages; if (!L.length || (tp != null ? pg + 1 >= tp : L.length < 100)) break;
}
console.log('notas importadas (120 dias):', notas.length, '| status:', JSON.stringify(conta(notas, x => x.status || '?')), '| com compra gerada:', notas.filter(x => x.purchaseId).length);
console.log('campos da nota:', Object.keys(notas[0] || {}).join(','));
{ const r0 = await ca.api('GET', `${SVC}/app/productinvoice/v1/imported?page=1&pageSize=100&modifiedAfter=0`); const L0 = Array.isArray(r0.j) ? r0.j : (r0.j?.data || []); console.log('sem filtro de data: status', r0.status, '| notas', L0.length, '| sem compra gerada', L0.filter(x => !x.purchaseId).length, '| meta', JSON.stringify(r0.j?._metadata || {}).slice(0, 200)); }
// Na tela: quantos botões "Gerar" aparecem e textos das abas/filtros
console.log('botões Gerar na tela:', await ca.p.getByText(/^\s*Gerar\s*$/).count(), '| abas/filtros:', [...new Set((await ca.p.locator('[role=tab], button').allInnerTexts().catch(() => [])).map(t => t.trim().replace(/\s+/g, ' ')).filter(t => t && t.length < 30 && !/\d{3}/.test(t)))].join(' | '));
{ const tipos = {}; for (const x of notas) { const v = x.purchaseId; const k = v === null ? 'null' : typeof v + (typeof v === 'string' ? ':' + (v.length) : typeof v === 'number' ? ':' + (v > 0 ? '>0' : v) : ''); tipos[k] = (tipos[k] || 0) + 1; } console.log('purchaseId (tipo):', JSON.stringify(tipos)); }
const linhasGerar = await ca.p.evaluate(() => [...document.querySelectorAll('tr, [role=row]')].filter(r => [...r.querySelectorAll('button, a, [role=button]')].some(b => /^\s*Gerar\s*$/.test(b.innerText || ''))).map(r => (r.innerText || '').replace(/\s+/g, ' ')));
const numsGerar = linhasGerar.map(t => (t.match(/\b(\d{2,9})\b/g) || []));
console.log('linhas com Gerar:', linhasGerar.length, '| formato:', JSON.stringify(linhasGerar.map(t => t.replace(/[A-Za-zÀ-ú]+/g, 'a').replace(/\d/g, '9').slice(0, 90))));
const casou = numsGerar.map(ns => notas.filter(x => ns.includes(String(x.number))));
console.log('linhas com Gerar × lista: achadas', casou.filter(c => c.length).length, '| com purchaseId', casou.filter(c => c.some(x => x.purchaseId)).length);
for (const [i, c] of casou.entries()) if (c[0]) c[0].naTelaComGerar = true;
// Recarrega a tela capturando a lista que ELA recebe (as 9 com "Gerar" não vêm na consulta do robô)
const daTela = [];
ca.p.on('response', async r => { const u = r.url(); if (/productinvoice\/v\d\/imported\?/.test(u)) { try { const j = await r.json(); const L = Array.isArray(j) ? j : (j.data || []); daTela.push({ q: molde(u) + ' ' + [...new URL(u).searchParams].map(([k, v]) => k + '=' + (k === 'modifiedAfter' ? (isNaN(+v) ? v : new Date(+v).toISOString().slice(0, 10)) : v)).join('&'), L }); } catch {} } });
await ca.p.reload(); await ca.p.waitForLoadState('networkidle').catch(() => {}); await ca.p.waitForTimeout(9000);
for (const d of daTela) console.log('tela pediu:', d.q, '| notas', d.L.length, '| sem compra', d.L.filter(x => !x.purchaseId).length);
const ids = new Set(notas.map(x => x.id)); for (const d of daTela) for (const x of d.L) if (!ids.has(x.id)) { ids.add(x.id); notas.push(x); }
console.log('notas somando as da tela:', notas.length, '| sem compra gerada:', notas.filter(x => !x.purchaseId).length);
for (const dias of [45, 20, 7]) for (let pg = 0; pg < 10; pg++) { const r = await ca.api('GET', `${SVC}/app/productinvoice/v1/imported?page=${pg}&pageSize=100&modifiedAfter=${Date.now() - dias * 864e5}`); const L = r.j?.data || []; const ids2 = new Set(notas.map(x => x.id)); for (const x of L) if (!ids2.has(x.id)) notas.push(x); const tp = r.j?._metadata?.pagination?.totalPages; if (r.status !== 200 || !L.length || tp == null || pg + 1 >= tp) break; }
console.log('notas depois das consultas de 45/20/7 dias:', notas.length, '| sem compra gerada:', notas.filter(x => !x.purchaseId).length);
const pend = notas.filter(x => (!x.purchaseId || x.naTelaComGerar) && x.status !== 'CANCELED');
for (const x of pend) {
  const chave = String(x.invoiceId || '').replace(/^NFe/, '');
  const t = await ca.p.evaluate(async c => { try { const r = await fetch('https://services.contaazul.com/app/invoice/import/purchase/download/' + c + '.xml', { credentials: 'include' }); return r.ok ? r.text() : 'erro ' + r.status; } catch (e) { return 'erro fetch'; } }, chave).catch(() => '');
  x.natOp = (t.match(/<natOp>([^<]*)/) || [])[1] || (t.startsWith('erro') ? t : '?');
  x.cfops = [...new Set([...t.matchAll(/<CFOP>(\d+)/g)].map(m => m[1]))];
  x.itensXml = (t.match(/<det /g) || []).length;
  x.xmlOk = !t.startsWith('erro') && t.length > 100;
  x.ehCompra = x.xmlOk && !NAO_COMPRA.test(x.natOp) && !x.cfops.some(c => /^[567]9/.test(c)); // 59xx/69xx = remessas, retornos e outras saídas
}
console.log('pendentes:', pend.length, '| XML lido:', pend.filter(x => x.xmlOk).length, '| compra:', pend.filter(x => x.ehCompra).length, '| não é compra:', pend.filter(x => x.xmlOk && !x.ehCompra).length);
console.log('CFOPs nas pendentes:', JSON.stringify(conta(pend.flatMap(x => x.cfops), c => c)));

// 2) Endereços que o código da tela usa para "gerar" a compra
const ends = await ca.p.evaluate(async () => {
  const urls = [...new Set(performance.getEntriesByType('resource').map(e => e.name).filter(u => /\.js(\?|$)/.test(u) && /pro\.contaazul\.com|app\.contaazul\.com/.test(u)))];
  const out = new Set();
  for (const u of urls) { let t = ''; try { t = await (await fetch(u)).text(); } catch {} for (const m of t.matchAll(/[`'"]([^`'"\s]{0,80}(productinvoice|invoice\/import|purchase|compra)[^`'"\s]{0,80})[`'"]/gi)) if (/\//.test(m[1]) && m[1].length < 160) out.add(m[1]); }
  return { modulos: urls.length, enderecos: [...out].slice(0, 80) };
});
console.log('módulos lidos:', ends.modulos, '| endereços com compra/nota:', ends.enderecos.length); for (const e of ends.enderecos) console.log('  ', e);

// 3) Abre o "Gerar" de UMA nota de compra (não salva) e registra os campos do formulário
const alvo = ['olhar', 'olhar2'].includes(MODO) ? pend.find(x => x.ehCompra) : null;
if (alvo) {
  const n = String(alvo.number || '');
  const linha = ca.p.locator('tr, [role=row], li').filter({ hasText: n }).first();
  console.log('linha da nota na tela:', await linha.count());
  const bt = (await linha.count()) ? linha.getByText(/^\s*Gerar/i).first() : ca.p.getByText(/^\s*Gerar/i).first();
  if (await bt.count()) {
    await bt.click().catch(e => console.log('clique Gerar falhou'));
    await ca.p.waitForLoadState('networkidle').catch(() => {}); await ca.p.waitForTimeout(7000);
    console.log('depois do Gerar:', (await ca.p.evaluate(() => location.hash)).replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id').replace(/\d{6,}/g, ':n'));
    const form = await ca.p.evaluate(() => {
      const vis = e => !!(e.offsetWidth || e.offsetHeight);
      const lab = [...document.querySelectorAll('label, legend, h1, h2, h3, h4, th')].filter(vis).map(e => e.innerText.trim().replace(/\s+/g, ' ')).filter(t => t && t.length < 50 && !/\d{3}/.test(t));
      const bts = [...document.querySelectorAll('button, [role=button], [role=switch], input[type=checkbox]')].filter(vis).map(e => (e.innerText || e.getAttribute('aria-label') || e.name || e.type || '').trim().replace(/\s+/g, ' ')).filter(t => t && t.length < 40 && !/\d{3}/.test(t));
      const ins = [...document.querySelectorAll('input, select, textarea')].filter(vis).map(e => (e.name || e.id || e.placeholder || e.type || '').slice(0, 40));
      return { rotulos: [...new Set(lab)], botoes: [...new Set(bts)], campos: [...new Set(ins)] };
    });
    console.log('rótulos:', form.rotulos.join(' | ')); console.log('botões:', form.botoes.join(' | ')); console.log('campos:', form.campos.join(' | '));
    // Percorre o assistente sem salvar: escolhe "Uso e consumo" e vai clicando Continuar/Próximo; nunca clica Salvar/Gerar/Concluir/Finalizar.
    const lerTela = () => ca.p.evaluate(() => { const vis = e => !!(e.offsetWidth || e.offsetHeight); const t = s => (s || '').trim().replace(/\s+/g, ' ');
      return { rotulos: [...new Set([...document.querySelectorAll('label, legend, h1, h2, h3, h4, th, [class*=title i]')].filter(vis).map(e => t(e.innerText)).filter(x => x && x.length < 60 && !/\d{3}/.test(x)))],
        botoes: [...new Set([...document.querySelectorAll('button, [role=button], [role=tab]')].filter(vis).map(e => t(e.innerText || e.getAttribute('aria-label'))).filter(x => x && x.length < 40 && !/\d{3}/.test(x)))],
        campos: [...document.querySelectorAll('input, select, textarea')].filter(vis).map(e => (e.getAttribute('aria-label') || e.placeholder || e.name || e.type || '').slice(0, 30)).filter(x => !/^[\w-]{12}$/.test(x)) }; });
    await ca.p.getByText(/^\s*Uso e consumo\s*$/).first().click().catch(() => console.log('não achei "Uso e consumo"'));
    const visiveis = async re => { const L = ca.p.getByRole('button', { name: re }); const n = await L.count(); for (let k = n - 1; k >= 0; k--) if (await L.nth(k).isVisible().catch(() => false)) return L.nth(k); return null; };
    const ultima = async () => { const v = await ca.p.evaluate(() => { const vis = e => !!(e.offsetWidth || e.offsetHeight); const t = s => (s || '').trim().replace(/\s+/g, ' ');
        const rot = e => { const id = e.id && document.querySelector(`label[for="${e.id}"]`); return t(id?.innerText || e.getAttribute('aria-label') || e.closest('[class*=field i], [class*=form-group i], [class*=control i]')?.querySelector('label')?.innerText || e.placeholder || e.name || e.type).slice(0, 40); };
        const raiz = [...document.querySelectorAll('[class*=rollover i], [role=dialog], [class*=modal i]')].filter(e => vis(e) && e.querySelectorAll('input, button').length > 3).sort((a, b) => b.querySelectorAll('*').length - a.querySelectorAll('*').length)[0] || document.body;
        const msgs = [...document.querySelectorAll('[class*=error i], [class*=toast i], [class*=alert i], [class*=feedback i], [role=alert], [class*=message i], [class*=invalid i]')].filter(vis).map(e => t(e.innerText)).filter(x => x && x.length < 200).map(x => x.replace(/\d/g, '9'));
        return { rotulos: [...new Set([...raiz.querySelectorAll('label, legend, h1, h2, h3, h4, th, [class*=title i]')].filter(vis).map(e => t(e.innerText)).filter(x => x && x.length < 60 && !/\d{4}/.test(x)))].join(' | '),
          campos: [...raiz.querySelectorAll('input, select, textarea')].filter(vis).map(e => rot(e) + '=' + (e.type === 'checkbox' || e.type === 'radio' ? (e.checked ? '[x]' : '[ ]') : t(e.value).replace(/\d/g, '9').slice(0, 40))).join(' | '),
          botoes: [...new Set([...raiz.querySelectorAll('button, [role=button], [role=switch]')].filter(vis).map(e => t(e.innerText || e.getAttribute('aria-label')) + (e.disabled ? '(desab.)' : '') + (e.getAttribute('aria-checked') ? '[' + e.getAttribute('aria-checked') + ']' : '')).filter(x => x && x.length < 50))].join(' | '), msgs: [...new Set(msgs)].join(' | '), linhasProd: [...raiz.querySelectorAll('tr')].filter(r => /Material de Uso|Produto encontrado|Novo produto/i.test(r.innerText)).length, confirmados: [...raiz.querySelectorAll('tr')].filter(r => /Confirmado|✓|check/i.test(r.innerText + r.className)).length }; });
      return v; };
    const rede = []; ca.p.on('response', async r => { if (/item\/[^/]+\/exists/.test(r.url())) rede.push('exists → ' + (await r.text().catch(() => '?')).replace(/\d{4,}/g, '9').slice(0, 200)); });
    ca.p.on('response', r => { if (/contaazul/.test(r.url()) && !/\.(js|css|png|svg|woff2?)(\?|$)/.test(r.url())) rede.push(r.request().method() + ' ' + r.status() + ' ' + molde(r.url())); });
    ca.p.on('console', m => { if (['error', 'warning'].includes(m.type())) rede.push('console.' + m.type() + ': ' + m.text().replace(/\d{3,}/g, '9').slice(0, 300)); });
    ca.p.on('pageerror', e => rede.push('pageerror: ' + String(e.message).slice(0, 300)));
    const escritas = []; ca.p.on('request', r => { if (!['GET', 'OPTIONS'].includes(r.method()) && /services\.contaazul/.test(r.url())) escritas.push(r.method() + ' ' + molde(r.url())); });
    for (let passo = 1; passo <= 6; passo++) {
      if (MODO === 'olhar2') { // em cada produto da nota, escolhe "Material de Uso e Consumo" (não cadastra produto novo)
        const ops = ca.p.getByRole('button', { name: /^\s*Material de Uso e Consumo\s*$/i }); const n = await ops.count(); let cl = 0;
        const estado = async () => ca.p.evaluate(() => [...document.querySelectorAll('button')].filter(b => /^(Produto encontrado|Buscar produto|Novo produto|Material de Uso e Consumo)$/i.test((b.innerText || '').trim())).map(b => (b.innerText || '').trim().slice(0, 8) + ':' + [b.getAttribute('aria-pressed'), b.getAttribute('aria-selected'), /active|selected|primary|checked/i.test(b.className) ? 'ativo' : ''].filter(Boolean).join('/')).join(', '));
        console.log(`passo ${passo} opções antes:`, await estado());
        const info = await ca.p.evaluate(() => { const t = s => (s || '').trim().replace(/\s+/g, ' ');
          const bs = [...document.querySelectorAll('button')].filter(b => b.offsetWidth && /^(Confirmar|Confirmar todos|Novo produto|Material de Uso e Consumo)$/i.test(t(b.innerText)));
          const aviso = [...document.querySelectorAll('p, span, div')].find(e => e.offsetWidth && /^Confira se todos/.test(t(e.innerText)) && e.children.length < 3);
          const linha = bs.find(b => t(b.innerText) === 'Confirmar')?.closest('tr, [class*=row i], li');
          return { aviso: t(aviso?.innerText).slice(0, 300), botoes: bs.map(b => t(b.innerText) + ' <' + b.tagName.toLowerCase() + ' class="' + String(b.className).slice(0, 80) + '" disabled=' + b.disabled + ' aria=' + (b.getAttribute('aria-disabled') || '') + ' type=' + b.type + '>'),
            linha: linha ? linha.outerHTML.replace(/\d{3,}/g, '9').replace(/\s+/g, ' ').slice(0, 1500) : '-' }; });
        const ins = await ca.p.evaluate(() => [...document.querySelectorAll('input, select, textarea')].filter(e => e.offsetWidth).map(e => { let p = e, txt = ''; for (let k = 0; k < 5 && p && !txt; k++) { p = p.parentElement; txt = (p?.querySelector('label, b, legend')?.innerText || '').trim(); } return (txt || '?').replace(/\s+/g, ' ').slice(0, 40) + ' :: ' + e.outerHTML.replace(/value="[^"]*"/, 'value="…"').replace(/\s+/g, ' ').slice(0, 260); }));
        for (const x of ins) console.log('  input:', x);
        console.log('  aviso:', info.aviso); for (const b of info.botoes) console.log('  botão:', b); console.log('  linha do produto (html):', info.linha);
        const caixa = await ca.p.evaluate(() => [...document.querySelectorAll('.ds-slimbox')].filter(e => e.offsetWidth).map(e => (e.innerText || '').trim().replace(/\s+/g, ' ').replace(/\d{4,}/g, '9').slice(0, 600)));
        caixa.forEach((x, i) => console.log('  caixa ' + i + ':', x)); rede.splice(0);
        if (passo >= 2 && caixa.some(x => /Buscar produto/.test(x))) { // explora "Buscar produto"
          const bb = ca.p.getByRole('button', { name: /^\s*Buscar produto\s*$/ }).first(); await bb.click().catch(() => {}); await ca.p.waitForTimeout(2500);
          const c2 = await ca.p.evaluate(() => [...document.querySelectorAll('.ds-slimbox')].filter(e => e.offsetWidth).map(e => (e.innerText || '').trim().replace(/\s+/g, ' ').replace(/\d{4,}/g, '9').slice(0, 600)));
          c2.forEach((x, i) => console.log('  buscar: caixa ' + i + ':', x));
          const ins2 = await ca.p.evaluate(() => [...document.querySelectorAll('.ds-slimbox input, .ds-slimbox button')].filter(e => e.offsetWidth).map(e => e.tagName + ' ' + (e.placeholder || e.innerText || '').trim().slice(0, 40) + ' ' + String(e.className).slice(0, 60)));
          console.log('  buscar: controles:', ins2.join(' | '));
          const nomeP = (caixa[0] || '').split(' Código')[0].trim();
          const opsVis = () => ca.p.evaluate(() => [...document.querySelectorAll('.ds-select__item, [role=option], .ds-dropdown li, .ds-select__menu li, [class*=select__option i], [class*=dropdown-item i]')].filter(e => e.offsetWidth).map(e => (e.innerText || '').trim().replace(/\s+/g, ' ').replace(/\d{5,}/g, '9').slice(0, 90)));
          const codP = await ca.p.evaluate(() => { const x = [...document.querySelectorAll('.ds-slimbox')].filter(e => e.offsetWidth)[0]; const m = (x?.innerText || '').replace(/\s+/g, ' ').match(/Código (\S+)/); return m ? m[1] : ''; });
          const opcoes = () => ca.p.evaluate(() => [...document.querySelectorAll('[data-option-label-content]')].filter(e => e.offsetWidth).map(e => (e.innerText || '').trim().replace(/\s+/g, ' ')));
          const sels = ca.p.locator('.ds-slimbox button.ds-select-toggle');
          const escolher = async (k, digitar, filtro, rot) => { const sb = sels.nth(k); if (!await sb.isVisible().catch(() => false)) { console.log('  buscar: ' + rot + ' sem select'); return false; }
            if (!await sb.isEnabled().catch(() => false)) { console.log('  buscar: ' + rot + ' desabilitado =', (await sb.innerText().catch(() => '')).trim().slice(0, 60)); return false; }
            await sb.click().catch(() => {}); await ca.p.waitForTimeout(2000); if (digitar) { await ca.p.keyboard.type(digitar, { delay: 50 }).catch(() => {}); await ca.p.waitForTimeout(3000); }
            const os = await opcoes(); const i = os.findIndex(filtro); console.log(`  buscar: ${rot}: ${os.length} opções | ` + os.slice(0, 8).map(x => x.replace(/\d{5,}/g, '9').slice(0, 70)).join(' || ') + ` | escolhida: ${i}`);
            if (i < 0) { await ca.p.keyboard.press('Escape').catch(() => {}); return false; }
            const ok = await ca.p.evaluate(i => { const e = [...document.querySelectorAll('[data-option-label-content]')].filter(e => e.offsetWidth)[i]; if (!e) return 'sem elemento'; const alvo = e.closest('li, [role=option], button, a, [class*=item i], [class*=option i]') || e; for (const ev of ['mousedown', 'mouseup', 'click']) alvo.dispatchEvent(new MouseEvent(ev, { bubbles: true, cancelable: true, view: window })); return alvo.tagName + '.' + String(alvo.className).slice(0, 50); }, i);
            console.log('  buscar: cliquei em', ok, '→', (await sb.innerText().catch(() => '')).trim().replace(/\d{5,}/g, '9').slice(0, 60)); await ca.p.waitForTimeout(1500); return true; };
          const nU = s => s.toUpperCase().replace(/\s+/g, ' ').trim();
          const sku = x => (x.match(/SKU: (\S+)$/) || [])[1] || ''; const nomeO = x => nU(x.replace(/SKU:.*$/, ''));
          await escolher(0, nomeP.split(' ')[0], x => sku(x) === codP && nomeO(x) === nU(nomeP), 'produto (nome+SKU)')
            || await escolher(0, codP, x => sku(x) === codP, 'produto (SKU)')
            || await escolher(0, nomeP.split(' ')[0], x => nU(x).replace(/SKU:.*$/, '').trim() === nU(nomeP), 'produto (nome)');
          const est2 = await ca.p.evaluate(() => [...document.querySelectorAll('.ds-slimbox button.ds-select-toggle')].filter(e => e.offsetWidth).map(e => (e.innerText || '').trim().replace(/\d{5,}/g, '9').slice(0, 60) + (e.disabled ? '(desab.)' : '')));
          console.log('  buscar: selects após produto:', est2.join(' | '));
          for (let k = 1; k < await sels.count(); k++) { const tx = (await sels.nth(k).innerText().catch(() => '')).trim(); if (tx && tx !== 'Selecione') continue;
            if (est2.length && k === (await sels.count()) - 1) await escolher(k, '1556', x => /^1556/.test(x), 'CFOP'); else await escolher(k, '', x => /^101\b/.test(x), 'select ' + k + ' (CSOSN 101)'); }
          const c3 = await ca.p.evaluate(() => [...document.querySelectorAll('.ds-slimbox')].filter(e => e.offsetWidth).map(e => (e.innerText || '').trim().replace(/\s+/g, ' ').replace(/\d{5,}/g, '9').slice(0, 600)));
          console.log('  buscar: depois:', c3[1] || '-');
          const cf1 = ca.p.getByRole('button', { name: /^\s*Confirmar\s*$/ }).first(); if (await cf1.isEnabled().catch(() => false)) { await cf1.click().catch(() => {}); await ca.p.waitForTimeout(3500); const v = await ultima(); console.log('  buscar: confirmei → mensagens:', v.msgs || '-', '| escritas:', escritas.splice(0).join(', ') || '-'); for (const x of rede.splice(0)) console.log('  rede:', x);
            const c4 = await ca.p.evaluate(() => [...document.querySelectorAll('.ds-slimbox')].filter(e => e.offsetWidth).map(e => (e.innerText || '').trim().replace(/\s+/g, ' ').replace(/\d{5,}/g, '9').slice(0, 300))); console.log('  buscar: tela após confirmar:', c4.join(' ## ')); console.log('  buscar: botões:', v.botoes);
            console.log('  buscar: códigos (tamanho) nota/escolhido:', codP.length, '/', (c3[1] || '').match(/Código (\S+)/)?.[1]?.length);
            const ct2 = await ca.p.evaluate(() => [...document.querySelectorAll('h1, h2, h3, h4, p, span')].filter(e => e.offsetWidth && /confirmad|conclus|import/i.test(e.innerText || '') && (e.innerText || '').length < 160).map(e => e.innerText.trim()).slice(0, 6).join(' | '));
            console.log('  concluir: texto:', ct2);
            const ctr = await ca.p.evaluate(() => { const r = [...document.querySelectorAll('[class*=rollover i], [role=dialog]')].filter(e => e.offsetWidth).sort((a, b) => b.querySelectorAll('*').length - a.querySelectorAll('*').length)[0] || document.body;
              return [...r.querySelectorAll('input, button, select, textarea, [role=switch]')].filter(e => e.offsetWidth).map(e => { let p = e, txt = ''; for (let k = 0; k < 4 && p && !txt; k++) { p = p.parentElement; txt = (p?.querySelector('label')?.innerText || '').trim(); } return (txt || '?').replace(/\s+/g, ' ').slice(0, 30) + ' :: ' + e.tagName + (e.type ? '[' + e.type + ']' : '') + ' ' + ((e.type === 'checkbox' || e.type === 'radio') ? (e.checked ? 'X' : 'o') : (e.value || e.innerText || '').trim().replace(/\d{5,}/g, '9').slice(0, 50)) + (e.disabled ? ' (desab.)' : ''); }); });
            for (const x of ctr.filter(x => !/^\? :: BUTTON\[button\] (Gerar|Vincular|)$/.test(x))) console.log('  concluir: controle:', x);
            // abre a compra (o aviso diz para conferir e salvar): registra o formulário SEM salvar
            const bc = ca.p.getByRole('button', { name: /^\s*Concluir importação\s*$/ }).last(); escritas.splice(0);
            if (await bc.isEnabled().catch(() => false)) { await bc.click().catch(() => {}); await ca.p.waitForLoadState('networkidle').catch(() => {}); await ca.p.waitForTimeout(8000);
              console.log('  compra: url', molde(ca.p.url()).replace(/#.*/, ''), '| hash', (new URL(ca.p.url()).hash || '').replace(/[0-9a-f-]{20,}|\d{4,}/gi, ':id'), '| escritas:', escritas.splice(0).join(', ') || '-');
              const form = await ca.p.evaluate(() => { const vis = e => !!(e.offsetWidth || e.offsetHeight); const t = s => (s || '').trim().replace(/\s+/g, ' ');
                const rot = e => { let p = e, x = ''; for (let k = 0; k < 5 && p && !x; k++) { p = p.parentElement; x = t(p?.querySelector('label')?.innerText); } return (x || e.getAttribute('aria-label') || e.placeholder || '?').slice(0, 40); };
                const seguro = r => /categoria|conta|forma|venc|parcela|condi|situa|natureza|centro|financeiro|receita|competência|data|repeti|pagamento|nota|tipo|frete|desconto/i.test(r);
                return [...document.querySelectorAll('input, select, textarea, button.ds-select-toggle, [role=switch]')].filter(vis).map(e => { const r = rot(e); const v = (e.type === 'checkbox' || e.type === 'radio') ? (e.checked ? '[x]' : '[ ]') : t(e.value || e.innerText); return r + ' = ' + (seguro(r) ? v.replace(/\d{5,}/g, '9').slice(0, 50) : (v ? '(preenchido)' : '(vazio)')) + (e.disabled ? ' (desab.)' : ''); }); });
              for (const x of form) console.log('  compra: campo:', x);
              const forn = String(alvo?.fornecedor || alvo?.recipient || alvo?.issuerName || 'ZZZZ').split(/\s+/).filter(t => t.length > 3);
              const pag = await ca.p.evaluate(f => { const el = [...document.querySelectorAll('*')].filter(e => e.offsetWidth && e.children.length < 40 && /À vista/.test(e.innerText || '') && /Editar parcelas/.test(e.innerText || '')).sort((a, b) => a.querySelectorAll('*').length - b.querySelectorAll('*').length)[0];
                if (!el) return '-'; let c = el; for (let k = 0; k < 3 && c.parentElement; k++) c = c.parentElement;
                return (c.innerText || '').split('\n').map(l => l.trim()).filter(l => l && !f.some(t => l.toUpperCase().includes(t.toUpperCase())) && !/LTDA/i.test(l)).map(l => l.replace(/\d{5,}/g, '9')).join(' ¶ ').slice(0, 1500); }, forn);
              console.log('  compra: pagamento:', pag);
              const bts = await ca.p.evaluate(() => [...new Set([...document.querySelectorAll('button')].filter(e => e.offsetWidth && !e.classList.contains('ds-select-toggle')).map(e => (e.innerText || '').trim().replace(/\s+/g, ' ')).filter(x => x && x.length < 40 && !/\d{3,}/.test(x)))].join(' | '));
              console.log('  compra: botões:', bts);
              const tit = await ca.p.evaluate(() => [...document.querySelectorAll('h1, h2, h3, h4, legend, .ds-slimbox-header')].filter(e => e.offsetWidth).map(e => (e.innerText || '').trim().replace(/\s+/g, ' ')).filter(x => x && x.length < 50 && !/\d{3,}|LTDA/.test(x)).join(' | '));
              console.log('  compra: seções:', tit); }
            for (const x of rede.splice(0)) console.log('  rede:', x); }
          break;
          const nb = ca.p.getByRole('button', { name: /^\s*Novo produto\s*$/ }).first(); await nb.click().catch(() => {}); await ca.p.waitForTimeout(1500); rede.splice(0);
        }
        const cfs = ca.p.getByRole('button', { name: /^\s*Confirmar\s*$/ }); const nc = await cfs.count();
        for (let k = 0; k < nc; k++) if (await cfs.nth(k).isVisible().catch(() => false) && await cfs.nth(k).isEnabled().catch(() => false)) { await cfs.nth(k).click().catch(() => {}); cl++; await ca.p.waitForTimeout(3000); }
        if (cl) { await ca.p.waitForTimeout(2000); const dlg = await ca.p.evaluate(() => [...document.querySelectorAll('[role=dialog], [class*=modal i], [class*=popover i]')].filter(e => e.offsetWidth).map(e => (e.innerText || '').trim().replace(/\s+/g, ' ').replace(/\d/g, '9').slice(0, 200)).join(' || ')); console.log('  janelas abertas:', dlg || '-'); for (const x of rede.splice(0)) console.log('  rede:', x); const v = await ultima(); console.log(`passo ${passo}: cliquei "Confirmar" da linha ${cl}x | opções depois:`, await estado()); console.log('  campos:', v.campos); console.log('  botões:', v.botoes); console.log('  mensagens:', v.msgs || '-', '| escritas:', escritas.splice(0).join(', ') || '-'); }
      }
      const ct = MODO === 'olhar2' ? await visiveis(/^\s*Confirmar todos/i) : null;
      const bt = await visiveis(/^\s*(Continuar|Próximo|Avançar)\s*$/i);
      const alvoBt = (ct && await ct.isEnabled().catch(() => false)) ? ct : (bt && await bt.isEnabled().catch(() => false)) ? bt : null;
      if (!alvoBt) { const v = await ultima(); console.log(`passo ${passo}: parei (sem Continuar/Confirmar todos). rótulos:`, v.rotulos); console.log('  campos:', v.campos); console.log('  botões:', v.botoes); break; }
      const nome = (await alvoBt.innerText().catch(() => '')).trim(); await alvoBt.click().catch(() => {}); await ca.p.waitForLoadState('networkidle').catch(() => {}); await ca.p.waitForTimeout(6000);
      const v = await ultima(); console.log(`passo ${passo} (cliquei "${nome}") rótulos:`, v.rotulos); console.log('  campos:', v.campos); console.log('  botões:', v.botoes); console.log('  mensagens:', v.msgs || '-', '| linhas de produto:', v.linhasProd, '| confirmadas:', v.confirmados, '| escritas:', escritas.splice(0).join(', ') || '-');
      if (passo >= 3 && /Confirmar todos/.test(nome)) break;
    }
  } else console.log('botão Gerar não encontrado na tela');
}
console.log('chamadas que a tela fez:'); for (const v of vistos) console.log('  ', v);
await db.doc('config_priv/nfe_gerar_plano').set({ geradoEm: new Date().toISOString(), enderecos: ends.enderecos, chamadas: [...vistos],
  pendentes: pend.map(x => ({ invoiceId: x.invoiceId, numero: x.number, serie: x.serie, fornecedor: x.recipient || x.issuerName || '', valor: x.value, emissao: x.emission || null, status: x.status, natOp: x.natOp, cfops: x.cfops, itens: x.itensXml, ehCompra: x.ehCompra })) });
console.log('plano gravado (config_priv/nfe_gerar_plano). Nada foi salvo no Conta Azul.');
// MODO=propor: lista para o OK do Gustavo (Financeiro › Aprovações). Categoria sugerida pelo CFOP/fornecedor (ele pode recusar e corrigir).
if (MODO === 'propor') {
  const sem = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  const cat = x => { const f = sem(x.recipient || x.issuerName); if (x.cfops.includes('5656') || x.cfops.includes('6656') || /POSTO|COMBUST|PETRO/.test(f)) return '3.2.2.04.019 COMBUSTÍVEIS E LUBRIFICANTES';
    if (/UNIFORM|CALCAD|EPI|SEGURANCA/.test(f)) return '3.2.2.04.025 UNIFORMES E EQUIP SEGURANÇA'; if (/ELETRIC|ILUMINA|CONDUTOR|CABOS|MATERIAL ELET/.test(f)) return '3.1.1.01.001 MATÉRIA-PRIMA P/ PREST. SERVIÇOS';
    if (/SUPERMERC|MERCADO|PADARIA|ALIMENT/.test(f)) return '3.2.2.04.024 COPA E COZINHA'; return '3.2.2.04.016 MATERIAL DE USO E CONSUMO (conferir)'; };
  const lista = pend.filter(x => x.ehCompra).sort((a, b) => (a.emission || 0) - (b.emission || 0));
  const dt = v => v ? new Date(v).toISOString().slice(0, 10).split('-').reverse().join('/') : '';
  const brl = v => 'R$ ' + Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
  const det = [`GERAR COMPRA (${lista.length}) — natureza Uso e consumo, sem "Informar à Receita":`, ...lista.map(x => `• ${dt(x.emission)} · ${x.recipient || x.issuerName || '?'} · NF ${x.serie || ''}-${x.number} · ${brl(x.value)} · ${x.natOp || ''} → ${cat(x)}`),
    ...(pend.filter(x => !x.ehCompra).length ? ['', 'NÃO É COMPRA (o robô não gera):', ...pend.filter(x => !x.ehCompra).map(x => `• ${dt(x.emission)} · ${x.recipient || '?'} · NF ${x.number} · ${brl(x.value)} · ${x.natOp || ''}`)] : [])].join('\n');
  const id = 'nfe_gerar_' + new Date().toISOString().slice(0, 10);
  const ant = (await db.doc('fin_aprov/' + id).get()).data();
  if (ant && ant.status !== 'pendente') console.log('lista de hoje já foi decidida: não alterei');
  else { await db.doc('fin_aprov/' + id).set({ dia: id.slice(-10), criadoEm: new Date().toISOString(), titulo: `Notas de compra: gerar ${lista.length} compra(s)`, det, fornecedor: 'Vários', valor: lista.reduce((t, x) => t + (+x.value || 0), 0), venc: '', categoria: '',
      motivo: 'Gerar compra a partir da NF-e importada precisa do seu OK (lista inteira).', acao: 'Com o seu OK o robô faz o "Gerar" de cada nota: natureza Uso e consumo, confirma os produtos da nota (fica gravada a ligação produto da nota → produto/“Material de Uso e Consumo” no Conta Azul), categoria indicada, sem "Informar à Receita". Vencimento e parcelas como vierem na nota. Se algo na tela fugir do esperado, ele para sem concluir.',
      status: 'pendente', ids: lista.map(x => x.id), notas: lista.map(x => ({ id: x.id, invoiceId: x.invoiceId, numero: x.number, serie: x.serie, fornecedor: x.recipient || '', valor: x.value, emissao: x.emission || null, categoria: cat(x) })), origem: 'robô ca-gerar' });
    console.log('lista gravada em fin_aprov/' + id + ':', lista.length, 'notas'); }
}
await ca.fechar();
