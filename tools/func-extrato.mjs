// PREVINE · Cadastro dos funcionários que estão no extrato da folha (13º adiantado 11/2026) e faltavam no portal.
// Aprovado pelo Gustavo em 30/11/2026. Só cria quem ainda não existe (pelo CPF); preenche CPF vazio do Adriano Alvim Martins.
import admin from 'firebase-admin';
import { google } from 'googleapis';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] });
const drive = google.drive({ version: 'v3', auth });
// A lista (nomes/CPF) fica num JSON no Drive compartilhado, não no repositório público.
const L = (await drive.files.get({ fileId: process.env.ARQ, alt: 'media', supportsAllDrives: true }, { responseType: 'json' })).data;
const G = f => /^AJUDANTE/.test(f) ? 'AJUDANTE' : /^ELETRICISTA/.test(f) ? 'ELETRICISTA' : /^TECNICO/.test(f) ? 'TÉCNICO' : /^ENCARREGADO/.test(f) ? 'ENCARREGADO' : /^ANALISTA/.test(f) ? 'ANALISTA' : /^OPERADOR/.test(f) ? 'OPERADOR' : /^MEC/.test(f) ? 'MECÂNICO' : /^SOLDADOR/.test(f) ? 'SOLDADOR' : '';
const s = await db.collection('funcionarios').get();
const P = new Set(s.docs.map(d => String(d.data().cpf || '').replace(/\D/g, '')));
const now = new Date().toISOString(); let n = 0, ja = 0;
for (const [nome, cpf, funcao, adm, cod] of L.novos || []) {
  if (P.has(cpf.replace(/\D/g, ''))) { ja++; continue; }
  await db.collection('funcionarios').doc().set({ nome, cpf, funcao, cargo: G(funcao), admissao: adm, matricula: '', area: '', areaId: '', subarea: '', subareaId: '', subareas: [], unidade: '', situacao: 'Trabalhando', vinculo: 'CLT', ativo: true, codFolha: cod, origem: 'Extrato 13º adiantado 11/2026', criadoEm: now, _upd: admin.firestore.FieldValue.serverTimestamp() }); n++;
}
let cpfs = 0;
for (const [nome, cpf] of L.cpf || []) { const d = s.docs.find(x => x.data().nome === nome); if (d && !d.data().cpf) { await d.ref.update({ cpf, _upd: admin.firestore.FieldValue.serverTimestamp() }); cpfs++; } }
console.log(`criados: ${n} · já existiam: ${ja} · CPF preenchido: ${cpfs}`);
