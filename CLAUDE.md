# Regras de trabalho

Responder em português simples. O padrão completo está em `fluxo-agentes/PADRAO.md`, e a base deste projeto em `fluxo-agentes/projeto.md`: leia a base antes de mudar qualquer coisa.

**Este repositório é público, em todas as branches.** Não entra nome de cliente ou fornecedor, plano de contas, planilha, valor real, proposta comercial nem credencial. Exemplos e testes usam só dados inventados.

## Escolher o modo

- **Pergunta ou tarefa simples:** responder ou fazer direto.
- **Fluxo completo:** quando muda uma regra de conferência, o TXT, a planilha corrigida ou o que fica salvo no navegador, porque há risco de lançamento contábil errado.

## Fluxo completo

A conversa principal coordena, passa um briefing curto a cada agente e consolida.

1. **Objetivo e critério:** o que muda, para quem e o que reprova. Se faltar algo que muda o resultado, perguntar.
2. **Pesquisa:** agente `pesquisador`, se faltar informação.
3. **Plano:** etapas, custo estimado e onde o Carlos aprova.
4. **Produção:** agente `produtor`, ou a conversa principal se for pequena.
5. **Revisão:** agente `revisor`, sempre separado de quem produziu. Mínimo 8/10. Abaixo disso volta à produção, no máximo duas vezes; depois, levar o impasse ao Carlos.
6. **Entrega e registro:** o que andou, o que travou e o que espera decisão. Atualizar decisões, nota e custo em `fluxo-agentes/projeto.md`.

## Aprovação obrigatória

- **Enviar para a `main` publica a página.** Só com um "sim" do Carlos para publicar aquela mudança, já pronta e revisada. "Construir" ou "avançar" não autoriza publicar. Usar o procedimento `/publicar`.
- Não enviar, apagar nem alterar nada fora do repositório sem aprovação para aquela ação.
- Não instalar skill, plugin, conector ou código de terceiro sem revisar e mostrar o que faz e quais permissões pede.
- Não pedir nem gravar credencial em chat ou arquivo.
- Tema fiscal ou contábil: quem decide é a contabilidade.
