// RHiD (SOMENTE LEITURA): lê a apuração de ponto (batidas por dia) das pessoas pedidas num lote restrito
// (lote-rhid-*.json na pasta "Robô RDO (restrito)": {"pessoas":[{"busca":"parte do nome","de":"AAAA-MM-DD","ate":"AAAA-MM-DD"}]}).
// O resultado com nomes e horários vai só para a pasta restrita; o log público mostra apenas contagens.
import { chromium } from 'playwright';
import { lerRestrito, salvarRestrito } from './rdo-comum.mjs';
const U = process.env.RHID_USUARIO, S = process.env.RHID_SENHA, LOTE = /^lote-rhid[\w.-]*\.json$/.test(process.env.LOTE || '') ? process.env.LOTE : 'lote-rhid.json';
const lote = JSON.parse((await lerRestrito(LOTE)) || '{"pessoas":[]}');
const b = await chromium.launch(); const ctx = await b.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' }); const p = await ctx.newPage();
let reqInfo = null, loginBody = null;
p.on('request', r => { const u = new URL(r.url()); if (/\/api\/auth\/login/.test(u.pathname) && r.method() === 'POST' && !loginBody) loginBody = r.postData(); if (/person\.svc\/a_status\/ativo/.test(u.pathname) && !reqInfo) reqInfo = { url: r.url(), headers: r.headers() }; });
const out = { gerado: new Date().toISOString(), lote: LOTE, pessoas: [] };
try {
  await p.goto('https://www.rhid.com.br/v2/#/login', { waitUntil: 'networkidle' });
  await p.locator('input[type="email"], input[type="text"]').first().fill(U); await p.locator('input[type="password"]').first().fill(S);
  await p.getByRole('button', { name: /entrar/i }).click(); await p.waitForTimeout(8000);
  await p.goto('https://www.rhid.com.br/v2/#/list/person', { waitUntil: 'networkidle' }); await p.waitForTimeout(4000);
  let pessoas = [];
  if (reqInfo) { const u = new URL(reqInfo.url); u.searchParams.set('start', '0'); u.searchParams.set('length', '5000'); const h = { ...reqInfo.headers }; delete h['content-length']; try { pessoas = JSON.parse(await (await ctx.request.get(u.toString(), { headers: h })).text()).data || []; } catch {} }
  let dom = null; try { dom = JSON.parse(loginBody).domain; } catch {}
  const lr = await ctx.request.post('https://www.rhid.com.br/v2/api.svc/login', { data: { email: U, password: S, domain: dom, system: 'rhid' } }); const tok = (await lr.json()).accessToken;
  console.log('pessoas no RHiD:', pessoas.length, '| token:', !!tok);
  const ap = async (id, de, ate) => { for (let t = 0; t < 3; t++) { const r = await ctx.request.get(`https://www.rhid.com.br/v2/api.svc/apuracao_ponto?dataIni=${de}&dataFinal=${ate}&idPerson=${id}`, { headers: { Authorization: 'Bearer ' + tok } }); if (r.status() === 200) { let j = JSON.parse(await r.text()); if (typeof j === 'string') j = JSON.parse(j); return j.data || j; } await new Promise(z => setTimeout(z, 800)); } return null; };
  const hhmm = v => v == null ? '' : String(v).padStart(4, '0').replace(/(\d\d)(\d\d)$/, '$1:$2');
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  for (const q of lote.pessoas || []) {
    const pal = norm(q.busca).split(/\s+/).filter(Boolean);
    const achados = pessoas.filter(x => q.palavras ? pal.every(w => norm(x.name).split(/\s+/).includes(w)) : norm(x.name).includes(norm(q.busca)));
    const reg = { busca: q.busca, achados: achados.map(x => ({ id: x.id, nome: x.name, matricula: x.registration || x.codigo || '' })) };
    if (achados.length === 1) {
      const dias = await ap(achados[0].id, q.de, q.ate);
      reg.dias = (dias || []).map(d => { const t = (d.listAfdtManutencao || []); return { data: String(d.date).slice(0, 10), jornada: (d.strHorarioContratualSimples || '').replace(/\r?\n/g, ' / '),
        batidas: t.map(x => ({ hora: hhmm(x.hora), tipo: x._typeEntradaSaida, oculto: !!x.oculto, origem: x.origem || x.tipoRegistro || x.idDevice || null, data: x.data || x.date || null, motivo: x.motivo || x.justificativa || x.descricaoMotivo || x.strMotivo || null })),
        extras: Object.fromEntries(Object.entries(d).filter(([k, v]) => /abon|folga|falta|atest|ocorr|justif|feriad|dsr|compens|troca|afast|motivo|tipoDia|observ|interj|descanso|situac|evento|banco/i.test(k) && v != null && v !== '' && v !== 0 && v !== false && (typeof v !== 'object' || JSON.stringify(v).length < 600))),
        prev: d.horasUteis || 0, trab: d.totalHorasTrabalhadas || 0, extra: d.horasExtrasCalculadas || 0, noturno: d.horasNoturnas || d.adicionalNoturno || null, chaves: Object.keys(d).slice(0, 80) }; });
    }
    out.pessoas.push(reg);
    console.log('busca: achados', achados.length, '| dias', (reg.dias || []).length);
  }
} catch (e) { out.erro = String(e.message || e).slice(0, 300); console.log('erro geral:', String(e.message || e).split('\n')[0].slice(0, 160)); }
finally {
  await salvarRestrito(`resultado-rhid-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}-${Math.random().toString(36).slice(2, 6)}.json`, JSON.stringify(out, null, 1));
  console.log('resultado gravado no arquivo restrito'); await b.close();
}
