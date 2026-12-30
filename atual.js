/* De quando é o dado de cada tela. Uma faixa logo abaixo do cabeçalho, igual em todos os módulos.
   As datas vêm de cart_cfg/atualizacoes (tools/atualizacoes.mjs, a cada rodada): fica ali porque a equipe já lê essa coleção; pode mudar de lugar na próxima publicação das regras. O atraso é calculado aqui, na hora: se o robô parar, a tela avisa.
   Dado lançado na própria tela é ao vivo; dado que vem de fora (ponto, roleta, folha, Conta Azul) mostra até que dia vai. */
const H = 36e5, DIA = 864e5;
/* lim: horas sem conferir [das 8h às 23h, de madrugada]; dias: dias que o dado pode ficar para trás; mensal: folha */
const F = {
  ponto: { n: 'Situação e turno', de: 'RHiD', ritmo: 'de hora em hora, das 6h às 22h', lim: [3, 12] },
  abs: { n: 'Ponto', de: 'RHiD, faltas, atestados e horas', ritmo: 'uma vez por dia; o RH fecha o ponto às sextas', lim: [30, 30], dias: 9 },
  rank: { n: 'Ranking', de: 'RHiD e roleta', ritmo: 'uma vez por dia; o RH fecha o ponto às sextas', lim: [30, 30], dias: 9, tela: 1 },
  roleta: { n: 'Roleta', fem: 1, de: 'arquivo da ArcelorMittal, no Drive', ritmo: 'o robô procura arquivo novo; a ArcelorMittal manda 2 ou 3 vezes por mês', lim: [30, 30], dias: 15 },
  medicao: { n: 'Medição', fem: 1, de: 'relatório do Portal RDO, no Drive', ritmo: 'o robô procura arquivo novo; alguém baixa o relatório no portal', lim: [30, 30], dias: 15 },
  folha: { n: 'Folha', de: 'extrato da contabilidade', ritmo: 'uma vez por mês, quando o extrato é importado', mensal: 1, sal: 1 },
  contra: { n: 'Contracheques', de: 'recibos da contabilidade', ritmo: 'uma vez por mês, quando os recibos são importados', mensal: 1, sal: 1 },
  rdo: { n: 'Portal RDO', de: 'matriz de lançamentos', ritmo: 'uma vez por dia, de madrugada', lim: [34, 34], dias: 4 },
  pagar: { n: 'Contas a pagar', de: 'Conta Azul', ritmo: 'várias vezes por dia', lim: [9, 13] },
  concil: { n: 'Conciliação', fem: 1, de: 'Conta Azul', ritmo: 'duas vezes por dia', lim: [28, 28] },
  contaia: { n: 'Documentos do Conta Azul', de: 'Conta Azul', ritmo: 'duas vezes por dia', lim: [28, 28] },
  boletins: { n: 'Boletins', de: 'planilhas no Drive', ritmo: 'várias vezes por dia', lim: [30, 30] },
  ca: { n: 'Validade dos CAs', de: 'Ministério do Trabalho', ritmo: 'uma vez por dia', lim: [34, 34] },
  avisos: { n: 'Avisos no celular', de: 'portal', ritmo: 'várias vezes por dia', lim: [9, 13] }
};
/* telas: pasta → { aba: [fontes, coleções ao vivo] }; '*' vale para as abas que não estão na lista */
const T = {
  indicadores: { 'pes': [['ponto', 'abs'], ['funcionarios']], 'pes/func': [['ponto'], ['funcionarios']], 'pes/ponto': [['ponto'], []], 'pes/sal': [['folha', 'contra'], []], 'pes/folha': [['folha', 'contra', 'roleta', 'medicao'], []],
    trein: [[], ['treinamentos']], pad: [[], ['padroes', 'treinamentos']], epi: [['ca'], ['entregas', 'epis']], '*': [[], []] },
  direcao: { '*': [['ponto', 'abs', 'roleta', 'medicao'], ['funcionarios', 'treinamentos', 'entregas', 'ocorrencias']] },
  alocacao: { med: [['roleta', 'medicao', 'abs'], []], '*': [['ponto'], ['oms', 'apontamentos', 'alocacoes']] },
  financeiro: { hoje: [['pagar'], []], hist: [['pagar'], []], aprov: [['concil', 'contaia'], []], mat: [['rdo'], []], '*': [['pagar'], []] },
  pedidos: { imp: [['boletins'], []], hh: [['boletins'], []], '*': [[], ['pedidos']] },
  treinamentos: { '*': [['ponto'], ['treinamentos', 'matriculas', 'padroes', 'cursos']] }, matriz: { '*': [[], ['treinamentos', 'matriz_funcao']] },
  ferramentas: { '*': [['ca'], ['entregas', 'epis', 'kits']] }, compras: { '*': [['ca'], ['entregas', 'epis']] },
  admissao: { '*': [[], ['admissoes', 'envios_contab', 'epi_separacao']] }, vagas: { '*': [[], ['vagas', 'admissoes']] }, desligamento: { '*': [[], ['desligamentos']] },
  documentos: { '*': [[], ['docs']] }, doc: { '*': [[], ['docs']] }, propostas: { '*': [[], ['propostas', 'clientes']] }, carteirinhas: { '*': [[], ['cart', 'funcionarios']] },
  frota: { '*': [[], ['abastecimentos', 'manutencoes', 'veiculos']] }, legais: { '*': [[], ['legais', 'licencas']] }, ocorrencias: { '*': [[], ['ocorrencias']] }, campo: { '*': [[], ['campo']] },
  avaliacao: { '*': [[], ['avaliacoes', 'advertencias']] }, apadrinhamento: { '*': [[], ['apadrinhamento']] }, assinaturas: { '*': [['avisos'], ['matriculas', 'treinamentos']] }, pasta: { '*': [[], ['pdocs']] },
  ranking: { '*': [['rank'], []] }, acessos: { '*': [[], []] }, inventario: { '*': [[], []] }
};
const brt = d => new Date(new Date(d).getTime() - 3 * H).toISOString();
const dm = s => s.slice(8, 10) + '/' + s.slice(5, 7);
const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
/* "hoje às 06:07", "ontem às 21:05", "24/12 às 12:09" */
export function quando(d, agora = Date.now()) { if (!d) return ''; const s = brt(d), h = brt(agora).slice(0, 10), o = brt(agora - DIA).slice(0, 10), dia = s.slice(0, 10);
  return (dia === h ? 'hoje' : dia === o ? 'ontem' : dm(dia) + (dia.slice(0, 4) !== h.slice(0, 4) ? '/' + dia.slice(0, 4) : '')) + ' às ' + s.slice(11, 16); }
const ateTxt = a => !a ? '' : a.length === 7 ? 'até ' + MES[+a.slice(5) - 1] + (a.slice(0, 4) !== brt(Date.now()).slice(0, 4) ? ' de ' + a.slice(0, 4) : '') : 'até ' + dm(a);
/* devolve { txt, atraso: '' | motivo } */
export function estado(k, x, agora = Date.now()) {
  const c = F[k], h = brt(agora), hoje = h.slice(0, 10); if (!x) return { txt: 'sem data', atraso: 'ainda não foi lido' };
  const visto = x.ver || x.em; let atraso = '';
  if (c.mensal) { /* a folha do mês fecha no começo do seguinte: a partir do dia 12, falta a do mês passado */
    const p = new Date(Date.parse(hoje.slice(0, 7) + '-01T12:00:00Z') - (+hoje.slice(8) >= 12 ? 5 : 40) * DIA).toISOString().slice(0, 7); if ((x.ate || '') < p) atraso = 'falta importar ' + MES[+p.slice(5) - 1]; }
  else {
    const hh = +h.slice(11, 13), lim = c.lim[hh >= 8 && hh < 23 ? 0 : 1]; if (visto && agora - Date.parse(visto) > lim * H) atraso = 'sem conferir desde ' + quando(visto, agora);
    if (c.dias && x.ate && (Date.parse(hoje) - Date.parse(x.ate)) / DIA > c.dias) atraso = 'sem dado novo há ' + Math.round((Date.parse(hoje) - Date.parse(x.ate)) / DIA) + ' dias';
  }
  const p = []; if (x.ate && k !== 'pagar') p.push(ateTxt(x.ate)); if (visto) p.push((c.mensal ? (k === 'folha' ? 'importada em ' : 'importados em ') : p.length ? (c.fem ? 'conferida ' : 'conferido ') : '') + (c.mensal ? dm(brt(visto)) : quando(visto, agora)));
  return { txt: p.join(', '), atraso };
}
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const CSS = `#atual{max-width:980px;margin:0 auto;padding:10px 16px 0;font-size:12.5px;color:var(--muted,#5b6474);display:flex;flex-wrap:wrap;gap:6px}
#atual .fx{background:#fff;border:1px solid var(--line,#e2e5ea);border-radius:99px;padding:3px 10px}#atual .fx b{color:var(--ink,#14213d);font-weight:600}
#atual .fx.at{background:var(--warn-bg,#fdf1dc);border-color:#f1d39a;color:var(--warn,#9a5b00)}#atual .fx.at b{color:inherit}
#atual details{flex-basis:100%;background:#fff;border:1px solid var(--line,#e2e5ea);border-radius:12px;padding:8px 12px}#atual summary{cursor:pointer}#atual table{width:100%;border-collapse:collapse;margin-top:6px}
#atual td{padding:6px 6px 6px 0;border-top:1px solid var(--line,#e2e5ea);vertical-align:top}#atual td .at{color:var(--warn,#9a5b00);font-weight:600}@media print{#atual{display:none}}`;
export function aba() {
  const t = document.querySelector('#ind-seg .on[data-t]'); if (t) { const s = t.dataset.t === 'pes' && document.querySelector('#pes-seg .on[data-pt]'); return s && s.dataset.pt !== 'geral' ? 'pes/' + s.dataset.pt : t.dataset.t; }
  const b = document.querySelector('#seg .on[data-tab]'); return b ? b.dataset.tab : (location.hash || '').slice(1).split(/[/?]/)[0];
}
export function faixa(pasta, ab, D, o = {}) {
  const agora = o.agora || Date.now(), d = D || {}, f = d.f || {}, u = d.u || {}, velho = !d.em || agora - Date.parse(d.em) > 30 * H;
  if (pasta === '') { /* página inicial: a lista inteira, para quem administra */
    if (!o.gestao) return ''; const ks = Object.keys(F).filter(k => !F[k].tela && (!F[k].sal || o.sal)), E = ks.map(k => [k, estado(k, f[k], agora)]), n = E.filter(x => x[1].atraso).length;
    return `<details><summary>${n ? `<b style="color:var(--warn,#9a5b00)">${n === 1 ? '1 informação atrasada' : n + ' informações atrasadas'}</b>` : 'Informações em dia'}. Ver de quando é cada uma</summary><table>${E.map(([k, e]) =>
      `<tr><td><b>${esc(F[k].n)}</b><br>${esc(F[k].de)}</td><td>${esc(e.txt)}${e.atraso ? `<br><span class="at">${esc(e.atraso)}</span>` : ''}</td><td>${esc(F[k].ritmo)}</td></tr>`).join('')}</table>${velho ? '<p class="at" style="margin:8px 0 0">Estas datas não são renovadas desde ' + esc(quando(d.em, agora) || 'o início') + '.</p>' : ''}</details>`;
  }
  const t = T[pasta]; if (!t) return ''; const [fs, cs] = t[ab] || t[String(ab).split('/')[0]] || t['*']; const out = [];
  fs.filter(k => !F[k].sal || o.sal).forEach(k => { const e = estado(k, f[k], agora); out.push(`<span class="fx${e.atraso ? ' at' : ''}" title="${esc(F[k].de + ': ' + F[k].ritmo)}"><b>${esc(F[k].n)}</b> ${esc(e.txt)}${e.atraso ? ' · ' + esc(e.atraso) : ''}</span>`); });
  const ult = cs.map(c => u[c]).filter(Boolean).sort().pop();
  if (cs.length || !fs.length) out.push(`<span class="fx" title="O que é lançado nesta tela aparece na hora"><b>Ao vivo</b>${ult ? ' última mudança ' + esc(quando(ult, agora)) : cs.length ? ' nada lançado ainda' : ''}</span>`);
  return out.join('');
}
export function iniciar({ db, FB }) {
  const pasta = (new URL(location.href).pathname.replace(/index\.html$/, '').split('/').filter(Boolean).pop() || ''); const chave = pasta && T[pasta] ? pasta : document.querySelector('#p-mods') ? '' : pasta;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const el = document.createElement('div'); el.id = 'atual'; const main = document.querySelector('main'); if (!main) return; main.parentNode.insertBefore(el, main);
  const o = { sal: (FB.perfil || {}).verSalarios === true, gestao: ['admin', 'gestao', 'gerente'].includes(FB.papelGeral) }; let D = null, ult = '';
  const pinta = () => { const h = faixa(chave, aba(), D, o); if (h === ult) return; const ab = el.querySelector('details'), aberto = ab && ab.open; ult = h; el.innerHTML = h; if (aberto && el.querySelector('details')) el.querySelector('details').open = true; };
  db.doc('cart_cfg/atualizacoes').onSnapshot(s => { D = s.exists ? s.data() : null; if (D) pinta(); }, () => {});
  const dep = () => D && setTimeout(pinta, 60); document.addEventListener('click', dep); addEventListener('hashchange', dep); setInterval(() => D && pinta(), 6e4);
}
