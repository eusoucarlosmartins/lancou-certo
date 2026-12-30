---
name: publicar
description: Confere e publica uma mudança do Lançou Certo na página pública. Usar quando o Carlos pedir ou aprovar a publicação.
---

1. Rodar `node --test "testes/*.test.js"` (regras) e `node --test "testes/tela/*.test.js"` (tela, em navegador). Qualquer falha bloqueia. Se os de tela não puderem rodar por falta do Playwright, dizer isso ao Carlos: não contam como aprovados.
2. Conferir se o `revisor` aprovou esta versão do código, com nota 8 ou mais. Se o código mudou depois da nota, revisar de novo. Mudança só de texto dispensa o revisor.
3. Conferir em `git diff origin/main` se não há nome de cliente ou fornecedor, conta ou valor real, planilha, proposta comercial nem credencial.
4. Mostrar ao Carlos o que muda para quem usa, a nota e o que não foi verificado. Perguntar se pode publicar **esta** versão. Se ele já respondeu sim para ela, seguir.
5. Enviar para a `main`, sem forçar.
6. Confirmar que a publicação do GitHub Pages desse commit terminou com sucesso. Só então dizer que está no ar.
7. Avisar quem está com a página aberta: recarregar para usar a versão nova.
