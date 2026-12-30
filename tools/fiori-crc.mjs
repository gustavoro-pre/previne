// PREVINE · Baixa do Fiori a carteirinha (campo "Crachá" do Dashboard Terceiros) dos funcionários ativos. SÓ LEITURA: só pedidos GET, nada é gravado.
// PDFs, nomes e matrículas vão só para a pasta restrita do Drive. Repositório público: o log mostra só contagens e códigos de resposta.
import { chromium } from 'playwright';
import { credencial, limpador, travaLeitura, entrar, sair } from './fiori-comum.mjs';
import { salvarRestrito, lerRestritoBuffer, novoContexto } from './rdo-comum.mjs';
const O = 'https://sapfiori.arcelormittal.com.br/sap/opu/odata/chrs/COW_COMMON_SRV/', Q = 'sap-client=310&sap-language=PT', dorme = ms => new Promise(r => setTimeout(r, ms));
const base = JSON.parse((await lerRestritoBuffer('crc-base-ativos.json')).toString('utf8')), LIM = +(process.env.LIMITE || 0);
const n1 = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z ]+/g, ' ').split(/\s+/).filter(x => x && !['DA', 'DE', 'DO', 'DAS', 'DOS', 'E'].includes(x));
const b = await chromium.launch(), c = credencial(1), L = limpador(c), cont = { login: 0, cortadas: 0, fora: 0, lista: [] }; let us = '', autor = [], r = 'erro';
const ctx = await novoContexto(b); await travaLeitura(ctx, cont); const p = await ctx.newPage(), res = [], log = {}, docs = {}; let nomes = [];
p.on('request', q => { const m = decodeURIComponent(q.postData()?.replace(/%(?![0-9a-f]{2})/gi, '') || '').match(/UsridLu eq '([^']+)'/); if (m && /COW_COMMON_SRV/.test(q.url())) us = m[1]; });
p.on('response', async x => { if (!/COW_COMMON_SRV\/\$batch/.test(x.url())) return; const t = await x.text().catch(() => ''); const k = [...t.matchAll(/ContractorSet\([^)]*?Pernr='(\d{8})'/g)].map(m => m[1]); if (k.length > autor.length) autor = [...new Set(k)]; });
const pega = async (u, tipo) => { for (let i = 0; i < 2; i++) { try { const x = await ctx.request.get(u, { timeout: 60000, headers: tipo ? { Accept: tipo } : {} }); if (x.status() < 500 || i) return x; } catch (e) { if (i) return null; } await dorme(3000); } return null; };
const chave = pn => `UsridLu='${encodeURIComponent(us)}',PernrLu='00000000',ProxyLu='',AttaId='${pn}'`;
const filtro = x => encodeURIComponent(`UsridLu eq '${us}' and PernrLu eq '00000000' and ProxyLu eq ''${x || ''}`);
try {
  r = await entrar(p, c, cont); console.log('resultado:', r);
  if (r === 'entrou') {
    await p.evaluate(() => { location.hash = 'ContractorDashboard-Display'; }); for (let k = 0; k < 12 && (!us || !autor.length); k++) await dorme(4000);
    console.log('operador lido:', us ? 'sim' : 'NÃO', '· terceiros liberados para o login:', autor.length);
    if (!us) throw new Error('sem operador');
    { const x = await pega(`${O}SHContractorSet?${Q}&$format=json&$filter=${filtro()}`, 'application/json'); const j = x && x.ok() ? await x.json().catch(() => null) : null; nomes = (j?.d?.results || []).map(y => ({ pn: y.Pernr, nome: y.Ename })); console.log('lista de nomes: resposta', x && x.status(), '·', nomes.length); }
    const alvos = []; const tem = new Set();
    for (const a of base.ativos) { const pn = a.matAM[0]; if (pn) { alvos.push({ id: a.id, pn, via: 'cadastro' }); tem.add(pn); }
      const nf = pn && nomes.find(y => y.pn === pn), na = n1(a.nome); const bate = nf && n1(nf.nome)[0] === na[0];
      if (!pn || !bate) for (const y of nomes.filter(y => { const z = n1(y.nome); return z.length > 1 && z[0] === na[0] && z.slice(1).every(w => na.includes(w)) && y.pn !== pn; }).slice(0, 4)) alvos.push({ id: a.id, pn: y.pn, via: 'nome' }); }
    let pulaDocs = false, parte = 0, lote = {}, tam = 0, seguidas = 0, npdf = 0; const larga = async () => { if (!Object.keys(lote).length) return; await salvarRestrito(`crc-pdfs-${String(++parte).padStart(2, '0')}.json`, JSON.stringify(lote)); lote = {}; tam = 0; };
    for (const t of LIM ? alvos.slice(0, LIM) : alvos) {
      const x = await pega(`${O}ContractorIdPassSet(${chave(t.pn)})/$value?${Q}`), bf = x ? await x.body().catch(() => Buffer.alloc(0)) : Buffer.alloc(0), ehPdf = bf.subarray(0, 5).toString() === '%PDF-';
      const k = (x ? x.status() : 'sem resposta') + (ehPdf ? ' pdf' : ' outro'); log[k] = (log[k] || 0) + 1;
      res.push({ ...t, st: x ? x.status() : 0, pdf: ehPdf, bytes: bf.length, nome: nomes.find(y => y.pn === t.pn)?.nome || '', msg: ehPdf ? '' : L(bf.toString('utf8')).slice(0, 700) });
      if (ehPdf) { npdf++; seguidas = 0; lote[t.pn] = bf.toString('base64'); tam += bf.length; if (tam > 5e6) await larga(); } else if (++seguidas >= 8) { console.log('8 seguidas sem PDF: parei'); break; }
      if (pulaDocs) { await dorme(400); continue; }
      const d = await pega(`${O}RepContractorDocumentDSet?${Q}&$format=json&$select=Pernr,Attst,Attsx,Warning,Tpvtx,Vedoc,Vedtx,Dtedt,Nxedt,Begda,Endda,Respo,Filename&$filter=${filtro(` and Pernr eq '${t.pn}'`)}`, 'application/json').catch(() => null);
      if (d && d.ok()) { const j = await d.json().catch(() => null); const l = (j?.d?.results || []).map(({ __metadata, ...y }) => y); docs[t.pn] = l.filter(y => !y.Pernr || y.Pernr === t.pn); if (new Set(l.map(y => y.Pernr)).size > 1) { pulaDocs = true; console.log('filtro de documentos não separa por pessoa: parei de ler documentos'); } } else log['docs ' + (d ? d.status() : 'sem')] = (log['docs ' + (d ? d.status() : 'sem')] || 0) + 1;
      await dorme(300);
    }
    await larga(); console.log('alvos:', alvos.length, '· carteirinhas em PDF:', npdf, '· partes:', parte, '· documentos lidos de', Object.keys(docs).length, '(com itens:', Object.values(docs).filter(x => x.length).length + ')', '· respostas:', JSON.stringify(log));
  }
} catch (e) { console.log('erro:', L(e.message || e).split('\n')[0].slice(0, 160)); }
await salvarRestrito('crc-resultado.json', JSON.stringify({ quando: new Date().toISOString(), r, autor, nomes, res, docs }));
console.log('cortados pela trava:', cont.cortadas, '· fora do domínio:', cont.fora);
if (r === 'entrou') await sair(ctx); await b.close();
