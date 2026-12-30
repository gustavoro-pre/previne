// PREVINE · Carteirinhas (CRC): exporta os ativos, as matrículas da ArcelorMittal e os treinamentos, para a conferência. SÓ LEITURA do banco.
// O arquivo vai para a pasta restrita do Drive. Repositório público: o log mostra só contagens.
import admin from 'firebase-admin';
import { salvarRestrito } from './rdo-comum.mjs';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA || '{}')) });
const db = admin.firestore(), so = v => String(v ?? '').replace(/\D/g, ''), pnOk = p => /^70\d{6}$/.test(p);
const F = []; (await db.collection('funcionarios').get()).forEach(d => F.push(Object.assign({ id: d.id }, d.data())));
const ativos = F.filter(f => (f.ativo !== false && f.situacao !== 'Desistiu') || f.situacao === 'Em admissão'), ids = new Set(ativos.map(f => f.id));
const TR = {}, EX = {}, CA = {}, tipos = [];
(await db.collection('treinamentos').get()).forEach(d => { const r = d.data(); if (!ids.has(r.funcionarioId)) return; (TR[r.funcionarioId] ||= []).push({ id: d.id, tipoId: r.tipoId || '', tipoNome: r.tipoNome || '', norma: r.norma || '', inicio: r.inicio || '', termino: r.termino || '', validade: r.validade || '', origem: r.origem || '', desconsiderar: !!r.desconsiderar, dataPendente: !!r.dataPendente, nivel: r.nivel || null }); });
(await db.collection('trein_ext').get()).forEach(d => { const r = d.data(); if (ids.has(r.funcionarioId)) (EX[r.funcionarioId] ||= []).push({ tipo: r.tipo || '', termino: r.termino || '', validade: r.validade || '' }); });
(await db.collection('cart').select('crc.validade', 'crc.numero').get()).forEach(d => { const c = d.data().crc; if (c) CA[d.id] = { validade: c.validade || '', numero: c.numero || '' }; });
(await db.collection('trein_tipos').get()).forEach(d => { const t = d.data(); tipos.push({ id: d.id, nome: t.nome || '', norma: t.norma || '', validadeMeses: t.validadeMeses || 0, obrig: t.obrig || [], ativo: t.ativo !== false, desconsiderar: !!t.desconsiderar }); });
const linha = f => ({ id: f.id, nome: f.nome || '', funcao: f.funcao || '', area: f.area || '', subareas: f.subareas || [], subarea: f.subarea || '', unidade: f.unidade || f.local || '', fixoSpot: f.fixoSpot || '', situacao: f.situacao || '', matAM: [...new Set(['matCliente', 'pn', 'matriculaAM'].map(k => so(f[k])).filter(pnOk))], matricula: f.matricula || '', admissao: f.dataAdmissao || f.admissao || '', demissao: f.dataDemissao || f.demissao || f.desligamento || '', asoData: f.asoData || '', asoValidade: f.asoValidade || '', altura: !!f.altura, quente: !!f.quente, crcPortal: CA[f.id] || null, treinamentos: TR[f.id] || [], ext: EX[f.id] || [] });
const out = ativos.map(linha).sort((a, b) => a.nome.localeCompare(b.nome, 'pt')), fora = F.filter(f => !ids.has(f.id)).map(f => { const l = linha(f); return { id: l.id, nome: l.nome, matAM: l.matAM, situacao: l.situacao, demissao: String(l.demissao) }; });
await salvarRestrito('crc-base-ativos.json', JSON.stringify({ geradoEm: new Date().toISOString(), tipos, ativos: out, fora }));
const mm = {}; out.forEach(a => a.matAM.forEach(m => mm[m] = (mm[m] || 0) + 1));
console.log('Ativos:', out.length, '· em admissão:', out.filter(a => a.situacao === 'Em admissão').length, '· com uma matrícula AM:', out.filter(a => a.matAM.length === 1).length, '· com mais de uma:', out.filter(a => a.matAM.length > 1).length, '· sem:', out.filter(a => !a.matAM.length).length, '· matrícula repetida:', Object.values(mm).filter(n => n > 1).length, '· inativos:', fora.length);
