// PREVINE · Portal RDO: partes comuns das pendências (código fixo, quem resolve, texto simples).
// Usado pela rodada diária (planilha única) e pelo e-mail diário de pendências.
export const RH = 'Ponto no RHiD', CAD = 'Cadastro no portal', GU = 'Gustavo decide';
export const ORDEM = { [RH]: 0, [CAD]: 1, [GU]: 2 };
export function classe(x) {
  const m = `${x.motivo || ''} ${x.oQueFalta || ''}`;
  if (/hora extra real/i.test(m)) return [GU, 'Dia lançado como normal, com hora extra de verdade. Na escala certa o portal cobra o dia inteiro como hora extra.', 'O Gustavo decide como cobrar a hora extra.'];
  if (/interjornada/i.test(m)) return [GU, 'Possível interjornada: saiu tarde no dia anterior e entrou tarde.', 'O Gustavo decide se lança desde as 07h com a justificativa de interjornada.'];
  if (/contrato/i.test(m)) return [CAD, 'O portal recusa: o contrato no cadastro da pessoa é diferente do contrato da OM.', 'Acertar o contrato no cadastro. Depois disso o robô lança.'];
  if (/alteração do cadastro/i.test(m)) return [CAD, 'O cadastro precisa ser alterado para outra OM.', 'Alterar o cadastro. Depois disso o robô lança na OM certa.'];
  if (/Treinamento Habilidade/i.test(m)) return [CAD, 'O portal recusa: Treinamento Habilidade vencido no cadastro.', 'Atualizar o treinamento no cadastro. Depois disso o robô lança.'];
  if (/Treinamento Aso|\bASO\b/i.test(m)) return [CAD, 'O portal recusa: ASO vencido no cadastro.', 'Atualizar o ASO no cadastro. Depois disso o robô lança.'];
  if (/Deu restrição/i.test(m)) return [GU, 'Lançar daria restrição de catraca.', 'O Gustavo decide se lança com restrição.'];
  if (/dia curto/i.test(m)) return [RH, 'Catraca com passagem de poucos minutos e sem batida no ponto.', 'Se a pessoa trabalhou, acertar o ponto no RHiD. Se foi falta, responder FALTA.'];
  if (/^portal não lançou/i.test(x.motivo || '')) return [GU, 'O portal não aceitou o lançamento.', 'O Gustavo vai olhar.'];
  if (/fora de ordem|entrada de madrugada/i.test(m)) return [RH, 'Ponto do RHiD com batidas fora de ordem (pode ser a saída do turno anterior).', 'Conferir e acertar as batidas no RHiD.'];
  if (/feriado/i.test(m)) return [RH, 'Feriado sem catraca e sem batida no ponto.', 'Confirmar se foi folga. Se trabalhou, acertar o ponto no RHiD.'];
  if (/uma ponta|só a entrada|só entrada|só com a saída|só uma batida|sem o horário completo/i.test(m)) return [RH, 'Catraca ou ponto com só a entrada ou só a saída.', 'Completar a batida que falta no RHiD.'];
  return [RH, 'Sem passagem na catraca e sem batida no ponto.', 'Se a pessoa trabalhou, acertar o ponto no RHiD. Se foi falta, responder FALTA.'];
}
// chave da pendência: casos de cadastro viram uma linha por pessoa; os outros, uma por dia
export const chave = x => classe(x)[0] === CAD ? 'C|' + x.pn : `P|${x.pn}|${x.om}|${x.data}`;
// código fixo (P-001...), guardado no estado do e-mail de pendências
export function codigo(E, tipo, ch, hoje) {
  E.codigos = E.codigos || {}; E.prox = E.prox || { P: 1, R: 1 };
  if (!E.codigos[ch]) E.codigos[ch] = { c: `${tipo}-${String(E.prox[tipo]++).padStart(3, '0')}`, desde: hoje };
  return E.codigos[ch];
}
