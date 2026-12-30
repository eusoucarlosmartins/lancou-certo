"use strict";
// Extratos e empresas inventados
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../regras.js");
const X = require("../extrato.js");
const Exemplo = require("../exemplo.js");

const bytes = s => new TextEncoder().encode(s);
const mov = (data, valor, memo = "Pag", mais = "") => `<STMTTRN><TRNTYPE>OTHER<DTPOSTED>${data}<TRNAMT>${valor}${mais}<MEMO>${memo}</STMTTRN>`;
const ofx = (movs, cab = "<DTSTART>20260901<DTEND>20260930") =>
  `OFXHEADER:100\n\n<OFX><STMTRS><BANKACCTFROM><BANKID>1<ACCTID>98765</BANKACCTFROM><BANKTRANLIST>${cab}\n${movs.join("\n")}</BANKTRANLIST><LEDGERBAL><BALAMT>-9.99<DTASOF>20260930</LEDGERBAL></STMTRS></OFX>`;
const le = (movs, cab) => X.leOfx(bytes(ofx(movs, cab))).contas[0];
let n = 0;
const pag = (dia, reais, fornecedor = "Loja", credito = "10") => ({ linha: ++n, data: dia && { ano: 2026, mes: 9, dia }, centavos: reais === null ? null : Math.round(reais * 100), fornecedor, historico: "Papel", credito });
const compara = (ps, movs, op = {}) => X.compara(ps, le(movs, op.cab), { credito: "10", mes: "2026-09", ...op });
const tipos = r => r.grupos.map(g => `${g.tipo}:${g.quantidade}`);

test("lê SGML sem fechamento, XML e acento em windows-1252", () => {
  const c = le([mov("20260905120000[-3:BRT]", "-10.50", "A &amp; B")]);
  assert.deepEqual(c.saidas, [{ data: { ano: 2026, mes: 9, dia: 5 }, centavos: 1050, descricao: "A & B" }]);
  assert.equal(c.nome, "Banco 1, conta com final 8765");
  const xml = `<?xml version="1.0"?><?OFX OFXHEADER="200"?><OFX><STMTRS><BANKTRANLIST><STMTTRN><DTPOSTED>20260905</DTPOSTED><TRNAMT>-7.00</TRNAMT><NAME>Loja</NAME><MEMO><![CDATA[Loja <1> & cia]]></MEMO></STMTTRN></BANKTRANLIST></STMTRS></OFX>`;
  assert.equal(X.leOfx(bytes(xml)).contas[0].saidas[0].descricao, "Loja <1> & cia");
  assert.equal(X.leOfx(Buffer.from(ofx([mov("20260905", "-1.00", "Pão")]), "latin1")).contas[0].saidas[0].descricao, "Pão");
});

test("valor: ponto ou vírgula; o que é ambíguo não é adivinhado", () => {
  for (const [s, v] of [["-1234.56", -123456], ["-1234,56", -123456], ["-1.234,56", -123456], ["+10", 1000], ["-.50", -50], ["-10.0000", -1000], ["- 5.00", -500], ["-1.234", null], ["-1,234.56", null], ["", null], ["abc", null]]) assert.equal(X.leValorOfx(s), v, s);
  const c = le([mov("20260905", "-1.234", "Dúvida"), mov("20261399", "-5.00", "Data ruim"), mov("20260905", "-5.00", "Boa")]);
  assert.equal(c.saidas.length, 1);
  assert.deepEqual(c.duvidosos.map(d => d.descricao), ["Dúvida", "Data ruim"]);
});

test("entrada, saldo e sinal trocado", () => {
  const debito = (v, m) => mov("20260905", v, m).replace("OTHER", "DEBIT");
  const c = le([mov("20260905", "100.00"), mov("20260905", "-30.00", "SALDO ANTERIOR"), mov("20260905", "50.00", "SALDO DO DIA"), debito("-9.00", "Conta")]);
  assert.deepEqual([c.entradas, c.saidas.length, c.duvidosos.length], [2, 1, 1]);
  assert.equal(le([debito("8.00", "Estranho"), debito("-9.00", "Conta")]).duvidosos[0].descricao, "Estranho");
  assert.equal(le([debito("8.00", "Conta")]).saidas.length, 1, "banco que nunca usa sinal negativo");
});

test("tipo de saída com valor positivo nunca vira entrada calada", () => {
  const tipo = (t, v) => mov("20260905", v).replace("OTHER", t);
  for (const t of ["DEBIT", "FEE", "PAYMENT", "CHECK", "ATM", "POS", "SRVCHG", "DIRECTDEBIT", "D"]) {
    assert.equal(le([tipo(t, "8.00")]).saidas.length, 1, t);
    assert.equal(le([tipo(t, "8.00"), tipo(t, "-9.00")]).duvidosos.length, 1, t);
  }
  for (const t of ["XFER", "OTHER", "XYZ"]) {
    assert.equal(le([tipo(t, "8.00")]).duvidosos.length, 1, t);
    assert.equal(le([tipo(t, "8.00"), tipo(t, "-9.00")]).entradas, 1, t);
  }
  assert.equal(le([tipo("DÉBITO", "8.00"), tipo("OTHER", "-9.00")]).duvidosos.length, 1);
  const misto = le([tipo("DEBIT", "10.00"), tipo("XFER", "77.00"), tipo("CREDIT", "5.00"), tipo("OTHER", "-3.00")]);
  assert.deepEqual([misto.duvidosos.length, misto.entradas, misto.saidas.length], [2, 1, 1]);
  assert.equal(le([tipo("CREDIT", "8.00")]).entradas, 1);
  assert.equal(le([mov("20260905", "-8.00").replace("<STMTTRN>", '<STMTTRN id="1">')]).saidas.length, 1);
});

test("arquivo errado explica o que fazer", () => {
  const inteiro = ofx([mov("20260905", "-1234.56"), mov("20260906", "-77.00")]);
  for (const corte of ["-1234", "-1234.56<MEMO>Pag</STMTTRN>", "</BANKTRANLIST>"]) assert.throws(() => X.leOfx(bytes(inteiro.slice(0, inteiro.indexOf(corte) + corte.length))), /incompleto/);
  assert.throws(() => X.leOfx(bytes(inteiro.slice(0, inteiro.indexOf(".56")) + inteiro)), /incompleto/);
  assert.equal(X.leOfx(bytes(inteiro.replace("<OFX>", '<OFX xmlns="x">').replace("</OFX>", "</OFX >"))).contas[0].saidas.length, 2);
  for (const s of ["%PDF-1.4", "a;b;c"]) assert.throws(() => X.leOfx(bytes(s)), /não é um extrato OFX/);
  assert.throws(() => X.leOfx(new Uint8Array()), /vazio/);
  assert.throws(() => X.leOfx(bytes("<OFX><CCSTMTRS><STMTTRN><TRNAMT>-1</STMTTRN></CCSTMTRS></OFX>")), /cartão/);
  const dois = X.leOfx(bytes(ofx([mov("20260901", "-1.00")]) + ofx([mov("20260901", "-2.00"), mov("20260902", "-3.00")])));
  assert.deepEqual(dois.contas.map(c => c.saidas.length), [1, 2]);
});

test("mesmo valor e dia confere; até 3 dias avisa; 4 dias não é par", () => {
  assert.deepEqual([compara([pag(5, 10)], [mov("20260905", "-10.00")]).conferem, compara([pag(5, 10)], [mov("20260905", "-10.00")]).pontos], [1, 0]);
  assert.deepEqual(tipos(compara([pag(4, 10)], [mov("20260907", "-10.00")])), ["outra-data:1"]);
  assert.deepEqual(tipos(compara([pag(4, 10)], [mov("20260908", "-10.00")])), ["so-planilha:1", "so-banco:1"]);
  assert.deepEqual(tipos(compara([pag(4, 10)], [mov("20260904", "-10.01")])), ["so-planilha:1", "so-banco:1"]);
});

test("cobranças iguais: três e três conferem; três e duas viram aviso com a sobra", () => {
  const tres = () => [pag(5, 54), pag(5, 54), pag(5, 54)], s = mov("20260905", "-54.00");
  assert.equal(compara(tres(), [s, s, s]).conferem, 3);
  const r = compara(tres(), [s, s]);
  assert.deepEqual([r.conferem, ...tipos(r)], [0, "confuso:1"]);
  assert.match(r.grupos[0].itens[0].detalhe, /3 pagamentos e 2 saídas\. Sobra 1 pagamento/);
  assert.equal(r.grupos[0].itens.length, 5);
});

test("lote: só com uma soma possível no mesmo dia", () => {
  const r = compara([pag(5, 10, "A"), pag(5, 20, "B"), pag(5, 7, "C")], [mov("20260905", "-30.00")]);
  assert.deepEqual(tipos(r), ["so-planilha:1", "lote:1"]);
  assert.deepEqual(tipos(compara([pag(5, 10, "A"), pag(5, 20, "B"), pag(5, 12, "C"), pag(5, 18, "D")], [mov("20260905", "-30.00")])), ["so-planilha:4", "so-banco:1"]);
  assert.deepEqual(tipos(compara([pag(5, 10, "A"), pag(5, 20, "B")], [mov("20260905", "-30.00"), mov("20260905", "-30.00")])), ["so-planilha:2", "so-banco:2"]);
});

test("outra conta, outro mês, período curto e linha ilegível nunca somem calados", () => {
  const r = compara([pag(5, 10), pag(6, 20, "Loja", "11"), pag(25, 30), pag(null, 40), pag(7, null)],
    [mov("20260905", "-10.00"), mov("20260831", "-99.00")], { cab: "<DTSTART>20260831<DTEND>20260920" });
  assert.deepEqual([r.conferem, r.pagamentos, ...tipos(r)], [1, 2, "fora-do-periodo:1"]);
  assert.match(r.alertas.join(" "), /pode não cobrir 09\/2026 inteiro.*2 linhas da planilha ficaram fora/);
  assert.match(r.notas.join(" "), /1 lançamento de outra conta.*1 saída de outro mês/);
  assert.match(compara([pag(5, 10)], [mov("20260905", "-11.00")]).alertas.join(" "), /Nenhum pagamento bate/);
});

test("sem conta crédito é alerta; iguais viram grupo, não par", () => {
  const r = compara([pag(5, 10), pag(5, 10, "Loja", "")], [mov("20260905", "-10.00")]);
  assert.match(r.alertas.join(" "), new RegExp(`1 linha da planilha está sem conta crédito e fora da comparação: ${n}`));
  assert.deepEqual(r.notas, []);
  const g = compara([pag(5, 10, "Ana"), pag(5, 10, "Bia")], [mov("20260905", "-10.00", "PIX Bia"), mov("20260905", "-10.00", "PIX Ana")]);
  assert.deepEqual([g.conferem, new Set(g.pares.map(i => i.detalhe)).size, g.pares[0].detalhe], [2, 1, "Grupo 1: 2 pagamentos e 2 saídas de mesmo valor"]);
});

test("muitas linhas no mesmo dia não travam", () => {
  const ps = Array.from({ length: 750 }, (_, i) => pag(1 + (i % 30), 100 + i * 1.37)), ss = Array.from({ length: 10000 }, (_, i) => mov(`202609${String(1 + (i % 30)).padStart(2, "0")}`, `-${5000 + i}.01`));
  const antes = Date.now();
  compara(ps, ss);
  assert.ok(Date.now() - antes < 3000);
});

test("linha repetida no arquivo do banco é avisada", () => {
  const s = mov("20260905", "-10.00", "Pag", "<FITID>7");
  assert.match(compara([pag(5, 10), pag(5, 10)], [s, s]).alertas.join(" "), /mesmo identificador/);
});

test("nenhum pagamento nem saída some: toda linha aparece uma vez", () => {
  let semente = 7;
  const sorteia = k => (semente = (semente * 1103515245 + 12345) % 2147483648) % k;
  for (let v = 0; v < 400; v++) {
    const ps = Array.from({ length: sorteia(9) }, () => pag(1 + sorteia(9), 1 + sorteia(5), "F" + sorteia(3)));
    const ss = Array.from({ length: sorteia(9) }, (_, i) => mov(`2026090${1 + sorteia(9)}`, `-${1 + sorteia(8)}.00`, "s" + i));
    const r = compara(ps, ss), itens = [...r.grupos.flatMap(g => g.itens), ...r.pares];
    assert.deepEqual(itens.filter(i => i.onde === "Planilha").map(i => i.linha).sort(), ps.map(p => p.linha).sort());
    assert.deepEqual(itens.filter(i => i.onde === "Banco").map(i => i.descricao).sort(), ss.map((_, i) => "s" + i).sort());
    for (const d of new Set(r.pares.map(i => i.detalhe))) {
      const g = r.pares.filter(i => i.detalhe === d);
      assert.equal(new Set(g.map(i => i.data + i.valor)).size, 1);
      assert.equal(g.filter(i => i.onde === "Banco").length * 2, g.length);
    }
  }
});

test("exemplo e CSV", () => {
  const aba = Exemplo.abas[0].linhas;
  const res = R.confere(aba.slice(1), R.sugereColunas(aba, 0), R.expande(Exemplo.contas), { mes: Exemplo.mes });
  const r = X.compara(res.registros, X.leOfx(bytes(Exemplo.extrato)).contas[0], { credito: "10", mes: Exemplo.mes });
  assert.deepEqual(tipos(r).filter(t => /^(confuso|outra-data|so-banco)/.test(t)), ["so-banco:1", "confuso:1", "outra-data:1"]);
  const csv = X.comparacaoCsv(compara([pag(5, 10, "=1+1")], [mov("20260905", "-10.00", "@x")]), "E", "p.xlsx", "e.ofx");
  assert.ok(csv.includes(";'=1+1, Papel;") && csv.includes(";'@x;"));
});
