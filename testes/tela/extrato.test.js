"use strict";
const { tela, assert, arquivo, planilha, linha } = require("./comum.js");
const mov = (dia, valor, texto) => `<STMTTRN><DTPOSTED>202609${dia}<TRNAMT>${valor}<MEMO>${texto}</STMTTRN>`;
const conta = (...l) => `<OFX><STMTRS><BANKID>1<ACCTID>98765<BANKTRANLIST><DTSTART>20260901<DTEND>20260930${l.join("")}</BANKTRANLIST></STMTRS></OFX>`;
const mes = planilha("mes.csv", linha(1, { conta: 730 }), linha(2, { credito: 11, dia: "03" }), linha(3, { dia: "04" }));
const UMA = arquivo("uma.ofx", conta(mov("02", "-10.00", "Tel <img src=x>"), mov("20", "-5.00", "SEGREDOBANCO")));
const DUAS = arquivo("duas.ofx", conta(mov("02", "-10.00", "a")) + conta(mov("03", "-20.00", "b")));

for (const largura of [1200, 390, 360]) tela(`comparação com o extrato em ${largura} px`, { largura }, async p => {
  await p.plano();
  await p.confere(mes);
  await p.setInputFiles("#arquivo-extrato", UMA);
  await p.waitForSelector("#extrato-lido:not([hidden])");
  assert.ok(await p.isVisible("#falta-conta") && await p.isHidden("#comparacao"), "pede a conta do banco");
  await p.click("#baixar-txt");
  assert.match(await p.texto("#dialogo-texto"), /falta indicar a conta/);
  await p.click("#dialogo-nao");
  await p.selectOption("#conta-banco", "10");
  const grupos = await p.texto("#grupos-extrato");
  assert.match(grupos, /SEGREDOBANCO/, "saiu do banco e não está na planilha");
  assert.match(grupos, /Fornecedor 3/, "está na planilha e não saiu do banco");
  assert.equal(await p.locator("#passo-extrato img").count(), 0, "texto do banco não vira HTML");
  assert.ok(await p.cabeNaTela());
  assert.match((await p.baixa("#baixar-txt")).texto, /^0001,20260902,730,10,10,25,Fornecedor 1 de Papel 1\r\n/, "o extrato não muda o TXT");
  assert.doesNotMatch(await p.salvo(), /SEGREDOBANCO|uma\.ofx/, "nada do extrato fica salvo");
  await p.troca(mes);
  assert.ok(await p.isVisible("#comparacao"), "segue depois de reenviar a planilha");
  await p.confere(planilha("outra.csv", linha(1)));
  assert.ok(await p.isHidden("#extrato-lido"), "some com outra planilha");
});

tela("extrato com duas contas, arquivo errado e tirar o extrato", {}, async p => {
  await p.plano();
  await p.confere(mes);
  await p.setInputFiles("#arquivo-extrato", DUAS);
  await p.waitForSelector("#conta-ofx");
  assert.ok(await p.isHidden("#comparacao"));
  await p.selectOption("#conta-ofx", "1");
  await p.selectOption("#conta-banco", "11");
  assert.match(await p.texto("#grupos-extrato"), /^Todos os pagamentos/);
  await p.click("#tirar-extrato");
  assert.ok(await p.isHidden("#extrato-lido"));
  await p.setInputFiles("#arquivo-extrato", mes);
  await p.waitForSelector("#recado:not([hidden])");
  assert.ok(await p.isHidden("#extrato-lido"));
});
