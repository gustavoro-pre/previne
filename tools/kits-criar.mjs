// PREVINE · Cria os kits (EPI + OS) de Eletricista, Mecânico, Mantenedor e Torneiro e os EPIs que faltam no cadastro.
// Aprovado pelo Gustavo em 04/12/2026 (documento "Kits por função v2" + GHE do PGR/PCMSO). Idempotente: atualiza o kit se já existir pelo nome.
// MODO=gravar grava; qualquer outro valor só mostra o que faria.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const GRAVAR = process.env.MODO === 'gravar';
const agora = new Date().toISOString();

// ---- EPIs que ainda não estão no cadastro ----
const NOVOS = [
  { chave: 'botina_el', nome: 'Botina de segurança para elétrica', ca: '39718' },
  { chave: 'blusa_nr10', nome: 'Blusa de proteção NR-10 (arco elétrico)', ca: '32393' },
  { chave: 'calca_nr10', nome: 'Calça de proteção NR-10 (arco elétrico)', ca: '32394' }
];
const epis = (await db.collection('epis').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const porCA = ca => epis.find(p => String(p.ca || '').trim() === ca);
const idDe = {};
for (const n of NOVOS) {
  const ex = porCA(n.ca);
  if (ex) { idDe[n.chave] = ex.id; console.log('EPI já existe', n.ca); continue; }
  console.log('EPI novo', n.ca, n.nome);
  if (GRAVAR) { const r = db.collection('epis').doc(); await r.set({ nome: n.nome, ca: n.ca, validadeCA: '', caSituacao: '', categoria: 'EPI', vidaUtilDias: 0, custo: 0, estoque: 0, estoqueMin: 0, criadoEm: agora, _upd: admin.firestore.FieldValue.serverTimestamp() }); idDe[n.chave] = r.id; }
  else idDe[n.chave] = 'NOVO_' + n.chave;
}
const ca = c => { const p = porCA(c); if (!p) throw new Error('EPI com CA ' + c + ' não está no cadastro'); return p.id; };
const E = {
  capacete: ca('29638'), oculos: ca('34082'), auricular: ca('5745'), botina: ca('42330'), multitato: ca('44529'), vaqueta: ca('41152'), facial: ca('36318'), pff2: ca('38504')
};

// ---- textos (exames e observação de EPI: copiados dos kits atuais) ----
const kitsAtuais = (await db.collection('kits').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const base = kitsAtuais.find(k => k.nome === 'OS AJUDANTE') || {};
const exames = (base.os || {}).exames || '', uniforme = (base.os || {}).uniforme || '';
const EMERG = 'Interromper a atividade e isolar a área; acionar a brigada/emergência da planta e o SESMT; não mover a vítima se não houver risco imediato; comunicar ao supervisor todo acidente, incidente ou quase acidente, por menor que seja';
const cab = (ghe) => ({ ghe, setor: 'OPERACIONAL', local: '', base: 'PGR Rev. 08 / PCMSO 2026-2027', codigo: 'FOR-SST-003', revisao: '01', assinante: 'GUSTAVO ROGEL DE ALMEIDA', assinanteCargo: 'Responsável pela empresa', exames, uniforme });

const R_ELET = [
  'Acidente | Choque elétrico em circuitos e painéis | Queimaduras, parada cardiorrespiratória, morte | Alto | Desenergizar, bloquear, etiquetar e testar ausência de tensão; permissão de trabalho; NR-10 válida',
  'Acidente | Arco elétrico | Queimaduras graves | Alto | Vestimenta NR-10 (blusa e calça); distância segura; procedimento de manobra'];
const R_COMUM = [
  'Acidente | Queda de mesmo nível e de altura | Fraturas, contusões | Médio | Organização do local; adicional de altura quando acima de 2 m'];
const R_MEC = [
  'Acidente | Prensamento e cortes por partes móveis | Esmagamento, amputação, cortes | Alto | Bloqueio e etiquetagem de energias; proteções no lugar',
  'Acidente | Energia residual hidráulica ou pneumática | Projeção de fluido, impacto | Médio | Aliviar pressões antes de intervir',
  'Acidente | Queda de materiais e movimentação de cargas | Contusões, fraturas | Alto | Inspeção dos acessórios de içamento; plano de movimentação; não ficar sob carga',
  'Acidente | Projeção de partículas e trabalho a quente | Lesão ocular, queimaduras | Médio | Óculos e protetor facial no esmerilhamento; permissão de trabalho a quente',
  'Químico | Contato com óleo e graxa | Dermatite | Baixo | Luvas; higiene',
  'Físico | Ruído | Perda auditiva | Médio | Protetor auricular'];
const R_ELET2 = [
  'Físico | Ruído e calor em áreas de processo | Perda auditiva, estresse térmico | Médio | Protetor auricular; hidratação e pausas',
  'Acidente | Partes móveis de máquinas | Prensamento, cortes | Médio | Bloqueio de energias; proteções no lugar',
  'Ergonômico | Postura inadequada e peso | Lombalgia, distensões | Baixo | Revezamento; técnica de levantamento; ajuda de outro colega'];

const M_ELET = ['Atuar somente com autorização NR-10 vigente e permissão de trabalho', 'Desenergizar, bloquear, etiquetar e testar ausência de tensão antes de intervir', 'Usar ferramentas isoladas e instrumentos de categoria compatível', 'Inspecionar os EPIs antes do uso', 'Usar a vestimenta NR-10 (blusa e calça) compatível com a análise de risco', 'Manter distância segura de partes energizadas', 'Comunicar qualquer anormalidade ao supervisor'];
const M_MEC = ['Bloquear e etiquetar todas as fontes de energia, incluindo hidráulica e pneumática, e aliviar pressões antes de intervir', 'Usar a ferramenta correta para cada tarefa', 'Inspecionar acessórios de içamento e seguir o plano de movimentação de cargas', 'Usar protetor facial no esmerilhamento', 'Manter a área limpa e organizada'];
const P_ELET = ['Trabalhar em circuito energizado sem procedimento e autorização específicos', 'Usar adornos metálicos (anéis, correntes, relógio)', 'Improvisar ferramentas, jumpers ou anular proteções', 'Retirar bloqueio colocado por outra pessoa', 'Executar atividade sem os EPIs desta OS'];
const P_MEC = ['Intervir em equipamento em movimento', 'Usar torquímetro como alavanca ou prolongar chaves de forma improvisada', 'Permanecer sob carga suspensa', 'Retirar proteções de máquinas sem autorização', 'Executar atividade sem os EPIs desta OS'];

const lista = a => a.join('\n');
const E_BASE = [[E.capacete, 1], [E.oculos, 1], [E.auricular, 1]];
const KITS = [
  { nome: 'OS ELETRICISTA', funcao: 'ELETRICISTA', funcoesAlt: ['ELETRICISTA I', 'ELETRICISTA II', 'ELETRICISTA III', 'ELETRICISTA MONTADOR', 'ELETRICISTA DE MANUTENÇÃO'],
    epis: E_BASE.concat([[idDe.botina_el, 1], [E.multitato, 1], [idDe.blusa_nr10, 2], [idDe.calca_nr10, 2]]),
    os: Object.assign(cab('GHE 02 – ELÉTRICA'), { atividades: 'Manutenção preventiva e corretiva em instalações e equipamentos elétricos de baixa e média tensão: painéis, motores, inversores, iluminação e subestações, incluindo medições e ensaios.',
      riscos: lista(R_ELET.concat(R_COMUM, R_ELET2)), medidas: lista(M_ELET), proibicoes: lista(P_ELET), emergencia: 'Em caso de choque, não tocar na vítima antes de desligar a fonte de energia; ' + EMERG,
      treinamentos: 'NR-10 – Segurança em instalações e serviços em eletricidade (básico)\nNR-12 – Segurança no trabalho em máquinas e equipamentos\nNR-35 – Trabalho em altura (quando trabalhar em altura)' }) },
  { nome: 'OS MECÂNICO', funcao: 'MECÂNICO', funcoesAlt: ['MECÂNICO I', 'MECÂNICO II', 'MECÂNICO III', 'MECÂNICO IIII', 'MECÂNICO SÊNIOR', 'MECÂNICO SENIOR', 'MECÂNICO MONTADOR', 'MECÂNICO DE MANUTENÇÃO', 'MECÂNICO DE MANUTENCA'],
    epis: E_BASE.concat([[E.botina, 1], [E.multitato, 1], [E.vaqueta, 1], [E.facial, 1], [E.pff2, 1]]),
    os: Object.assign(cab('GHE 03 – MECÂNICA'), { atividades: 'Manutenção mecânica preventiva e corretiva: montagem e desmontagem de redutores, bombas, rolamentos, acoplamentos e sistemas hidráulicos e pneumáticos, com ferramentas manuais e elétricas portáteis.',
      riscos: lista(R_MEC.concat(R_COMUM)), medidas: lista(M_MEC), proibicoes: lista(P_MEC), emergencia: EMERG,
      treinamentos: 'NR-06 – Uso, guarda e conservação de EPI\nNR-12 – Segurança no trabalho em máquinas e equipamentos\nNR-34 – Trabalho a quente\nNR-35 – Trabalho em altura (quando trabalhar em altura)' }) },
  { nome: 'OS MANTENEDOR', funcao: 'MANTENEDOR', funcoesAlt: ['MANTENEDOR I', 'MANTENEDOR II', 'MANTENEDOR III'],
    epis: E_BASE.concat([[idDe.botina_el, 1], [E.multitato, 1], [E.vaqueta, 1], [idDe.blusa_nr10, 2], [idDe.calca_nr10, 2], [E.facial, 1]]),
    os: Object.assign(cab('GHE 03 – MECÂNICA / GHE 02 – ELÉTRICA'), { atividades: 'Manutenção preventiva e corretiva mecânica e elétrica de equipamentos e instalações: montagem e desmontagem de componentes mecânicos, sistemas hidráulicos e pneumáticos, e intervenções em painéis, motores e circuitos elétricos de baixa tensão, com ferramentas manuais e elétricas portáteis.',
      riscos: lista(R_ELET.concat(R_MEC, R_COMUM)), medidas: lista(M_MEC.concat(M_ELET.filter(x => !/EPIs antes/.test(x)))), proibicoes: lista(P_MEC.slice(0, 4).concat(P_ELET.slice(0, 4), ['Executar atividade sem os EPIs desta OS'])), emergencia: 'Em caso de choque, não tocar na vítima antes de desligar a fonte de energia; ' + EMERG,
      treinamentos: 'NR-10 – Segurança em instalações e serviços em eletricidade (básico)\nNR-12 – Segurança no trabalho em máquinas e equipamentos\nNR-35 – Trabalho em altura (quando trabalhar em altura)' }) },
  { nome: 'OS TORNEIRO', funcao: 'TORNEIRO MECÂNICO', funcoesAlt: ['TORNEIRO', 'TORNEIRO MECÂNICO I', 'TORNEIRO MECÂNICO II', 'TORNEIRO MECÂNICO III'],
    epis: E_BASE.concat([[E.botina, 1], [E.multitato, 1], [E.facial, 1]]),
    os: Object.assign(cab('GHE 03 – MECÂNICA'), { atividades: 'Usinagem de peças em torno mecânico e demais máquinas operatrizes: torneamento, furação, rosqueamento e acabamento, com ajuste e medição das peças.',
      riscos: lista(['Acidente | Prensamento e enrolamento em partes rotativas (mandril, peça) | Esmagamento, amputação, arrancamento | Alto | Proteções no lugar; sem luvas, anéis ou roupa solta junto à peça em rotação; parada total antes de medir ou ajustar',
        'Acidente | Projeção de cavacos e fluido de corte | Lesão ocular, cortes, queimaduras | Médio | Óculos e protetor facial; escudo da máquina; remoção de cavaco com gancho, nunca com a mão',
        'Acidente | Queda de peças e movimentação de cargas | Contusões, fraturas | Médio | Fixação correta da peça; auxílio de içamento; não ficar sob carga',
        'Físico | Ruído | Perda auditiva | Médio | Protetor auricular',
        'Químico | Contato com fluido de corte, óleo e graxa | Dermatite | Baixo | Higiene; luva apenas no manuseio de peças, fora da máquina']),
      medidas: lista(['Conferir proteções, parada de emergência e fixação da peça antes de ligar o torno', 'Parar completamente a máquina antes de medir, ajustar ou retirar cavacos', 'Usar a ferramenta e a rotação adequadas à peça', 'Usar luva somente no manuseio de peças, nunca próximo à peça em rotação', 'Manter a área limpa, sem cavacos no piso']),
      proibicoes: lista(['Operar com luvas, anéis, relógio, cabelo solto ou roupa folgada junto à peça em rotação', 'Frear o mandril com a mão', 'Remover cavaco com a mão com a máquina ligada', 'Retirar proteções de máquinas sem autorização', 'Executar atividade sem os EPIs desta OS']), emergencia: EMERG,
      treinamentos: 'NR-06 – Uso, guarda e conservação de EPI\nNR-12 – Segurança no trabalho em máquinas e equipamentos' }) }
];
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
for (const k of KITS) {
  const ex = kitsAtuais.find(x => x.nome === k.nome);
  const doc = { nome: k.nome, funcao: k.funcao, funcoesAlt: k.funcoesAlt, epis: k.epis.map(([epiId, qtd]) => ({ epiId, qtd })), ferramentas: [], os: k.os, adicional: '', _upd: admin.firestore.FieldValue.serverTimestamp() };
  console.log(ex ? 'ATUALIZA' : 'CRIA', k.nome, '· EPIs', doc.epis.length, '· funções', [k.funcao].concat(k.funcoesAlt).map(norm).length);
  if (GRAVAR) { if (ex) await db.doc('kits/' + ex.id).update(doc); else await db.collection('kits').doc().set(Object.assign({ criadoEm: agora }, doc)); }
}
console.log(GRAVAR ? 'GRAVADO' : 'TESTE (nada gravado)');
