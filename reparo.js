/* Pessoal de reparo (RG) fora do turnover. A mesma conta vale para Indicadores → Pessoas e para o Painel da direção.
   Campos no cadastro (e na linha "Demitido" da folha, para quem saiu antes de existir o cadastro):
     reparo        nome do reparo para o qual a pessoa veio; vazio = não veio para reparo
     efetivadoEm   data (AAAA-MM-DD) em que passou a ser do quadro; vazio = não foi efetivada
   Regra: quem veio para reparo só entra nas admissões, nos desligamentos e na base de ativos a partir da efetivação. */
(function () {
  'use strict';
  const str = v => v == null ? '' : String(v), dia = v => str(v).slice(0, 10);
  const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const eh = f => !!(f && str(f.reparo).trim());
  const nome = f => str(f && f.reparo).trim();
  const saida = f => f && f.ativo === false ? dia(f.demissao) : '';
  /* dia da efetivação, só se já chegou e se foi antes da saída */
  function efetivacao(f, ate) {
    const e = eh(f) ? dia(f.efetivadoEm) : ''; if (!e || e > (ate || hoje())) return '';
    const s = saida(f); if (s && s < e) return ''; const a = dia(f.admissao); return a && a > e ? a : e;
  }
  /* conta no turnover (na data "ate"; sem ela, hoje) */
  const conta = (f, ate) => !eh(f) || !!efetivacao(f, ate);
  /* data em que a pessoa entra na conta: admissão ou, se veio para reparo, efetivação */
  const entrada = f => eh(f) ? efetivacao(f) : dia(f.admissao);
  /* nome de sub-área que costuma ser reparo: serve só para sugerir a marca na tela, nunca marca sozinho */
  const subRG = s => /^\s*rg\b|repar[oa]/i.test(str(s));
  const situacao = f => { const s = saida(f), e = efetivacao(f); return s ? (e ? 'efetivado, já saiu' : 'saiu do reparo') : e ? 'efetivado' : 'no reparo'; };
  window.REPARO = { eh, nome, conta, entrada, efetivacao, saida, subRG, situacao };
})();
