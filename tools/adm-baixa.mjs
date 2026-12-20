// PREVINE · Baixa das admissões pelos documentos da contabilidade (decisões aprovadas pelo Gustavo, JSON no Drive compartilhado).
// Faz o mesmo que o botão "Concluir e cadastrar funcionário" da tela Admissão: admissão vira "concluido" e o funcionário fica ativo/Trabalhando,
// completando só os campos vazios com os dados do candidato. "cancelar" faz o mesmo que o botão de cancelar (funcionário fica "Desistiu", se não estiver desligado).
// MODO=teste: só confere e conta. MODO=gravar: aplica. Repositório público: o log só mostra contagens.
import admin from 'firebase-admin';
import { google } from 'googleapis';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const drive = google.drive({ version: 'v3', auth: new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] }) });
const D = (await drive.files.get({ fileId: process.env.DEC, alt: 'media', supportsAllDrives: true }, { responseType: 'json' })).data;
const MODO = process.env.MODO === 'gravar' ? 'gravar' : 'teste';
const str = v => v == null ? '' : String(v); const dig = v => str(v).replace(/\D/g, '');
const hoje = () => new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10);
const diasEntre = (a, b) => Math.round((new Date(str(b).slice(0, 10) + 'T12:00:00') - new Date(str(a).slice(0, 10) + 'T12:00:00')) / 864e5);
const POR = D.por || 'Claude · documentos da contabilidade';
const F = (await db.collection('funcionarios').get()).docs.map(d => ({ id: d.id, ref: d.ref, ...d.data() }));
const agora = new Date().toISOString(); let ok = 0, semFunc = 0, naoAberta = 0, canc = 0;
for (const x of D.concluir || []) {
  const s = await db.doc('admissoes/' + x.id).get(); if (!s.exists || s.data().status !== 'aberto') { naoAberta++; continue; }
  const a = s.data(), e = a.etapas || {}, dd = (a.cand || {}).dados || {};
  const f = F.find(y => y.id === a.funcionarioId) || F.find(y => dig(y.cpf) && dig(y.cpf) === dig(a.cpf));
  if (!f) { semFunc++; continue; }
  const comp = { nascimento: dd.nascimento, sexo: dd.sexo, tamCamisa: dd.tamCamisa, tamRoupa: dd.tamCamisa, tamCalca: dd.tamCalca, tamCalcado: dd.tamCalcado, telefone: dd.telefone || a.telefone, email: dd.email,
    asoData: (e.aso || {}).data, asoValidade: (e.aso || {}).validade, integracaoData: (e.integ || {}).realizada, pedidoCad: a.pedidoCad, adicional: a.adicional };
  const u = { ativo: true, situacao: 'Trabalhando', admissao: x.admissao || f.admissao || '', admissaoId: s.id };
  for (const [k, v] of Object.entries(comp)) if (v && !f[k]) u[k] = v;
  if (MODO === 'gravar') {
    await f.ref.update(u);
    await s.ref.update({ status: 'concluido', concluidoEm: agora, concluidoPor: POR, funcionarioId: f.id, matricula: f.matricula || '', admissao: u.admissao, mobDias: diasEntre(a.abertoEm, (e.integ || {}).realizada || hoje()) });
  }
  ok++;
}
for (const x of D.cancelar || []) {
  const s = await db.doc('admissoes/' + x.id).get(); if (!s.exists || s.data().status !== 'aberto') { naoAberta++; continue; }
  const a = s.data();
  if (MODO === 'gravar') {
    await s.ref.update({ status: 'cancelado', canceladoEm: agora, canceladoPor: POR, cancelMotivo: str(x.motivo).slice(0, 200) });
    if (a.funcionarioId) { const f = F.find(y => y.id === a.funcionarioId); if (f && f.ativo !== true && f.situacao !== 'Desligado') await f.ref.update({ situacao: 'Desistiu' }); }
  }
  canc++;
}
console.log(`${MODO === 'gravar' ? 'GRAVADO' : 'TESTE'} concluídas ${ok} · canceladas ${canc} · sem funcionário ${semFunc} · já não estavam abertas ${naoAberta}`);
