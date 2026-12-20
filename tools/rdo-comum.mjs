// PREVINE · Robô do Portal RDO: partes comuns (login e arquivo restrito no Drive).
// Repositório público: nada aqui imprime usuário, senha, nomes, matrículas de pessoas, OMs ou horários.
import { google } from 'googleapis';
import { Readable } from 'node:stream';

export const URL0 = 'https://portalrdonovo.arcelormittal.com.br/';
const RAIZ = '0ACuRCZbhwVvDUk9PVA'; // drive compartilhado (mesmo dos JSON restritos do reprov-lista)
const PASTA = 'Robô RDO (restrito)';

// Contexto sempre no horário de Brasília: o portal calcula HN/HE/ADN pelo relógio do navegador.
export async function novoContexto(browser) {
  return browser.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', viewport: { width: 1600, height: 1000 } });
}

// Entra nas duas telas (Plataforma de Acesso Seguro + Login - Portal RDO). Uma tentativa só. Devolve true se o cabeçalho mostra "mat - mat".
export async function entrar(p, mat, dom = 'AMERICAS', local = 'AMERICAS') {
  const U = process.env[`RDO_${mat}_USUARIO`], S = process.env[`RDO_${mat}_SENHA`];
  if (!U || !S) { console.log(`Secrets RDO_${mat}_USUARIO/RDO_${mat}_SENHA não encontrados.`); return false; }
  await p.goto(URL0, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const ck = p.locator('#acceptCookie'); if (await ck.isVisible().catch(() => false)) await ck.click().catch(() => {});
  const user = p.locator('input[name="username"], input#input_1, input[type="text"]').first();
  console.log('login etapa 1 (tela inicial):', (await p.title().catch(() => '')).slice(0, 60));
  if (!(await user.count())) { console.log('login: tela diferente do esperado'); return false; }
  await user.fill(U);
  await p.locator('input[type="password"]').first().fill(S);
  const sel = p.locator('select').first(); if (await sel.count()) await sel.selectOption({ label: dom });
  await Promise.all([p.waitForLoadState('domcontentloaded').catch(() => {}), p.locator('input[type="submit"]').first().click()]);
  await p.waitForTimeout(15000);
  const txt = await p.locator('body').innerText().catch(() => '');
  console.log('login etapa 2 (após enviar usuário e senha):', (await p.title().catch(() => '')).slice(0, 60), '· 503:', /service unavailable|503/i.test(txt) ? 'sim' : 'não', '· tela do portal RDO:', /Login - Portal RDO/.test(txt) ? 'sim' : 'não', '· endereço:', new URL(p.url()).host + new URL(p.url()).pathname.slice(0, 40));
  if (/Login - Portal RDO/.test(txt)) {
    const caixa = p.locator('.sapMMessageBox, .sapMDialog').first();
    if (await caixa.isVisible().catch(() => false)) {
      const okb = caixa.locator('button').filter({ hasText: /^\s*(ok|ok, entendi|entendi|fechar|close)\s*$/i }).first();
      if (await okb.count()) { await okb.click(); await p.waitForTimeout(1000); }
    }
    await p.locator('#portal_rdo---login--selDomains').click({ timeout: 10000 }); await p.waitForTimeout(2000);
    await p.locator('.sapMSelectList li').filter({ hasText: local }).first().click(); await p.waitForTimeout(800);
    await p.locator('#portal_rdo---login--iptLogin-inner').fill(U);
    await p.locator('#portal_rdo---login--iptSenha-inner').fill(S);
    await p.locator('#portal_rdo---login--btnAccept').click();
    await p.waitForTimeout(8000);
    const t3 = await p.locator('body').innerText().catch(() => '');
    console.log('login etapa 3 (após o login do portal RDO):', (await p.title().catch(() => '')).slice(0, 60), '· 503:', /service unavailable|503/i.test(t3) ? 'sim' : 'não');
  }
  for (let k = 0; k < 12; k++) {
    await p.waitForTimeout(5000);
    if (new RegExp(`\\b${mat}\\s*-\\s*${mat}\\b`).test(await p.locator('body').innerText().catch(() => ''))) return true;
  }
  // diagnóstico sem dado pessoal: só a categoria do motivo aparece no log público
  const fim = (await p.locator('body').innerText().catch(() => '')) || '';
  const motivo = /service unavailable|503|indispon/i.test(fim) ? 'portal indisponível (503)'
    : /bloquead|locked|lockout/i.test(fim) ? 'conta bloqueada'
    : /expirad|expired|alterar a senha|trocar a senha|change.*password/i.test(fim) ? 'senha expirada ou troca pedida'
    : /inv[aá]lid|incorret|invalid|incorrect/i.test(fim) ? 'usuário ou senha recusados'
    : /Login - Portal RDO/.test(fim) ? 'continuou na tela de login sem mensagem conhecida'
    : 'tela desconhecida';
  console.log('login: motivo provável:', motivo, '· título:', (await p.title().catch(() => '')).slice(0, 60));
  return false;
}

// Nunca clicar em botões que gravam ou enviam, a não ser que o script peça de propósito (permitir=true).
const PERIGO = /salvar|gravar|enviar|gerar|excluir|remover|apagar|aprovar|reprovar|confirmar|finalizar|deletar/i;
export async function clicarSeguro(loc, rotulo, permitir = false) {
  const t = ((await loc.innerText().catch(() => '')) + ' ' + (await loc.getAttribute('title').catch(() => '') || '')).trim();
  if (!permitir && PERIGO.test(t + ' ' + rotulo)) throw new Error('bloqueado: botão de gravação/envio (' + rotulo + ')');
  await loc.click();
}

let drive, pastaId;
function driveApi() {
  if (drive) return drive;
  const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
  if (!sa.project_id) throw new Error('Segredo FIREBASE_SA não configurado.');
  const auth = new google.auth.JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/drive'] });
  return (drive = google.drive({ version: 'v3', auth }));
}
async function pasta() {
  if (pastaId) return pastaId;
  const d = driveApi();
  const q = `name = '${PASTA}' and mimeType = 'application/vnd.google-apps.folder' and '${RAIZ}' in parents and trashed = false`;
  const ex = (await d.files.list({ q, fields: 'files(id)', supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'drive', driveId: RAIZ })).data.files || [];
  if (ex.length) return (pastaId = ex[0].id);
  const r = await d.files.create({ requestBody: { name: PASTA, mimeType: 'application/vnd.google-apps.folder', parents: [RAIZ] }, fields: 'id', supportsAllDrives: true });
  return (pastaId = r.data.id);
}
// Grava (ou substitui) um arquivo na pasta restrita. conteudo: string ou Buffer.
export async function salvarRestrito(nome, conteudo, mimeType = 'application/json') {
  const d = driveApi(); const pa = await pasta();
  const body = Readable.from(Buffer.isBuffer(conteudo) ? conteudo : Buffer.from(String(conteudo)));
  const ex = (await d.files.list({ q: `name = '${nome.replace(/'/g, "\\'")}' and '${pa}' in parents and trashed = false`, fields: 'files(id)', supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'drive', driveId: RAIZ })).data.files || [];
  if (ex.length) { await d.files.update({ fileId: ex[0].id, media: { mimeType, body }, supportsAllDrives: true }); return ex[0].id; }
  const r = await d.files.create({ requestBody: { name: nome, parents: [pa] }, media: { mimeType, body }, fields: 'id', supportsAllDrives: true });
  return r.data.id;
}
export async function lerRestrito(nome) {
  const d = driveApi(); const pa = await pasta();
  const ex = (await d.files.list({ q: `name = '${nome.replace(/'/g, "\\'")}' and '${pa}' in parents and trashed = false`, fields: 'files(id)', supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'drive', driveId: RAIZ })).data.files || [];
  if (!ex.length) return null;
  const r = await d.files.get({ fileId: ex[0].id, alt: 'media', supportsAllDrives: true }, { responseType: 'text' });
  return r.data;
}
// Apaga arquivos que o próprio robô criou na pasta restrita (por exemplo, reconhecimentos antigos).
export async function apagarRestritos(filtro) {
  const d = driveApi(); const pa = await pasta();
  const fs = (await d.files.list({ q: `'${pa}' in parents and trashed = false`, fields: 'files(id,name)', pageSize: 1000, supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'drive', driveId: RAIZ })).data.files || [];
  let n = 0;
  for (const f of fs) if (filtro(f.name)) {
    try { await d.files.delete({ fileId: f.id, supportsAllDrives: true }); n++; }
    catch { try { await d.files.update({ fileId: f.id, requestBody: { trashed: true }, supportsAllDrives: true }); n++; } catch {} }
  }
  return n;
}

// Lista os arquivos da pasta restrita cujo nome começa com o prefixo (nome e id).
export async function listarRestritos(prefixo) {
  const d = driveApi(); const pa = await pasta(); let out = [], tk;
  do { const r = await d.files.list({ q: `'${pa}' in parents and trashed = false and name contains '${prefixo.replace(/'/g, "\\'")}'`, fields: 'nextPageToken,files(id,name,createdTime)', pageSize: 1000, pageToken: tk, supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'drive', driveId: RAIZ });
    out = out.concat((r.data.files || []).filter(f => f.name.startsWith(prefixo))); tk = r.data.nextPageToken; } while (tk);
  return out;
}
// Lê um arquivo binário (ex.: PDF) da pasta restrita; devolve Buffer ou null.
export async function lerRestritoBuffer(nome) {
  const d = driveApi(); const pa = await pasta();
  const ex = (await d.files.list({ q: `name = '${nome.replace(/'/g, "\\'")}' and '${pa}' in parents and trashed = false`, fields: 'files(id)', supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: 'drive', driveId: RAIZ })).data.files || [];
  if (!ex.length) return null;
  const r = await d.files.get({ fileId: ex[0].id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' });
  return Buffer.from(r.data);
}
// Lê um arquivo do Drive pelo id (ex.: PDF do de acordo gravado por outro robô); devolve { nome, buf } ou null.
export async function lerDrivePorId(id) {
  if (!/^[\w-]{10,}$/.test(String(id || ''))) return null;
  const d = driveApi();
  try {
    const m = (await d.files.get({ fileId: id, fields: 'name,mimeType', supportsAllDrives: true })).data;
    const r = await d.files.get({ fileId: id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' });
    return { nome: m.name, mime: m.mimeType, buf: Buffer.from(r.data) };
  } catch { return null; }
}
