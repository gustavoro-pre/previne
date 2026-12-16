// NOTAS DE COMPRA — MODO gerar: faz o "Gerar" de cada nota que passou na checagem (config_priv/nfe_gerar_dup, ok=true).
// Assistente: natureza "Uso e consumo" (Gerar Financeiro marcado) → produtos: usa o produto JÁ cadastrado de mesmo nome (e código),
// senão "Novo produto" (Material de Uso e Consumo, CSOSN 101, CFOP 1556) → Concluir importação → compra: Categoria de despesa do histórico → Salvar.
// Para na 2ª falha seguida. Log: só contagens e posição (repositório público). Resultado em config_priv/nfe_gerar_res e no lote do portal.
import admin from 'firebase-admin'; import { caEntrar } from './ca-login.mjs';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore(), MAX = process.env.MAX === '0' ? 0 : +(process.env.MAX || 40);
const TELA = 'https://pro.contaazul.com/#/ca/compras/notas-de-compras';
const dup = (await db.doc('config_priv/nfe_gerar_dup').get()).data() || {}, plano = (await db.doc('config_priv/nfe_gerar_plano').get()).data() || {};
if (Date.now() - Date.parse(dup.geradoEm || 0) > 2 * 3600e3) { console.log('checagem com mais de 2 h: rode o modo dup/gerar inteiro'); process.exit(0); }
const resAnt = (await db.doc('config_priv/nfe_gerar_res').get()).data() || { notas: {} };
const lote = (await db.doc('fin_aprov/nfe_gerar_2026-12-16').get()).data() || {};
const loteAprovado = lote.status !== 'recusado'; // Gustavo deu o de acordo na lista em 16/12 (mensagem); o relatório antigo voltava o status para pendente
if (loteAprovado) for (const n of (lote.notas || [])) { const d = dup.notas?.[n.invoiceId];
  if (d && !d.ok && /sem histórico de categoria/.test(d.motivo || '') && n.categoria && !/conferir/i.test(n.categoria)) Object.assign(d, { ok: true, categoria: n.categoria.replace(/^([\d.]+)\s+/, '$1 - '), origem: 'categoria sugerida na lista aprovada' }); }
console.log('lote do portal:', lote.status || '-', '| categorias da lista aprovada usadas:', Object.values(dup.notas || {}).filter(d => d.origem === 'categoria sugerida na lista aprovada').length);
const tent = x => resAnt.notas?.[x.invoiceId]?.tentativas || (resAnt.notas?.[x.invoiceId]?.status === 'falha' ? 1 : 0);
const fila = (plano.pendentes || []).filter(x => dup.notas?.[x.invoiceId]?.ok && resAnt.notas?.[x.invoiceId]?.status !== 'gerada' && tent(x) < 2).sort((a, b) => tent(a) - tent(b)).slice(0, MAX);
console.log('notas para gerar:', fila.length);
// Relatório no portal (Financeiro › Aprovações): o que foi gerado e o que ficou, com o motivo
async function relatorio(res) {
  const dt = v => v ? new Date(v).toISOString().slice(0, 10).split('-').reverse().join('/') : '';
  const brlR = v => 'R$ ' + Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
  const L = x => `• ${dt(x.emissao)} · ${x.fornecedor || '?'} · NF ${x.serie ?? ''}-${x.numero} · ${brlR(x.valor)}`;
  const ger = Object.values(res.notas || {}).filter(x => x.status === 'gerada');
  const ficou = (plano.pendentes || []).filter(x => res.notas?.[x.invoiceId]?.status !== 'gerada').map(x => ({ ...x, motivo: res.notas?.[x.invoiceId]?.status === 'falha' ? 'o robô não conseguiu: ' + res.notas[x.invoiceId].motivo : (dup.notas?.[x.invoiceId]?.motivo || 'não analisada') }));
  const det = [`GERADAS (${ger.length}) — Uso e consumo, Gerar Financeiro, categoria pelo histórico do fornecedor:`, ...ger.map(x => L(x) + ' → ' + (x.categoria || '')), '',
    `FICARAM DE FORA (${ficou.length}):`, ...ficou.map(x => L(x) + ' → ' + x.motivo)].join('\n');
  const id = 'nfe_gerar_' + new Date().toISOString().slice(0, 10);
  const ant = (await db.doc('fin_aprov/' + id).get()).data() || {};
  await db.doc('fin_aprov/' + id).set({ ...ant, dia: id.slice(-10), titulo: `Notas de compra: ${ger.length} compra(s) gerada(s), ${ficou.length} ficaram de fora`, det, status: ant.status === 'recusado' ? 'recusado' : (ant.decididoPor || ['aprovado', 'feito'].includes(ant.status)) ? (ficou.some(x => x.ehCompra) ? 'aprovado' : 'feito') : (ficou.length ? 'pendente' : 'feito'),
    motivo: 'Resultado do Gerar (pedido do Gustavo em 16/12: gerar todas, conferindo duplicidade).', acao: ficou.length ? 'As que ficaram de fora precisam de decisão sua (ou gerar na mão na tela Notas de compra).' : 'Nada a fazer.',
    fornecedor: 'Vários', valor: ger.reduce((t, x) => t + (+x.valor || 0), 0), origem: ant.origem || 'robô ca-gerar', atualizadoEm: new Date().toISOString() });
  console.log('relatório no portal: geradas', ger.length, '| de fora', ficou.length);
}
if (!fila.length) { await relatorio(resAnt); process.exit(0); }
const sem = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const brl = v => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ca = await caEntrar(); const p = ca.p;
const escritas = []; p.on('request', r => { if (!['GET', 'OPTIONS', 'HEAD'].includes(r.method()) && /services\.contaazul/.test(r.url())) escritas.push(r.method() + ' ' + r.url().replace(/^https:\/\/services\.contaazul\.com/, '').replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id').replace(/\d{4,}/g, ':n').replace(/\?.*/, '')); });
const espera = ms => p.waitForTimeout(ms);
const msgs = () => p.evaluate(() => [...new Set([...document.querySelectorAll('[class*=toast i], [class*=alert i], [role=alert], [class*=feedback i], [class*=error i], [class*=invalid i]')].filter(e => e.offsetWidth).map(e => (e.innerText || '').trim().replace(/\s+/g, ' ')).filter(x => x && x.length < 150))].map(x => x.replace(/\d{4,}/g, '9')).join(' | '));
const opcoes = () => p.evaluate(() => [...document.querySelectorAll('[data-option-label-content]')].filter(e => e.offsetWidth).map(e => (e.innerText || '').trim().replace(/\s+/g, ' ')));
const clicaOpcao = i => p.evaluate(i => { const e = [...document.querySelectorAll('[data-option-label-content]')].filter(e => e.offsetWidth)[i]; if (!e) return false; const a = e.closest('li, [role=option], button, a, [class*=item i], [class*=option i]') || e; for (const ev of ['mousedown', 'mouseup', 'click']) a.dispatchEvent(new MouseEvent(ev, { bubbles: true, cancelable: true, view: window })); return true; }, i);
// abre um select (botão ds-select-toggle), digita (opcional), escolhe a 1ª opção que passa no filtro
async function escolher(botao, digitar, filtro) {
  if (!await botao.isVisible().catch(() => false) || !await botao.isEnabled().catch(() => false)) return false;
  await botao.click().catch(() => {}); await espera(1500);
  if (digitar) { await p.keyboard.type(digitar, { delay: 40 }).catch(() => {}); await espera(3000); }
  const os = await opcoes(); const i = os.findIndex(filtro);
  if (i < 0) { await p.mouse.click(3, 3).catch(() => {}); await espera(600); return false; }
  await clicaOpcao(i); await espera(1500); return true;
}
async function abrirTela() { await p.evaluate(u => { location.href = u; }, 'https://pro.contaazul.com/#/ca/inicio').catch(() => {}); await espera(2500); await p.evaluate(u => { location.href = u; }, TELA); await p.waitForLoadState('networkidle').catch(() => {}); await espera(7000); }
// período da lista (mês): lê o rótulo "Mês de AAAA" e anda com as setas vizinhas
const MESES = ['JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];
async function irParaMes(aaaamm) {
  for (let k = 0; k < 14; k++) {
    const r = await p.evaluate(() => { const b = [...document.querySelectorAll('button, span, div')].filter(e => e.offsetWidth && e.children.length <= 2 && /^[A-Za-zçÇ]+ de \d{4}$/.test((e.innerText || '').trim())); return b.length ? b[b.length - 1].innerText.trim() : ''; });
    const m = sem(r).match(/^(\w+) DE (\d{4})$/); if (!m) return 'sem período';
    const atual = m[2] + '-' + String(MESES.indexOf(m[1]) + 1).padStart(2, '0'); if (atual === aaaamm) return 'ok';
    const dir = aaaamm < atual ? 0 : 1;
    const ok = await p.evaluate(({ dir }) => { const lb = [...document.querySelectorAll('button, span, div')].filter(e => e.offsetWidth && e.children.length <= 2 && /^[A-Za-zçÇ]+ de \d{4}$/.test((e.innerText || '').trim())).pop();
      let c = lb; for (let k = 0; k < 4 && c; k++) { const bs = [...c.parentElement.querySelectorAll('button')].filter(b => b.offsetWidth && !(b.innerText || '').trim()); if (bs.length >= 2) { (dir ? bs[bs.length - 1] : bs[0]).click(); return true; } c = c.parentElement; } return false; }, { dir });
    if (!ok) return 'sem setas'; await p.waitForLoadState('networkidle').catch(() => {}); await espera(4000);
  }
  return 'não chegou';
}
async function porPagina50() { const b = p.getByRole('button', { name: /^\s*10\s*$/ }).last(); if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await espera(800); const o = p.getByText(/^\s*50\s*$/).last(); if (await o.isVisible().catch(() => false)) { await o.click().catch(() => {}); await espera(4000); } } }
async function acharLinha(x) {
  const rx = new RegExp(`(^|\\s)${x.serie ?? '\\d+'} - 0*${String(x.numero).replace(/^0+/, '')}\\s+${brl(x.valor).replaceAll('.', '\\.')}(\\s|$)`);
  for (let pg = 0; pg < 6; pg++) {
    const i = await p.evaluate(src => { const rx = new RegExp(src); const L = [...document.querySelectorAll('tr, [role=row]')].filter(e => e.offsetWidth && /Gerar/.test(e.innerText || '')); return L.findIndex(e => rx.test((e.innerText || '').replace(/\s+/g, ' '))); }, rx.source);
    if (i >= 0) return p.locator('tr, [role=row]').filter({ hasText: /Gerar/ }).filter({ visible: true }).nth(i);
    const prox = p.getByText(/^\s*Próximo\s*$/).last(); if (!await prox.isVisible().catch(() => false)) break; await prox.click().catch(() => {}); await espera(4000);
  }
  return null;
}
async function produtos() {
  const linhas = () => p.locator('div.ds-row.ds-u-margin-bottom--lg').filter({ has: p.getByRole('button', { name: /^\s*Confirmar\s*$/ }) }).filter({ visible: true });
  let feitos = 0;
  for (let it = 0; it < 40; it++) {
    const n = await linhas().count(); if (!n) return { ok: true, feitos };
    const r = linhas().first();
    const info = await r.evaluate(e => { const b = e.querySelector('.ds-slimbox'); const t = (b?.innerText || '').replace(/\s+/g, ' ').trim(); return { nome: (t.split(' Código')[0] || '').trim(), cod: (t.match(/Código (\S+)/) || [])[1] || '' }; });
    const nU = s => sem(s); const sku = x => (x.match(/SKU: (\S+)$/) || [])[1] || ''; const nomeO = x => nU(x.replace(/SKU:.*$/, ''));
    await r.getByRole('button', { name: /^\s*Buscar produto\s*$/ }).click().catch(() => {}); await espera(1500);
    const sel0 = r.locator('button.ds-select-toggle').first();
    let achou = await escolher(sel0, info.nome.split(' ')[0], x => sku(x) === info.cod && nomeO(x) === nU(info.nome)) || await escolher(sel0, info.nome.split(' ')[0], x => nomeO(x) === nU(info.nome));
    if (achou) {
      const sels = r.locator('button.ds-select-toggle'); const ns = await sels.count();
      for (let k = 1; k < ns; k++) { const b = sels.nth(k); const tx = (await b.innerText().catch(() => '')).trim(); if (tx && tx !== 'Selecione') continue; if (!await b.isEnabled().catch(() => false)) continue;
        if (k === ns - 1) await escolher(b, '1556', x => /^1556/.test(x)); else await escolher(b, '', x => /^101\b/.test(x)); }
    }
    const preencher = async () => { const sels = r.locator('button.ds-select-toggle'); const ns = await sels.count();
      for (let k = 1; k < ns; k++) { const b = sels.nth(k); const tx = (await b.innerText().catch(() => '')).trim(); if (tx && tx !== 'Selecione') continue; if (!await b.isEnabled().catch(() => false)) continue;
        if (k === ns - 1) await escolher(b, '1556', x => /^1556/.test(x)); else await escolher(b, '', x => /^101\b/.test(x)); } };
    const confirmar = async () => { await r.getByRole('button', { name: /^\s*Confirmar\s*$/ }).click().catch(() => {}); await espera(3500); return (await linhas().count()) < n; };
    let modo = achou ? 'cadastrado' : 'novo', okP = false;
    if (!achou) { await r.getByRole('button', { name: /^\s*Novo produto\s*$/ }).click().catch(() => {}); await espera(1500); }
    okP = await confirmar();
    if (!okP && !achou && info.cod) { // código já existe com outro nome: usa o produto cadastrado com esse código (SKU)
      await r.getByRole('button', { name: /^\s*Buscar produto\s*$/ }).click().catch(() => {}); await espera(1500);
      if (await escolher(r.locator('button.ds-select-toggle').first(), info.cod, x => sku(x) === info.cod)) { modo = 'cadastrado pelo código'; await preencher(); okP = await confirmar(); } }
    const m = await msgs(); if (!okP) { const obr = await r.evaluate(e => [...e.querySelectorAll('*')].filter(x => x.offsetWidth && x.children.length === 0 && /Campo obrigat/i.test(x.innerText || '')).map(x => { let c = x, l = ''; for (let k = 0; k < 5 && c && !l; k++) { c = c.parentElement; l = (c?.querySelector('label')?.innerText || '').trim(); } return l.slice(0, 30); }).join(', '));
      const conv = await r.evaluate(e => [...e.querySelectorAll('input[type=checkbox]')].map(c => c.checked ? 'x' : 'o').join(''));
      console.log('    produto: campos obrigatórios vazios:', obr || '-', '| chaves:', conv); return { ok: false, feitos, motivo: 'produto não confirmado (' + modo + ')' + (obr ? ' — falta: ' + obr : '') + (m ? ': ' + m : '') }; }
    feitos++;
  }
  return { ok: false, feitos, motivo: 'produtos demais' };
}
async function fecharTudo() { for (const nm of [/^\s*Cancelar\s*$/, /^\s*Fechar página\s*$/]) { const b = p.getByRole('button', { name: nm }).last(); if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await espera(1500); const d = p.getByRole('button', { name: /^\s*(Descartar|Sim|Sair)/ }).last(); if (await d.isVisible().catch(() => false)) { await d.click().catch(() => {}); await espera(1500); } } } }
async function gerar(x, d) {
  const em = new Date(x.emissao || Date.now()); const mes = em.toISOString().slice(0, 7);
  const ir = await irParaMes(mes); if (ir !== 'ok' && !(ir === 'sem período' && mes === new Date().toISOString().slice(0, 7))) return { status: 'falha', motivo: 'período da lista: ' + ir };
  await porPagina50();
  const linha = await acharLinha(x); if (!linha) return { status: 'falha', motivo: 'nota não achada na lista (já gerada?)' };
  await linha.getByText(/^\s*Gerar\s*$/).first().click().catch(() => {}); await p.waitForLoadState('networkidle').catch(() => {}); await espera(6000);
  await p.getByText(/^\s*Uso e consumo\s*$/).first().click().catch(() => {}); await espera(800);
  const fin = p.locator('input[type=checkbox]').filter({ visible: true }); // "Gerar Financeiro" (vem marcado)
  for (let k = 0; k < await fin.count(); k++) { const lb = await fin.nth(k).evaluate(e => (e.closest('label, div')?.innerText || '')); if (/Gerar Financeiro/i.test(lb) && !await fin.nth(k).isChecked().catch(() => true)) await fin.nth(k).check({ force: true }).catch(() => {}); }
  const cont = p.getByRole('button', { name: /^\s*Continuar\s*$/ }).last(); if (!await cont.isEnabled().catch(() => false)) return { status: 'falha', motivo: 'Continuar indisponível na natureza' };
  await cont.click().catch(() => {}); await p.waitForLoadState('networkidle').catch(() => {}); await espera(6000);
  const pr = await produtos(); if (!pr.ok) return { status: 'falha', motivo: pr.motivo, produtos: pr.feitos };
  const conc = p.getByRole('button', { name: /^\s*Concluir importação\s*$/ }).last(); if (!await conc.isEnabled().catch(() => false)) return { status: 'falha', motivo: 'Concluir importação indisponível', produtos: pr.feitos };
  await conc.click().catch(() => {}); await p.waitForLoadState('networkidle').catch(() => {}); await espera(8000);
  // compra: Categoria de despesa
  const catBt = p.locator('xpath=//label[contains(normalize-space(),"Categoria de despesa")]/ancestor::*[.//button[contains(@class,"ds-select-toggle")]][1]//button[contains(@class,"ds-select-toggle")]').first();
  const cod = (d.categoria.match(/^[\d.]+/) || [d.categoria.slice(0, 12)])[0];
  const okCat = await escolher(catBt, cod, o => sem(o).includes(sem(d.categoria)) || sem(o).startsWith(sem(cod) + ' '));
  const catTx = (await catBt.innerText().catch(() => '')).trim();
  if (!okCat || !sem(catTx).includes(sem(cod))) return { status: 'falha', motivo: 'categoria de despesa não escolhida', produtos: pr.feitos };
  const venc = await p.evaluate(() => { const l = [...document.querySelectorAll('*')].find(e => e.offsetWidth && e.children.length === 0 && (e.innerText || '').trim() === 'Vencimento'); return l ? 'ok' : '-'; });
  escritas.splice(0);
  const salvar = p.getByRole('button', { name: /^\s*Salvar\s*$/ }).last(); if (!await salvar.isEnabled().catch(() => false)) return { status: 'falha', motivo: 'Salvar indisponível', produtos: pr.feitos };
  await salvar.click().catch(() => {}); await p.waitForLoadState('networkidle').catch(() => {}); await espera(7000);
  const m = await msgs(); const aberto = await salvar.isVisible().catch(() => false);
  const esc = escritas.splice(0); console.log('    escritas ao salvar:', esc.join(', ') || '-');
  if (aberto) return { status: 'falha', motivo: 'não salvou' + (m ? ': ' + m : ''), produtos: pr.feitos };
  return { status: 'gerada', produtos: pr.feitos, categoria: d.categoria, venc, msg: m.slice(0, 120) };
}
const res = { ...resAnt, notas: { ...(resAnt.notas || {}) } }; let falhasSeg = 0, ok = 0;
for (const [i, x] of fila.entries()) {
  await abrirTela();
  let r; try { r = await gerar(x, dup.notas[x.invoiceId]); } catch (e) { r = { status: 'falha', motivo: 'erro: ' + String(e.message || e).slice(0, 100) }; }
  console.log(`nota ${i + 1}/${fila.length}: ${r.status}${r.status === 'falha' ? ' — ' + String(r.motivo).replace(/\d{4,}/g, '9').slice(0, 120) : ''} | produtos ${r.produtos ?? '-'}`);
  res.notas[x.invoiceId] = { ...r, tentativas: r.status === 'falha' ? tent(x) + 1 : 0, numero: x.numero, serie: x.serie, fornecedor: x.fornecedor, valor: x.valor, emissao: x.emissao, quando: new Date().toISOString() };
  await db.doc('config_priv/nfe_gerar_res').set(res);
  if (r.status === 'gerada') { ok++; falhasSeg = 0; } else { await fecharTudo(); if (++falhasSeg >= 2) { console.log('2 falhas seguidas: parei'); break; } }
}
console.log('geradas nesta rodada:', ok, 'de', fila.length);
await relatorio(res);
await ca.fechar();
