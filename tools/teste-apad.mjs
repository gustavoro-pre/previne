// Abre o Apadrinhamento com dados INVENTADOS (sem Firebase), percorre as telas em celular e computador, tira fotos (fotos-apad/)
// e falha se houver erro de JavaScript ou tela mais larga que o aparelho. Roda no teste.yml; as fotos ficam no resultado da rodada.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
mkdirSync('fotos-apad', { recursive: true });
const ok = (data, x = {}) => ({ data, por: 'Usuário Exemplo', arq: 'x', fiori: { em: data, por: 'Usuário Exemplo', arq: 'y' }, ...x });
const f = (id, nome, funcao, area, admissao, x = {}) => ({ id, nome, funcao, area, admissao, ativo: true, situacao: 'Trabalhando', ...x });
const DADOS = {
  func: [f('n1', 'Ari Exemplo', 'ELETRICISTA', 'GLAM', '2026-11-16'), f('n2', 'Dani Exemplo', 'MECÂNICO', 'GACI', '2026-09-28'), f('n3', 'Noel Exemplo', 'AUXILIAR DE MANUTENÇÃO ELETROMECÂNICA', 'GLAM', '2026-12-07'), f('n4', 'Valdeci Exemplo', 'ELETRICISTA', 'GLAM', '2024-01-10'), f('n5', 'Jaci Exemplo', 'SOLDADOR', 'GACI', '2026-12-14'),
    f('p1', 'Rui Modelo', 'ELETRICISTA', 'GLAM', '2018-03-01'), f('p2', 'Iraci Modelo', 'MECÂNICO', 'GACI', '2017-08-01'), f('p3', 'Nadir Modelo', 'ELETRICISTA', 'GLAM', '2025-08-04'), f('p4', 'Jurandir Modelo', 'ELETRICISTA', 'GLAM', '2016-02-15'), f('p5', 'Darci Modelo', 'ELETRICISTA', 'GLAM', '2017-02-15'), f('p6', 'Adair Modelo', 'SOLDADOR', 'GACI', '2017-05-02')],
  tipos: [{ id: 'nr10', nome: 'NR-10', norma: 'NR-10', ativo: true, obrig: ['ELETRICISTA'] }], trein: ['p1', 'p3', 'p4'].map(i => ({ funcionarioId: i, tipoId: 'nr10', validade: '2027-10-01' })).concat([{ funcionarioId: 'p5', tipoId: 'nr10', validade: '2026-11-30' }], [['p1', 2], ['p2', 3], ['p4', 2], ['p6', 1]].map(([i, n]) => ({ funcionarioId: i, tipoId: 'takecare', nivel: n, termino: '2026-02-10' }))),
  adv: [{ fid: 'p4', data: '2026-09-10', motivo: 'Descumprimento de norma de segurança / não uso de EPI' }],
  ap: [{ id: '_cfg', fiori: 'robo', pad: { p1: { posto: '2019-03-11' }, p2: { posto: '2017-08-01', afIni: '2026-12-14', afFim: '2027-01-04' } } },
    { id: 'a1', v: 2, fid: 'n1', nome: 'Ari Exemplo', funcao: 'ELETRICISTA', area: 'GLAM / LAMINAÇÃO', unidade: 'Barra Mansa', mot: 'adm', vin: 'fc', inicio: '2026-11-16', padrinhoId: 'p1', padrinho: 'Rui Modelo', et: { ini: ok('2026-11-16'), tre: ok('2026-12-04'), tc1: ok('2026-12-16', { fiori: null }) }, acomp: [], status: 'andamento' },
    { id: 'a2', v: 2, fid: 'n2', nome: 'Dani Exemplo', funcao: 'MECÂNICO', area: 'GACI / LINGOTAMENTO', unidade: 'Resende', mot: 'r18', vin: 'fc', inicio: '2026-09-28', padrinhoId: 'p2', padrinho: 'Iraci Modelo', et: { ini: ok('2026-09-28', { fiori: null, fioriErro: { em: '2026-09-29', motivo: 'Exemplo de erro: a matrícula não foi achada no Fiori.' } }), tre: ok('2026-10-16'), av1: ok('2026-10-29', { res: 'sim', fiori: null }), tc1: ok('2026-10-29'), car: ok('2026-11-04') }, acomp: [], status: 'andamento' },
    { id: 'a3', v: 2, fid: 'n3', nome: 'Noel Exemplo', funcao: 'AUXILIAR DE MANUTENÇÃO ELETROMECÂNICA', area: 'GLAM / LAMINAÇÃO', unidade: 'Barra Mansa', mot: 'adm', vin: 'fc', inicio: '2026-12-07', padrinhoId: 'p1', padrinho: 'Rui Modelo', et: { ini: ok('2026-12-07', { arq: '', fiori: null }), tre: ok('2026-12-22', { fiori: null }) }, acomp: [], status: 'andamento' },
    { id: 'a5', v: 2, fid: 'n5', nome: 'Jaci Exemplo', funcao: 'SOLDADOR', area: 'GACI / LINGOTAMENTO', unidade: 'Resende', mot: 'adm', vin: 'fc', inicio: '2026-12-22', padrinhoId: '', padrinho: '', et: {}, acomp: [], status: 'andamento', origem: 'contratacao' },
    { id: 'a4', fid: 'n4', nome: 'Valdeci Exemplo', funcao: 'ELETRICISTA', area: 'GLAM', padrinhoId: 'p1', padrinho: 'Rui Modelo', inicio: '2026-12-01', dias: 90, fimPrevisto: '2027-03-01', ident: true, acomp: [], status: 'andamento' }] };
const FB = `const D=${JSON.stringify(DADOS)};const s=L=>({docs:L.map(o=>({id:o.id||'x',data:()=>o}))});
const db={doc:p=>({id:p.split('/').pop(),path:p,get:async()=>({exists:false}),set:async()=>{},update:async()=>{},delete:async()=>{}}),collection:c=>({doc:i=>db.doc(c+'/'+(i||'novo')),onSnapshot:f=>setTimeout(()=>f(s(c==='advertencias'?D.adv:D.ap)),0)}),cached:(c,f)=>setTimeout(()=>f(D.func),0),cachedGet:async c=>c==='trein_tipos'?D.tipos:c==='treinamentos'?D.trein:[]};
window.__FB={nome:'Usuário Exemplo',papelGeral:'gestao',uid:'u1',users:()=>({})};window.__fbUse=async()=>db;document.getElementById('gate').hidden=true;`;
const srv = spawn('python3', ['-m', 'http.server', '8798'], { stdio: 'ignore' }); await new Promise(r => setTimeout(r, 1500));
const nav = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ['--no-sandbox'] } : {}); let falhas = 0;
for (const [ap, width, height] of [['celular', 390, 844], ['estreito', 340, 700], ['computador', 1200, 850]]) {
  const cx = await nav.newContext({ viewport: { width, height }, deviceScaleFactor: ap === 'computador' ? 1 : 2, serviceWorkers: 'block' }), pg = await cx.newPage();
  pg.on('pageerror', e => { falhas++; console.log('✗ erro:', e.message); });
  await pg.route('**/fb.js', r => r.fulfill({ contentType: 'text/javascript', body: FB })); await pg.clock.setFixedTime(new Date('2026-12-23T15:00:00Z'));
  await pg.goto('http://localhost:8798/apadrinhamento/', { waitUntil: 'load' }); await pg.waitForSelector('#lst .item');
  const foto = async nome => { await pg.waitForTimeout(250); const [l, w, quem] = await pg.evaluate(() => { const m = document.getElementById('modal'), s = m.hidden ? document.scrollingElement : document.getElementById('sheet'), lim = s.getBoundingClientRect().left + s.clientWidth + 1;
      const seg = document.getElementById('seg'), vis = [...s.querySelectorAll('*')].filter(e => e.getClientRects().length && !e.closest('[hidden]') && !(seg.contains(e) && e !== seg));
      // sobra para o lado, ou texto cortado dentro de botão, selo ou título
      const ruim = vis.filter(e => e.getBoundingClientRect().right > lim || (e.matches('button,.badge,h2,b,dd') && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).display !== 'inline'));
      return [s.scrollWidth, s.clientWidth, ruim.slice(0, 4).map(e => e.tagName + '.' + e.className + ' "' + e.textContent.trim().slice(0, 30) + '"')]; });
    if (quem.length) { falhas++; console.log(`✗ ${ap}/${nome}: não cabe: ${quem.join(' · ')}`); } if (l > w + 1) { falhas++; console.log(`✗ ${ap}/${nome}: ${l}px numa tela de ${w}px`); } else console.log(`✓ ${ap}/${nome}`); await pg.screenshot({ path: `fotos-apad/${ap}-${nome}.png`, fullPage: await pg.evaluate(() => document.getElementById('modal').hidden) }); };
  await foto('1-novatos'); await pg.click('[data-a=abre][data-v=a1]'); await foto('2-ficha');
  await pg.click('[data-a=reg][data-v=av1]'); await foto('3-registrar'); await pg.click('[data-a=fechar]'); await pg.click('[data-a=fiori][data-v=tc1]'); await foto('14-lancar-fiori'); await pg.click('[data-a=fechar]');
  await pg.click('[data-tab=nov]'); await pg.click('[data-a=lerPapel]'); await foto('15-ler-papel'); await pg.click('[data-a=fechar]'); await pg.click('.top2 [data-a=novo]'); await pg.fill('#k-nome', 'Darci Modelo'); await pg.dispatchEvent('#k-nome', 'change'); await pg.fill('#k-ini', '2026-09-14'); await pg.dispatchEvent('#k-ini', 'change'); await pg.fill('#k-q', 'eletricista'); await foto('4-cadastro');
  await pg.evaluate(() => { document.getElementById('sheet').scrollTop = 1e5; }); await foto('5-cadastro-padrinho'); await pg.click('[data-a=fechar]');
  await pg.click('[data-tab=nov]'); await pg.click('[data-a=abre][data-v=a5]'); await foto('10-sem-padrinho'); await pg.click('[data-a=escolhe]'); await foto('11-escolher-padrinho'); await pg.click('[data-a=fechar]');
  for (const [t, n] of [['age', '12-agenda'], ['fio', '13-fiori'], ['doc', '16-documentos'], ['pad', '6-padrinhos'], ['avi', '7-avisos'], ['aju', '8-ajustes']]) { await pg.click(`[data-tab=${t}]`); await foto(n); }
  await pg.click('[data-tab=nov]'); await pg.click('[data-a=abre][data-v=a4]'); await foto('9-registro-antigo'); await pg.click('[data-tab=nov]'); await pg.click('[data-a=abre][data-v=a2]'); await foto('17-ficha-validar'); await cx.close();
}
await nav.close(); srv.kill(); if (falhas) { console.log(`::error title=Apadrinhamento::${falhas} falha(s)`); process.exit(1); } console.log('Apadrinhamento conferido.');
