"use strict";
const SALVO = require("./salvo.js");
const { tela, assert, planilha, linha } = require("./comum.js");
const K = "conferencia-contabil:v1", DIA = 864e5;
const mes = () => planilha("mes.csv", linha(1), linha(2, { conta: 730 }), linha(3, { conta: 999 }), linha(4));
const guarda = (p, dados) => p.evaluate(d => { localStorage.clear(); for (const [k, v] of Object.entries(d)) localStorage[k] = v; }, dados);
const le = (p, k) => p.evaluate(k => localStorage.getItem(k), K + k);

for (const [versao, dados] of Object.entries(SALVO)) tela(`quem salvou na versão ${versao} não perde nada`, {}, async p => {
  await guarda(p, Object.fromEntries(Object.entries(dados).map(([k, v]) => [k, JSON.stringify(v, (c, x) => c === "quando" ? Date.now() : x)])));
  await p.reload();
  assert.equal(await p.inputValue("#empresa"), "Empresa Teste");
  await p.abre(mes());
  assert.ok(await p.isVisible("#ha-trabalho"));
  await p.confere(null);
  assert.ok(await p.isVisible("#mudancas"));
  assert.ok(!await p.isDisabled("#baixar-txt"), "a correção salva vale");
  assert.match((await p.baixa("#baixar-txt")).texto, /^0003,20260902,730,/m);
  if (dados[K + ":documentos"]) assert.equal(await p.docDe(3), "falta");
  // conta lembrada: o mesmo fornecedor em outra conta vira aviso
  await p.confere(planilha("outubro.csv", linha(1, { conta: 730 }), linha(2, { conta: 730 })));
  assert.match(await p.texto("#problemas"), /720/);
});

tela("recarregar, descartar correções e apagar tudo", {}, async p => {
  await p.plano();
  await p.confere(mes());
  await p.corrige(4, 730);
  await p.doc(2, "nota");
  assert.doesNotMatch(await le(p, ":documentos"), /Fornecedor|Papel/, "sem nomes");
  await p.reload();
  await p.confere(mes());
  assert.equal(await p.docDe(2), "nota");
  await p.click("#descartar");
  assert.match(await p.texto("#dialogo-texto"), /marcações de documento continuam/);
  await p.click("#dialogo-sim");
  await p.waitForTimeout(200);
  assert.equal(await p.docDe(2), "nota");
  await p.reload();
  await p.click("#t-trabalhos");
  await p.click("#apagar-trabalhos");
  await p.click("#dialogo-sim");
  await p.waitForTimeout(200);
  assert.deepEqual([await le(p, ":mudancas"), await le(p, ":documentos")], [null, null]);
  assert.ok(await le(p, ""), "o plano fica");
});

tela("duas abas abertas somam as marcações, sem tirar o foco", {}, async p => {
  await p.plano();
  await p.confere(mes());
  const q = await p.outraAba();
  await q.confere(mes());
  await q.locator('[data-doc="3"] select').focus();
  await p.doc(2, "nota");
  await q.waitForTimeout(400);
  assert.equal(await q.docDe(2), "nota");
  assert.equal(await q.evaluate(() => document.activeElement.closest("[data-doc]")?.dataset.doc), "3");
  await q.doc(3, "falta");
  await p.waitForTimeout(400);
  assert.deepEqual([await p.docDe(2), await p.docDe(3)], ["nota", "falta"]);
});

tela("navegador que não deixa salvar: avisa, pergunta antes de perder e destrava", { antes: () => { Storage.prototype.setItem = () => { throw new Error("cheio"); }; } }, async p => {
  await p.plano();
  await p.confere(mes());
  await p.doc(2, "nota");
  assert.match(await p.texto("#onde-docs"), /não deixou/);
  assert.ok(await p.isVisible("#em-correcao"));
  await p.click("#outra");
  assert.match(await p.texto("#dialogo-texto"), /também se perdem/);
  await p.click("#dialogo-sim");
  await p.waitForSelector("#em-correcao", { state: "hidden" });
});

const trabalho = (quando, x) => JSON.stringify({ id1: { empresa: "E", arquivo: "a.csv", mes: "2026-09", quando, folha: "", mapa: null, ...x } });
const correcao = q => trabalho(q, { edicoes: [{ id: 1, linhas: [2], campos: { debito: "1" }, motivo: "" }] }), marca = q => trabalho(q, { docs: { 2: "nota" } });
tela("dado danificado fica como está e é avisado; o de mais de 90 dias sai", {}, async p => {
  const hoje = Date.now(), C = correcao(hoje), M = marca(hoje);
  const caso = async (c, m) => { await guarda(p, { [K + ":mudancas"]: c, [K + ":documentos"]: m }); await p.reload(); await p.reload(); return [await le(p, ":mudancas"), await le(p, ":documentos"), await p.innerText("#recado")]; };
  let r = await caso(C.slice(0, -9), M);
  assert.deepEqual(r.slice(0, 2), [C.slice(0, -9), M]); assert.match(r[2], /correções salvas/);
  r = await caso(C, M.slice(0, -9));
  assert.deepEqual(r.slice(0, 2), [C, M.slice(0, -9)]); assert.match(r[2], /marcações/);
  r = await caso(correcao(hoje - 100 * DIA), M);
  assert.equal(r[0], null); assert.ok(r[1]); assert.equal(r[2], "");
});
