/* Extrato do banco (OFX): leitura e comparação com os pagamentos. Sem tela e sem rede; nada é guardado. */
(function (raiz, fabrica) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = fabrica(require("./regras.js"));
  else raiz.Extrato = fabrica(raiz.Regras);
})(typeof globalThis !== "undefined" ? globalThis : this, function (R) {
  "use strict";
  const DIAS = 3; // diferença de data aceita para ainda parecer o mesmo pagamento: sexta a segunda
  const { plural } = R;

  // ---------- Leitura ----------

  const ENTIDADES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  const semEntidades = s => s.replace(/&(?:(amp|lt|gt|quot|apos|nbsp)|#(\d{1,6}));/gi, (tudo, nome, n) =>
    (nome ? ENTIDADES[nome.toLowerCase()] : +n > 31 && +n < 0xd800 ? String.fromCharCode(+n) : " "));

  /** Data do OFX: AAAAMMDD, com ou sem hora e fuso. Vale o dia que o banco escreveu. */
  function leDataOfx(s) {
    const m = /^(\d{8})(?:\d{4}(?:\d{2})?(?:[.,]\d+)?)?\s*(?:\[[^\]]*\]?)?$/.exec(s);
    const d = R.leData(m ? m[1] : s);
    return d && d.ano >= 2000 && d.ano < 2100 ? d : null;
  }

  /** Centavos, ou null se houver dúvida. "1.234" pode ser mil ou um e pouco: não adivinha. */
  function leValorOfx(s) {
    return R.leValor(s.replace(/\s+/g, "").replace(/^([+-]?)(?=[.,]\d)/, (t, sinal) => sinal + "0").replace(/([.,]\d{2})0{2,}$/, "$1"));
  }

  // Alguns bancos põem linhas de saldo no meio dos lançamentos
  const SALDO = /^(s a l d o|saldo( (anterior|do dia|dia|final|inicial|total|disponivel|parcial|atual|em conta|bloqueado).*)?)$/;

  const TIPO_SAIDA = /^(DEBIT|DEBITO|DEB|D|PAYMENT|FEE|SRVCHG|CHECK|ATM|POS|DIRECTDEBIT|REPEATPMT|CASH)$/;
  const TIPO_ENTRADA = /^(CREDIT|CREDITO|CRED|C|DEP|DIRECTDEP|DIV|INT)$/;

  /**
   * Devolve { contas: [{ nome, inicio, fim, saidas, entradas, duvidosos, idsRepetidos }], cartoes }.
   * saidas: [{ data, centavos, descricao }], com centavos positivos. Tudo que não deu para entender vai em duvidosos.
   */
  function leOfx(bytes) {
    if (!bytes.length) throw new Error("O arquivo do extrato está vazio.");
    const conteudo = R.decodifica(bytes);
    const quantos = re => (conteudo.match(re) || []).length, abertos = quantos(/<OFX(\s[^<>]*)?>/gi);
    if (!abertos) {
      throw new Error("Este arquivo não é um extrato OFX. No site do banco, exporte o extrato da conta no formato OFX, às vezes chamado de Money. PDF e planilha não servem aqui.");
    }
    // Download interrompido: o que falta não aparece, e o último valor pode estar pela metade
    if (quantos(/<\/OFX\s*>/gi) < abertos) {
      throw new Error("O extrato está incompleto: o arquivo termina antes do fim. Baixe de novo no site do banco.");
    }
    const sgml = conteudo.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (t, dentro) => dentro.replace(/&/g, "&amp;").replace(/</g, "&lt;"));
    const contas = [];
    let conta = null, mov = null, foraDoAssunto = false, cartoes = 0, servidor = null;
    const abre = () => { conta = { banco: "", numero: "", de: null, ate: null, movs: [] }; contas.push(conta); };
    const etiqueta = /<(\/?)([A-Z0-9_.]+)(?:\s[^<>]*)?\/?>([^<]*)/gi;
    for (let m; (m = etiqueta.exec(sgml));) {
      const fecha = Boolean(m[1]), nome = m[2].toUpperCase(), valor = semEntidades(m[3]).replace(/\s+/g, " ").trim();
      if (nome === "CCSTMTRS" || nome === "INVSTMTRS") {
        foraDoAssunto = !fecha; mov = null; conta = null;
        if (!fecha) cartoes++;
      } else if (foraDoAssunto) continue;
      else if (nome === "STMTRS") { mov = null; if (fecha) conta = null; else abre(); }
      else if (nome === "STMTTRN") {
        mov = null;
        if (!fecha) { if (!conta) abre(); mov = {}; conta.movs.push(mov); }
      } else if (nome === "BANKTRANLIST" && fecha) mov = null;
      else if (fecha || !valor) continue;
      else if (mov) { if (!(nome in mov)) mov[nome] = valor; }
      else if (nome === "DTSERVER") servidor = leDataOfx(valor);
      else if (!conta) continue;
      else if (nome === "BANKID" && !conta.banco) conta.banco = valor;
      else if (nome === "ACCTID" && !conta.numero) conta.numero = valor;
      else if (nome === "DTSTART" && !conta.de) conta.de = leDataOfx(valor);
      else if (nome === "DTEND" && !conta.ate) conta.ate = leDataOfx(valor);
    }
    if (!contas.length) {
      throw new Error(cartoes ? "Este arquivo é de cartão de crédito ou investimento. Aqui só dá para comparar o extrato da conta corrente."
        : "O arquivo é OFX, mas não tem nenhum lançamento de conta corrente.");
    }
    return { contas: contas.map((c, i) => fechaConta(c, i, servidor)), cartoes };
  }

  function fechaConta(c, i, servidor) {
    const saidas = [], duvidosos = [], ids = new Map();
    let entradas = 0;
    const lidos = c.movs.map(m => ({ m, data: leDataOfx(m.DTPOSTED || ""), centavos: leValorOfx(m.TRNAMT || ""), descricao: descreve(m) }));
    const eSaldo = l => SALDO.test(R.normal(l.descricao));
    const temNegativo = lidos.some(l => l.centavos < 0 && !eSaldo(l));
    const tipoDe = m => R.normal(m.TRNTYPE).toUpperCase();
    // Se uma saída veio positiva num arquivo que usa negativos, o sinal deste arquivo não serve para os tipos sem direção
    const sinalConfiavel = temNegativo && !lidos.some(l => l.centavos > 0 && TIPO_SAIDA.test(tipoDe(l.m)));
    for (const l of lidos) {
      const { m, data, centavos, descricao } = l, tipo = tipoDe(m);
      const duvida = porque => duvidosos.push({ data: data ? R.texto(data) : m.DTPOSTED || "", valor: centavos === null ? m.TRNAMT || "" : R.formataReais(centavos), descricao, porque });
      if (!data) { duvida("A data não dá para ler"); continue; }
      if (centavos === null) { duvida("O valor não dá para ler"); continue; }
      if (!centavos) continue;
      // Valor positivo é entrada, a não ser que o tipo diga outra coisa ou que o banco nunca use sinal negativo
      const entrada = centavos > 0 && (TIPO_ENTRADA.test(tipo) || (sinalConfiavel && !TIPO_SAIDA.test(tipo)));
      if (entrada) { entradas++; continue; }
      if (eSaldo(l)) { duvida("Parece uma linha de saldo, não um pagamento"); continue; }
      if (centavos > 0 && temNegativo && TIPO_SAIDA.test(tipo)) { duvida("O banco diz que é saída, mas o valor veio positivo"); continue; }
      if (centavos > 0 && !TIPO_SAIDA.test(tipo)) { duvida("O arquivo não diz se o dinheiro entrou ou saiu"); continue; }
      saidas.push({ data, centavos: Math.abs(centavos), descricao });
      const id = m.FITID && [m.FITID, dia(data), centavos, descricao].join("\u0001");
      if (id) ids.set(id, (ids.get(id) || 0) + 1);
    }
    // O período escrito pelo banco nem sempre bate com os lançamentos; e nada depois do dia em que o arquivo foi gerado
    const dias = lidos.filter(l => l.data).map(l => l.data).sort((a, b) => dia(a) - dia(b));
    const menor = (a, b) => (!a ? b : !b ? a : dia(a) <= dia(b) ? a : b), maior = (a, b) => (!a ? b : !b ? a : dia(a) >= dia(b) ? a : b);
    const ate = c.ate && servidor ? menor(c.ate, servidor) : c.ate;
    const final = c.numero.replace(/\s/g, "").slice(-4);
    return {
      nome: [c.banco && `Banco ${c.banco}`, final && `conta com final ${final}`].filter(Boolean).join(", ") || `Conta ${i + 1}`,
      inicio: menor(c.de, dias[0]) || null, fim: maior(ate, dias[dias.length - 1]) || null,
      saidas, entradas, duvidosos, idsRepetidos: [...ids.values()].filter(n => n > 1).reduce((s, n) => s + n, 0)
    };
  }

  function descreve(m) {
    const a = m.NAME || "", b = m.MEMO || "";
    if (R.normal(b).includes(R.normal(a))) return b || a;
    return R.normal(a).includes(R.normal(b)) ? a : `${a} ${b}`;
  }

  // ---------- Comparação ----------

  const dia = d => Date.UTC(d.ano, d.mes - 1, d.dia) / 86400000;
  const longe = (a, b) => Math.abs(dia(a.data) - dia(b.data));

  function agrupa(lista, chave) {
    const m = new Map();
    for (const x of lista) { const k = chave(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
    return m;
  }

  /** Contas crédito da planilha, com quantos lançamentos cada uma tem. */
  const contasDoBanco = registros => [...agrupa(registros.filter(r => r.credito), r => r.credito)].map(([conta, rs]) => ({ conta, quantidade: rs.length }));

  /**
   * registros: os da conferência. extrato: uma das contas de leOfx. opcoes: { credito, mes: "aaaa-mm" ou "" }.
   * Só valor exato vira par. Quando há mais de um jeito de formar os pares, mostra tudo e não escolhe.
   */
  function compara(registros, extrato, opcoes) {
    const { credito, mes } = opcoes || {};
    const daConta = registros.filter(r => !credito || r.credito === credito), semConta = credito ? registros.filter(r => !r.credito) : [];
    const pagamentos = daConta.filter(r => r.data && r.centavos > 0);
    const conferem = [], outraData = [], confusos = [], sobraP = [], sobraS = [];

    const saidasPorValor = agrupa(extrato.saidas, s => s.centavos), pagosPorValor = agrupa(pagamentos, p => p.centavos);
    for (const valor of new Set([...pagosPorValor.keys(), ...saidasPorValor.keys()])) {
      let ps = pagosPorValor.get(valor) || [], ss = saidasPorValor.get(valor) || [];
      // Mesmo valor e mesmo dia, na mesma quantidade: confere
      const porDia = agrupa(ss, s => dia(s.data)), usados = new Set();
      for (const [d, iguais] of agrupa(ps, p => dia(p.data))) {
        const doDia = porDia.get(d) || [];
        if (doDia.length !== iguais.length) continue;
        conferem.push({ ps: iguais, ss: doDia });
        [...iguais, ...doDia].forEach(x => usados.add(x));
      }
      ps = ps.filter(p => !usados.has(p));
      ss = ss.filter(s => !usados.has(s));
      for (const g of gruposProximos(ps, ss)) {
        const umDia = l => new Set(l.map(x => dia(x.data))).size === 1;
        if (!g.ss.length) sobraP.push(...g.ps);
        else if (!g.ps.length) sobraS.push(...g.ss);
        else if (g.ps.length === g.ss.length && umDia(g.ps) && umDia(g.ss)) outraData.push(g);
        else confusos.push(g);
      }
    }
    const lotes = achaLotes(sobraP, sobraS);
    const noLote = new Set(lotes.flatMap(l => [l.s, ...l.ps]));
    const semLote = l => l.filter(x => !noLote.has(x)).sort((a, b) => dia(a.data) - dia(b.data));
    const { inicio, fim } = extrato;
    const noPeriodo = p => (!inicio || dia(p.data) >= dia(inicio)) && (!fim || dia(p.data) <= dia(fim));
    const doMes = s => !mes || R.chaveMes(s.data) === mes;
    const pagos = semLote(sobraP), sairam = semLote(sobraS);
    return monta({
      conferem, outraData, confusos, lotes, extrato, mes,
      soPlanilha: pagos.filter(noPeriodo), foraDoPeriodo: pagos.filter(p => !noPeriodo(p)),
      soBanco: sairam.filter(doMes), outroMes: sairam.filter(s => !doMes(s)),
      ilegiveis: daConta.filter(r => !pagamentos.includes(r)).map(r => r.linha), outrasContas: registros.length - daConta.length - semConta.length, semConta: semConta.map(r => r.linha),
      pagamentos: pagamentos.length
    });
  }

  /** Separa em grupos ligados por até DIAS de diferença. Todos já têm o mesmo valor. */
  function gruposProximos(ps, ss) {
    const grupos = [], faltam = new Set([...ps, ...ss]), eSaida = new Set(ss);
    while (faltam.size) {
      const fila = [faltam.values().next().value], g = { ps: [], ss: [] };
      faltam.delete(fila[0]);
      for (const x of fila) {
        g[eSaida.has(x) ? "ss" : "ps"].push(x);
        for (const y of faltam) if (eSaida.has(x) !== eSaida.has(y) && longe(x, y) <= DIAS) { fila.push(y); faltam.delete(y); }
      }
      grupos.push(g);
    }
    return grupos;
  }

  /**
   * Um débito igual à soma de vários pagamentos do mesmo dia. Só sugere quando existe uma única soma possível
   * e nenhum pagamento serve para dois débitos; somas ao acaso são comuns, então testa poucas.
   */
  function achaLotes(ps, ss) {
    const pagosPorDia = agrupa(ps, p => dia(p.data)), achados = [];
    for (const [d, saidas] of agrupa(ss, s => dia(s.data))) {
      const doDia = pagosPorDia.get(d) || [];
      if (doDia.length < 2) continue;
      const somas = new Map(saidas.map(s => [s.centavos, new Map()])); // valor da saída -> somas que dão nele
      const testa = l => {
        const doValor = l.length > 1 && somas.get(l.reduce((t, p) => t + p.centavos, 0));
        if (doValor) doValor.set(l.map(p => p.linha).sort((a, b) => a - b).join(), l);
      };
      testa(doDia);
      for (const l of agrupa(doDia, p => R.normal(p.fornecedor)).values()) testa(l);
      if (doDia.length <= 25) combina(doDia, 4, testa);
      for (const s of saidas) if (somas.get(s.centavos).size === 1) achados.push({ s, ps: [...somas.get(s.centavos).values()][0] });
    }
    const usos = new Map();
    for (const l of achados) for (const p of l.ps) usos.set(p, (usos.get(p) || 0) + 1);
    return achados.filter(l => l.ps.every(p => usos.get(p) === 1));
  }

  function combina(lista, ate, testa, desde = 0, escolha = []) {
    if (escolha.length > 1) testa(escolha);
    if (escolha.length < ate) for (let i = desde; i < lista.length; i++) combina(lista, ate, testa, i + 1, [...escolha, lista[i]]);
  }

  // ---------- Resultado para a tela ----------

  const pago = (p, detalhe) => ({ onde: "Planilha", linha: p.linha, data: R.texto(p.data), valor: R.formataReais(p.centavos),
    descricao: [p.fornecedor || "sem fornecedor", p.historico].filter(Boolean).join(", "), detalhe: detalhe || "" });
  const saiu = (s, detalhe) => ({ onde: "Banco", linha: "", data: R.texto(s.data), valor: R.formataReais(s.centavos), descricao: s.descricao || "sem descrição", detalhe: detalhe || "" });
  /** Dois ou mais iguais viram grupo: a quantidade bate, mas não dá para dizer qual é de qual. */
  const pares = (grupos) => grupos.flatMap(({ ps, ss }, i) => {
    const d = ps.length === 1 ? `Par ${i + 1}` : `Grupo ${i + 1}: ${ps.length} pagamentos e ${ss.length} saídas de mesmo valor`;
    return [...ps.map(p => pago(p, d)), ...ss.map(s => saiu(s, d))];
  });
  const listaLinhas = l => `${l.slice(0, 12).join(", ")}${l.length > 12 ? ` e mais ${l.length - 12}` : ""}`;
  const pagamentosN = n => plural(n, "pagamento", "pagamentos"), saidasN = n => plural(n, "saída", "saídas");

  function monta(c) {
    const grupos = [], conta = l => l.reduce((t, g) => t + g.ps.length, 0), soma = l => R.formataReais(l.reduce((t, x) => t + x.centavos, 0));
    const poe = (tipo, quantidade, titulo, explica, fazer, itens) => { if (itens.length) grupos.push({ tipo, quantidade, titulo, explica, fazer, itens }); };
    poe("so-planilha", c.soPlanilha.length, `Está na planilha, mas não achei no banco: ${pagamentosN(c.soPlanilha.length)}`,
      `Nenhuma saída com o mesmo valor até ${DIAS} dias antes ou depois. Total: R$ ${soma(c.soPlanilha)}.`,
      "Veja se foi pago por outra conta, se teve juros ou desconto, ou se o valor ou a data está errado na planilha.", c.soPlanilha.map(p => pago(p)));
    poe("so-banco", c.soBanco.length, `Saiu do banco, mas não está na planilha: ${saidasN(c.soBanco.length)}`,
      `Total: R$ ${soma(c.soBanco)}. Pode ser tarifa, transferência, pagamento que faltou lançar ou lançado em outra conta.`,
      "Inclua na planilha o que faltou. O que não for pagamento, confirme com a contabilidade como lançar.", c.soBanco.map(s => saiu(s)));
    poe("confuso", c.confusos.length, `Mais de um par possível: ${plural(c.confusos.length, "caso", "casos")}`,
      "O valor é o mesmo e as datas são próximas, então não dá para saber qual saída é de qual pagamento.",
      "Compare com o extrato. Se sobrar pagamento, ele pode estar repetido na planilha; se sobrar saída, pode faltar um lançamento.",
      c.confusos.flatMap(({ ps, ss }, i) => {
        const sobra = ps.length - ss.length;
        const d = `Caso ${i + 1}: ${pagamentosN(ps.length)} e ${saidasN(ss.length)}. ` + (sobra > 0 ? `Sobra ${pagamentosN(sobra)}` : sobra < 0 ? `Sobra ${saidasN(-sobra)}` : "A quantidade é a mesma");
        return [...ps.map(p => pago(p, d)), ...ss.map(s => saiu(s, d))];
      }));
    poe("lote", c.lotes.length, `Pode ser pagamento em lote: ${plural(c.lotes.length, "caso", "casos")}`,
      "Uma saída do banco é igual à soma de vários pagamentos do mesmo dia. É só uma sugestão: a soma pode bater por acaso.",
      "Confirme no comprovante do banco quais pagamentos entraram no lote.",
      c.lotes.flatMap(({ s, ps }, i) => [saiu(s, `Lote ${i + 1}`), ...ps.map(p => pago(p, `Lote ${i + 1}`))]));
    poe("outra-data", conta(c.outraData), `Mesmo valor, data diferente: ${pagamentosN(conta(c.outraData))}`,
      `A saída do banco está até ${DIAS} dias antes ou depois da data da planilha.`,
      "Veja se é o mesmo pagamento e se a planilha deve usar a data em que o dinheiro saiu.",
      pares(c.outraData));
    poe("fora-do-periodo", c.foraDoPeriodo.length, `Fora do período do extrato: ${pagamentosN(c.foraDoPeriodo.length)}`,
      "A data do pagamento não está coberta por este extrato, então não deu para conferir.", "Baixe do banco um extrato que inclua esses dias.", c.foraDoPeriodo.map(p => pago(p)));
    poe("duvidoso", c.extrato.duvidosos.length, `Linhas do extrato que não deu para usar: ${c.extrato.duvidosos.length}`,
      "Elas ficaram fora da comparação.", "Confira estas linhas direto no extrato do banco.",
      c.extrato.duvidosos.map(d => ({ onde: "Banco", linha: "", data: d.data, valor: d.valor, descricao: d.descricao || "sem descrição", detalhe: d.porque })));

    const alertas = [], { inicio, fim } = c.extrato;
    if (!c.extrato.saidas.length) alertas.push("Este extrato não tem nenhuma saída. Confira se é a conta e o período certos.");
    else if (c.pagamentos && !c.conferem.length && !c.outraData.length && !c.confusos.length && !c.lotes.length) {
      alertas.push("Nenhum pagamento bate com este extrato. Confira se o extrato, a conta e o mês são os certos.");
    }
    if (!c.pagamentos) alertas.push("Nenhum pagamento da planilha pôde ser comparado.");
    if (c.mes && inicio && fim) {
      const [ano, m] = c.mes.split("-").map(Number), ultimo = new Date(Date.UTC(ano, m, 0)).getUTCDate();
      if (dia(inicio) > dia({ ano, mes: m, dia: 1 }) || dia(fim) < dia({ ano, mes: m, dia: ultimo })) {
        alertas.push(`O extrato vai de ${R.texto(inicio)} a ${R.texto(fim)} e pode não cobrir ${R.mostraMes(c.mes)} inteiro. Confira se falta algum dia.`);
      }
    }
    if (c.ilegiveis.length) alertas.push(`${plural(c.ilegiveis.length, "linha da planilha ficou", "linhas da planilha ficaram")} fora da comparação, porque a data ou o valor não dá para usar: ${listaLinhas(c.ilegiveis)}.`);
    if (c.semConta.length) alertas.push(`${plural(c.semConta.length, "linha da planilha está", "linhas da planilha estão")} sem conta crédito e fora da comparação: ${listaLinhas(c.semConta)}. Preencha a conta e confira de novo.`);
    if (c.extrato.idsRepetidos) alertas.push(`${saidasN(c.extrato.idsRepetidos)} do extrato têm o mesmo identificador, data, valor e descrição de outra. O arquivo pode ter linhas repetidas; confira no site do banco.`);

    const notas = [];
    if (c.outrasContas) notas.push(`${plural(c.outrasContas, "lançamento de outra conta não entrou", "lançamentos de outras contas não entraram")} na comparação.`);
    if (c.outroMes.length) notas.push(`${plural(c.outroMes.length, "saída de outro mês, sem par na planilha, não foi listada", "saídas de outros meses, sem par na planilha, não foram listadas")}.`);
    if (c.extrato.entradas) notas.push(`${plural(c.extrato.entradas, "entrada de dinheiro não foi conferida", "entradas de dinheiro não foram conferidas")}.`);
    return { conferem: conta(c.conferem), pagamentos: c.pagamentos, saidas: c.extrato.saidas.length - c.outroMes.length, grupos, alertas, notas,
      pontos: grupos.reduce((t, g) => t + g.quantidade, 0), pares: pares(c.conferem) };
  }

  function comparacaoCsv(res, empresa, arquivo, extrato) {
    const linhas = [["Situação", "Onde", "Linha da planilha", "Data", "Valor", "Descrição", "Detalhe", "O que fazer"]];
    const resumo = t => linhas.push(["Resumo", "", "", "", "", t, "", ""]);
    resumo(`Empresa: ${empresa}. Planilha: ${arquivo}. Extrato: ${extrato}.`);
    resumo(`Conferem em valor e data: ${res.conferem} de ${pagamentosN(res.pagamentos)}. Pontos para ver: ${res.pontos}.`);
    [...res.alertas, ...res.notas].forEach(resumo);
    const poe = (situacao, i, fazer) => linhas.push([situacao, i.onde, i.linha, i.data, i.valor, i.descricao, i.detalhe, fazer]);
    for (const g of res.grupos) for (const i of g.itens) poe(g.titulo, i, g.fazer);
    for (const i of res.pares) poe("Confere em valor e data", i, "");
    return "\ufeff" + linhas.map(l => l.map(R.celulaCsv).join(";")).join("\r\n") + "\r\n";
  }

  return { leOfx, leDataOfx, leValorOfx, contasDoBanco, compara, comparacaoCsv };
});
