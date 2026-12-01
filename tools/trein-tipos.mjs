// PREVINE · Organiza os treinamentos sem tipo (decisões do Gustavo em 01/12/2026, 06h04):
// - Integração ArcelorMittal: data >= 19/09/2025 = validade indeterminada; antes disso = 2 anos.
// - Take Care (níveis 1, 2, 3) e Safety (níveis 1, 2): sem validade; controlar o nível feito.
// - NR-34 trabalho a quente, NR-11 ponte rolante, NR-18 construção civil: 2 anos.
// - Certificados de curso (eletricista, mecânico…): tipo "Certificado de qualificação profissional" (histórico, sem validade).
// - Ensino médio / escolaridade: tipo "Certificado de escolaridade" (fica guardado, sem controle).
// - NR-01 e NR-59: desconsiderar (marcados com desconsiderar=true; nada é apagado).
// - NR-05: aguardando o Gustavo ver um modelo (não mexe).
// MODO=teste (só conta) | gravar. Repositório público: o log mostra só contagens.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const GRAVAR = process.env.MODO === 'gravar';
const UPD = () => admin.firestore.FieldValue.serverTimestamp();
const norm = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const addMeses = (s, n) => { const x = new Date(s + 'T12:00:00Z'); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); };

const TIPOS = {
  integracao_am: { nome: 'Integração de segurança ArcelorMittal', norma: 'INTEGRAÇÃO', validadeMeses: 24, cargaHoraria: 0, regraValidade: 'a partir de 19/09/2025 indeterminada; antes, 24 meses' },
  takecare: { nome: 'Take Care', norma: 'TAKE CARE', validadeMeses: 0, cargaHoraria: 0, niveis: [1, 2, 3], semValidade: true },
  safety: { nome: 'Safety', norma: 'SAFETY', validadeMeses: 0, cargaHoraria: 0, niveis: [1, 2], semValidade: true },
  nr34: { nome: 'NR-34 · Trabalho a quente', norma: 'NR-34', validadeMeses: 24, cargaHoraria: 0 },
  nr11: { nome: 'NR-11 · Operação de ponte rolante', norma: 'NR-11', validadeMeses: 24, cargaHoraria: 0 },
  nr18: { nome: 'NR-18 · Construção civil', norma: 'NR-18', validadeMeses: 24, cargaHoraria: 0 },
  cert_prof: { nome: 'Certificado de qualificação profissional', norma: 'QUALIFICAÇÃO', validadeMeses: 0, cargaHoraria: 0, semValidade: true },
  escolaridade: { nome: 'Certificado de escolaridade', norma: 'ESCOLARIDADE', validadeMeses: 0, cargaHoraria: 0, semValidade: true, semControle: true },
};
for (const [id, t] of Object.entries(TIPOS)) {
  const ref = db.doc('trein_tipos/' + id); const ex = await ref.get();
  if (GRAVAR) await ref.set({ ...t, criadoPor: 'organizacao 01/12/2026 (Gustavo)', ...(ex.exists ? {} : { criadoEm: new Date().toISOString() }), _upd: UPD() }, { merge: true });
}

function nivel(texto, max) {
  const T = norm(texto);
  const m = T.match(/(?:TAKE CARE|SAFETY)\s*(?:NIVEL|MODULO|N)?\s*(I{1,3}|[1-3])\b/) || T.match(/(?:NIVEL|MODULO)\s*(I{1,3}|[1-3])\b/);
  if (!m) return null; const v = { I: 1, II: 2, III: 3 }[m[1]] || +m[1]; return v >= 1 && v <= max ? v : null;
}
const docs = []; (await db.collection('treinamentos').get()).forEach(d => docs.push({ id: d.id, ref: d.ref, ...d.data() }));
const inv = new Map(); // texto do arquivo (inventário) para achar o nível
const cont = { total: docs.length, integracao: 0, integIndet: 0, integ2anos: 0, takecare: 0, safety: 0, comNivel: 0, nr34: 0, nr11: 0, nr18: 0, certProf: 0, escolaridade: 0, desconsiderar: 0, nr05: 0, outros: 0 };
let lote = db.batch(), n = 0;
const grava = async (ref, dados) => { if (!GRAVAR) return; lote.set(ref, { ...dados, _upd: UPD() }, { merge: true }); if (++n >= 300) { await lote.commit(); lote = db.batch(); n = 0; } };
for (const t of docs) {
  const nome = norm(t.tipoNome), nr = norm(t.norma).replace(/ /g, '');
  let up = null;
  if (/INTEGRA/.test(nome) || t.tipoId === 'integracao_am') {
    cont.integracao++; const d = t.termino || '';
    up = { tipoId: 'integracao_am', tipoNome: TIPOS.integracao_am.nome, norma: 'INTEGRAÇÃO' };
    if (d && d >= '2025-09-19') { up.validade = ''; up.validadeIndeterminada = true; cont.integIndet++; }
    else if (d) { up.validade = addMeses(d, 24); up.validadeIndeterminada = false; cont.integ2anos++; }
  } else if (t.tipoId) { continue; }
  else if (/TAKE CARE/.test(nome) || /SAFETY/.test(nome)) {
    const tc = /TAKE CARE/.test(nome); const id = tc ? 'takecare' : 'safety';
    let txt = (t.arquivoDrive && t.arquivoDrive.nome) || '';
    if (t.id.startsWith('hist_')) { const k = t.id.slice(5).split('_')[0]; if (!inv.has(k)) { const d = await db.doc('drive_inv/' + k).get(); inv.set(k, d.exists ? (d.data().tx || '') : ''); } txt += ' ' + inv.get(k); }
    const nv = nivel(txt, tc ? 3 : 2);
    up = { tipoId: id, tipoNome: TIPOS[id].nome + (nv ? ' ' + nv : ''), norma: TIPOS[id].norma, nivel: nv || null, validade: '' };
    cont[id]++; if (nv) cont.comNivel++;
  } else if (/^NR-?(01|1|59)$/.test(nr)) { up = { desconsiderar: true }; cont.desconsiderar++; }
  else if (/^NR-?0?5$/.test(nr)) { cont.nr05++; continue; }
  else if (/^NR-?34$/.test(nr)) { up = { tipoId: 'nr34', tipoNome: TIPOS.nr34.nome, validade: t.termino ? addMeses(t.termino, 24) : '' }; cont.nr34++; }
  else if (/^NR-?11$/.test(nr)) { up = { tipoId: 'nr11', tipoNome: TIPOS.nr11.nome, validade: t.termino ? addMeses(t.termino, 24) : '' }; cont.nr11++; }
  else if (/^NR-?18$/.test(nr)) { up = { tipoId: 'nr18', tipoNome: TIPOS.nr18.nome, validade: t.termino ? addMeses(t.termino, 24) : '' }; cont.nr18++; }
  else if (/^CERTIFICADO/.test(nome) || !nr) {
    const esc = /ENSINO (MEDIO|FUNDAMENTAL)|ESCOLAR|DIPLOMA|SUPLETIVO|EJA\b|CONCLUSAO DO ENSINO/.test(nome + ' ' + norm(t.arquivoDrive && t.arquivoDrive.nome));
    const id = esc ? 'escolaridade' : 'cert_prof';
    up = { tipoId: id, tipoNome: (esc ? 'Escolaridade: ' : 'Qualificação: ') + String(t.tipoNome || '').replace(/^Certificado:\s*/i, ''), norma: TIPOS[id].norma, validade: '' };
    cont[esc ? 'escolaridade' : 'certProf']++;
  } else { cont.outros++; continue; }
  await grava(t.ref, up);
}
if (GRAVAR && n) await lote.commit();
await db.doc('config/trein_tipos_org').set({ em: new Date().toISOString(), modo: GRAVAR ? 'gravar' : 'teste', cont });
console.log((GRAVAR ? 'GRAVADO' : 'TESTE') + ' ·', JSON.stringify(cont));
