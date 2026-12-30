"use strict";
const { tela, assert, pagina } = require("./comum.js");

for (const largura of [320, 390, 768, 1280]) tela(`página inicial em ${largura} px cabe na tela, também com letra dobrada`, { largura, abre: "index.html" }, async p => {
  assert.ok(await p.cabeNaTela());
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll("a.botao, nav a, .atalhos a, summary")]
    .filter(e => e.offsetParent && e.getBoundingClientRect().height < 43.5).map(e => e.textContent)), [], "área de toque pequena");
  await p.evaluate(() => { document.documentElement.style.fontSize = document.body.style.fontSize = "32px"; document.querySelectorAll("details").forEach(d => { d.open = true; }); });
  assert.ok(await p.cabeNaTela(), "letra dobrada");
});

tela("links da página inicial existem e a impressão sai sem botões", { abre: "index.html" }, async p => {
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('a[href^="#"]')].map(a => a.getAttribute("href")).filter(h => !document.querySelector(h))), []);
  await p.emulateMedia({ media: "print" });
  assert.ok(await p.locator(".promessa .botao").first().isHidden());
});

for (const [fim, alvo] of [["", "#t-resultado"], ["-extrato", "#passo-extrato"], ["-txt", "#passo-txt"], ["-documentos", "#passo-fechar"], ["-resumo", "#bloco-resumo"]]) {
  tela(`atalho #exemplo${fim} abre no lugar certo e não prende no exemplo`, { abre: "index.html" }, async p => {
    await p.locator(`.ferramentas a[href="conferir.html#exemplo${fim}"]`).click();
    await p.waitForSelector("#conferencia:not([hidden])");
    await p.waitForTimeout(200);
    const topo = await p.topo(alvo);
    assert.ok(topo > -1 && topo < 330, `topo em ${topo}`);
    assert.ok(await p.isVisible("#faixa-exemplo"));
    if (fim === "-extrato") assert.ok(await p.isVisible("#comparacao"), "extrato já comparado");
    assert.equal(await p.evaluate(() => localStorage.length), 0, "exemplo não salva nada");
    await p.reload();
    assert.ok(await p.isHidden("#conferencia"));
    await p.click(".volta");
    assert.equal(p.url(), pagina("index.html"));
  });
}
