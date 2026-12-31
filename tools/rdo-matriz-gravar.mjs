// Grava a matriz de lançamentos do Portal RDO em rdo_matriz/{AAAA-MM} (aba "Matriz RDO" do Resumo financeiro).
// Para o robô de lançamento chamar toda manhã, depois de lançar: ARQ=<caminho do JSON> GRAVAR=1 node rdo-matriz-gravar.mjs
// Ou, com o JSON na pasta restrita do Drive: RESTRITO=matriz-2026-12.json GRAVAR=1 node rdo-matriz-gravar.mjs
// Sem GRAVAR=1 só confere o arquivo e mostra contagens (nada é gravado). O log só mostra contagens (repositório público).
// Formato do JSON: ver o comentário no início de financeiro/matriz.js.
import fs from 'node:fs';

const ARQ = process.env.ARQ || '';
const GRAVAR = process.env.GRAVAR === '1';
const ESTADOS = ['OK', 'OKN', 'MP', 'RP', 'R', 'X', 'SR', 'FT', 'AB', 'AJ', 'FG', 'FER', 'NM', 'DS', 'NL', 'FUT']; // AJ: ausência justificada do RHiD (rdo-matriz-dia)

export function conferir(J) {
  const erros = [];
  if (!/^\d{4}-\d{2}$/.test(J.mes || '')) erros.push('mes fora do formato AAAA-MM');
  if (!Array.isArray(J.pessoas) || !J.pessoas.length) erros.push('sem pessoas');
  if (!J.estados || typeof J.estados !== 'object') erros.push('sem estados');
  const cont = {};
  for (const P of J.pessoas || []) {
    if (!P.nome || !P.om || !P.login) erros.push('linha sem nome, OM ou login');
    for (const c of Object.values(P.d || {})) { if (!ESTADOS.includes(c.e)) erros.push('estado desconhecido: ' + c.e); cont[c.e] = (cont[c.e] || 0) + 1; }
  }
  for (const e of J.erros || []) if (!e.nome || !Array.isArray(e.dias)) { erros.push('erro para lançar sem nome ou dias'); break; }
  const bytes = Buffer.byteLength(JSON.stringify(J));
  if (bytes > 950 * 1024) erros.push('documento grande demais para o Firestore: ' + bytes + ' bytes');
  return { erros: [...new Set(erros)].slice(0, 20), cont, bytes, linhas: (J.pessoas || []).length, pendencias: (J.erros || []).length };
}

export async function gravar(db, J) {
  const doc = Object.assign({}, J, { gravadoEm: new Date().toISOString() });
  await db.doc('rdo_matriz/' + J.mes).set(doc);
  return J.mes;
}

if (process.argv[1] && process.argv[1].endsWith('rdo-matriz-gravar.mjs')) {
  // RESTRITO=<nome>: lê o JSON da pasta restrita do Drive (os dados têm nomes e valores; o repositório é público)
  let txt = null;
  if (process.env.RESTRITO) { const { lerRestrito } = await import('./rdo-comum.mjs'); txt = await lerRestrito(process.env.RESTRITO); }
  else if (ARQ && fs.existsSync(ARQ)) txt = fs.readFileSync(ARQ, 'utf8');
  if (!txt) { console.log('Arquivo da matriz não encontrado (ARQ ou RESTRITO).'); process.exit(1); }
  const J = JSON.parse(typeof txt === 'string' ? txt : JSON.stringify(txt));
  const r = conferir(J);
  console.log(`Matriz ${J.mes}: ${r.linhas} linhas, ${r.pendencias} erros para lançar, ${r.bytes} bytes, dias por estado ${JSON.stringify(r.cont)}`);
  if (r.erros.length) { console.log('Erros: ' + r.erros.join('; ')); process.exit(1); }
  if (!GRAVAR) { console.log('Só conferência (GRAVAR != 1): nada gravado.'); process.exit(0); }
  const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
  if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(1); }
  const admin = (await import('firebase-admin')).default;
  admin.initializeApp({ credential: admin.credential.cert(sa) });
  console.log('Gravado rdo_matriz/' + await gravar(admin.firestore(), J));
}
