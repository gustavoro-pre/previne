/* Frota e combustível: veículos e abastecimentos tirados das notas fiscais dos postos (NF-e).
   veiculos/{PLACA} = { placa, desc, combustivel, tipo, ativo, obs }
   abastecimentos/{chave} = { chave, data, posto, cnpj, nf, valor, valorComb, litros, produto, placaNF, kmNF, placa, km,
                              status: 'auto' (placa lida na nota) | 'pendente' | 'classificado' | 'outro', destino, origem, classPor, classEm }
   Nota com placa na observação vira 'auto'; sem placa fica 'pendente' para alguém dizer de qual carro é.
   Consumo: km/L = km rodados desde o abastecimento anterior com km ÷ litros deste abastecimento.
   Só Administrador, Gestão e Gerente. */
"use strict";
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = v => v == null ? '' : String(v);
const num = v => { if (typeof v === 'number') return v; const t = str(v).replace(/[R$\s]/g, ''); const n = parseFloat(/,\d{1,3}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '')); return isFinite(n) ? n : 0; };
const fmtD = s => { const p = str(s).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : '—'; };
const brl = v => (+v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const n1 = (v, d = 1) => (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const nomeMes = m => MES[+m.slice(5, 7) - 1] + '/' + m.slice(2, 4);
let tt; const toast = (t, k) => { const e = $('#toast'); e.textContent = t; e.className = 'show ' + (k || ''); clearTimeout(tt); tt = setTimeout(() => e.className = '', 3200); };
const sheet = h => { $('#sheet').innerHTML = h; $('#modal').hidden = false; $('#sheet').scrollTop = 0; };
const fechar = () => { $('#modal').hidden = true; $('#sheet').innerHTML = ''; render(); };
const kpi = (t, n, k) => `<div class="kpi ${k || ''}"><div class="n">${n}</div><div class="t">${t}</div></div>`;
const D = { vei: [], ab: [], man: [] }; const V = { tab: 'painel', mes: '', placa: '', busca: '' }; let db = null, MEU = '';
const placaOk = p => { const x = str(p).toUpperCase().replace(/[^A-Z0-9]/g, ''); return /^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(x) && x !== 'AAA0000' ? x : ''; };
const fmtPlaca = p => { const x = placaOk(p); return x ? x.slice(0, 3) + '-' + x.slice(3) : str(p); };
const veiDe = p => D.vei.find(v => v.id === p);
const nomeVei = p => { const v = veiDe(p); return fmtPlaca(p) + (v && v.desc ? ' · ' + v.desc : ''); };
const gasto = a => num(a.valor) || num(a.valorComb);
const ehVeiculo = a => a.status === 'auto' || a.status === 'classificado';
const DESDE = '2026-12-01'; // decisão do Gustavo (02/12): o app só usa notas a partir desta data; as anteriores são desconsideradas
/* tipo de combustível: o ranking separa comum × aditivada; o km/L usa a família (Gasolina, Etanol, Diesel, GNV) */
const NAO_COMB = ['Arla 32', 'Lubrificante', 'Outro'];
function tipoComb(p) { const t = str(p).toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/GNV|GAS NATURAL/.test(t)) return 'GNV'; if (/ARLA/.test(t)) return 'Arla 32'; if (/ETANOL|ALCOOL/.test(t)) return 'Etanol';
  if (/DIESEL|S-?10|S ?500/.test(t)) return /S ?-?10\b|S10/.test(t) ? 'Diesel S10' : 'Diesel S500';
  if (/OLEO|LUBRIF|5W|10W|15W|20W|F1 MASTER/.test(t)) return 'Lubrificante';
  if (/GASOLINA|GAS\.|GC\b/.test(t)) return /ADIT|PODIUM|V-?POWER|DT CLEAN|GRID|PREMIUM|SUPRA|EVOLUX/.test(t) ? 'Gasolina aditivada' : 'Gasolina comum'; return 'Outro'; }
const famComb = t => /^Gasolina/.test(t) ? 'Gasolina' : /^Diesel/.test(t) ? 'Diesel' : t;
function itensDe(a) { if (Array.isArray(a.itens) && a.itens.length) return a.itens.map(i => Object.assign({}, i, { tipo: i.tipo || tipoComb(i.prod) }));
  const ts = [...new Set(str(a.produto).split(' / ').map(tipoComb).filter(t => !NAO_COMB.includes(t)))];
  return [{ tipo: ts.length === 1 ? ts[0] : ts.length ? 'Misto' : tipoComb(a.produto), litros: num(a.litros), valor: num(a.valorComb) || gasto(a) }]; }
const litComb = a => itensDe(a).filter(i => !NAO_COMB.includes(i.tipo)).reduce((s, i) => s + num(i.litros), 0);
const famAb = a => { const f = [...new Set(itensDe(a).filter(i => !NAO_COMB.includes(i.tipo)).map(i => i.tipo === 'Misto' ? 'Misto' : famComb(i.tipo)))]; return f.length === 1 ? f[0] : f.length ? 'Misto' : 'Outro'; };
const aClassificar = a => a.status === 'pendente' && str(a.data) >= DESDE;

/* ---------- leitura da NF-e (XML) ---------- */
function lerXml(txt) {
  const x = new DOMParser().parseFromString(txt, 'text/xml'); const g = (el, t) => { const e = el && el.getElementsByTagName(t)[0]; return e ? e.textContent.trim() : ''; };
  const inf = x.getElementsByTagName('infNFe')[0]; if (!inf) return null;
  const chave = (inf.getAttribute('Id') || '').replace(/^NFe/, ''); const ide = x.getElementsByTagName('ide')[0], emit = x.getElementsByTagName('emit')[0];
  const dets = [...x.getElementsByTagName('det')]; const comb = dets.filter(d => d.getElementsByTagName('comb').length || d.getElementsByTagName('cProdANP').length);
  if (!comb.length) return null;
  const obs = [g(x, 'infCpl')].concat(dets.map(d => g(d, 'infAdProd'))).join(' ');
  const tot = num(g(x.getElementsByTagName('ICMSTot')[0], 'vNF'));
  return montar({ chave, data: g(ide, 'dhEmi').slice(0, 10) || g(ide, 'dEmi'), posto: g(emit, 'xNome'), cnpj: g(emit, 'CNPJ'), nf: g(ide, 'serie') + '-' + g(ide, 'nNF'),
    valorComb: comb.reduce((a, d) => a + num(g(d, 'vProd')) - num(g(d, 'vDesc')), 0), litros: comb.reduce((a, d) => a + num(g(d, 'qCom')), 0),
    produto: [...new Set(comb.map(d => g(d, 'xProd')))].join(' / '), valor: tot, obs,
    itens: comb.map(d => ({ prod: g(d, 'xProd'), litros: num(g(d, 'qCom')), valor: num(g(d, 'vProd')) - num(g(d, 'vDesc')) })) });
}
function montar(o) {
  const t = str(o.obs).toUpperCase(); const pl = placaOk((t.match(/\b[A-Z]{3}[ -]?\d[A-Z0-9]\d{2}\b/g) || []).find(placaOk) || o.placaNF || '');
  const km = num(o.kmNF) || num((str(o.obs).match(/K(?:M|ILOMETRAGEM|ILOMETRO|M ATUAL|M\.)[^0-9]{0,14}(\d[\d.]{2,8})/i) || [])[1]);
  return { chave: str(o.chave), data: str(o.data).slice(0, 10), posto: str(o.posto), cnpj: str(o.cnpj || ''), nf: str(o.nf), valor: +(+o.valor || 0).toFixed(2), valorComb: +(+o.valorComb || 0).toFixed(2),
    litros: +(+o.litros || 0).toFixed(3), produto: str(o.produto).slice(0, 120), obsNF: str(o.obs).slice(0, 400), placaNF: pl, kmNF: km || null,
    itens: Array.isArray(o.itens) ? o.itens.map(i => ({ prod: str(i.prod).slice(0, 60), tipo: i.tipo || tipoComb(i.prod), litros: +(+num(i.litros)).toFixed(3), valor: +(+num(i.valor)).toFixed(2) })) : null };
}
async function importar(lista, origem) {
  const exist = new Map(D.ab.map(a => [a.id, a])); let novos = 0, auto = 0, iguais = 0, antigos = 0;
  for (const o of lista) {
    if (!o || !o.chave) continue; if (str(o.data) < DESDE) { antigos++; continue; } const id = o.chave; const e = exist.get(id);
    if (e) { iguais++; continue; } // nunca sobrescreve o que já foi classificado
    if (/^(ca_|cupom_)/.test(id) && D.ab.some(a => a.data === o.data && Math.abs(gasto(a) - (+o.valor || +o.valorComb || 0)) < 0.01)) { iguais++; continue; } // cupom já lançado por outra via
    const d = Object.assign({}, o, { placa: o.placaNF || '', km: o.kmNF || null, status: o.placaNF ? 'auto' : 'pendente', origem: origem || 'xml', criadoEm: new Date().toISOString(), criadoPor: MEU });
    await db.doc('abastecimentos/' + id).set(d); D.ab.push(Object.assign({ id }, d)); novos++; if (o.placaNF) auto++;
    if (o.placaNF && !veiDe(o.placaNF)) { const v = { placa: o.placaNF, desc: '', combustivel: '', tipo: '', ativo: true, criadoEm: new Date().toISOString(), origem: 'nota' }; await db.doc('veiculos/' + o.placaNF).set(v); D.vei.push(Object.assign({ id: o.placaNF }, v)); }
  }
  return { novos, auto, pend: novos - auto, iguais, antigos };
}
window.__frotaImportar = (lista, origem) => importar((lista || []).map(montar), origem || 'contaazul'); // carga feita pelo Claude a partir do Conta Azul

function reduzir(file) {
  return new Promise((ok, err) => { const fr = new FileReader(); fr.onerror = err; fr.onload = () => { const im = new Image(); im.onerror = err; im.onload = () => {
    const k = Math.min(1, 900 / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); ok(c.toDataURL('image/jpeg', 0.6)); }; im.src = fr.result; }; fr.readAsDataURL(file); });
}
/* cupom fiscal (NFC-e) ou abastecimento sem nota: lançado à mão, de preferência no posto, com foto, placa e km */
function novoCupom() {
  const hj = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }); let foto = '';
  sheet(`<h3 style="margin-top:0">Lançar cupom fiscal de posto</h3><p class="cs">Para cupom (NFC-e) ou abastecimento sem nota fiscal. Tire a foto do cupom e informe placa e km.</p>
    <div class="grid2"><div><label>Data</label><input id="cd" type="date" value="${hj}" min="${DESDE}"></div><div><label>Valor (R$)</label><input id="cv" inputmode="decimal" placeholder="0,00"></div></div>
    <div class="grid2"><div><label>Litros</label><input id="cl" inputmode="decimal" placeholder="0,000"></div><div><label>Combustível</label><select id="cp">${['Gasolina comum', 'Gasolina aditivada', 'Etanol', 'Diesel S10', 'Diesel S500', 'GNV', 'Arla 32', 'Lubrificante', 'Outro'].map(c => `<option>${c}</option>`).join('')}</select></div></div>
    <label>Posto</label><input id="cpo" placeholder="Nome do posto">
    <div class="grid2"><div><label>Veículo</label><select id="cve"><option value="">— Para classificar —</option>${optVei('')}<option value="__outro">Outro uso (não é veículo)</option></select></div><div><label>Km do painel</label><input id="ck" inputmode="numeric"></div></div>
    <label>Chave do cupom (44 números, opcional)</label><input id="cch" inputmode="numeric" placeholder="Evita lançar o mesmo cupom duas vezes">
    <label>Foto do cupom</label><input id="cf" type="file" accept="image/*" capture="environment"><div id="cfv"></div>
    <div style="display:flex;gap:8px;margin-top:14px"><button class="btn primary" id="cs" type="button">Salvar</button><button class="btn ghost" id="cx" type="button">Cancelar</button></div>`);
  $('#cx').onclick = fechar;
  $('#cf').onchange = async e => { const f = e.target.files[0]; if (!f) return; foto = await reduzir(f); $('#cfv').innerHTML = `<img src="${foto}" style="max-width:140px;margin-top:6px;border-radius:6px">`; };
  $('#cs').onclick = async () => { const data = $('#cd').value, valor = num($('#cv').value), litros = num($('#cl').value), ve = $('#cve').value, ch = str($('#cch').value).replace(/\D/g, '');
    if (!data || data < DESDE) return toast('Data a partir de ' + fmtD(DESDE), 'bad'); if (!valor) return toast('Informe o valor', 'bad');
    if (ch && ch.length !== 44) return toast('A chave tem 44 números', 'bad');
    const id = 'cupom_' + (ch || (data.replace(/-/g, '') + '_' + Math.round(valor * 100) + '_' + Math.random().toString(36).slice(2, 6)));
    if (D.ab.some(a => a.id === id || (a.data === data && Math.abs(gasto(a) - valor) < 0.01)) && !confirm('Já existe um abastecimento nesse dia com esse valor. Lançar mesmo assim?')) return;
    const d = { chave: ch, data, posto: $('#cpo').value.trim(), nf: 'cupom', valor, valorComb: valor, litros, produto: $('#cp').value, itens: [{ prod: $('#cp').value, tipo: $('#cp').value, litros, valor }], placaNF: '', kmNF: null, obsNF: '',
      placa: ve && ve !== '__outro' ? ve : '', km: num($('#ck').value) || null, status: ve === '__outro' ? 'outro' : ve ? 'classificado' : 'pendente', destino: ve === '__outro' ? 'Outro uso' : '',
      origem: 'cupom', foto, criadoEm: new Date().toISOString(), criadoPor: MEU };
    try { await db.doc('abastecimentos/' + id).set(d); D.ab.push(Object.assign({ id }, d)); toast('Cupom lançado', 'ok'); fechar(); } catch (e) { toast('Não foi possível salvar (foto grande demais?)', 'bad'); } };
}
window.__frotaNovoCupom = novoCupom;

/* ---------- consumo ---------- */
function consumo(placa) {
  const L = D.ab.filter(a => ehVeiculo(a) && a.placa === placa).sort((a, b) => str(a.data).localeCompare(str(b.data)) || num(a.km) - num(b.km));
  // abastecimento sem km entra na conta do próximo que tiver km: km rodados ÷ todos os litros colocados desde o último km
  // o km/L fica com o combustível do intervalo; intervalo com dois combustíveis (ex.: etanol e gasolina) = 'Misto'
  let ant = null, acum = 0, gAcum = 0, fams = new Set(); return L.map(a => { let rod = null, kml = null, lit = null, gas = null, famInt = null; const lc = litComb(a);
    if (lc) { acum += lc; gAcum += gasto(a); fams.add(famAb(a)); }
    if (num(a.km)) { if (ant && num(a.km) > num(ant.km)) { rod = num(a.km) - num(ant.km); lit = acum; gas = gAcum; famInt = fams.size === 1 ? [...fams][0] : 'Misto'; if (lit) kml = rod / lit; } ant = a; acum = 0; gAcum = 0; fams = new Set(); }
    return Object.assign({}, a, { rod, kml, lit, gas, famInt }); });
}
function porVeiculo(mes) {
  const placas = [...new Set(D.ab.filter(a => ehVeiculo(a) && a.placa).map(a => a.placa))];
  return placas.map(p => { const C = consumo(p).filter(a => !mes || str(a.data).startsWith(mes)); const g = C.reduce((s, a) => s + gasto(a), 0), l = C.reduce((s, a) => s + num(a.litros), 0);
    const rod = C.reduce((s, a) => s + (a.rod || 0), 0), lc = C.reduce((s, a) => s + (a.lit || 0), 0);
    return { placa: p, n: C.length, g, l, rod, kml: lc ? rod / lc : null, rkm: rod ? C.reduce((s, a) => s + (a.gas || 0), 0) / rod : null, ultKm: Math.max(0, ...consumo(p).map(a => num(a.km))) || null }; })
    .filter(x => x.n).sort((a, b) => b.g - a.g);
}
function porVeiculoTipo(mes) {
  const R = {}; const row = (p, f) => R[p + '|' + f] = R[p + '|' + f] || { placa: p, fam: f, n: 0, g: 0, l: 0, rod: 0, lit: 0, gas: 0 };
  [...new Set(D.ab.filter(a => ehVeiculo(a) && a.placa).map(a => a.placa))].forEach(p => consumo(p).filter(a => !mes || str(a.data).startsWith(mes)).forEach(a => {
    const r = row(p, famAb(a)); r.n++; r.g += gasto(a); r.l += litComb(a);
    if (a.rod && a.famInt) { const k = row(p, a.famInt); k.rod += a.rod; k.lit += a.lit || 0; k.gas += a.gas || 0; } }));
  return Object.values(R).map(r => Object.assign(r, { kml: r.lit ? r.rod / r.lit : null, rkm: r.rod ? r.gas / r.rod : null })).sort((a, b) => a.placa.localeCompare(b.placa) || b.g - a.g);
}
function kmlPorFam(p) { return porVeiculoTipo('').filter(r => r.placa === p && r.kml).map(r => r.fam + ' ' + n1(r.kml)).join(' · '); }
/* ranking de postos: preço por litro = total pago no combustível ÷ litros */
function ranking(tipo, desde) {
  const P = {}; D.ab.filter(a => str(a.data) >= desde).forEach(a => itensDe(a).filter(i => i.tipo === tipo && num(i.litros) > 0 && num(i.valor) > 0).forEach(i => {
    const pr = num(i.valor) / num(i.litros); if (pr < 2 || pr > 15) return; const k = str(a.posto).toUpperCase().trim() || '(sem nome)';
    const x = P[k] = P[k] || { posto: a.posto || '(sem nome)', v: 0, l: 0, n: 0, min: 99, max: 0, ult: null };
    x.v += num(i.valor); x.l += num(i.litros); x.n++; x.min = Math.min(x.min, pr); x.max = Math.max(x.max, pr); if (!x.ult || str(a.data) >= x.ult.d) x.ult = { d: a.data, p: pr }; }));
  return Object.values(P).map(x => Object.assign(x, { med: x.v / x.l })).sort((a, b) => a.med - b.med);
}
const meses = () => [...new Set(D.ab.map(a => str(a.data).slice(0, 7)).filter(Boolean))].sort().reverse();

/* ---------- telas ---------- */
function render() {
  $$('#seg button').forEach(b => { b.classList.toggle('on', b.dataset.tab === V.tab); if (b.dataset.tab === 'pend') { const n = D.ab.filter(aClassificar).length; b.textContent = 'Para classificar' + (n ? ' (' + n + ')' : ''); } });
  const MS = meses(); if (!V.mes || (MS.length && !MS.includes(V.mes))) V.mes = MS[0] || new Date().toISOString().slice(0, 7);
  ({ painel: rPainel, pend: rPend, ab: rAb, vei: rVei, man: () => window.rMan(), postos: rPostos, imp: rImp })[V.tab]();
}
function selMes(id) { return `<select id="${id}" style="padding:8px;border:1px solid #cfd4dc;border-radius:8px">${meses().map(m => `<option value="${m}" ${V.mes === m ? 'selected' : ''}>${nomeMes(m)}</option>`).join('')}</select>`; }
function rPainel() {
  const M = D.ab.filter(a => str(a.data).startsWith(V.mes)); const g = M.reduce((s, a) => s + gasto(a), 0), l = M.reduce((s, a) => s + num(a.litros), 0);
  const pend = D.ab.filter(aClassificar); const ult = meses().slice(0, 12).reverse();
  const serie = ult.map(m => { const X = D.ab.filter(a => str(a.data).startsWith(m)); return { m, g: X.reduce((s, a) => s + gasto(a), 0), l: X.reduce((s, a) => s + num(a.litros), 0), n: X.length }; });
  const mx = Math.max(1, ...serie.map(s => s.g)); const PT = porVeiculoTipo(V.mes);
  const semVei = M.filter(a => !ehVeiculo(a)); const gSem = semVei.reduce((s, a) => s + gasto(a), 0);
  $('#body').innerHTML = `<div class="card"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><div class="ct" style="margin-right:auto">Gasto com combustível</div><button class="btn sm accent" id="ncup" type="button">+ Lançar cupom</button>${selMes('mes')}</div>
    <p class="cs">Notas fiscais (NF-e) e cupons fiscais (NFC-e) de posto a partir de ${fmtD(DESDE)}. Cupom: lance pelo botão (foto, placa e km) — os cupons lançados no Conta Azul também entram e ficam para classificar.</p></div>
    <div class="kpis k5">${kpiAbre(kpi('Gasto em ' + nomeMes(V.mes), brl(g)), () => ['Soma das notas e cupons do mês.', M.slice().sort((a, b) => gasto(b) - gasto(a)).map(a => [a.placa || 'Sem placa', kpiAbre.j(a.posto || a.fornecedor, fmtD(a.data), a.km ? n1(a.km, 0) + ' km' : ''), brl(gasto(a))])])}${kpiAbre(kpi('Litros', n1(l, 0)), () => ['Soma dos litros do mês.', M.filter(a => num(a.litros)).sort((a, b) => num(b.litros) - num(a.litros)).map(a => [a.placa || 'Sem placa', kpiAbre.j(a.posto || a.fornecedor, fmtD(a.data), a.km ? n1(a.km, 0) + ' km' : ''), n1(a.litros, 1) + ' L'])])}${kpiAbre(kpi('Preço médio/L', l ? brl(g / l) : '—'), () => [`${brl(g)} ÷ ${n1(l, 0)} litros.`, M.filter(a => num(a.litros)).sort((a, b) => gasto(b) / num(b.litros) - gasto(a) / num(a.litros)).map(a => [a.placa || 'Sem placa', kpiAbre.j(a.posto || a.fornecedor, fmtD(a.data), a.km ? n1(a.km, 0) + ' km' : ''), brl(gasto(a) / num(a.litros)) + '/L'])])}${kpiAbre(kpi('Abastecimentos', M.length), () => ['Notas e cupons de posto no mês.', M.slice().sort((a, b) => str(b.data).localeCompare(str(a.data))).map(a => [a.placa || 'Sem placa', kpiAbre.j(a.posto || a.fornecedor, fmtD(a.data), a.km ? n1(a.km, 0) + ' km' : ''), brl(gasto(a))])])}${kpiAbre(kpi('Para classificar', pend.length, pend.length ? 'warn' : ''), () => ['Notas e cupons de qualquer mês que ainda não têm veículo definido.', pend.map(a => [a.placa || 'Sem placa', kpiAbre.j(a.posto || a.fornecedor, fmtD(a.data), a.km ? n1(a.km, 0) + ' km' : ''), brl(gasto(a))])])}</div>
    <div class="card"><div class="ct">Por mês</div><div style="display:flex;align-items:flex-end;gap:6px;height:150px;margin-top:10px">${serie.map(s => `<button data-m="${s.m}" type="button" title="${nomeMes(s.m)}: ${brl(s.g)} · ${n1(s.l, 0)} L" style="flex:1;border:0;background:none;padding:0;cursor:pointer;display:flex;flex-direction:column;justify-content:flex-end;height:100%">
      <span style="font-size:10px;color:var(--muted)">${(s.g / 1000).toFixed(1).replace('.', ',')}k</span><span style="display:block;height:${Math.max(2, s.g / mx * 110)}px;background:${s.m === V.mes ? 'var(--accent)' : 'var(--s1,#2a78d6)'};border-radius:4px 4px 0 0"></span><span style="font-size:11px;margin-top:3px">${nomeMes(s.m)}</span></button>`).join('')}</div></div>
    <div class="card" style="overflow:auto"><div class="ct">Por veículo e combustível em ${nomeMes(V.mes)}</div><table class="tb"><thead><tr><th style="text-align:left">Veículo</th><th style="text-align:left">Combustível</th><th>Abast.</th><th>Gasto</th><th>Litros</th><th>Km rodados</th><th>Km/L</th><th>R$/km</th></tr></thead><tbody>
    ${PT.map(x => `<tr><td><button class="link" data-vei="${esc(x.placa)}">${esc(nomeVei(x.placa))}</button></td><td>${esc(x.fam)}</td><td style="text-align:right">${x.n || '—'}</td><td style="text-align:right">${x.g ? brl(x.g) : '—'}</td><td style="text-align:right">${x.l ? n1(x.l, 0) : '—'}</td><td style="text-align:right">${x.rod ? n1(x.rod, 0) : '—'}</td><td style="text-align:right">${x.kml ? n1(x.kml) : '—'}</td><td style="text-align:right">${x.rkm ? brl(x.rkm) : '—'}</td></tr>`).join('')}
    ${gSem ? `<tr><td style="color:var(--muted)">Sem veículo (${semVei.length}: a classificar ou outros usos)</td><td></td><td style="text-align:right">${semVei.length}</td><td style="text-align:right">${brl(gSem)}</td><td style="text-align:right">${n1(semVei.reduce((s, a) => s + num(a.litros), 0), 0)}</td><td colspan="3"></td></tr>` : ''}
    ${!PT.length && !gSem ? '<tr><td colspan="8" style="color:var(--muted)">Sem abastecimentos no mês.</td></tr>' : ''}</tbody></table>
    <p class="cs" style="margin-top:8px">Km/L por combustível: km rodados entre dois abastecimentos com km ÷ litros colocados nesse intervalo (os sem km entram na conta). Se no intervalo entrou mais de um combustível (ex.: etanol e gasolina no flex), o trecho aparece como "Misto". Peça no posto para escrever placa e km na nota.</p></div>`;
  $('#ncup').onclick = novoCupom; $('#mes').onchange = e => { V.mes = e.target.value; render(); }; $$('[data-m]').forEach(b => b.onclick = () => { V.mes = b.dataset.m; render(); });
  $$('[data-vei]').forEach(b => b.onclick = () => { V.tab = 'ab'; V.placa = b.dataset.vei; render(); });
}
function optVei(sel) { return D.vei.filter(v => v.ativo !== false).sort((a, b) => a.id.localeCompare(b.id)).map(v => `<option value="${esc(v.id)}" ${sel === v.id ? 'selected' : ''}>${esc(nomeVei(v.id))}</option>`).join(''); }
function rPend() {
  const P = D.ab.filter(aClassificar).sort((a, b) => str(b.data).localeCompare(str(a.data)));
  $('#body').innerHTML = `<div class="card"><div class="ct">Notas de posto sem placa</div><p class="cs">Diga de qual veículo é cada abastecimento (e o km, se souber; sem km o consumo é calculado no próximo abastecimento que tiver km). Se não for de veículo (galão, gerador, máquina), marque "Outro uso".</p></div>
    ${P.map(a => `<div class="card" data-id="${esc(a.id)}"><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:baseline"><b>${fmtD(a.data)}</b><span>${esc(a.posto)}</span><span style="color:var(--muted);font-size:13px">NF ${esc(a.nf)}</span><b style="margin-left:auto">${brl(gasto(a))}</b></div>
      <div style="font-size:13px;color:var(--muted)">${esc(a.produto)} · ${n1(a.litros, 2)} L${a.obsNF ? ' · obs. da nota: ' + esc(a.obsNF.slice(0, 120)) : ''}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><select class="pv" style="flex:2;min-width:180px;padding:8px;border:1px solid #cfd4dc;border-radius:8px"><option value="">Veículo…</option>${optVei('')}<option value="__outro">Outro uso (não é veículo)</option><option value="__novo">+ Cadastrar veículo novo</option></select>
      <input class="pk" inputmode="numeric" placeholder="Km (opcional)" style="flex:1;min-width:110px;padding:8px;border:1px solid #cfd4dc;border-radius:8px"><button class="btn sm primary ps" type="button">Salvar</button></div></div>`).join('') || '<div class="card" style="color:var(--muted)">Nenhuma nota para classificar. 👍</div>'}`;
  $$('[data-id]').forEach(c => { const s = c.querySelector('.pv'); s.onchange = () => { if (s.value === '__novo') { s.value = ''; editVei(null, p => { render(); }); } };
    c.querySelector('.ps').onclick = async () => { const v = s.value; if (!v) return toast('Escolha o veículo', 'bad'); const a = D.ab.find(x => x.id === c.dataset.id);
      const up = v === '__outro' ? { status: 'outro', placa: '', destino: prompt('Para que foi? (ex.: galão para gerador)') || 'Outro uso' } : { status: 'classificado', placa: v, km: num(c.querySelector('.pk').value) || a.km || null };
      Object.assign(up, { classPor: MEU, classEm: new Date().toISOString() }); await db.doc('abastecimentos/' + a.id).update(up); Object.assign(a, up); toast('Salvo', 'ok'); render(); }; });
}
function rAb() {
  let L = D.ab.slice().sort((a, b) => str(b.data).localeCompare(str(a.data)));
  if (V.placa) L = consumo(V.placa).reverse(); else L = L.filter(a => str(a.data).startsWith(V.mes));
  if (V.busca) { const q = V.busca.toLowerCase(); L = L.filter(a => [a.posto, a.nf, a.produto, a.placa].join(' ').toLowerCase().includes(q)); }
  $('#body').innerHTML = `<div class="card"><div style="display:flex;gap:8px;flex-wrap:wrap"><select id="fp" style="padding:8px;border:1px solid #cfd4dc;border-radius:8px"><option value="">Todos (mês)</option>${optVei(V.placa)}</select>${V.placa ? '' : selMes('mes')}
    <input id="busca" placeholder="Buscar posto, NF, produto" value="${esc(V.busca)}" style="flex:1;min-width:150px;padding:8px;border:1px solid #cfd4dc;border-radius:8px"><button class="btn sm accent" id="ncup2" type="button">+ Cupom</button><button class="btn sm ghost" id="exp" type="button">Exportar</button></div></div>
    <div class="card" style="overflow:auto"><table class="tb"><thead><tr><th style="text-align:left">Data</th><th style="text-align:left">Posto / NF</th><th style="text-align:left">Produto</th><th>Litros</th><th>Valor</th><th style="text-align:left">Veículo</th><th>Km</th>${V.placa ? '<th>Rodou</th><th>Km/L</th>' : ''}<th></th></tr></thead><tbody>
    ${L.map(a => `<tr><td>${fmtD(a.data)}</td><td>${esc(a.posto)}<br><span style="font-size:11px;color:var(--muted)">${a.origem === 'cupom' || /^ca_/.test(a.id) ? 'Cupom' : 'NF ' + esc(a.nf)}${a.foto ? ` · <a href="${a.foto}" target="_blank" rel="noopener">foto</a>` : ''}</span></td><td style="font-size:12px">${esc(a.produto)}</td><td style="text-align:right">${n1(a.litros, 2)}</td><td style="text-align:right">${brl(gasto(a))}</td>
      <td>${a.status === 'pendente' ? (aClassificar(a) ? '<span style="color:var(--warn)">Para classificar</span>' : '<span style="color:var(--muted)">Sem veículo</span>') : a.status === 'outro' ? esc(a.destino || 'Outro uso') : esc(fmtPlaca(a.placa))}${a.status === 'auto' ? ' <span title="Placa lida na nota" style="font-size:11px;color:var(--ok)">●</span>' : ''}</td>
      <td style="text-align:right">${a.km ? n1(a.km, 0) : '—'}</td>${V.placa ? `<td style="text-align:right">${a.rod ? n1(a.rod, 0) : '—'}</td><td style="text-align:right">${a.kml ? n1(a.kml) : '—'}</td>` : ''}<td><button class="link" data-ed="${esc(a.id)}">Editar</button></td></tr>`).join('') || '<tr><td colspan="9" style="color:var(--muted)">Nada encontrado.</td></tr>'}</tbody></table></div>`;
  $('#ncup2').onclick = novoCupom; $('#fp').onchange = e => { V.placa = e.target.value; render(); }; if ($('#mes')) $('#mes').onchange = e => { V.mes = e.target.value; render(); };
  const b = $('#busca'); b.oninput = () => { clearTimeout(b._t); b._t = setTimeout(() => { V.busca = b.value; render(); const n = $('#busca'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 300); };
  $$('[data-ed]').forEach(x => x.onclick = () => editAb(D.ab.find(a => a.id === x.dataset.ed)));
  $('#exp').onclick = () => window.PrevRel && PrevRel.escolher({ modelo: 'rel_painel', titulo: 'Abastecimentos' + (V.placa ? ' · ' + fmtPlaca(V.placa) : ' · ' + nomeMes(V.mes)),
    cols: [{ t: 'Data' }, { t: 'Posto' }, { t: 'NF' }, { t: 'Produto' }, { t: 'Litros', tipo: 'num' }, { t: 'Valor', tipo: 'brl' }, { t: 'Veículo' }, { t: 'Km', tipo: 'int' }],
    linhas: L.map(a => [fmtD(a.data), a.posto, a.nf, a.produto, num(a.litros), gasto(a), a.status === 'outro' ? (a.destino || 'Outro uso') : fmtPlaca(a.placa), num(a.km) || '']), arquivo: 'Abastecimentos' });
}
function editAb(a) {
  sheet(`<h3 style="margin-top:0">Abastecimento · NF ${esc(a.nf)}</h3><p class="cs">${fmtD(a.data)} · ${esc(a.posto)} · ${esc(a.produto)} · ${n1(a.litros, 2)} L · ${brl(gasto(a))}</p>
    ${a.obsNF ? `<p class="cs">Observação da nota: ${esc(a.obsNF)}</p>` : ''}
    <label>Veículo</label><select id="ev"><option value="">— Para classificar —</option>${optVei(a.placa)}<option value="__outro" ${a.status === 'outro' ? 'selected' : ''}>Outro uso (não é veículo)</option></select>
    <label>Km</label><input id="ek" inputmode="numeric" value="${a.km || ''}"><label>Outro uso (descrição)</label><input id="ed" value="${esc(a.destino || '')}">
    <div style="display:flex;gap:8px;margin-top:14px"><button class="btn primary" id="es" type="button">Salvar</button><button class="btn ghost" id="ec" type="button">Cancelar</button></div>`);
  $('#ec').onclick = fechar;
  $('#es').onclick = async () => { const v = $('#ev').value; const up = { km: num($('#ek').value) || null, classPor: MEU, classEm: new Date().toISOString() };
    if (v === '__outro') Object.assign(up, { status: 'outro', placa: '', destino: $('#ed').value || 'Outro uso' }); else if (v) Object.assign(up, { status: v === a.placaNF ? 'auto' : 'classificado', placa: v, destino: '' }); else Object.assign(up, { status: 'pendente', placa: '' });
    await db.doc('abastecimentos/' + a.id).update(up); Object.assign(a, up); toast('Salvo', 'ok'); fechar(); };
}
function rVei() {
  const R = porVeiculo(''); const sug = [...new Set(D.ab.map(a => a.placaNF).filter(p => p && !veiDe(p)))];
  $('#body').innerHTML = `<div class="card"><div style="display:flex;align-items:center"><div class="ct" style="margin-right:auto">Veículos</div><button class="btn sm primary" id="nv" type="button">+ Veículo</button></div>
    <p class="cs">Placas lidas nas notas entram aqui sozinhas; complete a descrição (modelo, uso).</p></div>
    <div class="card" style="overflow:auto"><table class="tb"><thead><tr><th style="text-align:left">Placa</th><th style="text-align:left">Descrição</th><th style="text-align:left">Combustível</th><th>Abast.</th><th>Combustível (total)</th><th>Km/L por combustível</th><th>Último km</th><th></th></tr></thead><tbody>
    ${D.vei.slice().sort((a, b) => (b.ativo !== false) - (a.ativo !== false) || a.id.localeCompare(b.id)).map(v => { const r = R.find(x => x.placa === v.id) || {};
      return `<tr style="${v.ativo === false ? 'opacity:.5' : ''}"><td><b>${esc(fmtPlaca(v.id))}</b></td><td>${esc(v.desc || '—')}</td><td>${esc(v.combustivel || '—')}</td><td style="text-align:right">${r.n || 0}</td><td style="text-align:right">${brl(r.g)}</td><td style="text-align:right">${kmlPorFam(v.id) || '—'}</td><td style="text-align:right">${r.ultKm ? n1(r.ultKm, 0) : '—'}</td><td style="white-space:nowrap"><button class="link" data-fv="${esc(v.id)}">Histórico</button><button class="link" data-v="${esc(v.id)}">Editar</button></td></tr>`; }).join('') || '<tr><td colspan="8" style="color:var(--muted)">Nenhum veículo.</td></tr>'}</tbody></table></div>
    ${sug.length ? `<div class="card"><div class="ct">Placas nas notas sem cadastro</div><p class="cs">${sug.map(esc).join(', ')}</p></div>` : ''}`;
  $('#nv').onclick = () => editVei(null, render); $$('[data-v]').forEach(b => b.onclick = () => editVei(veiDe(b.dataset.v), render)); $$('[data-fv]').forEach(b => b.onclick = () => window.fichaVei(b.dataset.fv));
}
function editVei(v, depois) {
  sheet(`<h3 style="margin-top:0">${v ? 'Veículo ' + esc(fmtPlaca(v.id)) : 'Novo veículo'}</h3>
    <label>Placa</label><input id="vp" value="${v ? esc(v.id) : ''}" ${v ? 'disabled' : ''} placeholder="ABC1D23" style="text-transform:uppercase">
    <label>Descrição (modelo, uso)</label><input id="vd" value="${esc(v && v.desc || '')}" placeholder="Ex.: Doblô 1.8 – equipe elétrica">
    <div class="grid2"><div><label>Combustível</label><select id="vc">${['', 'Gasolina', 'Etanol', 'Flex', 'Diesel', 'GNV', 'Flex + GNV'].map(c => `<option ${v && v.combustivel === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
    <div><label>Tipo</label><select id="vt">${['', 'Carro', 'Utilitário', 'Caminhonete', 'Caminhão', 'Ônibus/Van', 'Moto', 'Máquina'].map(c => `<option ${v && v.tipo === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div></div>
    <label style="display:flex;gap:8px;align-items:center;color:var(--ink)"><input type="checkbox" id="va" ${!v || v.ativo !== false ? 'checked' : ''}> Ativo</label>
    <label>Observação</label><input id="vo" value="${esc(v && v.obs || '')}">
    <div style="display:flex;gap:8px;margin-top:14px"><button class="btn primary" id="vs" type="button">Salvar</button><button class="btn ghost" id="vx" type="button">Cancelar</button></div>`);
  $('#vx').onclick = fechar;
  $('#vs').onclick = async () => { const p = v ? v.id : placaOk($('#vp').value); if (!p) return toast('Placa inválida', 'bad');
    const d = { placa: p, desc: $('#vd').value.trim(), combustivel: $('#vc').value, tipo: $('#vt').value, ativo: $('#va').checked, obs: $('#vo').value.trim(), atualizadoEm: new Date().toISOString(), atualizadoPor: MEU };
    await db.doc('veiculos/' + p).set(d, { merge: true }); const e = veiDe(p); if (e) Object.assign(e, d); else D.vei.push(Object.assign({ id: p }, d)); toast('Veículo salvo', 'ok'); $('#modal').hidden = true; depois && depois(p); };
}
function rPostos() {
  const tipos = ['Gasolina comum', 'Gasolina aditivada', 'Etanol', 'Diesel S10', 'Diesel S500', 'GNV'].filter(t => D.ab.some(a => itensDe(a).some(i => i.tipo === t)));
  if (!V.tipo || !tipos.includes(V.tipo)) V.tipo = tipos.includes('Gasolina comum') ? 'Gasolina comum' : tipos[0] || 'Gasolina comum';
  const hj = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }); const per = { mes: hj.slice(0, 7) + '-01', d90: new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10), tudo: DESDE };
  V.per = V.per || 'tudo'; const desde = per[V.per] < DESDE ? DESDE : per[V.per]; const R = ranking(V.tipo, desde); const min = R.length ? R[0].med : 0;
  const econ = R.reduce((s, x) => s + (x.med - min) * x.l, 0);
  $('#body').innerHTML = `<div class="card"><div class="ct">Ranking de postos por preço</div><p class="cs">Preço por litro = total pago no combustível ÷ litros, pelas notas e cupons. Do mais barato para o mais caro.</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><select id="rt" style="padding:8px;border:1px solid #cfd4dc;border-radius:8px">${tipos.map(t => `<option ${t === V.tipo ? 'selected' : ''}>${t}</option>`).join('') || '<option>Gasolina comum</option>'}</select>
    <select id="rp" style="padding:8px;border:1px solid #cfd4dc;border-radius:8px"><option value="mes" ${V.per === 'mes' ? 'selected' : ''}>Este mês</option><option value="d90" ${V.per === 'd90' ? 'selected' : ''}>Últimos 90 dias</option><option value="tudo" ${V.per === 'tudo' ? 'selected' : ''}>Desde ${fmtD(DESDE)}</option></select></div></div>
    ${R.length > 1 && econ > 1 ? `<div class="card" style="border-color:var(--ok)"><b>Se tudo tivesse sido abastecido no ${esc(R[0].posto)}</b>, a economia no período seria de <b>${brl(econ)}</b>.</div>` : ''}
    <div class="card" style="overflow:auto"><table class="tb"><thead><tr><th>#</th><th style="text-align:left">Posto</th><th>Preço médio/L</th><th>Menor</th><th>Maior</th><th>Último preço</th><th>Abast.</th><th>Litros</th></tr></thead><tbody>
    ${R.map((x, k) => `<tr><td style="text-align:center">${k + 1}${k === 0 ? ' 🏆' : ''}</td><td>${esc(x.posto)}</td><td style="text-align:right"><b>${brl(x.med)}</b>${k ? `<br><span style="font-size:11px;color:var(--bad)">+${brl(x.med - min)}</span>` : ''}</td><td style="text-align:right">${brl(x.min)}</td><td style="text-align:right">${brl(x.max)}</td><td style="text-align:right">${x.ult ? brl(x.ult.p) + '<br><span style="font-size:11px;color:var(--muted)">' + fmtD(x.ult.d) + '</span>' : '—'}</td><td style="text-align:right">${x.n}</td><td style="text-align:right">${n1(x.l, 0)}</td></tr>`).join('') || '<tr><td colspan="8" style="color:var(--muted)">Sem abastecimentos desse combustível no período.</td></tr>'}</tbody></table></div>`;
  $('#rt').onchange = e => { V.tipo = e.target.value; render(); }; $('#rp').onchange = e => { V.per = e.target.value; render(); };
}
function rImp() {
  $('#body').innerHTML = `<div class="card"><div class="ct">Importar notas de posto (XML)</div>
    <p class="cs">Escolha um ou vários arquivos XML de NF-e. Só entram as notas com combustível. Placa e km são lidos da observação da nota; as que não tiverem placa vão para "Para classificar". Nota já importada não é alterada.</p>
    <input type="file" id="fx" accept=".xml,text/xml" multiple><div id="res" class="cs" style="margin-top:10px"></div></div>`;
  $('#fx').onchange = async e => { const F = [...e.target.files]; const L = []; let semComb = 0;
    for (const f of F) { try { const o = lerXml(await f.text()); if (o) L.push(o); else semComb++; } catch (x) { semComb++; } }
    $('#res').textContent = 'Gravando…'; const r = await importar(L, 'xml');
    $('#res').innerHTML = `<b>${r.novos}</b> abastecimentos novos (${r.auto} com placa, ${r.pend} para classificar) · ${r.iguais} já existiam · ${r.antigos} antes de ${fmtD(DESDE)} (ignorados) · ${semComb} arquivos sem combustível ou inválidos.`; };
}

(async () => {
  db = await claude.use('db'); const u = await claude.use('user'); MEU = (u && (u.nome || u.email)) || '';
  const pega = async (c, k) => { try { D[k] = (await db.collection(c).get()).docs.map(d => Object.assign({}, d.data(), { id: d.id })); } catch (e) { D[k] = []; toast('Sem acesso a ' + c, 'bad'); } };
  await Promise.all([pega('veiculos', 'vei'), pega('abastecimentos', 'ab'), pega('manutencoes', 'man')]);
  D.ab = D.ab.filter(a => str(a.data) >= DESDE); // notas antes de 01/12/2026 ficam guardadas, mas o app não usa (decisão do Gustavo, 02/12)
  const c = $('#conn'); c.textContent = 'Online'; c.className = 'conn ok';
  $$('#seg button').forEach(b => b.onclick = () => { V.tab = b.dataset.tab; if (V.tab !== 'ab') V.placa = ''; render(); });
  $('#modal').onclick = e => { if (e.target.id === 'modal') fechar(); };
  render();
})();
