# Lançou Certo

Confere a planilha de contas pagas contra o plano de contas, antes de importar na contabilidade. Versão de teste.

A página inicial é `index.html`; a ferramenta é `conferir.html`.

Tudo acontece no navegador: a planilha não é enviada para lugar nenhum. A conferência final é da pessoa responsável.

Leitura de Excel: SheetJS Community Edition 0.20.3, licença Apache 2.0 (`vendor/LICENSE`).


## Correções

Na conferência dá para trocar a conta e o histórico, marcar um aviso como certo e desfazer. O arquivo original nunca muda: a página gera uma planilha corrigida e uma lista do que mudou.

As correções ficam salvas só no navegador, por 90 dias, sem a planilha. Ao escolher o mesmo arquivo, a página retoma o trabalho.

Com **Lembrar estas contas**, a página guarda a conta de cada fornecedor e histórico, em código, e avisa no mês seguinte se algo mudar. Só sugere; quem troca é a pessoa.

## CNPJ e CPF

Se a planilha tiver uma coluna de CNPJ ou CPF, a página faz a conta dos dígitos, inclusive do CNPJ com letras, e avisa o que não confere. Não consulta a Receita, então não diz se o número existe nem de quem é.

## Extrato do banco

Depois da conferência, dá para escolher o extrato da conta em OFX e ver o que está na planilha e não saiu do banco, o que saiu e não foi lançado, datas diferentes e possíveis lotes. Compara só valor e data, e não muda nada. O extrato não é enviado nem salvo.

## Documentos e resumo

A pessoa marca qual documento tem de cada pagamento e baixa a lista do que falta. O resumo do fechamento é um arquivo de Excel para mandar à contabilidade; ele relata, não aprova. As marcações ficam salvas com as correções: só a linha e o tipo de documento.

Testes das regras: `node --test "testes/*.test.js"`

Testes de tela: `node --test "testes/tela/*.test.js"`. Precisam do Playwright com Chromium.
