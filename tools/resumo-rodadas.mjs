// PREVINE · Resumo do dia dos robôs, num arquivo de texto só, na pasta "Robô RDO (restrito)" do Drive: "Resumo das rodadas dos robôs.txt".
// Serve para a conferência diária, que não precisa abrir o GitHub. Roda no fim do atualizar.yml e refaz o dia inteiro a cada vez.
// Só contagens e horários de rodada. Do relatório do robô do RHiD, só olha se houve erro; nada dele aparece aqui nem no log.
import { pathToFileURL } from 'node:url';

export const NOME = 'Resumo das rodadas dos robôs.txt';
const PASTA = '14rHXIs5VzD4f_a9FQffrchlvucNs0Maj', H = 36e5, DIAS = 14;
/* min: mínimo de rodadas no dia fechado; buraco: maior intervalo aceito, em minutos (o relógio do GitHub atrasa, então não é de hora em hora exata); dia0: conta desde a meia-noite, porque pode rodar antes das 6h */
export const APP = [
  { w: 'atualizar.yml', n: 'Relógio do app', min: 12, buraco: 180 },
  { w: 'fin-rotina.yml', n: 'Contas a pagar', min: 10, buraco: 180 },
  { w: 'roleta-drive.yml', n: 'Roleta', min: 10, buraco: 180 },
  { w: 'medicao-drive.yml', n: 'Medição', min: 10, buraco: 180 },
  { w: 'push.yml', n: 'Avisos no celular', min: 10, buraco: 180 },
  { w: 'bm-drive.yml', n: 'Boletins', min: 2 },
  { w: 'cache.yml', n: 'Foto do dia', min: 1, dia0: 1 },
  { w: 'caepi.yml', n: 'Validade dos CAs', min: 1, dia0: 1 }
];
export const RHID = { n: 'Robô do RHiD', min: 10, buraco: 180 };
const br = t => new Date(t - 3 * H).toISOString(), hm = t => br(t).slice(11, 16);
/* entre 0h e 6h ainda fecha o dia anterior */
export const diaDe = agora => br(agora - 6 * H).slice(0, 10);

/* R: [{ t, r: 'ok' | 'falhou' | 'cancelada' | 'andando' }] → linha do robô e se está tudo certo */
export function avalia(c, R, dia, agora) {
  const seis = Date.parse(dia + 'T09:00:00Z'), fim = seis + 17 * H, ini = c.dia0 ? seis - 6 * H : seis, ate = Math.min(agora, fim), fechado = agora >= fim;
  R = R.filter(x => x.t >= ini && x.t < fim).sort((a, b) => a.t - b.t);
  const ok = R.filter(x => x.r === 'ok'), falhas = R.filter(x => x.r === 'falhou'), canc = R.filter(x => x.r === 'cancelada').length, prob = [];
  let maior = 0, de = ini, onde = ''; for (const t of [...ok.map(x => x.t), ate]) { if (t - de > maior) { maior = t - de; onde = `das ${hm(de)} às ${hm(t)}`; } de = t; }
  const mm = Math.round(maior / 6e4);
  if (falhas.length) prob.push(`${falhas.length} com falha (${falhas.map(x => hm(x.t)).join(', ')})`);
  if (c.buraco && mm > c.buraco) prob.push(`${mm} min sem rodada certa, ${onde}`);
  if (fechado && ok.length < c.min) prob.push(`só ${ok.length} no dia, o mínimo é ${c.min}`);
  return { ok: !prob.length, prob, txt: `- ${c.n}: ${ok.length} certas, ${falhas.length} com falha${canc ? `, ${canc} cancelada${canc > 1 ? 's' : ''} (sem efeito)` : ''}${c.buraco ? `; maior intervalo ${mm} min` : ''}${prob.length ? ' | ATENÇÃO: ' + prob.join('; ') : ''}\n  Horários: ${ok.map(x => hm(x.t)).join(' ') || 'nenhum'}` };
}
export function secao(dia, L, agora, semLer = []) {
  const fechado = agora >= Date.parse(dia + 'T09:00:00Z') + 17 * H, ruim = L.filter(x => !x.ok).length + semLer.length;
  return `## ${dia} (${fechado ? 'dia fechado' : 'dia em andamento'})\nLido em ${br(agora).slice(0, 10)} às ${hm(agora)}\nSituação: ${ruim ? 'ATENÇÃO, ' + ruim + ' com problema' : 'TUDO CERTO'}\n${L.map(x => x.txt).join('\n')}${semLer.length ? '\n- Não consegui ler: ' + semLer.join(', ') : ''}\n`;
}
export function juntar(velho, dia, nova) {
  const S = Object.fromEntries(String(velho || '').split(/^(?=## \d{4}-\d{2}-\d{2})/m).filter(x => x.startsWith('## ')).map(x => [x.slice(3, 13), x.trimEnd() + '\n'])); S[dia] = nova;
  return `RESUMO DAS RODADAS DOS ROBÔS (horário de Brasília, das 6h às 22h59)\nGravado sozinho a cada rodada do app. Se "Lido em" do dia mais novo estiver parado há mais de 3 horas durante o dia, o relógio do app parou.\n\n` + Object.keys(S).sort().reverse().slice(0, DIAS).map(k => S[k]).join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const agora = Date.now(), dia = diaDe(agora), sa = JSON.parse(process.env.FIREBASE_SA || '{}');
  if (!sa.client_email) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
  const { google } = await import('googleapis');
  const d = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) }), A = { supportsAllDrives: true };
  const lista = async q => { const out = []; let pageToken; do { const r = await d.files.list({ q: `'${PASTA}' in parents and trashed = false and ${q}`, fields: 'nextPageToken, files(id, name, createdTime)', pageSize: 200, pageToken, includeItemsFromAllDrives: true, ...A }); out.push(...(r.data.files || [])); pageToken = r.data.nextPageToken; } while (pageToken); return out; };
  const ini = dia + 'T09:00:00Z', fim = new Date(Date.parse(ini) + 17 * H).toISOString().slice(0, 19) + 'Z', L = [], semLer = [];
  try { /* cada rodada do robô do RHiD deixa um relatório nesta pasta */
    const F = (await lista(`name contains 'rhid-documentos-leitura-' and createdTime >= '${ini}' and createdTime < '${fim}'`)).filter(f => f.name.endsWith('.json')), R = [];
    for (const f of F) { const x = (await d.files.get({ fileId: f.id, alt: 'media', ...A }, { responseType: 'json' })).data || {}; if (x.modo !== 'gravar') continue;
      R.push({ t: Date.parse(x.gerado || f.createdTime), r: (x.erros || []).length ? 'falhou' : 'ok' }); }
    L.push(avalia(RHID, R, dia, agora));
  } catch (e) { semLer.push(RHID.n); }
  for (const c of APP) try {
    const R = []; for (let p = 1; p < 6; p++) { const q = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/actions/workflows/${c.w}/runs?branch=main&created=${c.dia0 ? dia + 'T03:00:00Z' : ini}..${fim}&per_page=100&page=${p}`, { headers: { Authorization: 'Bearer ' + process.env.GH_TOKEN, Accept: 'application/vnd.github+json' } });
      if (!q.ok) throw new Error('api ' + q.status); const w = (await q.json()).workflow_runs || [];
      /* a rodada que está escrevendo este resumo conta como certa: se ela falhar, a próxima corrige */
      for (const x of w) R.push({ t: Date.parse(x.created_at), r: String(x.id) === process.env.GITHUB_RUN_ID ? 'ok' : x.status !== 'completed' ? 'andando' : x.conclusion === 'success' ? 'ok' : ['cancelled', 'skipped'].includes(x.conclusion) ? 'cancelada' : 'falhou' }); if (w.length < 100) break; }
    L.push(avalia(c, R, dia, agora));
  } catch (e) { semLer.push(c.n); }
  const f = (await lista(`name = '${NOME}'`))[0], velho = f ? String((await d.files.get({ fileId: f.id, alt: 'media', ...A }, { responseType: 'text' })).data) : '';
  const body = juntar(velho, dia, secao(dia, L, agora, semLer)), media = { mimeType: 'text/plain', body };
  if (f) await d.files.update({ fileId: f.id, media, ...A }); else await d.files.create({ requestBody: { name: NOME, parents: [PASTA], mimeType: 'text/plain' }, media, fields: 'id', ...A });
  console.log(`[resumo] ${dia} · ${L.length} robôs · ${L.filter(x => !x.ok).length} com atenção · ${semLer.length} sem leitura`);
}
