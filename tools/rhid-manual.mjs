// RHiD (somente leitura): baixa o Manual em PDF (texto) e a especificação Swagger para leitura interna (artefato temporário, não vai para o repositório).
import { chromium } from 'playwright'; import fs from 'fs'; import { execSync } from 'child_process';
const U = process.env.RHID_USUARIO, S = process.env.RHID_SENHA; fs.mkdirSync('/tmp/saida', { recursive: true });
const b = await chromium.launch(); const ctx = await b.newContext({ locale: 'pt-BR' }); const p = await ctx.newPage();
await p.goto('https://www.rhid.com.br/v2/#/login', { waitUntil: 'networkidle' });
await p.locator('input[type="email"], input[type="text"]').first().fill(U); await p.locator('input[type="password"]').first().fill(S);
await p.getByRole('button', { name: /entrar/i }).click(); await p.waitForTimeout(8000);
const m = await ctx.request.get('https://www.rhid.com.br/v2/manual/Manual_RHiD.pdf'); console.log('manual', m.status());
if (m.ok()) { fs.writeFileSync('/tmp/saida/manual.pdf', await m.body()); execSync('pdftotext -layout /tmp/saida/manual.pdf /tmp/saida/manual.txt'); console.log('manual.txt', fs.statSync('/tmp/saida/manual.txt').size, 'bytes'); }
for (const u of ['https://www.rhid.com.br/v2/swagger.svc/swagger.json', 'https://www.rhid.com.br/v2/swagger.svc/v1/swagger.json']) { const r = await ctx.request.get(u); console.log('swagger', u.split('/').pop(), r.status()); if (r.ok()) { const t = await r.text(); fs.writeFileSync('/tmp/saida/swagger.json', t); console.log('swagger bytes', t.length); break; } }
await b.close();
