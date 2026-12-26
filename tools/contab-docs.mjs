// Contabilidade, passo 2: guarda na pasta do mês do Drive ("04 - Fiscal e contabilidade") o que só existe no Conta Azul:
// PDF e XML das notas de compra importadas e os cupons e notas fotografados na CONTA IA.
// SÓ LEITURA no Conta Azul (não anexa, não resolve, não exclui). No Drive só cria arquivo novo e atualiza a própria lista; não apaga, não move, não compartilha.
// Folha, 13º, férias, rescisão, pró-labore, honorários de PJ, saúde e comprovantes de pagamento NÃO são gravados: a pasta é vista por quem não pode ver salário.
// MODO=ensaio só conta | MODO=gravar grava. Repositório público: o log só mostra contagens.
import admin from 'firebase-admin'; import crypto from 'crypto'; import { Readable } from 'stream'; import { google } from 'googleapis'; import { caEntrar } from './ca-login.mjs';
const SA = JSON.parse(process.env.FIREBASE_SA || '{}');
const MES = (process.env.MES || '').trim(), GRAVAR = process.env.MODO === 'gravar'; if (!/^\d{4}-\d{2}$/.test(MES)) throw new Error('MES inválido');
const RAIZ = '1IJQaW7cmVLX3nXTY4Z16iJXp7LskFfie', DRIVE = '0ACuRCZbhwVvDUk9PVA', DIR = 'application/vnd.google-apps.folder', PLAN = 'application/vnd.google-apps.spreadsheet';
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const S = 'https://services.contaazul.com', IA = S + '/conta-ai-inbox/v1', T = { supportsAllDrives: true };
const n = {}, soma = k => { n[k] = (n[k] || 0) + 1; };
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const limpo = s => String(s || '').replace(/[\\/:*?"<>|\r\n\t]+/g, ' ').replace(/\s+/g, ' ').replace(/[. ]+$/, '').trim().slice(0, 100);
const brl = v => v == null || v === '' || isNaN(+v) ? '' : (+v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const RESTRITO = /\b(folha|holerites?|contra ?cheques?|salarios?|ordenados?|ferias|rescis\w*|trct|pro[- ]?labore|adiantamentos?|pensao|honorarios?|consultoria|liquido)\b|\b13\s?[ºo°]|decimo terceiro/;
const tag = (x, t) => ((x.match(new RegExp(`<${t}(?:\\s[^>]*)?>([^<]*)<`)) || [])[1] || '').trim(), bloco = (x, t) => (x.match(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`)) || [])[1] || '';
const ent = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');
// Saúde: nota de hospital, clínica ou farmácia costuma trazer o nome de quem foi atendido.
const SAUDE = /\b(hospita\w*|clinicas?|medic\w*|odonto\w*|dentista|psico\w*|fisioterap\w*|laboratorios?|exames?|farmacias?|drogarias?|saude)\b/;
// chave para não repetir a mesma nota com outro nome de fornecedor abreviado ou outro PDF
const chaveNome = f => { const m = norm(f).match(/^\d{4}-\d{2}-\d{2} - (.+?) - (?:nfs-e|nf) (?:\d+-)?(\d+)(?: \(devolucao\))?\.(\w+)$/); return m ? m[2] + '|' + m[1].replace(/[^a-z0-9]/g, '').slice(0, 5) + '|' + (m[3] === 'xml' ? 'xml' : 'img') : null; };

const d = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: SA.client_email, key: SA.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
const filhos = async p => { const o = []; let pageToken; do { const r = await d.files.list({ q: `'${p}' in parents and trashed = false`, pageSize: 1000, pageToken, corpora: 'drive', driveId: DRIVE, includeItemsFromAllDrives: true, ...T, fields: 'nextPageToken, files(id,name,mimeType,md5Checksum)' }); o.push(...r.data.files); pageToken = r.data.nextPageToken; } while (pageToken); return o; };
const pasta = async (pai, nome) => { const f = (await filhos(pai)).find(x => x.mimeType === DIR && x.name === nome); if (!f) throw new Error('pasta do mês incompleta: crie as pastas antes'); return f.id; };
const pm = await pasta(RAIZ, `${MES} ${MESES[+MES.slice(5) - 1]}`), fis = await pasta(pm, 'Fiscal'), P = { nota: await pasta(fis, 'Notas fiscais'), cupom: await pasta(fis, 'Cupons fiscais') };
const tem = { nota: await filhos(P.nota), cupom: await filhos(P.cupom) }, md5s = new Set([...tem.nota, ...tem.cupom].map(f => f.md5Checksum)), chs = new Set(tem.nota.map(f => chaveNome(f.name)).filter(Boolean));
const lista = [], pares = new Set(), f5 = f => norm(f).replace(/[^a-z0-9]/g, '').slice(0, 5); const linha = (...a) => lista.push(a);
async function guardar(tipo, nome, mime, buf) {
  const md5 = crypto.createHash('md5').update(buf).digest('hex'); if (md5s.has(md5)) { soma(tipo + ': arquivo repetido'); return 'já estava na pasta'; }
  const p = nome.lastIndexOf('.'); let f = nome, i = 2; while (tem[tipo].some(x => x.name === f)) f = `${nome.slice(0, p)} (${i++})${nome.slice(p)}`;
  if (GRAVAR) { const r = await d.files.create({ requestBody: { name: f, parents: [P[tipo]], appProperties: { robo: 'contab-docs' } }, media: { mimeType: mime, body: Readable.from([buf]) }, fields: 'id,md5Checksum', ...T }); if (r.data.md5Checksum !== md5) throw new Error('arquivo gravado diferente do original: parei'); }
  md5s.add(md5); tem[tipo].push({ name: f, md5Checksum: md5 }); soma(tipo + (GRAVAR ? ': guardado ' : ': a guardar ') + nome.slice(p + 1)); return f;
}
const ca = await caEntrar(); await ca.p.waitForTimeout(4000);
await ca.p.evaluate(() => { location.href = 'https://pro.contaazul.com/#/ca/conta-ia/captura'; }); await ca.p.waitForTimeout(9000);
const cru = async u => { const r = await ca.p.evaluate(async ([u, h]) => { try { const r = await fetch(u, { credentials: 'include', headers: h }); if (!r.ok) return null; const b = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); } catch { return null; } }, [u, ca.cab]); return r ? Buffer.from(r, 'base64') : null; };

// 1) Notas de compra importadas
const ini = Date.parse(MES + '-01T03:00:00Z'), notas = [], ids = new Set();
for (let pg = 0; pg < 20; pg++) { const x = await ca.api('GET', `${S}/app/productinvoice/v1/imported?page=${pg}&pageSize=100&modifiedAfter=${ini}`); if (x.status !== 200) throw new Error('lista de notas: ' + x.status); const L = Array.isArray(x.j) ? x.j : (x.j?.items || x.j?.data || Object.values(x.j || {}).find(Array.isArray) || []); for (const y of L) if (!ids.has(y.invoiceId)) { ids.add(y.invoiceId); notas.push(y); } if (L.length < 100) break; }
for (const x of notas) {
  if (x.emission && new Date(+x.emission - 3 * 36e5).toISOString().slice(0, 7) !== MES) { soma('nota: outro mês'); continue; }
  if (/CANCEL/i.test(x.status || '')) { soma('nota: cancelada'); linha('Nota', '', x.recipient, x.number, brl(x.value), 'Cancelada, não guardada'); continue; }
  const c = String(x.invoiceId || '').replace(/^NFe/, ''), b = `${S}/app/invoice/import/purchase/download/${c}`, xml = await cru(b + '.xml');
  if (!xml || !/<infNFe[\s>]/.test(xml.toString('utf8'))) { soma('nota: XML não veio'); linha('Nota', '', x.recipient, x.number, brl(x.value), 'XML não veio'); continue; }
  const t = xml.toString('utf8'), ide = bloco(t, 'ide'), dia = (tag(ide, 'dhEmi') || tag(ide, 'dEmi')).slice(0, 10), dev = tag(ide, 'finNFe') === '4' || /devoluc/i.test(norm(tag(ide, 'natOp')));
  const base = `${dia} - ${limpo(ent(tag(bloco(t, 'emit'), 'xNome')))} - NF ${tag(ide, 'serie')}-${tag(ide, 'nNF')}${dev ? ' (devolucao)' : ''}`, val = brl(tag(bloco(t, 'ICMSTot'), 'vNF')); let sit = []; pares.add(f5(ent(tag(bloco(t, 'emit'), 'xNome'))) + '|' + val);
  if (chs.has(chaveNome(base + '.xml'))) soma('nota: XML já estava'); else { await guardar('nota', base + '.xml', 'application/xml', xml); chs.add(chaveNome(base + '.xml')); sit.push('XML'); }
  if (chs.has(chaveNome(base + '.pdf'))) soma('nota: PDF já estava'); else { const pdf = await cru(b + '.pdf'); if (pdf?.subarray(0, 4).toString() === '%PDF') { await guardar('nota', base + '.pdf', 'application/pdf', pdf); chs.add(chaveNome(base + '.pdf')); sit.push('PDF'); } else { soma('nota: PDF não veio'); sit.push('faltou o PDF'); } }
  linha('Nota', dia, ent(tag(bloco(t, 'emit'), 'xNome')), tag(ide, 'nNF'), val, (sit.length ? 'Entrou agora: ' + sit.join(' e ') : 'Já estava na pasta') + (dev ? '. Devolução' : '') + (tag(ide, 'natOp') && /remessa|retorno|bonifica|comodato|conserto/i.test(norm(tag(ide, 'natOp'))) ? '. Não é compra (remessa ou retorno)' : ''));
}
// 2) Documentos da CONTA IA enviados desde o começo do mês (inclusive os já resolvidos)
const r = await ca.api('GET', IA + '/documents'), docs = (Array.isArray(r.j) ? r.j : []).filter(x => Date.parse(x.createdAt) >= ini), vistos = new Set();
console.log('CONTA IA: status', r.status, '| do mês em diante:', docs.length, '| situações:', JSON.stringify(docs.reduce((o, x) => (o[x.status] = (o[x.status] || 0) + 1, o), {})));
// Documento já resolvido não traz a lista de leituras: a leitura única vem direto no detalhe.
const caixa = new Map(((await ca.api('GET', IA + '/documents/inbox/entry')).j || []).map(x => [x.id, x.statements]));
const valorDe = b => { const p = Array.isArray(b.installments) ? b.installments : [], um = i => { const c = i.valueComposition || {}; return [c.netValue, c.totalValue, c.grossValue, c.value, i.value].map(v => v == null || v === '' ? NaN : +v).find(v => v > 0); }, L = p.map(um); return L.length && L.every(v => v > 0) ? Math.round(L.reduce((a, v) => a + v, 0) * 100) / 100 : null; };
let forma = '';
for (const x of docs) { x.statements ||= caixa.get(x.id); if (x.statements?.length) continue;
  const b = (await ca.api('GET', `${IA}/documents/${x.id}/financial/statements`)).j?.businessData; if (!b) continue;
  forma ||= 'leitura: ' + Object.keys(b).join(',') + ' | parcela: ' + Object.keys((b.installments || [])[0]?.valueComposition || {}).join(',');
  x.det = b; x.statements = [{ documentType: b.documentType, beneficiaryName: b.negotiatorName, value: valorDe(b) }]; }
console.log(forma, '| resolvidos sem valor:', docs.filter(x => x.det && x.statements[0].value == null).length, '| tipos:', JSON.stringify(docs.reduce((o, x) => { const t = x.statements?.[0]?.documentType || 'sem leitura'; o[t] = (o[t] || 0) + 1; return o; }, {})));
const TIPO = { FISCAL_RECEIPT: 'Cupom', PRODUCT_INVOICE: 'Nota (foto)', SERVICE_INVOICE: 'Nota de serviço' };
for (const x of docs) {
  if (x.deletedAt || x.deleted) { soma('conta ia: excluído'); continue; }
  if (!x.statements?.length) { soma('conta ia: sem leitura'); linha('CONTA IA', '', '', '', '', 'O Conta Azul não leu o documento'); continue; }
  const s = x.statements[0], det = x.det || (await ca.api('GET', `${IA}/documents/${x.id}/financial/statements/${s.extractionId}`)).j?.businessData || {};
  const dia = [s.documentDate, det.competenceDate].map(v => v ? new Date(typeof v === 'number' ? v : String(v).length === 10 ? v + 'T12:00:00Z' : v) : null).filter(v => v && !isNaN(v)).map(v => v.toISOString().slice(0, 10))[0] || new Date(Date.parse(x.createdAt) - 3 * 36e5).toISOString().slice(0, 10);
  if (dia.slice(0, 7) !== MES) { soma('conta ia: documento de outro mês'); linha(TIPO[s.documentType] || 'CONTA IA', dia, '', '', '', 'É de outro mês, não guardado'); continue; }
  const forn = s.beneficiaryName || det.negotiatorName || '', tudo = norm([x.title, s.beneficiaryName, s.summary, s.description, s.categoryName, det.description, det.observation, det.categoryRatio?.categoryName, ...(Array.isArray(det.categoryRatio) ? det.categoryRatio.map(c => c.categoryName) : [])].join(' '));
  if (!TIPO[s.documentType] || RESTRITO.test(tudo)) { soma('conta ia: fora (pagamento, pessoal ou honorário)'); linha('CONTA IA', dia, '', '', '', 'Não guardado: pode mostrar pagamento a pessoa'); continue; }
  if (SAUDE.test(norm(forn) + ' ' + tudo)) { soma('conta ia: fora (saúde)'); linha('CONTA IA', dia, '', '', '', 'Não guardado: pode mostrar atendimento de saúde de uma pessoa'); continue; }
  const nf = String(det.externalReference || '').replace(/\D/g, '').replace(/^0+/, ''), v = s.value ?? null, k = [norm(forn), brl(v), nf || dia].join('|');
  if (vistos.has(k)) { soma('conta ia: repetido'); continue; } vistos.add(k);
  const tipo = s.documentType === 'FISCAL_RECEIPT' ? 'cupom' : 'nota', rot = tipo === 'cupom' ? 'Cupom' : s.documentType === 'SERVICE_INVOICE' ? 'NFS-e' : 'NF', base = tipo === 'cupom' ? `${dia} - ${limpo(forn) || 'A conferir'} - Cupom${nf ? ' ' + nf : ''}${v != null ? ' - R$ ' + brl(v) : ''}` : `${dia} - ${limpo(forn) || 'A conferir'} - ${rot} ${nf || 'sem numero'}`;
  if (tipo === 'nota' && ((s.documentType === 'PRODUCT_INVOICE' && pares.has(f5(forn) + '|' + brl(v))) || nf && [...chs].some(c => c.startsWith(nf + '|') && c.endsWith('|img')))) { soma('conta ia: nota já estava'); linha(TIPO[s.documentType], dia, forn, nf, brl(v), 'Já estava na pasta'); continue; }
  const a = (await ca.api('POST', S + '/contaazul-bff/ca-gateway/v1/attachment-downloads', { id: x.externalFileId })).j, f = a?.url && /^https:\/\/[\w.-]+\.amazonaws\.com\//.test(a.url) ? await fetch(a.url).catch(() => null) : null;
  if (!f?.ok) { soma('conta ia: arquivo não veio'); linha(TIPO[s.documentType], dia, forn, nf, brl(v), 'O arquivo não veio'); continue; }
  const buf = Buffer.from(await f.arrayBuffer()), h = buf.subarray(0, 12), m = h.toString('latin1').startsWith('%PDF') ? ['application/pdf', 'pdf'] : h[0] === 0xff ? ['image/jpeg', 'jpg'] : h[0] === 0x89 ? ['image/png', 'png'] : h.toString('latin1').includes('WEBP') ? ['image/webp', 'webp'] : h.toString('latin1').includes('ftyp') ? ['image/heic', 'heic'] : null;
  if (!m) { soma('conta ia: formato desconhecido'); linha(TIPO[s.documentType], dia, forn, nf, brl(v), 'Formato desconhecido'); continue; }
  const g = await guardar(tipo, `${base}.${m[1]}`, m[0], buf); if (tipo === 'nota' && nf) chs.add(chaveNome(base + '.pdf')); linha(TIPO[s.documentType], dia, forn, nf, brl(v), g === 'já estava na pasta' ? 'Já estava na pasta' : 'Entrou agora');
}
await ca.fechar();
// 3) Lista do robô na pasta do mês
if (GRAVAR) {
  const c = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const csv = [['Tipo', 'Data', 'Fornecedor', 'Número', 'Valor (R$)', 'Situação'], ...lista.sort((a, b) => (a[0] + a[1]).localeCompare(b[0] + b[1]))].map(l => l.map(c).join(',')).join('\n') + '\n', nome = `Lista do Conta Azul ${MES} (não editar)`, media = { mimeType: 'text/csv', body: Readable.from([Buffer.from(csv)]) };
  const f = (await filhos(pm)).find(x => x.name === nome && x.mimeType === PLAN); if (f) await d.files.update({ fileId: f.id, media, ...T }); else await d.files.create({ requestBody: { name: nome, mimeType: PLAN, parents: [pm] }, media, fields: 'id', ...T });
}
console.log(GRAVAR ? 'GRAVADO' : 'ENSAIO (nada gravado)', '| notas importadas:', notas.length); for (const k of Object.keys(n).sort()) console.log('  ', k + ':', n[k]);
