# Lançou Certo

Confere a planilha de contas pagas contra o plano de contas, antes de importar na contabilidade. Versão de teste.

Tudo acontece no navegador: a planilha não é enviada para lugar nenhum. A conferência final é da pessoa responsável.

Leitura de Excel: SheetJS Community Edition 0.20.3, licença Apache 2.0 (`vendor/LICENSE`).


## Correções

Na conferência dá para trocar a conta e o histórico, marcar um aviso como certo e desfazer. O arquivo original nunca muda: a página gera uma planilha corrigida e uma lista do que mudou.

Testes: `node --test "testes/*.test.js"`
