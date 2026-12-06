// RHiD (somente leitura): lê a especificação Swagger e mostra as operações de cadastro de funcionário/pessoa e os campos. Sem dados de pessoas.
import { chromium } from 'playwright';
const U = process.env.RHID_USUARIO, S = process.env.RHID_SENHA;
const b = await chromium.launch(); const ctx = await b.newContext({ locale: 'pt-BR' }); const p = await ctx.newPage();
await p.goto('https://www.rhid.com.br/v2/#/login', { waitUntil: 'networkidle' });
await p.locator('input[type="email"], input[type="text"]').first().fill(U); await p.locator('input[type="password"]').first().fill(S);
await p.getByRole('button', { name: /entrar/i }).click(); await p.waitForTimeout(8000);
const r = await ctx.request.get('https://www.rhid.com.br/v2/swagger.svc/swagger.json'); const j = JSON.parse(await r.text());
const P = Object.entries(j.paths || {}); console.log('versão:', j.swagger || j.openapi, '| base:', j.basePath || (j.servers || [])[0]?.url, '| operações:', P.length, '| segurança:', Object.keys(j.securityDefinitions || (j.components || {}).securitySchemes || {}).join(','));
const grupos = {}; P.forEach(([k, v]) => Object.entries(v).forEach(([m, o]) => { const t = (o.tags || ['sem-tag'])[0]; (grupos[t] = grupos[t] || []).push(m.toUpperCase() + ' ' + k); })); Object.entries(grupos).forEach(([t, l]) => console.log('grupo', t, ':', l.length, 'ops'));
const rel = /person|funcion|employee|pessoa|user|usuario/i; console.log('\nOPERAÇÕES DE PESSOA/FUNCIONÁRIO:'); P.filter(([k]) => rel.test(k)).forEach(([k, v]) => Object.entries(v).forEach(([m, o]) => console.log(' ', m.toUpperCase(), k, '|', (o.summary || o.description || '').slice(0, 70))));
const defs = j.definitions || (j.components || {}).schemas || {}; const nome = Object.keys(defs).find(n => /^person$|^pessoa$|^employee$|^PersonDTO$|^Person/i.test(n)); console.log('\nmodelo:', nome);
if (nome) { const pr = defs[nome].properties || {}; console.log('campos:', Object.entries(pr).map(([a, v]) => a + ':' + (v.type || v.$ref?.split('/').pop() || '?')).join(', ').slice(0, 2500)); console.log('obrigatórios:', (defs[nome].required || []).join(',')); }
console.log('\nOPERAÇÕES DE ESCRITA (POST/PUT) por grupo, resumo:'); Object.entries(grupos).forEach(([t, l]) => { const w = l.filter(x => /^(POST|PUT|PATCH|DELETE)/.test(x)); if (w.length) console.log(' ', t, ':', w.slice(0, 8).join(' ; ').slice(0, 400)); });
await b.close();
