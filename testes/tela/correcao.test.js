"use strict";
const { tela, assert, planilha, linha, varias } = require("./comum.js");
const foco = p => p.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(), s = document.querySelector("#situacao");
  return { nome: e.getAttribute("aria-label") || e.innerText.split("\n")[0], topo: r.top, base: r.bottom, faixa: getComputedStyle(s).position === "sticky" ? s.offsetHeight : 0 }; });

for (const [nome, o] of [["computador", {}], ["celular", { largura: 390, altura: 844 }], ["modo escuro", { tema: "dark" }]]) {
  tela(`exemplo: o que trava o TXT e o próximo erro (${nome})`, o, async p => {
    await p.click("#ver-exemplo");
    assert.ok(await p.isDisabled("#baixar-txt"));
    const erros = await p.locator("#problemas .problema.erro").count(), vistos = [];
    assert.ok(erros > 1);
    assert.equal(await p.locator("#txt-situacao li").count(), erros);
    for (let i = 0; i <= erros; i++) {
      await p.click("#proximo");
      const f = await foco(p);
      assert.ok(f.topo >= f.faixa - 1, "título escondido pela faixa: " + f.nome);
      vistos.push(f.nome);
    }
    assert.equal(new Set(vistos).size, erros);
    assert.equal(vistos.at(-1), vistos[0]);
    const antes = await p.locator("#problemas .problema").count();
    await p.locator('[aria-label^="Marcar como certo"]').first().click();
    assert.equal(await p.locator("#problemas .problema").count(), antes - 1);
    await p.click("#desfaz-ultima");
    assert.equal(await p.locator("#problemas .problema").count(), antes);
    assert.ok(await p.isHidden("#desfaz-ultima"));
    assert.ok(await p.cabeNaTela());
    await p.click("#sair-exemplo");
    assert.ok(await p.isHidden("#situacao"));
  });
}

for (const [largura, altura] of [[1280, 800], [360, 640], [844, 390]]) tela(`corrigir em lista longa não perde o lugar (${largura}x${altura})`, { largura, altura }, async p => {
  await p.plano();
  await p.confere(planilha("longa.csv", ...varias(300, i => linha(i, { conta: 9990 + i * 10 }))));
  await p.getByRole("button", { name: /^Mostrar mais/ }).first().click();
  for (const n of [280, 281]) {
    await p.corrige(n, 720);
    const f = await foco(p);
    assert.equal(f.nome, `Corrigir linha ${n + 1}`);
    assert.ok(f.topo >= f.faixa && f.base <= altura + 1, "foco fora da vista");
  }
  if (altura > 480) {
    await p.click("#desfaz-ultima");
    assert.equal(await p.getByRole("button", { name: "Corrigir linha 281", exact: true }).count(), 1);
  }
  assert.ok(await p.cabeNaTela());
});

tela("corrigir tudo libera o TXT, e a correção chega ao arquivo", {}, async p => {
  await p.plano();
  await p.confere(planilha("mes.csv", linha(1), linha(2, { conta: 999 }), linha(3, { historico: "" })));
  assert.ok(await p.isDisabled("#baixar-txt"));
  await p.corrige(3, 730);
  await p.click('[aria-label="Marcar como certo: Histórico vazio"]');
  assert.match(await p.texto("#txt-situacao"), /Você marcou esse aviso como certo/);
  await p.locator("#lista-mudancas li", { hasText: "Histórico vazio" }).locator("button").first().click();
  await p.locator("#problemas").getByRole("button", { name: "Corrigir linha 4", exact: true }).click();
  await p.fill("#novo-historico", "Conta de setembro");
  await p.click("#edicao-aplicar");
  const t = await p.baixa("#baixar-txt");
  assert.match(t.texto, /^0002,20260902,730,10,20,25,/m);
  assert.match(t.texto, /^0003,.*Conta de setembro/m);
});

tela("na impressão saem os problemas, sem botões nem links da tela", {}, async p => {
  await p.plano();
  await p.confere(planilha("mes.csv", linha(1, { conta: 999 })));
  await p.emulateMedia({ media: "print" });
  for (const s of ["#situacao", ".volta", "#passo-txt", "#passo-fechar", "#passo-plano"]) assert.ok(await p.isHidden(s), s);
  assert.ok(await p.isVisible("#problemas"));
});
