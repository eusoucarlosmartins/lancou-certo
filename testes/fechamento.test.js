"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../regras.js"), F = require("../fechamento.js"), XLSX = require("../vendor/xlsx.full.min.js");

const contas = R.expande([["1", "1", "GRUPO", 1], ["10", "1.1", "Banco", 0], ["60", "1.2", "Luz", 0], ["61", "1.3", "Água", 0]]);
const M = R.MODELO_DA_CASA;
const l = (n, muda = {}) => {
  const c = [String(n), "05/09/2026", "60", "10", `${n}0,00`, "25", `Loja ${n}`, "de", "Papel"];
  for (const [i, v] of Object.entries(muda)) c[i] = v;
  return { n, c };
};
const dados = (linhas, docs = {}, edicoes = [], mais = {}) => ({ res: R.confereCorrigida(linhas, M, contas, edicoes, { mes: "2026-09" }), docs: F.validaDocs(docs), contas,
  empresa: "Empresa Modelo", arquivo: "contas.xlsx", aba: "", dia: "30/09/2026", txt: "", extrato: null, ...mais });
const campo = (d, r) => (F.resumo(d).find(x => x[0] === r) || [])[1];
const leva = (docs, antigas, novas, edicoes = []) => { const r = F.levaDocs(F.validaDocs(docs), edicoes, antigas, novas, M); return [F.docsParaJson(r.docs), r.docsPerdidos]; };

test("marcação salva: só entra linha e tipo conhecidos", () => {
  assert.deepEqual(F.docsParaJson(F.validaDocs({ 2: "nota", 3: "xis", "-1": "nota", a: "nota", 4: "falta" })), { 2: "nota", 4: "falta" });
  for (const ruim of [null, undefined, [], "x", 3]) assert.equal(F.validaDocs(ruim).size, 0);
});

test("resumo não aprova, conta os não marcados e soma por documento", () => {
  const d = dados([l(2), l(3), l(4)], { 2: "nota", 3: "falta" });
  assert.match(campo(d, "Situação"), /Nenhum erro em aberto\..*não é uma aprovação/);
  assert.equal(campo(d, "Documento: Nota fiscal"), "1 lançamento, R$ 20,00");
  assert.equal(campo(d, "Documento: Falta documento"), "1 lançamento, R$ 30,00");
  assert.equal(campo(d, "Documento não marcado"), "1 lançamento, R$ 40,00");
  assert.equal(campo(d, "Extrato do banco"), "Não foi comparado.");
  assert.match(campo(d, "Arquivo TXT"), /não tem registro de TXT/);
});

test("resumo mostra erro, aviso aceito, mudança e valor que não dá para ler", () => {
  const linhas = [l(2, { 2: "99" }), l(3, { 8: "" }), l(4, { 4: "1.234" })];
  const aviso = dados(linhas).res.problemas.find(p => p.tipo === "historico-vazio");
  const d = dados(linhas, { 4: "nota" }, [{ id: 1, certo: R.chaveAviso(aviso) }, { id: 2, linhas: [3], campos: { debito: "61" }, motivo: "" }]);
  assert.match(campo(d, "Situação"), /Há 2 erros em aberto/);
  assert.match(campo(d, "Erros em aberto"), /Conta débito não existe no plano \(linha 2\)/);
  assert.match(campo(d, "Total incompleto"), /R\$ 50,00, sem 1 lançamento/);
  assert.match(campo(d, "Documento: Nota fiscal"), /sem 1 lançamento com data ou valor/);
  assert.match(campo(d, "Arquivo TXT"), /não liberado/);
  assert.match(campo(d, "Mudanças feitas na página"), /1 célula/);
  const so = dados([l(3, { 8: "" })]);
  const aceito = dados([l(3, { 8: "" })], {}, [{ id: 1, certo: R.chaveAviso(so.res.problemas[0]) }]);
  assert.equal(campo(aceito, "Avisos marcados como certos"), "Histórico vazio (linha 3).");
});

test("a soma por documento fecha com o total, mesmo com data ilegível", () => {
  const d = dados([l(2), l(3, { 1: "31/02/2026" }), l(4, { 4: "x" }), l(5)], { 2: "nota", 3: "nota", 4: "falta" });
  const gs = F.contaDocs(d.res.registros, d.docs);
  assert.equal(gs.reduce((s, g) => s + g.total, 0), d.res.total);
  assert.equal(gs.reduce((s, g) => s + g.fora, 0), d.res.foraDoTotal);
  assert.equal(gs.reduce((s, g) => s + g.quantidade, 0), d.res.quantidade);
});

test("resumo do extrato: sem conta indicada não diz que comparou", () => {
  assert.match(campo(dados([l(2)], {}, [], { extrato: { arquivo: "x.ofx", comparacao: null } }), "Extrato do banco"), /não comparado/);
});

test("arquivo do resumo abre, com valor em número e nada como fórmula", () => {
  const d = dados([l(2, { 6: "=1+1\x01" }), l(3, { 2: "99" })], { 2: "nota" }, [{ id: 1, linhas: [2], campos: { debito: "61" }, motivo: "=2" }]);
  const w = XLSX.read(F.planilha(d, XLSX), { type: "array", cellFormula: true, cellNF: true });
  assert.deepEqual(w.SheetNames, ["Resumo", "Pagamentos", "Pontos", "Mudanças"]);
  for (const s of w.SheetNames) for (const [k, c] of Object.entries(w.Sheets[s])) if (k[0] !== "!") assert.equal(c.f, undefined);
  const p = w.Sheets.Pagamentos;
  assert.equal(p.D2.v, "=1+1 ");
  assert.equal(p.E2.v, 20);
  assert.equal(p.F2.v, "61 Água");
  assert.equal(p.I2.v, "Nota fiscal");
  assert.equal(p.I3.v, "Não marcado");
});

test("lista do que falta traz só o que falta e avisa dos não marcados", () => {
  const t = F.faltaCsv(dados([l(2), l(3, { 6: "=cmd" }), l(4)], { 2: "nota", 3: "falta" }));
  assert.match(t, /3;0003;05\/09\/2026;'=cmd;30,00;Papel/);
  assert.ok(!t.includes("Loja 2"));
  assert.match(t, /1 lançamento sem marcação não está/);
});

test("arquivo novo: a marcação segue o lançamento quando uma linha é apagada", () => {
  const novas = [l(2), { n: 3, c: l(4).c }];
  assert.deepEqual(leva({ 2: "nota", 4: "falta" }, [l(2), l(3), l(4)], novas), [{ 2: "nota", 3: "falta" }, []]);
  assert.deepEqual(leva({ 3: "nota" }, [l(2), l(3), l(4)], novas), [{}, [3]]);
});

test("arquivo novo: vale com a correção feita na página ou com só o valor ajustado", () => {
  const ed = [{ id: 1, linhas: [2], campos: { debito: "61" }, motivo: "" }];
  assert.deepEqual(leva({ 2: "nota" }, [l(2)], [l(2, { 2: "61" })], ed), [{ 2: "nota" }, []]);
  assert.deepEqual(leva({ 2: "nota" }, [l(2)], [l(2)], ed), [{ 2: "nota" }, []]);
  assert.deepEqual(leva({ 2: "nota" }, [l(2)], [l(2, { 4: "21,00" })]), [{ 2: "nota" }, []]);
  assert.deepEqual(leva({ 2: "nota" }, [l(2)], [l(2, { 4: "21,00", 1: "06/09/2026" })]), [{}, [2]]);
  assert.deepEqual(leva({ 2: "nota" }, [l(2)], [l(2, { 6: "Outra" })]), [{}, [2]]);
});

test("arquivo novo: lançamentos iguais só levam a marca se continuam nas mesmas linhas", () => {
  const igual = n => ({ n, c: l(2).c });
  assert.deepEqual(leva({ 2: "nota", 3: "falta" }, [igual(2), igual(3)], [igual(2), igual(3)]), [{ 2: "nota", 3: "falta" }, []]);
  assert.deepEqual(leva({ 2: "nota", 3: "falta" }, [igual(2), igual(3)], [igual(2)]), [{}, [2, 3]]);
});

test("arquivo novo: correção que deixa um lançamento igual ao outro não troca as marcas", () => {
  const x = (n, conta, muda) => ({ n, c: l(2, { 0: "", 2: conta, ...muda }).c });
  const ed = (n, conta, id) => ({ id, linhas: [n], campos: { debito: conta }, motivo: "" });
  const trocadas = [x(2, "60"), x(3, "61")], eds = [ed(2, "61", 1), ed(3, "60", 2)];
  assert.deepEqual(leva({ 2: "nota", 3: "falta" }, trocadas, trocadas, eds), [{}, [2, 3]]);
  const escada = [x(2, "60"), x(3, "61")], sobe = [ed(2, "61", 1), ed(3, "62", 2)];
  assert.deepEqual(leva({ 2: "nota" }, escada, escada, sobe), [{}, [2]]);
  // O próprio lançamento saiu ou mudou por inteiro: a marca não pode cair no vizinho que ficou igual a ele
  assert.deepEqual(leva({ 2: "nota" }, escada, [x(3, "61")], sobe), [{}, [2]]);
  assert.deepEqual(leva({ 2: "nota" }, escada, [x(2, "60", { 1: "09/09/2026", 4: "7,00" }), x(3, "61")], sobe), [{}, [2]]);
});

test("resumo do extrato diz também o que ficou de fora", () => {
  const comparacao = { conferem: 1, pagamentos: 1, grupos: [], alertas: [], notas: ["2 lançamentos de outras contas não entraram na comparação."] };
  const t = campo(dados([l(2)], {}, [], { extrato: { arquivo: "x.ofx", cartoes: 1, comparacao } }), "Extrato do banco");
  assert.match(t, /outras contas não entraram.*cartão ou investimento/);
});
