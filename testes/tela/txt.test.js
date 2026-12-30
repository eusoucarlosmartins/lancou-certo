"use strict";
const XLSX = require("../../vendor/xlsx.full.min.js");
const { tela, assert, arquivo, planilha, linha } = require("./comum.js");
const mes = (nome, valor) => planilha(nome, linha(1, { valor }), linha(2, { conta: 730 }));

tela("o TXT sai com o conteúdo certo, letra por letra", {}, async p => {
  await p.plano();
  await p.confere(planilha("mes.csv", linha(1, { valor: "1.234,56" }), linha(2, { conta: 730, dia: "15" })));
  const t = await p.baixa("#baixar-txt");
  assert.equal(t.nome, "mes.txt");
  assert.equal(t.texto, "0001,20260902,720,10,1234.56,25,Fornecedor 1 de Papel 1\r\n0002,20260915,730,10,20,25,Fornecedor 2 de Papel 2\r\n\r\n");
  assert.ok((await p.texto("#txt-baixado")).startsWith("O TXT foi gerado"));
  assert.equal(await p.locator("#conferencia .principal:visible").count(), 1, "um botão verde só");
});

tela("avisa quando o TXT baixado ficou velho ou é de outra planilha", {}, async p => {
  const diz = () => p.texto("#txt-baixado");
  await p.plano();
  await p.confere(mes("a.csv", "10,00"));
  assert.ok(await p.isHidden("#txt-baixado"));
  await p.baixa("#baixar-txt");
  await p.confere(mes("a.csv", "12,00"));
  assert.match(await diz(), /desatualizado/);
  await p.confere(mes("b.csv", "11,00"));
  assert.match(await diz(), /outra conferência/);
  await p.troca(mes("b-corrigida.csv", "13,00"));
  assert.match(await diz(), /a\.txt, é de outra conferência/);
  await p.baixa("#baixar-txt");
  await p.troca(mes("b.csv", "14,00"));
  assert.match(await diz(), /b-corrigida\.txt, está desatualizado/);
});

tela("mudar só o mês não envelhece o TXT; outra aba do Excel, sim", {}, async p => {
  await p.plano();
  const livro = XLSX.utils.book_new(), cab = ["", "Vencimento", "", "", "Pago", "", "Fornecedor", "", "Histórico"];
  for (const [aba, v] of [["Um", 5], ["Dois", 6]]) XLSX.utils.book_append_sheet(livro, XLSX.utils.aoa_to_sheet([cab, ["0001", "02/09/2026", "720", "10", v, "25", "Loja", "de", "Papel"]]), aba);
  await p.confere(arquivo("duas.xlsx", Buffer.from(XLSX.write(livro, { type: "array", bookType: "xlsx" }))));
  await p.baixa("#baixar-txt");
  await p.confere(null, "varios");
  assert.ok((await p.texto("#txt-baixado")).startsWith("O TXT foi gerado"));
  await p.selectOption("#aba", { index: 1 });
  await p.confere(null);
  assert.match(await p.texto("#txt-baixado"), /outra conferência/);
});
