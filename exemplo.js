/* Dados inventados do botão "Ver com exemplo". Cada linha provoca um aviso ou erro diferente. */
(function (raiz, fabrica) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = fabrica();
  else raiz.Exemplo = fabrica();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const t = 1, a = 0;
  const contas = [
    ["1", "1", "ATIVO", t], ["2", "1.01", "ATIVO CIRCULANTE", t], ["3", "1.01.01", "DISPONIBILIDADES", t],
    ["4", "1.01.01.01", "BANCOS", t], ["10", "1.01.01.01.0001", "Banco Modelo conta corrente", a],
    ["500", "2.01.01.01", "IMPOSTOS A PAGAR", t], ["501", "2.01.01.01.0001", "Imposto Exemplo a recolher", a],
    ["502", "2.01.01.01.0002", "Taxa municipal a recolher", a], ["700", "3.01.01.01", "DESPESAS GERAIS", t],
    ["710", "3.01.01.01.0001", "Material de escritório", a], ["720", "3.01.01.01.0002", "Energia elétrica", a],
    ["730", "3.01.01.01.0003", "Telefone e internet", a], ["740", "3.01.01.01.0004", "Viagens e deslocamentos", a],
    ["750", "3.01.01.01.0005", "Feiras e eventos", a], ["760", "3.01.01.01.0006", "Assinaturas de programas", a]
  ];
  const d = (dia, mes) => ({ ano: 2026, mes: mes || 3, dia });
  const linhas = [
    ["", "Vencimento", "", "", "Pago", "", "Fornecedor", "", "Histórico"],
    ["0001", d(2), "710", "10", 184.9, 25, "Papelaria Lápis Azul", "de", "Material de escritório"],
    ["0002", d(3), "720", "10", 412.37, 25, "Energia Fictícia S.A.", "de", "Conta de luz"],
    ["0003", d(4), "740", "10", 96, 25, "Beatriz Exemplo", "de", "Reembolso viagem"],
    ["0004", d(5), "750", "10", 132.5, 25, "Caio Modelo", "de", "Reembolso viagem"],
    ["0005", d(6), "501", "10", 1250, 25, "Banco Modelo", "de", "Imposto exemplo"],
    ["0006", d(9), "502", "10", 980.45, 25, "Banco Modelo", "de", "Imposto exemplo"],
    ["0007", d(10), "503", "10", 1104.2, 25, "Banco Modelo", "de", "Imposto exemplo"],
    ["0008", d(11), "504", "10", 873.15, 25, "Banco Modelo", "de", "Imposto exemplo"],
    ["0009", d(12), "760", "10", 59.9, 25, "Programa Inventado Ltda", "de", "Assinatura mensal"],
    ["0010", d(12), "760", "10", 59.9, 25, "Programa Inventado Ltda", "de", "Assinatura mensal"],
    ["0011", d(13), "730", "10", 149.99, 25, "Telefonia Imaginária", "de", ""],
    ["0012", d(1, 4), "730", "10", 149.99, 25, "Telefonia Imaginária", "de", "Internet"],
    ["0013", d(16), "700", "10", 75, 25, "Loja Faz de Conta", "de", "Café e copa"],
    ["0014", "31/02/2026", "710", "10", 48.3, 25, "Papelaria Lápis Azul", "de", "Pastas"],
    ["0015", d(18), "710", "10", "1.234", 25, "Móveis de Mentira", "de", "Cadeira"],
    ["0015", d(19), "740", "10", 210, 25, "Hotel Hipotético", "de", "Hospedagem"],
    ["0017", d(20), "", "10", 35, 25, "Correio de Brinquedo", "de", "Envio de documentos"],
    ["0018", d(23), "710", "10", 0, 25, "Papelaria Lápis Azul", "de", "Troca de produto"],
    ["0019", d(24), "720", "10", 88.4, 25, "#N/D", "de", "Reparo elétrico"],
    ["", "", "", "", 6022.76, "", "", "", ""]
  ];
  /** Extrato inventado: tem par certo, data diferente, cobrança que saiu uma vez só e tarifa sem lançamento. */
  const saida = (dia, valor, nome) => `<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>202603${dia}<TRNAMT>-${valor}<FITID>${dia}${valor}<MEMO>${nome}</STMTTRN>`;
  const extrato = ["OFXHEADER:100", "DATA:OFXSGML", "", "<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKACCTFROM><BANKID>999<ACCTID>00012345</BANKACCTFROM>",
    "<BANKTRANLIST><DTSTART>20260301<DTEND>20260331",
    saida("02", "184.90", "Pagamento Papelaria Lapis Azul"), saida("04", "412.37", "Debito Energia Ficticia"),
    saida("04", "96.00", "PIX Beatriz Exemplo"), saida("05", "132.50", "PIX Caio Modelo"), saida("06", "1250.00", "Pagamento de imposto"),
    saida("09", "980.45", "Pagamento de imposto"), saida("10", "1104.20", "Pagamento de imposto"), saida("11", "873.15", "Pagamento de imposto"),
    saida("12", "59.90", "Programa Inventado"), saida("16", "75.00", "Loja Faz de Conta"), saida("20", "35.00", "Correio de Brinquedo"),
    saida("24", "88.40", "Reparo"), saida("31", "42.00", "Tarifa mensal da conta"),
    "</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>"].join("\r\n");
  /** Arquivo Excel do exemplo, para testar "Baixar planilha corrigida". */
  const bytes = XLSX => {
    const celula = v => (typeof v === "object" ? { t: "n", v: Date.UTC(v.ano, v.mes - 1, v.dia) / 86400000 + 25569, z: "dd/mm/yyyy" } : v);
    const livro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(livro, XLSX.utils.aoa_to_sheet(linhas.map(l => l.map(celula))), "Exemplo");
    return new Uint8Array(XLSX.write(livro, { type: "array", bookType: "xlsx" }));
  };
  return { bytes, extrato, mes: "2026-03", empresa: "Empresa Exemplo", arquivo: "exemplo-inventado.xlsx", contas, abas: [{ nome: "Exemplo", original: "Exemplo", linhas: linhas.map((c, i) => ({ n: i + 1, c })) }] };
});
