// PREVINE · Baixa do Fiori a carteirinha (campo "Crachá" do Dashboard Terceiros) dos funcionários ativos. SÓ LEITURA: só pedidos GET, nada é gravado.
// PDFs, nomes e matrículas vão só para a pasta restrita do Drive. Repositório público: o log mostra só contagens e códigos de resposta.
import { chromium } from 'playwright';
import { credencial, limpador, travaLeitura, entrar, sair } from './fiori-comum.mjs';
import { salvarRestrito, lerRestritoBuffer, novoContexto } from './rdo-comum.mjs';
const O = 'https://sapfiori.arcelormittal.com.br/sap/opu/odata/chrs/COW_COMMON_SRV/', Q = 'sap-client=310&sap-language=PT', dorme = ms => new Promise(r => setTimeout(r, ms));
const base = JSON.parse((await lerRestritoBuffer('crc-base-ativos.json')).toString('utf8')), LIM = +(process.env.LIMITE || 0);
const n1 = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z ]+/g, ' ').split(/\s+/).filter(x => x && !['DA', 'DE', 'DO', 'DAS', 'DOS', 'E'].includes(x));
const b = await chromium.launch(), c = credencial(1), L = limpador(c), cont = { login: 0, cortadas: 0, fora: 0, lista: [] }; let us = '', forn = '', autor = [], r = 'erro';
const ctx = await novoContexto(b); await travaLeitura(ctx, cont); const p = await ctx.newPage(), res = [], log = {}, docs = {}; let nomes = [];
p.on('request', q => { const m = decodeURIComponent(q.postData()?.replace(/%(?![0-9a-f]{2})/gi, '') || '').match(/UsridLu eq '([^']+)'/); if (m && /COW_COMMON_SRV/.test(q.url())) us = m[1]; });
p.on('response', async x => { if (!/COW_COMMON_SRV\/\$batch/.test(x.url())) return; const t = await x.text().catch(() => ''); const k = [...t.matchAll(/AuthContractorSet\('(\d{8})'\)/g)].map(m => m[1]); forn ||= (t.match(/"Lifnr":"0*(\d{5,10})"/) || [])[1] || ''; if (k.length > autor.length) autor = [...new Set(k)]; });
const pega = async (u, tipo) => { for (let i = 0; i < 2; i++) { try { const x = await ctx.request.get(u, { timeout: 60000, headers: { UsridLu: us, PernrLu: '00000000', ...(tipo ? { Accept: tipo } : {}) } }); if (x.status() < 500 || i) return x; } catch (e) { if (i) return null; } await dorme(3000); } return null; };
const chave = pn => `UsridLu='${encodeURIComponent(us)}',PernrLu='00000000',ProxyLu='',AttaId='${pn}'`;
const filtro = x => encodeURIComponent(`UsridLu eq '${us}' and PernrLu eq '00000000' and ProxyLu eq ''${x || ''}`);
try {
  r = await entrar(p, c, cont); console.log('resultado:', r);
  if (r === 'entrou') {
    await p.evaluate(() => { location.hash = 'ContractorDashboard-Display'; }); for (let k = 0; k < 12 && (!us || !autor.length); k++) await dorme(4000);
    console.log('operador lido:', us ? 'sim' : 'NÃO', '· terceiros liberados para o login:', autor.length);
    if (!us) throw new Error('sem operador');
    // 2ª rodada: nomes e situação de cada terceiro (relatório) e o crachá de quem ficou sem matrícula ou com a matrícula de outra pessoa.
    for (const [q, f] of [['Lifnr', ` and Lifnr eq '${forn}'`], ['sem Lifnr', '']]) { const x = await pega(`${O}RepContractorStatusDSet?${Q}&$format=json&$select=Pernr,Ename,Begda,Endda,Ebeln,Statu,Statx,Activ,Acttx&$filter=${filtro(f)}`, 'application/json');
      const j = x && x.ok() ? await x.json().catch(() => null) : null; nomes = (j?.d?.results || []).map(({ __metadata, ...y }) => y); console.log('relatório de situação', q, '· resposta', x && x.status(), '· linhas', nomes.length, '· pessoas', new Set(nomes.map(y => y.Pernr)).size); if (!j && x) log['msg ' + q] = L(await x.text().catch(() => '')).slice(0, 400); if (nomes.length) break; }
    if (!nomes.length) { const x = await pega(`${O}SHContractorSet?${Q}&$format=json&$filter=${filtro()}`, 'application/json'), j = x && x.ok() ? await x.json().catch(() => null) : null; nomes = (j?.d?.results || []).map(({ __metadata, ...y }) => y); console.log('lista de nomes: resposta', x && x.status(), '·', nomes.length); if (!j && x) log.sh = L(await x.text().catch(() => '')).slice(0, 400); }
    const alvos = [], por = new Map(nomes.map(y => [y.Pernr, y.Ename])), lote = {};
    for (const a of base.ativos) { const pn = a.matAM[0], na = n1(a.nome), z0 = pn && por.get(pn) ? n1(por.get(pn)) : null, bate = z0 && z0[0] === na[0] && z0.slice(1).some(w => na.includes(w));
      if (pn && bate) continue; for (const [k, v] of por) { const z = n1(v); if (k !== pn && z.length > 1 && z[0] === na[0] && z.slice(1).filter(w => na.includes(w)).length >= Math.min(2, z.length - 1)) alvos.push({ id: a.id, pn: k, via: 'nome' }); } }
    for (const pn of ['EXTRAS']) for (const k of (process.env[pn] || '').split(',').filter(Boolean)) alvos.push({ id: '', pn: k, via: 'extra' });
    for (const t of alvos.slice(0, 60)) { const x = await pega(`${O}ContractorIdPassSet(${chave(t.pn)})/$value?${Q}`), bf = x ? await x.body().catch(() => Buffer.alloc(0)) : Buffer.alloc(0), ehPdf = bf.subarray(0, 5).toString() === '%PDF-';
      res.push({ ...t, st: x ? x.status() : 0, pdf: ehPdf }); if (ehPdf) lote[t.pn] = bf.toString('base64');
      const d = await pega(`${O}RepContractorDocumentDSet?${Q}&$format=json&$select=Pernr,Attst,Attsx,Warning,Tpvtx,Vedoc,Vedtx,Dtedt,Nxedt,Begda,Endda,Respo,Filename&$filter=${filtro(` and Pernr eq '${t.pn}'`)}`, 'application/json').catch(() => null);
      if (d && d.ok()) docs[t.pn] = ((await d.json().catch(() => null))?.d?.results || []).map(({ __metadata, ...y }) => y); await dorme(300); }
    if (Object.keys(lote).length) await salvarRestrito('crc-pdfs-90.json', JSON.stringify(lote)); console.log('candidatos:', alvos.length, '· em PDF:', Object.keys(lote).length);
  }
} catch (e) { console.log('erro:', L(e.message || e).split('\n')[0].slice(0, 160)); }
await salvarRestrito('crc-resultado-2.json', JSON.stringify({ log, quando: new Date().toISOString(), r, autor, nomes, res, docs }));
console.log('cortados pela trava:', cont.cortadas, '· fora do domínio:', cont.fora);
if (r === 'entrou') await sair(ctx); await b.close();
