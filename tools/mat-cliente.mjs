// PREVINE · Matrícula do cliente (ArcelorMittal, começa com 700…) → funcionarios.matCliente.
// Fontes (todas vindas das planilhas do Drive já lidas): med_cfg/pn (vínculo PN→funcionário), med_mes (PN + nome do acompanhamento), med_lista (lista mensal de funcionários), campos pn/matriculaAM do cadastro.
// Só preenche campo VAZIO; PN com mais de um funcionário ou funcionário com mais de um PN não é gravado. Log: só contagens.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const GRAVAR = process.env.MODO === 'gravar';
const norm = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const so = v => String(v ?? '').replace(/\D/g, '');
const pnOk = p => /^70[0-2]\d{5}$/.test(p);
const F = []; (await db.collection('funcionarios').get()).forEach(d => F.push(Object.assign({ id: d.id }, d.data())));
const ids = new Set(F.map(f => f.id));
const porNome = new Map(); F.forEach(f => { const k = norm(f.nome); if (!k) return; const a = porNome.get(k) || []; a.push(f); porNome.set(k, a); });
const achaNome = nome => { const a = porNome.get(norm(nome)) || []; if (a.length === 1) return a[0]; const at = a.filter(f => f.ativo !== false); return at.length === 1 ? at[0] : null; };
const C = new Map(); // pn -> { fids:Set, nomes:Set, fontes:Set }
const pnC = pn => { if (!C.has(pn)) C.set(pn, { fids: new Set(), nomes: new Set(), fontes: new Set() }); return C.get(pn); };
const mapa = (await db.doc('med_cfg/pn').get()).data() || {};
for (const [pn, fid] of Object.entries(mapa.map || {})) { const p = so(pn); if (pnOk(p) && ids.has(fid)) { const c = pnC(p); c.fids.add(fid); c.fontes.add('vínculo'); } }
(await db.collection('med_mes').get()).forEach(d => { const o = d.data(); const p = so(o.pn); if (!pnOk(p)) return; const c = pnC(p); if (o.fid && ids.has(o.fid)) c.fids.add(o.fid); if (o.nome) c.nomes.add(o.nome); c.fontes.add('acompanhamento'); });
(await db.collection('med_lista').get()).forEach(d => { const o = d.data(); const raiz = o.p || o.P || o.pessoas || o; for (const [k, v] of Object.entries(raiz || {})) { const p = so(k); if (!pnOk(p) || !v || typeof v !== 'object') continue; const c = pnC(p); if (v.nome) c.nomes.add(v.nome); c.fontes.add('lista mensal'); } });
F.forEach(f => { for (const k of ['pn', 'matriculaAM', 'matCliente']) { const p = so(f[k]); if (pnOk(p)) { const c = pnC(p); c.fids.add(f.id); c.fontes.add('cadastro'); } } });
// documentos do Drive já identificados por pessoa (crachá, ficha, integração, ASO...) que trazem a matrícula 700… no texto
const porCpf = new Map(F.filter(f => so(f.cpf).length === 11).map(f => [so(f.cpf), f.id]));
const idDe = k => { k = String(k || ''); if (k.startsWith('cpf_')) return porCpf.get(k.slice(4)); const i = k.slice(2); return ids.has(i) ? i : (ids.has(k) ? k : null); };
let docsMat = 0;
for (const tipo of ['INTEGRACAO', 'ASO', 'DOCUMENTOS PESSOAIS', 'CRC', 'FICHA EPI', 'TERMO EPI', 'TAKE CARE', 'SAFETY', 'ORDEM DE SERVICO', 'CERTIFICADO']) (await db.collection('drive_inv').where('tipo', '==', tipo).select('pkey', 'tx', 'salario').get()).forEach(d => { const o = d.data(); if (!o.pkey || o.salario) return; const id = idDe(o.pkey); if (!id) return; const ms = [...new Set((String(o.tx || '').match(/(?<!\d)700\d{5}(?!\d)/g) || []))]; if (ms.length !== 1) return; const c = pnC(ms[0]); c.fids.add(id); c.fontes.add('documento do Drive'); docsMat++; });
{ // diagnóstico (só contagens): onde aparece 700xxxxx no inventário, qualquer tipo
  const por = {}; let semPessoa = 0;
  for (const tipo of ['CRC', 'DOCUMENTOS PESSOAIS', 'FICHA EPI', 'TERMO EPI', 'ORDEM DE SERVICO', 'INTEGRACAO', 'ASO', 'LISTA FUNCIONARIOS', 'MEDICAO', 'PONTO', 'ROLETA', 'CERTIFICADO', 'NR', 'TAKE CARE', 'SAFETY']) { let n = 0, np = 0; (await db.collection('drive_inv').where('tipo', '==', tipo).select('pkey', 'tx').get()).forEach(d => { const o = d.data(); const ms = String(o.tx || '').match(/(?<!\d)700\d{5}(?!\d)/g); if (ms) { n++; if (!o.pkey) np++; } }); por[tipo] = n + '/' + np; }
  console.log('docs com 700xxxxx por tipo (total/sem pessoa):', JSON.stringify(por));
  const pre = {}; (await db.collection('med_mes').select('pn').get()).forEach(d => { const p = so(d.data().pn); const k = p.length + ':' + p.slice(0, 3); pre[k] = (pre[k] || 0) + 1; }); console.log('PN no med_mes (tamanho:3 primeiros):', JSON.stringify(Object.fromEntries(Object.entries(pre).sort((a, b) => b[1] - a[1]).slice(0, 8))));
  const em = await db.collection('cache').doc('emails').get(); console.log('cache de e-mails existe:', em.exists);
}
console.log('documentos do Drive com matrícula 700… (uma por documento):', docsMat);
// resolve PN -> funcionário
const por = new Map(); let amb = 0, semAch = 0; const pnsSem = [];
for (const [pn, c] of C) {
  let alvo = null;
  if (c.fids.size === 1) alvo = [...c.fids][0];
  else if (c.fids.size > 1) { amb++; continue; }
  else { const achados = new Set([...c.nomes].map(achaNome).filter(Boolean).map(f => f.id)); if (achados.size === 1) alvo = [...achados][0]; else { if (achados.size > 1) amb++; else semAch++; pnsSem.push(pn); continue; } }
  const a = por.get(alvo) || new Set(); a.add(pn); por.set(alvo, a);
}
let grav = 0, jaTem = 0, multi = 0, conflito = 0; const sets = [];
for (const [fid, pns] of por) { const f = F.find(x => x.id === fid); if (pns.size > 1) { multi++; continue; } const pn = [...pns][0]; if (so(f.matCliente)) { if (so(f.matCliente) !== pn) conflito++; else jaTem++; continue; } sets.push([fid, pn]); }
console.log('PNs 700… encontrados:', C.size, '· ligados a funcionário:', por.size, '· ambíguos:', amb, '· sem funcionário:', semAch, '· funcionário com mais de um PN:', multi, '· já preenchidos:', jaTem, '· conflito com o já preenchido:', conflito, '· a gravar:', sets.length);
const ativos = F.filter(f => f.ativo !== false && !['Desistiu', 'Em admissão'].includes(f.situacao)); const comMat = new Set([...sets.map(s => s[0]), ...F.filter(f => so(f.matCliente)).map(f => f.id)]);
console.log('Ativos:', ativos.length, '· com matrícula depois da gravação:', ativos.filter(f => comMat.has(f.id)).length);
if (GRAVAR) { for (let k = 0; k < sets.length; k += 400) { const b = db.batch(); sets.slice(k, k + 400).forEach(([fid, pn]) => b.update(db.doc('funcionarios/' + fid), { matCliente: pn, matClienteOrigem: 'planilhas do Drive (medição/lista mensal)', _upd: admin.firestore.FieldValue.serverTimestamp() })); await b.commit(); grav += Math.min(400, sets.length - k); } console.log('Gravados:', grav); }
else console.log('Modo teste: nada gravado.');
