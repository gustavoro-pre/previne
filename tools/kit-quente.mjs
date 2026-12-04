// PREVINE · Kit adicional "Trabalho a quente (NR-34)" (pedido do Gustavo 04/12). EPIs que faltam entram sem CA (preencher no cadastro).
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const GRAVAR = process.env.MODO === 'gravar';
const agora = new Date().toISOString();
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const epis = (await db.collection('epis').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const porCA = ca => epis.find(p => String(p.ca || '').trim() === ca);
const idDe = { capacete: (porCA('29638') || {}).id, oculos: (porCA('34082') || {}).id, botina: (porCA('42330') || {}).id, multitato: (porCA('44529') || {}).id, vaqueta: (porCA('41152') || {}).id, perneira: (porCA('16032') || {}).id, facial: (porCA('36318') || {}).id };
const NOVOS = [['blusao', 'Blusão de manga longa de raspa'], ['avental', 'Avental de raspa'], ['luvar', 'Luva de raspa manga longa']];
const antiga = epis.find(p => norm(p.nome) === norm('Luva de raspa para soldador'));
if (antiga && !epis.some(p => norm(p.nome) === norm('Luva de raspa manga longa'))) { console.log('Renomeia luva de raspa'); if (GRAVAR) await db.doc('epis/' + antiga.id).update({ nome: 'Luva de raspa manga longa', _upd: admin.firestore.FieldValue.serverTimestamp() }); antiga.nome = 'Luva de raspa manga longa'; }
for (const [chave, nome] of NOVOS) {
  const ex = epis.find(p => norm(p.nome) === norm(nome));
  if (ex) { idDe[chave] = ex.id; console.log('EPI já existe', nome); continue; }
  console.log(GRAVAR ? 'EPI novo (sem CA)' : 'EPI novo seria criado (sem CA)', nome);
  if (GRAVAR) { const r = db.collection('epis').doc(); await r.set({ nome, ca: '', validadeCA: '', caSituacao: '', categoria: 'EPI', vidaUtilDias: 0, custo: 0, estoque: 0, estoqueMin: 0, criadoEm: agora, _upd: admin.firestore.FieldValue.serverTimestamp() }); idDe[chave] = r.id; } else idDe[chave] = 'NOVO_' + chave;
}
Object.entries(idDe).forEach(([k, v]) => { if (!v) console.log('ATENÇÃO: EPI não achado', k); });
const L = a => a.join('\n');
const os = {
  atividades: 'Atividades de soldagem, corte, esmerilhamento e outras que geram chama, faísca ou calor (solda elétrica, oxicorte, maçarico e lixadeira), em oficinas, áreas da planta e obras.',
  riscos: L([
    'Incêndio e explosão por faíscas, respingos e chama',
    'Queimaduras por metal quente, respingos e peças recém-soldadas',
    'Projeção de faíscas e partículas nos olhos e no rosto',
    'Fumos e gases gerados pelo calor',
    'Vazamento, retrocesso de chama e queda de cilindros de gás',
    'Choque elétrico no equipamento de solda',
    'Ruído e projeção de partículas no esmerilhamento e corte']),
  medidas: L([
    'Executar somente com treinamento NR-34 válido, aptidão no ASO e autorização',
    'Fazer análise de risco (APR) e emitir a permissão de trabalho a quente antes de iniciar',
    'Remover ou proteger materiais combustíveis no entorno; isolar e sinalizar a área; manter extintor adequado ao alcance',
    'Manter vigia de fogo quando exigido e vistoriar a área ao final, com observação contra reignição',
    'Garantir ventilação e exaustão do local',
    'Inspecionar cabos, mangueiras, maçarico, válvulas e cilindros antes do uso',
    'Usar capacete, óculos de segurança, botina, perneira, luvas (multitato, vaqueta e raspa manga longa), protetor facial incolor, blusão de manga longa de raspa e avental de raspa, limpos e sem óleo ou graxa']),
  proibicoes: L([
    'Executar trabalho a quente sem permissão de trabalho e sem remover os combustíveis do entorno',
    'Soldar ou cortar recipiente que continha inflamável sem liberação formal',
    'Usar equipamento com cabo, mangueira, válvula ou cilindro danificado',
    'Deixar o local sem vistoriar o risco de reignição',
    'Executar trabalho a quente sem o conjunto de EPIs desta OS (blusão e avental de raspa, perneira, luvas e protetor facial)']),
  treinamentos: 'NR-34 (trabalho a quente, 24 h) com reciclagem conforme a validade; NR-06; NR-35 quando o serviço for em altura'
};
const epiLinhas = [['capacete', 1], ['oculos', 1], ['botina', 1], ['perneira', 1], ['multitato', 1], ['vaqueta', 1], ['luvar', 1], ['facial', 1], ['blusao', 1], ['avental', 1]].filter(([c]) => idDe[c]).map(([c, q]) => ({ epiId: idDe[c], qtd: q }));
const ex = (await db.collection('kits').get()).docs.find(d => d.data().adicional === 'quente');
const doc = { nome: 'Adicional · Trabalho a quente (NR-34)', funcao: '', funcoesAlt: [], epis: epiLinhas, ferramentas: [], os, adicional: 'quente', _upd: admin.firestore.FieldValue.serverTimestamp() };
console.log(ex ? 'ATUALIZA' : 'CRIA', doc.nome, '· EPIs', epiLinhas.length);
if (GRAVAR) { if (ex) await ex.ref.update(doc); else await db.collection('kits').doc().set(Object.assign({ criadoEm: agora }, doc)); }
console.log(GRAVAR ? 'GRAVADO' : 'TESTE (nada gravado)');
