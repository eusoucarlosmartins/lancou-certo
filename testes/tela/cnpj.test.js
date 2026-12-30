"use strict";
const { tela, assert, arquivo, linha, CAB } = require("./comum.js");
const mes = (nome, ...numeros) => arquivo(nome, CAB.trimEnd() + ";CNPJ/CPF\n" + numeros.map((d, i) => linha(i + 1, { mais: ";" + d })).join(""));
const errado = () => mes("mes.csv", "11.222.333/0001-81", "123.456.789-08", "", "12.ABC.345/01DE-35");
const avisos = async p => Number((await p.texto("#resumo")).match(/Avisos (\d+)/)[1]);

tela("CNPJ ou CPF errado vira aviso, sem travar o TXT nem mostrar o número", {}, async p => {
  await p.plano();
  await p.abre(errado());
  assert.equal(await p.inputValue("#col-cnpjCpf"), "9", "sugere a coluna pelo título");
  await p.confere(null);
  const t = await p.texto("#problemas");
  assert.match(t, /CNPJ ou CPF que não confere/);
  assert.ok(!t.includes("123.456"));
  assert.equal(await avisos(p), 1);
  assert.ok(!await p.isDisabled("#baixar-txt"));
  await p.locator("#problemas button", { hasText: "Marcar como certo" }).click();
  assert.equal(await avisos(p), 0);
  assert.doesNotMatch(await p.salvo(), /12345678908|123\.456/);
  await p.reload();
  await p.confere(errado());
  assert.equal(await avisos(p), 0, "o aceite volta salvo");
});

tela("escolher não usar a coluna é lembrado, com e sem trabalho salvo", {}, async p => {
  await p.plano();
  await p.abre(errado());
  await p.selectOption("#col-cnpjCpf", "-1");
  await p.confere(null);
  assert.equal(await avisos(p), 0);
  await p.doc(2, "nota");
  await p.reload();
  await p.abre(errado());
  assert.equal(await p.inputValue("#col-cnpjCpf"), "-1");
  await p.selectOption("#col-cnpjCpf", "9");
  await p.confere(null);
  assert.equal(await avisos(p), 1);
});

tela("coluna trocada: avisa que mais da metade não confere", { largura: 390, altura: 844 }, async p => {
  await p.plano();
  await p.confere(mes("mes.csv", "1", "2", "3", "4"));
  assert.match(await p.texto("#problemas"), /Mais da metade/);
  assert.ok(await p.cabeNaTela());
});
