/* Termo de proteção de dados (LGPD) de quem já trabalha na empresa. Um texto só para o Portal do Aluno e para o portal da equipe.
   É o documento FOR-RH-002 do modelo da Previne (Word e PDF gerados deste mesmo texto). Mudou o texto? Aumente V e inclua a revisão em REVS: quem assinou a versão anterior é chamado a assinar a nova, e a antiga continua guardada com o texto da época.
   O candidato em admissão assina outro texto (LGPD_PADRAO, em admissao/comum.js). */
(() => {
  const V = 1, LIGADO = true; /* LIGADO = false: ninguém é chamado a assinar */
  const EMP = { nome: 'PREVINE INSTALAÇÃO E MANUTENÇÃO ELÉTRICA LTDA', cnpj: '03.052.261/0001-43', end: 'Av. Homero Leite, 198, Saudade, Barra Mansa - RJ', contato: 'rh@previneeletrica.com.br' };
  /* quadro de controle. Os nomes são os responsáveis pelo documento, não um de acordo já dado */
  const DOC = { cod: 'FOR-RH-002', area: 'Recursos Humanos', unidade: 'Todas as unidades', elab: 'Linda Ananda Franco Feo', veri: 'Jaiane Campbell da Silva', apro: 'Gustavo Rogel de Almeida', elaborado: '29/12/2026' };
  const REVS = { 1: { rev: '000', data: '29/12/2026', mudou: 'Emissão inicial.' } };
  const codigo = r => (r && r.codigo ? r.codigo : DOC.cod) + ' · Rev. ' + (r && r.codigo ? r.rev : REVS[V].rev);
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
  const registro = async (p, img) => { const t = texto(p); return { versao: V, codigo: DOC.cod, rev: REVS[V].rev, nome: String(p.nome || ''), texto: t, hash: await hash(t), img, em: new Date().toISOString(), ua: navigator.userAgent.slice(0, 200), tz: Intl.DateTimeFormat().resolvedOptions().timeZone || '', tela: screen.width + 'x' + screen.height }; };
  /* via assinada para imprimir ou salvar em PDF, no modelo de documento da Previne: cabeçalho e quadro de controle em todas as páginas, títulos em faixa, texto justificado, retrato, margens de 2,5 cm em cima e 2 cm nas outras */
  const folha = (r, logo) => {
    const d = Object.assign({}, DOC, REVS[r.versao] || REVS[V], r.codigo ? { cod: r.codigo, rev: r.rev } : {}), quando = esc(new Date(r.em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })), img = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/, lg = [logo, (window.LOGO_PADRAO || {}).logo].find(x => img.test(x || '')) || '';
    const itens = String(r.texto).split(/\n{2,}/).slice(1).map(x => { const m = /^(\d+\. [^.?]+[.?])\s([\s\S]*)$/.exec(x); return { h: (m ? '<h2>' + esc(m[1].replace(/\.$/, '')) + '</h2>' : '') + '<p>' + esc(m ? m[2] : x) + '</p>', n: Math.ceil((m ? m[2] : x).length / 118) + (m ? 1.9 : .4) }; });
    /* separa em páginas pela quantidade de linhas (o quadro da assinatura conta como 9); o texto da Rev. 000 cabe em uma */
    const pg = [[]]; let n = 0; itens.concat([{ ass: 1, n: 9 }]).forEach(x => { if (n + x.n > 56) { pg.push([]); n = 0; } pg[pg.length - 1].push(x); n += x.n; });
    const cel = (k, v, c = 1) => `<th>${k}</th><td${c > 1 ? ` colspan="${c}"` : ''}>${v}</td>`;
    const cab = k => `<header>${lg ? `<img src="${lg}" alt="">` : ''}<div class="e">${esc(EMP.nome)}</div><div class="c">CNPJ ${EMP.cnpj}</div><div class="t">${esc(String(r.texto).split('\n')[0].replace(/\s*\(Lei.*$/, ''))}</div></header>
      <table class="q"><tr>${cel('Área do Documento', d.area)}${cel('Unidade', d.unidade)}${cel('Código', esc(d.cod))}</tr><tr>${cel('Elaborador', d.elab)}${cel('Verificador', d.veri)}${cel('Aprovador', d.apro)}</tr><tr>${cel('Data de elaboração', d.elaborado)}${cel('Data de revisão', d.data)}${cel('Nº da Revisão', esc(d.rev))}</tr><tr>${cel('Páginas', `${k + 1} de ${pg.length}`)}${cel('Revisão', `<b>REV.${esc(d.rev)}:</b> ${d.mudou}`, 3)}</tr></table>`;
    const ass = `<h2>Assinatura</h2><table class="q a"><tr>${cel('Nome', esc(r.nome))}</tr><tr>${cel('Assinado em', quando + ' (horário de Brasília)')}</tr><tr>${cel('Assinatura', /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(r.img || '') ? `<img src="${r.img}" alt="Assinatura">` : '')}</tr></table><p class="r">Assinado no aplicativo, depois de entrar com a própria senha. Impressão digital do texto (SHA-256): ${esc(r.hash)}. Aparelho: ${esc(r.ua)}.</p>`;
    return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(d.cod)} - Termo de dados pessoais - ${esc(r.nome)}</title><style>@page{size:A4 portrait;margin:0}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{margin:0;font:8.7pt/1.3 Arial,Helvetica,sans-serif;color:#111827}.pg{width:210mm;min-height:296mm;padding:25mm 20mm 20mm;position:relative;break-after:page;margin:0 auto}.pg:last-child{break-after:auto}
      header{text-align:center;margin-top:-15mm;border-bottom:1.5pt solid #14213d;padding-bottom:5px;margin-bottom:6px}header img{height:13mm;display:block;margin:0 auto 2px}.e{font-weight:700;font-size:9pt}.c{color:#6b7280;font-size:7.5pt}.t{font-weight:700;font-size:12.5pt;color:#1f4e9c;margin-top:2px}
      .q{width:100%;border-collapse:collapse;table-layout:fixed;margin-bottom:8px}.q th,.q td{border:.5pt solid #c9ced6;padding:2px 4px;font-size:7.5pt;text-align:left;vertical-align:middle}.q th{background:#f4f6f9;color:#6b7280;font-weight:400;font-size:6.5pt;width:12%}.q td{font-weight:700}.q td b{color:#1f4e9c}.q td[colspan]{font-weight:400}
      h2{background:#14213d;color:#fff;font-size:8.5pt;text-transform:uppercase;margin:6px 0 3px;padding:2px 6px}p{margin:0 0 3px;text-align:justify}.a th{width:18%}.a td{font-size:9pt}.a img{height:15mm;display:block}.r{font-size:6.5pt;text-align:left;color:#4b5563;word-break:break-word}
      footer{position:absolute;left:20mm;right:20mm;bottom:9mm;border-top:.5pt solid #c9ced6;padding-top:3px;display:flex;justify-content:space-between;font-size:7pt;color:#6b7280}@media screen{body{background:#e5e7eb}.pg{background:#fff;margin:10px auto}}</style></head><body>${pg.map((L, k) => `<section class="pg">${cab(k)}${L.map(x => x.ass ? ass : x.h).join('')}<footer><span>${esc(EMP.nome)} – CNPJ ${EMP.cnpj}</span><span>${esc(d.cod)} – Página ${k + 1} de ${pg.length}</span></footer></section>`).join('')}</body></html>`;
  };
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
  window.TERMO = { V, LIGADO, DOC, REVS, EMP, codigo, quadro, TITULO, texto, hash, html, registro, folha, imprimir };
})();
