"use strict";
// Casos achados na revisão de 30/12/2026
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../regras.js");

const contas = R.expande([["1", "1", "GRUPO", 1], ["10", "1.1", "Banco", 0], ["60", "1.2", "Seis", 0], ["61", "1.3", "Sete", 0], ["62", "1.4", "Oito", 0]]);
const linha = (muda = {}, n = 2) => {
  const c = [String(n - 1), "05/09/2026", "60", "10", "10,00", "25", "Loja", "de", "Papel"];
  for (const [i, v] of Object.entries(muda)) c[i] = v;
  return { n, c };
};
const confere = (ms, memoria, edicoes = [], hoje) => R.confereCorrigida(ms.map((m, i) => linha(m, i + 2)), R.MODELO_DA_CASA, contas, edicoes, { memoria, hoje });
const tipos = r => r.problemas.map(p => p.tipo);
const fim = m => R.geraTxt(confere([m])).conteudo.split("\r\n")[0].split(",").pop();

test("TXT limpa também os caracteres parecidos e os de controle", () => {
  assert.equal(fim({ 6: "Loja\uff5cA", 8: "Conserto\u2026 a\uff0cb" }), "Loja A de Conserto a b");
  assert.equal(fim({ 8: "Taxa 1\u00bd" }), "Loja de Taxa 1 1/2");
  assert.equal(fim({ 8: "Fim\x1a\x00\x7f ok" }), "Loja de Fim ok");
});

test("fornecedor que some no TXT é erro; histórico só com ponto é vazio", () => {
  assert.deepEqual(tipos(confere([{ 6: "..." }])), ["fornecedor-ilegivel"]);
  assert.deepEqual(tipos(confere([{ 6: "\u674e" }])), ["fornecedor-ilegivel"]);
  assert.deepEqual(tipos(confere([{ 8: "." }])), ["historico-vazio"]);
});

test("00001 e 1 são o mesmo número", () => {
  const r = confere([{ 0: "00001" }, { 0: "1", 8: "Outro" }]);
  assert.deepEqual(tipos(r), ["numero-repetido"]);
  assert.equal(r.erros, 1);
});

const mesma = (a, b) => confere([{ 8: b }], R.aprende(confere([{ 8: a }]), new Map()).memoria).reconhecidos === 1;
test("memória: o que muda todo mês sai da chave, código e loja ficam", () => {
  for (const [a, b] of [["Aluguel set/2026", "Aluguel out/2026"], ["Aluguel set 26", "Aluguel dez 26"], ["Curso - Parcela (3/6)", "Curso - Parcela (4/6)"],
    ["Curso parcela 3 de 6", "Curso parcela 4 de 6"], ["Conta 09/2026", "Conta 10/2026"], ["Conta de setembro de 2026", "Conta de outubro de 2026"], ["Frete NF 1234", "Frete NF 998"], ["Compra nota fiscal nº 1.234", "Compra nota fiscal nº 77"],
    ["NF 123", "NF 9"], ["NF 123, 124", "NF 130"], ["Fatura 8812", "Fatura 9001"], ["CTe 551", "CTe 552"], ["Curso 3ª parcela", "Curso 4ª parcela"], ["Aluguel set", "Aluguel out"],
    ["Conta ref. 09.2026", "Conta ref. 10.2026"], ["Conta 05/09/2026", "Conta 05/10/26"], ["Curso (3/6)", "Curso (4/6)"], ["Curso parc 3/6", "Curso parc. 4/6"]]) assert.ok(mesma(a, b), a);
  for (const [a, b] of [["DARF 0561", "DARF 2089"], ["Aluguel loja 1", "Aluguel loja 2"], ["Papel", "Caneta"], ["DARF 0561-07", "DARF 2089-01"], ["DARF 0561/01", "DARF 2089/01"],
    ["Aluguel loja 1/2026", "Aluguel loja 2/2026"], ["Aluguel sala 10-12", "Aluguel sala 20-22"], ["NF 12", "Fatura 12"]]) assert.ok(!mesma(a, b), a);
});

test("memória não aprende data futura nem mesmo histórico em contas diferentes em aberto", () => {
  const hoje = { ano: 2026, mes: 9, dia: 30 };
  assert.equal(R.aprende(confere([{ 1: "05/09/2062" }], null, [], hoje), new Map()).aprendidos, 0);
  const ms = [{}, { 2: "62" }], aberto = confere(ms);
  assert.deepEqual(tipos(aberto), ["historico-contas"]);
  assert.equal(R.aprende(aberto, new Map()).aprendidos, 0);
  assert.equal(R.sequenciasNoTxt(aberto).length, 1);
  const certo = confere(ms, null, [{ id: 1, certo: R.chaveAviso(aberto.problemas[0]) }]);
  assert.equal(R.aprende(certo, new Map()).aprendidos, 2);
  assert.equal(R.sequenciasNoTxt(certo).length, 0);
});

test("sequência corrigida pela metade ainda pergunta antes do TXT", () => {
  const r = confere([{}, { 2: "61" }, { 2: "62" }], null, [{ id: 1, linhas: [3], campos: { debito: "60" } }]);
  assert.equal(R.sequenciasNoTxt(r).length, 1);
  assert.equal(R.aprende(r, new Map()).aprendidos, 0);
});

test("memória não diz que guardou o que não guardou, e juntar mantém o mês mais novo", () => {
  const nova = R.aprende(confere([{ 1: "05/10/2026", 2: "61" }]), new Map()).memoria;
  const f = R.aprende(confere([{}]), nova);
  assert.deepEqual([f.aprendidos, f.antigos, f.fora], [0, 1, 0]);
  const velha = R.aprende(confere([{}]), new Map()).memoria;
  for (const m of [R.juntaMemoria(nova, velha), R.juntaMemoria(velha, nova)]) assert.deepEqual([...m.values()], [{ contas: ["61"], mes: "2026-10" }]);
});

test("versão nova do arquivo leva as correções só para o mesmo lançamento", () => {
  const antigas = [linha({}, 2), linha({ 6: "B" }, 3), linha({ 6: "C" }, 4), linha({ 6: "D" }, 5)];
  const ed = [{ id: 1, linhas: [2, 3, 4, 5], campos: { debito: "61" }, motivo: "m" }, { id: 2, linhas: [2], campos: { historico: "Novo" }, motivo: "" }, { id: 3, certo: "x" }];
  const novas = [linha({ 4: "99,00" }, 2), linha({ 6: "B", 2: "61" }, 3), linha({ 6: "Outro" }, 4)];
  const f = R.levaEdicoes(ed, antigas, novas, R.MODELO_DA_CASA);
  assert.deepEqual(f.perdidas, [4, 5]);
  assert.deepEqual(f.edicoes.map(e => e.linhas || e.certo), [[2], [2], "x"]);
});

test("linha apagada: a correção não passa para um lançamento parecido", () => {
  const tel = (n, valor, muda = {}) => linha({ 6: "Telefonia X", 8: "", 4: valor, ...muda }, n);
  const ed = [{ id: 1, linhas: [2], campos: { historico: "Loja" }, motivo: "" }, { id: 2, linhas: [3], campos: { historico: "Escritorio" }, motivo: "" }];
  const leva = (a, b) => { const f = R.levaEdicoes(ed, a, b, R.MODELO_DA_CASA); return [f.edicoes.flatMap(e => e.linhas), f.perdidas]; };
  const antigas = [tel(2, "10,00"), tel(3, "20,00"), tel(4, "30,00")];
  assert.deepEqual(leva(antigas, [tel(2, "20,00"), tel(3, "30,00")]), [[], [2, 3]]);
  const iguais = [tel(2, "10,00"), tel(3, "10,00"), tel(4, "10,00")];
  assert.deepEqual(leva(iguais, iguais.slice(0, 2)), [[], [2, 3]]); // não dá para saber qual saiu
  assert.deepEqual(leva(antigas, [...antigas, linha({ 6: "Outro" }, 5)]), [[2, 3], []]);
  assert.deepEqual(leva(antigas, [tel(2, "11,00"), ...antigas.slice(1)]), [[3], [2]]);
  // único, mas data e valor mudaram: pode ser outro pagamento
  const um = [linha({}, 2)], e1 = [{ id: 1, linhas: [2], campos: { debito: "61" }, motivo: "" }];
  assert.deepEqual(R.levaEdicoes(e1, um, [linha({ 1: "09/09/2026", 4: "7,00" }, 2)], R.MODELO_DA_CASA).perdidas, [2]);
});

test("correção que ficou para trás é listada, mesmo se a linha nova já tem aquela conta", () => {
  const antigas = [linha({ 6: "A" }, 2), linha({ 6: "B", 2: "61" }, 3)], ed = [{ id: 1, linhas: [3], campos: { debito: "60" }, motivo: "" }];
  const novas = [linha({ 6: "Z" }, 2), linha({ 6: "A" }, 3), linha({ 6: "B", 2: "61" }, 4)];
  assert.deepEqual(R.levaEdicoes(ed, antigas, novas, R.MODELO_DA_CASA).perdidas, [3]);
  // a própria planilha corrigida, com o valor ajustado no Excel, não gera alarme
  const f = R.levaEdicoes(ed, antigas, [antigas[0], linha({ 6: "B", 2: "60", 4: "99,00" }, 3)], R.MODELO_DA_CASA);
  assert.deepEqual([f.perdidas, f.edicoes], [[], []]);
});

test("conta diferente da última vez em aberto pergunta antes do TXT; marcada como certa, não", () => {
  const { memoria } = R.aprende(confere([{}]), new Map()), aberto = confere([{ 2: "61" }], memoria);
  assert.equal(R.sequenciasNoTxt(aberto).length, 1);
  assert.equal(R.sequenciasNoTxt(confere([{ 2: "61" }], memoria, [{ id: 1, certo: R.chaveAviso(aberto.problemas[0]) }])).length, 0);
});
