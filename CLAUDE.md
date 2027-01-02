# Portal PREVINE — estado do projeto (atualizado em 27/11/2026)

Portal interno da PREVINE INSTALAÇÃO E MANUTENÇÃO ELÉTRICA LTDA (CNPJ 03.052.261/0001-43,
Av. Homero Leite, 198, Saudade, Barra Mansa – RJ). Dono: Gustavo Rogel de Almeida (gerente de operações).
Site: https://app.previneeletrica.com.br (GitHub Pages deste repositório: gustavoro-pre/previne).
Firebase: projeto `ferramentas-epi` (Firestore + Auth). Responder sempre em português do Brasil.

## Atenção
Mais de uma conversa pode estar mexendo neste repositório. Sempre `git pull --rebase` antes de editar e antes do push.

## Como publicar
1. Editar os arquivos. Se mexer em `ferramentas/index.html`, rodar `python3 build.py` (gera `treinamentos/index.html`).
2. Subir a versão do script na página (`adm.js?v=N`, `ficha.js?v=N`, `prop.js?v=N`…) e o cache em `sw.js` (`previne-vNN`; ver o número atual no `sw.js`).
   Arquivo novo de módulo: incluir também na lista `SHELL` do `sw.js`.
3. `git commit` + `git push` (main) publica no GitHub Pages em ~1 min.
4. Regras do Firestore (`firestore.rules`): depois do push, publicar no console do Firebase
   (aba Regras): buscar `https://app.previneeletrica.com.br/firestore.rules`, colar no editor e clicar em Publicar.
5. Rodapé dos commits: `Co-Authored-By: Claude …` e `Claude-Session: …` (como nos commits anteriores).

Testes locais: `/home/claude/test` (mock do Firebase `fbmock2.js`, scripts `t_*.py` com Playwright).
Servidor: `cd repo && python3 -m http.server 8766`. Libs do OCR para teste em `/home/claude/tess` (servir com `cors.py` na 8767).
Esses arquivos ficam só na sessão; numa sessão nova podem não existir.

## Regras do Gustavo (seguir sempre)
- Nunca digitar senhas dele. Tokens e chaves só ele coloca (GitHub Secrets ou no app). Criar contas, aceitar termos, pagar, 2FA e telas de permissão OAuth: ele faz ou aprova explicitamente.
- Confirmar antes de apagar algo de forma definitiva. No Google Drive, nunca mandar para a lixeira o que ele não pediu.
- Salários: só Gustavo, Thiago, Josilaine (e Cláudio quando tiver usuário) veem salários ou documentos com salário (`usuarios.verSalarios`). Ninguém mais.
- Mudança em dados de funcionário: só com OK explícito dele.
- Padrões e conteúdo de OS/ficha de EPI: nada vai para o portal sem ele aprovar.
- Conta Azul: mostrar a lista para aprovação antes de lançar qualquer coisa.
- Não usar envio pago de WhatsApp.
- Documentos internos seguem o modelo padrão: cabeçalho com logo, razão social, código, revisão, elaborado por, aprovado por; rodapé com código e página.
  Ficha cadastral: FOR-RH-001, elaborado por Gustavo Rogel de Almeida, aprovado por Claudio José de Almeida.

## Módulos (pastas)
- `kpi.js`: todo KPI abre a base. Ao criar um KPI novo, use `kpiAbre(kpi('Título', n), () => ['Como se chega ao número', [[nome, detalhe, valor, endereço], …]])`; a lista tem que fechar com o número. Use só os dados que a tela já leu, para não mostrar a mais do que o perfil pode ver. Em `indicadores/` o padrão é o `kpiG` (base embaixo do quadro).
- `ferramentas/` e `treinamentos/` (mesmo app; `build.py`), `aluno/` (portal do aluno), `indicadores/` (pessoas, folha, salários, horas, contracheques),
  `alocacao/`, `documentos/` (documentação ISO, `config/modelos`), `propostas/` (técnica e comercial em .docx), `admissao/`, `crm/` (só esqueleto, não publicado).
- `rel.js`: exportação Excel/PDF com cabeçalho padrão. `fb.js`: login e wrapper do Firestore. `index.html`: portal (avisos de de acordo, usuários).

- **Telas novas (redesenho, 01/2027)**: `ui.css` e `ui.js` na raiz são as peças comuns (`window.UI`: ícones, busca, listas, aviso com desfazer, janela, assinatura, leitor de QR, menus do celular, tablet e computador). Tela nova usa essas peças; não copiar estilo para dentro do módulo. Alvo de toque de 44 px ou mais, letra de 13 px ou mais, nada passa da largura da tela.
- `balcao/` (perfis admin, gerente, gestao, almox, tst; entra com `__MODULO='ferramentas'`): entregar EPI em 3 passos (pessoa, itens, assinatura), desfazer no mesmo dia, pendências, estoque, contagem e funções sem lista. Grava nas mesmas coleções e campos da tela antiga, que continua funcionando. A entrega vai num lote só (`DB.lote`) e o estoque muda por soma (`DB.mais`), para dois aparelhos não se atropelarem. Desfazer não apaga: marca `teste:true, desfeita:true` (todas as telas já escondem) e devolve ao estoque o que saiu (`baixa`). Contagem: `epis.cont.{geral|estoque} = {em, por, antes, qtd}`. Almoxarife entra direto no balcão; `/?areas=1` mostra as áreas.

- `pessoas/` (admin, gerente, gestao, rh, tst, almox): cadastro único de pessoas, na mesma coleção `funcionarios` e com os mesmos campos. Lista por situação (ativos, em admissão, em saída, desligados, falta dado) e ficha em abas; cada perfil vê na tela as abas da sua área. Cada grupo se edita sozinho e grava só o que mudou, com Desfazer. Links com a pessoa aberta: `pessoas/?f=ID`, `balcao/?p=ID`, `desligamento/?f=ID`, `admissao/?a=ID` e `?nova=1`, `ferramentas/?func=ID`. Em Ferramentas e Treinamentos, Cadastros → Funcionários leva para cá; a lista antiga (importar planilha, fichas em lote) fica em `ferramentas/?sub=funcionarios#cadastros`.

## Admissão (o que está pronto)
- Link do candidato (`admissao/enviar.html` + `cand.js`): dados da ficha de registro (CLT/eSocial) + documentos + assinaturas (LGPD, carta, OS/ficha/termo de EPI, PDFs anexados pelo RH).
- `admissao/ficha.js`: ficha cadastral em PDF (FOR-RH-001), conferência dos dados × documentos (OCR no navegador com tesseract.js),
  tela de de acordo (`?aprov=<id do envio>`), leitura automática da data do ASO (e apto/inapto) e da integração ao anexar.
- Envio à contabilidade (`envios_contab`): RH pede → e-mail e notificação para quem aprova (`config/admissao.aprovEmails`: Gustavo e Josilaine) →
  um deles dá o de acordo no portal (a ficha é refeita com o nome de quem aprovou e com salário) → o script do Google manda o e-mail na data/hora marcada.
- Adicional na abertura: sem adicional / insalubridade / periculosidade. Etapas salvam sozinhas ao mudar (salário só no botão).

## Script do Google (Apps Script, conta previneime@gmail.com)
Projeto "PREVINE - Backup do portal para o Drive" (abrir em script.google.com na conta do script).
A versão em uso está no editor do Apps Script; `tools/backup-drive.gs` neste repositório é uma cópia antiga.
A conta previneime só LÊ o Firestore (Viewer). Funções principais:
- `sincronizar` (a cada hora): pastas por pessoa no Drive e cópia dos documentos da admissão e da Documentação.
- `enviarContab` (a cada 5 min): pedidos de de acordo e e-mails à contabilidade (MailApp, 100 e-mails/dia, 25 MB).
  `doGet` = web app que devolve o status dos envios para o portal
  (endereço fixo em `admissao/adm.js`, função `envStatus`).
- `consolidarRH` / `consolidarMob`: cópia das pastas antigas de RH (BM, NOVATOS, RESENDE, e "11. Mobilização Documentos") para a pasta de cada funcionário.
  Logs no Drive (pasta DOCUMENTAÇÃO PORTAL): `_consolidacao_rh_log.json`, `_consolidacao_mob_log.json`.
- `lerDocsRH`: OCR dos documentos do RH (`_ocr_rh/`), para montar planilha de certificados, CPF e nascimento (revisar antes de gravar no portal).

Notificações no celular: `.github/workflows/push.yml` (a cada 5 min, 6h–20h) roda `tools/push.mjs` com o segredo `FIREBASE_SA`.

## Inventário das pastas antigas (novo, 27/11 noite) — substitui o OCR/cópias que estouravam a cota do Apps Script
- LEITURA no GitHub: `.github/workflows/drive-inv.yml` (de hora em hora o dia todo, uma rodada por vez, + ao dar push no script, ou manual) roda `tools/drive-inv.mjs` com a conta de serviço
  (`FIREBASE_SA`, escopo drive.readonly). Varre as pastas compartilhadas com a conta de serviço (ou `config/inventario.pastas`), lê PDF/imagem
  (pdftotext + tesseract), identifica a pessoa (CPF no texto > nome no caminho > nome no texto > pasta com nome de pessoa sem cadastro),
  o tipo (ASO, NR, integração, Take Care, Safety, CRC, ficha/termo de EPI, documentos pessoais, salário…), datas e validade,
  e grava em Firestore `drive_inv/{idArquivo}` (destino: pessoa / morto / morto_semcad / sem_id). Estado em `config/inventario_estado`.
  Repositório público: o log só mostra contagens.
- CÓPIAS no Apps Script: `tools/inventario.gs` (colar no projeto do script; `instalarInventario` = a cada 15 min; `pararRotinasAntigas` desliga
  lerDocsRH/consolidarRH/consolidarMob/refazerMob). 1 chamada runQuery por rodada; cópias com DriveApp.makeCopy (não gastam UrlFetch).
  Ativo → pasta da pessoa/RH ou Segurança/"Pastas antigas"; desligado → DOCUMENTAÇÃO PORTAL/ARQUIVO MORTO - EX-FUNCIONÁRIOS/NOME - CPF;
  sem cadastro → .../_SEM CADASTRO NO PORTAL/NOME; salário → subpasta "Restrito - salário". Planilha "Inventário de cópias (origem → destino)".
- Depende do Gustavo: (1) ativar a Google Drive API no projeto ferramentas-epi (console do Google Cloud); (2) compartilhar as pastas antigas
  (RH, SEGURANÇA DO TRABALHO, Mobilização…) com o e-mail da conta de serviço, como Leitor; (3) publicar a regra `drive_inv` do Firestore;
  (4) colar `tools/inventario.gs` no Apps Script e rodar `pararRotinasAntigas`, `instalarInventario`, `instalarMapa` e `instalarBackupBanco` (ou eu faço quando o navegador voltar).
- BACKUP DO BANCO: `backupBanco` (inventario.gs) todo dia às 2h → DOCUMENTAÇÃO PORTAL/_BACKUP DO BANCO/AAAA-MM-DD/<coleção>.json.
- TESTE ANTES DE PUBLICAR: `.github/workflows/teste.yml` (a cada push) roda `node --check` nos scripts e abre cada página (tools/teste-paginas.mjs); falha se houver erro de JavaScript.
- NOVOS MÓDULOS 27/11 noite: Alocação → aba Medição (alocacao/med.js; med_mes, med_cfg) e Carteirinhas (carteirinhas/; cart, cart_cfg).
- ESCOPO (27/11, 19h14): Gustavo vai compartilhar o Drive INTEIRO. Funcionário ativo → pasta dele; inativo → arquivo morto; lista de origens para excluir depois.
  Todo o resto → planilha "Mapa geral do Drive" (função `mapaGeral` em inventario.gs, `instalarMapa` = a cada 2 h): abas Pastas e Arquivos,
  com "O que fazer" e "Finalidade" para o Gustavo preencher. Sem gastar tokens do Claude nem a cota de UrlFetch.
- Conta de serviço não pode ser dona de arquivo em Drive de Gmail comum: por isso as cópias ficam no Apps Script (conta previneime).
- Google Workspace (conta nova @previneeletrica.com.br, Drive compartilhado) avaliado: vale a pena DEPOIS da limpeza das pastas.

## Pendências (27/11/2026, fim da tarde)
0. Regras do Firestore: publicar no console a regra nova `epi_separacao` (alerta de EPI da mobilização). Sem isso o cartão não aparece.
1. Cota diária do Apps Script (urlfetch) estourou em 27/11 ~14h30: travou a cópia "11. Mobilização" (3.283/5.663) e o OCR do RH (3.080/5.261).
   Quando renovar: terminar as duas, rodar `refazerMob`. Pastas sem destino na Mobilização (Gustavo viu o conteúdo):
   PEDREIRO (admissões jul/2026: Leandro F. de Paula está no portal; Jorge A. Q. de Barros, Tarciso A. da Silva Jr., Wellington J. da Silva e Renato R. Gonçalves não),
   CANCELADOS (6 pessoas que não estão no portal), DOCUMENTOS HANNA (certificados NR-34/12 assinados de funcionários ativos: copiar para a pasta de cada um).
   Proposta aguardando OK: copiar HANNA/Leandro para a pasta de cada um e criar pastas "ex-funcionário / sem cadastro" para o resto. Nada é apagado.
2. Cópia RH: os 21 "sem destino" são 15 certificados de integração de 25/03 (só 4 pessoas estão no portal: Davidson, Daniel Costa, Deivison, Francisco Justo)
   + 6 arquivos gerais (listas, CONTRATO NOVO BM, DADOS PARA RHID). Os 222 "sem registro" precisam ser listados pelo script.
3. OCR do RH: planilha de revisão entregue ao Gustavo (Revisao_OCR_RH.xlsx): 189 pessoas, CPF 187 (35 ambíguos), nascimento 187 (12 ambíguos),
   132 dos 167 do portal batem pelo CPF; NRs quase não aparecem nessas pastas (só 40 pessoas). Gravar no portal só o que ele aprovar.
   ESCOPO NOVO pedido pelo Gustavo: ler as pastas RH e SEGURANÇA DO TRABALHO inteiras e trazer TODOS os documentos dos funcionários atuais e dependentes:
   ASO, integração, Take Care, Safety, certificados, treinamentos, carteirinha CRC, documentos pessoais e de dependentes (só os válidos, de funcionários atuais).
   Depois de montado o banco de dados ele vai excluir essas pastas.
   USO DOS DOCUMENTOS ANTIGOS (pedido de 27/11, 17h40), depois de ler RH + SEGURANÇA DO TRABALHO e identificar cada documento por pessoa (CPF/nome):
   a) Termo de EPI antigo assinado: anexar como o termo válido do funcionário antigo. DISPENSA assinar um novo no portal (decisão do Gustavo, 27/11).
   b) Ficha de EPI antiga: lançar em `entregas` o que ele já recebeu (registro histórico, origem 'historico', SEM mexer no estoque). Ficha não vence.
      EPI que não existe mais no cadastro: lançar com o nome escrito na ficha (decisão do Gustavo, 27/11).
      SEMPRE guardar o arquivo original (ficha, termo, certificado) ligado ao registro e copiado para a pasta do funcionário no Drive,
      para fiscalização. As pastas antigas só podem ser apagadas depois que cada arquivo tiver sua cópia conferida.
   c) Treinamentos do sistema antigo: lançar em `treinamentos` (origem 'historico', com o certificado anexado). Todas as NRs ficam como histórico;
      as válidas recebem a validade (data do certificado + `validadeMeses` do tipo em `trein_tipos`, ou a validade escrita no certificado) para o controle de vencimento.
      Sem validade escrita no certificado: usar a validade padrão do tipo (`validadeMeses`) — aprovado pelo Gustavo em 27/11.
   ARQUIVO MORTO (pedido de 27/11, 17h51): todos os arquivos de funcionários que JÁ SAÍRAM (status desligados no _controle_backup / portal)
   vão para uma pasta separada "ARQUIVO MORTO - EX-FUNCIONÁRIOS/<NOME - CPF>" no Drive (cópia, nada apagado), e uma planilha de caminhos
   (origem → destino, id do arquivo, data da cópia, conferido S/N) para depois apagar as origens. Mesma planilha de inventário do item 3.
   IPAR: 12 IPARs convertidos para o layout Previne (IPAR-TRF-001…013, sem o 009; código antigo citado no controle de revisões) + modelo em branco,
   entregues em 27/11 para aprovação. Depois do OK: subir no Drive/Documentação junto com os padrões.
   META: a partir da semana de 30/11/2026 todo mundo passa a ser controlado pelo portal; a documentação antiga continua guardada.
   Tudo passa por planilha de revisão e OK do Gustavo antes de gravar (dado de funcionário).
4. Leitura de e-mail (conta previneime@gmail.com): ler os documentos de admissão que chegam (da contabilidade), gravar no cadastro do funcionário
   e marcar campos de assinatura do funcionário e da empresa (Gustavo ou Thiago assina). Precisa do navegador/Apps Script. Ainda não começado.
5. EAD: planilha dos 81 padrões (Drive, pastas PADRÃO <ÁREA>) feita como Sheets: https://claude.ai/artifact/B4tQ7WqExaitw9HsRs9nwF
   Carga = 40 s por página, mín. 15 min, máx. 2 h, arredondada para cima de 15 em 15. PO-TRF-001 com páginas estimadas (arquivo traz contagem errada).
   Gustavo vai preencher Área/Subárea/Função; depois cadastrar os padrões como cursos no EAD e programar por função.
6. RHiD, SOC e CRM: como antes (aguardando Gustavo / clínica / limite diário).
7. Antigas: e-mail das NFs, OAuth do Conta Azul, lista de papéis dos padrões, valor do plano de saúde, OS por função para as outras funções,
   separar o cinto dos kits da trefilaria, filtro de outliers em Folha/Salários, texto da carta-convite com salário visível para todo o RH.

## Feito em 28/11
- OCR do RH gravado no cadastro (aprovado pelo Gustavo 28/11): workflow `ocr-gravar.yml` (modo teste/gravar) + tools/ocr-gravar.mjs.
  Só preenche campo vazio (ASO/integração só se mais novos; ASO só se ainda no prazo de 12 meses). Origem em funcionarios/{id}.ocrRH; relatório em config/ocr_rh_gravacao.
  Resultado: 136 pessoas · nascimento 136 · CPF 2 · PIS 11 · ASO 128 · integração 46. NRs/certificados NÃO gravados (vão com o arquivo anexado, pelo inventário).
- Treinamentos do sistema antigo (trein-hist.yml / tools/trein-hist.mjs, modo teste/gravar): drive_inv → treinamentos/hist_<arquivo> (origem historico, arquivoDrive).
  1ª carga: 575 (integração 295, NR 140, outros 133, Take Care 7). Rodar de novo quando o inventário terminar (não duplica). Certificado: abre o original no Drive.
- Ficha/termo de EPI antigos (epi-hist.yml / tools/epi-hist.mjs): entregas/hist_<arquivo>_<linha> (origem historico, sem estoque/custo/troca) e funcionarios.termoEpi (origem historico).
  1ª carga: 1.670 linhas de 115 pessoas (899 ligadas ao cadastro de EPI, 771 com o nome da ficha), 123 termos; 112 fichas sem linha legível. Links do original no cadastro do funcionário.
- Auditorias de piso/cruzada (campo/, aba Auditorias, checklists SSTSF ST DD 0042), advertências e nota de promoção (avaliacao/). Regra nova a publicar: advertencias.

## Feito em 29/11
- Cache diário: tools/cache.mjs + cache.yml (04h23) gravam cache/<coleção>_<n> (gzip); fb.js DB.cached/cachedGet = foto do dia + mudanças (_upd) + lápides (apagados). Regras cache/apagados/drive_dec a publicar.
- Inventário do Drive: inv-feitos.json guarda a ficha leve de cada arquivo (lido, via texto/OCR, tipo, pessoa, destino); conferência das cópias por md5 no DOCUMENTAÇÃO PORTAL;
  lista interna em cache/drivelista (e drivesal, só verSalarios) com situação pode_excluir / aguarda_copia / conferir_manual / decidir. Não enviar a lista ao Gustavo (pedido dele).
- Medição/roleta: saídas da usina no meio da jornada — no almoço (janela 11h–14h, configurável) tolera 60 min, fora dele 15 min; o excesso vai SÓ para a lista de descontos do RH (não altera a medição) (med_cfg/geral: almIni, almFim, tolAlm, tolFora). Reimportar a roleta para recalcular. Aba Medição › "Descontos (saídas da usina)" = lista para o RH descontar (resumo por pessoa + por dia, exportável).
- Painel inventario/ (Arquivos do Drive): só contagens, lê config/inventario_estado (hist das rodadas → previsão de término) e config/roleta_imp. drive-inv continua sozinho (workflow dispara a próxima rodada) até terminar.
- Duplicados por md5 (principal = com dono, depois caminho mais curto; os outros 'duplicado' → 'pode_excluir' quando o conteúdo está no destino). Tipos novos: ROLETA, PONTO, MEDICAO, LISTA FUNCIONARIOS.
- roleta-drive.yml (seg–sex 06h17): pasta ROLETA - ARCELOR + drive_inv tipo ROLETA → med_mes (precisa compartilhar a pasta com a conta de serviço).
- inventario.gs (colado no Apps Script da previneime em 29/11 pelo navegador; gatilhos copiar 15 min, mapa 2 h, backup 2h): lê cache/drivelista (não o drive_inv); cópia prioriza ativos/admissão; Mapa geral ganhou a aba "O que apagar / copiar" (resumo por pasta, coluna Decisão do Gustavo). Blaze ativado em 29/11 (orçamento R$ 50, só alerta).
- Roletas importadas 29/11: 42 arquivos, 104.765 pessoa-dia, 2.235 dias com desconto.
- Arquivos do PC do Gustavo (pasta "PC PREVINE"): subir para o Drive (Google Drive para computador) numa pasta compartilhada com a conta de serviço; mesma leitura, sem tokens.
- Boletins de medição: bm-drive.yml (seg–sex 06h47) + tools/bm-drive.mjs → bm_import/{arquivo} (mês, pedido, centro, escopo, itens, total, ordens; revisões agrupadas por chave, atual = maior rev/mais recente). Pedidos › aba "Boletins encontrados" lança nos pedidos só com clique do Gustavo. E-mails (Zoho) ainda não lidos.
- Medição portalRDO pelo Drive: medicao-drive.yml (seg–sex 06h32) lê todos os CSV "Acompanhamento dos Apontamentos" visíveis e grava med_mes (importado 29/11: 10 arquivos, 19.674 pessoa-dia, nov/25–nov/26; há 1 lançamento com data em jul/2027). MEDC.medicao agora guarda he1/he2/he3/adn (min→h).
- Cruzamento medição × roleta: analise-med.yml → config/analise_med (por mês e unidade). Roletas antigas: o leitor pegava a coluna "Tipo Acesso" (número) em vez de "Descrição (Tipo Acesso)" e marcava tudo como negado — corrigido 29/11 e reimportado.
- Indicadores › Horas: botão "Medido × pago" (HE e noturno medidos × folha do mês, por pessoa; só quem vê a folha).
- 29/11 noite: drive-inv em 6 blocos (matriz shard 0–5, MODO=bloco; job publicar junta b0..b5 e publica; config/inv_blocos). Medição ganhou Sequência de OMs e Trocas de unidade (período de vários meses, exportáveis). fotos-cart.yml: 128 de 162 ativos com foto do Drive em cart/{id} (fotoRevisar=true).
- 30/11: Workspace da Previne reativado (Business Starter, flexível; 6 licenças automáticas, a tela de licenças está sem acesso — falta reduzir para 1 via suporte). Usuário sistemas@previneeletrica.com.br. Drive compartilhado "PREVINE – DOCUMENTAÇÃO" (id 0ACuRCZbhwVvDUk9PVA): sistemas@ (admin), conta de serviço firebase-adminsdk-fbsvc@ferramentas-epi.iam.gserviceaccount.com e previneime@gmail.com (administradores de conteúdo). Plano: mover DOCUMENTAÇÃO PORTAL para lá e copiar pelo GitHub em blocos.
- Acordo individual de banco de horas (minuta para análise): https://claude.ai/artifact/LavuAzNNsJtEsm2iddqf1d

## Lista de implementação (27/11 noite)
Planilha (Sheets) com 57 itens, prioridade, status e dependências: https://claude.ai/artifact/2e9JqJwpzFZfTF4kcp3eSH
Pedidos novos de 27/11 22h10:
- Alocação de OM → MEDIÇÃO HH: importar acompanhamento do portalRDO (siderurgia/trefilaria; aprovados, reprovados, enviados ao SAP, valor),
  roleta e ponto do RHiD; meta de medição por funcionário/local/OM (contrato fixo de HH; regra a confirmar com o Gustavo, ex.: 540 min/dia);
  painel medido × meta × trabalhado; quem falta lançar e quais dias; reprovados por funcionário; medido × trabalhado (roleta/ponto).
  Regras dele para apontamentos: sem HE buscar 540 min ou mais (30 min de tolerância + almoço); com HE, sem a tolerância.
- Segurança: imprimir carteirinha de bloqueio e CRC (aguardando o que a CRC precisa conter / modelo).

## Feito em 27/11 (noite)
- Alocação → aba Medição (med.js): importa acompanhamento do portalRDO (CSV, siderurgia+trefilaria juntos), roleta (xlsx, testada com a real) e ponto RHiD
  (genérico: batidas ou horas; ajustar ao arquivo real). Mapa do mês verde/laranja/vermelho/roxo, por funcionário, OM, local, faltam lançar, reprovados,
  previsto × realizado, medido × ponto × roleta. Tolerância 30 min e almoço 60 min em med_cfg/geral. Vínculo PN→funcionário em med_cfg/pn.
- Carteirinhas (novo módulo, gate ferramentas): etiqueta de bloqueio no modelo do Drive (telefone (24) 98855-7273, editável) e CRC guardada/impressa.
- Treinamentos: ficha de presença FOR-SST-002 com nº de verificação (listas_presenca/LP-AAAAMMDD-XXXXXX).
- Resumo semanal (segunda 7h, tools/vencimentos.mjs): NRs/externos 30 dias, CA 60 dias, experiência 45/90 dias → push para admin/gestão/gerente/TST/RH.
- Teste automático das páginas a cada push (teste.yml). Backup diário do banco (backupBanco no inventario.gs, depende do passo 4 do inventário).
- Carta-convite só para quem vê salários (UI + regra d/carta). Indicadores › Salários: filtro de valores fora da curva.
- Matriz por função (matriz/, gate treinamentos; matriz_funcao): proposta automática, revisão (gestor/TST) e aprovação (só admin; aprovar grava trein_tipos.obrig).
- Alocação: aptidão (NR obrigatória/NR-35) com badge "Não apto", filtro e justificativa ao programar (aptoJust).
- Ocorrências e ações (ocorrencias/, gate ferramentas): acidente, quase-acidente, NC, reclamação, auditoria; 5 porquês, ações, eficácia.
- Medição (28/11): importa a "LISTA DE FUNCIONÁRIOS – PREVINE – <MÊS>" (Drive › MEDIÇÕES, aba FUNCIONÁRIOS COM OM) → med_lista/{AAAA-MM}: matrícula AM, unidade, área, subárea, OM, status. Não lê salário. eSocial SST foi retirado a pedido do Gustavo.
- Tela inicial (28/11): 7 grupos (RH, Segurança do Trabalho, Operações, Financeiro, Comercial, Gestão, Portal do Aluno; GRUPOS/EXTRA no index.html; #g=<id>) e bloco "Assinaturas pendentes" no topo.
  Módulo assinaturas/ (ass.js): Para mim / Enviados por mim / Histórico, lendo treinamentos+aprov_lotes, docs, envios_contab, autorizacoes+decisoes, matriz_funcao (sem coleção nova).
- Checklists FOR-SST-101..129 (tools/checklists): semanais, marcação com X, leitor OMR (leitor.py; simulação 99,9%). Aguardando aprovação do Gustavo.
- 28/11 tarde: Medição mostra OM e base no mapa, letra da unidade em todo dia (cinza previsto, preta roleta) e amarelo quando fora da base. Indicadores › Pessoas: sexo (cadastro `sexo` ou estimado pelo 1º nome), % mulheres/homens, filtros sexo/faixa/função. Apadrinhamento (apadrinhamento/, coleção apadrinhamento) — aguardando o modelo do Gustavo.
- Regras novas a publicar: apadrinhamento, med_lista, campo, avaliacoes, med_mes, med_cfg, cart, cart_cfg, listas_presenca, matriz_funcao, ocorrencias, drive_inv, epi_separacao, admissoes/d/carta.

## Feito em 27/11 (tarde)
- Propostas: código SIG-AAAA-XXXXX (3 letras da sigla do cliente, ano, 5 números aleatórios), sem "Controle Previne"; canceladas fora da lista;
  botões Word e PDF (propostas/proppdf.js desenha o PDF a partir da mesma estrutura do PropDoc.build); todo texto justificado.
  Proposta ROLTH (RBI-2026-57820) passada para o portal.
- rel.js: botão "PDF do painel" automático em toda tela com .kpis (modelo REL-GER-002).
- Admissão da Mariane (TST): envio de teste apagado; data de admissão 01/12 mantida (envio real feito à contabilidade).
- EPI da mobilização: epi_separacao + cartão no painel de Ferramentas & EPI + badge "EPI x/y" na admissão.

## Feito em 30/11 (noite) — e-mails do Zoho e cadastro pelo extrato
- E-mails exportados do Zoho (gustavo.rogel@ e engenharia@): zips em Drive compartilhado › E-MAILS ZOHO. `emails-zoho.yml` (índice: 13.878 e-mails, cache/emails, config/emails_estado)
  e `emails-anexos.yml` (anexos separados em E-MAILS ZOHO/_ANEXOS: BOLETINS E HH (nome original, o bm-drive lê), CERTIFICADOS E DOCUMENTOS DE FUNCIONÁRIOS
  ("NOME - TIPO - data - arquivo"), DESLIGAMENTOS (RESTRITO), FINANCEIRO E NF, APONTAMENTOS, BRO; ~8.500 anexos). Planilha: E-MAILS ZOHO/_RESULTADOS/"Índice dos anexos dos e-mails.xlsx".
  Documentos válidos ainda NÃO foram lançados em treinamentos/cadastro (precisa OK do Gustavo). BRO: 317 e-mails — usar em 01/12.
- Financeiro × Conta Azul: NF-e de produto entram pela importação; faltam NFS-e/boletos (Flash, CIEE, Amil jun–set, Vidalclin, Safety World) e baixas (Actec, Flash jul). Nada lançado.
- funcionarios: +6 e +18 do extrato do 13º adiantado 11/2026 (codFolha, origem), CPF do Adriano Alvim. Área/subárea em branco. `func-extrato.yml` lê a lista de um JSON no Drive compartilhado.
- 01/12 madrugada: `emails-usar.yml` (trein/gap/desl/bmhh) — certificados dos e-mails → treinamentos/email_<md5> (137 gravados: 121 válidos, 16 histórico; aprovado pelo Gustavo 30/11 23h58);
  desligamentos → ARQUIVO MORTO (Drive compartilhado); "Funcionários nos boletins e HH (por mês).xlsx" e "Treinamentos esperados por funcionário.xlsx" em E-MAILS ZOHO/_RESULTADOS.
  Regra do Gustavo: todos com NR-06 e NR-12; NR-10 para eletricistas; cargos profissionais com certificado do curso (EAD conta como concluído).
- `emails-bro-contas.yml`: "BROs (número, contrato, valor, data).xlsx" (200 BROs, 182 com valor; lê o e-mail de autorização da ArcelorMittal: PEDIDO, Folha, BRO, VALOR, APROVADO DIA) e
  "Contas de fornecedores nos e-mails" (319). Conta Azul: lista para aprovação entregue (CIEE, Conta Azul, Sensus, Safety World, Vidalclin, Locaobra, FAW/Transobra, Casa do Construtor; baixas Actec).
  Flash: os e-mails da Prefeitura de SP não trazem valor — precisa do relatório da Flash. Já há lançamentos "Pago C6" (extrato) criados em 30/11: conferir duplicidade antes de lançar.
- 01/12 manhã: Conta Azul — lançados (aprovado pelo Gustavo 01/12 05h39) 34 contas a pagar na conta C6: CIEE 10 (vencimento estimado = e-mail + 10 dias), Conta Azul 2,
  Safety World 2, Vidalclin NF 8581, Locaobra 4, FAW/Transobra 4, Resende Aluguel 4, Sensus mar–set 7 (out ficou de fora: 2 "Pago C6" em nov). Fornecedores criados: CIEE-RJ, Conta Azul, Safety World, FAW, Resende Aluguel.
  Baixa: Actec parcela 2/12 (30/09). Actec 1/12 e 3/12 NÃO baixadas (sem prova / possível duplicidade com "Pago C6" de 29/10).
- trein-hist rodado de novo com o inventário completo: +2.926 treinamentos (certificados sem data entram com dataPendente, sem validade; vários NRs no nome = um registro por NR).
  Treinamentos esperados: 98 de 186 ativos completos; faltam NR-06 41, NR-12 32, NR-10 8, certificado de curso 60; 14 sem nenhum treinamento (os novos do extrato).
- 01/12 06h: tipos novos em trein_tipos (decisão do Gustavo): integracao_am (≥19/09/2025 indeterminada, antes 24 m; validadeIndeterminada), takecare (níveis 1–3, sem validade, campo nivel),
  safety (níveis 1–2), nr34 trabalho a quente 24 m, nr11 ponte rolante 24 m, nr18 construção civil 24 m, cert_prof (qualificação, histórico), escolaridade (sem controle).
  NR-01/NR-59 → desconsiderar=true (nada apagado). NR-05: 63 registros quase todos falsos (vieram de "Modelo 1.pdf" = formulário sindical, comprovantes) — aguardando o Gustavo. `trein-tipos.yml`.

## Feito em 02/12 — financeiro
- Frota e combustível (frota/, grupo Financeiro — decisão final do Gustavo 02/12; os custos de frota vão entrar nos KPIs financeiros depois; coleções veiculos, abastecimentos): NF-e de posto (placa/km lidos da observação da nota) e cupons (NFC-e) lançados com foto/placa/km;
  só notas a partir de 01/12/2026 (decisão do Gustavo; as 104 anteriores ficam no banco mas o app ignora). Km/L = km entre dois abastecimentos com km ÷ todos os litros do intervalo.
  window.__frotaImportar(lista, origem) para a rotina. Abastecimentos sem placa → "Para classificar".
- Resumo financeiro (financeiro/, coleções fin_resumo, fin_aprov): resumo do dia da rotina do Conta Azul + itens que aguardam o OK do Gustavo (Aprovar/Recusar).
  window.__finGravar / __finDecididos / __finMarcar. push.mjs avisa os administradores quando um resumo novo é gravado. Regras publicadas pelo Gustavo: veiculos/abastecimentos (02/12); fin_resumo/fin_aprov a publicar.
- Rotina financeira diária: tarefa agendada "Rotina financeira diária – Conta Azul" (08h51, todo dia, precisa do notebook; se fechado tenta de 30 em 30 min até 20h).
  Procedimento no Drive (previneime): "_ROTINA FINANCEIRA DIÁRIA - procedimento (Claude).md" (id 1l6aWP5tiRzKRRTJU5qMCJ6pEVn464vGW). Regra: recorrente lança sozinho; estranho vai para fin_aprov.
  E-mail nf@previneeletrica.com.br: acesso a liberar pelo Gustavo.

## Feito em 12/12 — robô do Conta Azul pela tela (sem notebook)
- `tools/ca-login.mjs`: login sozinho no Conta Azul (Secrets CA_USUARIO, CA_SENHA, CA_TOTP; código do 2FA gerado no script; 2 tentativas no máximo, depois para). Funciona no GitHub Actions.
- `tools/ca-contaia.mjs` + `.github/workflows/ca-contaia.yml` (Conta Azul - CONTA IA (Importações)), entrada `modo`:
  AGENDADO (main, 07h41 e 13h41, modo diario = executar + propor). Modos: olhar (só lê; plano em config_priv/contaia_plano) → propor (um lote pendente por vez em
  fin_aprov/contaia_<data>, aba Aprovações do Financeiro, só documentos novos para anexar) → executar (só lotes 'aprovado'; anexa ao lançamento
  os documentos que o Conta IA já ligou, pela própria função do botão "Anexar ao lançamento" (export da tela achado por acharFuncoes), e marca a extração como resolvida;
  estado em config_priv/contaia_estado; 3 falhas seguidas = para). Repetidos (mesmo fornecedor + valor + mesmo lançamento OU mesmo nº de NF): exclui o extra da caixa e fica um (OK geral do Gustavo 12/12). Não cria despesa. Regras = Passo 1b da rotina (duplicado: mesmo fornecedor+valor+parcela).
  12/12 (lote aprovado pelo Gustavo): 93 → 37 na caixa. Anexados 31, repetidos excluídos 25. Ficaram: 1 com lançamento inexistente (404, decidir na mão),
  30 sem vínculo para decidir, 6 NF-e (entram pelo "Gerar"). Estado em config_priv/contaia_estado guarda a chave (fornecedor|valor|parcela e |NF) dos anexados.
- SEM VÍNCULO (12/12): job `sv` do mesmo workflow (fila conta-azul, junto com fin-rotina, porque cada renovação troca a chave da API) roda tools/ca-sv-run.mjs + ca-sv.mjs:
  lê config_priv/contaia_plano e procura pela API oficial: mesmo fornecedor + valor + vencimento ±60 dias → "anexar" (parcelaId); fornecedor conhecido, categoria do histórico,
  até R$ 5.000, mês corrente → "criar" (Bradesco; engenheiros PJ → Inter); resto → "decidir" (motivo). Análise em config_priv/contaia_sv. Modo propor_sv → fin_aprov/contaia_sv_<data>
  (origem 'robô ca-contaia sv'). Aprovado: o job sv cria a despesa (estado.svCriados, marca "criando" antes de enviar) e o robô da tela anexa (estado.svFeitos) na rodada seguinte.
  NF-e de produto da caixa: as 18 notas importadas em 120 dias já têm compra gerada (tools/ca-gerar.mjs + ca-gerar.yml, só olhar); o robô acha a compra
  ("Compra de produto N (NFe …)") pelo nº da nota ou, sem número, pelo fornecedor + valor (nota inteira ou soma das parcelas) e propõe anexar à 1ª parcela.
  1º lote (12/12): 12 anexar (8 + 4 NF-e), 1 criar, 23 decidir (2 NF-e sem compra achada). Lote aprovado pelo Gustavo e executado 12/12 13h35 + 13/12 08h51: 13 de 13 (12 anexados + 1 despesa criada pela API e anexada); id de parcela da API = id da caixa (confirmado). Caixa 38 → 26 (1 com 404, 23 sem vínculo para decidir, 2 NF-e sem compra). O modo diario NÃO propõe sem vínculo novos (só propor_sv manual).
- 16/12: lote sv contaia_sv_202612161245 (3 anexar a "Pago C6" agrupado) aprovado e executado. Notas de compra: a lista da API começa na página 0 e a tela usa modifiedAfter
  recente (o robô agora junta 120/45/20/7 dias + a resposta da própria tela). ca-gerar MODO=propor → fin_aprov/nfe_gerar_<data> (22 sem compra: 20 compra, 2 não-compra 5916/5949).
  Assistente do "Gerar": Natureza da compra (Uso e consumo) → Produtos NF-e (Produto encontrado / Buscar / Novo produto / Material de Uso e Consumo; "Confirmar todos na pagina") → Concluir importação.
  Execução do Gerar AINDA NÃO feita (falta explorar a etapa Concluir; só depois do OK do Gustavo na lista). Folha nov/2026 e 13º (30/11) NÃO estão no Conta Azul: falta o extrato/relatório.
- 16/12 tarde — Gerar das notas de compra FEITO pelo robô (pedido do Gustavo: gerar todas, conferindo duplicidade): `ca-gerar.yml` modo `gerar` (entrada `max`) = r (plano, tela) → dup (`tools/ca-gerar-dup.mjs`, fila conta-azul: duplicidade por nº da NF / mesmo valor+fornecedor ou "Pago C6" em ±60 dias; categoria pelo histórico do fornecedor, postos → Combustíveis; config_priv/nfe_gerar_dup) → g (`tools/ca-gerar-exec.mjs`: Uso e consumo + Gerar Financeiro; produto: Buscar produto pelo nome/SKU já cadastrado, senão Novo produto (código já existente = usa o cadastrado pelo código), CSOSN 101, CFOP 1556; Concluir importação; Categoria de despesa; Salvar; para na 2ª falha seguida; config_priv/nfe_gerar_res; relatório em fin_aprov/nfe_gerar_<data>). `max=0` = só refaz o relatório.
  Resultado 16/12: 12 compras geradas (Compra de produto 1628–1639; vencimento = data da compra ou as duplicatas da NF; em aberto, sem baixa). Ficaram 10 (lista com motivo no portal): 3 o robô não conseguiu confirmar o produto, 3 fornecedor sem histórico de categoria, 1 possível duplicidade, 1 já lançada, 2 não são compra (5916/5949).
- CA_CODE (Secret) NÃO é o refresh token: tem 14 caracteres e é recusado como refresh e como código (era o código de autorização de 05/12, já usado).
  A chave renovável da API fica em config_priv/contaazul (renovada a cada rodada de fin-rotina). `ca-code-check.yml` confere de novo.

## Feito em 13/12 — Documentação: checklists e vínculos
- docs ganhou o campo opcional `vinc` = {areaIds, subIds, funcoes} (várias áreas, subáreas e funções; cadastro, detalhe, filtro, busca e lista mestra) e `verificador` (Verificado por). Regras do Firestore não mudam.
- Botão "Importar já aprovados" (só admin): lote de PDFs aprovados fora do portal ("CÓDIGO - TÍTULO - Rev000.pdf"); um arquivo = um documento vigente, com o PDF original (sem carimbo nem página extra).
  Elaborado/verificado/aprovado e data lidos do rodapé com pdf.js 3.11.174; pula códigos já existentes e arquivos fora do padrão.
- Checklists FOR-SST-101..126, 128, 130..132 Rev. 000 de 12/12/2026 (elab. Linda Ananda Franco Feo, verif. Karen Cristina de Souza Oliveira, aprov. Gustavo Rogel de Almeida) entram por esse botão;
  o PDF único com todos não entra (decisão do Gustavo 13/12). Checklists não são padrão/treinamento (não exigem área/subárea).
  Layouts 127 e 129 em tools/checklists ficam como estão; o leitor OMR ainda não tem 130–132.
- Página do QR dos formulários `doc/` (doc/index.html + doc/ver.js; link https://app.previneeletrica.com.br/doc/?cod=FOR-SST-105&rev=000[&f=1]): exige login com acesso ao módulo Documentação
  (consulta/editor; funcionário por matrícula não abre), abre sempre a revisão vigente do código, avisa "folha obsoleta" quando rev < vigente e avisa quando rev > vigente (não aprovada);
  revisões antigas só para editor/admin/gestão. Regra nova em firestore.rules (`docArqAtual`: consulta lê só o arquivo vigente ou o pendente) — publicada no console pelo Gustavo em 13/12.
  doc.js esconde o download de revisões antigas para quem só consulta. Checklists FOR-SST refeitos em paisagem sem "impeditivo" (zip novo vem do Claude Duet; a versão retrato nunca foi importada).

## Feito em 16/12 (noite) — conciliação bancária C6 e Inter pelo robô
- Tela: Outras contas › conta › aba PENDING_RECONCILIATIONS. API interna: lista POST goldengate/rest/private/reconciliations/v2/pending-reconciliations;
  conciliar POST goldengate/rest/private/reconciliations/v2 com [{bankStatement:{id,version}, matchEntries:[{id,version,type,entryType:'INSTALLMENT',valueComposition,date}]}];
  busca de lançamentos GET finance-pro-reader/v1/reconcilable-entries; desfazer DELETE goldengate/rest/private/reconciliations/{id}.
- `ca-concil.yml` (tools/ca-concil.mjs; modo lista → Drive restrito _concil_pendentes_<conta>.json; modo executar, conta c6|inter, via sugestao|busca, max) e
  `ca-concil-plano.yml` (tools/ca-concil-plano.mjs; plano + modo propor → fin_aprov/concil_<data> sem pagamentos a pessoas + planilha restrita no Drive compartilhado).
  Estado em config_priv/concil_estado. Só concilia valor igual, data ±10 dias, mesmo favorecido, um para um. Não cria lançamento.
- 16/12: C6 165 conciliados (935 → 770 pendentes), Inter 5 (665 → 661). O resto aguarda decisão do Gustavo.
- 17/12 (pedido do Gustavo: "Tudo que entrar pra conciliar"): `ca-concil.yml` agendado 07h46 e 13h46 (Brasília), todas as contas com pendência:
  lista → plano → executar (sugestão + busca) + lista nova → propor. Lista de decisão única em fin_aprov/concil_pendentes (resumo da rodada no topo; status volta a pendente só se a lista mudar);
  a planilha restrita guarda a coluna "Decisão do Gustavo" entre as rodadas. Contagens em config/concil_ultima. O "Pago C6" de 56.434,00 de 13/11 continua de fora.
- 17/12: 13º 2ª parcela 2026 lançado pelo ca-lote (189 líquidos, R$ 149.979,53, C6, venc. 18/12, em aberto; 22 favorecidos cadastrados pelo CPF). ca-lote aceita {dup, itens} e item com pessoa {cpf, nome}.

## Feito em 17/12 (noite) — rodadas das 5h e resumo diário das 6h (aprovado pelo Gustavo)
- Horários (Brasília): roleta-drive 04h40 e medicao-drive 04h45 (todo dia), ca-contaia 05h01 e 13h41, rdo-auto 05h03, ca-concil 05h06 e 13h46, resumo-diario 05h50 (espera até 06h00).
- Cada robô grava a rodada em config/rodadas.<robô> (tools/rodada.mjs: em, status ok/falhou/cancelado, contagens).
- resumo-diario.yml: job ca (fila conta-azul, tools/resumo-ca.mjs → config_priv/resumo_ca: NFS-e do mês e a receber da ArcelorMittal) + tools/resumo-diario.mjs:
  um e-mail da sistemas@ (Secrets SISTEMAS_SMTP_USUARIO / SISTEMAS_SMTP_SENHA, Zoho 465; o Gustavo cria) para o destinatário de _resumo_email.json ou _concil_email.json
  (Drive compartilhado, restrito). Blocos: rodadas (aviso se falhou/não rodou), notas fiscais, Portal RDO, faturamento 4200/4300/4100 por OM e funcionário (xlsx anexo),
  atestados (config/rhid_documentos; "sem dados" até existir), conciliação, RHiD (config/rhid_pendentes). Sem Secrets: não envia (prévia resumo-diario-<data>.txt no Drive restrito).
  O e-mail separado da conciliação saiu (concil-email.mjs apagado). Só esse resumo sai sem ok prévio.
- rdo-auto.yml + tools/rdo-dia.mjs: monta o lote de D-1 + pendentes de 7 dias (med_lista ativos com OM, roleta, RHiD em med_mes; sem HE = 540 min + almoço,
  com HE = horário da catraca) → lote-rdo-auto-<mat>.json; restrições → rdo-rascunhos-de-acordo-<data>.json (nunca enviado); rdo-lancar simular (escala 'auto' =
  a do último apontamento da pessoa na OM; RESULTADO = nome fixo sim-auto-<mat>-<data>.json); config/rdo_auto (historico, manhasOkSeguidas). lancar=false: SÓ SIMULA;
  ligar o lançamento só depois de 3 manhãs sem erro E novo ok do Gustavo.

## Feito em 28/12 — de quando é cada dado e relógio das atualizações (pedido do Gustavo 28/12)
- `atual.js` (chamado pelo `fb.js`): faixa abaixo do cabeçalho em todas as telas, com a data de cada fonte; na página inicial, a lista inteira para admin, gestão e gerente. Tela ou aba nova: acrescentar em `T`; fonte nova: em `F` e em `tools/atualizacoes.mjs`.
  O atraso é calculado no aparelho: se o robô parar, a tela avisa. Folha e contracheque só aparecem para quem vê salários.
- `tools/atualizacoes.mjs` grava `cart_cfg/atualizacoes` (só datas), a cada rodada do `atualizar.yml`.
- `tools/relogio.mjs`: dispara as rotinas de LEITURA que passaram da hora. Desde 23/12 a agenda do GitHub só dispara cada rotina umas 3 vezes por dia. Não dispara o que envia e-mail nem o que lança no Portal RDO ou no Conta Azul.
- `tools/planilha.mjs`: abre planilha com prazo (o `bm-drive` travava num arquivo todo dia desde 01/12). `tools/slk.mjs`: lê a roleta em .slk, como o RH salva.
- `roleta-drive.mjs` com `BUSCAR=sim` procura a roleta fora da pasta oficial. Desligado até o ok do Gustavo, porque acrescenta dias à lista de descontos do RH.
- Roleta automática (28/12, Gustavo: "Importar e segurar"): `roleta-drive.yml` com `BUSCAR: 'sim'` lê também a roleta que o RH salva na pasta dele (.xlsx e .slk). Antes de gravar, guarda na pasta restrita a cópia do mês (`copia-medicao-AAAA-MM-…`) e o registro do que troca ou apaga (`roleta-trocas-…`); arquivo que apagaria mais de 5% das passagens do período fica segurado; depois de gravar, lê de volta. `simular=sim` só conta.
- Descontos por saída da usina de 01/12/2026 em diante ficam segurados até o Gustavo conferir: `med_cfg/desc_rh` { segura: 'AAAA-MM-DD', ok: { 'pn|data': true } }; sem o documento, segura desde 01/12. Vale na aba Descontos e no e-mail semanal ao RH. Liberar só com a aprovação dele.

## Feito em 02/01/2027: validade dos CAs pela base oficial do dia (pedido do Gustavo: "Ligar todo dia")
- `caepi_update.py` (caepi.yml, uma vez por dia) lê a base que a consulta oficial do Ministério do Trabalho gera na hora (um download, sem consultar CA por CA). Se a base de hoje já entrou, a rodada seguinte não baixa de novo (`forcar=sim` baixa).
- O arquivo do FTP, parado em 16/07/2026, ficou de reserva: só entra se for mais novo que a base do app. CA suspenso ou cancelado em qualquer uma das duas bloqueia.
- Falhou ou veio incompleta: fica a última base boa. Com 2 dias de atraso a rodada falha de propósito, e a conferência diária dos robôs avisa.

## Subir padrão (02/01/2027)
- Botão em Documentação e em Treinamentos > Padrões → `documentos/padrao.html` (`padrao.js`). O aparelho lê o Word ou PDF e confere com `compara.js` (código, título, revisão, arquivo e texto) contra `padroes`, `docs` e o índice `docfiles/indice_padroes` (lista mestra + digital do texto). Sem IA.
- Já existe na mesma revisão ou em revisão mais nova: não sobe. Revisão nova, parecido ou novo: a pessoa confirma. Novo ou revisão nova → `docs.mascara.st='fila'`.
- `tools/padroes/robo.mjs` (`padroes.yml`, disparado pelo `relogio.mjs`): `mascarar.py` monta Word e PDF na máscara (`modelo/`), confere palavras e figuras e cria o `docs.pend`. `pend.etapa`: 'verificacao' → 'aprovacao'; `pend.aprovador` é sempre de quem é a vez (por isso o aviso do início e do celular funciona igual), `pend.final` é quem aprova no fim.
- Aprovado (`padrao: true`) → o robô leva para `padroes` com as subáreas; a revisão anterior fica no histórico. Título, área e vínculos novos de um padrão que já vale ficam em `pend.dados` até aprovar.
- Papéis: `config/documentos.papeis` { elabora, aprova, revisa } (nomes só no banco; editar em Documentação › Configurar). Técnico de segurança entra pelo cargo em elaborar e revisar. Quem elaborou não revisa nem aprova: travado na escolha (`padrao.js`), no botão (`podeAprovar` em `doc.js`) e no robô (`papelErrado` em `compara.js`).
- Lista mestra: nunca no repositório. Fica no Drive restrito (`base-de-conferencia-dos-padroes.json`) e o robô copia para o índice.
- `ui.css` e `ui.js` são os do redesenho, sem mudança.

## Início, pendências e menu por perfil (rascunho de 02/01/2027, branch menu-pendencias)
- `index.html` continua dono de MODS, EXTRA, GRUPOS, permissões, termo e usuários. `inicio.js` + `inicio.css` desenham o início novo por cima (Início, Pendências, Menu); `?antigo=1` abre o antigo e guarda a escolha no aparelho, `?antigo=0` volta, `?usuarios=1` abre só os usuários. Tirar o antigo 30 dias depois de publicar.
- `pendencias.js` é a conta única do que falta: `assinar` (usada também em assinaturas/), `area` (RH, Segurança, EPI, Empresa), `EPI` (usada também no Balcão e no Painel da gestão). Número de indicador vem de `contas.js`. Não fazer outra conta em outra tela.
- Tela nova: pôr em MODS ou EXTRA (permissão) e na lista MENU de `inicio.js` (nome, para que serve, ícone). Sem a segunda parte ela aparece mesmo assim, no grupo do GRUPOS.
- Perfil novo: PERFIL em `inicio.js` e PERFIS em `pendencias.js`. `superv` já está nos dois e só lê a própria ficha.
- Painel da direção saiu do menu: `direcao/` leva a `painel/#resumo` (resumo do mês em PDF); a tela antiga abre com `?antigo=1`. Em `indicadores/` ficou só a aba Pessoas.
- Endereços antigos valem: `#g=rh` abre o menu naquele grupo, `?areas=1` abre o menu. Almoxarifado continua começando no Balcão.

## Relatórios num lugar só (rascunho de 02/01/2027, branch relatorios)
- `relatorios/`: `lista.js` tem todos os relatórios (colunas, coleções, quem vê, filtros e a função que monta as linhas), sem tela nem leitura; `relatorios.js` desenha, lê e baixa pelo `rel.js`. Relatório novo = uma entrada em `R`. Número de indicador vem de `contas.js` e `pendencias.js`.
- `T` em `lista.js` são os que dependem de filtro ou conta da própria tela (folha, ranking, medição, matriz): o atalho leva com `?rel=<id do botão>&aba=<aba>` e `guia.js` (carregado por `fb.js`) abre a aba e destaca o botão.
- Quem vê: o mesmo da tela de origem. `window.__FB.papelEm(modulo)` é a conta de `papelNoModulo` para outro módulo. Salário não entra em nenhum relatório de `R`; custo de EPI só para quem já via em Ferramentas, Relatórios.
- Se uma coleção não carrega, o relatório não sai (nada pela metade). `?q=` e `?per=` abrem já filtrado.
- `rel.js`: `entregar` recebe o arquivo pronto (no celular, Enviar por WhatsApp ou Guardar); coluna com `soma: false` fica fora do Total.

## Uma lista só de funcionários (no ar desde 02/01/2027)
- Lista, filtros, ficha, saída, exclusão e PDFs da pessoa ficam em `pessoas/`. `pessoas/papeis.js` pede os PDFs à tela de Ferramentas aberta escondida (`#gerar-func=ID.os|ficha|termo|cracha`, `#gerar-cert=`) e monta o dossiê.
- Tarefas em lote continuam em Ferramentas, chamadas por Pessoas: `ferramentas/?tarefa=importar|documentos|crachas`. Ao fechar, volta para Pessoas. A lista filtrada vai em `sessionStorage.pessoasLista`.
- `ferramentas/?func=ID` e `?sub=funcionarios` levam a Pessoas; `?sub=usuarios` leva a `?usuarios=1`. Em Treinamentos, tocar na pessoa abre só a parte de treinamento (`fichaTrein`).
- `indicadores/?pessoa=ID`: folha e contracheques da pessoa, só para quem vê salários. Quem não abre Pessoas continua com a ficha antiga.
