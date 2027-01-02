// PREVINE · Fiori, login 3: abrir as telas de terceiros e, se abrirem, contar e baixar os crachás que faltam. SÓ LEITURA, uma tentativa.
// Repositório público: o log mostra só contagens, sim ou não. Nomes, matrículas e PDFs vão só para a pasta restrita.
import { chromium } from 'playwright';
import { credencial, limpador, travaLeitura, entrar, sair, URL0 } from './fiori-comum.mjs';
import { salvarRestrito, lerRestritoBuffer, novoContexto } from './rdo-comum.mjs';
const TELAS = ['ContractorDashboard', 'ContractorReport', 'RequiredocContractor', 'RepContractorStatusD', 'RepActivityHistory', 'RepContractorDocumentD', 'RepContractorQual', 'RepPendencie', 'RepRestriction', 'ContractorStatus', 'RepContract', 'ContractDashboard', 'RequiredocContract', 'RepContractDocumentD', 'VendorDashboard', 'PreRegistrationReport', 'RequiredocVendor', 'RepVendorDocumentD', 'IntegrationReport', 'IntegrationConfirmation'];
const O = 'https://sapfiori.arcelormittal.com.br/sap/opu/odata/chrs/COW_COMMON_SRV/', Q = 'sap-client=310&sap-language=PT', sn = x => x ? 'sim' : 'não';
const n1 = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z ]+/g, ' ').split(/\s+/).filter(x => x && !['DA', 'DE', 'DO', 'DAS', 'DOS', 'E'].includes(x));
const c = credencial(3), L = limpador(c), igual = (a, b) => !!a && a.trim().toLowerCase() === (b || '').trim().toLowerCase();
const mesmo1 = igual(c.u, process.env.FIORI_USUARIO_1), mesmo2 = igual(c.u, process.env.FIORI_USUARIO_2); console.log('usuário igual ao 1:', sn(mesmo1), '· igual ao 2:', sn(mesmo2), '· senha igual à 2:', sn(c.s && c.s === (process.env.FIORI_SENHA_2 || '').trim()));
if (mesmo1 || mesmo2 || c.falta.length) { console.log('parei: não entrei no Fiori'); process.exit(0); }
const base = JSON.parse((await lerRestritoBuffer('crc-base-ativos.json')).toString('utf8'));
const b = await chromium.launch(), cont = { login: 0, cortadas: 0, fora: 0, lista: [] }, rede = [], telas = [], lote = {}, docs = {}; let r = 'erro', quem = null, atual = '', us = '', forn = '', autor = [], nomes = [], log = {};
const ctx = await novoContexto(b); await travaLeitura(ctx, cont); const p = await ctx.newPage();
p.on('request', q => { const m = decodeURIComponent(q.postData()?.replace(/%(?![0-9a-f]{2})/gi, '') || '').match(/UsridLu eq '([^']+)'/); if (m && /COW_COMMON_SRV/.test(q.url())) us = m[1]; });
p.on('response', async x => { const u = x.url(); if (!titular || !/\/sap\/opu\/odata\/chrs\//i.test(u)) return; const t = await x.text().catch(() => '');
  const k = [...t.matchAll(/AuthContractorSet\('(\d{8})'\)/g)].map(m => m[1]); if (k.length > autor.length) autor = [...new Set(k)]; forn ||= (t.match(/"Lifnr":"0*(\d{5,10})"/) || [])[1] || '';
  rede.push({ tela: atual, m: x.request().method(), url: L(u), st: x.status(), t: L(t).slice(0, /metadata/.test(u) && x.ok() ? 100 : 30000) }); });
let titular = false;
const pega = async (u, tipo) => ctx.request.get(u, { timeout: 60000, headers: { UsridLu: us, PernrLu: '00000000', ...(tipo ? { Accept: tipo } : {}) } }).catch(() => null);
const filtro = x => encodeURIComponent(`UsridLu eq '${us}' and PernrLu eq '00000000' and ProxyLu eq ''${x || ''}`);
try {
  r = await entrar(p, c, cont); console.log('resultado:', r);
  if (r === 'entrou') {
    quem = await p.evaluate(() => { const u = sap.ushell.Container.getUser(); return { nome: u.getFullName(), email: u.getEmail && u.getEmail() }; }).catch(() => null);
    titular = /gustavo/i.test(quem?.nome || '') && /rogel/i.test(quem?.nome || ''); console.log('titular confere:', sn(titular));
    if (titular) {
      for (const t of TELAS) { atual = t; const n = rede.length; await p.goto('about:blank').catch(() => {}); await p.goto(URL0 + '#' + t + '-Display', { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForTimeout(11000);
        const txt = L(await p.locator('body').innerText().catch(() => '')), neg = /not have the sufficient authoriz|sem autoriza|n[aã]o (tem|possui) autoriza/i.test(txt), rs = rede.slice(n);
        telas.push({ t, txt: txt.slice(0, 4000) }); console.log('tela', t, neg ? '· sem autorização' : rs.some(x => x.st >= 400) ? '· erro do serviço' : rs.length ? '· abriu' : '· sem resposta'); }
      console.log('operador lido:', sn(us), '· terceiros liberados:', autor.length);
      if (us && autor.length) {
        const x = await pega(`${O}RepContractorStatusDSet?${Q}&$format=json&$select=Pernr,Ename,Ebeln,Statu,Statx,Acttx&$filter=${filtro(` and Lifnr eq '${forn}'`)}`, 'application/json'); nomes = ((x && x.ok() ? await x.json().catch(() => null) : null)?.d?.results || []).map(({ __metadata, ...y }) => y); console.log('nomes:', new Set(nomes.map(y => y.Pernr)).size);
        const falta = JSON.parse((await lerRestritoBuffer('crc-base-ativos.json')).toString('utf8')).ativos, por = new Map(nomes.map(y => [y.Pernr, y.Ename])), alvos = [];
        for (const a of falta) { const pn = a.matAM[0], na = n1(a.nome), z0 = pn && por.get(pn) ? n1(por.get(pn)) : null; if (pn && (!por.has(pn) || z0[0] === na[0])) continue; for (const [k, v] of por) { const z = n1(v); if (k !== pn && z[0] === na[0] && z.length > 1 && z.slice(1).every(w => na.includes(w))) alvos.push({ id: a.id, pn: k }); } }
        for (const t of alvos.slice(0, 40)) { const y = await pega(`${O}ContractorIdPassSet(UsridLu='${encodeURIComponent(us)}',PernrLu='00000000',ProxyLu='',AttaId='${t.pn}')/$value?${Q}`), bf = y ? await y.body().catch(() => Buffer.alloc(0)) : Buffer.alloc(0); if (bf.subarray(0, 5).toString() === '%PDF-') lote[t.pn] = bf.toString('base64'); await new Promise(z => setTimeout(z, 300)); }
        console.log('candidatos:', alvos.length, '· em PDF:', Object.keys(lote).length); if (Object.keys(lote).length) await salvarRestrito('crc-pdfs-93.json', JSON.stringify(lote));
      }
    }
  }
} catch (e) { console.log('erro:', L(e.message || e).split('\n')[0].slice(0, 160)); }
await salvarRestrito('crc-login3.json', JSON.stringify({ quando: new Date().toISOString(), r, quem, telas, rede, autor, nomes, cortadas: cont.lista }));
console.log('cortados pela trava:', cont.cortadas, '· fora do domínio:', cont.fora);
if (r === 'entrou') await sair(ctx); await b.close();
