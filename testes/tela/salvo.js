// O que versões publicadas deixaram no navegador, com dados inventados. Não mudar o que já está aqui:
// é assim que se sabe que uma versão nova ainda lê o trabalho de quem já usava. Se o formato mudar, juntar mais um.
// `quando` é a data em milissegundos; o teste troca pela de hoje, porque o prazo é de 90 dias.
"use strict";
module.exports = {
  "antes dos documentos": {
    "conferencia-contabil:v1": {"ativa": "Empresa Teste", "empresas": [{"nome": "Empresa Teste", "contas": [["1", "1", "ATIVO", 1], ["10", "1.1", "Banco A", 0], ["720", "1.3", "Luz", 0], ["730", "1.4", "Tel", 0]], "mapa": {"assinatura": "15livwh", "cabecalho": 0, "colunas": {"numero": 0, "data": 1, "debito": 2, "credito": 3, "valor": 4, "codHistorico": 5, "fornecedor": 6, "de": 7, "historico": 8}}}]},
    "conferencia-contabil:v1:contas": {"Empresa Teste": {"2:1dj1i87-46s6jd": ["2026-09", "720"], "2:1nwt7a0-4mzem1": ["2026-09", "730"], "2:1q4g7bi-1fqdn6p": ["2026-09", "730"], "2:1sc2v7c-83qslg": ["2026-09", "720"]}},
    "conferencia-contabil:v1:mudancas": {"9mgdv9-1xlvkrn": {"empresa": "Empresa Teste", "arquivo": "mes.csv", "mes": "2026-09", "quando": 1798672704265, "edicoes": [{"id": 1, "linhas": [4], "campos": {"debito": "730"}, "motivo": ""}], "folha": "1jhrp6h-19hbt2j", "mapa": {"assinatura": "", "cabecalho": 0, "colunas": {"numero": 0, "data": 1, "debito": 2, "credito": 3, "valor": 4, "codHistorico": 5, "fornecedor": 6, "de": 7, "historico": 8}}}}
  },
  "30/12/2026": {
    "conferencia-contabil:v1": {"ativa": "Empresa Teste", "empresas": [{"nome": "Empresa Teste", "contas": [["1", "1", "ATIVO", 1], ["10", "1.1", "Banco A", 0], ["720", "1.3", "Luz", 0], ["730", "1.4", "Tel", 0]], "mapa": {"assinatura": "15livwh", "cabecalho": 0, "colunas": {"numero": 0, "data": 1, "debito": 2, "credito": 3, "valor": 4, "codHistorico": 5, "fornecedor": 6, "de": 7, "historico": 8}}}]},
    "conferencia-contabil:v1:contas": {"Empresa Teste": {"2:1dj1i87-46s6jd": ["2026-09", "720"], "2:1nwt7a0-4mzem1": ["2026-09", "730"], "2:1q4g7bi-1fqdn6p": ["2026-09", "730"], "2:1sc2v7c-83qslg": ["2026-09", "720"]}},
    "conferencia-contabil:v1:documentos": {"9mgdv9-1xlvkrn": {"empresa": "Empresa Teste", "arquivo": "mes.csv", "mes": "2026-09", "quando": 1798672705328, "docs": {"3": "falta"}, "folha": "1jhrp6h-19hbt2j", "mapa": {"assinatura": "", "cabecalho": 0, "colunas": {"numero": 0, "data": 1, "debito": 2, "credito": 3, "valor": 4, "codHistorico": 5, "fornecedor": 6, "de": 7, "historico": 8}}}},
    "conferencia-contabil:v1:mudancas": {"9mgdv9-1xlvkrn": {"empresa": "Empresa Teste", "arquivo": "mes.csv", "mes": "2026-09", "quando": 1798672705328, "edicoes": [{"id": 1, "linhas": [4], "campos": {"debito": "730"}, "motivo": ""}], "folha": "1jhrp6h-19hbt2j", "mapa": {"assinatura": "", "cabecalho": 0, "colunas": {"numero": 0, "data": 1, "debito": 2, "credito": 3, "valor": 4, "codHistorico": 5, "fornecedor": 6, "de": 7, "historico": 8}}}}
  }
};
