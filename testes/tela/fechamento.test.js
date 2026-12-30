"use strict";
const XLSX = require("../../vendor/xlsx.full.min.js");
const { tela, assert, planilha, linha, varias } = require("./comum.js");
const cinco = () => planilha("mes.csv", linha(1), linha(2), linha(3, { conta: 999 }), linha(4), linha(5));
const totais = p => p.texto("#resumo-docs");

tela("marca documentos, filtra, aplica em grupo e desfaz", {}, async p => {
  await p.plano();
  await p.confere(cinco());
  assert.ok(await p.isDisabled("#baixar-falta"));
  await p.click("#aplicar-grupo");
  assert.equal(await p.texto("#erro-grupo"), "Escolha o documento.");
  await p.doc(2, "nota"); await p.doc(4, "falta"); await p.doc(5, "boleto");
  assert.equal(await totais(p), "Com documento 2 Falta documento 1 Não se aplica 0 Não marcados 2");
  assert.ok(await p.isDisabled("#baixar-txt"), "documento não libera o TXT");
  const falta = (await p.baixa("#baixar-falta")).bytes.toString();
  assert.ok(falta.includes("Fornecedor 3") && !falta.includes("Fornecedor 2"));
  await p.click("#filtro-docs label:nth-of-type(2)");
  assert.equal(await p.locator("#lista-docs tbody tr").count(), 2);
  await p.selectOption("#doc-grupo", "nao");
  await p.click("#aplicar-grupo");
  await p.click("#dialogo-sim");
  await p.waitForSelector("#feito-docs:not([hidden])");
  assert.equal(await totais(p), "Com documento 2 Falta documento 1 Não se aplica 2 Não marcados 0");
  await p.click("#desfaz-docs");
  assert.match(await totais(p), /Não marcados 2$/);
});

tela("o resumo em Excel sai com as três abas e as marcações", {}, async p => {
  await p.plano();
  await p.confere(cinco());
  await p.doc(4, "falta");
  assert.match(await p.texto("#previa-resumo"), /Há 1 erro em aberto/);
  await p.corrige(4, 730);
  assert.equal(await p.docDe(4), "falta", "corrigir mantém a marca");
  await p.baixa("#baixar-txt");
  assert.match(await p.texto("#previa-resumo"), /mes\.txt, com 5/);
  const w = XLSX.read((await p.baixa("#baixar-resumo")).bytes, { type: "buffer" });
  assert.deepEqual(w.SheetNames, ["Resumo", "Pagamentos", "Mudanças"]);
  assert.equal(w.Sheets.Pagamentos.I4.v, "Falta documento");
});

tela("a marca acompanha o lançamento quando a planilha é reenviada com linhas a menos", {}, async p => {
  await p.plano();
  await p.confere(cinco());
  for (const [n, t] of [[2, "nota"], [3, "nota"], [5, "boleto"]]) await p.doc(n, t);
  await p.troca(planilha("mes-2.csv", linha(1), linha(3), linha(4), linha(5)));
  assert.equal(await p.docDe(2), "nota");
  assert.equal(await p.docDe(3), "");
  assert.equal(await p.docDe(4), "boleto");
  assert.match(await p.texto("#feito"), /linha 3/, "avisa a marca que não achou lugar");
});

tela("lista de 300 mostra 200 por vez e continua rápida", {}, async p => {
  await p.plano();
  await p.confere(planilha("longa.csv", ...varias(300, i => linha(i))));
  assert.equal(await p.locator("#lista-docs tbody tr").count(), 200);
  await p.locator("#lista-docs > .botao").click();
  assert.equal(await p.locator("#lista-docs tbody tr").count(), 300);
  const t0 = Date.now();
  await p.doc(290, "falta");
  assert.ok(Date.now() - t0 < 3000, "marcar demorou");
});

for (const largura of [320, 390, 641, 768, 900, 901, 1024]) tela(`documentos cabem em ${largura} px`, { largura, altura: 800 }, async p => {
  await p.click("#ver-exemplo");
  assert.ok(await p.cabeNaTela());
  assert.ok(await p.evaluate(() => [...document.querySelectorAll("#passo-fechar .rolagem")].every(e => e.scrollWidth <= e.clientWidth)));
  await p.locator("#lista-docs select").first().selectOption("nota");
  assert.equal(await p.evaluate(() => localStorage.length), 0, "o exemplo não salva");
});
