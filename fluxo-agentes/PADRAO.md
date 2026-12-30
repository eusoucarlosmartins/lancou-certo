# Fluxo de agentes padrão — base para todos os projetos do Carlos

Versão 1 · 29 de dezembro de 2026

Este repositório é público. Por isso, esta cópia não traz nomes de clientes nem as fontes pessoais do documento original. O que vale só para o Lançou Certo está em `projeto.md`.

---

## 1. Princípio central

Você define **objetivo, critério e aprovação**. Os agentes pesquisam, produzem e revisam em papéis separados. Nada é enviado, publicado, pago, apagado ou alterado em campanha sem sua aprovação.

Três modos de trabalho, escolhidos por tarefa:

- **Pergunta rápida** — resposta direta, sem montar fluxo.
- **Projeto com contexto** — trabalho recorrente, com base do projeto carregada.
- **Agente executor** — tarefa longa ou em lote roda em segundo plano e volta pronta para aprovar.

Nem toda tarefa merece vários agentes. Fluxo completo só quando há pesquisa + produção + revisão ou risco de dinheiro/reputação. Tarefa simples, resposta simples.

## 2. Prompt inicial padrão (copiar e preencher)

```
PROJETO: [nome do projeto/cliente]
OBJETIVO: [resultado esperado, em uma frase]
QUEM USA A ENTREGA: [Carlos / equipe / stakeholder / cliente final]
CONTEXTO: [produto, público, dores, proposta de valor, situação atual]
DADOS E FONTES: [arquivos, prints, planilhas, links — e o que cada fonte responde]
REFERÊNCIA: [exemplo aprovado do resultado esperado, ou o que evitar]
TAREFA: [o que fazer, em etapas numeradas]
REGRAS: [limites duros: formato, tamanho, tom, o que nunca fazer]
CRITÉRIO DE QUALIDADE: [como saber que ficou bom; nota mínima; o que reprova]
ENTREGA: [formato final: documento, planilha, vídeo, resumo com decisão]
APROVAÇÃO: preparar e mostrar antes de enviar/publicar/gastar.
```

Regras do prompt:

- Vocabulário específico do domínio, nada de "deixa bom": nomear técnica, formato, critério e exemplo.
- Etapas numeradas com critério por etapa, em vez de um prompt gigante. Uma etapa por vez, medir, avançar.
- Placeholder claro para os dados de entrada. Sem contexto do negócio preenchido, nenhum agente produz.
- Auditoria antes do plano: primeiro diagnóstico com evidência (print, painel, dado da fonte), depois proposta.
- Referência vira especificação estruturada antes de gerar peça nova — estrutura se reaproveita, conteúdo não se copia.

## 3. Papéis dos agentes

Papéis fixos do padrão (acionados conforme o projeto, não todos sempre):

1. **Coordenador** — planeja, divide, acompanha e consolida. Não executa tudo ele mesmo. É quem fala com você.
2. **Pesquisador** — duas frentes: soluções/ferramentas prontas e métodos/referências de mercado. Entrega com fontes, em tabela quando for dado.
3. **Produtor** — executa a peça: copy, criativo, relatório, planilha, código, automação.
4. **Revisor / juiz** — quem produz não aprova. Confere contra o brief, dados, claims e regras; pode mandar refazer. Nota mínima de entrega: 8/10.
5. **Custo (CFO)** — vigia tokens, ferramentas, verba e tempo. Modelo barato para triar/observar, modelo forte só para decidir/executar o que importa.

Papéis por função de negócio, quando o projeto pede: espião de concorrentes, estrategista, copywriter, designer, editor de vídeo, social media, gestor de tráfego, atendimento/comercial, operações (estoque, frete, pedidos), financeiro (faturas, caixa).

Cada especialista recebe só o briefing e as notas do passo anterior, com escopo estreito, e devolve resultado + registro do que achou.

## 4. Pipeline padrão (6 etapas)

1. **Objetivo e critério** — preencher o prompt inicial. Sem objetivo claro, não começa.
2. **Pesquisa** — dados próprios primeiro (painel, Search Console, avaliações, histórico), depois mercado/concorrentes. Saída: brief com fontes.
3. **Plano** — etapas, responsáveis, custo estimado e onde estão os pontos de aprovação. Priorizar pelo 80/20: o que concentra resultado primeiro.
4. **Produção** — em lote quando der (template aprovado + dados estruturados = lote consistente). Saída editável sempre que possível.
5. **Revisão** — passada separada do revisor: confere dado, preço, claim, formato e regra. Inclui, quando o risco justifica, **red team** (tentar derrubar o plano) e **pré-mortem** (imaginar que falhou e listar motivos).
6. **Entrega e registro** — resumo curto: o que andou, o que travou, o que espera sua decisão, com itens prontos para aprovar em um toque. Decisão tomada vira registro na base do projeto.

Pontos de conferência bloqueiam a etapa seguinte quando há divergência de pedido, estoque, nota, preço ou claim. Validar a entrada antes de gerar a saída.

## 5. Base de cada projeto ("cérebro")

Cada projeto recorrente tem uma base única que os agentes consultam, para você não reexplicar tudo:

- O que vende, para quem, proposta de valor, produtos e margens.
- Tom de voz, identidade visual (logo, paleta, tipografia, layouts de referência) e exemplos aprovados.
- Regras e proibições do projeto (arquivo de regras consultado em toda tarefa e correção).
- Decisões anteriores, resultados medidos e o que já foi testado.
- Procedimentos escritos das tarefas repetitivas (passo a passo do primeiro contato ao relatório).
- Acervo indexado por palavra-chave (vídeos, fotos, peças) para achar rápido.

Contexto enxuto e atualizado vale mais que contexto gigante: resumir saídas longas e manter um mapa do projeto.

Tarefa repetitiva vira **skill/procedimento nomeado** (pesquisa com fontes, brief de campanha, carrossel, relatório diário), não prompt reescrito do zero.

## 6. Segurança e permissões (não negociável)

- Nada enviado, publicado, pago, apagado ou alterado em campanha sem aprovação do Carlos. Agente prepara, Carlos decide.
- Nenhuma skill, plugin, conector ou código de terceiro entra sem revisão: ler o que faz, permissões que pede, para onde vão os dados, testar isolado. Popularidade não é revisão.
- Credencial nunca colada em chat. Cada integração com escopo declarado e revogável; leitura e diagnóstico primeiro, escrita só com aprovação.
- Dado de cliente e da operação: mínimo necessário, canal certo, nada de despejar base completa em ferramenta nova.
- WhatsApp/DM: só via oficial, com opt-in e janela de 24h respeitada; atendimento automático com identificação quando cabível, confirmação de pedido/preço pela fonte oficial e caminho fácil para humano. Agente coleta e calcula, humano fecha decisão de dinheiro.
- Avatar, voz ou imagem de pessoa real: só com consentimento e identificação de conteúdo sintético quando for anúncio.
- Foto/vídeo de produto gerado por IA: conferir rótulo e textos pequenos antes de subir.
- Tema fiscal: conferir na fonte oficial e validar com a contabilidade antes de usar em nota real.
- Teste de segurança só em sistema próprio ou com autorização por escrito.

## 7. Custo

- Cada papel/ferramenta com custo conhecido, tratado como folha de pagamento: ferramenta nova só entra se disser qual papel cobre ou substitui.
- Modo intensivo (muitos agentes) só para tarefa que justifica; registrar custo/tempo por etapa e comparar com o ganho.
- Economizar contexto: limpar saída bagunçada antes de ler, resumir histórico, caminho mais curto que funciona.
- Inventário antes de assinar: o que já está pago ou é gratuito cobre o quê.

## 8. Formatos de entrega padrão

- **Resumo de decisão**: o que andou, o que travou, o que espera decisão — com impacto em dinheiro e prioridade ("o que fazer primeiro").
- **Análise de dados**: leitura sênior, não só gráfico — o que cresceu, o que preocupa, causa provável e o que fazer.
- **Pesquisa**: tabela estruturada e exportável (planilha/CSV), campos definidos no prompt, fontes citadas.
- **Conteúdo**: peça-mãe desdobrada em formatos (Reels/Stories 1080×1920, carrossel 1080×1350), gancho nos primeiros segundos, legenda com primeira linha forte, CTA com urgência + redução de risco.
- **Relatório para stakeholder**: antes/depois, dado da fonte, texto pronto para enviar após aprovação.
- **Automação**: desenho antes → durante → depois, alerta só por exceção, registro do que entrou, saiu e onde travou.

## 9. O que foi descartado dos salvos (e por quê)

- "Códigos secretos" e prompt proibido que promete dinheiro rápido: sem mecanismo real.
- Empresa inteira com 100+ agentes e autonomia total sem supervisão: custo oculto de manutenção e risco.
- Engenharia reversa de software comercial, clone de rosto/voz/criador, burlar trial: risco jurídico e de conta.
- Prospecção/mensagem automática em massa: spam, bloqueio e LGPD.
- Números de demonstração de carrossel de venda (50 criativos de um prompt, nota de 61 para 84): usar a estrutura, nunca a promessa.
- Listas de ferramentas de 2023/2024: só a taxonomia por função fica; cada ferramenta é reconferida antes de entrar.

## 10. Como aplicar nos seus projetos

- **Criativos**: pesquisador levanta outliers e concorrentes → estrategista define pauta e embalagem (gancho, capa, promessa) → produtor gera em lote com template → revisor confere claim, rótulo e formato → você aprova antes de subir. Variedade antes de aumentar verba.
- **Relatório diário de e-commerce**: dado da fonte → leitura sênior com causa provável → resumo antes/depois pronto para stakeholder → você aprova o envio.
- **Mídia**: diagnóstico com evidência → prioridade por impacto em dinheiro → red team nas decisões de verba → nada alterado sem sua decisão.
- **Operações (frete, nota, estoque)**: validar entrada → conferir na fonte oficial → ponto de bloqueio em divergência → registro da confirmação de cada etapa.
- **Atendimento / WhatsApp**: triagem e coleta pelo agente, preço sempre da tabela oficial, handoff humano para fechar.
