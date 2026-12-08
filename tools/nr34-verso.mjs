// PREVINE · NR-34 sem verso (08/12/2026): o tipo trein_tipos/nr34 estava sem conteúdo programático e com carga horária 0, então o certificado saía com o verso vazio.
// Copia conteúdo e carga horária do curso EAD usado pelos registros NR-34 (cursos/{cursoId}) para o tipo e para os registros EAD sem conteúdo. MODO=gravar grava.
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); admin.initializeApp({ credential: admin.credential.cert(sa) }); const db = admin.firestore(); const TS = admin.firestore.FieldValue.serverTimestamp();
const GRAVAR = process.env.MODO === 'gravar';
const tr = (await db.collection('treinamentos').where('tipoId', '==', 'nr34').get()).docs.map(d => ({ id: d.id, ref: d.ref, ...d.data() })).filter(t => t.origem === 'ead');
const cursos = [...new Set(tr.map(t => t.cursoId).filter(Boolean))]; console.log('registros EAD NR-34:', tr.length, '| cursos:', cursos.length);
let ch = 0, conteudo = '';
for (const id of cursos) { const c = (await db.doc('cursos/' + id).get()).data() || {}; console.log('CURSO', id, '|', c.nome || c.titulo, '| carga', c.cargaHoraria, '| conteudo', String(c.conteudo || '').length, 'chars | chaves', Object.keys(c).join(',')); if (!conteudo && String(c.conteudo || '').trim()) { conteudo = String(c.conteudo).trim(); ch = Number(c.cargaHoraria) || 0; } }
const c0 = (await db.doc('cursos/' + cursos[0]).get()).data() || {}; const mods = Array.isArray(c0.mods) ? c0.mods : [];
console.log('MODS', mods.length, '| chaves do módulo:', mods[0] ? Object.keys(mods[0]).join(',') : '-', '| títulos:', mods.map(m => String(m.titulo || m.nome || m.t || '').slice(0, 80)).join(' || '), '| descricao:', String(c0.descricao || '').slice(0, 300));
if (!conteudo && mods.length) { conteudo = mods.map((m, i) => (i + 1) + '. ' + String(m.titulo || m.nome || '').trim()).filter(x => x.length > 4).join('\n'); if (/pr[aá]tica/i.test(String(c0.descricao || ''))) conteudo += '\n' + (mods.length + 1) + '. Prática presencial supervisionada, confirmada pelo responsável antes da emissão do certificado'; ch = Number(c0.cargaHoraria) || 0; }
const ch2 = ch || Math.max(0, ...tr.map(t => Number(t.cargaHoraria) || 0));
console.log('conteúdo encontrado:', conteudo ? conteudo.split(/\n/).length + ' linhas' : 'NÃO', '| carga horária:', ch2);
if (GRAVAR && conteudo) {
  await db.doc('trein_tipos/nr34').update({ conteudo, cargaHoraria: ch2, _upd: TS });
  for (const t of tr) if (!String(t.conteudo || '').trim()) await t.ref.update({ conteudo, _upd: TS });
  console.log('GRAVADO no tipo e em', tr.filter(t => !String(t.conteudo || '').trim()).length, 'registros');
} else console.log(GRAVAR ? 'Nada gravado (sem conteúdo no curso).' : 'TESTE (nada gravado)');
