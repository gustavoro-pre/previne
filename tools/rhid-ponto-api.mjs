// RHiD (SOMENTE LEITURA): lê a apuração do ponto pela API pública. 1) detalha uma pessoa (PID_RHID); 2) varre todos e acha HE indevida (atraso compensado pela saída mais tarde). Log sem nomes; detalhe com nomes vai para JSON restrito no Drive compartilhado.
import admin from 'firebase-admin'; import { google } from 'googleapis'; import { Readable } from 'stream'; import { chromium } from 'playwright';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
const U = process.env.RHID_USUARIO, S = process.env.RHID_SENHA, PID = process.env.PID_RHID || '33', DE = process.env.DE || '2026-11-01', ATE = process.env.ATE || new Date().toISOString().slice(0, 10);
const b = await chromium.launch(); const ctx = await b.newContext({ locale: 'pt-BR' }); const p = await ctx.newPage(); let reqInfo = null, loginBody = null;
p.on('request', r => { const u = new URL(r.url()); if (/\/api\/auth\/login/.test(u.pathname) && r.method() === 'POST' && !loginBody) loginBody = r.postData(); if (/person\.svc\/a_status\/ativo/.test(u.pathname) && !reqInfo) reqInfo = { url: r.url(), headers: r.headers() }; });
await p.goto('https://www.rhid.com.br/v2/#/login', { waitUntil: 'networkidle' });
await p.locator('input[type="email"], input[type="text"]').first().fill(U); await p.locator('input[type="password"]').first().fill(S);
await p.getByRole('button', { name: /entrar/i }).click(); await p.waitForTimeout(8000);
await p.goto('https://www.rhid.com.br/v2/#/list/person', { waitUntil: 'networkidle' }); await p.waitForTimeout(4000);
let pessoas = []; if (reqInfo) { const u = new URL(reqInfo.url); u.searchParams.set('start', '0'); u.searchParams.set('length', '5000'); const h = { ...reqInfo.headers }; delete h['content-length']; try { pessoas = JSON.parse(await (await ctx.request.get(u.toString(), { headers: h })).text()).data || []; } catch {} }
let dom = null; try { dom = JSON.parse(loginBody).domain; } catch {}
const lr = await ctx.request.post('https://www.rhid.com.br/v2/api.svc/login', { data: { email: U, password: S, domain: dom, system: 'rhid' } }); const tok = (await lr.json()).accessToken; console.log('pessoas:', pessoas.length, '| token:', !!tok);
const ap = async id => { for (let t = 0; t < 3; t++) { const r = await ctx.request.get(`https://www.rhid.com.br/v2/api.svc/apuracao_ponto?dataIni=${DE}&dataFinal=${ATE}&idPerson=${id}`, { headers: { Authorization: 'Bearer ' + tok } }); if (r.status() === 200) { let j = JSON.parse(await r.text()); if (typeof j === 'string') j = JSON.parse(j); return j.data || j; } await new Promise(z => setTimeout(z, 800)); } return null; };
const hm = n => n == null ? '' : String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
const hhmm = v => v == null ? '' : String(v).padStart(4, '0').replace(/(\d\d)(\d\d)$/, '$1:$2');
const analisa = d => { const t = (d.listAfdtManutencao || []).filter(x => !x.oculto); const ent = t.filter(x => x._typeEntradaSaida === 'E').map(x => x.hora), sai = t.filter(x => x._typeEntradaSaida === 'S').map(x => x.hora); const prev = d.horasUteis || 0, trab = d.totalHorasTrabalhadas || 0, extra = d.horasExtrasCalculadas || 0; const devido = Math.max(0, trab - prev); const indevido = prev > 0 ? Math.max(0, extra - devido) : 0; return { data: String(d.date).slice(0, 10), jornada: (d.strHorarioContratualSimples || '').replace(/\r?\n/g, ' / '), ent: hhmm(ent[0]), sai: hhmm(sai[sai.length - 1]), prev, trab, extra, atraso: d.atrasoEntrada || 0, faltaAtraso: d.horasFaltaAtraso || 0, saidaAnt: d.saidaAntecipada || 0, indevido, shift: d.idShift, motivo: ((t[0] || {}).afdtLogs || []).map(l => l.detalheDiferencaConsiderada).filter(Boolean).join('; ').slice(0, 140) }; };
// 1) pessoa pedida
const um = await ap(PID); if (um) { console.log('=== pessoa', PID, '| período', DE, 'a', ATE, '| dias:', um.length); um.map(analisa).filter(x => x.prev > 0 || x.extra > 0).forEach(x => console.log(`DIA ${x.data} jornada[${x.jornada}] prev=${hm(x.prev)} ent=${x.ent} sai=${x.sai} trab=${hm(x.trab)} extraRHiD=${hm(x.extra)} atrasoEnt=${hm(x.atraso)} faltaAtraso=${hm(x.faltaAtraso)} INDEVIDO=${hm(x.indevido)} horário=${x.shift} | ${x.motivo}`)); }
// 2) varredura
if (process.env.SO_PESSOA === '1') { await b.close(); process.exit(0); }
const geral = []; let falhou = 0;
for (const pe of pessoas) { const r = await ap(pe.id); if (!r) { falhou++; continue; } const dias = r.map(analisa).filter(x => x.indevido >= 10); if (dias.length) geral.push({ id: pe.id, nome: pe.name, matricula: pe.registration || pe.codigo || '', dias }); }
const totMin = geral.reduce((s, g) => s + g.dias.reduce((a, d) => a + d.indevido, 0), 0), totDias = geral.reduce((s, g) => s + g.dias.length, 0);
console.log(`VARREDURA ${DE} a ${ATE}: pessoas lidas ${pessoas.length - falhou}/${pessoas.length} | com HE indevida (≥10 min/dia): ${geral.length} | dias: ${totDias} | horas indevidas: ${(totMin / 60).toFixed(1)}`);
const porShift = {}; geral.forEach(g => g.dias.forEach(d => { porShift[d.shift] = (porShift[d.shift] || 0) + 1; })); console.log('dias indevidos por id do horário:', JSON.stringify(Object.entries(porShift).sort((a, c) => c[1] - a[1]).slice(0, 15)));
console.log('top 10 (id, dias, horas):', geral.map(g => [g.id, g.dias.length, +(g.dias.reduce((a, d) => a + d.indevido, 0) / 60).toFixed(1)]).sort((a, c) => c[2] - a[2]).slice(0, 10).map(x => x.join('/')).join(' ; '));
const nome = 'RHiD - hora extra indevida por atraso (restrito).json'; const pasta = '0ACuRCZbhwVvDUk9PVA';
const ex = (await drive.files.list({ q: `name='${nome}' and '${pasta}' in parents and trashed=false`, fields: 'files(id)', supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'allDrives' })).data.files;
const media = { mimeType: 'application/json', body: Readable.from([JSON.stringify({ gerado: new Date().toISOString(), periodo: [DE, ATE], criterio: 'extra RHiD - max(0, trabalhado - jornada prevista) >= 10 min', pessoas: geral }, null, 1)]) };
if (ex.length) await drive.files.update({ fileId: ex[0].id, media, supportsAllDrives: true }); else await drive.files.create({ requestBody: { name: nome, parents: [pasta] }, media, supportsAllDrives: true });
console.log('detalhe gravado no Drive (restrito).'); await b.close();
