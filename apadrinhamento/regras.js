/* Regras do apadrinhamento de terceiros (prática padrão PPA.SST.056 Rev. 3, de 22/09/2025, que substituiu o PO 0058 como base em 30/12/2026): etapas, datas, fase, critérios do padrinho e avisos.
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
  const JANELA = 6;      // a PPA diz só "após o término dos 30 dias": a tela dá 7 dias para fazer

  /* Tabela 3 da PPA. tipo: cheio (365 dias) | mes (30 dias) | ret (só boas-vindas, sem padrinho) | sf (regra reduzida Barra Mansa ↔ Resende: só existe no PO 0058, fora da PPA) */
  const MOTIVOS = [
    { id: 'adm', nome: 'Admissão nova', bv: 'Sim', tipo: 'cheio' },
    { id: 'tru', nome: 'Transferência de outra unidade', bv: 'Sim', tipo: 'cheio' },
    { id: 'mfa', nome: 'Mudança de função na mesma área', bv: 'Não', tipo: 'mes' },
    { id: 'mfn', nome: 'Mudança de função para nova área', bv: 'Não', tipo: 'cheio' },
    { id: 'vol', nome: 'Volta à área anterior, já apadrinhado nela', bv: 'Não', tipo: 'mes' },
    { id: 'equ', nome: 'Mais de 1 ano sem operar um equipamento', bv: 'Não', tipo: 'mes' },
    { id: 'exe', nome: 'Ex-empregado na mesma função, já apadrinhado', bv: 'Sim', tipo: 'cheio' },
    { id: 'r30', nome: 'Retorno ou reintegração, de 30 a 180 dias fora', bv: 'Sim', tipo: 'ret' },
    { id: 'r18', nome: 'Retorno ou reintegração, mais de 180 dias fora', bv: 'Sim', tipo: 'cheio' },
    { id: 'apr', nome: 'Ex-aprendiz admitido', bv: 'Não', tipo: 'cheio' },
    { id: 'tmp', nome: 'Temporário efetivado, mesma função e área', bv: 'Sim', tipo: 'cheio', nota: 'Continua da fase em que estava como temporário.' },
    { id: 'sf', nome: 'Transferência entre Barra Mansa e Resende (regra do PO 0058)', bv: 'Interno', tipo: 'sf', fora: true }];
  const VINCULOS = [
    { id: 'fc', nome: 'Fixo', dentro: true },
    { id: 'to', nome: 'Temporário, em atividade operacional', dentro: true },
    { id: 'mv', nome: 'Móvel (spot)', dentro: false }];
  const motivo = id => MOTIVOS.find(m => m.id === id) || MOTIVOS[0];
  const pedePadrinho = id => ['cheio', 'mes'].includes(motivo(id).tipo);
  const semPadrinho = r => pedePadrinho(r.mot) && !r.padrinhoId;

  /* etapas: { id, t, a: abre, b: prazo ('' = sem prazo), quem, docs (o que juntar), pap (formulários para baixar, de papeis.js), av: nº da avaliação, val: a gerência da Previne valida (nota 10), semPapel, nota,
       livre: não segura a liberação ('Fora da PPA' = vinha do PO 0058 ou do manual do Fiori; 'Se precisar') } · fases (só informam): { fase:true, t, a, b } */
  const FORA = 'Fora da PPA';
  function etapas(r, cfg) {
    const e = r.inicio, m = motivo(r.mot), et = r.et || {}; cfg = cfg || {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(str(e))) return [];
    const D = n => addDias(e, n), GP = 'Gestor imediato e padrinho', PV = 'A PPA não diz quem faz';
    const ini = (b, ad) => ({ id: 'ini', t: 'Termo, padrinho e adesivos', a: e, b: D(b), quem: 'O gestor imediato define o padrinho; o RH recolhe as assinaturas do termo e entrega os adesivos', docs: (m.bv === 'Sim' ? ['Boas-vindas na unidade'] : []).concat(ad), pap: ['termo', 'checklist', 'carteirinha'] });
    const av = (n, dia, x) => Object.assign({ id: 'av' + n, av: n, val: true, t: `${n}ª avaliação (${dia} dias)`, a: D(dia), b: D(dia + JANELA), quem: GP, docs: [], pap: ['checklist'] }, x);
    if (m.tipo === 'ret') return [
      { id: 's8', t: 'Boas-vindas na unidade', a: e, b: e, quem: PV, docs: ['Registro das boas-vindas'] },
      { id: 'tre', t: 'Treinamento nos padrões da função', a: e, b: '', livre: FORA, quem: PV, docs: ['Padrões operacionais da função'], nota: 'A PPA pede só as boas-vindas. O PO 0058 pedia também o treinamento.' }];
    if (m.tipo === 'sf') { const aud = n => ({ id: 'a' + n, t: `Auditoria de piso, ${n}º dia`, a: D(n), b: D(n), quem: 'Gestor imediato', docs: ['Registro da auditoria'] });
      return [
        { id: 'bvi', t: 'Boas-vindas interno', a: e, b: e, quem: 'O PO 0058 não diz quem faz', docs: ['Áreas comuns', 'Plano de emergência da unidade', 'IPAR do setor', 'Procedimentos da atividade'], nota: 'Regra só do PO 0058. A PPA pede 365 dias para quem vem de outra unidade.' },
        { fase: true, t: '1ª semana: um responsável local acompanha as atividades', a: e, b: D(6) },
        aud(3), aud(5),
        { id: 'car', t: 'Carteira de autorização', a: D(7), b: D(7 + JANELA), quem: 'RH entrega', docs: ['Carteira para atividades críticas'] },
        aud(10)]; }
    if (m.tipo === 'mes') { const f1 = et.ini && et.ini.data ? addDias(et.ini.data, 1) : e, a1 = f1 > D(8) ? f1 : D(8), b1 = a1 > D(29) ? a1 : D(29);
      return [ini(6, ['Adesivo do afilhado', 'Adesivo do padrinho no capacete']),
        { fase: true, t: '30 dias com padrinho', a: e, b: D(29) },
        { id: 'tre', t: 'Capacitação', a: e, b: '', livre: 'Se precisar', quem: 'Gestor imediato vê o que falta', docs: ['Lista de presença ou certificado'], nota: 'A PPA pede conforme a necessidade.' },
        { id: 'av1', av: 1, val: true, t: 'Avaliação do afilhado', a: a1, b: b1, quem: GP, docs: [], pap: ['checklist'], nota: 'Do 9º ao 30º dia, depois do termo assinado.' },
        { id: 'con', t: 'Conclusão do apadrinhamento', a: D(30), b: D(30 + JANELA), semPapel: true, quem: GP, docs: [], nota: 'Este programa não tem ritual de passagem.' }]; }
    /* Take Care 1 e 2 do afilhado: a PPA não pede; vinham do PO 0058 e o manual do Fiori tem o item. Sem escolha em Ajustes, ficam sem prazo e sem alarme. */
    const tc1 = { id: 'tc1', t: 'Take Care 1', quem: 'Gestor imediato', docs: ['Certificado'], livre: FORA, a: e, b: '', nota: 'A PPA não pede para o afilhado. O Fiori tem o item Take Care.' };
    if (cfg.tc2) Object.assign(tc1, { a: D(28), b: D(34) });
    const feito = (et.tc1 && et.tc1.data) || D(28), tc2 = Object.assign({}, tc1, { id: 'tc2', t: 'Take Care 2', a: e, b: '' });
    if (cfg.tc2 === '0058') Object.assign(tc2, { a: D(84), b: D(167) }); else if (cfg.tc2 === '0050') Object.assign(tc2, { a: addMeses(feito, 6), nota: 'Liberado 6 meses depois do Take Care 1, pelo manual de contratadas.' });
    return [Object.assign(ini(0, ['Capacete de cor diferenciada', 'Adesivo do afilhado', 'Adesivo do padrinho no capacete']), { nota: 'A PPA só libera a pessoa para a área depois do termo assinado.' }),
      { fase: true, t: '1º mês: treina e só acompanha o padrinho', a: e, b: D(29) },
      { id: 'tre', t: 'Treinamentos', a: e, b: D(29), quem: 'RH e gestor imediato', docs: ['Padrões operacionais', 'Segurança', 'Normativos obrigatórios (NRs)'] }, tc1,
      av(1, 30),
      { id: 'car', t: 'Carteira de atividades críticas', a: D(30), b: D(59), quem: 'A Segurança do Trabalho aprova', docs: ['Carteira ou crachá de autorização'] },
      { fase: true, t: '2º mês: atividade crítica só com supervisão integral', a: D(30), b: D(59) },
      { fase: true, t: '3º mês: supervisão no início e no fim do turno', a: D(60), b: D(89) },
      av(2, 90),
      { fase: true, t: '4º mês: monitorado pelo padrinho e pela liderança', a: D(90), b: D(119) },
      av(3, 120, { pap: ['checklist', 'avaliacao'], nota: 'Define se a pessoa já trabalha sem acompanhamento formal.' }), tc2,
      { fase: true, t: '5º ao 12º mês: monitorado, na dúvida chama o padrinho', a: D(120), b: D(364) },
      av(4, 365, { t: 'Avaliação final (365 dias)', quem: GP + '; a Segurança do Trabalho aplica a prova', pap: ['percepcao', 'checklist', 'avaliacao'], nota: 'A prova de percepção de risco é aplicada no fim do programa.' }),
      { id: 'rit', t: 'Ritual de passagem', a: D(365), b: '', quem: 'O RH marca a data', docs: ['Registro da cerimônia', 'Retirada do adesivo'], nota: 'Só com a avaliação final satisfatória. A PPA não dá prazo.' }];
  }
  /* Fiori (manual SSTSF ST PO 0050 Rev. 3, tela CHRContractors): em "Manutenção de Atividades" abre-se o terceiro e, em Dados do Exames, inclui-se o item da etapa; em "Registro de Documentação" vai o papel.
     A PPA (notas 5 e 10) deixa o terceiro no papel; o manual de contratadas pede o Fiori. Em 30/12/2026 o Gustavo decidiu anexar nos dois.
     Itens como aparecem na tela do manual, que corta a lista no 87. duv = a ligação com a etapa é nossa leitura, falta confirmar. */
  const FIORI = { ini: { i: ['82 Designação de padrinho', '83 Checklist de orientação'] }, av1: { i: ['84 Auditoria de chão de fábrica'], duv: true }, tc1: { i: ['Take Care'], duv: true }, tc2: { i: ['Take Care'], duv: true }, av3: { i: ['86 Apadrinhamento 120'] }, av4: { i: ['85 Avaliação de percepção', '87 Apadrinhamento 365'] } };
  const itemFiori = id => FIORI[id] ? FIORI[id].i.join(' e ') + (FIORI[id].duv ? ' (item a confirmar)' : '') : 'O manual não mostra o item desta etapa';
  /* depois de feita, a etapa só fecha com o papel assinado, a validação da gerência (só nas avaliações, nota 10) e o comprovante do Fiori: papel → valida → fila → ok (ou erro, que volta para uma pessoa; ou prova = marcada sem comprovante).
     Sem ajuste, vão para o Fiori só as etapas que têm item no manual; cfg.fioriFora (Ajustes) = lista das que não vão. antes = feita antes de a pessoa entrar no portal: vale a palavra de quem cadastrou. */
  const vaiFiori = (id, cfg) => { const L = (cfg || {}).fioriFora; return L ? !L.includes(id) : !!FIORI[id]; };
  function estado(e, r, cfg) { const o = feita(r, e.id), f = o && o.fiori; if (!o) return 'aberta'; if (o.res === 'nao') return 'nao'; if (!o.arq && !o.antes && !e.semPapel) return 'papel'; if (e.val && !o.val && !o.antes) return 'valida'; if (!vaiFiori(e.id, cfg)) return 'ok';
    if (f) return f.arq || o.antes ? 'ok' : 'prova'; if (!o.arq && !e.semPapel) return 'papel'; return o.fioriErro ? 'erro' : 'fila'; }
  const EST = { papel: ['warn', 'Falta o papel'], valida: ['warn', 'Falta validar'], fila: ['info', 'Falta lançar no Fiori'], erro: ['bad', 'Erro no Fiori'], prova: ['warn', 'Falta o comprovante'], ok: ['ok', 'Fechada'], nao: ['bad', 'Não satisfatória'] };
  const selo = (k, cfg) => k === 'fila' && (cfg || {}).fiori === 'robo' ? ['info', 'Na fila do robô'] : EST[k];
  const tarefas = (r, cfg) => etapas(r, cfg).filter(e => !e.fase);
  const feita = (r, id) => (r.et || {})[id];
  /* situação de uma etapa: k = cor do selo do portal */
  function situacao(e, r, hoje, cfg) {
    const o = feita(r, e.id);
    if (o) { const [k, l] = selo(estado(e, r, cfg), cfg); return { k, l }; }
    if (!e.b) return e.livre ? { k: 'mut', l: e.livre } : e.a > hoje ? { k: 'mut', l: 'A partir de ' + fmt(e.a).slice(0, 5) } : { k: 'info', l: 'Sem prazo' };
    const d = dif(hoje, e.b);
    if (d < 0) return { k: 'bad', l: 'Venceu há ' + -d + (d === -1 ? ' dia' : ' dias'), d };
    if (d <= AVISO) return { k: 'warn', l: d === 0 ? 'Vence hoje' : 'Vence em ' + d + (d === 1 ? ' dia' : ' dias'), d };
    return { k: 'mut', l: e.a <= hoje ? 'Aberta' : 'No prazo', d };
  }
  function proxima(r, cfg, hoje) {
    const p = tarefas(r, cfg).filter(e => !feita(r, e.id)); const ord = e => e.b || (e.livre ? '99999' : e.a > hoje ? '9999' : '9998');
    return p.sort((x, y) => ord(x) < ord(y) ? -1 : ord(x) > ord(y) ? 1 : 0)[0] || null;
  }
  const completo = (r, cfg) => { const t = tarefas(r, cfg); return t.length > 0 && t.every(e => estado(e, r, cfg) === 'ok' || (e.livre && !feita(r, e.id))); };
  /* bad (vencido) | warn (chegando) | ok | fim */
  function geral(r, cfg, hoje) { if (semPadrinho(r)) return r.inicio <= hoje ? 'bad' : 'warn'; const L = tarefas(r, cfg).filter(e => !feita(r, e.id) && !(e.livre && !e.b)); if (!L.length) return completo(r, cfg) ? 'fim' : 'ok'; const k = L.map(e => situacao(e, r, hoje).k); return k.includes('bad') ? 'bad' : k.includes('warn') ? 'warn' : 'ok'; }
  const semFiori = (r, cfg) => tarefas(r, cfg).map(e => ({ e, s: estado(e, r, cfg) })).filter(x => ['papel', 'valida', 'fila', 'erro', 'prova'].includes(x.s));
  /* tudo que está entre a etapa feita e o comprovante guardado, de todos os novatos */
  const filaFiori = (regs, cfg) => regs.filter(r => r.status === 'andamento' && r.mot).flatMap(r => semFiori(r, cfg).map(x => Object.assign({ r, o: feita(r, x.e.id) }, x))).sort((a, b) => a.o.data < b.o.data ? -1 : 1);
  /* pendência no início do portal: erro (e o que falta comprovar) vai para quem administra; a fila, só para quem foi escolhido para lançar */
  function fioriMeu(regs, cfg, u) { cfg = cfg || {}; const chefe = ['admin', 'gerente', 'gestao', 'rh'].includes(u.papel), eu = cfg.fiori === 'u:' + u.uid || cfg.fiori === u.papel; return filaFiori(regs, cfg).filter(x => x.s === 'erro' ? chefe || eu : x.s === 'fila' || x.s === 'prova' ? eu : false); }
  /* nota 10: a gerência da Previne valida cada avaliação. cfg.valida = 'u:<uid>' (uma pessoa) ou vazio = administrador, gestão e gerente */
  const podeValidar = (cfg, u) => { const v = str((cfg || {}).valida); return v ? v === 'u:' + u.uid : ['admin', 'gestao', 'gerente'].includes(u.papel); };
  const validaMeu = (regs, cfg, u) => podeValidar(cfg, u) ? filaFiori(regs, cfg).filter(x => x.s === 'valida') : [];
  const dia = (r, hoje) => dif(r.inicio, hoje) + 1;
  const guardarAte = r => addMeses(r.inicio, 24);
  /* o que o novato pode fazer hoje: a data sozinha não libera; falta de treinamento, avaliação ou carteira segura a fase */
  function fase(r, cfg, hoje) {
    const m = motivo(r.mot), n = dif(r.inicio, hoje), ok = id => { const o = feita(r, id); return !!o && o.res !== 'nao'; };
    if (completo(r, cfg)) return ['Todas as etapas fechadas', 'Já dá para encerrar o apadrinhamento.'];
    if (tarefas(r, cfg).every(e => ok(e.id) || e.livre)) return ['Todas as etapas feitas', 'Falta fechar o papel, a validação ou o Fiori.'];
    if (n < 0) return ['Ainda não começou', 'Início em ' + fmt(r.inicio) + '.' + (semPadrinho(r) ? ' Falta escolher o padrinho.' : '')];
    if (semPadrinho(r)) return ['Falta escolher o padrinho', 'Até lá, o gestor imediato acompanha.'];
    if (m.tipo === 'ret') return ['Falta registrar as boas-vindas', 'Este motivo não pede padrinho.'];
    if (m.tipo === 'sf') return ok('car') ? ['Carteira entregue', 'Faltam as auditorias de piso ou as boas-vindas.'] : n < 7 ? ['Trabalha acompanhado do responsável local', 'Sem atividade crítica até a carteira.'] : ['Falta a carteira para atividade crítica', 'A 1ª semana acompanhada terminou em ' + fmt(addDias(r.inicio, 6)) + '.'];
    if (m.tipo === 'mes') return n < 30 ? ['Programa de 30 dias, com padrinho', 'Vai até ' + fmt(addDias(r.inicio, 29)) + '.'] : ['Os 30 dias terminaram', ok('av1') ? 'Falta registrar a conclusão.' : 'Falta registrar a avaliação.'];
    if (n < 30 || !ok('tre') || !ok('av1')) return ['Só acompanha o padrinho', n < 30 ? 'Não executa atividade no 1º mês.' : !ok('tre') ? 'Os treinamentos ainda não foram registrados.' : 'Falta a 1ª avaliação satisfatória.'];
    if (!ok('car')) return ['Sem atividade crítica', 'A carteira de autorização ainda não foi registrada.'];
    if (n < 60) return ['Atividade crítica com supervisão integral', 'O padrinho fica junto o tempo todo.'];
    if (n < 90 || !ok('av2')) return ['Supervisão no início e no fim do turno', n >= 90 ? 'Continua assim até a 2ª avaliação satisfatória.' : 'Vai até ' + fmt(addDias(r.inicio, 89)) + '.'];
    if (n < 120 || !ok('av3')) return ['Monitorado pelo padrinho e pela liderança', n >= 120 ? 'O acompanhamento formal segue até a 3ª avaliação satisfatória.' : 'Na dúvida, chama o padrinho e usa o direito de recusa.'];
    return ['Trabalha sem acompanhamento formal', 'Segue monitorado até a avaliação final.'];
  }

  /* critérios do padrinho. x = { hoje, admissao, situacao, ativo, area, areaNovato, posto, afIni, afFim, afilhados, exc, ja,
       adv: null (sem acesso) | [{ data, motivo, seg }], vencidos: [nomes], faltam: [nomes] }
     tc: maior nível de Take Care que consta em Treinamentos (null = não carregado).
     bloqueia = não pode ser escolhido; confere = pode, mas quem cadastra confirma */
  function padrinho(x) {
    const b = [], c = [], h = x.hoje;
    if (x.ativo === false) b.push('Desligado no cadastro');
    const fora = x.afIni && x.afIni <= h && (!x.afFim || h < x.afFim);
    if (fora) b.push(x.afFim ? 'Afastado até ' + fmt(x.afFim) : 'Afastado desde ' + fmt(x.afIni));
    else if (/f[ée]rias|afast/i.test(str(x.situacao))) b.push('No cadastro: ' + x.situacao);
    const lim = t => x.exc ? c.push(t + '. Exceção: guardar a aprovação do gestor imediato e da segurança') : b.push(t); // nota 1 da PPA
    const base = x.posto || x.admissao;
    if (!base) c.push('Sem data no posto: confirmar os 2 anos');
    else if (addMeses(base, 24) > h) lim((x.posto ? 'No posto desde ' : 'Admitido em ') + fmt(base) + '; precisa de 2 anos no posto');
    else if (!x.posto) c.push('Admitido em ' + fmt(base) + ': confirmar os 2 anos neste posto');
    if (x.adv == null) c.push('Seu perfil não vê medidas disciplinares: confirmar com o RH');
    else {
      const ano = x.adv.filter(a => a.data && addMeses(a.data, 12) > h).sort((p, q) => p.data < q.data ? 1 : -1);
      const s = ano.find(a => a.seg); if (s) lim('Medida disciplinar de segurança em ' + fmt(s.data) + '; volta a poder em ' + fmt(addMeses(s.data, 12)));
      const o = ano.find(a => !a.seg); if (o) c.push('Tem medida disciplinar de ' + fmt(o.data) + ' por outro motivo: confirmar se envolve segurança');
    }
    if ((x.vencidos || []).length) b.push('Vencido: ' + x.vencidos.join(', '));
    if ((x.faltam || []).length) c.push('Não consta no portal: ' + x.faltam.join(', '));
    if (x.tc !== undefined && x.tc !== null && x.tc < 2) c.push(x.tc ? 'Só consta o Take Care ' + x.tc + ': precisa do 2' : 'Não consta o Take Care 2, que é obrigatório');
    if (!x.ja && (x.afilhados || 0) >= 3) b.push('Já tem 3 afilhados');
    if (x.areaNovato && x.area && x.areaNovato !== x.area) c.push('Outra área: o afilhado precisa ficar no campo de visão');
    return { bloqueia: b, confere: c };
  }
  /* o que fazer quando o padrinho se afasta (nota 7). 15 dias exatos não estão na PPA: vale a regra mais exigente */
  function trocaPor(afIni, afFim) {
    if (!afIni) return ''; if (!afFim) return 'Se passar de 15 dias, é preciso nomear outro padrinho, com novo termo.';
    return dif(afIni, afFim) < 15 ? 'Menos de 15 dias: o gestor imediato acompanha ou indica um padrinho temporário.' : 'Fora por ' + dif(afIni, afFim) + ' dias: nomear outro padrinho, com novo termo.';
  }

  /* avisos das etapas de um registro */
  function avisos(r, cfg, hoje) {
    const L = []; if (r.status !== 'andamento' || !r.mot) return L;
    if (semPadrinho(r)) L.push({ o: -1, k: r.inicio <= hoje ? 'bad' : 'warn', tipo: 'sempad', t: `Escolher o padrinho de ${r.nome}`, x: `${r.inicio <= hoje ? 'Entrou' : 'Entra'} em ${fmt(r.inicio)}. O termo sai completo quando o padrinho é escolhido.`, id: r.id });
    tarefas(r, cfg).forEach(e => { const s = situacao(e, r, hoje);
      if (feita(r, e.id)) { if (feita(r, e.id).res === 'nao') L.push({ o: 1, k: 'bad', tipo: 'nao', t: `${e.t} de ${r.nome}: não satisfatória`, x: e.id === 'av4' ? 'O gestor imediato e o gerente da área definem o que fazer.' : 'Definir o reforço e refazer a avaliação.', id: r.id, e: e.id }); return; }
      if (s.k === 'bad') L.push({ o: 0, k: 'bad', tipo: 'venceu', t: `${e.t} de ${r.nome} venceu em ${fmt(e.b)}`, x: e.quem + '.', id: r.id, e: e.id, d: s.d });
      else if (s.k === 'warn') L.push({ o: 2 + s.d / 100, k: 'warn', tipo: 'chegando', t: `${e.t} de ${r.nome} vence em ${fmt(e.b)}`, x: e.quem + '.', id: r.id, e: e.id, d: s.d }); });
    const sf = semFiori(r, cfg), nm = k => sf.filter(x => k.includes(x.s)).map(x => x.e.t).join(', ');
    sf.filter(x => x.s === 'erro').forEach(x => L.push({ o: 1, k: 'bad', tipo: 'fioriErro', t: `Erro no Fiori: ${x.e.t} de ${r.nome}`, x: str(feita(r, x.e.id).fioriErro.motivo) || 'Lançar à mão ou pôr de novo na fila.', id: r.id, e: x.e.id }));
    if (nm(['papel'])) L.push({ o: 3, k: 'warn', tipo: 'papel', t: 'Falta anexar o papel: ' + r.nome, x: nm(['papel']) + '.', id: r.id });
    if (nm(['valida'])) L.push({ o: 3, k: 'warn', tipo: 'valida', t: 'Falta a gerência validar: ' + r.nome, x: nm(['valida']) + '.', id: r.id });
    if (nm(['fila', 'prova'])) L.push({ o: 4, k: 'info', tipo: 'fiori', t: ((cfg || {}).fiori === 'robo' ? 'Na fila do robô do Fiori: ' : 'Falta lançar no Fiori: ') + r.nome, x: nm(['fila', 'prova']) + '.', id: r.id });
    return L;
  }
  /* agenda: o que falta fazer, por data. Junta todos os novatos (ou só um) */
  function agenda(regs, cfg, hoje) {
    const L = []; regs.filter(r => r.status === 'andamento' && r.mot).forEach(r => {
      if (semPadrinho(r)) L.push({ r, e: null, t: 'Escolher o padrinho', d: r.inicio, s: r.inicio <= hoje ? { k: 'bad', l: 'Pendente' } : { k: 'warn', l: 'Pendente' } });
      tarefas(r, cfg).filter(e => !feita(r, e.id)).forEach(e => L.push({ r, e, t: e.t, d: e.b || e.a, sem: !e.b, s: situacao(e, r, hoje, cfg) })); });
    const grupo = i => { if (i.sem) return i.e.livre ? 'Sem prazo, não seguram a liberação' : i.d <= hoje ? 'Sem prazo na PPA' : mes(i.d); const n = dif(hoje, i.d); return n < 0 || (!i.e && i.s.k === 'bad') ? 'Atrasado' : n <= 7 ? 'Próximos 7 dias' : mes(i.d); };
    const ord = i => { const g = grupo(i); return g === 'Atrasado' ? '0' + i.d : g === 'Próximos 7 dias' ? '1' + i.d : /^Sem prazo/.test(g) ? '3' + g + i.d : '2' + i.d; };
    const G = []; L.sort((x, y) => ord(x) < ord(y) ? -1 : ord(x) > ord(y) ? 1 : 0).forEach(i => { const g = grupo(i); let q = G.find(z => z.g === g); if (!q) G.push(q = { g, L: [] }); q.L.push(i); }); return G;
  }
  const MES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'], mes = s => MES[+s.slice(5, 7) - 1] + ' de ' + s.slice(0, 4);
  /* registro criado sozinho quando a admissão de um fixo é concluída (admissao/adm.js). Id fixo: concluir duas vezes não duplica */
  const idAdm = admId => 'adm_' + admId;
  const daAdmissao = (a, fid, inicio, por, agora) => ({ v: 2, fid, nome: str(a.nome), funcao: str(a.funcao), area: [a.area, a.subarea].filter(Boolean).join(' / '), unidade: str(a.unidade), mot: 'adm', vin: 'fc', inicio, padrinhoId: '', padrinho: '', exc: false, conf: null, local: '',
    padHist: [], et: {}, acomp: [], obs: '', status: 'andamento', origem: 'contratacao', admissaoId: a.id, criadoPor: por, criadoEm: agora });
  /* lista de documentos do programa (tela Documentos): o que juntar, quem assina e o item do Fiori */
  const DOCS = [
    { t: 'Termo de compromisso', q: '1º mês', x: 'Assinam padrinho, afilhado, Segurança do Trabalho e líder imediato', pap: 'termo', f: '82' },
    { t: 'Checklist de orientação', q: '1º mês', x: 'Entrada e avaliações', pap: 'checklist', f: '83', fora: true },
    { t: 'Treinamentos', q: '1º mês', x: 'Padrões operacionais, segurança e NRs, com lista ou certificado' },
    { t: 'Carteira de atividades críticas', q: '2º mês', x: 'Aprovada pela Segurança do Trabalho' },
    { t: 'Avaliação de 30 dias', q: '2º mês', x: 'Gestor imediato, padrinho e gerência da Previne', pap: 'checklist', f: '84', duv: true },
    { t: 'Avaliação de 90 dias', q: '4º mês', x: 'Gestor imediato, padrinho e gerência da Previne', pap: 'checklist' },
    { t: 'Avaliação de 120 dias', q: '5º mês', x: 'Gestor imediato, padrinho e gerência da Previne', pap: 'avaliacao', f: '86' },
    { t: 'Avaliação final, de 365 dias', q: '13º mês', x: 'Gestor imediato, padrinho e gerência da Previne', pap: 'avaliacao', f: '87' },
    { t: 'Prova de percepção de risco', q: 'Fim do programa', x: 'Aplicada pela Segurança do Trabalho', pap: 'percepcao', f: '85' }];
  const DOCSPAD = [
    ['Carteira de trabalho', 'Prova de 2 anos no posto.'], ['Take Care 2', 'Certificado.'], ['Treinamentos e NRs', 'Em dia.'], ['Crachá de atividades críticas', 'Válido, com os exames de altura e espaço confinado, se for o caso.']];
  const API = { semPadrinho, agenda, idAdm, daAdmissao, AVISO, MOTIVOS, VINCULOS, DOCS, DOCSPAD, motivo, pedePadrinho, etapas, tarefas, situacao, proxima, completo, geral, semFiori, filaFiori, fioriMeu, podeValidar, validaMeu, estado, selo, vaiFiori, itemFiori, dia, guardarAte, fase, padrinho, trocaPor, avisos, addDias, addMeses, dif, fmt };
  if (typeof module === 'object' && module.exports) module.exports = API; else raiz.APR = API;
})(typeof self !== 'undefined' ? self : this);
