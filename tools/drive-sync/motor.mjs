// Uma rodada da sincronização Portal ⇄ Drive. Recebe o banco e o Drive prontos (o teste usa um Drive de mentira).
// gravar=false: só conta o que faria, sem mexer no portal nem no Drive.
import crypto from 'node:crypto';
import * as N from '../../pasta/nucleo.mjs'; import { coletar, limpo, ext } from './fontes.mjs';
const PARTE = 700000, digitos = s => String(s || '').replace(/\D/g, ''); const md5 = b => crypto.createHash('md5').update(b).digest('hex');
const idv = driveId => 'sync_arq/' + driveId;
export async function rodada({ db, drive, gravar = false, agora = () => new Date().toISOString(), pdfTexto, textoPdf, max = 400, relogio = () => true }) {
  const cfgRef = db.doc('config_priv/drive_sync'); const conf = ((await cfgRef.get()).data()) || {}; const R = conf.raizes || {};
  const c = {}; const conta = k => { c[k] = (c[k] || 0) + 1; }; let feitos = 0; const cabe = () => feitos < max && relogio();
  if (!conf.ligado) return { desligado: true };
  const lista = async col => (await db.collection(col).get()).docs.map(d => ({ ...d.data(), id: d.id }));
  const [funcs, adms, vincs, pesPastas] = await Promise.all([lista('funcionarios'), lista('admissoes'), lista('sync_arq'), lista('sync_pessoas')]);
  const porDrive = new Map(vincs.map(v => [v.id, v])), porChave = new Map(vincs.filter(v => !v.repetido).map(v => [v.chave, v]));
  const porMd5 = m => [...porDrive.values()].filter(v => v.md5 === m);

  /* ---------- pessoas: pasta em cada árvore (rh, sst, sal) conforme a situação ---------- */
  const pessoas = new Map(); const admDe = new Map();
  funcs.forEach(f => pessoas.set(f.id, { k: f.id, fid: f.id, nome: f.nome, cpf: digitos(f.cpf), st: f.ativo !== false ? 'ativos' : f.situacao === 'Em admissão' ? 'admissao' : 'desligados' }));
  adms.forEach(a => { const f = pessoas.get(a.funcionarioId) || [...pessoas.values()].find(p => p.cpf.length === 11 && p.cpf === digitos(a.cpf)); if (f) { admDe.set(a.id, f.k); if (a.status === 'aberto' && f.st === 'desligados') f.st = 'admissao'; }
    else { pessoas.set('a_' + a.id, { k: 'a_' + a.id, fid: '', nome: a.nome, cpf: digitos(a.cpf), st: a.status === 'aberto' ? 'admissao' : 'desligados' }); admDe.set(a.id, 'a_' + a.id); } });
  const pastas = new Map(pesPastas.map(p => [p.id, p])); const donoPasta = new Map(); pesPastas.forEach(p => ['rh', 'sst', 'sal'].forEach(t => p[t] && donoPasta.set(p[t], { k: p.id, classe: t })));
  adms.forEach(a => { const velho = pastas.get('a_' + a.id), k = admDe.get(a.id); if (velho && k && k !== 'a_' + a.id && !pastas.has(k)) { pastas.set(k, { ...velho, id: k }); ['rh', 'sst', 'sal'].forEach(t => velho[t] && donoPasta.set(velho[t], { k, classe: t })); } }); // candidato virou funcionário: a pasta continua a mesma
  const arvore = classe => R[classe === 'saude' ? 'rh' : classe]; const filhosCache = new Map(); const filhos = async p => { if (!filhosCache.has(p)) filhosCache.set(p, await drive.listar(p)); return filhosCache.get(p); };
  const fmtCpf = d => d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  async function pastaDaPessoa(k, classe) {
    const t = classe === 'saude' ? 'rh' : classe, A = arvore(classe), p = pessoas.get(k); if (!A || !p) return null; const reg = pastas.get(k) || { id: k }; if (reg[t]) return reg[t];
    for (const st of ['ativos', 'admissao', 'desligados']) if (A[st]) { const x = (await filhos(A[st])).find(f => f.pasta && ((p.cpf.length === 11 && digitos((/cpf.*$/i.exec(f.nome) || [''])[0]) === p.cpf) || N.norm(f.nome) === N.norm(p.nome))); if (x) { await guardaPasta(k, t, x.id, st); return x.id; } }
    if (!A[p.st]) return null; conta('pasta_criada'); if (!gravar) return null;
    const nome = limpo(String(p.nome || 'SEM NOME').toUpperCase()) + (t !== 'sst' && p.cpf.length === 11 ? ' - CPF ' + fmtCpf(p.cpf) : ''); const id = await drive.pastaNova(A[p.st], nome); filhosCache.delete(A[p.st]); await guardaPasta(k, t, id, p.st); return id;
  }
  async function guardaPasta(k, t, id, st) { const reg = { ...(pastas.get(k) || { id: k }), [t]: id, ['st_' + t]: st }; pastas.set(k, reg); donoPasta.set(id, { k, classe: t }); if (gravar) { const { id: _, ...o } = reg; await db.doc('sync_pessoas/' + k).set(o, { merge: true }); } }
  // mudou de situação (ex.: desligado): a pasta inteira muda de lugar, nas três árvores
  for (const [k, reg] of pastas) { const p = pessoas.get(k); if (!p) continue; for (const t of ['rh', 'sst', 'sal']) if (reg[t] && reg['st_' + t] && reg['st_' + t] !== p.st && (R[t] || {})[p.st]) { conta('pasta_movida'); if (gravar) { await drive.mover(reg[t], R[t][p.st]); await guardaPasta(k, t, reg[t], p.st); } } }

  /* ---------- onde está um arquivo do Drive ---------- */
  const raiz = new Map(); for (const a of ['documentacao', 'documentacaoRestrita', 'padroes', 'propostas', 'contracheques']) if (R[a]) raiz.set(R[a], { area: a === 'documentacao' ? 'documentacao' : 'outra', classe: 'doc' });
  Object.entries(R.entrada || {}).forEach(([cl, id]) => id && raiz.set(id, { area: 'entrada', classe: cl })); const ehStatus = new Map(); for (const t of ['rh', 'sst', 'sal']) Object.entries(R[t] || {}).forEach(([, id]) => ehStatus.set(id, t));
  const metaCache = new Map(); const meta = async id => { if (!metaCache.has(id)) metaCache.set(id, await drive.meta(id)); return metaCache.get(id); };
  async function local(f) {
    let id = (f.pais || [])[0], nomes = [];
    for (let i = 0; id && i < 12; i++) {
      if (raiz.has(id)) return { ...raiz.get(id) };
      const d = donoPasta.get(id); if (d) return daPessoa(d.k, d.classe, nomes);
      const m = await meta(id); if (!m) return null; const pai = (m.pais || [])[0];
      if (ehStatus.has(pai)) { const p = [...pessoas.values()].filter(x => (x.cpf.length === 11 && digitos((/cpf.*$/i.exec(m.nome) || [''])[0]) === x.cpf) || N.norm(x.nome) === N.norm(m.nome)); const t = ehStatus.get(pai); if (p.length === 1) { donoPasta.set(id, { k: p[0].k, classe: t }); return daPessoa(p[0].k, t, nomes); } return { area: 'entrada', classe: subclasse(t, nomes) }; }
      nomes.push(m.nome); id = pai;
    }
    return null;
  }
  // dentro da pasta da pessoa, as subpastas de hoje ("Segurança", "Restrito - salário") também dizem a classe
  const subclasse = (t, nomes) => { const s = nomes.map(N.norm).join(' '); return t === 'sal' || /restrito|salario/.test(s) ? 'sal' : /seguranca/.test(s) ? 'sst' : t; };
  const daPessoa = (k, t, nomes) => ({ area: 'pessoa', classe: subclasse(t, nomes), fid: (pessoas.get(k) || {}).fid || '' });

  /* ---------- gravações ---------- */
  const vincular = async (driveId, o) => { const v = { ...(porDrive.get(driveId) || {}), ...o, id: driveId }; porDrive.set(driveId, v); if (!v.repetido) porChave.set(v.chave, v); if (gravar) { const { id, versaoApp, ...d } = v; await db.doc(idv(driveId)).set({ ...d, driveId, em: agora() }, { merge: true }); } };
  const naFila = async x => { const id = N.idFila(x), ref = db.doc('sync_fila/' + id); conta('fila_' + x.motivo); if (!gravar) return; const ja = await ref.get(), op = (N.MOTIVOS[x.motivo] || ['', ['visto']])[1]; if (ja.exists && (ja.data().status !== 'feita' || op.every(o => o === 'visto'))) return; /* resolvido antes e aconteceu de novo: reabre */ const p = x.fid && pessoas.get(x.fid); const { acao, ...o } = x;
    // quem confere não tem acesso à pasta de entrada do Drive: a cópia vai junto, visível só para a classe do item
    if (['de_quem', 'que_tipo', 'igual_outra_pessoa'].includes(x.motivo)) { const buf = await drive.baixar(x.driveId); o.arq = await gravarArquivo(buf, { pdocId: '', filaId: id, classe: x.classe, nome: x.nome, tipo: x.mime || '' }); }
    await ref.set({ ...o, funcNome: p ? p.nome : '', texto: (N.MOTIVOS[x.motivo] || [x.motivo])[0], opcoesDecisao: op, status: 'aberta', criadoEm: agora() }); };
  async function gravarArquivo(buf, o) { const ref = db.collection('pdocfiles').doc(), b64 = buf.toString('base64'), partes = Math.max(1, Math.ceil(b64.length / PARTE)); await ref.set({ ...o, tam: buf.length, md5: md5(buf), partes, em: agora(), por: 'Drive', uid: 'robo', completo: false }); for (let i = 0; i < partes; i++) await db.doc(`pdocfiles/${ref.id}/p/${i}`).set({ i, d: b64.slice(i * PARTE, (i + 1) * PARTE) }); await ref.update({ completo: true }); return { id: ref.id, nome: o.nome, tipo: o.tipo, tam: buf.length, md5: md5(buf), partes }; }
  // toda mudança em pdocs sai junto com o registro (quem, quando, o quê)
  async function mudarPdoc(id, acao, muda, det) { const ref = db.doc('pdocs/' + id); return db.runTransaction(async tx => { const s = await tx.get(ref); if (!s.exists) return null; const p = s.data(), mov = (p.mov || 0) + 1, u = typeof muda === 'function' ? muda(p) : muda; if (!u) return null; tx.update(ref, { ...u, mov, atualizadoEm: agora(), atualizadoPor: 'Drive' }); tx.set(db.doc(`pdoc_log/${id}_${mov}`), { pdocId: id, mov, acao, uid: 'robo', por: 'Drive', em: agora(), mes: agora().slice(0, 7), det: det || '', classe: u.classe || p.classe, funcionarioId: u.funcionarioId || p.funcionarioId, nome: p.nome }); return { ...p, ...u, mov }; }); }
  async function criarPdoc({ driveId, nome, tipo, classe, fid, buf, mime, pronto }) {
    const ref = db.collection('pdocs').doc(), t = N.tipoDe(tipo) || { nome: 'Outro documento' }, p = pessoas.get(fid) || {}; const arq = pronto || await gravarArquivo(buf, { pdocId: ref.id, classe, nome, tipo: mime }); if (pronto) await db.doc('pdocfiles/' + pronto.id).update({ classe, pdocId: ref.id });
    const b = db.batch(); b.set(ref, { funcionarioId: fid, funcNome: p.nome || '', tipo: tipo || 'outro', tipoNome: t.nome, classe, nome, data: '', arq, ver: 1, mov: 1, hist: [], origem: 'drive', driveId, excluido: null, criadoEm: agora(), por: 'Drive', atualizadoEm: agora(), atualizadoPor: 'Drive' });
    b.set(db.doc(`pdoc_log/${ref.id}_1`), { pdocId: ref.id, mov: 1, acao: 'entrou pelo Drive', uid: 'robo', por: 'Drive', em: agora(), mes: agora().slice(0, 7), det: '', classe, funcionarioId: fid, nome }); await b.commit(); return { id: ref.id, arq };
  }
  async function novaVersao(chave, driveId, nome) { const buf = await drive.baixar(driveId), id = chave.replace('pdocs:', ''), s = await db.doc(chave.replace(':', '/')).get(); if (!s.exists) return; const p = s.data(); const arq = await gravarArquivo(buf, { pdocId: id, classe: p.classe, nome, tipo: p.arq.tipo }); const r = await mudarPdoc(id, 'nova versão pelo Drive', q => ({ arq, ver: (q.ver || 1) + 1, hist: [...(q.hist || []), { ver: q.ver || 1, arq: q.arq, por: q.atualizadoPor || q.por, em: q.atualizadoEm || q.criadoEm }] })); if (r) await vincular(driveId, { md5: arq.md5, versao: String(r.ver), nome, estado: 'ok' }); }
  const itens = await coletar(db, { pdfTexto }); const porItem = new Map(itens.map(i => [i.chave, i]));
  for (const v of porDrive.values()) { const i = porItem.get(v.chave); v.versaoApp = i ? i.versao : v.versao; }
  const kDe = i => (i.fid && pessoas.has(i.fid) ? i.fid : i.pes ? admDe.get(i.pes.adm) : '') || '';
  async function destino(i) { const D = i.destino; if (D.area === 'pessoa') return pastaDaPessoa(kDe(i), D.classe); const r = R[D.area]; if (!r || !D.sub) return r || null; const x = (await filhos(r)).find(f => f.pasta && N.norm(f.nome) === N.norm(D.sub)); if (x) return x.id; if (!gravar) return null; const id = await drive.pastaNova(r, D.sub); filhosCache.delete(r); return id; }
  async function subir(i) {
    const pai = await destino(i); if (!pai && gravar) { conta('sem_destino'); return; } const buf = await i.ler(); if (!buf) { conta('sem_conteudo'); return; }
    const h = md5(buf), ex = pai ? (await filhos(pai)).find(f => f.md5 === h && !porDrive.has(f.id)) : null; const o = { chave: i.chave, modulo: i.modulo, versao: i.versao, md5: h, fid: i.fid || '', classe: i.classe, pasta: i.destino.classe || '', origem: 'app', estado: 'ok' };
    if (ex) { conta('ja_estava_no_drive'); return vincular(ex.id, { ...o, nome: ex.nome }); } // a cópia feita antes (pelo script antigo) é aproveitada
    conta('enviado_ao_drive'); if (!gravar) return; const r = await drive.subir({ nome: i.nome, mime: i.mime, pai, buf, marca: i.chave }); filhosCache.delete(pai); await vincular(r.id, { ...o, md5: r.md5 || h, nome: i.nome });
  }
  async function trocar(i, v) { const buf = await i.ler(); if (!buf) return conta('sem_conteudo'); conta('trocado_no_drive'); if (!gravar) return; const r = await drive.trocar(v.id, { buf, mime: i.mime }); await vincular(v.id, { md5: r.md5 || md5(buf), versao: i.versao, estado: 'ok' }); }

  /* ---------- 1. decisões tomadas na fila ---------- */
  for (const x of (await db.collection('sync_fila').where('status', '==', 'decidida').get()).docs.map(d => ({ ...d.data(), id: d.id }))) {
    if (!cabe()) break; const d = x.decisao || {}, v = porDrive.get(x.driveId); conta('decisao'); if (!gravar) continue; let ok = true, erro = '';
    try {
      const pid = String(x.chave || '').replace('pdocs:', ''), i = porItem.get(x.chave);
      if (d.op === 'escolher') { const t = N.tipoDe(d.tipo), m = await drive.meta(x.driveId); if (!d.fid || !pessoas.has(d.fid) || !t || !m || m.lixeira) throw new Error('faltou a pessoa, o tipo ou o arquivo'); const classe = x.classe === 'sal' && t.classe !== 'sal' && !d.semSalario ? 'sal' : t.classe; const r = await criarPdoc({ driveId: x.driveId, nome: m.nome, tipo: d.tipo, classe, fid: d.fid, mime: m.mime, ...(x.arq && x.arq.md5 === m.md5 ? { pronto: x.arq } : { buf: await drive.baixar(x.driveId) }) });
        const pai = await pastaDaPessoa(d.fid, classe); if (pai && (m.pais || [])[0] !== pai) await drive.mover(x.driveId, pai); await vincular(x.driveId, { chave: 'pdocs:' + r.id, modulo: 'pdocs', versao: '1', md5: r.arq.md5, nome: m.nome, fid: d.fid, classe, pasta: classe === 'saude' ? 'rh' : classe, origem: 'drive', estado: 'ok' }); }
      else if (d.op === 'ignorar') await vincular(x.driveId, { chave: 'ignorado:' + x.driveId, modulo: 'ignorado', repetido: true, md5: x.md5 || '', nome: x.nome, fid: '', classe: x.classe, estado: 'desligado' });
      else if (x.motivo === 'conflito' || x.motivo === 'mudou_copia') { if (d.op === 'app') await trocar(i, v); else if (d.op === 'drive') await novaVersao(x.chave, x.driveId, x.nome); else await vincular(x.driveId, { md5: x.md5 }); }
      else if (d.op === 'repor') { const m = await drive.meta(x.driveId); if (m && m.lixeira) await drive.restaurar(x.driveId); else if (!m && i) { await db.doc(idv(x.driveId)).delete(); porDrive.delete(x.driveId); porChave.delete(x.chave); await subir(i); } if (m) await vincular(x.driveId, { estado: 'ok' }); }
      else if (d.op === 'tirar') { if (x.chave.startsWith('pdocs:')) await mudarPdoc(pid, 'foi para a lixeira (apagado no Drive)', { excluido: { por: d.por || '', uid: d.uid || '', em: agora(), motivo: 'Apagado no Drive e confirmado por ' + (d.por || '—') } }); await vincular(x.driveId, { estado: 'desligado' }); }
      else if (d.op === 'lixeira') { await drive.lixeira(x.driveId); await vincular(x.driveId, { estado: 'desligado' }); }
      else if (d.op === 'manter') await vincular(x.driveId, { estado: 'desligado' });
      else if (d.op === 'mudar') { await mudarPdoc(pid, 'mudou de pessoa', { funcionarioId: x.novoFid, funcNome: (pessoas.get(x.novoFid) || {}).nome || '' }); await vincular(x.driveId, { fid: x.novoFid, estado: 'ok' }); }
      else if (d.op === 'voltar') { const pai = i ? await destino(i) : null; if (!pai) throw new Error('sem pasta de origem'); await drive.mover(x.driveId, pai); }
      else if (d.op === 'mover') { const pai = await pastaDaPessoa(x.fid, x.classe); if (!pai) throw new Error('sem pasta restrita configurada'); await drive.mover(x.driveId, pai); await vincular(x.driveId, { pasta: x.classe === 'saude' ? 'rh' : x.classe }); }
      else if (d.op === 'deixar') await vincular(x.driveId, { pasta: x.pasta || (v || {}).pasta });
      else if (d.op === 'liberar') await cfgRef.set({ freioLiberadoAte: new Date(Date.parse(agora()) + 36e5 * 6).toISOString() }, { merge: true }).then(() => { conf.freioLiberadoAte = '9999'; });
    } catch (e) { ok = false; erro = String(e.message || e).slice(0, 200); conta('decisao_erro'); }
    await db.doc('sync_fila/' + x.id).update(ok ? { status: 'feita', feitaEm: agora() } : { status: 'aberta', erro }); feitos++;
  }

  /* ---------- 2. portal → Drive ---------- */
  const foiMudado = (i, v) => i.modulo === 'pdocs' && v && v.estado === 'ok' && (v.classe !== i.classe || v.fid !== i.fid); // mudou de tipo ou de pessoa no portal: o arquivo muda de pasta
  const acoesApp = itens.map(i => [i, porChave.get(i.chave)]).filter(([i, v]) => i.excluido || !v || v.versao !== i.versao || v.estado === 'sumiu_app' || foiMudado(i, v));
  for (const [i, v] of acoesApp) {
    if (!cabe()) { conta('ficou_para_depois'); continue; } const est = v && v.versao !== i.versao ? await drive.meta(v.id) : null; if (!i.excluido && foiMudado(i, v)) { conta('movido_no_drive'); feitos++; if (gravar) { const pai = await destino(i); if (pai) { await drive.mover(v.id, pai); await vincular(v.id, { classe: i.classe, fid: i.fid, pasta: i.classe === 'saude' ? 'rh' : i.classe }); } } }
    const r = N.doApp(i, v, est); if (r.acao === 'nada') continue; feitos++;
    try { if (r.acao === 'subir') await subir(i); else if (r.acao === 'trocar') await trocar(i, v); else if (r.acao === 'voltou') { conta('restaurado'); await vincular(v.id, { estado: 'ok' }); } else { await naFila(r); if (r.motivo === 'sumiu_app') await vincular(v.id, { estado: 'sumiu_app' }); } } catch (e) { conta('erro'); conta('erro_' + String(e.code || (e.response && e.response.status) || 'x')); }
  }

  /* ---------- 3. Drive → portal: só o que mudou desde a última rodada ---------- */
  let token = conf.token; if (!token) { token = await drive.inicio(); conta('marco_inicial'); if (gravar) await cfgRef.set({ token, inicioEm: agora() }, { merge: true }); }
  else {
    const M = await drive.mudancas(token); const docs = new Map((await lista('docs')).map(d => [String(d.codigo || '').toUpperCase(), d])); const ctx = { pessoas: [...pessoas.values()].filter(p => p.fid), porMd5, docs };
    const sumiram = M.itens.filter(f => f.lixeira && porDrive.has(f.id) && !['sumiu_drive', 'desligado'].includes(porDrive.get(f.id).estado)); const freio = N.passouDoFreio(sumiram.length, vincs.length) && !(conf.freioLiberadoAte > agora());
    if (freio) { conta('freio'); await naFila({ motivo: 'freio', chave: 'freio ' + agora().slice(0, 13), nome: sumiram.length + ' arquivos foram para a lixeira do Drive', classe: 'sal', quantos: sumiram.length }); }
    let faltou = false;
    for (const f of M.itens) {
      if (f.pasta) { metaCache.delete(f.id); continue; } if (freio && f.lixeira) { faltou = true; continue; } if (!cabe()) { faltou = true; conta('ficou_para_depois'); continue; }
      try {
        const v = porDrive.get(f.id); f.local = f.lixeira ? null : await local(f); if (!v && !f.local) continue; if (N.ignorar(f)) continue;
        if (!v && f.local && ['pessoa', 'entrada'].includes(f.local.area) && !f.marca && textoPdf && /pdf$/i.test(f.mime || '') && f.tam <= N.MAX_APP) f.texto = await textoPdf(await drive.baixar(f.id)).catch(() => '');
        const r = N.doDrive(f, v, ctx); if (r.acao === 'nada') continue; feitos++;
        if (r.acao === 'fila') { await naFila(r); if (r.motivo === 'sumiu_drive') await vincular(f.id, { estado: 'sumiu_drive' }); }
        else if (r.acao === 'criar_app') { conta('entrou_no_portal'); if (gravar) { const buf = await drive.baixar(f.id), p = await criarPdoc({ driveId: f.id, nome: f.nome, tipo: r.tipo, classe: r.classe, fid: r.fid, buf, mime: f.mime }); await vincular(f.id, { chave: 'pdocs:' + p.id, modulo: 'pdocs', versao: '1', md5: f.md5, nome: f.nome, fid: r.fid, classe: r.classe, pasta: f.local.classe, origem: 'drive', estado: 'ok' }); if (r.avisar) await naFila({ ...r, motivo: r.avisar, chave: 'pdocs:' + p.id, pasta: f.local.classe }); } }
        else if (r.acao === 'nova_versao_app') { conta('nova_versao_no_portal'); if (gravar) await novaVersao(r.chave, f.id, f.nome); }
        else if (r.acao === 'repetido') { conta('repetido'); await vincular(f.id, { chave: r.chave, modulo: 'pdocs', repetido: true, md5: f.md5, nome: f.nome, fid: r.fid, classe: r.classe, pasta: f.local.classe, origem: 'drive', estado: 'desligado' }); }
        else if (r.acao === 'religar') { conta('religado'); const i = porItem.get(r.chave); await vincular(f.id, { chave: r.chave, modulo: i ? i.modulo : 'pdocs', versao: i ? i.versao : '1', md5: f.md5, nome: f.nome, fid: (i && i.fid) || '', classe: i ? i.classe : 'sal', pasta: f.local.classe || '', origem: 'app', estado: i ? 'ok' : 'desligado' }); }
        else if (r.acao === 'subir_classe') { conta('ficou_mais_restrito'); if (gravar) { const s = await db.doc(r.chave.replace(':', '/')).get(); if (s.exists) { for (const id of [s.data().arq, ...(s.data().hist || []).map(h => h.arq)].filter(Boolean).map(x => x.id)) await db.doc('pdocfiles/' + id).update({ classe: r.classe }); await mudarPdoc(r.chave.replace('pdocs:', ''), 'ficou mais restrito (pasta no Drive)', { classe: r.classe }); } await vincular(f.id, { classe: r.classe, pasta: r.pasta }); } }
        else if (r.acao === 'renomear_vinculo') { conta('renomeado'); await vincular(f.id, { nome: r.nome }); if (r.noApp && gravar) await mudarPdoc(r.chave.replace('pdocs:', ''), 'renomeado no Drive', { nome: r.nome }); }
        else if (r.acao === 'voltou') { conta('restaurado'); await vincular(f.id, { estado: 'ok' }); if (gravar) for (const q of (await db.collection('sync_fila').where('driveId', '==', f.id).get()).docs) if (q.data().motivo === 'sumiu_drive' && q.data().status === 'aberta') await q.ref.update({ status: 'feita', feitaEm: agora(), decisao: { op: 'voltou sozinho' } }); }
        else if (r.acao === 'nova_revisao') { conta('revisao_para_aprovar'); if (gravar) await novaRevisao(f, r, docs.get(r.codigo)); }
      } catch (e) { conta('erro'); conta('erro_' + String(e.code || (e.response && e.response.status) || 'x')); faltou = true; }
    }
    // só anda o marco quando tudo foi tratado; senão a próxima rodada relê (o que já entrou tem vínculo e não repete)
    if (gravar && !faltou && M.token) await cfgRef.set({ token: M.token }, { merge: true });
  }
  async function novaRevisao(f, r, d) {
    const buf = await drive.baixar(f.id), b64 = buf.toString('base64'), partes = Math.ceil(b64.length / PARTE) || 1, ref = db.collection('docfiles').doc(); await ref.set({ nome: f.nome, tipo: f.mime, tam: buf.length, partes, sha: crypto.createHash('sha256').update(buf).digest('hex'), em: agora(), por: 'Drive', completo: false, docId: d.id, rev: r.rev, restrito: !!d.restrito });
    for (let i = 0; i < partes; i++) await db.doc(`docfiles/${ref.id}/p/${i}`).set({ i, d: b64.slice(i * PARTE, (i + 1) * PARTE) }); await ref.update({ completo: true });
    await db.doc('docs/' + d.id).update({ pend: { rev: r.rev, data: agora().slice(0, 10), motivo: 'Arquivo colocado na pasta do Drive', por: 'Drive', aprovador: d.aprovador || '', em: agora(), arquivo: { id: ref.id, nome: f.nome, tipo: f.mime, tam: buf.length, sha: '' } }, atualizadoEm: agora() });
    await vincular(f.id, { chave: 'docs:' + ref.id, modulo: 'docs', versao: '1', md5: f.md5, nome: f.nome, fid: '', classe: 'doc', origem: 'drive', estado: 'ok' });
  }
  if (gravar) await cfgRef.set({ ultima: { em: agora(), contagens: c } }, { merge: true });
  return c;
}
