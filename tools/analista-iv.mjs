// PREVINE · Pedido do Gustavo em 08/12/2026 (chat): criar a função "ANALISTA DE MANUTENÇÃO IV - ELÉTRICA":
//  1) todos os treinamentos de elétrica (os tipos obrigatórios do ELETRICISTA);  2) ficha de EPI = a do eletricista;  3) OS = a do Analista de Manutenção (modelo da pasta OS do Drive).
// MODO=gravar grava; senão só mostra. Idempotente.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore(); const TS = admin.firestore.FieldValue.serverTimestamp();
const GRAVAR = process.env.MODO === 'gravar';
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const slug = s => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
const FUNC = 'ANALISTA DE MANUTENÇÃO IV - ELÉTRICA', NOME = 'OS ' + FUNC;
const T = (await db.collection('trein_tipos').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const el = T.filter(t => (t.obrig || []).some(o => norm(o) === 'eletricista'));
console.log('Treinamentos do eletricista:', el.map(t => t.nome || t.norma).join(' | '));
const kits = (await db.collection('kits').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const base = kits.find(k => k.nome === 'OS ELETRICISTA'); if (!base) { console.log('Kit OS ELETRICISTA não encontrado'); process.exit(1); }
const os = { ...base.os, ghe: 'GHE 03 – MECÂNICA', setor: 'ENGENHARIA DE MANUTENÇÃO', revisao: '00',
  atividades: ['Investigar falhas de equipamentos (análise de causa raiz) e acompanhar os planos de ação', 'Revisar e otimizar planos de manutenção preventiva e preditiva', 'Interpretar relatórios de vibração, termografia e análise de óleo', 'Programar paradas de manutenção e acompanhar indicadores (MTBF, MTTR, disponibilidade e backlog)', 'Elaborar e revisar documentação técnica e participar de visitas técnicas em campo', 'Participar de DDS e das reuniões de segurança'].join('\n'),
  riscos: ['Físico | Ruído de máquinas, equipamentos e veículos nas áreas de trabalho | Diminuição gradual da audição | Moderado | Uso de protetor auricular; audiometria (PCMSO); monitoramento',
    'Ergonômico | Postura inadequada durante as atividades | Problemas de coluna e de circulação sanguínea | Tolerável | Alongamentos, mudança de posição, intervalos; orientação sobre ergonomia (NR-17)',
    'Ergonômico | Fatores psicossociais (demandas e pressão das atividades) | Ansiedade, depressão, burnout e efeitos do estresse crônico | Tolerável | Avaliação psicossocial (PCMSO); assistência psicológica; canal aberto com liderança e RH',
    'Acidente | Atropelamento – movimentação de veículos e equipamentos móveis | Ferimentos, contusões, torções, fraturas e morte | Trivial | Uso de caminhos seguros e faixas de pedestres; orientação sobre o risco; uniforme com faixa refletiva',
    'Acidente | Contato com equipamentos energizados (bloqueio de energia) | Ferimentos, queimaduras e morte | Substancial | Bloqueio e etiquetagem (LOTO) com teste de ausência de energia; treinamento; capacete, luvas e botina de segurança',
    'Acidente | Movimentação de cargas suspensas (pontes rolantes, talhas e içamentos) | Ferimentos, contusões, torções e fraturas | Tolerável | Isolamento da área; nunca permanecer sob carga suspensa; sinaleiro/amarrador treinado; capacete de segurança',
    'Acidente | Ferramentas e equipamentos perigosos (manuais e portáteis) | Cortes e ferimentos | Tolerável | Inspeção prévia das ferramentas; uso conforme o fabricante; luvas de segurança',
    'Acidente | Máquinas e equipamentos (partes móveis e pontos de agarramento) | Cortes e ferimentos | Tolerável | Proteções fixas e intertravamentos (NR-12); não retirar proteções; luvas de segurança',
    'Acidente | Queda de mesmo nível – pisos e circulação nas áreas | Ferimentos, contusões, torções e fraturas | Tolerável | Atenção ao piso e à organização da área; botina de segurança; orientação sobre o risco',
    'Acidente | Trabalho em altura (acima de 2 m) | Ferimentos, contusões, torções, fraturas e morte | Substancial | PT e APR; treinamento NR-35; ASO apto para altura; cinto paraquedista com talabarte duplo e ponto de ancoragem; capacete com jugular',
    'Acidente | Trabalho em espaço confinado | Falta de oxigênio, intoxicação, mal-estar e morte | Substancial | PET e monitoramento atmosférico; vigia e equipe de resgate; treinamento NR-33; ASO apto para espaço confinado',
    'Riscos químicos e biológicos: não identificados no PGR para esta função.'].join('\n'),
  medidas: ['Antes de iniciar qualquer atividade, verifique se há Análise Preliminar de Risco (APR) e, quando exigida, Permissão de Trabalho (PT) emitida e assinada', 'Só intervenha em máquinas e equipamentos depois de isolados, bloqueados e etiquetados (LOTO), com teste de ausência de energia (elétrica, mecânica, pneumática e hidráulica)', 'Em trabalho em altura, use cinto paraquedista com talabarte duplo ancorado em ponto seguro durante todo o tempo e só suba com PT, APR e ASO apto', 'Só entre em espaço confinado com PET emitida, atmosfera monitorada, vigia presente e treinamento NR-33 válido', 'Nunca permaneça sob cargas suspensas; isole a área de içamento e siga o sinaleiro', 'Use sempre os caminhos seguros e as faixas de pedestres; mantenha distância de veículos e equipamentos em movimento e faça contato visual com o operador antes de passar', 'Respeite as sinalizações verticais e horizontais e as regras do cliente', 'Mantenha os locais de trabalho organizados e atenção ao piso para evitar quedas', 'Faça pausas e alterne a postura durante atividades prolongadas; comunique à liderança situações de sobrecarga', 'Comunique imediatamente qualquer condição insegura, incidente ou acidente'].join('\n'),
  proibicoes: ['Retirar, burlar ou anular proteções, bloqueios, etiquetas e dispositivos de segurança', 'Entrar em áreas restritas sem autorização, treinamento e integração exigidos', 'Permanecer nas áreas operacionais sem os EPI obrigatórios', 'Trabalhar sob efeito de álcool ou drogas, ou usar o celular em áreas de risco fora dos locais permitidos'].join('\n'),
  treinamentos: ['Integração de SST e ciência desta Ordem de Serviço (NR-01)', 'NR-06 – Uso, guarda e conservação de EPI', 'NR-12 – Segurança no trabalho em máquinas e equipamentos (inclui bloqueio de energias)', 'NR-35 – Trabalho em altura', 'NR-33 – Espaço confinado (quando a atividade exigir)', 'Treinamentos e integrações exigidos pelo cliente para acesso às áreas'].join('\n') };
const doc = { nome: NOME, funcao: FUNC, funcoesAlt: [], epis: base.epis || [], ferramentas: base.ferramentas || [], os, adicional: '', baseKit: base.id, _upd: TS };
const ex = kits.find(k => norm(k.nome) === norm(NOME));
console.log(ex ? 'ATUALIZA' : 'CRIA', NOME, '· EPIs', doc.epis.length, '(do kit', base.nome + ') · OS do Analista de Manutenção · tipos de treinamento', el.length);
if (GRAVAR) {
  for (const t of el) await db.doc('trein_tipos/' + t.id).update({ obrig: [...new Set([...(t.obrig || []), FUNC])], _upd: TS });
  await db.doc('matriz_funcao/' + slug(FUNC)).set({ funcao: FUNC, nrs: el.map(t => t.id), status: 'aprovada', aprovadoPor: 'Gustavo Rogel de Almeida', aprovadoEm: new Date().toISOString(), aprovadoVia: 'pedido no chat 08/12' }, { merge: true });
  if (ex) await db.doc('kits/' + ex.id).update(doc); else await db.collection('kits').doc().set({ criadoEm: new Date().toISOString(), ...doc });
}
console.log(GRAVAR ? 'GRAVADO' : 'TESTE (nada gravado)');
