/* node --test "testes/*.test.js" */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const XLSX = require("../vendor/xlsx.full.min.js");
const R = require("../regras.js");
const Exemplo = require("../exemplo.js");

const contas = R.expande(Exemplo.contas), linhas = Exemplo.abas[0].linhas, mapa = R.sugereColunas(linhas, 0);
const confere = edicoes => R.confereCorrigida(linhas.slice(1), mapa, contas, edicoes);
const troca = (id, ls, campos) => ({ id, linhas: ls, campos, motivo: "" });

test("sem correções, o resultado é o da conferência comum", () => {
  const a = R.confere(linhas.slice(1), mapa, contas), b = confere([]);
  assert.equal(b.erros, a.erros);
  assert.equal(b.avisos, a.avisos);
  assert.deepEqual(b.problemas, a.problemas);
});

test("a sugestão da sequência resolve as contas inexistentes e não muda a planilha lida", () => {
  const original = JSON.stringify(linhas), antes = confere([]);
  const { sugestao } = antes.problemas.find(p => p.tipo === "sequencia");
  assert.deepEqual(sugestao, { conta: "501", linhas: [7, 8, 9] });
  const r = confere([troca(1, sugestao.linhas, { debito: sugestao.conta })]);
  assert.equal(r.erros, antes.erros - 2);
  assert.equal(r.total, antes.total);
  assert.ok(!r.problemas.some(p => ["sequencia", "debito-inexistente"].includes(p.tipo)));
  assert.deepEqual(r.mudancas.map(m => [m.antes, m.antesNome, m.depois]),
    [["502", "Taxa municipal a recolher", "501"], ["503", "não existe no plano", "501"], ["504", "não existe no plano", "501"]]);
  assert.equal(JSON.stringify(linhas), original);
});

test("desfazer uma correção antiga mantém a mais nova da mesma linha", () => {
  const a = troca(1, [8], { debito: "501" }), b = troca(2, [8], { debito: "502" });
  assert.equal(confere([a, b]).mudancas[1].antes, "501");
  assert.deepEqual(confere([b]).mudancas.map(m => [m.antes, m.depois]), [["503", "502"]]);
});

test("correção que não muda nada sai da lista", () => {
  assert.equal(confere([troca(1, [7], { debito: "502" })]).edicoes.length, 0);
});

test("aviso marcado como certo sai da conta e volta se o lançamento mudar; erro não se aceita", () => {
  const antes = confere([]), p = antes.problemas.find(x => x.tipo === "identicos"), certo = { id: 1, certo: R.chaveAviso(p) };
  const r = confere([certo]);
  assert.equal(r.avisos, antes.avisos - 1);
  assert.equal(r.aceitos.length, 1);
  const depois = confere([certo, troca(2, p.itens.map(i => i.linha), { debito: "710" })]);
  assert.equal(depois.aceitos.length, 0);
  assert.deepEqual(depois.edicoes.map(e => e.id), [2]);
  const erro = antes.problemas.find(x => x.nivel === "erro");
  assert.equal(confere([{ id: 1, certo: R.chaveAviso(erro) }]).erros, antes.erros);
});

test("a busca acha por código, classificação e nome sem acento, e nunca oferece totalizadora", () => {
  const codigos = t => R.buscaContas(contas, t, 30).achadas.map(c => c.codigo);
  assert.equal(codigos("501")[0], "501");
  assert.deepEqual(codigos("eletrica"), ["720"]);
  assert.deepEqual(codigos("recolher imposto"), ["501"]);
  assert.deepEqual(codigos("2.01.01.01"), ["501", "502"]);
  assert.deepEqual(codigos("DESPESAS GERAIS"), []);
  assert.deepEqual(codigos("  "), []);
  assert.equal(R.buscaContas(contas, "720", 1).achadas[0].grupo, "DESPESAS GERAIS");
});

function geraELe(bytes, nome, m, mudancas) {
  const abas = R.leArquivo(bytes, nome, XLSX);
  const p = R.planilhaCorrigida(bytes, nome, abas, 0, m, mudancas, XLSX);
  return { p, abas: R.leArquivo(p.bytes, "x." + p.extensao, XLSX) };
}

test("planilha corrigida do exemplo relida dá o mesmo resultado da tela", () => {
  const r = confere([troca(1, [7, 8, 9], { debito: "501" }), troca(2, [12], { historico: "Telefone; março" })]);
  const { abas } = geraELe(Exemplo.bytes(XLSX), "e.xlsx", mapa, r.mudancas);
  const relida = R.confere(abas[0].linhas.slice(1), mapa, contas);
  assert.equal(relida.erros, r.erros);
  assert.equal(relida.total, r.total);
});

for (const tipo of ["xlsx", "biff8"]) test(`${tipo}: mantém fórmulas, outras abas, tipo da coluna e linhas vazias`, () => {
  const livro = XLSX.utils.book_new();
  const f = XLSX.utils.aoa_to_sheet([["Data", "Débito", "Valor", "Fornecedor", "Histórico"], [],
    [{ t: "n", v: 46084, z: "dd/mm/yyyy" }, 502, 0.1, "A", "x"], [{ t: "n", v: 46085, z: "dd/mm/yyyy" }, "", 1234.56, "B", "y"]]);
  f.F3 = { t: "n", v: 1234.66, f: "SUM(C3:C4)" };
  f["!ref"] = "A1:F4";
  XLSX.utils.book_append_sheet(livro, f, "Março");
  XLSX.utils.book_append_sheet(livro, XLSX.utils.aoa_to_sheet([["outra", 7]]), "Notas");
  const bytes = new Uint8Array(XLSX.write(livro, { type: "array", bookType: tipo }));
  const m = { data: 0, debito: 1, valor: 2, fornecedor: 3, historico: 4 };
  const abas0 = R.leArquivo(bytes, "a.xls", XLSX);
  const r = R.confereCorrigida(abas0[0].linhas.slice(1), m, contas, [troca(1, [3, 4], { debito: "501" }), troca(2, [4], { historico: "=1+1" })]);
  const { p, abas } = geraELe(bytes, "a.xls", m, r.mudancas);
  assert.deepEqual(abas[0].linhas.map(l => l.n), [1, 3, 4]);
  assert.equal(abas[0].linhas[1].c[1], 501);
  assert.equal(abas[0].linhas[2].c[1], 501);
  assert.equal(abas[0].linhas[2].c[4], "=1+1");
  assert.equal(abas[1].linhas[0].c[1], 7);
  // O SheetJS não grava fórmula em .xls, então esse arquivo de teste já nasce sem ela
  if (tipo === "xlsx") assert.equal(XLSX.read(p.bytes, { type: "array" }).Sheets["Março"].F3.f, "SUM(C3:C4)");
});

test("csv: muda só a célula, com valores negativos, aspas e linhas vazias intactos", () => {
  const conteudo = 'Data;Débito;Valor;Fornecedor;Histórico\r\n\r\n03/03/2026;0502;-10,00;"A; ""B""";x\r\n';
  const { abas, p } = geraELe(new TextEncoder().encode(conteudo), "a.csv", { debito: 1 }, [{ linha: 3, campo: "debito", antes: "0502", depois: "501" }]);
  assert.deepEqual(abas[0].linhas[1], { n: 3, c: ["03/03/2026", "501", "-10,00", 'A; "B"', "x"] });
  assert.equal(p.extensao, "csv");
});

test("lista de mudanças traz antes, depois e avisos aceitos, sem fórmula executável", () => {
  const p = confere([]).problemas.find(x => x.tipo === "identicos");
  const r = confere([{ ...troca(1, [8], { debito: "501" }), motivo: "=cmd" }, { id: 2, certo: R.chaveAviso(p) }]);
  const csv = R.mudancasCsv(r, "E", "a.xlsx", "30/12/2026");
  assert.match(csv, /8;0007;10\/03\/2026;Banco Modelo;1\.104,20;Conta débito;503;não existe no plano;501;Imposto Exemplo a recolher;'=cmd/);
  assert.equal(csv.split("marcado como certo").length, 3);
});

test("sequência suspeita acompanha o TXT mesmo marcada como certa, e some quando corrigida", () => {
  const p = confere([]).problemas.find(x => x.tipo === "sequencia");
  const sequencia = r => R.sequenciasNoTxt(r).filter(s => s.titulo === p.titulo);
  assert.equal(sequencia(confere([]))[0].marcada, false);
  const [s] = sequencia(confere([{ id: 1, certo: R.chaveAviso(p) }]));
  assert.equal(s.marcada, true);
  assert.equal(s.contas[0], "501 Imposto Exemplo a recolher: 1 lançamento");
  assert.equal(s.contas.length, 4);
  assert.deepEqual(sequencia(confere([troca(1, [7, 8, 9], { debito: "501" })])), []);
});

// número, data, débito, crédito, valor, código do histórico, fornecedor, "de", histórico
const lanca = (muda = {}, edicoes = []) => {
  const c = ["1", "05/03/2026", "710", "10", "10,00", "25", "Loja", "de", "Papel"];
  for (const [i, v] of Object.entries(muda)) c[i] = v;
  return R.confereCorrigida([{ n: 2, c }], R.MODELO_DA_CASA, contas, edicoes);
};
const tipos = r => r.problemas.map(p => p.tipo);

test("débito igual a crédito é erro, bloqueia o TXT e se corrige trocando a conta", () => {
  const r = lanca({ 2: "10" });
  assert.deepEqual(tipos(r), ["debito-igual-credito"]);
  assert.equal(r.erros, 1);
  assert.equal(R.geraTxt(r).conteudo, null);
  assert.equal(lanca({ 2: "10" }, [troca(1, [2], { debito: "710" })]).erros, 0);
  assert.deepEqual(tipos(lanca({ 2: "", 3: "" })), ["debito-vazia", "credito-vazia"]);
  assert.deepEqual(tipos(lanca({ 2: "999", 3: "999" })), ["debito-inexistente", "credito-inexistente"]);
});

test("texto longo mede o que vai para o TXT: 120 passa, 121 avisa", () => {
  const h = n => "x".repeat(n - "Loja de ".length);
  assert.deepEqual(tipos(lanca({ 8: h(120) })), []);
  const r = lanca({ 8: h(121) });
  assert.deepEqual(tipos(r), ["texto-longo"]);
  assert.equal(r.problemas[0].itens[0].detalhe, "121 caracteres");
  assert.equal(r.erros, 0);
});

test("TXT sai sem espaço dobrado nem barra vertical", () => {
  assert.equal(R.geraTxt(lanca({ 6: "Loja  A ", 8: "Papel, caneta | cola -  Parcela (1/2)" })).conteudo,
    "0001,20260305,710,10,10,25,Loja A de Papel caneta cola - Parcela (1/2)\r\n\r\n");
});

test("falta de histórico acompanha o TXT mesmo marcada como certa", () => {
  const p = lanca({ 8: "" }).problemas[0], r = lanca({ 8: "" }, [{ id: 1, certo: R.chaveAviso(p) }]);
  assert.equal(r.avisos, 0);
  assert.deepEqual(R.semHistoricoNoTxt(r), [2]);
  assert.deepEqual(R.semHistoricoNoTxt(lanca({ 8: "..." })), [2]);
  assert.deepEqual(R.semHistoricoNoTxt(lanca()), []);
});

test("mês do fechamento: avisa o que está fora, mesmo com a planilha inteira no mês errado", () => {
  const c = d => ["1", d, "710", "10", "10,00", "25", "Loja", "de", "Papel"];
  const r = (ds, opcoes) => R.confereCorrigida(ds.map((d, i) => ({ n: i + 2, c: c(d) })).map((l, i) => (l.c[0] = String(i + 1), l)), R.MODELO_DA_CASA, contas, [], opcoes);
  assert.deepEqual(tipos(r(["05/03/2026", "06/03/2026"], { mes: "2026-03" })), []);
  assert.deepEqual(tipos(r(["05/03/2026", "06/03/2026"])), []);
  const todas = r(["05/03/2026", "06/03/2026"], { mes: "2026-02" });
  assert.deepEqual(tipos(todas), ["fora-do-mes"]);
  assert.match(todas.problemas[0].explica, /^Nenhum pagamento está em 02\/2026\. 03\/2026: 2 lançamentos\.$/);
  assert.deepEqual(todas.foraDoMes, [2, 3]);
  assert.deepEqual(r(["05/03/2026", "06/03/2025"], { mes: "2026-03" }).foraDoMes, [3]);
  assert.deepEqual(tipos(r(["05/03/2026", "06/04/2026"])), ["meses"]);
});

test("data futura: hoje passa, amanhã avisa", () => {
  const hoje = { ano: 2026, mes: 3, dia: 5 };
  const r = d => tipos(R.confere([{ n: 2, c: ["1", d, "710", "10", "10,00", "25", "Loja", "de", "Papel"] }], R.MODELO_DA_CASA, contas, { hoje }));
  assert.deepEqual(r("05/03/2026"), []);
  assert.deepEqual(r("06/03/2026"), ["data-futura"]);
});

test("a planilha é reconhecida pelo conteúdo, pelas colunas e pela empresa", () => {
  const aba = Exemplo.abas[0], id = (e, a, m) => R.idTrabalho(e, a, 0, m);
  assert.equal(id("E", aba, mapa), id("E", JSON.parse(JSON.stringify(aba)), { ...mapa }));
  const outra = JSON.parse(JSON.stringify(aba));
  outra.linhas[1].c[4] = 184.91;
  const ids = [id("E", aba, mapa), id("F", aba, mapa), id("E", outra, mapa), id("E", aba, { ...mapa, credito: -1 })];
  assert.equal(new Set(ids).size, 4);
});

test("mudanças salvas: não levam fornecedor nem valor, e o que estiver danificado é ignorado", () => {
  const p = confere([]).problemas.find(x => x.tipo === "identicos");
  const salvas = JSON.parse(JSON.stringify([troca(7, [8], { debito: "501" }), { id: 9, certo: R.chaveAviso(p) }]));
  assert.doesNotMatch(JSON.stringify(salvas), /Inventado|59,90/);
  const voltam = R.validaEdicoes([null, 3, { linhas: "x", campos: {} }, { linhas: [1], campos: { valor: "9" } }, ...salvas]);
  assert.deepEqual(voltam.map(e => e.id), [1, 2]);
  const r = confere(voltam);
  assert.equal(r.mudancas.length, 1);
  assert.equal(r.aceitos.length, 1);
  assert.deepEqual(R.validaEdicoes("lixo"), []);
});
