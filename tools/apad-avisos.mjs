// Avisos do apadrinhamento no celular (dias úteis, 7h17). Só para os perfis marcados em Apadrinhamento › Ajustes (apadrinhamento/_cfg.avisos).
// Sem ninguém marcado, não manda nada. Segunda: resumo do que está vencido ou chegando. Outros dias: só o que mudou hoje
// (faltam 14 ou 7 dias, vence hoje, venceu ontem). O log só mostra contagens (repositório público).
import admin from 'firebase-admin';
import { createRequire } from 'node:module';
const R = createRequire(import.meta.url)('../apadrinhamento/regras.js');
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const cfgS = await db.doc('apadrinhamento/_cfg').get(), cfg = cfgS.exists ? cfgS.data() : {}, perfis = cfg.avisos || [];
if (!perfis.length) { console.log('Ninguém escolhido para receber os avisos.'); process.exit(0); }
const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }), segunda = new Date(hoje + 'T12:00:00Z').getUTCDay() === 1;
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const regs = (await db.collection('apadrinhamento').get()).docs.filter(d => d.id !== '_cfg').map(d => ({ id: d.id, ...d.data() })).filter(r => r.status === 'andamento' && r.mot);
const novo = r => R.dif(String(r.criadoEm || r.inicio).slice(0, 10), hoje) <= 1; // sem padrinho: avisa no dia em que o fixo entra, no seguinte e às segundas
const itens = regs.flatMap(r => R.avisos(r, cfg, hoje).filter(a => a.tipo === 'sempad' ? segunda || novo(r) : ['venceu', 'chegando'].includes(a.tipo) && (segunda || [14, 7, 0, -1].includes(a.d))).map(a => ({ ...a, area: norm(String(r.area || '').split(' / ')[0]) })));
console.log(`Registros: ${regs.length} · avisos de hoje: ${itens.length}`);
if (!itens.length) process.exit(0);
const usr = (await db.collection('usuarios').get()).docs.map(d => ({ uid: d.id, ...d.data() })).filter(u => u.ativo !== false && u.papel !== 'funcionario');
const toks = (await db.collection('push_tokens').get()).docs.map(d => ({ id: d.id, ...d.data() })); let env = 0;
for (const u of usr) {
  const minhas = perfis.includes(u.papel) ? itens : perfis.includes('gestor') ? itens.filter(i => (cfg.gestores || []).some(g => g.uid === u.uid && norm(g.area) === i.area)) : [];
  if (!minhas.length) continue; const v = minhas.filter(i => i.tipo === 'venceu').length, p = minhas.filter(i => i.tipo === 'sempad').length, c = minhas.length - v - p;
  const body = [p && `${p} novato(s) sem padrinho`, v && `${v} etapa(s) vencida(s)`, c && `${c} chegando ao prazo`].filter(Boolean).join(', ') + '.';
  for (const t of toks.filter(t => t.uid === u.uid)) {
    try { await admin.messaging().send({ token: t.token, webpush: { headers: { Urgency: 'normal', TTL: '86400' }, data: { title: 'Apadrinhamento de novatos', body, url: '/apadrinhamento/', tag: 'apad' } } }); env++; }
    catch (e) { console.log('falha no envio:', (e.errorInfo && e.errorInfo.code) || e.code || ''); }
  }
}
console.log('Notificações enviadas:', env);
