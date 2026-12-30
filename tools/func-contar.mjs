// PREVINE · Contagem do cadastro de funcionários (diagnóstico dos indicadores). Repositório público: só contagens.
import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore();
const F = (await db.collection('funcionarios').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const at = F.filter(f => f.ativo !== false); const pj = at.filter(f => f.vinculo === 'PJ');
const semUpd = F.filter(f => !f._upd).length;
const meta = (await db.doc('cache/funcionarios').get()).data() || {};
const em = meta.em && meta.em.toDate ? meta.em.toDate() : meta.em;
const depois = F.filter(f => f._upd && em && f._upd.toDate() > em).length;
const sit = {}; at.forEach(f => sit[f.situacao || '(vazio)'] = (sit[f.situacao || '(vazio)'] || 0) + 1);
const inat = F.filter(f => f.ativo === false); const admiss = inat.filter(f => /admiss/i.test(f.situacao || '')).length;
console.log(`TOTAL ${F.length} · ATIVOS ${at.length} (CLT ${at.length - pj.length} · PJ ${pj.length}) · INATIVOS ${inat.length} (em admissão ${admiss})`);
console.log('SITUACAO ativos', JSON.stringify(sit));
console.log(`CACHE funcionarios: foto em ${em ? new Date(em).toISOString() : '(sem meta)'} · alterados depois da foto ${depois} · docs sem _upd ${semUpd}`);
// contatos dos ativos (só contagens): e-mail e celular no cadastro; o que falta no cadastro mas existe na admissão da mesma pessoa (CPF)
const dg = v => String(v ?? '').replace(/\D/g, ''), em1 = v => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(String(v ?? '').trim()), ce1 = v => /^(55)?[1-9]\d9\d{8}$/.test(dg(v));
const adm = (await db.collection('admissoes').get()).docs.map(d => d.data()), porCpf = {}; adm.forEach(a => { const dd = (a.cand || {}).dados || a.dados || {}, c = dg(a.cpf); if (!c) return; const o = porCpf[c] = porCpf[c] || {}; if (em1(dd.email) || em1(a.email)) o.e = 1; if (ce1(dd.telefone) || ce1(a.telefone)) o.c = 1; });
const falta = (k, t) => at.filter(f => !t(f[k])).filter(f => (porCpf[dg(f.cpf)] || {})[k === 'email' ? 'e' : 'c']).length;
const uf = (await db.collection('usuarios').get()).docs.filter(d => d.data().papel === 'funcionario').map(d => d.id), tk = (await db.collection('push_tokens').get()).docs.map(d => d.data().uid);
console.log(`CONTATOS ativos ${at.length} · com e-mail ${at.filter(f => em1(f.email)).length} (+${falta('email', em1)} só na admissão) · com celular ${at.filter(f => ce1(f.telefone)).length} (+${falta('telefone', ce1)} só na admissão) · avisos no celular: ${new Set(tk.filter(u => !uf.includes(u))).size} pessoa(s) da equipe, ${new Set(tk.filter(u => uf.includes(u))).size} funcionário(s)`);
