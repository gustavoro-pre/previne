// PREVINE · Lista os lançamentos REPROVADOS do portalRDO desde DESDE (padrão 2026-06-01), lendo os CSV "Acompanhamento dos Apontamentos" do Drive.
// SOMENTE LEITURA do portal. Marca se o mesmo funcionário/dia/OM já tem lançamento não reprovado depois (já corrigido).
// Log só com contagens (repositório público); a lista com nomes vai para JSON restrito no Drive compartilhado.
import admin from 'firebase-admin';
import { google } from 'googleapis';
import fs from 'node:fs';

const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] });
const drive = google.drive({ version: 'v3', auth });
const DESDE = process.env.DESDE || '2026-06-01';
const src = fs.readFileSync(new URL('../alocacao/med.js', import.meta.url), 'utf8');
const i = src.indexOf('const MEDC'); const j = src.indexOf('})();', i) + 5;
const MEDC = new Function(src.slice(i, j) + '\nreturn MEDC;')();
const s = x => (x == null ? '' : String(x)).trim();

const arqs = []; let pageToken;
do {
  const r = await drive.files.list({ q: "name contains 'Acompanhamento' and trashed = false", pageSize: 1000, pageToken, fields: 'nextPageToken, files(id, name, modifiedTime)', supportsAllDrives: true, includeItemsFromAllDrives: true });
  arqs.push(...(r.data.files || []).filter(f => /\.(csv|txt)$/i.test(f.name) && /apontamentos/i.test(f.name))); pageToken = r.data.nextPageToken;
} while (pageToken);
console.log('Arquivos:', arqs.length);

const linhasOk = [], linhasRep = []; let cab = null; const vistos = new Set();
for (const f of arqs) {
  const r = await drive.files.get({ fileId: f.id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' });
  const L = MEDC.csv(MEDC.decodificar(new Uint8Array(r.data)));
  const hi = L.findIndex(x => x.some(c => MEDC.nk(c) === 'STATUS')); if (hi < 0) continue;
  const C = L[hi].map(s); if (!cab) { cab = C; console.log('Colunas:', C.length); }
  const ix = n => C.findIndex(c => MEDC.nk(c) === MEDC.nk(n));
  const col = (...ns) => { for (const n of ns) { const k = ix(n); if (k >= 0) return k; } return -1; };
  const c = { pn: col('PN', 'N Pessoal', 'Nº Pessoal', 'Matricula'), nome: col('Nome', 'Nome do Funcionario'), data: col('Data', 'Data Apontamento'), om: col('N Documento', 'Nº Documento', 'OM'),
    ini: col('Hora Inicio', 'Hora Início'), fim: col('Hora Fim'), st: col('Status'), trab: col('Trab Total', 'Trab.Total'), restr: col('Restricao', 'Restrição'), just: col('Justificativa da Restricao', 'Justificativa da Restrição', 'Justificativa'),
    esc: col('Escala'), rds: col('RDS', 'N RDS', 'Nº RDS') };
  for (const r2 of L.slice(hi + 1)) {
    const chave = r2.map(s).join('|'); if (vistos.has(chave)) continue; vistos.add(chave);
    const d = MEDC.data ? MEDC.data(r2[c.data]) : null; const dt = d || s(r2[c.data]); if (!dt || dt < DESDE) continue;
    const reg = { pn: s(r2[c.pn]).replace(/\D/g, ''), nome: s(r2[c.nome]), data: dt, om: s(r2[c.om]), ini: s(r2[c.ini]), fim: s(r2[c.fim]), trab: s(r2[c.trab]), status: s(r2[c.st]), restricao: c.restr >= 0 ? s(r2[c.restr]) : '', justificativa: c.just >= 0 ? s(r2[c.just]) : '', escala: c.esc >= 0 ? s(r2[c.esc]) : '', rds: c.rds >= 0 ? s(r2[c.rds]) : '' };
    // guarda todas as colunas extras que talvez tragam o motivo da reprovação
    reg.extra = {}; C.forEach((nmc, k) => { if (/MOTIVO|REPROV|OBSERV|PARECER|APROV/.test(MEDC.nk(nmc)) && s(r2[k])) reg.extra[nmc] = s(r2[k]); });
    (/REPROV/.test(MEDC.nk(reg.status)) ? linhasRep : linhasOk).push(reg);
  }
}
const okKey = new Set(linhasOk.map(x => x.pn + '|' + x.data + '|' + x.om));
linhasRep.forEach(x => { x.jaCorrigido = okKey.has(x.pn + '|' + x.data + '|' + x.om); });
linhasRep.sort((a, b) => a.nome.localeCompare(b.nome) || a.data.localeCompare(b.data));
const pend = linhasRep.filter(x => !x.jaCorrigido);
const meses = {}; pend.forEach(x => { const m = x.data.slice(0, 7); meses[m] = (meses[m] || 0) + 1; });
const pessoas = new Set(pend.map(x => x.pn)); const oms = new Set(pend.map(x => x.om));
console.log(`Reprovados desde ${DESDE}: ${linhasRep.length} · já com lançamento válido na mesma OM/dia: ${linhasRep.length - pend.length} · pendentes: ${pend.length} · pessoas ${pessoas.size} · OMs ${oms.size}`);
console.log('Pendentes por mês:', JSON.stringify(meses));
console.log('Colunas do CSV que falam de motivo/observação:', JSON.stringify((cab || []).filter(n => /MOTIVO|REPROV|OBSERV|PARECER|APROV/.test(MEDC.nk(n)))));

const nm = 'Reprovados PortalRDO desde ' + DESDE + ' (restrito).json', pa = '0ACuRCZbhwVvDUk9PVA';
const media = { mimeType: 'application/json', body: JSON.stringify({ geradoEm: new Date().toISOString(), desde: DESDE, colunas: cab, total: linhasRep.length, pendentes: pend.length, lista: linhasRep }, null, 1) };
const ex = (await drive.files.list({ q: `name = '${nm}' and trashed = false`, fields: 'files(id)', supportsAllDrives: true, includeItemsFromAllDrives: true })).data.files || [];
if (ex.length) await drive.files.update({ fileId: ex[0].id, media, supportsAllDrives: true }); else await drive.files.create({ requestBody: { name: nm, parents: [pa] }, media, supportsAllDrives: true });
console.log('Arquivo restrito gravado.');

// resumo compacto por OM (para leitura rápida)
const porOm = {};
pend.forEach(x => { const o = porOm[x.om] = porOm[x.om] || { om: x.om, n: 0, datas: new Set(), pessoas: {}, restr: new Set(), just: new Set(), esc: new Set() };
  o.n++; o.datas.add(x.data); (o.pessoas[x.nome] = o.pessoas[x.nome] || []).push(x.data.slice(5) + (x.ini ? ' ' + x.ini.slice(0, 5) + '-' + x.fim.slice(0, 5) : ''));
  if (x.restricao && x.restricao !== '-') o.restr.add(x.restricao); if (x.justificativa && x.justificativa !== '-') o.just.add(x.justificativa); if (x.escala) o.esc.add(x.escala); });
const resumo = Object.values(porOm).map(o => ({ om: o.om, pendentes: o.n, dias: [...o.datas].sort(), pessoas: o.pessoas, restricoes: [...o.restr], justificativas: [...o.just], escalas: [...o.esc] }));
const nm2 = 'Reprovados PortalRDO resumo por OM (restrito).json';
const media2 = { mimeType: 'application/json', body: JSON.stringify(resumo, null, 1) };
const ex2 = (await drive.files.list({ q: `name = '${nm2}' and trashed = false`, fields: 'files(id)', supportsAllDrives: true, includeItemsFromAllDrives: true })).data.files || [];
if (ex2.length) await drive.files.update({ fileId: ex2[0].id, media: media2, supportsAllDrives: true }); else await drive.files.create({ requestBody: { name: nm2, parents: [pa] }, media: media2, supportsAllDrives: true });
console.log('Resumo por OM gravado:', resumo.length, 'OMs');
