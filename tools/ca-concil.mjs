// Conta Azul › conciliação bancária da conta C6 (pedido do Gustavo 16/12).
// MODO=olhar (esta versão): entra pela tela, abre o extrato/conciliação, registra os endereços que a tela chama e a forma das respostas
// (só nomes de campos e contagens: repositório público). As respostas completas ficam em config_priv/concil_c6_explora (só a conta de serviço lê).
// Nada é conciliado nesta versão.
import admin from 'firebase-admin'; import { caEntrar } from './ca-login.mjs';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore();
const molde = u => { try { const x = new URL(u); return x.hostname.replace('.contaazul.com', '') + x.pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id').replace(/\d{6,}/g, ':n') + (x.search ? '?' + [...x.searchParams.keys()].join('&') : ''); } catch { return '?'; } };
const tipo = v => Array.isArray(v) ? `lista[${v.length}]` : v === null ? 'nulo' : typeof v;
const forma = (o, d = 0) => !o || typeof o !== 'object' ? tipo(o) : Array.isArray(o) ? `lista[${o.length}]` + (o[0] && d < 2 ? '<' + forma(o[0], d + 1) + '>' : '') : '{' + Object.entries(o).slice(0, 40).map(([k, v]) => `${k}:${v && typeof v === 'object' && d < 2 ? forma(v, d + 1) : tipo(v)}`).join(', ') + '}';

const ca = await caEntrar();
const vistos = new Map(), guarda = {};
ca.p.on('response', async r => {
  const u = r.url(); if (!/services\.contaazul\.com/.test(u) || /\.(js|css|svg|png|woff2?)(\?|$)/.test(u)) return;
  const k = r.request().method() + ' ' + molde(u); let j = null; try { j = await r.json(); } catch {}
  vistos.set(k, (r.status()) + ' ' + (j ? forma(j).slice(0, 700) : '-'));
  if (j && /concil|extrato|statement|bank|transac|reconcil|movement/i.test(u)) guarda[k.replace(/[./#$[\]]/g, '_').slice(0, 140)] = JSON.stringify(j).slice(0, 900000);
});
await ca.p.waitForTimeout(3000);
const perm = await ca.api('GET', 'https://services.contaazul.com/app/me/permissions'); console.log('permissões do usuário do robô:', JSON.stringify(perm.j));
const das = await ca.api('GET', 'https://services.contaazul.com/contaazul-bff/dashboard/v1/financial-accounts');
for (const a of das.j?.dashboardBankAccounts || []) console.log('conta:', a.bankAccount?.name || a.bankAccount?.description || '?', '| banco:', a.bankAccount?.bank?.name || a.bankAccount?.bankName || '?', '| conciliações pendentes:', a.numberOfPendingConciliations, '| extrato automático:', a.automaticBankFeedEnabled, '| campos:', Object.keys(a.bankAccount || {}).join(','));
await ca.p.goto('https://pro.contaazul.com/#/ca/dashboard', { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {}); await ca.p.waitForTimeout(8000);
const lk = await ca.p.evaluate(() => [...document.querySelectorAll('a, button')].map(a => ((a.getAttribute('href') || '') + ' | ' + (a.textContent || '').trim().slice(0, 50))).filter(s => /concil|extrato|financ/i.test(s)));
console.log('links do painel com concil/extrato/financ:'); for (const m of [...new Set(lk)].slice(0, 30)) console.log('  ', m.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id').replace(/\d{6,}/g, ':n'));
const menu = await ca.p.evaluate(() => [...document.querySelectorAll('a[href*="#/"]')].map(a => (a.getAttribute('href') || '') + ' | ' + (a.textContent || '').trim().slice(0, 40)).filter(s => /financ|extrato|concil|banc|conta/i.test(s)));
console.log('links do menu (financeiro):'); for (const m of [...new Set(menu)].slice(0, 40)) console.log('  ', m.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id'));
for (const h of ['#/ca/financeiro/extrato', '#/ca/financeiro/conciliacao', '#/ca/financeiro/conciliacao-bancaria', '#/ca/financeiro/contas-financeiras']) {
  await ca.p.evaluate(u => { location.href = 'https://pro.contaazul.com/' + u; }, h); await ca.p.waitForLoadState('networkidle').catch(() => {}); await ca.p.waitForTimeout(9000);
  const txt = await ca.p.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 2000));
  console.log('\n==', h, '| ficou em:', (await ca.p.evaluate(() => location.hash)).replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id'), '| palavras da tela:', (txt.match(/[A-Za-zÀ-ú]{5,}/g) || []).filter(w => /concil|extrato|import|pendent|sugest|lançament|ignorar|buscar|conciliar/i.test(w)).slice(0, 25).join(' '));
  const bot = await ca.p.evaluate(() => [...document.querySelectorAll('button, [role=button], a')].map(b => (b.textContent || '').trim()).filter(t => t && t.length < 40));
  console.log('  botões/links:', [...new Set(bot)].filter(t => !/\d{2}\/\d{2}|R\$/.test(t)).slice(0, 40).join(' | '));
}
console.log('\nchamadas vistas:'); for (const [k, v] of vistos) console.log('  ', k, '→', v);
await db.doc('config_priv/concil_c6_explora').set({ em: new Date().toISOString(), ...guarda });
console.log('respostas guardadas:', Object.keys(guarda).length);
await ca.fechar();
