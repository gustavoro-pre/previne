// Confere se a OS e a ficha/termo de EPI de cada admissão se separam na exportação (mesma regra do adm.js). Log: só contagens por código curto.
import admin from 'firebase-admin'; import fs from 'fs'; import { execSync } from 'child_process';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore(); const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
for (const d of (await db.collection('admissoes').get()).docs) {
  const a = d.data(); const cur = (a.assinar || {}).osepi; const dd = await d.ref.collection('d').get(); const grp = {};
  dd.docs.filter(x => /^osepi_/.test(x.id)).forEach(x => { const [, v, i] = x.id.split('_'); (grp[v] = grp[v] || {})[+i] = x.data().d; });
  for (const [v, parts] of Object.entries(grp)) {
    const b64 = Object.keys(parts).sort((x, y) => x - y).map(i => parts[i]).join(''); fs.writeFileSync('/tmp/x.pdf', Buffer.from(b64, 'base64'));
    const n = +/Pages:\s+(\d+)/.exec(execSync('pdfinfo /tmp/x.pdf').toString())[1]; let os = 0, fi = 0, amb = [];
    for (let p = 1; p <= n; p++) { const t = norm(execSync(`pdftotext -f ${p} -l ${p} /tmp/x.pdf -`).toString()); const ehOS = /ordem de servico|os-sst/.test(t) && !/termo de epi|ficha de (controle|epi)|registro de fornecimento/.test(t); ehOS ? os++ : fi++; if (!ehOS && /ordem de servico|os-sst/.test(t)) amb.push(p); }
    console.log(`${d.id.slice(0, 6)} | ${v === (cur || {}).v ? 'atual' : 'antigo'} | páginas ${n} | OS ${os} | ficha/termo ${fi} | pág. com OS e termo juntos: ${amb.join(',') || 'nenhuma'}`);
  }
}
