/* Termo de proteção de dados (LGPD) de quem já trabalha na empresa. Um texto só para o Portal do Aluno e para o portal da equipe.
   Mudou o texto? Aumente V: quem assinou a versão anterior é chamado a assinar a nova, e a antiga continua guardada com o texto da época.
   O candidato em admissão assina outro texto (LGPD_PADRAO, em admissao/comum.js). */
(() => {
  const V = 1, LIGADO = true; /* LIGADO = false: ninguém é chamado a assinar */
  const EMP = { nome: 'PREVINE INSTALAÇÃO E MANUTENÇÃO ELÉTRICA LTDA', cnpj: '03.052.261/0001-43', end: 'Av. Homero Leite, 198, Saudade, Barra Mansa - RJ', contato: 'rh@previneeletrica.com.br' };
  const TITULO = 'Termo de ciência sobre o uso dos meus dados pessoais';
  const TXT = `TERMO DE CIÊNCIA SOBRE O USO DOS MEUS DADOS PESSOAIS (Lei nº 13.709/2018 – LGPD)

Eu, {nome}, CPF {cpf}, trabalho na {empresa}, CNPJ {cnpj}, {end} ("Empresa"), e fui informado(a) de como ela usa os meus dados pessoais.

1. Quais dados. Identificação e documentos; endereço, celular e e-mail; dados bancários; dependentes; escolaridade, cursos e certificados; ponto, escala, faltas e atestados; exames ocupacionais (ASO); foto do rosto; e o registro das minhas assinaturas no aplicativo (data, hora e aparelho).

2. Para que servem. Cumprir o contrato de trabalho e as leis trabalhistas, previdenciárias, fiscais e de segurança; pagar salário e benefícios; controlar ponto, treinamentos, EPI e ferramentas; e liberar o meu acesso nas unidades dos clientes onde eu trabalho.

3. E-mail e celular. A Empresa usa o meu e-mail e o meu celular para avisos de trabalho, como documentos, treinamentos e EPI para assinar. O aviso pode chegar por e-mail, ligação, mensagem ou notificação do aplicativo. Eles não são usados para propaganda. Posso corrigir os dois no aplicativo e desligar a notificação no meu celular quando quiser.

4. Foto e ponto por foto. A foto que tiro no aplicativo vai para o meu cadastro e para a minha etiqueta de bloqueio. Ela também poderá ser usada no ponto por foto, para confirmar que sou eu que estou registrando o ponto. Se um sistema passar a comparar o meu rosto com essa foto, ela será tratada como dado biométrico, que a lei considera sensível: só servirá para confirmar quem registra o ponto, com acesso restrito, e a Empresa me avisará antes de começar.

5. Com quem são compartilhados. Só o necessário, com a contabilidade, a clínica de medicina do trabalho, órgãos públicos, bancos e empresas de benefícios, os clientes onde eu trabalho e as empresas que fornecem os sistemas usados pela Empresa, que podem guardar os dados em servidores fora do Brasil.

6. Por quanto tempo. Durante o contrato e, depois dele, pelo prazo que a lei exige. Só acessa quem precisa deles para trabalhar.

7. Meus direitos. Posso pedir para confirmar, ver e corrigir os meus dados, saber com quem foram compartilhados e pedir para bloquear ou apagar o que for desnecessário (art. 18 da LGPD). Falo com o RH da Empresa, em {contato}, e posso reclamar à Autoridade Nacional de Proteção de Dados (ANPD). Alguns dados não podem ser apagados porque a lei obriga a Empresa a guardar.

8. O que esta assinatura significa. Ela confirma que recebi estas informações. Se algum uso depender da minha autorização, a Empresa vai pedir à parte, e poderei dizer não ou mudar de ideia depois.

Li e entendi este termo.`;
  const cpfF = c => { const d = String(c || '').replace(/\D/g, ''); return d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : '(não informado)'; };
  const texto = p => { const v = { nome: String(p.nome || '').trim(), cpf: cpfF(p.cpf), empresa: EMP.nome, cnpj: EMP.cnpj, end: EMP.end, contato: EMP.contato }; return TXT.replace(/\{(\w+)\}/g, (m, k) => v[k] === undefined ? m : v[k]); };
  const hash = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(x => x.toString(16).padStart(2, '0')).join('');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /* texto na tela: o título de cada item em negrito */
  const html = t => String(t).split(/\n{2,}/).slice(1).map(p => { const m = /^(\d+\. [^.?]+[.?])\s([\s\S]*)$/.exec(p); return '<p style="margin:0 0 10px">' + (m ? '<b>' + esc(m[1]) + '</b> ' + esc(m[2]) : esc(p)) + '</p>'; }).join('');
  /* o que fica gravado: o texto inteiro que a pessoa leu, a assinatura e as provas de quem, quando e onde */
  const registro = async (p, img) => { const t = texto(p); return { versao: V, nome: String(p.nome || ''), texto: t, hash: await hash(t), img, em: new Date().toISOString(), ua: navigator.userAgent.slice(0, 200), tz: Intl.DateTimeFormat().resolvedOptions().timeZone || '', tela: screen.width + 'x' + screen.height }; };
  /* via assinada para imprimir ou salvar em PDF */
  const folha = (r, logo) => `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Termo de proteção de dados - ${esc(r.nome)}</title><style>@page{size:A4;margin:18mm 16mm}body{font:11pt/1.45 Arial,sans-serif;color:#111;margin:0;max-width:180mm}header{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #14213d;padding-bottom:8px;margin-bottom:12px;font-size:9pt}header img{max-height:44px}h1{font-size:13pt;margin:0 0 10px}p{text-align:justify}.a{margin-top:18px;break-inside:avoid}.a img{height:70px;display:block}.r{font-size:8.5pt;color:#444;word-break:break-word}</style></head><body><header>${/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(logo || '') ? `<img src="${logo}" alt="">` : '<b>PREVINE</b>'}<span style="text-align:right">${esc(EMP.nome)}<br>CNPJ ${EMP.cnpj}</span></header><h1>${esc(String(r.texto).split('\n')[0])}</h1>${html(r.texto)}<div class="a">${/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(r.img || '') ? `<img src="${r.img}" alt="Assinatura">` : ''}<b>${esc(r.nome)}</b><p class="r">Assinado no aplicativo em ${esc(new Date(r.em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }))} (horário de Brasília), depois de entrar com a própria senha. Versão ${esc(r.versao)} do termo. Impressão digital do texto (SHA-256): ${esc(r.hash)}. Aparelho: ${esc(r.ua)}.</p></div></body></html>`;
  const imprimir = (r, logo) => { const w = window.open('', '_blank'); if (!w) return false; w.document.write(folha(r, logo)); w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch (e) {} }, 400); return true; };
  /* quadro de assinatura com o dedo ou o mouse (o Portal do Aluno usa o dele, igual) */
  const quadro = box => {
    box.innerHTML = '<div style="border:2px dashed #b9c0cb;border-radius:12px;background:#fff;touch-action:none"><canvas style="width:100%;height:150px;display:block"></canvas></div><div style="text-align:right;margin-top:4px"><button class="btn ghost" type="button" style="padding:6px 12px">Limpar</button></div>';
    const cv = box.querySelector('canvas'), r = window.devicePixelRatio || 1; cv.width = cv.clientWidth * r; cv.height = 150 * r; const x = cv.getContext('2d'); x.scale(r, r); x.lineWidth = 2.4; x.lineCap = x.lineJoin = 'round'; x.strokeStyle = '#14213d';
    let des = false, pts = 0; const pos = e => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    cv.onpointerdown = e => { des = true; cv.setPointerCapture(e.pointerId); x.beginPath(); x.moveTo(...pos(e)); }; cv.onpointermove = e => { if (des) { x.lineTo(...pos(e)); x.stroke(); pts++; } }; cv.onpointerup = cv.onpointercancel = () => { des = false; };
    box.querySelector('button').onclick = () => { x.clearRect(0, 0, cv.width, cv.height); pts = 0; };
    return { vazio: () => pts < 12, img: () => { const o = document.createElement('canvas'), k = Math.min(1, 600 / cv.width); o.width = Math.round(cv.width * k); o.height = Math.round(cv.height * k); o.getContext('2d').drawImage(cv, 0, 0, o.width, o.height); return o.toDataURL('image/png'); } };
  };
  window.TERMO = { V, LIGADO, quadro, TITULO, texto, hash, html, registro, folha, imprimir };
})();
