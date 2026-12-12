// PREVINE · Robô do Portal RDO: lança apontamentos da lista que o Gustavo aprovou.
// MODO=simular (padrão): só consulta e CALCULA (api/ApontamentoAutomatico/Calcular), não grava nada no portal.
// Lista de entrada: arquivo restrito "lote-rdo.json" na pasta "Robô RDO (restrito)" do Drive (nunca no repositório, que é público).
// Resultado: arquivo restrito "resultado-<modo>-<data>.json". Log público: só contagens.
import { chromium } from 'playwright';
import { novoContexto, entrar, salvarRestrito, lerRestrito } from './rdo-comum.mjs';

const MODO = (process.env.MODO || 'simular').toLowerCase();
const MAT = process.env.MATRICULA || '4300';
if (MODO !== 'simular') { console.log('Só o modo simular existe por enquanto. Nada feito.'); process.exit(1); }
// chamadas que o modo simular pode fazer além de GET (todas só consultam ou calculam)
const POST_OK = [/^api\/Documentos\/TodosApontamentos$/i, /^api\/ApontamentoAutomatico\/Calcular(Lote)?$/i, /^api\/documentos\/\d+\/Alocacoes\/CheckPN$/i, /^api\/Pessoas\/CalcularDiferencaEscalaData$/i];

const lote = JSON.parse((await lerRestrito(/^lote-rdo[\w.-]*\.json$/.test(process.env.LOTE || '') ? process.env.LOTE : 'lote-rdo.json')) || '{"itens":[]}');
const itens = (lote.itens || []).filter(x => String(x.matricula || MAT) === MAT);
console.log(`modo ${MODO} · matrícula ${MAT} · itens na lista: ${itens.length}`);
if (!itens.length) process.exit(0);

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
    if (type !== 'GET' && !POST_OK.some(r => r.test(path))) throw new Error('chamada bloqueada no modo simular: ' + type + ' ' + path.replace(/\d+/g, 'N'));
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
    } catch (err) { r.erro = String(err.message || err).slice(0, 300); }
  }
} catch (e) { console.log('erro geral:', String(e.message || e).split('\n')[0].slice(0, 160)); }
finally {
  const n = resultado.itens.length, calc = resultado.itens.filter(x => x.minutos).length;
  console.log(`itens: ${n} · calculados: ${calc} · com problema: ${n - calc}`);
  // log público: só a etapa em que cada item parou (textos fixos, sem dados) e contagens
  resultado.itens.forEach((x, i) => console.log(`item ${i + 1}: ${x.minutos ? 'calculado' : (String(x.erro || 'sem cálculo').split(':')[0])} · docs no mês ${x.etapas.documentosNoMes ?? '-'} · da OM ${x.etapas.daOM ?? '-'}`));
  try { await salvarRestrito(`resultado-${MODO}-${MAT}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`, JSON.stringify(resultado, null, 1)); console.log('resultado gravado no arquivo restrito'); }
  catch (e) { console.log('falha ao gravar no Drive:', String(e.message || e).split('\n')[0].slice(0, 160)); }
  await b.close();
}
process.exit(ok ? 0 : 1);
