// Conferência do teste no cadastro do Gustavo (pedido dele em 29/12/2026). SÓ LEITURA. Repositório público: o log só mostra sim/não, datas e tamanhos.
import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) }); const db = admin.firestore();
const nm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const dt = v => !v ? '-' : new Date(v.toDate ? v.toDate() : v).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const im = v => typeof v === 'string' && v.startsWith('data:image/') ? 'imagem ' + v.slice(11, 15) + ' ' + Math.round(v.length / 1365) + ' KB' : v ? 'outro' : 'vazia';
const F = (await db.collection('funcionarios').get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(f => nm(f.nome) === 'gustavo rogel de almeida' && f.ativo !== false);
if (F.length !== 1) { console.log('PARA', F.length); process.exit(1); } const f = F[0];
const U = (await db.collection('usuarios').get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(u => u.papel === 'funcionario' && u.funcionarioId === f.id && u.ativo !== false).map(u => u.id);
const ver = async p => { const s = await db.doc(p).get(); return s.exists ? { ...s.data(), _c: s.createTime, _u: s.updateTime } : null; };
const linha = (n, e, k) => console.log(n, !e ? 'não existe' : [e.assinStatus, 'assinado em ' + dt(e.assinadoEm), 'hora do banco ' + dt(e.assinadoTs), 'forma ' + ((e.assinReg || {}).forma || '-'), 'conta dele ' + U.includes((e.assinReg || {}).uid), 'Android ' + /Android/.test((e.assinReg || {}).ua || ''), 'assinatura ' + im(e[k])].join(' · '));
const c = await ver('cautelas/teste_caut1'); linha('FERRAMENTA', c, 'assinaturaRetirada'); if (c) console.log('  situação', c.status, '· itens', c.itens.length, '· devolvidos', c.itens.filter(i => i.devolvido).length);
for (const k of ['epi1', 'epi2', 'epi3']) linha('EPI ' + k, await ver('entregas/teste_' + k), 'assinatura');
for (const col of ['entregas', 'cautelas']) { const P = (await db.collection(col).where('assinStatus', '==', 'pendente').get()).docs.map(d => d.data()); console.log('FALTA ASSINAR', col, '· dele', P.filter(x => x.funcionarioId === f.id).length, '· de outros', P.filter(x => x.funcionarioId !== f.id).length); }
const T = (await db.collection('termos_lgpd').where('funcionarioId', '==', f.id).get()).docs.map(d => ({ id: d.id.replace(f.id, ''), ...d.data(), _c: d.createTime }));
console.log('TERMO', T.length ? T.map(t => t.id + ' · em ' + dt(t.em) + ' · gravado ' + dt(t._c) + ' · portal ' + t.portal + ' · assinatura ' + im(t.img) + ' · conta dele ' + U.includes(t.uid)).join(' | ') : 'não existe');
const n = await ver('cart_nova/' + f.id); console.log('FOTO', n ? n.situacao + ' · em ' + dt(n.em) + ' · gravada ' + dt(n._c) + ' · ' + im(n.foto) : 'não existe');
const ct = f.contato || {}; console.log('EMAIL preenchido', !!f.email, '· confirmado', dt(ct.emailEm), '· CELULAR preenchido', !!f.telefone, '· confirmado', dt(ct.telEm));
const l = await ver('cad_libera/' + f.id), i = await ver('entrada_info/' + f.id); console.log('liberado pelo RH', l ? Object.keys(l).filter(k => l[k] && l[k].sim).join() || 'nada' : 'não', '· termo em papel já registrado', !!(i && i.termoEm));
const tk = (await db.collection('push_tokens').get()).docs.map(d => d.data()).filter(t => U.includes(t.uid)); console.log('APARELHOS com lembrete', tk.length, tk.map(t => dt(t.em)).join());
const tot = async c => (await db.collection(c).get()).size; console.log('GERAL termos assinados', await tot('termos_lgpd'), '· fotos', await tot('cart_nova'));
const m = await ver('matriculas/teste_curso_' + f.id), tr = await ver('treinamentos/teste_treino'), R = (await db.collection('padrao_reg').where('funcionarioId', '==', f.id).get()).docs.map(d => d.data()).filter(r => String(r.padraoId).startsWith('teste_'));
console.log('OUTROS TESTES padrões/checklist', R.length, '· curso', m ? Object.keys(m.prog || {}).length + ' módulo(s), concluído ' + !!m.concluidoEm : '-', '· treinamento assinado', !!(tr && tr.assinAluno));
const ti = v => dt(typeof v === 'number' ? new Date(v) : v), cx = c && Object.keys(c).filter(k => k[0] !== '_').sort().join(',');
console.log('HORA agora', dt(new Date())); console.log('HORA cautela criada', dt(c._c), '· última gravação', dt(c._u), '· campos', cx, '· tipos', Object.entries(c).map(([k, v]) => k + ':' + (Array.isArray(v) ? 'lista' : v === null ? 'nulo' : typeof v)).join(','), '· dono confere', c.funcionarioId === f.id);
console.log('HORA treinamento assinado', JSON.stringify(Object.entries((tr || {}).assinAluno || {}).filter(([k]) => /em|data|ts/i.test(k)).map(([k, v]) => k + ' ' + (typeof v === 'string' ? dt(v) : ti(v)))), '· gravado', dt(tr._u)); console.log('HORA curso', dt(m.concluidoEm), '· gravado', dt(m._u)); console.log('HORA padrões', R.map(r => dt(r.em || r.data || r.ts)).join(' | '));
