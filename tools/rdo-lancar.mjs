// PREVINE · Robô do Portal RDO: lança apontamentos da lista que o Gustavo aprovou.
// MODO=simular (padrão): só consulta e CALCULA (api/ApontamentoAutomatico/Calcular), não grava nada no portal.
// Lista de entrada: arquivo restrito "lote-rdo.json" na pasta "Robô RDO (restrito)" do Drive (nunca no repositório, que é público).
// Resultado: arquivo restrito "resultado-<modo>-<data>.json". Log público: só contagens.
import { chromium } from 'playwright';
import { novoContexto, entrar, salvarRestrito, lerRestrito } from './rdo-comum.mjs';

const MODO = (process.env.MODO || 'simular').toLowerCase();
const MAT = process.env.MATRICULA || '4300';
if (!['simular', 'lancar', 'capturar'].includes(MODO)) { console.log('Modo desconhecido. Nada feito.'); process.exit(1); }
// MODO=lancar: grava, gera o RDS e envia para aprovação UM item por execução, e só se o cálculo do portal
// bater exatamente com os minutos "esperado" da lista e não houver restrição nem apontamento no mesmo dia na OM.
// chamadas que o modo simular pode fazer além de GET (todas só consultam ou calculam)
const POST_LANCAR = [/^api\/documentos\/\d+\/RDSs$/i, /^api\/Documentos\/GerarRDS$/i, /^api\/RDSPais\/EnviarParaAprovacao$/i];
const POST_OK = [/^api\/Documentos\/TodosApontamentos$/i, /^api\/ApontamentoAutomatico\/Calcular(Lote)?$/i, /^api\/documentos\/\d+\/Alocacoes\/CheckPN$/i, /^api\/Pessoas\/CalcularDiferencaEscalaData$/i];

const lote = JSON.parse((await lerRestrito(/^lote-rdo[\w.-]*\.json$/.test(process.env.LOTE || '') ? process.env.LOTE : 'lote-rdo.json')) || '{"itens":[]}');
const itens = (lote.itens || []).filter(x => String(x.matricula || MAT) === MAT);
console.log(`modo ${MODO} · matrícula ${MAT} · itens na lista: ${itens.length}`);
if (!itens.length) process.exit(0);
if (MODO !== 'simular' && itens.length !== 1) { console.log('No modo lancar a lista deve ter 1 item. Nada feito.'); process.exit(1); }

const b = await chromium.launch();
const p = await (await novoContexto(b)).newPage();
const resultado = { geradoEm: new Date().toISOString(), modo: MODO, matricula: MAT, itens: [] };
let ok = false;
try {
  ok = await entrar(p, MAT);
  console.log('entrou:', ok ? 'SIM' : 'NÃO');
  if (!ok) throw new Error('login');
  await p.waitForFunction(() => window.$ && localStorage.getItem('AuthToken'), null, { timeout: 30000 });
  const api = (type, path, params) => {
    if (type !== 'GET' && !POST_OK.some(r => r.test(path)) && !(MODO === 'lancar' && type === 'POST' && POST_LANCAR.some(r => r.test(path)))) throw new Error('chamada bloqueada no modo simular: ' + type + ' ' + path.replace(/\d+/g, 'N'));
    return p.evaluate(({ type, path, params }) => new Promise(res => {
      const tk = (JSON.parse(localStorage.getItem('AuthToken') || '{}') || {}).access_token;
      $.ajax({ url: '/' + path, method: type, cache: false, crossDomain: true, data: params || {}, headers: { Authorization: 'Bearer ' + tk },
        success: d => res({ ok: true, data: d && d.Paging ? d.List : d, paging: d && d.Paging }),
        error: x => res({ ok: false, status: x.status, msg: (x.responseJSON && (x.responseJSON.Message || JSON.stringify(x.responseJSON).slice(0, 600))) || String(x.responseText || '').slice(0, 400) }) });
    }), { type, path, params });
  };
  const ymd = d => d.replace(/-/g, '');
  const iso = (d, h) => new Date(`${d}T${h}:00-03:00`).toISOString();
  const forn = await api('GET', 'api/Pessoa/Fornecedores?FiltrarPerfilContratoSolicitante=true');
  const previne = (forn.data || []).find(f => /PREVINE/i.test(f.Nome || ''));
  if (!previne) throw new Error('fornecedor PREVINE não encontrado');
  const cacheDoc = {};
  for (const it of itens) {
    const r = { entrada: it, etapas: {} };
    resultado.itens.push(r);
    try {
      // 1) OM -> documento: lista os documentos da PREVINE no mês e acha a ordem (o filtro de "pedido" do portal é o número do contrato, não a OM)
      const mes = it.data.slice(0, 7);
      if (!cacheDoc[mes]) {
        // o filtro de datas do portal é pela data de início da ordem; uma OM aberta meses antes não aparece no filtro do mês
        const fimMes = new Date(`${mes}-01T00:00:00-03:00`); fimMes.setMonth(fimMes.getMonth() + 1);
        const ini = new Date(fimMes.getTime() - 365 * 864e5), fim = new Date(fimMes.getTime() - 1000);
        const todos = []; let info = null;
        for (let pg = 1; pg <= 20; pg++) {
          const lst = await api('POST', 'api/Documentos/TodosApontamentos', { Fornecedor_Id: previne.Id, GrupoPlanejamentoIds: [], CentroTrabalhoCodigos: [], PedidosNumeros: [], TiposOrdens: [], DataInicio: ini.toJSON(), DataFim: fim.toJSON(), PageNumber: pg, PageSize: 100, Filters: [], OrderBy: [] });
          if (!lst.ok) { info = lst; break; }
          todos.push(...(lst.data || []));
          if ((lst.data || []).length < 100) break;
        }
        cacheDoc[mes] = { todos, info };
      }
      const { todos, info } = cacheDoc[mes];
      const achados = todos.filter(d => String(d.OrdemNumero || '').replace(/^0+/, '') === String(it.om).replace(/^0+/, ''));
      r.etapas.documentosNoMes = todos.length; r.etapas.daOM = achados.length;
      if (info) { r.erro = 'lista de documentos: ' + info.msg; continue; }
      if (!achados.length) { r.erro = 'OM não encontrada nos documentos do mês'; r.camposDoc = todos[0] ? Object.keys(todos[0]) : []; continue; }
      r.documentosDaOM = achados.map(d => ({ Id: d.Id, PedidoNumero: d.PedidoNumero, PedidoItem: d.PedidoItem, CentroTrabalho: d.CentroTrabalho, Status: d.Status }));
      const lst = { data: achados };
      const docResumo = lst.data[0]; r.docCampos = Object.keys(docResumo);
      const docId = docResumo.Id || docResumo.Documento_Id;
      const doc = await api('GET', `api/documentos/${docId}`);
      if (!doc.ok) { r.erro = 'documento: ' + doc.msg; continue; }
      const D = doc.data;
      const rl = await api('GET', `api/documentos/${docId}/RDSs`, { PageNumber: 1, PageSize: 500 });
      r.rdsLista = rl.ok ? rl.data : { erro: rl.msg, status: rl.status };
      r.documento = { Id: docId, PedidoNumero: D.PedidoNumero, PedidoItem: D.PedidoItem, CentroTrabalho: D.CentroTrabalho, Centro_Id: D.Centro_Id, Fornecedor_Id: D.Fornecedor_Id, Descricao: D.Descricao || D.OrdemDescricao || D.DescricaoDocumento, Status: D.Status || D.StatusDocumento };
      // 2) contrato do dia, tipos de hora, política de apontamento
      const contrato = await api('GET', `api/documentos/${docId}/Contratos/${ymd(it.data)}`);
      if (!contrato.ok) { r.erro = 'contrato: ' + contrato.msg; continue; }
      r.contrato_Id = contrato.data.Id;
      const pol = await api('GET', `api/documentos/${docId}/ComportamentoApontamento`); r.politica = pol.ok ? pol.data : pol.msg;
      const th = await api('GET', `api/documentos/${docId}/Contratos/${ymd(it.data)}/TipoHoras`); r.tiposHora = th.ok ? th.data : th.msg;
      // 3) pessoa: alocação aprovada na OM, senão busca pelo PN
      const aloc = await api('GET', `api/documentos/${docId}/Contratos/${ymd(it.data)}/Alocacoes`);
      const al = aloc.ok ? (aloc.data || []).find(a => a.Pessoa && String(a.Pessoa.PN) === String(it.pn)) : null;
      r.alocacao = al ? { Id: al.Id, Status: al.Status, aprovada: al.Status == 50 } : 'sem alocação na OM';
      if (MODO === 'simular' && al) {
        r.alocacaoCompleta = al;
        const ult = (r.rdsLista && r.rdsLista.RDSs || []).filter(x => x.Id).slice(-1)[0];
        if (ult) { const ex = await api('GET', `api/documentos/${docId}/RDSs/${ult.Id}`); r.rdsExemplo = ex.ok ? ex.data : { erro: ex.msg }; }
      }
      let pessoaId = al && al.Pessoa_Id;
      if (!pessoaId) {
        const ps = await api('GET', `api/documentos/${docId}/Pessoas`, { Filters: [{ Field: 'PN', Operator: 'EQ', Value: String(it.pn) }] });
        const pp = ps.ok ? (ps.data || []).find(x => String(x.PN) === String(it.pn)) : null;
        r.pessoaBusca = ps.ok ? (ps.data || []).length : ps.msg; pessoaId = pp && pp.Id;
      }
      if (!pessoaId) { r.erro = 'pessoa não encontrada para a OM'; continue; }
      r.pessoa_Id = pessoaId;
      const chk = await api('POST', `api/documentos/${docId}/Alocacoes/CheckPN`, { PN: String(it.pn) }); r.restricoesCadastro = chk.ok ? chk.data : chk.msg;
      // 4) escala
      const esc = await api('GET', `api/Escalas/Centro/${D.Centro_Id}/fornecedor/${D.Fornecedor_Id}`, { removerBloqueadoApontamentos: true });
      const e = esc.ok ? (esc.data || []).find(x => (x.CodigoEscala || '').trim().toUpperCase() === String(it.escala).trim().toUpperCase()) : null;
      r.escalasDisponiveis = esc.ok ? (esc.data || []).map(x => x.CodigoEscala) : esc.msg;
      if (!e) { r.erro = 'escala não encontrada: ' + it.escala; continue; }
      // 5) cálculo do portal (não grava)
      // horários: "ini"/"fim" (e opcionais "intIni"/"intFim") em hora local de Brasília, formato AAAA-MM-DDTHH:MM;
      // formato antigo: data + inicio/fim (fim menor que início = dia seguinte)
      const loc = x => x ? new Date(`${x}:00-03:00`).toISOString() : null;
      const dia1 = new Date(new Date(`${it.data}T12:00:00-03:00`).getTime() + 864e5).toISOString().slice(0, 10);
      const hIni = it.ini ? loc(it.ini) : iso(it.data, it.inicio);
      const hFim = it.fim && it.fim.includes('T') ? loc(it.fim) : iso(it.dataFim || (it.fim < it.inicio ? dia1 : it.data), it.fim);
      const calc = await api('POST', 'api/ApontamentoAutomatico/Calcular', { PedidoNumero: D.PedidoNumero, CentroTrabalho: D.CentroTrabalho, PedidoItem: D.PedidoItem, Pessoa_Id: pessoaId, EscalaManual_Id: e.Id, Contrato_Id: contrato.data.Id, HoraInicio: hIni, HoraFim: hFim, HoraInicioIntervalo: loc(it.intIni), HoraFimIntervalo: loc(it.intFim) });
      r.calculo = calc.ok ? calc.data : { erro: calc.msg, status: calc.status };
      if (calc.ok) r.minutos = Object.fromEntries((calc.data.TiposHoras || []).filter(t => t.QuantidadeMinutos).map(t => [t.TipoHoraCodigo, t.QuantidadeMinutos]));
      if (MODO === 'capturar' && calc.ok && al) {
        // monta o apontamento NA TELA do portal e chama o Salvar da própria tela, mas BLOQUEIA o envio
        // (a requisição é abortada antes de sair do navegador) só para ver o formato exato que a tela manda
        const capt = [];
        await p.route(/\/api\//i, async rt => { const pa = rt.request().url().replace(/^https?:\/\/[^/]+\//, '').split('?')[0]; if (rt.request().method() !== 'GET' && !POST_OK.some(x => x.test(pa))) { capt.push({ metodo: rt.request().method(), url: rt.request().url().replace(/^https?:\/\/[^/]+/, ''), cab: rt.request().headers()['content-type'], corpo: rt.request().postData() }); return rt.abort(); } return rt.continue(); });
        await p.evaluate(id => { location.hash = `#/apontamentos/${id}/apontar/new`; }, docId);
        await p.waitForTimeout(15000);
        r.captura = await p.evaluate(async ({ pn, hIni, hFim, iIni, iFim, esc, tipos, intervalo }) => {
          const core = sap.ui.getCore();
          const views = [...document.querySelectorAll('.sapUiView')].map(e => core.byId(e.id)).filter(v => v && v.getController && v.getController() && v.getController().onSalvar && v.getController()._converteApontamentosTelaREST);
          if (!views.length) return { erro: 'tela de apontar não encontrada' };
          const c = views[0].getController(), m = c.getModel();
          for (let k = 0; k < 20 && !(m.getProperty('/tabelaApontamentos') || []).length; k++) await new Promise(r => setTimeout(r, 1000));
          const tab = m.getProperty('/tabelaApontamentos') || [], idx = tab.findIndex(x => String(x.PessoaPN) === String(pn));
          if (idx < 0) return { erro: 'pessoa não está na tabela', linhas: tab.length };
          const th = m.getProperty('/TipoHorasDocumento') || [];
          m.setProperty('/horaInit', new Date(hIni)); m.setProperty('/horaFim', new Date(hFim));
          const P = `/tabelaApontamentos/${idx}`;
          m.setProperty(P + '/HoraInicio', new Date(hIni)); m.setProperty(P + '/HoraFim', new Date(hFim)); m.setProperty(P + '/DataFim', new Date(hFim));
          m.setProperty(P + '/HoraInicioIntervalo', iIni ? new Date(iIni) : null); m.setProperty(P + '/HoraFimIntervalo', iFim ? new Date(iFim) : null);
          m.setProperty(P + '/Intervalo', intervalo); m.setProperty(P + '/EscalaManual_Id', esc);
          th.forEach((t, i) => m.setProperty(`${P}/QuantidadeMinuto${i}`, (tipos.find(x => x.TipoHoraCodigo === t) || {}).QuantidadeMinutos || 0));
          c.onSalvar();
          await new Promise(r => setTimeout(r, 5000));
          return { ok: true, linhas: tab.length, tipos: th, rds: JSON.parse(JSON.stringify(m.getProperty('/RDS'), (k, v) => k === 'Pessoa' ? '(omitido)' : v)) };
        }, { pn: String(it.pn), hIni, hFim, iIni: loc(it.intIni), iFim: loc(it.intFim), esc: e.Id, tipos: calc.data.TiposHoras || [], intervalo: parseInt(calc.data.Intervalo || 0) }).catch(x => ({ erro: String(x.message || x).slice(0, 300) }));
        r.capturado = capt;
        // o que o robô mandaria, codificado do mesmo jeito (jQuery), para comparar
        const alo = { ...al }; alo.Pessoa = undefined;
        r.meuCorpo = await p.evaluate(o => $.param(o), { Id: 0, DataHoraCriacao: new Date().toJSON(), Descricao: '', Documento_Id: docId, Status: 20, TrabalhoFinalizado: true, DataApontamento: hIni,
          Apontamentos: [{ RDS_Id: 0, Id: 0, Alocacao_Id: al.Id, Alocacao: alo, HoraInicio: hIni, HoraFim: hFim, HoraInicioIntervalo: loc(it.intIni), HoraFimIntervalo: loc(it.intFim), Intervalo: parseInt(calc.data.Intervalo || 0), Escala_Id: e.Id, MotivoRestricao_Id: null, TextoJustificativa: null, RestricaoRonda: null, MarcacoesRonda: undefined,
            ApontamentoTipoHoras: (calc.data.TiposHoras || []).filter(t => t.QuantidadeMinutos).map(t => ({ Id: 0, Apontamento_Id: 0, TipoHoraCodigo: t.TipoHoraCodigo, QuantidadeMinutos: parseInt(t.QuantidadeMinutos), ValorMinutos: 0, ContratoPreco: 0, Servico_Id: 0 })) }] });
        await p.unroute(/\/api\//i);
        console.log('captura:', r.captura && r.captura.ok ? 'tela montada' : 'falhou', '· requisições bloqueadas:', capt.length);
      }
      if (MODO === 'lancar') {
        r.lancar = { etapa: 'conferência' };
        const igual = (a, b) => JSON.stringify(Object.entries(a || {}).sort()) === JSON.stringify(Object.entries(b || {}).sort());
        if (!calc.ok) { r.lancar.parou = 'cálculo falhou'; continue; }
        if (!it.esperado || !igual(r.minutos, it.esperado)) { r.lancar.parou = 'minutos diferentes do esperado'; continue; }
        if (calc.data.RestricaoRonda) { r.lancar.parou = 'restrição no cálculo'; continue; }
        if (!al || al.Status != 50) { r.lancar.parou = 'alocação não aprovada'; continue; }
        if (pol.ok && pol.data.BloquearNovosApontamentos) { r.lancar.parou = 'OM bloqueada para apontar'; continue; }
        const listar = async () => { const x = await api('GET', `api/documentos/${docId}/RDSs`, { PageNumber: 1, PageSize: 500 }); if (!x.ok) throw new Error('lista de RDS: ' + x.msg); return (x.data && x.data.RDSs) || []; };
        const antes = await listar();
        const mesmoDia = antes.filter(x => String(x.DataApontamento || '').slice(0, 10) === it.data);
        if (mesmoDia.length) { r.lancar.parou = 'já existe apontamento nesse dia na OM'; r.lancar.mesmoDia = mesmoDia; continue; }
        // 1) gravar (mesmo formato da tela "Novo apontamento")
        const alo = { ...al }; alo.Pessoa = undefined; // igual à tela: vai como campo vazio
        const rds = { Id: 0, DataHoraCriacao: new Date().toJSON(), Descricao: '', Documento_Id: docId, Status: 20,
          TrabalhoFinalizado: pol.ok ? !!pol.data.TrabalhoFinalizadoPadrao : true, DataApontamento: hIni,
          Apontamentos: [{ RDS_Id: 0, Id: 0, Alocacao_Id: al.Id, Alocacao: alo, HoraInicio: hIni, HoraFim: hFim,
            HoraInicioIntervalo: loc(it.intIni), HoraFimIntervalo: loc(it.intFim), Intervalo: parseInt(calc.data.Intervalo || 0), Escala_Id: e.Id,
            MotivoRestricao_Id: null, TextoJustificativa: null, RestricaoRonda: null, MarcacoesRonda: undefined,
            ApontamentoTipoHoras: (calc.data.TiposHoras || []).filter(t => t.QuantidadeMinutos).map(t => ({ Id: 0, Apontamento_Id: 0, TipoHoraCodigo: t.TipoHoraCodigo, QuantidadeMinutos: parseInt(t.QuantidadeMinutos), ValorMinutos: 0, ContratoPreco: 0, Servico_Id: 0 })) }] };
        r.lancar.etapa = 'gravar';
        const sv = await api('POST', `api/documentos/${docId}/RDSs`, rds);
        r.lancar.gravar = sv.ok ? 'ok' : { status: sv.status, msg: sv.msg };
        if (!sv.ok) { r.lancar.parou = 'portal recusou a gravação'; continue; }
        const depois = await listar();
        const ids0 = new Set(antes.map(x => x.Id));
        const novos = depois.filter(x => !ids0.has(x.Id));
        r.lancar.novo = novos;
        if (novos.length !== 1 || novos[0].RDSPai_Id || String(novos[0].DataApontamento).slice(0, 10) !== it.data) { r.lancar.parou = 'gravou, mas não achei o apontamento novo com segurança'; continue; }
        // 2) gerar RDS só desse apontamento
        r.lancar.etapa = 'gerar';
        const gr = await api('POST', 'api/Documentos/GerarRDS', { Items: [{ DocumentoId: docId, ApontamentoIds: novos[0].ApontamentoIds }] });
        r.lancar.gerar = gr.ok ? gr.data : { status: gr.status, msg: gr.msg };
        if (!gr.ok) { r.lancar.parou = 'gravado, mas o portal recusou gerar o RDS'; continue; }
        const g = (await listar()).find(x => x.Id === novos[0].Id);
        r.lancar.gerado = g;
        if (!g || !g.RDSPai_Id) { r.lancar.parou = 'RDS gerado, mas sem número para enviar'; continue; }
        // 3) enviar para aprovação só esse RDS
        r.lancar.etapa = 'enviar';
        const en = await api('POST', 'api/RDSPais/EnviarParaAprovacao', { Ids: [g.RDSPai_Id] });
        r.lancar.enviar = en.ok ? 'ok' : { status: en.status, msg: en.msg };
        if (!en.ok) { r.lancar.parou = 'RDS gerado, mas o portal recusou o envio'; continue; }
        r.lancar.final = (await listar()).find(x => x.Id === novos[0].Id);
        r.lancar.etapa = 'enviado';
      }
    } catch (err) { r.erro = String(err.message || err).slice(0, 300); }
  }
} catch (e) { console.log('erro geral:', String(e.message || e).split('\n')[0].slice(0, 160)); }
finally {
  const n = resultado.itens.length, calc = resultado.itens.filter(x => x.minutos).length;
  console.log(`itens: ${n} · calculados: ${calc} · com problema: ${n - calc}`);
  // log público: só a etapa em que cada item parou (textos fixos, sem dados) e contagens
  resultado.itens.forEach((x, i) => console.log(`item ${i + 1}: ${x.minutos ? 'calculado' : (String(x.erro || 'sem cálculo').split(':')[0])} · docs no mês ${x.etapas.documentosNoMes ?? '-'} · da OM ${x.etapas.daOM ?? '-'}${x.lancar ? ' · lançamento: ' + (x.lancar.parou ? 'parou (' + x.lancar.parou + ')' : x.lancar.etapa) : ''}`));
  try { await salvarRestrito(`resultado-${MODO}-${MAT}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`, JSON.stringify(resultado, null, 1)); console.log('resultado gravado no arquivo restrito'); }
  catch (e) { console.log('falha ao gravar no Drive:', String(e.message || e).split('\n')[0].slice(0, 160)); }
  await b.close();
}
process.exit(ok ? 0 : 1);
