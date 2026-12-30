# Lançou Certo: base do projeto

Atualizado em: 30/12/2026

## O que é
- Página que confere a planilha mensal de contas pagas contra o plano de contas, antes da importação na contabilidade.
- Para quem lança as contas pagas e para quem recebe a planilha na contabilidade.
- Promessa: achar erro de conta, data e valor antes de importar, sem a planilha sair do computador.
- Fase: teste. No ar em https://eusoucarlosmartins.github.io/lancou-certo/

## Mapa
| Arquivo | O que faz |
|---|---|
| `regras.js` | Todas as regras, sem tela: leitura, conferência, correções, memória e TXT |
| `extrato.js` | Leitura do OFX e comparação com os pagamentos, sem tela |
| `fechamento.js` | Marcação de documentos e resumo para a contabilidade, sem tela |
| `app.js` | Tela e o que fica salvo no navegador |
| `index.html`, `inicio.css` | Página inicial: o que é, para quem e atalhos. Sem JavaScript |
| `conferir.html`, `estilo.css` | A ferramenta. Endereço com `#exemplo`, `#exemplo-extrato`, `-txt`, `-documentos` ou `-resumo` abre o exemplo no passo certo |
| `exemplo.js` | Dados inventados do "Ver com exemplo" |
| `testes/` | Regras: `node --test "testes/*.test.js"` |
| `testes/tela/` | Tela, em navegador de verdade (Playwright): `node --test "testes/tela/*.test.js"`. Mudança de tela pede teste aqui. `salvo.js` guarda o que versões publicadas deixaram no navegador |
| `vendor/` | Leitura de Excel (SheetJS), sem alteração |

## Regras e proibições
- A página não acessa a rede. Nada da planilha sai do computador.
- O arquivo original nunca muda. A página sugere, e quem troca é a pessoa.
- Data ou valor que pode ser lido de dois jeitos é erro, nunca adivinhado.
- TXT só sai sem erros. O que ainda é duvidoso pede confirmação antes de baixar.
- No navegador ficam planos de contas, colunas, correções, contas lembradas e marcações de documento (linha e tipo). A página não grava valores, e guarda fornecedor só em código. O nome do arquivo e o que a pessoa digita em histórico e motivo ficam em texto.
- Texto da tela: português simples, dizendo o que fazer.

## Decisões
| Data | Decisão | Por quê |
|---|---|---|
| 30/12/2026 | TXT visível como passo 4 | Quem usa não tinha como descobrir um endereço especial |
| 30/12/2026 | Sequência suspeita pergunta antes do TXT, mesmo marcada como certa | Contas em sequência que existem no plano não dão erro |
| 30/12/2026 | Texto acima de 120 caracteres só avisa | O limite do sistema contábil ainda não é conhecido |
| 30/12/2026 | Correções salvas por 90 dias, sem a planilha | Não perder trabalho e guardar o mínimo |
| 30/12/2026 | A memória só aprende quando a pessoa manda | Não repetir erro no mês seguinte |
| 30/12/2026 | Extrato OFX só compara e avisa; não corrige, não bloqueia o TXT e não fica salvo | Valor e data iguais não provam que é o mesmo pagamento |
| 30/12/2026 | Leitor de OFX próprio (`extrato.js`) | Biblioteca avaliada lia só UTF-8 e fazia mais do que o necessário |
| 30/12/2026 | Faixa presa no alto diz o que falta para o TXT; correção não tira a pessoa do lugar | Avaliação de UX: o botão do TXT ficava a seis telas do resultado |
| 30/12/2026 | Botão verde só no próximo passo; nenhum "certo" verde na situação | Verde ali daria confiança falsa: aviso pode continuar aberto |
| 30/12/2026 | Documento: quem marca é a pessoa; o resumo conta os não marcados e diz que não é aprovação | A página não vê os documentos, e a contabilidade decide quais servem |
| 30/12/2026 | CNPJ ou CPF que não confere é aviso, não erro; o número não é repetido na tela de avisos nem nos relatórios | Não vai para o TXT, e CPF é dado pessoal |
| 30/12/2026 | Página inicial no endereço principal; a ferramenta passou para `conferir.html` | Quem chega precisa entender o que é; o que está salvo no navegador continua valendo |
| 30/12/2026 | Página inicial só diz o que existe: sem cliente, número, preço ou depoimento | Fase de teste |
| 30/12/2026 | Testes de tela guardados no projeto e obrigatórios antes de publicar | Ficavam em pasta temporária e se perdiam com a sessão |
| 30/12/2026 | Plugin ECC avaliado e não instalado | Grande demais, sem nada de contabilidade, roda comandos sozinho e pode gravar trechos do que é lido |
| 30/12/2026 | Publicar exige um "sim" próprio | Os pacotes 2 e 3 foram ao ar sem essa pergunta |

## Em aberto
- Nome do sistema contábil, limite do histórico e importação do TXT em empresa de teste.

## Limites conhecidos
- Ao trocar o arquivo depois de apagar, incluir ou renumerar linhas, lançamentos muito parecidos ainda podem se confundir. É raro, mas confira as correções e as marcações de documento.
- A memória pode juntar números que parecem data, como "Contrato 10/25" e "Contrato 11/26".
- Extrato: compara só valor e data, não o nome; conta repetida no mesmo OFX é comparada uma por vez; ainda não testado com arquivo real de banco.
- TXT baixado: a página só lembra do último. Ao voltar a uma planilha já baixada, não mostra que o TXT dela já foi baixado; ao trocar o mês e reenviar com outro nome, deixa de dizer "não use".
- CNPJ e CPF: só a conta dos dígitos, sem consulta. Número sem os zeros do começo é aceito se fechar com eles; com isso, cerca de 1 em 100 números cortados pode passar. CNPJ que perdeu três ou quatro zeros do começo e é de filial 100 em diante é apontado mesmo certo. Lê uma coluna só.
- Se os dados salvos se danificarem, a cópia guardada só sai limpando os dados do navegador.
- Clicar em "Página inicial" fecha a planilha aberta; correções e marcações salvas continuam.
- CNPJ e CPF, aviso aceito e coluna trocada: se só houver esse aceite salvo, trocar para outra coluna não é lembrado; com a coluna desligada, o aceite aparece na tela, mas não na lista de mudanças baixada.
- Resumo: só reconhece o último TXT baixado, e só até recarregar, trocar de empresa ou abrir o exemplo.
- Não testado: Firefox, Safari, celular físico e importação em sistema contábil.

## Revisões e custo
| Data | O que | Nota | Custo |
|---|---|---|---|
| 30/12/2026 | Pacotes 1 a 3, já no ar | 6,5 (reprovado) | 1 agente, cerca de 4 min |
| 30/12/2026 | Correções, 2ª rodada | 7,0 (reprovado) | mesmo agente, cerca de 3 min |
| 30/12/2026 | Correções, 3ª rodada, mais a conferência final de 5b2ee9d | 8,3 (aprovado) | mesmo agente |
| 30/12/2026 | Comparação com extrato, 1ª rodada | 6,5 (reprovado) | 1 agente, cerca de 2 min |
| 30/12/2026 | Comparação com extrato, 2ª rodada | 8,7 (aprovado) | mesmo agente |
| 30/12/2026 | Avaliação de UX e de UI, com protótipo | sem nota | 2 agentes, cerca de 5 min |
| 30/12/2026 | Visual novo e pacote de uso, 1ª rodada | 7,4 (reprovado) | 1 agente, cerca de 3 min |
| 30/12/2026 | Visual novo e pacote de uso, 2ª rodada | 7,8 (reprovado) | mesmo agente, cerca de 3 min |
| 30/12/2026 | Visual novo e pacote de uso, 3ª rodada, commit 21aeb97 | 8,4 (aprovado) | mesmo agente |
| 30/12/2026 | Documentos e resumo do fechamento, 1ª rodada | 7,2 (reprovado) | 1 agente, cerca de 4 min |
| 30/12/2026 | Documentos e resumo do fechamento, 2ª rodada, commit 4124e2c | 8,5 (aprovado) | mesmo agente |
| 30/12/2026 | Documentos e resumo do fechamento, conferência final, commit c975c6d | 8,7 (aprovado) | mesmo agente |
| 30/12/2026 | Validação de CNPJ e CPF, 1ª rodada, commit e243bee | 7,4 (reprovado) | 1 agente, cerca de 3 min |
| 30/12/2026 | Validação de CNPJ e CPF, 2ª rodada, commit 9599925 | 8,7 (aprovado) | mesmo agente |
| 30/12/2026 | Página inicial, 1ª rodada, commit 3db78cf | 7,6 (refazer) | agente revisor |
| 30/12/2026 | Página inicial, 2ª rodada, commit 2495c8f; depois, só texto | 8,6 (aprovado) | mesmo agente |
