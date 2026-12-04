// PREVINE · Kit adicional "Trabalho a quente (NR-34)" (pedido do Gustavo 04/12). EPIs que faltam entram sem CA (preencher no cadastro).
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const GRAVAR = process.env.MODO === 'gravar';
const agora = new Date().toISOString();
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const epis = (await db.collection('epis').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const porCA = ca => epis.find(p => String(p.ca || '').trim() === ca);
const idDe = { perneira: (porCA('16032') || {}).id, pff2: (porCA('38504') || {}).id, auric: (porCA('5745') || {}).id };
const NOVOS = [['mascara', 'Máscara de solda (escurecimento automático)'], ['luva', 'Luva de raspa para soldador'], ['avental', 'Avental de raspa'], ['mangote', 'Mangote de raspa']];
for (const [chave, nome] of NOVOS) {
  const ex = epis.find(p => norm(p.nome) === norm(nome));
  if (ex) { idDe[chave] = ex.id; console.log('EPI já existe', nome); continue; }
  console.log(GRAVAR ? 'EPI novo (sem CA)' : 'EPI novo seria criado (sem CA)', nome);
  if (GRAVAR) { const r = db.collection('epis').doc(); await r.set({ nome, ca: '', validadeCA: '', caSituacao: '', categoria: 'EPI', vidaUtilDias: 0, custo: 0, estoque: 0, estoqueMin: 0, criadoEm: agora, _upd: admin.firestore.FieldValue.serverTimestamp() }); idDe[chave] = r.id; } else idDe[chave] = 'NOVO_' + chave;
}
if (!idDe.perneira || !idDe.pff2 || !idDe.auric) console.log('ATENÇÃO: EPI existente não achado pelo CA', JSON.stringify({ perneira: !!idDe.perneira, pff2: !!idDe.pff2, auric: !!idDe.auric }));
const L = a => a.join('\n');
const os = {
  atividades: 'Atividades de soldagem, corte, esmerilhamento e outras que geram chama, faísca ou calor (solda elétrica, oxicorte, maçarico e lixadeira), em oficinas, áreas da planta e obras.',
  riscos: L([
    'Acidente | Incêndio e explosão por faíscas, respingos e chama | Queimaduras graves, danos ao patrimônio | Alto | Análise de risco e permissão de trabalho a quente; remover ou proteger combustíveis; extintor ao alcance e vigia de fogo quando exigido',
    'Acidente | Queimaduras por metal quente, respingos e peças recém-soldadas | Queimaduras de 1º a 3º grau | Alto | Vestimenta de raspa, luvas, perneiras e avental; sinalizar peças quentes',
    'Físico | Radiação do arco de solda e luminosidade | Lesão nos olhos, queimadura da pele | Alto | Máscara com filtro adequado; pele coberta; biombos no entorno',
    'Químico | Fumos metálicos e gases da soldagem | Doenças respiratórias, intoxicação | Alto | Ventilação e exaustão; protetor respiratório adequado',
    'Acidente | Vazamento, retrocesso de chama e queda de cilindros de gás | Explosão, incêndio, impacto | Alto | Cilindros em pé, fixos e afastados do calor; válvulas e mangueiras inspecionadas; válvula corta-chama',
    'Acidente | Choque elétrico no equipamento de solda | Queimadura, parada cardíaca | Alto | Cabos, garras e porta-eletrodo íntegros; aterramento da máquina',
    'Físico | Ruído e projeção de partículas no esmerilhamento e corte | Perda auditiva, lesão nos olhos | Médio | Protetor auricular e protetor facial; disco e proteção da lixadeira adequados']),
  medidas: L([
    'Executar somente com treinamento NR-34 válido, aptidão no ASO e autorização',
    'Fazer análise de risco (APR) e emitir a permissão de trabalho a quente antes de iniciar',
    'Remover ou proteger materiais combustíveis no entorno; isolar e sinalizar a área; manter extintor adequado ao alcance',
    'Manter vigia de fogo quando exigido e vistoriar a área ao final, com observação contra reignição',
    'Garantir ventilação e exaustão; usar protetor respiratório nos fumos de solda',
    'Inspecionar cabos, porta-eletrodo, mangueiras, maçarico, válvulas e cilindros antes do uso',
    'Usar vestimenta de raspa, máscara de solda, luvas, perneiras, avental e mangote, limpos e sem óleo ou graxa']),
  proibicoes: L([
    'Executar trabalho a quente sem permissão de trabalho e sem remover os combustíveis do entorno',
    'Soldar ou cortar recipiente que continha inflamável sem liberação formal',
    'Usar equipamento com cabo, mangueira, válvula ou cilindro danificado',
    'Deixar o local sem vistoriar o risco de reignição',
    'Soldar sem proteção ocular e respiratória adequadas']),
  treinamentos: 'NR-34 (trabalho a quente, 24 h) com reciclagem conforme a validade; NR-06; NR-35 quando o serviço for em altura'
};
const epiLinhas = [['mascara', 1], ['luva', 2], ['avental', 1], ['mangote', 1], ['perneira', 1], ['pff2', 1], ['auric', 1]].filter(([c]) => idDe[c]).map(([c, q]) => ({ epiId: idDe[c], qtd: q }));
const ex = (await db.collection('kits').get()).docs.find(d => d.data().adicional === 'quente');
const doc = { nome: 'Adicional · Trabalho a quente (NR-34)', funcao: '', funcoesAlt: [], epis: epiLinhas, ferramentas: [], os, adicional: 'quente', _upd: admin.firestore.FieldValue.serverTimestamp() };
console.log(ex ? 'ATUALIZA' : 'CRIA', doc.nome, '· EPIs', epiLinhas.length);
if (GRAVAR) { if (ex) await ex.ref.update(doc); else await db.collection('kits').doc().set(Object.assign({ criadoEm: agora }, doc)); }
console.log(GRAVAR ? 'GRAVADO' : 'TESTE (nada gravado)');
