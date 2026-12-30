// PREVINE · Fiori: enxuga a leitura guardada na pasta restrita (sem entrar no Fiori) e apaga a leitura inteira,
// que tem dados pessoais que não usamos. Fica só: nº pessoal, nome, contrato, situação, datas e itens de apadrinhamento. Log: contagens.
import { listarRestritos, lerRestrito, salvarRestrito, apagarRestritos } from './rdo-comum.mjs';
const fs = (await listarRestritos('fiori-recon-1-')).filter(f => f.name.endsWith('.json')).sort((a, b) => a.name < b.name ? 1 : -1);
const t = await lerRestrito(fs[0].name), j = typeof t === 'string' ? JSON.parse(t) : t, D = x => { const m = /\/Date\((-?\d+)/.exec(x || ''); return m ? new Date(+m[1]).toISOString().slice(0, 10) : ''; };
const itens = {}, pess = (j.dados['ContractorReport-Display'] || []).map(r => {
  const P = r.Personal || {}, A = r.Activity || {}, C = r.Contract || {}, ap = [];
  for (let i = 1; i <= 30; i++) { const k = String(i).padStart(2, '0'), s = P['Sbt' + k], id = P['Sbj' + k]; if (!s && !id) continue; const c = id + ' ' + s; itens[c] = (itens[c] || 0) + 1; if (/padrinh|take ?care/i.test(s)) ap.push({ item: c, marca: P['Mark' + k], txt: P['Nmf' + k], data: D(P['Dtf' + k]) || P['Dtf' + k], w: P['Wtt' + k] }); }
  return { n: +(r.Pernr || P.Pernr || 0), nome: P.Ename, contrato: r.Ebeln || C.Ebeln, usina: C.EbelnWertx, st: A.Statu, sit: A.Statx, ini: D(A.Begda), fim: D(A.Endda), ativ: A.Acttx, ap };
});
const tira = r => { const o = {}; for (const k of ['Tpvdo', 'Tpvtx', 'Vedoc', 'Vedtx', 'Docst', 'Docsx', 'Attst', 'Attsx', 'Warning', 'Dtedt', 'Nxedt', 'Exptx', 'Actid', 'Acatx', 'Mimetype', 'Operation']) if (r[k] != null) o[k] = /Date\(/.test(r[k]) ? D(r[k]) : r[k]; return o; };
const docs = Object.fromEntries(['RequiredocContractor-Display', 'RepContractorDocumentD-Display'].map(k => [k, (j.dados[k] || []).map(tira)]));
const campos = Object.keys((j.dados['ContractorReport-Display'] || [{}])[0]).concat(Object.keys(((j.dados['ContractorReport-Display'] || [{}])[0].Activity) || {}).slice(0, 12));
await salvarRestrito('fiori-resumo-1.json', JSON.stringify({ de: fs[0].name, pess, itens, docs, campos }, null, 1));
console.log('pessoas:', pess.length, '· tipos de item na ficha:', Object.keys(itens).length, '· documentos da pessoa de amostra:', docs['RepContractorDocumentD-Display'].length);
if (pess.length > 500) console.log('leituras inteiras apagadas:', await apagarRestritos(n => /^fiori-recon-/.test(n)));
