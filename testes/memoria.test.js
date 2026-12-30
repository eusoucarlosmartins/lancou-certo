"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../regras.js");

const contas = R.expande([["1", "1", "GRUPO", 1], ["10", "1.1", "Banco", 0], ["60", "1.2", "Difal", 0], ["61", "1.3", "Outra", 0], ["62", "1.4", "Mais uma", 0], ["70", "1.5", "Telefone", 0]]);
// cada linha: [conta, fornecedor, histórico, data]
const confere = (ls, memoria, edicoes = []) => R.confereCorrigida(
  ls.map(([conta, forn, hist, data], i) => ({ n: i + 2, c: [String(i + 1), data || "05/09/2026", conta, "10", `${i + 1},00`, "25", forn, "de", hist] })),
  R.MODELO_DA_CASA, contas, edicoes, { memoria });
const avisos = r => r.problemas.filter(p => p.tipo === "memoria");
const guarda = (ls, m = new Map()) => R.aprende(confere(ls, m), m);

test("mês seguinte: mesma conta passa, conta diferente avisa e sugere", () => {
  const { memoria, aprendidos } = guarda([["70", "Vivo", "Telefone - Parcela (3/6)"], ["60", "Loja", "Comissão de agosto"]]);
  assert.equal(aprendidos, 2);
  const r = confere([["70", "VIVO ", "telefone  - Parcela (4/6)", "05/10/2026"], ["61", "Loja", "Comissao de Setembro", "06/10/2026"]], memoria);
  assert.equal(r.reconhecidos, 2);
  assert.equal(avisos(r).length, 1);
  assert.deepEqual(avisos(r)[0].sugestao, { conta: "60", linhas: [3] });
  assert.equal(avisos(r)[0].itens[0].detalhe, "Antes, em 09/2026: 60");
  assert.equal(r.erros, 0);
  assert.equal(r.registros[1].debito, "61"); // sugere, não troca
  const corrigido = confere([["61", "Loja", "Comissao de Setembro"]], memoria, [{ id: 1, linhas: [2], campos: { debito: "60" } }]);
  assert.equal(avisos(corrigido).length, 0);
});

test("fornecedor ou histórico diferente não é comparado", () => {
  const { memoria } = guarda([["60", "Loja", "Papel"]]);
  assert.equal(confere([["61", "Loja B", "Papel"], ["61", "Loja", "Frete"], ["61", "Loja", ""]], memoria).reconhecidos, 0);
});

test("ajuda também quando a conta está vazia ou não existe", () => {
  const { memoria } = guarda([["60", "Loja", "Papel"]]);
  assert.deepEqual(avisos(confere([["", "Loja", "Papel"], ["999", "Loja", "Papel"]], memoria))[0].sugestao, { conta: "60", linhas: [2, 3] });
});

test("não aprende sequência suspeita, nem marcada como certa, nem linha sem histórico", () => {
  const ls = [["60", "F", "Difal"], ["61", "F", "Difal"], ["62", "F", "Difal"], ["70", "Vivo", "Fone"], ["70", "Vivo", ""]];
  const r = confere(ls), p = r.problemas.find(x => x.tipo === "sequencia");
  for (const x of [r, confere(ls, null, [{ id: 1, certo: R.chaveAviso(p) }])]) {
    const f = R.aprende(x, new Map());
    assert.equal(f.aprendidos, 1);
    assert.equal(f.fora, 4);
    assert.equal(f.memoria.size, 1);
  }
});

test("conta nova só substitui a lembrada depois de marcada como certa", () => {
  const { memoria } = guarda([["60", "Loja", "Papel"]]), ls = [["61", "Loja", "Papel", "05/10/2026"]];
  const aberto = confere(ls, memoria);
  assert.equal(R.aprende(aberto, memoria).aprendidos, 0);
  const aceito = confere(ls, memoria, [{ id: 1, certo: R.chaveAviso(avisos(aberto)[0]) }]);
  assert.deepEqual([...R.aprende(aceito, memoria).memoria.values()], [{ contas: ["61"], mes: "2026-10" }]);
});

test("guardar um mês antigo não apaga o mais novo", () => {
  const { memoria } = guarda([["60", "Loja", "Papel", "05/09/2026"]]);
  const r = confere([["61", "Loja", "Papel", "05/08/2026"]]);
  assert.deepEqual([...R.aprende(r, memoria).memoria.values()][0].contas, ["60"]);
});

test("duas contas no mesmo mês: aceita qualquer uma e não sugere", () => {
  const ls = [["60", "Loja", "Papel"], ["70", "Loja", "Papel"]], p = confere(ls).problemas[0];
  const { memoria } = R.aprende(confere(ls, null, [{ id: 1, certo: R.chaveAviso(p) }]), new Map());
  assert.equal(avisos(confere([["70", "Loja", "Papel"]], memoria)).length, 0);
  assert.equal(avisos(confere([["61", "Loja", "Papel"]], memoria))[0].sugestao, null);
});

test("conta lembrada que saiu do plano é ignorada", () => {
  assert.equal(confere([["61", "Loja", "Papel"]], new Map([...guarda([["60", "Loja", "Papel"]]).memoria].map(([k]) => [k, { contas: ["999"], mes: "2026-09" }]))).reconhecidos, 0);
});

test("o que é salvo não traz nomes, e lixo é ignorado", () => {
  const { memoria } = guarda([["60", "Loja Secreta", "Papel"]]), json = JSON.stringify(R.memoriaParaJson(memoria));
  assert.doesNotMatch(json, /secreta|papel/i);
  assert.deepEqual(R.memoriaDeJson(JSON.parse(json)), memoria);
  assert.equal(R.memoriaDeJson({ a: 1, b: ["x", "60"], c: ["2026-09"], d: ["2026-09", 5] }).size, 0);
  assert.equal(R.memoriaDeJson("lixo").size, 0);
});
