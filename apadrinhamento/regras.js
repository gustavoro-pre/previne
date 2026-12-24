/* Regras do apadrinhamento de terceiros (padrão SSTSF ST PO 0058 Rev. 3): etapas, datas, fase, critérios do padrinho e avisos.
   Só contas, sem tela nem banco: usado por apad.js (navegador) e por tools/apad-avisos.mjs (GitHub).
   registro = apadrinhamento/{id}; cfg = apadrinhamento/_cfg (Ajustes da tela). */
(function (raiz) {
  'use strict';
  const str = v => v == null ? '' : String(v);
  const iso = d => d.toISOString().slice(0, 10);
  const dt = s => new Date(str(s).slice(0, 10) + 'T12:00:00Z');
  const addDias = (s, n) => { const d = dt(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
  /* soma meses sem pular o mês: 31/01 + 1 mês = 28 ou 29/02 */
  const addMeses = (s, n) => { const d = dt(s), dia = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); const ult = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); d.setUTCDate(Math.min(dia, ult)); return iso(d); };
  const dif = (a, b) => Math.round((dt(b) - dt(a)) / 864e5);
  const fmt = s => /^\d{4}-\d{2}-\d{2}/.test(str(s)) ? str(s).slice(0, 10).split('-').reverse().join('/') : '—';
  const AVISO = 14;      // avisa 14 dias antes do prazo
  const JANELA = 6;      // o padrão só dá a semana em que a avaliação começa: a tela dá 7 dias para fazer

  /* tipo: cheio (12 meses) | mes (1 mês) | ret (só treinamento, sem padrinho) | sf (transferência Barra Mansa ↔ Resende) */
  const MOTIVOS = [
    { id: 'adm', nome: 'Admissão nova', bv: 'Sim', tipo: 'cheio' },
    { id: 'tru', nome: 'Transferência de fora do Sul Fluminense', bv: 'Sim', tipo: 'cheio' },
    { id: 'mfa', nome: 'Mudança de função na mesma área', bv: 'Não', tipo: 'mes' },
    { id: 'mfn', nome: 'Mudança de função para nova área', bv: 'Não', tipo: 'cheio' },
    { id: 'vol', nome: 'Volta à área anterior, já apadrinhado nela', bv: 'Não', tipo: 'mes' },
    { id: 'equ', nome: 'Mais de 1 ano sem operar um equipamento', bv: 'Não', tipo: 'mes' },
    { id: 'exe', nome: 'Ex-empregado na mesma função, já apadrinhado', bv: 'Sim', tipo: 'cheio' },
    { id: 'r30', nome: 'Retorno ou reintegração, de 30 a 180 dias fora', bv: '8 h de segurança', tipo: 'ret' },
    { id: 'r18', nome: 'Retorno ou reintegração, 180 dias ou mais fora', bv: 'Sim', tipo: 'cheio' },
    { id: 'apr', nome: 'Ex-aprendiz admitido', bv: 'Não', tipo: 'cheio' },
    { id: 'tmp', nome: 'Temporário efetivado, mesma função e área', bv: 'Sim', tipo: 'cheio' },
    { id: 'sf', nome: 'Transferência entre Barra Mansa e Resende', bv: 'Interno', tipo: 'sf' }];
  const VINCULOS = [
    { id: 'fc', nome: 'Fixo', dentro: true },
    { id: 'to', nome: 'Temporário, em atividade operacional', dentro: true },
    { id: 'mv', nome: 'Spot', dentro: false }];
  const motivo = id => MOTIVOS.find(m => m.id === id) || MOTIVOS[0];
  const pedePadrinho = id => ['cheio', 'mes'].includes(motivo(id).tipo);
  const semPadrinho = r => pedePadrinho(r.mot) && !r.padrinhoId;

  /* etapas: { id, t, a: abre, b: prazo ('' = sem prazo), quem, docs (o que juntar), pap (formulários para baixar, de papeis.js), av: nº da avaliação, nota } · fases (só informam): { fase:true, t, a, b } */
  function etapas(r, cfg) {
    const e = r.inicio, m = motivo(r.mot), et = r.et || {}; cfg = cfg || {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(str(e))) return [];
    const GP = 'Gestor imediato e padrinho', GI = 'Gestor imediato lança a evidência', PV = 'O padrão não diz quem faz';
    const ini = { id: 'ini', t: 'Início do apadrinhamento', a: e, b: e, quem: 'RH preenche e entrega; o padrinho assina o termo', docs: (m.bv === 'Sim' ? ['Boas-vindas'] : []).concat(['Adesivo “Em treinamento” no capacete']), pap: ['termo', 'checklist', 'carteirinha'] };
    const tre = { id: 'tre', t: 'Treinamentos da função', a: e, b: addDias(e, 20), quem: GI, docs: ['Padrões operacionais', 'Segurança, legais e obrigatórios'] };
    const av1 = { id: 'av1', av: 1, t: '1ª avaliação', a: addDias(e, 28), b: addDias(e, 28 + JANELA), quem: GP, docs: [], pap: ['checklist'] };
    if (m.tipo === 'ret') return [
      { id: 's8', t: 'Boas-vindas de segurança (8 h)', a: e, b: e, quem: PV, docs: ['Registro das 8 horas'] },
      { id: 'tre', t: 'Treinamento nos padrões da função', a: e, b: '', quem: PV, docs: ['Padrões operacionais da função'], nota: 'O padrão não dá prazo.' }];
    if (m.tipo === 'sf') { const aud = n => ({ id: 'a' + n, t: `Auditoria de piso, ${n}º dia`, a: addDias(e, n), b: addDias(e, n), quem: 'Gestor imediato', docs: ['Registro da auditoria'] });
      return [
        { id: 'bvi', t: 'Boas-vindas interno', a: e, b: e, quem: PV, docs: ['Áreas comuns', 'Plano de emergência da unidade', 'IPAR do setor', 'Procedimentos da atividade'] },
        { fase: true, t: '1ª semana: um responsável local acompanha as atividades', a: e, b: addDias(e, 6) },
        aud(3), aud(5),
        { id: 'car', t: 'Carteira de autorização', a: addDias(e, 7), b: addDias(e, 7 + JANELA), quem: 'RH entrega', docs: ['Carteira para atividades críticas'] },
        aud(10)]; }
    if (m.tipo === 'mes') return [ini, { fase: true, t: '1 mês com acompanhamento integral do padrinho', a: e, b: addDias(addMeses(e, 1), -1) }, tre,
      Object.assign({}, av1, { nota: 'O padrão não diz quais avaliações este motivo pede; a tela usa só a 1ª.' })];
    /* Take Care 2: os dois padrões da ArcelorMittal divergem. Sem escolha em Ajustes, a etapa fica sem prazo e sem alarme. */
    const tc1 = (et.tc1 && et.tc1.data) || addDias(e, 28), seis = addMeses(tc1, 6);
    const tc2 = { id: 'tc2', t: 'Take Care 2', quem: GI, docs: ['Comprovante do treinamento'] };
    if (cfg.tc2 === '0058') Object.assign(tc2, { a: addDias(e, 84), b: addDias(e, 167) });
    else if (cfg.tc2 === '0050') Object.assign(tc2, { a: seis, b: '', nota: 'Liberado 6 meses depois do Take Care 1. O manual não dá prazo final.' });
    else Object.assign(tc2, { a: addDias(e, 84), b: '', aConfirmar: true, nota: `Prazo a confirmar com a ArcelorMittal: até ${fmt(addDias(e, 167))} pelo PO 0058, ou só a partir de ${fmt(seis)} pelo manual de contratadas.` });
    return [ini,
      { fase: true, t: 'Semanas 1 a 3: só acompanha o padrinho', a: e, b: addDias(e, 20) }, tre,
      { fase: true, t: 'Semana 4: atividade não crítica, com supervisão', a: addDias(e, 21), b: addDias(e, 27) }, av1,
      { id: 'tc1', t: 'Take Care 1', a: addDias(e, 28), b: addDias(e, 34), quem: GI, docs: ['Comprovante do treinamento'] },
      { id: 'car', t: 'Carteira de autorização', a: addDias(e, 35), b: addDias(e, 35 + JANELA), quem: 'Gestor imediato, saúde ocupacional e segurança aprovam', docs: ['Carteira para atividades críticas'] },
      { fase: true, t: 'Semanas 6 a 8: atividade crítica, com supervisão integral', a: addDias(e, 35), b: addDias(e, 55) },
      { fase: true, t: 'Semanas 9 a 12: supervisão no início e no fim do turno', a: addDias(e, 56), b: addDias(e, 83) },
      { id: 'av2', av: 2, t: '2ª avaliação', a: addDias(e, 84), b: addDias(e, 84 + JANELA), quem: GP, docs: ['Cópia ao SESMT ou, sem SESMT, ao RH'], pap: ['checklist', 'percepcao'] },
      { fase: true, t: 'Semanas 13 a 52: monitorado pelo padrinho e pela liderança', a: addDias(e, 84), b: addDias(addMeses(e, 12), -1) },
      { id: 'av3', av: 3, t: '3ª avaliação', a: addDias(e, 112), b: addDias(e, 112 + JANELA), quem: GP, docs: [], pap: ['checklist', 'avaliacao'] },
      tc2,
      { id: 'av4', av: 4, t: '4ª avaliação (final)', a: addMeses(e, 11), b: addDias(addMeses(e, 12), -1), quem: GP, docs: [], pap: ['checklist', 'avaliacao'] },
      { id: 'rit', t: 'Ritual de passagem', a: addMeses(e, 12), b: '', quem: 'RH marca a data', docs: ['Retirada do adesivo', 'Documentação encerrada'], nota: 'Só depois de 12 meses e com a avaliação final satisfatória. O padrão não dá prazo.' }];
  }
  /* Fiori (manual SSTSF ST PO 0050 Rev. 3, tela CHRContractors): em "Manutenção de Atividades" abre-se o terceiro e, em Dados do Exames, inclui-se o item da etapa; em "Registro de Documentação" vai o papel.
     Itens como aparecem na tela do manual, que corta a lista no 87. duv = a ligação com a etapa é nossa leitura, falta confirmar. */
  const FIORI = { ini: { i: ['82 Designação de padrinho', '83 Checklist de orientação'] }, av1: { i: ['84 Auditoria de chão de fábrica'], duv: true }, tc1: { i: ['Take Care'], duv: true }, tc2: { i: ['Take Care'], duv: true }, av2: { i: ['85 Avaliação de percepção'] }, av3: { i: ['86 Apadrinhamento 120'] }, av4: { i: ['87 Apadrinhamento 365'] } };
  const itemFiori = id => FIORI[id] ? FIORI[id].i.join(' e ') + (FIORI[id].duv ? ' (item a confirmar)' : '') : 'O manual não mostra o item desta etapa';
  /* depois de feita, a etapa só fecha com o papel assinado e o comprovante do Fiori: papel → fila → ok (ou erro, que volta para uma pessoa; ou prova = marcada sem comprovante).
     cfg.fioriFora = etapas que não vão para o Fiori. antes = feita antes de a pessoa entrar no portal: vale a palavra de quem cadastrou. */
  function estado(e, r, cfg) { const o = feita(r, e.id), f = o && o.fiori; if (!o) return 'aberta'; if (o.res === 'nao') return 'nao'; if (!o.arq && !o.antes) return 'papel'; if (((cfg || {}).fioriFora || []).includes(e.id)) return 'ok';
    if (f) return f.arq || o.antes ? 'ok' : 'prova'; if (!o.arq) return 'papel'; return o.fioriErro ? 'erro' : 'fila'; }
  const EST = { papel: ['warn', 'Falta o papel'], fila: ['info', 'Falta lançar no Fiori'], erro: ['bad', 'Erro no Fiori'], prova: ['warn', 'Falta o comprovante'], ok: ['ok', 'Fechada'], nao: ['bad', 'Não satisfatória'] };
  const selo = (k, cfg) => k === 'fila' && (cfg || {}).fiori === 'robo' ? ['info', 'Na fila do robô'] : EST[k];
  const tarefas = (r, cfg) => etapas(r, cfg).filter(e => !e.fase);
  const feita = (r, id) => (r.et || {})[id];
  /* situação de uma etapa: k = cor do selo do portal */
  function situacao(e, r, hoje, cfg) {
    const o = feita(r, e.id);
    if (o) { const [k, l] = selo(estado(e, r, cfg), cfg); return { k, l }; }
    if (!e.b) return e.aConfirmar ? { k: 'info', l: 'Prazo a confirmar' } : e.a > hoje ? { k: 'mut', l: 'A partir de ' + fmt(e.a).slice(0, 5) } : { k: 'info', l: 'Sem prazo' };
    const d = dif(hoje, e.b);
    if (d < 0) return { k: 'bad', l: 'Venceu há ' + -d + (d === -1 ? ' dia' : ' dias'), d };
    if (d <= AVISO) return { k: 'warn', l: d === 0 ? 'Vence hoje' : 'Vence em ' + d + (d === 1 ? ' dia' : ' dias'), d };
    return { k: 'mut', l: e.a <= hoje ? 'Aberta' : 'No prazo', d };
  }
  function proxima(r, cfg, hoje) {
    const p = tarefas(r, cfg).filter(e => !feita(r, e.id)); const ord = e => e.b || (e.a > hoje || e.aConfirmar ? '9999' : '9998');
    return p.sort((x, y) => ord(x) < ord(y) ? -1 : ord(x) > ord(y) ? 1 : 0)[0] || null;
  }
  const completo = (r, cfg) => { const t = tarefas(r, cfg); return t.length > 0 && t.every(e => estado(e, r, cfg) === 'ok'); };
  /* bad (vencido) | warn (chegando) | ok | fim */
  function geral(r, cfg, hoje) { if (semPadrinho(r)) return r.inicio <= hoje ? 'bad' : 'warn'; const L = tarefas(r, cfg).filter(e => !feita(r, e.id)); if (!L.length) return completo(r, cfg) ? 'fim' : 'ok'; const k = L.map(e => situacao(e, r, hoje).k); return k.includes('bad') ? 'bad' : k.includes('warn') ? 'warn' : 'ok'; }
  const semFiori = (r, cfg) => tarefas(r, cfg).map(e => ({ e, s: estado(e, r, cfg) })).filter(x => ['papel', 'fila', 'erro', 'prova'].includes(x.s));
  /* tudo que está entre a etapa feita e o comprovante guardado, de todos os novatos */
  const filaFiori = (regs, cfg) => regs.filter(r => r.status === 'andamento' && r.mot).flatMap(r => semFiori(r, cfg).map(x => Object.assign({ r, o: feita(r, x.e.id) }, x))).sort((a, b) => a.o.data < b.o.data ? -1 : 1);
  /* pendência no início do portal: erro (e o que falta comprovar) vai para quem administra; a fila, só para quem foi escolhido para lançar */
  function fioriMeu(regs, cfg, u) { cfg = cfg || {}; const chefe = ['admin', 'gerente', 'gestao', 'rh'].includes(u.papel), eu = cfg.fiori === 'u:' + u.uid || cfg.fiori === u.papel; return filaFiori(regs, cfg).filter(x => x.s === 'erro' ? chefe || eu : x.s === 'fila' || x.s === 'prova' ? eu : false); }
  const semana = (r, hoje) => Math.floor(dif(r.inicio, hoje) / 7) + 1;
  const guardarAte = r => addMeses(r.inicio, 24);
  /* o que o novato pode fazer hoje: a data sozinha não libera; falta de treinamento, carteira ou 2ª avaliação segura a fase */
  function fase(r, cfg, hoje) {
    const m = motivo(r.mot), w = semana(r, hoje), ok = id => { const o = feita(r, id); return !!o && o.res !== 'nao'; };
    if (completo(r, cfg)) return ['Todas as etapas fechadas', 'Já dá para encerrar o apadrinhamento.'];
    if (tarefas(r, cfg).every(e => ok(e.id))) return ['Todas as etapas feitas', 'Falta fechar o papel ou o lançamento no Fiori.'];
    if (w < 1) return ['Ainda não começou', 'Início em ' + fmt(r.inicio) + '.' + (semPadrinho(r) ? ' Falta escolher o padrinho.' : '')];
    if (semPadrinho(r)) return ['Falta escolher o padrinho', 'Sem padrinho, o novato não começa a acompanhar atividade.'];
    if (m.tipo === 'ret') return ['Falta concluir os treinamentos', 'Este motivo não pede padrinho.'];
    if (m.tipo === 'sf') return ok('car') ? ['Carteira entregue', 'Faltam as auditorias de piso ou as boas-vindas.'] : w < 2 ? ['Trabalha acompanhado do responsável local', 'Sem atividade crítica até a carteira.'] : ['Falta a carteira para atividade crítica', 'A 1ª semana acompanhada terminou em ' + fmt(addDias(r.inicio, 6)) + '.'];
    if (m.tipo === 'mes') return hoje < addMeses(r.inicio, 1) || !ok('tre') ? ['Acompanhamento integral do padrinho', hoje < addMeses(r.inicio, 1) ? 'Vai até ' + fmt(addDias(addMeses(r.inicio, 1), -1)) + '.' : 'Os treinamentos ainda não foram registrados.'] : ['O mês de acompanhamento terminou', 'Falta registrar a avaliação.'];
    if (w <= 3 || !ok('tre')) return ['Só acompanha o padrinho', w > 3 ? 'Os treinamentos ainda não foram registrados.' : 'Não executa atividade nesta fase.'];
    if (w <= 5 || !ok('car')) return ['Só atividade não crítica, com supervisão', w > 5 ? 'A carteira de autorização ainda não foi registrada.' : 'Atividade crítica só com a carteira, a partir da 6ª semana.'];
    if (w <= 8) return ['Atividade crítica com supervisão integral', 'O padrinho fica junto o tempo todo.'];
    if (w <= 12 || !ok('av2')) return ['Supervisão no início e no fim do turno', w > 12 ? 'Continua assim até a 2ª avaliação satisfatória.' : 'Vale até a 12ª semana.'];
    return ['Monitorado pelo padrinho e pela liderança', 'Na dúvida, chama o padrinho e usa o direito de recusa.'];
  }

  /* critérios do padrinho. x = { hoje, admissao, situacao, ativo, area, areaNovato, posto, afIni, afFim, afilhados, exc, ja,
       adv: null (sem acesso) | [{ data, motivo, seg }], vencidos: [nomes], faltam: [nomes] }
     bloqueia = não pode ser escolhido; confere = pode, mas quem cadastra confirma */
  function padrinho(x) {
    const b = [], c = [], h = x.hoje;
    if (x.ativo === false) b.push('Desligado no cadastro');
    const fora = x.afIni && x.afIni <= h && (!x.afFim || h < x.afFim);
    if (fora) b.push(x.afFim ? 'Afastado até ' + fmt(x.afFim) : 'Afastado desde ' + fmt(x.afIni));
    else if (/f[ée]rias|afast/i.test(str(x.situacao))) b.push('No cadastro: ' + x.situacao);
    if (x.exc) c.push('Exceção: comprovar 6 meses na função (ex.: carteira de trabalho) e registrar o comitê no termo');
    else {
      const base = x.posto || x.admissao;
      if (!base) c.push('Sem data no posto: confirmar os 2 anos');
      else if (addMeses(base, 24) > h) b.push((x.posto ? 'No posto desde ' : 'Admitido em ') + fmt(base) + '; precisa de 2 anos no posto');
      else if (!x.posto) c.push('Admitido em ' + fmt(base) + ': confirmar os 2 anos neste posto');
    }
    if (x.adv == null) c.push('Seu perfil não vê medidas disciplinares: confirmar com o RH');
    else {
      const ano = x.adv.filter(a => a.data && addMeses(a.data, 12) > h).sort((p, q) => p.data < q.data ? 1 : -1);
      const s = ano.find(a => a.seg); if (s) b.push('Medida disciplinar de segurança em ' + fmt(s.data) + '; volta a poder em ' + fmt(addMeses(s.data, 12)));
      const o = ano.find(a => !a.seg); if (o) c.push('Tem medida disciplinar de ' + fmt(o.data) + ' por outro motivo: confirmar se envolve segurança');
    }
    if ((x.vencidos || []).length) b.push('Vencido: ' + x.vencidos.join(', '));
    if ((x.faltam || []).length) c.push('Não consta no portal: ' + x.faltam.join(', '));
    if (!x.ja && (x.afilhados || 0) >= 3) b.push('Já tem 3 afilhados');
    if (x.areaNovato && x.area && x.areaNovato !== x.area) c.push('Outra área: o afilhado precisa ficar no campo de visão');
    return { bloqueia: b, confere: c };
  }
  /* o que fazer quando o padrinho se afasta. 10 dias exatos não estão no padrão: vale a regra mais exigente */
  function trocaPor(afIni, afFim) {
    if (!afIni) return ''; if (!afFim) return 'Se passar de 10 dias, é preciso termo provisório e novo padrinho.';
    return dif(afIni, afFim) < 10 ? 'Menos de 10 dias: indicar outro padrinho por e-mail ao RH.' : 'Fora por ' + dif(afIni, afFim) + ' dias: fazer termo provisório e nomear outro padrinho.';
  }

  /* avisos das etapas de um registro */
  function avisos(r, cfg, hoje) {
    const L = []; if (r.status !== 'andamento' || !r.mot) return L;
    if (semPadrinho(r)) L.push({ o: -1, k: r.inicio <= hoje ? 'bad' : 'warn', tipo: 'sempad', t: `Escolher o padrinho de ${r.nome}`, x: `${r.inicio <= hoje ? 'Entrou' : 'Entra'} em ${fmt(r.inicio)}. O termo sai completo quando o padrinho é escolhido.`, id: r.id });
    tarefas(r, cfg).forEach(e => { const s = situacao(e, r, hoje);
      if (feita(r, e.id)) { if (feita(r, e.id).res === 'nao') L.push({ o: 1, k: 'bad', tipo: 'nao', t: `${e.t} de ${r.nome}: não satisfatória`, x: e.id === 'av4' ? 'O gestor imediato e o gestor do contrato definem o que fazer.' : 'Definir o reforço e refazer a avaliação.', id: r.id, e: e.id }); return; }
      if (s.k === 'bad') L.push({ o: 0, k: 'bad', tipo: 'venceu', t: `${e.t} de ${r.nome} venceu em ${fmt(e.b)}`, x: e.quem + '.', id: r.id, e: e.id, d: s.d });
      else if (s.k === 'warn') L.push({ o: 2 + s.d / 100, k: 'warn', tipo: 'chegando', t: `${e.t} de ${r.nome} vence em ${fmt(e.b)}`, x: e.quem + '.', id: r.id, e: e.id, d: s.d }); });
    const sf = semFiori(r, cfg), nm = k => sf.filter(x => k.includes(x.s)).map(x => x.e.t).join(', ');
    sf.filter(x => x.s === 'erro').forEach(x => L.push({ o: 1, k: 'bad', tipo: 'fioriErro', t: `Erro no Fiori: ${x.e.t} de ${r.nome}`, x: str(feita(r, x.e.id).fioriErro.motivo) || 'Lançar à mão ou pôr de novo na fila.', id: r.id, e: x.e.id }));
    if (nm(['papel'])) L.push({ o: 3, k: 'warn', tipo: 'papel', t: 'Falta anexar o papel: ' + r.nome, x: nm(['papel']) + '.', id: r.id });
    if (nm(['fila', 'prova'])) L.push({ o: 4, k: 'info', tipo: 'fiori', t: ((cfg || {}).fiori === 'robo' ? 'Na fila do robô do Fiori: ' : 'Falta lançar no Fiori: ') + r.nome, x: nm(['fila', 'prova']) + '.', id: r.id });
    return L;
  }
  /* agenda: o que falta fazer, por data. Junta todos os novatos (ou só um) */
  function agenda(regs, cfg, hoje) {
    const L = []; regs.filter(r => r.status === 'andamento' && r.mot).forEach(r => {
      if (semPadrinho(r)) L.push({ r, e: null, t: 'Escolher o padrinho', d: r.inicio, s: r.inicio <= hoje ? { k: 'bad', l: 'Pendente' } : { k: 'warn', l: 'Pendente' } });
      tarefas(r, cfg).filter(e => !feita(r, e.id)).forEach(e => L.push({ r, e, t: e.t, d: e.b || e.a, sem: !e.b, s: situacao(e, r, hoje, cfg) })); });
    const grupo = i => { if (i.sem) return i.e.aConfirmar ? 'Prazo a confirmar' : i.d <= hoje ? 'Sem prazo no padrão' : mes(i.d); const n = dif(hoje, i.d); return n < 0 || (!i.e && i.s.k === 'bad') ? 'Atrasado' : n <= 7 ? 'Próximos 7 dias' : mes(i.d); };
    const ord = i => { const g = grupo(i); return g === 'Atrasado' ? '0' + i.d : g === 'Próximos 7 dias' ? '1' + i.d : /^Sem prazo|^Prazo/.test(g) ? '3' + g + i.d : '2' + i.d; };
    const G = []; L.sort((x, y) => ord(x) < ord(y) ? -1 : ord(x) > ord(y) ? 1 : 0).forEach(i => { const g = grupo(i); let q = G.find(z => z.g === g); if (!q) G.push(q = { g, L: [] }); q.L.push(i); }); return G;
  }
  const MES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'], mes = s => MES[+s.slice(5, 7) - 1] + ' de ' + s.slice(0, 4);
  /* registro criado sozinho quando a admissão de um fixo é concluída (admissao/adm.js). Id fixo: concluir duas vezes não duplica */
  const idAdm = admId => 'adm_' + admId;
  const daAdmissao = (a, fid, inicio, por, agora) => ({ v: 2, fid, nome: str(a.nome), funcao: str(a.funcao), area: [a.area, a.subarea].filter(Boolean).join(' / '), unidade: str(a.unidade), mot: 'adm', vin: 'fc', inicio, padrinhoId: '', padrinho: '', exc: false, conf: null, local: '',
    padHist: [], et: {}, acomp: [], obs: '', status: 'andamento', origem: 'contratacao', admissaoId: a.id, criadoPor: por, criadoEm: agora });
  const API = { semPadrinho, agenda, idAdm, daAdmissao, AVISO, MOTIVOS, VINCULOS, motivo, pedePadrinho, etapas, tarefas, situacao, proxima, completo, geral, semFiori, filaFiori, fioriMeu, estado, selo, itemFiori, semana, guardarAte, fase, padrinho, trocaPor, avisos, addDias, addMeses, dif, fmt };
  if (typeof module === 'object' && module.exports) module.exports = API; else raiz.APR = API;
})(typeof self !== 'undefined' ? self : this);
