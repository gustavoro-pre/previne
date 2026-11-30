// PREVINE · Cópia dos arquivos das pastas antigas que ainda aguardam cópia (lista cache/drivelista + drivesal do inventário)
// direto para o Drive compartilhado "PREVINE – DOCUMENTAÇÃO" (espelho da DOCUMENTAÇÃO PORTAL), no mesmo destino que o
// Apps Script usava: pasta do funcionário / RH ou Segurança / "Pastas antigas"; ex-funcionário → ARQUIVO MORTO - EX-FUNCIONÁRIOS / NOME - CPF / área;
// sem cadastro → ARQUIVO MORTO - EX-FUNCIONÁRIOS / _SEM CADASTRO NO PORTAL / NOME / área; salário → subpasta "Restrito - salário".
// MODO=prep  → cria as pastas de destino (um job só, sem corrida) e grava o plano em cache/copia_inv_plano.
// MODO=bloco → copia os arquivos do bloco SHARD de NSHARDS (pula o que já existe no destino com o mesmo nome e md5).
// Nada é apagado nem movido. Repositório público: o log mostra só contagens.
import admin from 'firebase-admin';
import { google } from 'googleapis';
import zlib from 'zlib';

const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();
const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] });
const drive = google.drive({ version: 'v3', auth });

const ORIGEM = '1Ku5Qjo0J1Di1i_9B6VYk5XOcLbZ5hW0o'; // DOCUMENTAÇÃO PORTAL (antiga, da previneime)
const MODO = process.env.MODO || 'bloco';
const SHARD = +(process.env.SHARD || 0), NSHARDS = +(process.env.NSHARDS || 6);
const T0 = Date.now(), LIMITE = (+process.env.LIMITE_MIN || 320) * 60e3; const tempo = () => Date.now() - T0 < LIMITE;
const PASTA = 'application/vnd.google-apps.folder';
const MORTO = 'ARQUIVO MORTO - EX-FUNCIONÁRIOS';
const A = { supportsAllDrives: true, includeItemsFromAllDrives: true };
const dorme = ms => new Promise(r => setTimeout(r, ms));

async function tenta(fn, n = 7) {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) {
      const c = e.code || (e.response && e.response.status);
      if (i >= n || ![403, 429, 500, 502, 503].includes(+c)) throw e;
      await dorme(Math.min(60000, 1000 * 2 ** i + Math.random() * 1000));
    }
  }
}
async function gravarCache(nome, obj) {
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(obj))); const P = 900000; const partes = Math.ceil(gz.length / P);
  for (let k = 0; k < partes; k++) await db.collection('cache').doc(nome + '_' + k).set({ d: gz.subarray(k * P, (k + 1) * P) });
  await db.collection('cache').doc(nome).set({ partes, em: new Date().toISOString() });
}
async function lerCache(nome) {
  const m = (await db.collection('cache').doc(nome).get()).data(); if (!m || !m.partes) return null;
  const bufs = []; for (let k = 0; k < m.partes; k++) bufs.push(Buffer.from((await db.collection('cache').doc(nome + '_' + k).get()).data().d));
  return JSON.parse(zlib.gunzipSync(Buffer.concat(bufs)).toString());
}
const cpfF = c => { const d = String(c || '').replace(/\D/g, ''); return d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : ''; };
const esc = s => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

if (MODO === 'prep') {
  const mapa = await lerCache('copia_pastas'); if (!mapa) { console.log('Falta o mapa de pastas (rode drive-copiar.yml antes).'); process.exit(1); }
  const raiz = mapa[ORIGEM];
  const lista = [].concat(await lerCache('drivelista') || [], await lerCache('drivesal') || []);
  // controle das pastas por pessoa (arquivo _controle_backup.json na DOCUMENTAÇÃO PORTAL)
  const f = (await tenta(() => drive.files.list({ q: `'${ORIGEM}' in parents and name = '_controle_backup.json' and trashed = false`, fields: 'files(id)', ...A }))).data.files[0];
  const ctl = f ? (await tenta(() => drive.files.get({ fileId: f.id, alt: 'media', supportsAllDrives: true }, { responseType: 'json' }))).data : {};
  const cache = {}; let criadas = 0;
  async function sub(pai, nome) {
    const k = pai + '/' + nome; if (cache[k]) return cache[k];
    const ex = (await tenta(() => drive.files.list({ q: `'${pai}' in parents and trashed = false and mimeType = '${PASTA}' and name = '${esc(nome)}'`, fields: 'files(id)', ...A }))).data.files;
    if (ex && ex.length) return (cache[k] = ex[0].id);
    criadas++; return (cache[k] = (await tenta(() => drive.files.create({ requestBody: { name: nome, mimeType: PASTA, parents: [pai] }, fields: 'id', supportsAllDrives: true }))).data.id);
  }
  const PRI = o => o.destino === 'pessoa' ? (o.pst === 'ativos' || o.pst === 'admissao' ? 0 : 1) : o.destino === 'morto' ? 2 : 3;
  const fazer = lista.filter(o => ['pessoa', 'morto', 'morto_semcad'].includes(o.destino) && ['aguarda_copia', 'conferir_manual'].includes(o.sit)).sort((a, b) => PRI(a) - PRI(b));
  const plano = []; const sem = { semPasta: 0 };
  for (const o of fazer) {
    const area = o.area === 'Segurança' ? 'Segurança' : 'RH'; let base = null;
    const cpf = String(o.pkey || '').startsWith('cpf_') ? cpfF(String(o.pkey).slice(4)) : '';
    const nome = String(o.pnome || 'SEM NOME').toUpperCase().trim();
    if (o.destino === 'pessoa') {
      const pp = (ctl.p || {})[o.pkey]; const velha = pp && (area === 'Segurança' ? pp.seg : pp.rh);
      if (!velha || !mapa[velha]) { sem.semPasta++; continue; }
      base = await sub(mapa[velha], 'Pastas antigas');
    } else if (o.destino === 'morto') {
      base = await sub(await sub(await sub(raiz, MORTO), nome + (cpf ? ' - CPF ' + cpf : '')), area);
    } else {
      base = await sub(await sub(await sub(await sub(raiz, MORTO), '_SEM CADASTRO NO PORTAL'), nome), area);
    }
    if (o.salario) base = await sub(base, 'Restrito - salário');
    plano.push([o.id, base]);
  }
  await gravarCache('copia_inv_plano', plano);
  await db.collection('config').doc('inventario_estado').set({ copiaInv: { plano: plano.length, semPasta: sem.semPasta, pastasCriadas: criadas, em: new Date().toISOString(), blocos: {} } }, { merge: true });
  console.log('Para copiar:', plano.length, '· sem pasta do funcionário:', sem.semPasta, '· pastas criadas:', criadas);
} else {
  const plano = await lerCache('copia_inv_plano'); if (!plano) { console.log('Rode antes o modo prep.'); process.exit(1); }
  const meus = plano.filter((x, i) => i % NSHARDS === SHARD);
  // agrupa por pasta de destino para listar cada destino uma vez só
  const porDest = {}; meus.forEach(([id, dest]) => (porDest[dest] = porDest[dest] || []).push(id));
  let copiados = 0, jaTinha = 0, erros = 0, sumiu = 0, bytes = 0, feitos = 0;
  for (const [dest, ids] of Object.entries(porDest)) {
    if (!tempo()) break;
    const tem = new Set(); let pageToken;
    do {
      const r = await tenta(() => drive.files.list({ q: `'${dest}' in parents and trashed = false`, pageSize: 1000, pageToken, fields: 'nextPageToken, files(name, md5Checksum)', ...A }));
      (r.data.files || []).forEach(f => tem.add(f.name + '|' + (f.md5Checksum || ''))); pageToken = r.data.nextPageToken;
    } while (pageToken);
    for (let i = 0; i < ids.length && tempo(); i += 4) {
      await Promise.all(ids.slice(i, i + 4).map(async id => {
        try {
          const f = (await tenta(() => drive.files.get({ fileId: id, fields: 'name, md5Checksum, size, trashed', supportsAllDrives: true }))).data;
          if (f.trashed) { sumiu++; return; }
          if (tem.has(f.name + '|' + (f.md5Checksum || ''))) { jaTinha++; return; }
          await tenta(() => drive.files.copy({ fileId: id, requestBody: { name: f.name, parents: [dest] }, fields: 'id', supportsAllDrives: true }));
          tem.add(f.name + '|' + (f.md5Checksum || '')); copiados++; bytes += +f.size || 0;
        } catch (e) { if ((e.code || 0) == 404) sumiu++; else erros++; }
      }));
    }
    feitos++;
    if (feitos % 100 === 0) console.log(`bloco ${SHARD}: destinos ${feitos}/${Object.keys(porDest).length} · copiados ${copiados} · já tinha ${jaTinha} · erros ${erros}`);
  }
  const fim = feitos >= Object.keys(porDest).length;
  await db.collection('config').doc('inventario_estado').set({ copiaInv: { blocos: { ['b' + SHARD]: { arquivos: meus.length, copiados, jaTinha, erros, sumiu, mb: Math.round(bytes / 1048576), fim, em: new Date().toISOString() } } } }, { merge: true });
  console.log(`bloco ${SHARD} ${fim ? 'TERMINOU' : 'parou no limite de tempo'}: arquivos ${meus.length} · copiados ${copiados} · já tinha ${jaTinha} · não existe mais ${sumiu} · erros ${erros} · ${Math.round(bytes / 1048576)} MB`);
}
