// PREVINE · Importa as apostilas (PDF + provas) como cursos EaD em RASCUNHO (ativo:false). Não duplica: pula curso que já existe pelo nome.
import admin from 'firebase-admin';
import fs from 'fs'; import path from 'path';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('Segredo FIREBASE_SA não configurado.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const GRAVAR = process.env.MODO === 'gravar';
const PARTE = 700000;
const CURSOS = [
  { dir: 'NR-10 Básico', nome: 'NR-10 Básico · Segurança em Instalações e Serviços em Eletricidade', tipoId: 'rocgWzlnRRByz0SYHANs', carga: 40, teoriaH: 20, desc: 'Teoria no portal (primeira metade da carga horária). A segunda metade é prática presencial, confirmada pelo responsável antes do certificado.' },
  { dir: 'NR-35', nome: 'NR-35 · Trabalho em Altura', tipoId: 'M1cmyiuVpJe1bzzt6vkV', carga: 8, teoriaH: 4, desc: 'Teoria no portal (primeira metade da carga horária). A segunda metade é prática presencial, confirmada pelo responsável antes do certificado.' },
  { dir: 'NR-34', nome: 'NR-34 · Trabalho a Quente (curso básico)', tipoNorma: 'NR-34', carga: 24, teoriaH: 12, desc: 'Teoria no portal (primeira metade da carga horária). A segunda metade é prática presencial, confirmada pelo responsável antes do certificado. Conteúdo: definições e legislação, riscos, permissão de trabalho, lixadeira, soldagem e corte a quente, combate a incêndio e primeiros socorros.' },
];
function parseQuiz(txt) {
  const qs = []; let q = null;
  String(txt).split('\n').map(l => l.trim()).filter(Boolean).forEach(l => {
    const op = l.match(/^(\*)?\s*([a-hA-H])\s*[).:-]\s*(.+)$/); const pq = l.match(/^\d+\s*[).:-]\s*(.+)$/);
    if (pq && !op) { q = { p: pq[1].trim(), o: [], c: -1 }; qs.push(q); return; }
    if (op && q) { if (op[1]) q.c = q.o.length; q.o.push(op[3].trim()); return; }
    if (q && !q.o.length) q.p += ' ' + l;
  });
  return qs;
}
const paginas = buf => (buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length || 1;
const rid = () => db.collection('x').doc().id;
const tiposDoc = (await db.collection('trein_tipos').get()).docs.map(d => ({ id: d.id, ...d.data() }));
const existentes = (await db.collection('cursos').get()).docs.map(d => d.data().nome);
for (const C of CURSOS) {
  if (!C.tipoId && C.tipoNorma) { const t = tiposDoc.find(x => new RegExp(C.tipoNorma.replace('-', '-?\\s?'), 'i').test(String(x.norma || '') + ' ' + String(x.nome || '')) && x.desconsiderar !== true); C.tipoId = t ? t.id : ''; console.log('Tipo de treinamento', C.tipoNorma, '→', t ? t.nome + ' (' + t.id + ')' : 'NÃO ACHADO'); }
  if (existentes.includes(C.nome)) { console.log('JÁ EXISTE, pulado:', C.nome); continue; }
  const dir = path.join('apostilas', C.dir);
  const pdfs = fs.readdirSync(dir).filter(f => /\.pdf$/i.test(f)).sort((a, b) => (+a.match(/Módulo (\d+)/)[1]) - (+b.match(/Módulo (\d+)/)[1]));
  const txt = fs.readFileSync(path.join(dir, fs.readdirSync(dir).find(f => /Provas/.test(f))), 'utf8');
  const provas = {}; txt.split(/=====\s*MÓDULO\s+(\d+):\s*(.*?)\s*=====/).slice(1).reduce((a, v, i, arr) => { if (i % 3 === 0) provas[v] = { tit: arr[i + 1], qs: parseQuiz(arr[i + 2]) }; return a; }, null);
  const mods = [];
  for (const f of pdfs) {
    const n = f.match(/Módulo (\d+)/)[1]; const buf = fs.readFileSync(path.join(dir, f)); const pg = paginas(buf); const pv = provas[n] || { tit: 'Módulo ' + n, qs: [] };
    let arquivoId = 'SIMULADO';
    if (GRAVAR) {
      const b64 = buf.toString('base64'); const partes = Math.max(1, Math.ceil(b64.length / PARTE)); const r = db.collection('arquivos').doc(); arquivoId = r.id;
      for (let i = 0; i < partes; i++) await db.doc(`arquivos/${arquivoId}/p/${i}`).set({ i, d: b64.slice(i * PARTE, (i + 1) * PARTE) });
      await r.set({ nome: f, tipo: 'application/pdf', tam: buf.length, partes, ref: 'curso', criadoEm: new Date().toISOString(), por: 'robô (apostilas)' });
    }
    const bad = pv.qs.filter(q => q.o.length < 2 || q.c < 0).length;
    console.log(C.dir, 'módulo', n, '·', pg, 'págs ·', pv.qs.length, 'questões', bad ? '· PROBLEMA ' + bad : '');
    mods.push({ id: rid(), titulo: pv.tit, mats: [{ id: rid(), tipo: 'pdf', titulo: f.replace(/\.pdf$/i, ''), minMin: pg * 5, url: '', texto: '', arquivoId }], quiz: pv.qs.length ? { qs: pv.qs, min: 70, tent: 3 } : null });
  }
  const d = { nome: C.nome, tipoId: C.tipoId, cargaHoraria: C.carga, minHoras: C.teoriaH, prazoDias: 30, pratica: true, instrutor: '', instrutorQualif: '', descricao: C.desc, instrPadrao: true, instrutorAssin: '', mods, ativo: false, criadoEm: new Date().toISOString(), por: 'robô (apostilas, rascunho)' };
  console.log(GRAVAR ? 'CRIA' : 'CRIARIA', C.nome, '· módulos', mods.length, '· rascunho (desativado)');
  if (GRAVAR) { const ref = db.collection('cursos').doc(); await ref.set(d); await db.doc('cursos_priv/' + ref.id).set({ instrutorAssin: '' }); }
}
console.log(GRAVAR ? 'GRAVADO' : 'TESTE (nada gravado)');
