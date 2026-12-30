// PREVINE · Robô do Portal RDO: lança apontamentos da lista que o Gustavo aprovou.
// MODO=simular (padrão): só consulta e CALCULA (api/ApontamentoAutomatico/Calcular), não grava nada no portal.
// Lista de entrada: arquivo restrito "lote-rdo.json" na pasta "Robô RDO (restrito)" do Drive (nunca no repositório, que é público).
// Resultado: arquivo restrito "resultado-<modo>-<data>.json". Log público: só contagens.
import { chromium } from 'playwright';
import { novoContexto, entrar, salvarRestrito, lerRestrito } from './rdo-comum.mjs';
const INICIO = Date.now();

const MODO = (process.env.MODO || 'simular').toLowerCase();
const MAT = process.env.MATRICULA || '4300';
if (!['simular', 'lancar', 'capturar', 'sondar', 'mapear', 'extrair', 'excluir', 'explorar'].includes(MODO)) { console.log('Modo desconhecido. Nada feito.'); process.exit(1); }
// MODO=lancar: grava, gera o RDS e envia para aprovação UM item por execução, e só se o cálculo do portal
// bater exatamente com os minutos "esperado" da lista e não houver restrição nem apontamento no mesmo dia na OM.
// chamadas que o modo simular pode fazer além de GET (todas só consultam ou calculam)
const POST_LANCAR = [/^api\/documentos\/Apontamentos$/i, /^api\/Documentos\/GerarRDS$/i, /^api\/RDSPais\/EnviarParaAprovacao$/i];
// MODO=excluir: remove do RDS e exclui UMA linha reprovada (status 60) só se ela tiver uma pessoa só (a do PN da lista),
// o número do RDS bater e nenhuma outra linha estiver no mesmo RDS. Com "conferir": true só confere, não apaga.
// Com "semRds": true exclui uma linha gravada que nunca virou RDS, se as pessoas (pns) e os apontamentos (apontamentoIds) baterem.
const DELETE_EXCLUIR = [/^api\/RDSPais\/\d+$/i, /^api\/documentos\/\d+\/RDSs\/\d+$/i];
const POST_OK = [/^api\/Documentos\/TodosApontamentos$/i, /^api\/ApontamentoAutomatico\/Calcular(Lote)?$/i, /^api\/documentos\/\d+\/Alocacoes\/CheckPN$/i, /^api\/Pessoas\/CalcularDiferencaEscalaData$/i];

const lote = JSON.parse((await lerRestrito(/^lote-rdo[\w.-]*\.json$/.test(process.env.LOTE || '') ? process.env.LOTE : 'lote-rdo.json')) || '{"itens":[]}');
const INDICE = String(process.env.INDICE || '').trim();
const itens0 = (lote.itens || []).filter(x => String(x.matricula || MAT) === MAT);
// INDICE (opcional): roda só o item de número INDICE (0, 1, 2...) da lista; permite várias execuções em paralelo com uma lista só
const itens = /^\d+$/.test(INDICE) ? itens0.slice(+INDICE, +INDICE + 1) : itens0;
console.log(`modo ${MODO} · matrícula ${MAT} · itens na lista: ${itens.length}`);
if (!itens.length) process.exit(0);
if (!['simular', 'sondar', 'mapear', 'extrair', 'explorar'].includes(MODO) && itens.length !== 1) { console.log('No modo lancar a lista deve ter 1 item. Nada feito.'); process.exit(1); }

const b = await chromium.launch();
const p = await (await novoContexto(b)).newPage();
const resultado = { geradoEm: new Date().toISOString(), modo: MODO, matricula: MAT, itens: [] };
// Matriz RDO: exclusão confirmada pelo portal vira registro na hora (antes só no fim da execução, e se perdia quando a releitura dava erro)
async function registrarExclusao(it, ex) {
  if (/^[\w.-]+\.json$/.test(process.env.RESULTADO || '') || !ex || !ex.antes) return;
  try {
    const cfgP = JSON.parse((await lerRestrito('rdo-diario-pessoas.json')) || '{"pessoas":[]}');
    const nome = it.nome || ((cfgP.pessoas || []).find(q => String(q.pn) === String(it.pn)) || {}).nome || '';
    const em = new Date().toISOString();
    const reg = { em, itens: [], excluidos: [{ pn: it.pn, nome, mat: MAT, om: it.om, data: it.data, rds: ex.antes.RDS, status: ex.antes.Status, valor: ex.antes.ValorTotal, min: ex.antes.TrabalhoTotal, restricao: Number(ex.antes.Status) === 25, em }] };
    await salvarRestrito(`rdo-manual-${em.replace(/[:.]/g, '-')}-${Math.random().toString(36).slice(2, 6)}.json`, JSON.stringify(reg));
    ex.registrado = true; console.log('matriz: registro da exclusão gravado');
  } catch (e) { console.log('matriz: falha ao gravar o registro da exclusão:', String(e.message || e).split('\n')[0].slice(0, 120)); }
}
let ok = false;
try {
  ok = await entrar(p, MAT);
  console.log('entrou:', ok ? 'SIM' : 'NÃO');
  if (!ok) throw new Error('login');
  await p.waitForFunction(() => window.$ && localStorage.getItem('AuthToken'), null, { timeout: 30000 });
  const api = (type, path, params) => {
    if (type !== 'GET' && !POST_OK.some(r => r.test(path)) && !(MODO === 'lancar' && type === 'POST' && POST_LANCAR.some(r => r.test(path))) && !(MODO === 'excluir' && type === 'DELETE' && DELETE_EXCLUIR.some(r => r.test(path)))) throw new Error('chamada bloqueada no modo simular: ' + type + ' ' + path.replace(/\d+/g, 'N'));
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
      if (MODO === 'explorar') {
        // só leitura: menu do portal, caminhos de API citados nos scripts do site e todas as OMs que este login vê (janela longa)
        const ex = r.explorar = {};
        ex.menu = await p.evaluate(() => [...document.querySelectorAll('a')].map(a => ({ t: (a.innerText || a.title || '').trim().slice(0, 80), h: a.getAttribute('href') || '' })).filter(x => x.t || x.h));
        ex.scripts = await p.evaluate(async () => {
          const srcs = [...document.querySelectorAll('script[src]')].map(s => s.src).filter(u => u.startsWith(location.origin));
          const achados = {};
          for (const u of srcs) { try { const t = await (await fetch(u)).text(); for (const m of t.matchAll(/["'`]\/?(api\/[A-Za-z0-9_\/{}$.\-]{2,120})["'`]/g)) achados[m[1]] = (achados[m[1]] || 0) + 1; } catch (e) {} }
          return { srcs, apis: Object.keys(achados).sort() };
        });
        const de = it.de || '2015-01-01', ate = it.ate || it.data;
        const todos = []; let info = null;
        for (let pg = 1; pg <= 50; pg++) {
          const lst = await api('POST', 'api/Documentos/TodosApontamentos', { Fornecedor_Id: previne.Id, GrupoPlanejamentoIds: [], CentroTrabalhoCodigos: [], PedidosNumeros: [], TiposOrdens: [], DataInicio: new Date(`${de}T00:00:00-03:00`).toJSON(), DataFim: new Date(`${ate}T23:59:59-03:00`).toJSON(), PageNumber: pg, PageSize: 100, Filters: [], OrderBy: [] });
          if (!lst.ok) { info = lst.msg; break; }
          todos.push(...(lst.data || [])); if ((lst.data || []).length < 100) break;
        }
        ex.docs = todos.map(d => ({ Id: d.Id, Ordem: d.OrdemNumero, Pedido: d.PedidoNumero, PedidoItem: d.PedidoItem, CT: d.CentroTrabalho, Descricao: d.Descricao || d.OrdemDescricao, Status: d.Status, DataInicio: d.DataInicio || d.DataInicioOrdem }));
        ex.gets = {};
        for (const g of ['api/Pessoa/Centros', 'api/Pessoa/CentrosAlocacaoConfigurados', 'api/CentrosTrabalho/GetFromUsuarioLogado', 'api/Pessoa/FornecedoresAlcance', 'api/Pessoa/Roles', 'api/Centros']) {
          const x = await api('GET', g); ex.gets[g] = x.ok ? JSON.stringify(x.data).slice(0, 6000) : { erro: x.status + ' ' + String(x.msg).slice(0, 200) };
        }
        for (const g of (it.gets || [])) {
          if (!/^api\/[A-Za-z0-9_\/-]+$/.test(g.path || '')) continue;
          const x = await api('GET', g.path, g.params || {}); ex.gets[g.path + ' ' + JSON.stringify(g.params || {})] = x.ok ? JSON.stringify({ paging: x.paging, data: x.data }).slice(0, g.max || 6000) : { erro: x.status + ' ' + String(x.msg).slice(0, 300) };
        }
        if (it.listarDocumentos) {
          // GET api/Documentos: guarda só os campos simples de cada OM (sem pessoas)
          ex.documentos = []; ex.documentosCampos = null;
          for (let pg = 1; pg <= 10; pg++) {
            const x = await api('GET', 'api/Documentos', { PageNumber: pg, PageSize: 50 });
            if (!x.ok) { ex.documentosErro = x.status + ' ' + String(x.msg).slice(0, 200); break; }
            for (const d of (x.data || [])) {
              if (!ex.documentosCampos) ex.documentosCampos = Object.keys(d);
              const o = {}; for (const [k, v] of Object.entries(d)) if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) o[k] = v;
              if (d.Centro && d.Centro.Numero) o.CentroNumero = d.Centro.Numero;
              ex.documentos.push(o);
            }
            if (!x.paging || !x.paging.HasNextPage) break;
          }
        }
        ex.docsErro = info; ex.fornecedores = (forn.data || []).map(f => ({ Id: f.Id, Nome: f.Nome }));
        if (it.om) ex.omProcurada = { om: it.om, achada: todos.some(d => String(d.OrdemNumero || '').replace(/^0+/, '') === String(it.om)) };
        r.minutos = { docs: todos.length, apis: ex.scripts.apis.length, menu: ex.menu.length };
        continue;
      }
      // 1) OM -> documento: lista os documentos da PREVINE no mês e acha a ordem (o filtro de "pedido" do portal é o número do contrato, não a OM)
      const mes = it.data.slice(0, 7);
      if (!cacheDoc[mes]) {
        // o filtro de datas do portal é pela data de início da ordem; uma OM aberta meses antes não aparece no filtro do mês
        const fimMes = new Date(`${mes}-01T00:00:00-03:00`); fimMes.setMonth(fimMes.getMonth() + 1);
        const ini = new Date(fimMes.getTime() - (lote.janelaDias || 365) * 864e5), fim = new Date(fimMes.getTime() - 1000);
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
      // it.docId: documento já conhecido (lido pelo GET api/Documentos); usado quando a lista do mês não traz a OM
      const achados = it.docId ? [{ Id: it.docId, OrdemNumero: it.om }] : todos.filter(d => String(d.OrdemNumero || '').replace(/^0+/, '') === String(it.om).replace(/^0+/, ''));
      r.etapas.documentosNoMes = todos.length; r.etapas.daOM = achados.length;
      if (info) { r.erro = 'lista de documentos: ' + info.msg; continue; }
      if (MODO === 'mapear') {
        // só leitura: cada OM do período com as pessoas alocadas (vai só para o arquivo restrito)
        r.mapa = [];
        for (const d of todos) {
          if (lote.soDocs) { r.mapa.push({ Id: d.Id, Ordem: d.OrdemNumero, Pedido: d.PedidoNumero, CT: d.CentroTrabalho, Descricao: d.Descricao || d.OrdemDescricao, Status: d.Status, DataInicio: d.DataInicio || d.DataInicioOrdem }); continue; }
          const al = await api('GET', `api/documentos/${d.Id}/Contratos/${ymd(it.data)}/Alocacoes`);
          r.mapa.push({ Id: d.Id, Ordem: d.OrdemNumero, Pedido: d.PedidoNumero, CT: d.CentroTrabalho, Descricao: d.Descricao || d.OrdemDescricao, Status: d.Status,
            alocacoes: al.ok ? (al.data || []).map(a => ({ PN: a.Pessoa && a.Pessoa.PN, Nome: a.Pessoa && a.Pessoa.Nome, Status: a.Status })) : { erro: al.msg } });
        }
        r.minutos = { mapa: r.mapa.length };
        continue;
      }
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
      if (MODO === 'excluir') {
        const listarTudo = async () => { let all = []; for (let pg = 1; pg <= 20; pg++) { const x = await api('GET', `api/documentos/${docId}/RDSs`, { PageNumber: pg, PageSize: 500 }); if (!x.ok) throw new Error('lista de RDS: ' + x.msg); const rr = (x.data && x.data.RDSs) || []; all = all.concat(rr); if (rr.length < 500) break; } return all; };
        const pnDe = a => String(((a.Alocacao || {}).Pessoa || {}).PN || '');
        const ex = r.excluir = { conferencias: {} };
        const todas = await listarTudo();
        const row = todas.find(x => x.Id == it.linhaId);
        if (!row) { r.erro = 'linha não encontrada na OM'; continue; }
        ex.antes = { Id: row.Id, RDS: row.NumeroConsolidacao, RDSPai_Id: row.RDSPai_Id, Status: row.Status, Data: row.DataApontamento, TrabalhoTotal: row.TrabalhoTotal, ValorTotal: row.ValorTotal, EnviadoAprovacao: row.EnviadoAprovacao };
        const det = await api('GET', `api/documentos/${docId}/RDSs/${row.Id}`);
        const aps = det.ok ? (det.data.Apontamentos || []) : [];
        ex.apontamentos = aps.map(a => ({ PN: pnDe(a), HoraInicio: a.HoraInicio, HoraFim: a.HoraFim }));
        const c = ex.conferencias;
        c.data = String(row.DataApontamento).slice(0, 10) === it.data;
        if (it.semRds) {
          // linha gravada que nunca virou RDS (nem gerada nem enviada) e tem exatamente as pessoas da lista "pns"
          const quer = [...new Set((it.pns || []).map(String))].sort();
          const tem = [...new Set(aps.map(pnDe))].sort();
          c.semRds = row.RDSPai_Id == null && !row.NumeroConsolidacao && !row.EnviadoAprovacao;
          c.pessoasConferem = quer.length >= 1 && aps.length === (it.qtdApontamentos || aps.length) && JSON.stringify(quer) === JSON.stringify(tem);
          c.apontamentosConferem = !it.apontamentoIds || JSON.stringify(aps.map(a => a.Id).sort()) === JSON.stringify([...it.apontamentoIds].sort());
        } else {
        c.rds = row.NumeroConsolidacao === it.rds;
        // naoAprovado: também aceita RDS enviado e ainda não aprovado (status 20 ou 25), por decisão do usuário; aprovado/faturado nunca
        c.reprovado = row.Status == 60 || (it.naoAprovado === true && [20, 25].includes(Number(row.Status)));
        // pns (com ok do Gustavo, 18/12): linha reprovada com mais de uma pessoa; só apaga se as pessoas forem exatamente essas
        if (it.pns) { const quer = [...new Set(it.pns.map(String))].sort(), tem = [...new Set(aps.map(pnDe))].sort(); c.pessoasConferem = aps.length >= 1 && JSON.stringify(quer) === JSON.stringify(tem); }
        else c.soUmaPessoa = aps.length >= 1 && aps.every(a => pnDe(a) === String(it.pn));
        c.rdsSoComEssaLinha = row.RDSPai_Id == null || todas.filter(x => x.RDSPai_Id === row.RDSPai_Id).length === 1;
        }
        const falhou = Object.entries(c).filter(([, v]) => !v).map(([k]) => k);
        if (falhou.length) { r.erro = 'conferência falhou: ' + falhou.join(', '); continue; }
        if (it.conferir) { ex.etapa = 'conferido, nada apagado'; r.minutos = { conferido: 1 }; continue; }
        if (row.RDSPai_Id != null) {
          const rm = await api('DELETE', `api/RDSPais/${row.RDSPai_Id}`);
          ex.removerDoRDS = rm.ok ? 'ok' : { erro: rm.msg, status: rm.status };
          if (!rm.ok) { r.erro = 'remover do RDS falhou'; continue; }
          let dep; try { dep = (await listarTudo()).find(x => x.Id == row.Id); }
          catch (e) { ex.etapa = 'removido do RDS (a releitura falhou; conferir a linha)'; r.erro = 'releitura depois de remover do RDS falhou'; await registrarExclusao(it, ex); continue; }
          ex.depoisDeRemover = dep ? { RDSPai_Id: dep.RDSPai_Id, Status: dep.Status } : 'linha sumiu';
          if (dep && dep.RDSPai_Id != null) { r.erro = 'linha continua no RDS depois de remover'; continue; }
          if (!dep) { ex.etapa = 'removido (a linha já não aparece)'; r.minutos = { excluido: 1 }; await registrarExclusao(it, ex); continue; }
        }
        const del = await api('DELETE', `api/documentos/${docId}/RDSs/${row.Id}`);
        ex.excluirLinha = del.ok ? 'ok' : { erro: del.msg, status: del.status };
        if (!del.ok) { if (row.RDSPai_Id != null) { ex.etapa = 'removido do RDS (a linha ficou fora do RDS)'; await registrarExclusao(it, ex); } r.erro = 'excluir a linha falhou (ficou fora do RDS)'; continue; }
        let fim; try { fim = (await listarTudo()).find(x => x.Id == row.Id); }
        catch (e) { ex.etapa = 'excluído (o portal confirmou; a releitura falhou)'; r.minutos = { excluido: 1 }; await registrarExclusao(it, ex); continue; }
        ex.etapa = fim ? 'linha ainda aparece' : 'excluído';
        if (fim) r.erro = 'linha ainda aparece depois de excluir'; else { r.minutos = { excluido: 1 }; await registrarExclusao(it, ex); }
        continue;
      }
      if (MODO === 'extrair') {
        // só leitura: todas as linhas da OM entre "de" e "ate", com os horários de cada apontamento (vai só para o arquivo restrito)
        const de = it.de || '0000', ate = it.ate || '9999';
        r.linhas = []; r.paginacao = rl.paging || null;
        let todasRds = (r.rdsLista && r.rdsLista.RDSs) || [];
        for (let pg = 2; pg <= 20 && todasRds.length >= 500 * (pg - 1); pg++) {
          const mais = await api('GET', `api/documentos/${docId}/RDSs`, { PageNumber: pg, PageSize: 500 });
          const lst = mais.ok && mais.data && mais.data.RDSs || [];
          if (!lst.length) break; todasRds = todasRds.concat(lst);
        }
        { const vis = new Set(); todasRds = todasRds.filter(x => !x.Id || (vis.has(x.Id) ? false : (vis.add(x.Id), true))); }
        r.totalLinhasOM = todasRds.length;
        // detalhes lidos em grupos de 6 ao mesmo tempo (só GET); para antes do limite de tempo do job e marca como parcial
        const alvo = todasRds.filter(x => x.Id && String(x.DataApontamento).slice(0, 10) >= de && String(x.DataApontamento).slice(0, 10) <= ate && (!Array.isArray(lote.statusAlvo) || lote.statusAlvo.includes(Number(x.Status))));
        // lote.statusAlvo (só leitura): lê os detalhes só das linhas com esses status (ex. [20,25,60], as que ainda dá para alterar); r.statusContagem conta todas do período
        r.statusContagem = {}; for (const x of todasRds) { const dd = String(x.DataApontamento).slice(0, 10); if (dd >= de && dd <= ate) { const k = dd.slice(0, 7) + '|' + x.Status; r.statusContagem[k] = (r.statusContagem[k] || 0) + 1; } }
        const dets = new Map();
        for (let k = 0; k < alvo.length; k += 6) {
          if (Date.now() - INICIO > 75 * 60000) { r.parcial = { lidas: k, total: alvo.length }; break; }
          const grupo = alvo.slice(k, k + 6);
          const rs = await Promise.all(grupo.map(x => api('GET', `api/documentos/${docId}/RDSs/${x.Id}`)));
          grupo.forEach((x, n) => dets.set(x.Id, rs[n]));
        }
        for (const x of alvo.filter(x => dets.has(x.Id))) {
          const det = dets.get(x.Id);
          r.linhas.push({ Data: String(x.DataApontamento).slice(0, 10), RDS: x.NumeroConsolidacao, RDSPai_Id: x.RDSPai_Id, Linha_Id: x.Id, Status: x.Status, EnviadoAprovacao: x.EnviadoAprovacao, TrabalhoTotal: x.TrabalhoTotal, ValorTotal: x.ValorTotal, RDO_Id: x.RDO_Id, OficinaInterna: x.OficinaInterna, Valores: (x.TipoHoras || []).map(t => ({ Tipo: t.TipoHoraCodigo, Valor: t.ValorTotalHoras })),
            TipoHoras: (x.TipoHoras || []).map(t => ({ Tipo: t.TipoHoraCodigo, Minutos: t.QuantidadeTotalMinutos })),
            apontamentos: det.ok ? (det.data.Apontamentos || []).map(a => { const ps = (a.Alocacao && a.Alocacao.Pessoa) || {}; return { Id: a.Id, PN: ps.PN, Nome: ps.Nome, tiposIds: (a.ApontamentoTipoHoras || []).map(t => t.Id), HoraInicio: a.HoraInicio, HoraFim: a.HoraFim, HoraInicioIntervalo: a.HoraInicioIntervalo, HoraFimIntervalo: a.HoraFimIntervalo, Intervalo: a.Intervalo, Escala: a.Escala && a.Escala.CodigoEscala, TrabalhoTotal: a.TrabalhoTotal, RestricaoRonda: a.RestricaoRonda, MotivoRestricao_Id: a.MotivoRestricao_Id, TextoJustificativa: a.TextoJustificativa, tipos: (a.ApontamentoTipoHoras || []).map(t => ({ Tipo: t.TipoHoraCodigo, Minutos: t.QuantidadeMinutos })) }; }) : { erro: det.msg }, bruto: lote.bruto && det.ok ? det.data : undefined });
        }
        // só leitura: tenta ler os RDOs (boletins) em que as linhas foram consolidadas, para saber o status de cada um
        if (lote.rdos) {
          r.rdos = {};
          const ids = [...new Set(r.linhas.map(l => l.RDO_Id).filter(v => v != null))].slice(0, 40);
          for (const id of ids) {
            const tent = {};
            for (const u of [`api/RDOs/${id}`, `api/rdos/${id}`, `api/documentos/${docId}/RDOs/${id}`, `api/Rdo/${id}`]) {
              const g = await api('GET', u); tent[u] = g.ok ? g.data : { erro: String(g.msg || '').slice(0, 200), status: g.status };
              if (g.ok) break;
            }
            r.rdos[id] = tent;
          }
          const lr = await api('GET', `api/documentos/${docId}/RDOs`); r.rdosDoc = lr.ok ? lr.data : { erro: String(lr.msg || '').slice(0, 200), status: lr.status };
        }
        r.minutos = { linhas: r.linhas.length };
        continue;
      }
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
      if (!al && aloc.ok) r.alocacoesDaOM = (aloc.data || []).map(a => ({ PN: a.Pessoa && a.Pessoa.PN, Nome: a.Pessoa && a.Pessoa.Nome, Status: a.Status, Pessoa_Id: a.Pessoa_Id }));
      if (MODO === 'simular' && al && !lote.enxuto) {
        r.alocacaoCompleta = al;
        const ult = (r.rdsLista && r.rdsLista.RDSs || []).filter(x => x.Id).slice(-1)[0];
        if (ult) { const ex = await api('GET', `api/documentos/${docId}/RDSs/${ult.Id}`); r.rdsExemplo = ex.ok ? ex.data : { erro: ex.msg }; }
        // conferência: horários gravados nas linhas do mês do item (só leitura)
        r.conferenciaMes = [];
        for (const x of (r.rdsLista && r.rdsLista.RDSs || []).filter(x => x.Id && String(x.DataApontamento).slice(0, 7) === it.data.slice(0, 7))) {
          const det = await api('GET', `api/documentos/${docId}/RDSs/${x.Id}`);
          r.conferenciaMes.push({ Data: x.DataApontamento, RDS: x.NumeroConsolidacao, Status: x.Status, Enviado: x.EnviadoAprovacao, TipoHoras: x.TipoHoras,
            apontamentos: det.ok ? (det.data.Apontamentos || []).map(a => ({ Pessoa_Id: a.Pessoa_Id, HoraInicio: a.HoraInicio, HoraFim: a.HoraFim, HoraInicioIntervalo: a.HoraInicioIntervalo, HoraFimIntervalo: a.HoraFimIntervalo, Escala_Id: a.Escala_Id })) : det.msg });
        }
      }
      let pessoaId = al && al.Pessoa_Id; let pessoaAchada = null;
      if (!pessoaId) {
        const ps = await api('GET', `api/documentos/${docId}/Pessoas`, { Filters: [{ Field: 'PN', Operator: 'EQ', Value: String(it.pn) }] });
        const pp = ps.ok ? (ps.data || []).find(x => String(x.PN) === String(it.pn)) : null;
        r.pessoaBusca = ps.ok ? (ps.data || []).length : ps.msg; pessoaId = pp && pp.Id; pessoaAchada = pp || null;
        if (pp) r.pessoaAchada = pp;
        // sem achar pelo PN: lista as pessoas da OM cujo nome tem todas as palavras de "nome" do item (só leitura, vai para o arquivo restrito)
        if (!pp && it.nome) {
          const todas = await api('GET', `api/documentos/${docId}/Pessoas`, { PageNumber: 1, PageSize: 2000 });
          const nn = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
          const pal = nn(it.nome).split(/\s+/).filter(w => w.length > 2);
          r.pessoasParecidas = todas.ok ? (todas.data || []).filter(x => pal.every(w => nn(x.Nome).includes(w))).map(x => ({ Id: x.Id, PN: x.PN, Nome: x.Nome })).slice(0, 10) : { erro: todas.msg, total: null };
          r.pessoasNaOM = todas.ok ? (todas.data || []).length : null;
        }
      }
      if (!pessoaId) { r.erro = 'pessoa não encontrada para a OM'; continue; }
      r.pessoa_Id = pessoaId;
      const chk = await api('POST', `api/documentos/${docId}/Alocacoes/CheckPN`, { PN: String(it.pn) }); r.restricoesCadastro = chk.ok ? chk.data : chk.msg;
      // 4) escala
      const esc = await api('GET', `api/Escalas/Centro/${D.Centro_Id}/fornecedor/${D.Fornecedor_Id}`, { removerBloqueadoApontamentos: true });
      let e = esc.ok ? (esc.data || []).find(x => (x.CodigoEscala || '').trim().toUpperCase() === String(it.escala).trim().toUpperCase()) : null;
      // escala "auto" (lote montado pelo robô): a do último apontamento da pessoa nesta OM; sem nenhum, a escalaPadrao do item (se houver)
      if (!e && esc.ok && String(it.escala || '').toLowerCase() === 'auto') {
        const linhas = ((r.rdsLista && r.rdsLista.RDSs) || []).filter(x => x.Id && String(x.DataApontamento).slice(0, 10) < it.data).sort((a, b) => String(b.DataApontamento).localeCompare(String(a.DataApontamento))).slice(0, 25);
        for (const x of linhas) { const det = await api('GET', `api/documentos/${docId}/RDSs/${x.Id}`); const ap = det.ok ? (det.data.Apontamentos || []).find(a => a.Pessoa_Id == pessoaId && a.Escala_Id) : null;
          if (ap) { e = (esc.data || []).find(z => z.Id == ap.Escala_Id) || null; if (e) { r.escalaAuto = { de: String(x.DataApontamento).slice(0, 10), codigo: e.CodigoEscala }; break; } } }
        if (!e && it.escalaPadrao) { e = (esc.data || []).find(x => (x.CodigoEscala || '').trim().toUpperCase() === String(it.escalaPadrao).trim().toUpperCase()) || null; if (e) r.escalaAuto = { padrao: e.CodigoEscala }; }
      }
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
      // monta o pedido de gravação igual à tela "Apontar por centro de trabalho" (a que a Previne usa no navegador):
      // modelo do dia vindo do portal + horários e minutos calculados acima. Só Fabio/1 pessoa por pedido.
      const montarCentro = async () => {
        const ordem = docResumo.OrdemNumero || D.OrdemNumero;
        const tpl = await api('GET', `api/documentos/${ordem}/CentroTrabalho/${encodeURIComponent(D.CentroTrabalho)}/Apontamentos/${ymd(it.data)}/Novo`);
        if (!tpl.ok) return { erro: 'modelo do dia: ' + tpl.msg };
        const linhas = Array.isArray(tpl.data) ? tpl.data : [tpl.data];
        const ln = linhas.find(x => x && x.CentroTrabalho === D.CentroTrabalho && String(x.PedidoNumero) === String(D.PedidoNumero));
        if (!ln) return { erro: 'linha da OM não veio no modelo do dia', modelo: tpl.data };
        const pe = (ln.Apontamentos || []).find(x => x.Pessoa_Id == pessoaId) || {};
        const pessoa = pe.Pessoa || (al && al.Pessoa) || pessoaAchada || {};
        const ordemTipos = (th.ok ? th.data : []).map(x => x.TipoHoraCodigo || x.Codigo || x);
        const tipos = (calc.data.TiposHoras || []).filter(t => parseInt(t.QuantidadeMinutos) > 0)
          .sort((x, y) => ordemTipos.indexOf(x.TipoHoraCodigo) - ordemTipos.indexOf(y.TipoHoraCodigo))
          .map(t => ({ TipoHoraCodigo: t.TipoHoraCodigo, QuantidadeMinutos: parseInt(t.QuantidadeMinutos), ContratoPreco: t.ContratoPreco }));
        const corpo = { Apontamentos: [{ PedidoNumero: ln.PedidoNumero, CentroTrabalho: ln.CentroTrabalho, DataApontamento: new Date(`${it.data}T00:00:00-03:00`).toJSON(),
          TrabalhoFinalizado: !!(pol.ok && pol.data && pol.data.TrabalhoFinalizadoPadrao), Contrato: ln.Contrato,
          Apontamentos: [{ Pessoa_Id: pessoaId, PN: pessoa.PN || String(it.pn), Nome: pessoa.Nome, EspecialidadeDescricao: pe.EspecialidadeDescricao || (al && al.EspecialidadeDescricao) || (pessoaAchada && pessoaAchada.EspecialidadeDescricao),
            HoraInicio: hIni, HoraFim: hFim, HoraInicioIntervalo: loc(it.intIni), HoraFimIntervalo: loc(it.intFim), Intervalo: parseInt(calc.data.Intervalo || 0),
            MotivoRestricao_Id: pe.MotivoRestricao_Id || null, RestricaoRonda: null, ComCusto: true, Escala_Id: e.Id, Apontamento_Ids: [], TiposHoras: tipos }] }] };
        return { modelo: ln, pessoaModelo: pe, corpo };
      };
      if (MODO === 'capturar' && calc.ok) {
        r.centro = await montarCentro();
        console.log('captura:', r.centro.corpo ? 'pedido montado (não enviado)' : 'falhou');
      }
      // MODO=sondar: grava um horário largo de propósito para o portal recusar com a restrição de catraca e devolver
      // as marcações de entrada e saída (MarcacoesRonda). Nunca gera nem envia RDS. Se o portal aceitar a gravação, só avisa.
      if (MODO === 'sondar') {
        r.sondar = { etapa: 'conferência' };
        if (!calc.ok) { r.sondar.parou = 'cálculo falhou'; continue; }
        const listar = async () => { const x = await api('GET', `api/documentos/${docId}/RDSs`, { PageNumber: 1, PageSize: 500 }); if (!x.ok) throw new Error('lista de RDS: ' + x.msg); return (x.data && x.data.RDSs) || []; };
        const antes = await listar();
        // só barra se houver linha sem RDS nesse dia (a gravação se juntaria a ela); linhas que já têm RDS não se juntam
        const soltasDia = antes.filter(x => String(x.DataApontamento || '').slice(0, 10) === it.data && !x.RDSPai_Id && !x.NumeroConsolidacao);
        if (soltasDia.length) { r.sondar.parou = 'há linha sem RDS nesse dia na OM'; continue; }
        const mc = await montarCentro();
        if (!mc.corpo) { r.sondar.parou = 'não consegui montar o pedido'; continue; }
        const gv = await p.evaluate(params => new Promise(res => {
          const tk = (JSON.parse(localStorage.getItem('AuthToken') || '{}') || {}).access_token;
          $.ajax({ url: '/api/documentos/Apontamentos', method: 'POST', cache: false, crossDomain: true, data: params, headers: { Authorization: 'Bearer ' + tk, 'Idempotency-Key': crypto.randomUUID() },
            success: d => res({ ok: true, data: d }), error: x => res({ ok: false, status: x.status, json: x.responseJSON || null, msg: String(x.responseText || '').slice(0, 3000) }) });
        }), mc.corpo);
        r.sondar.resposta = gv;
        const depois = await listar();
        const ids0 = new Set(antes.map(x => x.Id));
        r.sondar.novos = depois.filter(x => !ids0.has(x.Id));
        r.sondar.etapa = r.sondar.novos.length ? 'ATENÇÃO: o portal gravou' : (gv.json && gv.json.ErrosRonda ? 'recusado com marcações' : 'recusado sem marcações');
        continue;
      }
      if (MODO === 'lancar') {
        r.lancar = { etapa: 'conferência' };
        const igual = (a, b) => JSON.stringify(Object.entries(a || {}).sort()) === JSON.stringify(Object.entries(b || {}).sort());
        if (!calc.ok) { r.lancar.parou = 'cálculo falhou'; continue; }
        if (!it.esperado || !igual(r.minutos, it.esperado)) { r.lancar.parou = 'minutos diferentes do esperado'; continue; }
        if (calc.data.RestricaoRonda && !it.justificativa) { r.lancar.parou = 'restrição no cálculo'; continue; }
        // justificativa (opcional): { motivoId, texto }. Só é usada se o portal recusar por falta de registro na catraca para este PN.
        let motivoJust = null;
        if (it.justificativa) {
          const ms = await api('GET', 'api/MotivoRestricoes');
          const lista = ms.ok ? (Array.isArray(ms.data) ? ms.data : []) : [];
          // motivoTexto (opcional): o motivo precisa ter exatamente essa descrição; sem ele, só vale motivo de catraca off-line
          const norm = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\s.]+/g, ' ').trim().toLowerCase();
          const casa = m => it.justificativa.motivoTexto ? norm(m.Descricao) === norm(it.justificativa.motivoTexto) : /CATRACA\s*OFF/i.test(String(m.Descricao || ''));
          motivoJust = lista.find(m => m.Id == it.justificativa.motivoId && casa(m));
          r.lancar.motivo = motivoJust ? { Id: motivoJust.Id, Descricao: motivoJust.Descricao } : { erro: ms.ok ? 'motivo não confere' : ms.msg, doId: (lista.find(m => m.Id == it.justificativa.motivoId) || {}).Descricao ?? null, parecidos: lista.filter(m => /libero|catraca|troca|horario|escala|gerenc|acordo|interjorn|descanso|jornada|intervalo|folga|convoc|emergenc/i.test(norm(m.Descricao))).map(m => ({ Id: m.Id, Descricao: m.Descricao })).slice(0, 80), total: lista.length, ...(it.justificativa.motivoTexto === 'LISTAR' ? { todos: lista.map(m => ({ Id: m.Id, Descricao: m.Descricao })) } : {}) };
          if (!motivoJust || !String(it.justificativa.texto || '').trim()) { r.lancar.parou = 'motivo da justificativa não confere'; continue; }
        }
        // semAlocacao (pedido do Gustavo 14/12): pessoa sem alocação na OM é apontada digitando a matrícula na linha da OM,
        // como na tela do portal. Só vale se o item pedir e se a pessoa não tiver alocação nenhuma (alocação reprovada/pendente continua barrando).
        if (!(al && al.Status == 50) && !(it.semAlocacao === true && !al && pessoaAchada)) { r.lancar.parou = 'alocação não aprovada'; continue; }
        if (pol.ok && pol.data.BloquearNovosApontamentos) { r.lancar.parou = 'OM bloqueada para apontar'; continue; }
        const listar = async () => { const x = await api('GET', `api/documentos/${docId}/RDSs`, { PageNumber: 1, PageSize: 500 }); if (!x.ok) throw new Error('lista de RDS: ' + x.msg); return (x.data && x.data.RDSs) || []; };
        const listarTudo = async () => { let all = []; for (let pg = 1; pg <= 20; pg++) { const x = await api('GET', `api/documentos/${docId}/RDSs`, { PageNumber: pg, PageSize: 500 }); if (!x.ok) throw new Error('lista de RDS: ' + x.msg); const rr = (x.data && x.data.RDSs) || []; all = all.concat(rr); if (rr.length < 500) break; } return all; };
        const antes = await listarTudo();
        const pessoaDe = a => (a.Pessoa_Id != null ? a.Pessoa_Id : (a.Alocacao || {}).Pessoa_Id);
        const soDaPessoa = async rowId => { const dn = await api('GET', `api/documentos/${docId}/RDSs/${rowId}`); const aps = dn.ok ? (dn.data.Apontamentos || []) : [];
          return { ok: aps.length >= 1 && aps.every(a => pessoaDe(a) == pessoaId), qtd: aps.length, pessoas: [...new Set(aps.map(pessoaDe))] }; };
        let novos;
        if (it.retomarId) {
          // retomar: o apontamento já foi gravado numa execução anterior e parou antes de gerar o RDS
          const row = (await listarTudo()).find(x => x.Id == it.retomarId);
          let sp = row ? await soDaPessoa(row.Id) : null;
          // retomarPns (com ok do Gustavo, 14/12): linha que o portal juntou com outra pessoa é gerada e enviada com as duas,
          // só se os PNs da linha forem exatamente os da lista, o total de minutos bater com retomarTotal e a linha estiver sem restrição (status 20)
          if (row && Array.isArray(it.retomarPns)) {
            const dn = await api('GET', `api/documentos/${docId}/RDSs/${row.Id}`); const aps = dn.ok ? (dn.data.Apontamentos || []) : [];
            const pns = aps.map(a => String(((a.Alocacao || {}).Pessoa || {}).PN || a.PN || '')).sort();
            const okPns = JSON.stringify(pns) === JSON.stringify(it.retomarPns.map(String).sort());
            sp = { ok: okPns && row.Status == 20 && row.TrabalhoTotal === it.retomarTotal && aps.every(a => !a.RestricaoRonda), pns, status: row.Status, total: row.TrabalhoTotal };
          }
          r.lancar.retomar = { achou: !!row, sp, rds: row && row.NumeroConsolidacao, enviado: row && row.EnviadoAprovacao };
          if (row && row.RDSPai_Id && it.retomarRds && row.NumeroConsolidacao === it.retomarRds && !row.EnviadoAprovacao && sp.ok && String(row.DataApontamento).slice(0, 10) === it.data) { novos = [row]; r.lancar.jaGerado = true; }
          else if (!row || row.RDSPai_Id || String(row.DataApontamento).slice(0, 10) !== it.data || !sp.ok || !Array.isArray(it.retomarPns) && row.TrabalhoTotal !== Object.values(it.esperado).reduce((a, b) => a + b, 0) && !it.esperado.ADN && !it.esperado['ADN*']) { r.lancar.parou = 'apontamento para retomar não confere'; continue; }
          else novos = [row];
        } else {
        const mesmoDia = antes.filter(x => String(x.DataApontamento || '').slice(0, 10) === it.data);
        // OM com várias pessoas: só barra se a MESMA pessoa já tiver apontamento nesse dia (lê o detalhe de cada linha do dia)
        const daPessoa = [];
        for (const x of mesmoDia) {
          const det = await api('GET', `api/documentos/${docId}/RDSs/${x.Id}`);
          if (!det.ok) { daPessoa.push({ Id: x.Id, erro: det.msg }); continue; }
          const meus = (det.data.Apontamentos || []).filter(a => pessoaDe(a) == pessoaId || String(((a.Alocacao || {}).Pessoa || {}).PN) === String(it.pn));
          if (meus.length) daPessoa.push({ Id: x.Id, RDS: x.NumeroConsolidacao, Status: x.Status, horas: meus.map(a => [a.HoraInicio, a.HoraFim]) });
        }
        // complementarRds (com ok do Gustavo, 18/12): a pessoa já tem esse RDS no dia; lança outro horário do mesmo dia num RDS novo,
        // só se o horário novo não se sobrepuser a nenhum apontamento desse RDS
        const tms = s => { s = String(s); if (s.length === 16) s += ':00'; return Date.parse(/(Z|[+-]\d\d:\d\d)$/.test(s) ? s : s + '-03:00'); };
        const comp = daPessoa.filter(x => it.complementarRds && x.RDS === it.complementarRds && (x.horas || []).every(([a, b]) => tms(it.fim) <= tms(a) || tms(it.ini) >= tms(b)));
        r.lancar.complementa = comp.map(x => x.RDS);
        for (const x of comp) daPessoa.splice(daPessoa.indexOf(x), 1);
        // ignorarReprovadoRds (com ok do Gustavo, 16/12): a linha REPROVADA (status 60) desse RDS fica como está e não barra o relançamento
        const ignorados = daPessoa.filter(x => Number(x.Status) === 60 && ((it.ignorarReprovadoRds && x.RDS === it.ignorarReprovadoRds) || (it.ignorarReprovadoId && Number(x.Id) === Number(it.ignorarReprovadoId))));
        r.lancar.reprovadoIgnorado = ignorados.map(x => x.Id);
        if (daPessoa.length > ignorados.length) { r.lancar.parou = 'já existe apontamento dessa pessoa nesse dia na OM'; r.lancar.mesmoDia = daPessoa; continue; }
        // linha do mesmo dia na OM ainda sem RDS (de outra pessoa): o portal junta a gravação nova nela; não grava
        const soltas = mesmoDia.filter(x => !x.RDSPai_Id && !x.NumeroConsolidacao);
        if (soltas.length) { r.lancar.parou = 'há linha sem RDS nesse dia na OM (a gravação se juntaria a ela)'; r.lancar.soltas = soltas.map(x => ({ Id: x.Id, Status: x.Status })); continue; }
        // 1) gravar como a tela "Apontar por centro de trabalho" (a gravação pela outra tela dá erro interno no portal)
        r.lancar.etapa = 'gravar';
        const mc = await montarCentro(); r.lancar.centro = mc;
        if (!mc.corpo) { r.lancar.parou = 'não consegui montar o pedido de gravação'; continue; }
        const ap = mc.corpo.Apontamentos;
        if (ap.length !== 1 || ap[0].Apontamentos.length !== 1 || ap[0].Apontamentos[0].Pessoa_Id != pessoaId || !igual(Object.fromEntries(ap[0].Apontamentos[0].TiposHoras.map(t => [t.TipoHoraCodigo, t.QuantidadeMinutos])), it.esperado)) { r.lancar.parou = 'pedido montado não confere (pessoa ou minutos)'; continue; }
        const gravarCorpo = corpo => p.evaluate(params => new Promise(res => {
          const tk = (JSON.parse(localStorage.getItem('AuthToken') || '{}') || {}).access_token;
          $.ajax({ url: '/api/documentos/Apontamentos', method: 'POST', cache: false, crossDomain: true, data: params, headers: { Authorization: 'Bearer ' + tk, 'Idempotency-Key': crypto.randomUUID() },
            success: d => res({ ok: true, data: d }), error: x => res({ ok: false, status: x.status, json: x.responseJSON || null, msg: String(x.responseText || '').slice(0, 3000) }) });
        }), corpo);
        let gv = await gravarCorpo(mc.corpo);
        r.lancar.gravar = gv;
        if (!gv.ok && motivoJust) {
          const er = (gv.json && Array.isArray(gv.json.ErrosRonda)) ? gv.json.ErrosRonda : [];
          r.lancar.errosRonda = er;
          const meu = er.filter(x => String(x.PN) === String(it.pn));
          const aceita = /n[ãa]o existe registro na catraca/i.test(String((meu[0] || {}).Mensagem || '')) || (it.justificativa.aceitarHorasInferiores && /horas da catraca inferior ao informado/i.test(String((meu[0] || {}).Mensagem || ''))) || (it.justificativa.aceitarDivergente && /divergente da catraca/i.test(String((meu[0] || {}).Mensagem || '')));
          if (er.length !== 1 || meu.length !== 1 || !aceita) { r.lancar.parou = 'portal recusou por outro motivo (não é falta de registro na catraca)'; continue; }
          const a0 = mc.corpo.Apontamentos[0].Apontamentos[0];
          Object.assign(a0, { RestricaoRonda: meu[0].Mensagem, MarcacoesRonda: meu[0].MarcacoesRonda, MotivoRestricao_Id: parseInt(motivoJust.Id), TextoJustificativa: String(it.justificativa.texto).trim() });
          r.lancar.etapa = 'gravar com justificativa';
          gv = await gravarCorpo(mc.corpo);
          r.lancar.gravarJustificado = gv;
        }
        if (!gv.ok) { r.lancar.parou = 'portal recusou a gravação'; continue; }
        const depois = await listarTudo();
        const ids0 = new Set(antes.map(x => x.Id));
        novos = depois.filter(x => !ids0.has(x.Id) && String(x.DataApontamento).slice(0, 10) === it.data); // só o dia deste item: outras execuções em paralelo podem gravar outros dias na mesma OM
        r.lancar.novo = novos;
        if (novos.length !== 1 || novos[0].RDSPai_Id || String(novos[0].DataApontamento).slice(0, 10) !== it.data) { r.lancar.parou = 'gravou, mas não achei o apontamento novo com segurança'; continue; }
        { const sp = await soDaPessoa(novos[0].Id); r.lancar.conferePessoa = sp;
          if (!sp.ok) { r.lancar.parou = 'gravou, mas o apontamento novo não é só dessa pessoa'; continue; } }
        }
        // 2) gerar RDS só desse apontamento
        let g;
        if (r.lancar.jaGerado) g = novos[0];
        else {
        r.lancar.etapa = 'gerar';
        // com várias execuções em paralelo o portal às vezes responde 400 ao gerar; antes de tentar de novo, confere se o RDS já saiu
        let gr = null; r.lancar.tentativasGerar = 0;
        for (let k = 0; k < 4; k++) {
          if (k) { await new Promise(z => setTimeout(z, 5000 + Math.random() * 10000)); const ja = (await listarTudo()).find(x => x.Id === novos[0].Id); if (ja && ja.RDSPai_Id) { g = ja; gr = { ok: true, data: [ja.NumeroConsolidacao] }; break; } }
          r.lancar.tentativasGerar = k + 1;
          gr = await api('POST', 'api/Documentos/GerarRDS', { Items: [{ DocumentoId: docId, ApontamentoIds: novos[0].ApontamentoIds }] });
          if (gr.ok || gr.status !== 400) break;
        }
        r.lancar.gerar = gr.ok ? gr.data : { status: gr.status, msg: gr.msg };
        if (!gr.ok) { r.lancar.parou = 'gravado, mas o portal recusou gerar o RDS'; continue; }
        for (let k = 0; k < 4 && !(g && g.RDSPai_Id); k++) { if (k) await new Promise(z => setTimeout(z, 3000)); g = (await listarTudo()).find(x => x.Id === novos[0].Id); }
        }
        r.lancar.gerado = g;
        if (!g || !g.RDSPai_Id) { r.lancar.parou = 'RDS gerado, mas sem número para enviar'; continue; }
        // 3) enviar para aprovação só esse RDS
        r.lancar.etapa = 'enviar';
        const en = await api('POST', 'api/RDSPais/EnviarParaAprovacao', { Ids: [g.RDSPai_Id] });
        r.lancar.enviar = en.ok ? 'ok' : { status: en.status, msg: en.msg };
        if (!en.ok) { r.lancar.parou = 'RDS gerado, mas o portal recusou o envio'; continue; }
        r.lancar.final = (await listarTudo()).find(x => x.Id === novos[0].Id);
        r.lancar.etapa = 'enviado';
        const det = await api('GET', `api/documentos/${docId}/RDSs/${novos[0].Id}`);
        r.lancar.conferencia = det.ok ? (det.data.Apontamentos || []).map(a => ({ HoraInicio: a.HoraInicio, HoraFim: a.HoraFim, HoraInicioIntervalo: a.HoraInicioIntervalo, HoraFimIntervalo: a.HoraFimIntervalo, Escala_Id: a.Escala_Id, tipos: a.ApontamentoTipoHoras })) : det.msg;
      }
    } catch (err) { r.erro = String(err.message || err).slice(0, 300); }
  }
} catch (e) { console.log('erro geral:', String(e.message || e).split('\n')[0].slice(0, 160)); }
finally {
  const n = resultado.itens.length, calc = resultado.itens.filter(x => x.minutos).length;
  console.log(`itens: ${n} · calculados: ${calc} · com problema: ${n - calc}`);
  // log público: só a etapa em que cada item parou (textos fixos, sem dados) e contagens
  resultado.itens.forEach((x, i) => console.log(`item ${i + 1}: ${x.minutos ? 'calculado' : (String(x.erro || 'sem cálculo').split(':')[0])} · docs no mês ${x.etapas.documentosNoMes ?? '-'} · da OM ${x.etapas.daOM ?? '-'}${x.parcial ? ' · PARCIAL ' + x.parcial.lidas + '/' + x.parcial.total : ''}${x.lancar ? ' · lançamento: ' + (x.lancar.parou ? 'parou (' + x.lancar.parou + ')' : x.lancar.etapa) : ''}${x.excluir ? ' · exclusão: ' + (x.excluir.etapa || 'parou') : ''}${x.sondar ? ' · sondagem: ' + (x.sondar.parou ? 'parou (' + x.sondar.parou + ')' : x.sondar.etapa) : ''}`));
  // lote.enxuto: grava só o essencial (minutos, restrição do cálculo, alocação e o que o lancar/sondar fez), para o resultado ficar pequeno
  if (lote.enxuto) for (const r of resultado.itens) {
    const c = r.calculo || {};
    r.calculo = c.erro ? c : { RestricaoRonda: c.RestricaoRonda, TrabalhoTotal: c.TrabalhoTotal, TiposHoras: (c.TiposHoras || []).filter(t => t.QuantidadeMinutos) };
    for (const k of ['rdsLista', 'alocacaoCompleta', 'rdsExemplo', 'conferenciaMes', 'alocacoesDaOM']) delete r[k];
    if (r.lancar && r.lancar.centro) delete r.lancar.centro;
  }
  const NOME_RES0 = /^[\w.-]+\.json$/.test(process.env.RESULTADO || '') ? process.env.RESULTADO : null;
  // Matriz RDO (pedido do Gustavo 19/12: "A matriz tem que ser atualizada a cada lançamento"): lançamento ou exclusão feito
  // fora da rodada diária grava um registro na pasta restrita; a Matriz lê esses registros logo depois (workflow rdo-matriz).
  if (!NOME_RES0 && ['lancar', 'excluir'].includes(MODO)) {
    try {
      const cfgP = JSON.parse((await lerRestrito('rdo-diario-pessoas.json')) || '{"pessoas":[]}');
      const nomeDe = (pn, nome) => nome || ((cfgP.pessoas || []).find(q => String(q.pn) === String(pn)) || {}).nome || '';
      const reg = { em: new Date().toISOString(), itens: [], excluidos: [] };
      for (const r of resultado.itens) {
        const it = r.entrada || {}; const f = r.lancar && r.lancar.final;
        if (f && f.NumeroConsolidacao) reg.itens.push({ pn: it.pn, nome: nomeDe(it.pn, it.nome), mat: MAT, om: it.om, data: it.data, rds: f.NumeroConsolidacao, status: f.Status, valor: f.ValorTotal, min: f.TrabalhoTotal,
          ini: String(it.ini || '').slice(11, 16), fim: String(it.fim || '').slice(11, 16), restricao: Number(f.Status) === 25, em: reg.em, manual: true });
        const ex = r.excluir; if (ex && ex.antes && !ex.registrado && /excluído|removido/.test(ex.etapa || '')) reg.excluidos.push({ pn: it.pn, nome: nomeDe(it.pn, it.nome), mat: MAT, om: it.om, data: it.data, rds: ex.antes.RDS,
          status: ex.antes.Status, valor: ex.antes.ValorTotal, min: ex.antes.TrabalhoTotal, restricao: Number(ex.antes.Status) === 25, em: reg.em });
      }
      if (reg.itens.length || reg.excluidos.length) { await salvarRestrito(`rdo-manual-${reg.em.replace(/[:.]/g, '-')}-${Math.random().toString(36).slice(2, 6)}.json`, JSON.stringify(reg)); console.log(`matriz: registro gravado (${reg.itens.length} lançado, ${reg.excluidos.length} excluído)`); }
    } catch (e) { console.log('matriz: falha ao gravar o registro:', String(e.message || e).split('\n')[0].slice(0, 120)); }
  }
  const STEM = String(process.env.LOTE || 'lote-rdo.json').replace(/\.json$/, '').replace(/[^\w.-]/g, '');
  const NOME_RES = NOME_RES0; // nome fixo (rotina automática)
  if (NOME_RES) { try { await salvarRestrito(NOME_RES, JSON.stringify(resultado, null, 1)); console.log('resultado gravado no arquivo restrito'); } catch (e) { console.log('falha ao gravar no Drive:', String(e.message || e).split('\n')[0].slice(0, 160)); } }
  else try { await salvarRestrito(`resultado-${MODO}-${MAT}-${/^\d+$/.test(INDICE) ? STEM + '-i' + INDICE + '-' : ''}${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}-${Math.random().toString(36).slice(2, 6)}.json`, JSON.stringify(resultado, null, 1)); console.log('resultado gravado no arquivo restrito'); }
  catch (e) { console.log('falha ao gravar no Drive:', String(e.message || e).split('\n')[0].slice(0, 160)); }
  await b.close();
}
process.exit(ok ? 0 : 1);
