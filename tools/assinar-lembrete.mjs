// PREVINE · Lembrete diário de quem tem coisa para assinar no Portal do Aluno.
// Para o funcionário: no máximo um lembrete por dia, por e-mail (tools/envio.mjs, se houver e-mail no cadastro) e por aviso no celular (se ele ligou no Portal do Aluno).
// Para almoxarifado, TST e gestão: um aviso por dia com quantos faltam. A lista de EPI fica em Ferramentas & EPI > Painel.
// O que lembrar vem de FONTES. Hoje EPI e ferramenta retirada (cautela); documentos e treinamentos entram com outra função que devolva as mesmas informações, e a pessoa continua recebendo uma mensagem só.
// Entregas de teste (teste: true) não entram no aviso da equipe. SO_TESTE=sim manda só para quem tem apenas itens de teste, a qualquer hora.
// ENVIAR=sim manda de verdade; qualquer outra coisa só conta. Pode rodar quantas vezes for: não repete no mesmo dia. Repositório público: o log só mostra contagens.
import { CANAIS } from './envio.mjs';
export const PORTAL = 'https://app.previneeletrica.com.br/aluno/';
const dia = v => { const t = typeof v === 'number' ? v : Date.parse(v || ''); return isNaN(t) ? '' : new Date(t - 3 * 36e5).toISOString().slice(0, 10); }; // dia em Brasília
const br = d => d.slice(8, 10) + '/' + d.slice(5, 7);
const nomeCurto = n => { const p = String(n || '').trim().split(/\s+/)[0] || ''; return p ? p[0].toUpperCase() + p.slice(1).toLowerCase() : ''; };
const quandoTxt = dias => dias.length > 2 ? br(dias[0]) + ' a ' + br(dias[dias.length - 1]) : dias.map(br).join(' e ');
/* cada fonte devolve uma linha por pessoa: { tipo, fid, desde, dias: [AAAA-MM-DD], resumo, curto, hash, avisos: [datas já avisadas], falhou: [datas], gravar(dados) } */
const porPessoa = async (db, col) => { const G = new Map(); (await db.collection(col).where('assinStatus', '==', 'pendente').get()).docs.forEach(d => { const e = Object.assign({ ref: d.ref }, d.data()); if (e.funcionarioId) G.set(e.funcionarioId, (G.get(e.funcionarioId) || []).concat(e)); }); return [...G]; };
const comum = L => ({ teste: L.every(e => e.teste === true), avisos: L.flatMap(e => [e.avisoEm, e.lembEm]), falhou: L.map(e => e.avisoFalhaEm), gravar: async x => { for (const e of L) await e.ref.update(x); } });
export const FONTES = {
  async epi(db) {
    return (await porPessoa(db, 'entregas')).map(([fid, L]) => { const n = L.length, dias = [...new Set(L.map(e => dia(e.data)))].sort(), t = (n === 1 ? '1 item' : n + ' itens') + ' de EPI';
      return { tipo: 'epi', fid, desde: dias[0], dias, curto: t, resumo: `${t}, ${n === 1 ? 'recebido' : 'recebidos'} em ${quandoTxt(dias)}`, hash: '#e=1', ...comum(L) }; });
  },
  /* ferramenta: conta a retirada (a devolução não pede assinatura do funcionário) */
  async ferramenta(db) {
    return (await porPessoa(db, 'cautelas')).map(([fid, L]) => { const n = L.reduce((a, c) => a + (c.itens || []).length, 0) || L.length, dias = [...new Set(L.map(c => dia(c.retiradaEm)))].sort(), t = n === 1 ? '1 ferramenta' : n + ' ferramentas';
      return { tipo: 'ferramenta', fid, desde: dias[0], dias, curto: t, resumo: `${t}, ${n === 1 ? 'retirada' : 'retiradas'} em ${quandoTxt(dias)}`, hash: '#f=1', ...comum(L) }; });
  }
};
export function mensagem(nome, itens, hoje, primeira) {
  const novo = itens.every(i => i.dias.every(d => d === hoje));
  return { assunto: itens.length === 1 ? 'Falta a sua assinatura: ' + itens[0].curto : 'Falta a sua assinatura no Portal do Aluno',
    texto: `Olá, ${nomeCurto(nome)}!\n\n${novo ? 'Falta a sua assinatura' : 'Lembrete: ainda falta a sua assinatura'}:\n${itens.map(i => '• ' + i.resumo).join('\n')}\n\nAbra o link, confira e assine:\n${PORTAL}${itens.length === 1 ? itens[0].hash : ''}\n\n`
      + (primeira ? 'Entre com o seu CPF. Na primeira vez, a senha são os 5 primeiros números do CPF.' : 'Entre com o seu CPF e a sua senha. Esqueceu? Fale com o RH.')
      + '\n\nSe algo estiver errado, não assine e fale com o almoxarifado ou com o técnico de segurança.\n\nPREVINE\nMensagem automática. Quando você assinar, ela para de chegar.' };
}
export async function lembrar({ db, push, canais = [], fontes = Object.values(FONTES), agora = Date.now(), enviar = false, soTeste = false, carimbo = () => null }) {
  const R = { pessoas: 0, jaAvisadas: 0, desligadas: 0, celular: 0, semCanal: 0, recusados: 0, equipe: 0, deixadas: 0, fora: [] }; for (const c of canais) R[c.nome] = 0;
  const hoje = dia(agora), hora = new Date(agora - 3 * 36e5).getUTCHours(); if (!soTeste && (hora < 8 || hora >= 20)) return Object.assign(R, { foraDoHorario: true });
  const G = new Map(); for (const f of fontes) for (const x of await f(db)) G.set(x.fid, (G.get(x.fid) || []).concat(x));
  if (soTeste) for (const [k, L] of [...G]) if (!L.every(x => x.teste)) G.delete(k);
  R.pessoas = G.size; if (!G.size) return R;
  const usuarios = (await db.collection('usuarios').get()).docs.map(d => Object.assign({ id: d.id }, d.data())).filter(u => u.ativo !== false);
  const toks = (await db.collection('push_tokens').get()).docs.map(d => Object.assign({ id: d.id }, d.data()));
  const vivos = new Set(); for (const c of canais) if (c.ligado) { if (await c.pronto()) vivos.add(c); else R.fora.push(c.nome); }
  let atrasadas = 0, semAviso = 0; const tipos = new Set(); const desde = L => L.map(x => x.desde).sort()[0];
  for (const [fid, L] of [...G].sort((a, b) => desde(a[1]).localeCompare(desde(b[1])))) {
    const s = await db.doc('funcionarios/' + fid).get(), f = s.exists ? s.data() : null; if (!f || f.ativo === false) { R.desligadas++; continue; }
    const velha = desde(L) < hoje && !L.every(x => x.teste); if (velha) { atrasadas++; L.filter(x => x.desde < hoje).forEach(x => tipos.add(x.tipo)); }
    if (!soTeste && L.some(x => x.avisos.some(d => dia(d) === hoje))) { R.jaAvisadas++; continue; }
    const us = usuarios.filter(u => (u.papel === 'funcionario' || u.aluno === true) && u.funcionarioId === fid), via = [], em = new Date(agora).toISOString();
    for (const t of toks.filter(t => us.some(u => u.id === t.uid))) if ((!enviar || await push(t, { title: 'Falta a sua assinatura', body: L.map(x => x.curto).join(', ') + '. Toque para conferir e assinar.', url: '/aluno/' + (L.length === 1 ? L[0].hash : ''), tag: 'assinar' })) && !via.includes('celular')) { via.push('celular'); R.celular++; }
    for (const c of [...vivos]) { const para = c.destino(f); if (!para || L.some(x => x.falhou.some(d => dia(d) === hoje))) continue;
      if (R[c.nome] >= c.max) { R.deixadas++; continue; } /* o resto vai na próxima rodada, mais tarde no mesmo dia */
      if (enviar && R[c.nome]) await c.espera();
      const r = enviar ? await c.enviar({ para, ...mensagem(f.nome, L, hoje, us.some(u => u.trocarSenha && !u.aluno)) }) : 'ok';
      if (r === 'ok') { R[c.nome]++; via.push(c.nome); } else if (r === 'destino') { R.recusados++; for (const x of L) await x.gravar({ avisoFalhaEm: em, _upd: carimbo() }); } else { vivos.delete(c); R.fora.push(c.nome); } }
    if (!via.length) { R.semCanal++; if (velha) semAviso++; continue; }
    if (enviar) for (const x of L) await x.gravar({ avisoEm: em, avisoVia: via.join('+'), _upd: carimbo() });
  }
  /* resumo da equipe, uma vez por dia: só quem está pendente desde antes de hoje */
  const est = db.doc('push_estado/assinar'), ja = ((await est.get()).data() || {}).dia === hoje;
  if (atrasadas && !ja && !soTeste) {
    const ids = usuarios.filter(u => ['almox', 'tst', 'gestao'].includes(u.papel)).map(u => u.id);
    const so = tipos.size === 1 ? [...tipos][0] : '', um = atrasadas === 1, oque = so === 'epi' ? (um ? 'o EPI que recebeu' : 'o EPI que receberam') : so === 'ferramenta' ? (um ? 'a ferramenta que retirou' : 'a ferramenta que retiraram') : 'o que receberam: EPI ou ferramenta';
    const body = (um ? '1 pessoa ainda não assinou ' + oque.replace('receberam:', 'recebeu:') : atrasadas + ' pessoas ainda não assinaram ' + oque) + '.' + (semAviso ? ` ${semAviso} sem lembrete automático: use o botão do WhatsApp.` : '');
    for (const t of toks.filter(t => ids.includes(t.uid))) if (!enviar || await push(t, { title: so === 'epi' ? 'EPI sem assinatura' : so === 'ferramenta' ? 'Ferramenta sem assinatura' : 'Falta assinar', body, url: '/ferramentas/#painel', tag: 'assequipe' })) R.equipe++;
    if (enviar) await est.set({ dia: hoje });
  }
  return R;
}
if (process.argv[1] && process.argv[1].endsWith('assinar-lembrete.mjs')) {
  const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
  const admin = (await import('firebase-admin')).default; admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore();
  const push = async (t, data) => { try { await admin.messaging().send({ token: t.token, webpush: { headers: { Urgency: 'high', TTL: '43200' }, data } }); return true; }
    catch (e) { const c = (e.errorInfo && e.errorInfo.code) || e.code || ''; if (/registration-token-not-registered|invalid-registration-token/.test(c)) await db.doc('push_tokens/' + t.id).delete().catch(() => {}); return false; } };
  const canais = String(process.env.CANAIS ?? 'email').split(',').map(x => x.trim()).filter(x => CANAIS[x]).map(x => CANAIS[x]()), enviar = process.env.ENVIAR === 'sim', soTeste = process.env.SO_TESTE === 'sim';
  const R = await lembrar({ db, push, canais, enviar, soTeste, carimbo: () => admin.firestore.FieldValue.serverTimestamp() });
  console.log(`${enviar ? 'ENVIADO' : 'SÓ CONTAGEM (nada enviado)'} · ${canais.map(c => c.nome + ': ' + (c.ligado ? 'configurado' : 'sem os Secrets')).join(' · ')} · ${JSON.stringify(R)}`);
}
