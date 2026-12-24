// Só leitura: diz qual versão das regras está no ar, pela impressão digital do texto (o log é público).
import { createHash } from 'node:crypto'; import { google } from 'googleapis';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}'); if (!sa.project_id) { console.log('Sem FIREBASE_SA.'); process.exit(1); }
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/cloud-platform'] }); const get = async u => (await auth.request({ url: 'https://firebaserules.googleapis.com/v1/' + u })).data;
const rel = await get('projects/' + sa.project_id + '/releases/cloud.firestore'), rs = await get(rel.rulesetName);
const t = rs.source.files[0].content.replace(/\r/g, '').split('\n').map(x => x.trim()).filter(x => x && !x.startsWith('//')).join('\n');
console.log('::notice title=Regras no ar::' + createHash('sha256').update(t).digest('hex').slice(0, 16) + ' · publicadas em ' + rel.updateTime);
