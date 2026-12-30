"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../regras.js");

// Números inventados; o CNPJ com letras é o exemplo da documentação oficial
const CPF = "123.456.789-09", CNPJ = "11.222.333/0001-81", LETRAS = "12.ABC.345/01DE-35";
const contas = R.expande([["1", "1", "GRUPO", 1], ["10", "1.1", "Banco", 0], ["60", "1.2", "Seis", 0]]), mapa = { ...R.MODELO_DA_CASA, cnpjCpf: 9 };
const linhas = vs => vs.map((v, i) => ({ n: i + 2, c: [String(i + 1), "05/09/2026", "60", "10", "10,00", "25", "Loja " + i, "de", "Papel " + i, v] }));
const confere = (vs, m = mapa, edicoes = []) => R.confereCorrigida(linhas(vs), m, contas, edicoes);
const motivo = v => R.leCnpjCpf(v).motivo;

test("aceita CPF, CNPJ e CNPJ com letras, escritos de vários jeitos", () => {
  for (const v of [CPF, CNPJ, LETRAS, "12345678909", "11222333000181", 11222333000181, LETRAS.toLowerCase(), "CNPJ: " + CNPJ, "CPF/CNPJ " + CPF, " 11 222 333 0001 81 ", "11.222.333/0001\u201381"]) assert.equal(motivo(v), "", String(v));
});

test("aceita número que perdeu os zeros do começo no Excel, mas não com pontuação", () => {
  assert.equal(motivo("012.345.678-90"), "");
  assert.equal(motivo(1234567890), "");
  assert.equal(motivo("1234567890"), "");
  assert.notEqual(motivo("12.345.678-90"), "");
});

test("ignora marca invisível, sinal de menos, rótulo e .0", () => {
  for (const v of [CNPJ + "\u200b", "\u202a" + CNPJ + "\u202c", "11.222.333/0001\u221281", "CNPJ nº " + CNPJ, "CPF n. " + CPF, "11222333000181.0"]) assert.equal(motivo(v), "", JSON.stringify(v));
});

test("CPF completo com erro não passa como CNPJ sem zeros", () => {
  for (const v of ["12345673909", "11144477705", 12345673909]) assert.match(motivo(v), /dígitos não combinam/);
  assert.equal(motivo("191"), ""); // CNPJ de raiz zero, sem os zeros
  let passou = 0;
  for (let i = 0; i < 20000; i++) if (!motivo(String(20000000000 + i * 3999983))) passou++;
  assert.ok(passou < 20000 * 0.012, String(passou)); // só os que são CPF de verdade, 1 em 100
});

test("aviso aceito fica guardado com a coluna desligada", () => {
  const certo = [{ id: 1, certo: R.chaveAviso(confere(["123.456.789-08"]).problemas[0]) }];
  const sem = confere(["123.456.789-08"], R.MODELO_DA_CASA, certo);
  assert.deepEqual([sem.edicoes, sem.aceitos], [certo, []]);
  assert.equal(confere(["123.456.789-08"], mapa, sem.edicoes).avisos, 0);
  assert.deepEqual(confere([CPF], mapa, certo).edicoes, []);
});

test("aponta cada tipo de engano, sem repetir o número", () => {
  for (const [v, re] of [["123.456.789-08", /dígitos não combinam/], ["11.222.333/0001-18", /dígitos não combinam/], ["12.ABC.345/01DE-53", /dígitos não combinam/],
    ["11.222.333/0001-8", /Tem 13 caracteres/], ["111.111.111-11", /repetido/], ["00000000000000", /repetido/], [0, /Tem 1 caractere,/], ["***.456.789-**", /asteriscos/],
    ["1,12223E+13", /abreviou/], ["isento", /Não tem número/], ["#N/D", /erro do Excel/], ["11.222.333/0001-8A", /precisam ser algarismos/]]) {
    assert.match(motivo(v), re, String(v));
    assert.ok(!motivo(v).includes(String(v)) || ["#N/D", 0].includes(v), String(v));
  }
});

test("trocar um algarismo ou dois vizinhos é sempre pego no número de exemplo", () => {
  const s = "11222333000181";
  for (let i = 0; i < 14; i++) for (let d = 0; d < 10; d++) if (s[i] !== String(d)) assert.notEqual(motivo(s.slice(0, i) + d + s.slice(i + 1)), "", `${i} ${d}`);
  for (let i = 0; i < 13; i++) if (s[i] !== s[i + 1]) assert.notEqual(motivo(s.slice(0, i) + s[i + 1] + s[i] + s.slice(i + 2)), "", String(i));
});

test("é aviso, não trava nem muda o TXT; célula vazia vira ressalva", () => {
  const r = confere([CNPJ, "123.456.789-08", "", "#N/D"]), sem = confere([CNPJ, "123.456.789-08", "", "#N/D"], R.MODELO_DA_CASA);
  assert.equal(r.erros, 0);
  assert.deepEqual(r.problemas.map(p => [p.tipo, p.nivel, p.itens.map(i => i.linha)]), [["cnpjCpf", "aviso", [3, 5]]]);
  assert.match(r.ressalvas.join(), /CNPJ ou CPF de 1 lançamento:/);
  assert.deepEqual(R.geraTxt(r), R.geraTxt(sem));
  assert.deepEqual([sem.avisos, sem.ressalvas], [0, []]);
  const csv = R.relatorioCsv(r, "E", "a.csv");
  assert.ok(csv.includes("não combinam") && !csv.includes("123.456.789-08") && !csv.includes("12345678908"));
});

test("aviso marcado como certo volta se o número mudar", () => {
  const certo = [{ id: 1, certo: R.chaveAviso(confere(["123.456.789-08"]).problemas[0]) }];
  assert.equal(confere(["123.456.789-08"], mapa, certo).avisos, 0);
  assert.equal(confere(["123.456.789-07"], mapa, certo).avisos, 1);
});

test("coluna: sugere pelo título, respeita a recusa e não muda o trabalho salvo", () => {
  const casa = ["", "Vencimento", "", "", "Pago", "", "Fornecedor", "", "Histórico", "CNPJ/CPF"];
  assert.deepEqual(R.sugereColunas([{ n: 1, c: casa }], 0), mapa);
  const outra = [{ n: 1, c: ["Data", "Conta débito", "Valor", "Fornecedor", "CNPJ do fornecedor", "Histórico"] }];
  assert.equal(R.sugereColunas(outra, 0).cnpjCpf, 4);
  assert.equal(R.sugereColunas(outra, 0).fornecedor, 3);
  const velho = { data: 0, debito: 1, valor: 2, fornecedor: 3, historico: 5 };
  assert.equal(R.comCnpjCpf(outra, 0, velho).cnpjCpf, 4);
  assert.equal(R.comCnpjCpf(outra, 0, { ...velho, cnpjCpf: -1 }).cnpjCpf, -1);
  assert.equal(R.comCnpjCpf(outra, 0, { ...velho, numero: 4 }).cnpjCpf, undefined);
  assert.equal(R.comCnpjCpf(outra, -1, velho).cnpjCpf, undefined);
  const aba = { original: "A", linhas: linhas([CNPJ]) };
  assert.equal(R.idTrabalho("E", aba, 0, mapa), R.idTrabalho("E", aba, 0, R.MODELO_DA_CASA));
});
