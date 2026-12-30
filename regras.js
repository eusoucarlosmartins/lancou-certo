/* Regras da conferência. Lógica pura: não toca na tela, na rede nem no armazenamento.
   Porte de .claude/skills/pagamentos-txt/converte.py, mais o aviso de contas em sequência. */
(function (raiz, fabrica) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = fabrica();
  else raiz.Regras = fabrica();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const CAMPOS = [
    { id: "data", nome: "Data do pagamento", obrigatorio: true },
    { id: "debito", nome: "Conta débito", obrigatorio: true },
    { id: "valor", nome: "Valor", obrigatorio: true },
    { id: "fornecedor", nome: "Fornecedor", obrigatorio: true },
    { id: "historico", nome: "Histórico", obrigatorio: true },
    { id: "numero", nome: "Número do lançamento", obrigatorio: false },
    { id: "credito", nome: "Conta crédito", obrigatorio: false },
    { id: "codHistorico", nome: "Código do histórico", obrigatorio: false },
    { id: "de", nome: "Palavra de ligação (\"de\")", obrigatorio: false },
    { id: "cnpjCpf", nome: "CNPJ ou CPF do fornecedor", obrigatorio: false } // só confere; não vai para o TXT
  ];
  const MODELO_DA_CASA = { numero: 0, data: 1, debito: 2, credito: 3, valor: 4, codHistorico: 5, fornecedor: 6, de: 7, historico: 8 };

  // ---------- Leitura de células ----------

  const ehData = v => v !== null && typeof v === "object";
  const dois = n => String(n).padStart(2, "0");

  /** Número inteiro vira texto sem ".0"; data vira dd/mm/aaaa. */
  function texto(v) {
    if (v === null || v === undefined) return "";
    if (ehData(v)) return `${dois(v.dia)}/${dois(v.mes)}/${v.ano}`;
    return String(v);
  }
  const inteiro = v => texto(v).trim();

  /** Só para comparar títulos de coluna. */
  function normal(v) {
    return texto(v).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/[^a-z0-9]+/g, " ").trim();
  }

  function dataValida(ano, mes, dia) {
    if (ano < 1 || mes < 1 || mes > 12 || dia < 1) return null;
    const bissexto = (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0;
    const dias = [31, bissexto ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mes - 1];
    return dia <= dias ? { ano, mes, dia } : null;
  }

  /** Número de série do Excel para dia do calendário, sem passar pelo fuso do computador. */
  function dataDoExcel(serie, base1904) {
    let n = Math.floor(serie);
    if (base1904) n += 1462;
    if (n < 1 || n === 60 || n > 2958465) return null; // 60 é o 29/02/1900, que não existiu
    const d = new Date((n - (n > 60 ? 25569 : 25568)) * 86400000);
    return { ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1, dia: d.getUTCDate() };
  }

  function leData(v) {
    if (ehData(v)) return dataValida(v.ano, v.mes, v.dia);
    const s = inteiro(v);
    let m;
    if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})$/.exec(s))) {
      let ano = +m[3];
      if (m[3].length === 2) ano += ano < 69 ? 2000 : 1900;
      return dataValida(ano, +m[2], +m[1]);
    }
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s)) || (m = /^(\d{4})(\d{2})(\d{2})$/.exec(s))) {
      return dataValida(+m[1], +m[2], +m[3]);
    }
    return null;
  }

  const ERRO_EXCEL = /^#(N\/D|N\/A|REF!|VALOR!|VALUE!|NOME\?|NAME\?|DIV\/0!|NULO!|NULL!|NÚM!|NUM!|ERRO!)$/i;
  const erroExcel = v => typeof v === "string" && ERRO_EXCEL.test(v.trim());

  /** Devolve centavos inteiros, ou null se o valor for ilegível ou ambíguo. */
  function leValor(v) {
    if (ehData(v) || v === null || v === undefined || typeof v === "boolean") return null;
    let s = String(v);
    if (typeof v === "string") {
      s = s.replace(/R\$/g, "").replace(/\u00a0/g, "").trim();
      // Só o formato brasileiro ou o de sistema (1234.56); "1.234" e "1,230.00" podem ser duas coisas
      if (/^[+-]?(\d+|\d{1,3}(\.\d{3})+)?,\d{0,2}$/.test(s) && /\d/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
      else if (!/^[+-]?\d+(\.\d{1,2})?$/.test(s)) return null;
    }
    const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(s);
    if (!m || !(m[2] || m[3])) return null;
    let casas = (m[3] || "").length - Number(m[4] || 0);
    let digitos = BigInt((m[2] || "") + (m[3] || ""));
    if (casas > 400 || casas < -30) return null;
    if (casas < 5) { digitos *= 10n ** BigInt(5 - casas); casas = 5; }
    const porCentavo = 10n ** BigInt(casas - 2);
    let centavos = digitos / porCentavo;
    const resto = digitos % porCentavo;
    if (resto * 2n > porCentavo) centavos += 1n;
    // Folga só para o ruído de ponto flutuante das fórmulas: menos de 0,00001 real
    const dif = digitos - centavos * porCentavo;
    if ((dif < 0n ? -dif : dif) >= 10n ** BigInt(casas - 5)) return null;
    const n = Number(centavos);
    return Number.isSafeInteger(n) ? (m[1] === "-" ? 0 - n : n) : null;
  }

  function formataReais(centavos) {
    const n = Math.abs(centavos);
    const reais = String(Math.floor(n / 100)).replace(/\B(?=(\d{3})+$)/g, ".");
    return `${centavos < 0 ? "-" : ""}${reais},${dois(n % 100)}`;
  }

  // ---------- CNPJ e CPF ----------

  /** Dígito pelo módulo 11; letra vale o código ASCII menos 48, a regra do CNPJ com letras. */
  function digito(s, pesoMaximo) {
    let soma = 0, peso = 2;
    for (let i = s.length - 1; i >= 0; i--) {
      soma += (s.charCodeAt(i) - 48) * peso;
      peso = peso === pesoMaximo ? 2 : peso + 1;
    }
    return soma % 11 < 2 ? "0" : String(11 - soma % 11);
  }
  const fecha = (s, pesoMaximo) => {
    const base = s.slice(0, -2), um = digito(base, pesoMaximo);
    return !/^(.)\1*$/.test(s) && s.endsWith(um + digito(base + um, pesoMaximo));
  };
  const cpfCerto = s => /^\d{11}$/.test(s) && fecha(s, 11);
  const cnpjCerto = s => /^[0-9A-Z]{12}\d\d$/.test(s) && fecha(s, 9);

  /**
   * Confere só os dígitos: não diz se o número existe nem de quem é. Devolve { codigo, motivo }; codigo vazio é
   * célula sem número, e motivo vazio é número que fecha. O motivo não repete o número, porque CPF é dado pessoal.
   */
  function leCnpjCpf(v) {
    // Texto copiado de site traz marcas invisíveis; "11222333000181.0" é número que outro programa exportou
    const escrito = inteiro(v).replace(/\p{Cf}/gu, "").trim().replace(/^(\d+)\.0$/, "$1");
    if (erroExcel(v)) return { codigo: escrito, motivo: `A célula tem erro do Excel: ${escrito}` };
    const codigo = escrito.normalize("NFKC").toUpperCase().replace(/^(CNPJ|CPF)(\s*\/\s*(CNPJ|CPF))?(?![0-9A-Z])[\s:]*(N[O°]?[.:]?\s+)?/, "").replace(/[\s.\/\-\u2010-\u2015\u2212]/g, "");
    if (!codigo || cpfCerto(codigo) || cnpjCerto(codigo)) return { codigo, motivo: "" };
    // O Excel tira os zeros do começo quando a célula é número
    const n = codigo.length, cheio = codigo.padStart(14, "0");
    // De 7 a 11 algarismos, um CPF errado poderia fechar por acaso como CNPJ; por isso a filial precisa começar com 00
    if (/^\d{1,13}$/.test(escrito) && (cpfCerto(codigo.padStart(11, "0")) || (cnpjCerto(cheio) && (n < 7 || n > 11 || cheio.startsWith("00", 8))))) return { codigo, motivo: "" };
    return { codigo, motivo: /^\d+([.,]\d+)?E\+?\d+$/i.test(escrito) ? "O Excel abreviou o número. Formate a célula como texto e digite de novo"
      : codigo.includes("*") ? "Está incompleto, com asteriscos"
      : !/\d/.test(codigo) ? "Não tem número"
      : (n === 11 || n === 14) && /^(.)\1*$/.test(codigo) ? "É um algarismo só, repetido"
      : /^\d{11}$/.test(codigo) || /^[0-9A-Z]{12}\d\d$/.test(codigo) ? "Os dois últimos dígitos não combinam com o resto do número"
      : n === 14 ? "No CNPJ, os dois últimos precisam ser algarismos, e o resto, só letras e algarismos"
      : `Tem ${plural(n, "caractere", "caracteres")}, sem contar pontos e traços. CNPJ tem 14 e CPF tem 11` };
  }

  // ---------- Leitura de arquivos ----------

  function decodifica(bytes) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch (e) {
      return new TextDecoder("windows-1252").decode(bytes);
    }
  }

  function separadorCsv(conteudo) {
    const conta = c => conteudo.split(c).length - 1;
    return conta("\t") > Math.max(conta(";"), conta(",")) ? "\t" : conta(";") >= conta(",") ? ";" : ",";
  }

  function leCsv(conteudo) {
    const sep = separadorCsv(conteudo);
    const linhas = [];
    let linha = [], celula = "", aspas = false, inicioAspas = 0, vazia = true;
    const fechaCelula = () => { linha.push(celula); celula = ""; vazia = true; };
    const fechaLinha = () => { fechaCelula(); linhas.push(linha); linha = []; };
    for (let i = 0; i < conteudo.length; i++) {
      const c = conteudo[i];
      if (aspas) {
        if (c !== '"') celula += c;
        else if (conteudo[i + 1] === '"') { celula += '"'; i++; }
        else aspas = false;
      } else if (c === '"' && vazia) { aspas = true; vazia = false; inicioAspas = linhas.length + 1; }
      else if (c === sep) fechaCelula();
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && conteudo[i + 1] === "\n") i++;
        fechaLinha();
      } else { celula += c; vazia = false; }
    }
    if (aspas) throw new Error(`O arquivo tem aspas abertas e não fechadas na linha ${inicioAspas}. Corrija essa linha e tente de novo.`);
    if (celula || linha.length) fechaLinha();
    return linhas;
  }

  const semVazias = linhas => linhas.filter(l => l.c.some(c => texto(c).trim()));

  function abaDoExcel(aba, base1904, XLSX) {
    const porLinha = new Map();
    for (const endereco of Object.keys(aba)) {
      if (endereco[0] === "!") continue;
      const cel = aba[endereco];
      let v = cel.v;
      if (v === undefined || v === null || cel.t === "z") continue;
      if (cel.t === "e") v = erroExcel(cel.w) ? cel.w : "#ERRO!";
      else if (v instanceof Date) v = { ano: v.getUTCFullYear(), mes: v.getUTCMonth() + 1, dia: v.getUTCDate() };
      else if (cel.t === "n" && cel.z && XLSX.SSF.is_date(cel.z)) v = dataDoExcel(v, base1904) || v;
      const { r, c } = XLSX.utils.decode_cell(endereco);
      if (!porLinha.has(r)) porLinha.set(r, []);
      porLinha.get(r)[c] = v;
    }
    return semVazias([...porLinha].sort((a, b) => a[0] - b[0])
      .map(([r, c]) => ({ n: r + 1, c: Array.from(c, x => (x === undefined ? "" : x)) })));
  }

  /** Devolve [{ nome, original, linhas: [{ n: linha na planilha, c: [células] }] }], só abas com conteúdo. */
  function leArquivo(bytes, nomeArquivo, XLSX) {
    const tipo = (/\.([^.]+)$/.exec(nomeArquivo) || ["", ""])[1].toLowerCase();
    if (!["xls", "xlsx", "xlsm", "csv"].includes(tipo)) {
      throw new Error("Tipo de arquivo não aceito. Use .xls, .xlsx ou .csv.");
    }
    if (!bytes.length) throw new Error("O arquivo está vazio.");
    const comeca = (...b) => b.every((x, i) => bytes[i] === x);
    const excel = comeca(0xd0, 0xcf, 0x11, 0xe0) || comeca(0x50, 0x4b, 0x03, 0x04);
    let abas;
    if (excel) {
      let livro;
      try {
        livro = XLSX.read(bytes, { type: "array", cellNF: true, cellDates: false, cellHTML: false, cellFormula: false });
      } catch (e) {
        if (/password|encrypt/i.test(e.message)) throw new Error("O arquivo tem senha. Salve uma cópia sem senha e tente de novo.");
        throw new Error("Não foi possível ler o arquivo. Abra no Excel, salve de novo como .xlsx e tente outra vez.");
      }
      const info = livro.Workbook || {};
      const base1904 = Boolean(info.WBProps && info.WBProps.date1904);
      abas = livro.SheetNames.map((nome, i) => ({
        nome: nome + (info.Sheets && info.Sheets[i] && info.Sheets[i].Hidden ? " (oculta)" : ""),
        original: nome,
        linhas: abaDoExcel(livro.Sheets[nome] || {}, base1904, XLSX)
      }));
    } else if (tipo === "csv") {
      abas = [{ nome: "CSV", original: "CSV", linhas: semVazias(leCsv(decodifica(bytes)).map((c, i) => ({ n: i + 1, c }))) }];
    } else {
      // Muitos sistemas exportam página da web com nome .xls; datas e valores seriam lidos errado
      throw new Error("Este arquivo tem nome de Excel, mas o conteúdo não é de Excel. Abra no Excel, use Salvar como .xlsx e tente de novo.");
    }
    abas = abas.filter(a => a.linhas.length);
    if (!abas.length) throw new Error("O arquivo não tem nenhuma linha preenchida.");
    return abas;
  }

  // ---------- Plano de contas ----------

  const TITULOS_PLANO = {
    codigo: ["codigo reduzido", "cod reduzido", "conta reduzida", "reduzido", "codigo", "cod"],
    classificacao: ["classificacao", "classificacao contabil", "conta contabil", "estrutura"],
    nome: ["nome", "nome da conta", "descricao", "descricao da conta"],
    t: ["t", "tipo", "totalizadora", "tipo da conta", "sintetica analitica"]
  };

  function lePlano(abas) {
    for (const aba of abas) {
      for (let i = 0; i < Math.min(aba.linhas.length, 40); i++) {
        const titulos = aba.linhas[i].c.map(normal);
        const col = {};
        for (const campo of Object.keys(TITULOS_PLANO)) {
          const achado = TITULOS_PLANO[campo].find(t => titulos.includes(t));
          col[campo] = achado === undefined ? -1 : titulos.indexOf(achado);
        }
        if (col.codigo >= 0 && col.classificacao >= 0 && col.nome >= 0) {
          return montaPlano(aba.linhas.slice(i + 1), col, aba.linhas.slice(0, i));
        }
      }
    }
    throw new Error("Não encontramos os títulos Código, Classificação e Nome. Confira se este é o plano de contas exportado do sistema contábil.");
  }

  // Alguns sistemas exportam o nome da conta na codificação do DOS dentro de um arquivo do Windows:
  // "Veículos" chega como "Ve¡culos". Aqui, letra lida errado -> letra certa.
  const DO_DOS = { "\u00a0": "á", "‚": "é", "¡": "í", "¢": "ó", "£": "ú", "ƒ": "â", "ˆ": "ê", "“": "ô", "Æ": "ã", "ä": "õ", "‡": "ç", "…": "à",
    "µ": "Á", "\u0090": "É", "Ö": "Í", "à": "Ó", "é": "Ú", "¶": "Â", "Ò": "Ê", "â": "Ô", "Ç": "Ã", "å": "Õ", "€": "Ç" };
  const SO_DO_DOS = /[‚¡¢£ƒˆ“Æä‡…µ\u0090Ö¶Òå€]|[A-Z][àéâ][A-Z]/;

  function corrigeNomes(lista) {
    if (lista.some(c => /[¡¢ƒ]/.test(c.nome))) {
      for (const c of lista) if (SO_DO_DOS.test(c.nome)) c.nome = c.nome.replace(/[^\x00-\x7f]/g, x => DO_DOS[x] || x);
    }
    for (const c of lista) c.nome = c.nome.replace(/\s+/g, " ");
  }

  function montaPlano(linhas, col, antes) {
    const contas = new Map();
    let repetidos = 0, incompletas = 0;
    for (const { c } of linhas) {
      const codigo = inteiro(c[col.codigo]), classificacao = inteiro(c[col.classificacao]), nome = inteiro(c[col.nome]);
      if (!codigo) { incompletas++; continue; }
      if (contas.has(codigo)) repetidos++;
      const marca = col.t < 0 ? "" : normal(c[col.t]);
      contas.set(codigo, { codigo, classificacao, nome, totalizadora: ["t", "s", "sintetica", "totalizadora"].includes(marca) });
    }
    if (!contas.size) throw new Error("O plano de contas não tem nenhuma conta com código.");
    const lista = [...contas.values()];
    if (!lista.some(c => c.totalizadora)) deduzTotalizadoras(lista);
    corrigeNomes(lista);
    // "Consulta do plano de contas 123 - EMPRESA" vira sugestão de nome
    const titulo = antes.map(l => l.c.map(inteiro).filter(Boolean).join(" ")).find(t => /plano de contas/i.test(t)) || "";
    const nomeSugerido = titulo.replace(/^.*plano de contas\s*(\d+\s*)?-?\s*/i, "").trim().slice(0, 80);
    return { contas: lista, totalizadoras: lista.filter(c => c.totalizadora).length, repetidos, incompletas, nomeSugerido };
  }

  /** Sem a coluna T: é totalizadora a conta que tem filhas ou que está nos níveis de cima. */
  function deduzTotalizadoras(lista) {
    if (!lista.some(c => c.classificacao.includes("."))) { deduzPorPrefixo(lista); return; }
    const pais = new Set();
    let maisFundo = 0;
    for (const { classificacao } of lista) {
      const partes = classificacao.split(".");
      maisFundo = Math.max(maisFundo, partes.length - 1);
      for (let n = 1; n < partes.length; n++) pais.add(partes.slice(0, n).join("."));
    }
    for (const c of lista) {
      const pontos = c.classificacao.split(".").length - 1;
      // A regra dos níveis só vale em plano de 5 níveis, como os que a contabilidade exporta
      c.totalizadora = pais.has(c.classificacao) || (maisFundo >= 4 && pontos < 3);
    }
  }

  /** Classificação sem pontos (1, 101, 10101): só deduz se a numeração for mesmo em níveis. */
  function deduzPorPrefixo(lista) {
    const classes = new Set(lista.map(c => c.classificacao));
    const niveis = [...new Set([...classes].map(c => c.length))].sort((a, b) => a - b);
    const pais = new Set();
    // Numeração corrida (1, 2, ... 120) também tem prefixos; por isso as três travas
    if (niveis.length < 3 || lista.every(c => c.classificacao === c.codigo)) return;
    for (const c of classes) {
      if (!/^\d+$/.test(c)) return;
      const nivel = niveis.indexOf(c.length);
      if (!nivel) continue;
      const pai = c.slice(0, niveis[nivel - 1]);
      if (!classes.has(pai) || /^0+$/.test(c.slice(pai.length))) return;
      pais.add(pai);
    }
    for (const c of lista) c.totalizadora = pais.has(c.classificacao);
  }

  // ---------- Colunas da planilha ----------

  const TITULOS = {
    data: ["data do pagamento", "data de pagamento", "data pagamento", "data pagto", "data pgto", "dt pagamento", "dt pagto", "pago em", "data da baixa", "vencimento", "data de vencimento", "data vencimento", "data", "pagamento"],
    debito: ["conta debito", "conta de debito", "conta a debito", "debito", "cta debito", "conta deb", "deb"],
    credito: ["conta credito", "conta de credito", "conta a credito", "credito", "cta credito", "conta cred", "cred"],
    valor: ["valor pago", "valor do pagamento", "pago", "valor", "valor total", "valor r", "vlr", "total"],
    codHistorico: ["codigo do historico", "codigo historico", "cod do historico", "cod historico", "cod hist", "historico numero", "numero do historico", "historico padrao"],
    fornecedor: ["fornecedor", "nome do fornecedor", "favorecido", "beneficiario", "razao social", "nome"],
    historico: ["historico", "complemento do historico", "complemento", "descricao", "observacao"],
    numero: ["numero do lancamento", "n do lancamento", "no do lancamento", "lancamento", "numero", "num", "no", "n", "item"],
    de: ["de"],
    cnpjCpf: ["", " do fornecedor", " fornecedor", " do favorecido", " favorecido", " do beneficiario", " beneficiario"]
      .flatMap(fim => ["cnpj cpf", "cpf cnpj", "cnpj ou cpf", "cpf ou cnpj", "cnpj", "cpf"].map(t => t + fim))
  };

  function pareceCabecalho(linha) {
    return linha.c.every(c => !ehData(c) && typeof c !== "number" && !(inteiro(c) && (leData(c) || leValor(c) !== null)));
  }

  function porTitulo(celulas) {
    const titulos = celulas.map(normal), mapa = {}, usadas = new Set();
    for (const campo of Object.keys(TITULOS)) {
      for (const t of TITULOS[campo]) {
        const i = titulos.findIndex((x, k) => x === t && !usadas.has(k));
        if (i >= 0) { mapa[campo] = i; usadas.add(i); break; }
      }
    }
    return mapa;
  }

  function ehModeloDaCasa(celulas) {
    const t = Array.from({ length: Math.max(9, celulas.length) }, (_, i) => normal(celulas[i]));
    return t[1].includes("vencimento") && t[4] === "pago" && t[6] === "fornecedor" && t[8] === "historico" &&
      [0, 2, 3, 5, 7].every(i => !t[i]);
  }

  function pareceDadosDaCasa(linhas) {
    const amostra = linhas.slice(0, 5);
    return amostra.length > 0 && amostra.every(({ c }) => c.length >= 7 && leData(c[1]) && leValor(c[4]) !== null &&
      [0, 2, 3, 5].every(i => /^\d+$/.test(inteiro(c[i]))) && inteiro(c[6]) && !/^\d+$/.test(inteiro(c[6])));
  }

  /** Índice (em linhas) do cabeçalho, ou -1. */
  function achaCabecalho(linhas) {
    let melhor = -1, pontos = 1;
    linhas.slice(0, 20).forEach((l, i) => {
      if (!pareceCabecalho(l)) return;
      const mapa = porTitulo(l.c);
      const n = Object.keys(mapa).filter(k => k !== "de" && k !== "cnpjCpf").length;
      if (n > pontos) { pontos = n; melhor = i; }
    });
    return melhor;
  }

  function sugereColunas(linhas, cabecalho) {
    if (cabecalho >= 0) {
      const c = linhas[cabecalho].c;
      return ehModeloDaCasa(c) ? comCnpjCpf(linhas, cabecalho, MODELO_DA_CASA) : porTitulo(c);
    }
    return pareceDadosDaCasa(linhas) ? { ...MODELO_DA_CASA } : {};
  }

  /** Completa um mapa em que ninguém escolheu ainda a coluna de CNPJ ou CPF; -1 é escolha de não usar. */
  function comCnpjCpf(linhas, cabecalho, mapa) {
    if (mapa.cnpjCpf !== undefined || !(cabecalho >= 0)) return { ...mapa };
    const i = porTitulo(linhas[cabecalho].c).cnpjCpf;
    return i === undefined || Object.values(mapa).includes(i) ? { ...mapa } : { ...mapa, cnpjCpf: i };
  }

  /** Código curto que identifica um texto sem revelar o conteúdo. */
  function hash(s) {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (b >>> 0).toString(36) + "-" + (a >>> 0).toString(36);
  }

  /** Impressão digital dos títulos: serve para saber se o modelo mudou, sem guardar o texto. */
  function assinatura(linhas, cabecalho) {
    const s = cabecalho < 0 ? "sem cabecalho " + Math.max(...linhas.map(l => l.c.length)) : linhas[cabecalho].c.map(normal).join("|");
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
    return h.toString(36);
  }

  function letraColuna(i) {
    let s = "";
    for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s;
    return s;
  }

  function validaMapa(mapa) {
    const problemas = [];
    const faltam = CAMPOS.filter(c => c.obrigatorio && !(mapa[c.id] >= 0)).map(c => c.nome);
    if (faltam.length) problemas.push("Falta indicar: " + faltam.join(", ") + ".");
    const vistos = new Map();
    for (const c of CAMPOS) {
      if (!(mapa[c.id] >= 0)) continue;
      const i = mapa[c.id];
      if (vistos.has(i)) problemas.push(`A coluna ${letraColuna(i)} foi escolhida para "${vistos.get(i)}" e para "${c.nome}".`);
      else vistos.set(i, c.nome);
    }
    return problemas;
  }

  // ---------- Conferência ----------

  /** Sem acento, ponto, vírgula, barra vertical ou quebra de linha, que atrapalham a importação. */
  function limpa(v) {
    // Primeiro troca os caracteres parecidos (reticências, barra larga, frações); só depois tira o que atrapalha
    return texto(v).replace(/(\d)(?=[\u00bc-\u00be\u2150-\u215e])/g, "$1 ").normalize("NFKD").replace(/\u2044/g, "/")
      .replace(/[\x00-\x1f\x7f|]/g, " ").replace(/[–—]/g, "-").replace(/\./g, "").replace(/,/g, " ").replace(/[^\x20-\x7e]/g, "");
  }
  const temTexto = limpo => /[a-z0-9]/i.test(limpo);
  /** Para comparar textos: sem acento, minúsculas e espaços únicos. */
  const chave = limpo => limpo.toLowerCase().replace(/\s+/g, " ").trim();
  const chaveHistorico = limpo => chave(limpo).replace(/[\s-]*parcela \(.*?\)/g, "").trim();
  /** Texto que vai para o TXT. Espaço dobrado também faz alguns sistemas recusarem o arquivo. */
  const complemento = r => `${r.fornLimpo} ${r.deLimpo.trim() || "de"} ${r.histLimpo}`.replace(/\s+/g, " ").trim();
  // O limite muda de sistema para sistema e o da contabilidade não é conhecido; por isso é aviso, não erro
  const TEXTO_LONGO = 120;
  const chaveData = d => `${d.ano}${dois(d.mes)}${dois(d.dia)}`;

  /*
   * Memória da empresa: Map de código(fornecedor + histórico) -> { contas: [débito], mes: "aaaa-mm" }.
   * O código evita guardar o nome escrito, mas quem já desconfia de um nome consegue confirmar: não é segredo.
   * Parcela, data, mês e número de nota mudam a cada fechamento, por isso saem da chave. Outros números ficam:
   * "DARF 0561" e "DARF 2089", ou "loja 1" e "loja 2", são coisas diferentes.
   */
  const VERSAO_MEMORIA = "2:";
  // Só sai o que tem cara de data, parcela ou número de documento. Na dúvida o número fica: perder uma comparação
  // é melhor que confundir duas despesas. Pares: expressão e o que fica no lugar.
  const MUDA_TODO_MES = [
    [/\bparc(elas?)?\b[\s:]*\(?\s*\d+(\s*(\/|de)\s*\d+)?\s*\)?/g, " "],
    [/\b\d{1,3}[ao]?\s+parcela\b/g, " "],
    [/\(\s*\d{1,3}\s*\/\s*\d{1,3}\s*\)/g, " "],
    [/(^|[^\d\/-])\d{1,2}([\/-])(0?[1-9]|1[0-2])\2(20)?\d\d(?![\d\/-])/g, "$1 "],
    [/(^|[^\d\/-])(0[1-9]|1[0-2])([\/-]?20[2-9]\d|\/2\d)(?![\d\/-])/g, "$1 "],
    [/\b(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)([\s\/-]*(20)?2\d\b|$)/g, " "],
    [/\b(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b([\s\/-]*(de\s+)?(20)?2\d\b)?/g, " "],
    [/\b(nfs?-?e?|cte|notas?( fiscal| fiscais)?|pedido|boleto|fatura|recibo|doc|documento)\b[\s:#-]*((no|nr|num|numero)\b[\s:#-]*)?\d+(\s*(\/|-|\be\b|\s)\s*\d+)*\b/g, "$1 "]
  ];
  function chaveMemoria(r) {
    const forn = chave(r.fornLimpo);
    const hist = MUDA_TODO_MES.reduce((s, [re, fica]) => s.replace(re, fica), chave(r.histLimpo)).replace(/[^a-z0-9]+/g, " ").trim();
    return temTexto(forn) && hist && r.chaveHist ? VERSAO_MEMORIA + hash(forn + "\u0001" + hist) : "";
  }

  const chaveMes = d => `${d.ano}-${dois(d.mes)}`;
  const mostraMes = m => m.split("-").reverse().join("/");

  const nomesDeConta = { debito: "débito", credito: "crédito" };
  const TIPOS = {
    "erro-excel": ["Célula com erro do Excel", "A fórmula dessa célula falhou. Corrija a fórmula ou digite o valor no lugar dela."],
    "linha-solta": ["Linha sem data, conta e fornecedor", "Não contamos como lançamento. Se for uma linha de total ou de anotação, apague-a da planilha. Se for um pagamento, complete os dados."],
    numero: ["Número do lançamento ausente ou inválido", "Preencha a coluna do número só com algarismos."],
    "numero-repetido": ["Número do lançamento repetido", "Cada lançamento precisa de um número só dele. Renumere os repetidos."],
    data: ["Data que não dá para ler", "Escreva a data como dd/mm/aaaa ou formate a célula como data. Enquanto isso, a linha fica fora do total."],
    valor: ["Valor que não dá para ler", "Digite só o valor em reais, com vírgula e até duas casas, como 1.234,56. Valores como 1.234 ou 1,230.00 são recusados porque podem ser lidos de dois jeitos. Enquanto isso, a linha fica fora do total."],
    "valor-zero": ["Valor zerado ou negativo", "Pagamento precisa ter valor maior que zero. Confira o valor no comprovante."],
    codHistorico: ["Código do histórico ausente ou inválido", "Preencha o código do histórico só com algarismos."],
    fornecedor: ["Fornecedor vazio", "Preencha o nome do fornecedor."],
    "fornecedor-ilegivel": ["Fornecedor sem letras nem números", "O nome some no TXT, porque só vão letras sem acento e números. Escreva o nome do fornecedor desse jeito na planilha."],
    "historico-vazio": ["Histórico vazio", "Escreva do que se trata o pagamento, para a contabilidade conseguir classificar."],
    "debito-igual-credito": ["Conta débito igual à conta crédito", "O lançamento se anula: tira e põe na mesma conta. Escolha a conta débito certa. Se a errada for a conta crédito, corrija na planilha."],
    "texto-longo": ["Texto longo para importar", `No TXT, fornecedor e histórico vão juntos. Com mais de ${TEXTO_LONGO} caracteres, alguns sistemas contábeis cortam ou recusam o texto. Encurte o histórico ou confirme o limite com a contabilidade.`],
    "data-futura": ["Data que ainda não chegou", "Um pagamento feito não pode ter data futura. Confira o dia, o mês e o ano no comprovante e corrija na planilha."],
    cnpjCpf: ["CNPJ ou CPF que não confere", "Compare com a nota ou o boleto e corrija na planilha. A página só faz a conta dos dígitos: não sabe se o número existe nem se é deste fornecedor. Isso não vai para o TXT."],
    meses: ["Datas em mais de um mês", "Confira se estes pagamentos são mesmo deste fechamento. A lista mostra os que estão fora do mês com mais lançamentos."]
  };
  for (const k of ["debito", "credito"]) {
    const n = nomesDeConta[k];
    TIPOS[k + "-vazia"] = [`Conta ${n} vazia`, "Preencha com o código da conta no plano de contas."];
    TIPOS[k + "-inexistente"] = [`Conta ${n} não existe no plano`, "Confira o código no plano de contas. Se a conta for nova, carregue o plano atualizado."];
    TIPOS[k + "-totalizadora"] = [`Conta ${n} é totalizadora`, "Conta totalizadora só soma outras e não recebe lançamento. Escolha a conta de detalhe dentro dela."];
  }

  function indicePlano(contas) {
    const plano = new Map(contas.map(c => [c.codigo, c]));
    const semZeros = new Map(); // código sem zeros à esquerda -> códigos do plano
    for (const c of plano.keys()) {
      const k = c.replace(/^0+(?=\d)/, "");
      if (/^\d+$/.test(c)) semZeros.set(k, [...(semZeros.get(k) || []), c]);
    }
    /** Código exato ou, se não houver, o único do plano que só difere nos zeros à esquerda. */
    const achaConta = conta => {
      if (plano.has(conta) || !/^\d+$/.test(conta)) return conta;
      const iguais = semZeros.get(conta.replace(/^0+(?=\d)/, "")) || [];
      return iguais.length === 1 ? iguais[0] : conta;
    };
    const nomeConta = c => (plano.has(c) ? plano.get(c).nome : c && !erroExcel(c) ? "não existe no plano" : "");
    return { plano, achaConta, nomeConta };
  }

  /**
   * linhas: [{ n, c }] só com dados (sem cabeçalho). mapa: campo -> índice da coluna. contas: lista do plano.
   * opcoes.mes: "aaaa-mm" do fechamento; sem ele, só avisa se houver mais de um mês. opcoes.hoje: { ano, mes, dia }.
   */
  function confere(linhas, mapa, contas, opcoes) {
    const { mes, hoje, memoria } = opcoes || {};
    const { plano, achaConta, nomeConta } = indicePlano(contas);
    const tem = campo => mapa[campo] >= 0;
    const problemas = [], porTipo = new Map(), registros = [];
    let soltas = 0, semCnpjCpf = 0;
    const item = (r, qual, detalhe) => {
      const conta = qual === "credito" ? r.credito : r.debito;
      return { linha: r.linha, numero: r.numero, data: r.data ? texto(r.data) : r.dataTexto, fornecedor: r.fornecedor,
        valor: r.centavos === null ? r.valorTexto : formataReais(r.centavos), conta, contaNome: nomeConta(conta), historico: r.historico, detalhe: detalhe || "" };
    };
    // Um item por linha; os itens do mesmo tipo ficam no mesmo grupo
    const aponta = (nivel, tipo, r, qual, detalhe) => {
      let g = porTipo.get(tipo);
      if (!g) {
        g = { nivel, tipo, titulo: TIPOS[tipo][0], fazer: TIPOS[tipo][1], explica: "", itens: [], quantidade: 0 };
        porTipo.set(tipo, g);
        problemas.push(g);
      }
      g.itens.push(item(r, qual, detalhe));
      g.quantidade++;
    };

    for (const { n, c } of linhas) {
      const cel = campo => (tem(campo) && c[mapa[campo]] !== undefined ? c[mapa[campo]] : "");
      const num = inteiro(cel("numero"));
      const r = {
        linha: n, numero: num ? num.padStart(4, "0") : "", data: leData(cel("data")), centavos: leValor(cel("valor")),
        debito: achaConta(inteiro(cel("debito"))), credito: achaConta(inteiro(cel("credito"))), codHistorico: inteiro(cel("codHistorico")),
        fornecedor: inteiro(cel("fornecedor")), historico: inteiro(cel("historico")),
        dataTexto: inteiro(cel("data")), valorTexto: typeof cel("valor") === "number" ? String(cel("valor")).replace(".", ",") : inteiro(cel("valor")),
        fornLimpo: limpa(cel("fornecedor")), deLimpo: limpa(cel("de")), histLimpo: limpa(cel("historico"))
      };
      if (!r.dataTexto && !r.debito && !r.fornecedor) { soltas++; aponta("erro", "linha-solta", r); continue; }
      registros.push(r);
      const comErro = CAMPOS.filter(x => x.id !== "cnpjCpf" && erroExcel(cel(x.id)));
      const ruim = campo => comErro.some(x => x.id === campo);
      if (comErro.length) aponta("erro", "erro-excel", r, null, comErro.map(x => `${x.nome}: ${inteiro(cel(x.id))}`).join("; "));
      r.numeroRuim = ruim("numero");
      // O que é erro do Excel não serve para comparar lançamentos
      r.chaveHist = ruim("historico") || ruim("debito") ? "" : chaveHistorico(r.histLimpo);
      if (tem("numero") && !ruim("numero") && !/^\d+$/.test(r.numero)) aponta("erro", "numero", r);
      if (!r.data && !ruim("data")) {
        const serie = typeof cel("data") === "number" && dataDoExcel(cel("data"), false);
        aponta("erro", "data", r, null, !r.dataTexto ? "Célula vazia" : serie ? `Está como número: ${r.dataTexto}` : `Está escrito: ${r.dataTexto}`);
      }
      if (r.data && hoje && chaveData(r.data) > chaveData(hoje)) aponta("aviso", "data-futura", r);
      if (ruim("valor")) { /* já apontado */ }
      else if (r.centavos === null) {
        aponta("erro", "valor", r, null, !r.valorTexto ? "Célula vazia" : typeof cel("valor") === "number"
          ? `${r.valorTexto} tem mais de duas casas decimais; use ARRED(valor;2) no Excel` : `Está escrito: ${r.valorTexto}`);
      }
      else if (r.centavos <= 0) aponta("erro", "valor-zero", r);
      if (tem("codHistorico") && !ruim("codHistorico") && !/^\d+$/.test(r.codHistorico)) aponta("erro", "codHistorico", r);
      if (!r.fornecedor) aponta("erro", "fornecedor", r);
      else if (!ruim("fornecedor") && !temTexto(r.fornLimpo)) aponta("erro", "fornecedor-ilegivel", r);
      for (const qual of ["debito", "credito"]) {
        if (!tem(qual) || ruim(qual)) continue;
        const conta = r[qual];
        if (!conta) aponta("erro", qual + "-vazia", r, qual);
        else if (!plano.has(conta)) aponta("erro", qual + "-inexistente", r, qual);
        else if (plano.get(conta).totalizadora) aponta("erro", qual + "-totalizadora", r, qual);
      }
      if (tem("credito") && r.debito === r.credito && plano.has(r.debito) && !plano.get(r.debito).totalizadora) aponta("erro", "debito-igual-credito", r, "debito");
      if (!temTexto(r.histLimpo)) aponta("aviso", "historico-vazio", r);
      if (complemento(r).length > TEXTO_LONGO) aponta("aviso", "texto-longo", r, null, `${complemento(r).length} caracteres`);
      if (tem("cnpjCpf")) {
        const { codigo, motivo } = leCnpjCpf(cel("cnpjCpf"));
        if (!codigo) semCnpjCpf++;
        if (motivo) {
          aponta("aviso", "cnpjCpf", r, null, motivo);
          porTipo.get("cnpjCpf").itens.at(-1).codigo = codigo; // só para chaveAviso: número trocado traz o aviso de volta
        }
      }
    }
    const cnpjRuins = porTipo.get("cnpjCpf");
    if (cnpjRuins && registros.length > 1 && cnpjRuins.quantidade * 2 > registros.length) cnpjRuins.explica = "Mais da metade não confere. Veja se a coluna escolhida no passo 2 é a certa.";

    const legiveis = registros.filter(r => r.data && r.centavos !== null);
    const total = legiveis.reduce((s, r) => s + r.centavos, 0);
    const agrupa = (lista, chave) => {
      const m = new Map();
      for (const r of lista) { const k = chave(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
      return m;
    };

    if (tem("numero")) {
      const semZeros = n => n.replace(/^0+(?=\d)/, "");
      for (const [numero, rs] of agrupa(registros.filter(r => r.numero && !r.numeroRuim), r => semZeros(r.numero))) {
        if (rs.length > 1) rs.forEach(r => aponta("erro", "numero-repetido", r, null, `O número ${rs.every(r => r.numero === rs[0].numero) ? rs[0].numero : numero} aparece ${rs.length} vezes`));
      }
      const g = porTipo.get("numero-repetido");
      if (g) g.quantidade = new Set(g.itens.map(i => semZeros(i.numero))).size;
    }

    // Avisos que falam de um conjunto de lançamentos contam como um só
    const avisaGrupo = (tipo, titulo, explica, fazer, itens, sugestao) =>
      problemas.push({ nivel: "aviso", tipo, titulo, explica, fazer, itens, quantidade: 1, sugestao: sugestao || null });

    const meses = [...agrupa(legiveis, r => `${dois(r.data.mes)}/${r.data.ano}`)];
    const nomeMes = mes ? mostraMes(mes) : "";
    const foraDoMes = mes ? registros.filter(r => r.data && chaveMes(r.data) !== mes) : [];
    if (mes) {
      const comData = registros.filter(r => r.data);
      if (foraDoMes.length) {
        avisaGrupo("fora-do-mes", `Datas fora do fechamento de ${nomeMes}`,
          (foraDoMes.length === comData.length ? `Nenhum pagamento está em ${nomeMes}. ` : "") +
            [...agrupa(foraDoMes, r => mostraMes(chaveMes(r.data)))].map(([m, rs]) => `${m}: ${plural(rs.length, "lançamento", "lançamentos")}`).join("; ") + ".",
          foraDoMes.length === comData.length ? "Confira se o mês escolhido no passo 2 e a planilha são os certos."
            : "Confira se estes pagamentos são mesmo deste fechamento. Alguns sistemas recusam data fora do mês.", foraDoMes.map(r => item(r)));
      }
    } else if (meses.length > 1) {
      const principal = meses.reduce((a, b) => (b[1].length > a[1].length ? b : a))[0];
      avisaGrupo("meses", TIPOS.meses[0], meses.map(([m, rs]) => `${m}: ${plural(rs.length, "lançamento", "lançamentos")}`).join("; ") + ".",
        TIPOS.meses[1], meses.filter(([m]) => m !== principal).flatMap(([, rs]) => rs).map(r => item(r)));
    }

    const iguais = agrupa(legiveis, r => [chaveData(r.data), r.debito, r.credito, r.centavos, chave(r.fornLimpo), chave(r.histLimpo)].join("\u0001"));
    for (const rs of iguais.values()) {
      if (rs.length < 2) continue;
      avisaGrupo("identicos", `${rs.length} lançamentos idênticos: ${rs[0].fornecedor || "sem fornecedor"}, R$ ${formataReais(rs[0].centavos)}`,
        "Mesma data, conta, valor, fornecedor e histórico. Pode ser pagamento repetido na planilha ou cobranças iguais de verdade.",
        `Compare com o extrato. Se o pagamento saiu mesmo ${rs.length} vezes, está certo e não precisa mudar nada.`, rs.map(r => item(r)));
    }

    // Na sequência suspeita valem todas as linhas, mesmo as de data ou valor ilegível
    for (const rs of agrupa(registros.filter(r => r.chaveHist), r => r.chaveHist).values()) {
      const porConta = agrupa(rs, r => r.debito);
      if (porConta.size < 2) continue;
      const titulo = rs[0].historico;
      const sequencias = achaSequencias(rs);
      if (!sequencias.length) {
        avisaGrupo("historico-contas", `Mesmo histórico em contas diferentes: "${titulo}"`,
          [...porConta].map(([c, l]) => `${c ? `${c} ${nomeConta(c)}` : "sem conta"}: ${plural(l.length, "lançamento", "lançamentos")}`).join("; ") + ".",
          "Veja se a mesma despesa deveria ir sempre para a mesma conta. Se os casos forem diferentes de verdade, está certo.", rs.map(r => item(r)));
        continue;
      }
      const naSequencia = new Set(sequencias.flat());
      const fora = rs.filter(r => !naSequencia.has(r));
      const contasDe = l => [...new Set(l.map(r => r.debito))];
      const primeiras = [...new Set(sequencias.map(s => s[0].debito))].map(c => `${c} (${nomeConta(c)})`);
      const inicio = new Set(sequencias.map(s => s[0].debito)).size === 1 ? sequencias[0][0].debito : "";
      const sugestao = plano.has(inicio) && !plano.get(inicio).totalizadora
        ? { conta: inicio, linhas: rs.filter(r => naSequencia.has(r) && r.debito !== inicio).map(r => r.linha) } : null;
      avisaGrupo("sequencia", `Contas em sequência suspeita: "${titulo}"`,
        sequencias.map(s => { const cs = contasDe(s); return `A conta débito vai de ${cs[0]} a ${cs[cs.length - 1]}, de 1 em 1, com o mesmo histórico, em ${s.length} lançamentos.`; }).join(" ") +
          " Isso costuma acontecer quando a célula é arrastada no Excel e o número aumenta sozinho." +
          (fora.length ? ` O mesmo histórico também está em: ${contasDe(fora).map(c => (c ? `${c} (${nomeConta(c)})` : "sem conta")).join(", ")}.` : ""),
        `A conta provável é a primeira: ${primeiras.join(" ou ")}. Confirme com quem preencheu antes de corrigir; nada foi alterado.`,
        rs.map(r => item(r, null, naSequencia.has(r) ? "" : "Fora da sequência")), sugestao);
      const g = porTipo.get("debito-inexistente");
      if (g) {
        const ls = new Set([...naSequencia].map(r => r.linha));
        g.itens.forEach(i => { if (ls.has(i.linha)) i.detalhe = "Veja o aviso de contas em sequência"; });
      }
    }

    // Um aviso por conta lembrada, para a troca poder ser feita em grupo
    let reconhecidos = 0;
    const diferentes = new Map();
    for (const r of memoria && memoria.size ? registros : []) {
      const antes = memoria.get(chaveMemoria(r));
      const valem = antes ? antes.contas.filter(c => plano.has(c) && !plano.get(c).totalizadora) : [];
      if (!valem.length) continue;
      reconhecidos++;
      if (valem.includes(r.debito)) continue;
      const k = valem.join(" ");
      if (!diferentes.has(k)) diferentes.set(k, { contas: valem, rs: [] });
      diferentes.get(k).rs.push([r, antes.mes]);
    }
    for (const { contas: cs, rs } of diferentes.values()) {
      avisaGrupo("memoria", `Conta diferente da última vez: antes foi ${cs.map(c => `${c} ${nomeConta(c)}`).join(" ou ")}`,
        "O mesmo fornecedor, com o mesmo histórico, foi lançado em outra conta no fechamento que você guardou.",
        "Veja qual conta é a certa. Se a de agora estiver certa, marque como certo.",
        rs.map(([r, m]) => item(r, null, `Antes, em ${mostraMes(m)}: ${cs.join(" ou ")}`)),
        cs.length === 1 ? { conta: cs[0], linhas: rs.map(([r]) => r.linha) } : null);
    }

    if (!registros.length) {
      problemas.push({ nivel: "erro", tipo: "vazio", titulo: "Nenhum lançamento encontrado", explica: "", fazer: "Confira a aba e a linha do cabeçalho escolhidas.", itens: [], quantidade: 1 });
    }
    problemas.sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === "erro" ? -1 : 1));
    const soma = nivel => problemas.filter(p => p.nivel === nivel).reduce((s, p) => s + p.quantidade, 0);
    const ressalvas = [];
    if (naoConferidos(mapa)) ressalvas.push(naoConferidos(mapa));
    if (contas.length && !contas.some(c => c.totalizadora)) ressalvas.push(SEM_TOTALIZADORAS);
    if (semCnpjCpf) ressalvas.push(`Não conferimos o CNPJ ou CPF de ${plural(semCnpjCpf, "lançamento: célula vazia ou só com traço", "lançamentos: célula vazia ou só com traço")}.`);
    if (soltas) ressalvas.push(`${plural(soltas, "linha sem data, conta e fornecedor não foi contada", "linhas sem data, conta e fornecedor não foram contadas")} como lançamento.`);
    return {
      soltas, ressalvas, reconhecidos, mes: nomeMes, foraDoMes: foraDoMes.map(r => r.linha),
      quantidade: registros.length, total, foraDoTotal: registros.length - legiveis.length,
      erros: soma("erro"), avisos: soma("aviso"), problemas, registros,
      // Metade das linhas ilegível quase sempre é coluna trocada, não erro de digitação
      colunaSuspeita: ["data", "valor"].filter(t => porTipo.has(t) && porTipo.get(t).quantidade * 2 > registros.length),
      planoSuspeito: registros.length > 1 && porTipo.has("debito-inexistente") && porTipo.get("debito-inexistente").quantidade * 2 > registros.length,
      faltaParaTxt: faltam(mapa)
    };
  }

  const SEM_TOTALIZADORAS = "Não conferimos: conta totalizadora. Este plano não mostra quais contas só somam outras, então esse erro não será apontado.";
  const faltam = mapa => CAMPOS.filter(c => ["numero", "credito", "codHistorico"].includes(c.id) && !(mapa[c.id] >= 0)).map(c => c.nome);
  function naoConferidos(mapa) {
    const f = faltam(mapa);
    return f.length ? `Não conferimos: ${f.join(", ")} (${f.length === 1 ? "coluna não indicada" : "colunas não indicadas"}).` : "";
  }

  /** Trechos em que a conta repete ou sobe 1 a cada lançamento, com 3 ou mais contas distintas. */
  function achaSequencias(rs) {
    const trechos = [];
    let atual = [];
    const fecha = () => { if (new Set(atual.map(r => r.debito)).size >= 3) trechos.push(atual); };
    for (const r of rs) {
      const anterior = atual[atual.length - 1];
      const segue = anterior && /^\d{1,15}$/.test(r.debito) && /^\d{1,15}$/.test(anterior.debito) &&
        (r.debito === anterior.debito || Number(r.debito) === Number(anterior.debito) + 1);
      if (segue) atual.push(r);
      else { fecha(); atual = [r]; }
    }
    fecha();
    return trechos;
  }

  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

  // ---------- Correções feitas pela pessoa ----------

  /*
   * Uma correção é { id, linhas: [n], campos: { debito, credito, historico }, motivo } ou, para um aviso
   * marcado como certo, { id, certo: chaveAviso(p) }. As linhas lidas nunca mudam: a cada conferência as
   * correções são refeitas em ordem sobre uma cópia, então desfazer é só tirar a correção da lista.
   */
  const EDITAVEIS = ["debito", "credito", "historico"];

  const DE_CNPJ = "cnpj:"; // para reconhecer o aviso aceito mesmo com a coluna desligada
  /** Se algum lançamento ou conta do aviso mudar, a chave muda e o aviso volta. É um código, para não salvar nomes nem valores. */
  const chaveAviso = p => (p.tipo === "cnpjCpf" ? DE_CNPJ : "") + hash(JSON.stringify([p.tipo, p.titulo, p.itens.map(i => [i.linha, i.data, i.fornecedor, i.valor, i.conta, i.historico, ...(i.codigo ? [i.codigo] : [])])]));

  /**
   * Reconhece a mesma planilha pelo conteúdo e pelas colunas escolhidas, não pelo nome do arquivo. CNPJ ou CPF fica
   * de fora: não muda as correções, e quem passar a usar a coluna continua no mesmo trabalho salvo.
   */
  const idTrabalho = (empresa, aba, cabecalho, mapa) =>
    hash(JSON.stringify([empresa, aba.original, cabecalho, CAMPOS.filter(c => c.id !== "cnpjCpf").map(c => (mapa[c.id] >= 0 ? mapa[c.id] : -1)), aba.linhas]));

  /** Reconhece a aba pelo conteúdo, sem depender das colunas: serve para achar o trabalho salvo ao reabrir. */
  const idFolha = aba => hash(JSON.stringify([aba.original, aba.linhas]));

  /**
   * Leva as correções para uma versão nova do arquivo, só quando não há dúvida de que a linha é o mesmo lançamento:
   * número, fornecedor, contas e histórico iguais, e data ou valor também. Se outros lançamentos têm o mesmo
   * fornecedor, contas e histórico, uma linha apagada faria um passar por outro; então a data e o valor precisam ser
   * iguais e o grupo precisa ocupar as mesmas linhas. Se o arquivo novo já traz a correção, não há o que levar.
   * perdidas: linhas do arquivo anterior em que a correção não foi levada.
   */
  function levaEdicoes(edicoes, antigas, novas, mapa) {
    const porN = ls => new Map(ls.map(l => [l.n, l.c]));
    const cel = (c, campo) => (mapa[campo] >= 0 ? inteiro(c[mapa[campo]]) : "");
    const original = porN(antigas), corrigida = porN(aplica(antigas, mapa, edicoes).linhas), nova = porN(novas);
    const mexidas = new Set(edicoes.flatMap(e => (e.campos ? e.linhas : [])));
    const data = c => { const d = mapa.data >= 0 && leData(c[mapa.data]); return d ? chaveData(d) : cel(c, "data"); };
    const valor = c => { const v = mapa.valor >= 0 ? leValor(c[mapa.valor]) : null; return v === null ? cel(c, "valor") : v; };
    const parecido = c => JSON.stringify(["fornecedor", ...EDITAVEIS].map(x => cel(c, x)));
    const grupos = ls => { const m = new Map(); for (const [n, c] of ls) m.set(parecido(c), [...(m.get(parecido(c)) || []), n]); return m; };
    const antes = grupos(original), jaCorrigidos = grupos(corrigida), depois = grupos(nova);
    const mesmo = (a, b, gruposDeA) => {
      if (cel(a, "numero") !== cel(b, "numero") || parecido(a) !== parecido(b)) return false;
      const la = gruposDeA.get(parecido(a)), lb = depois.get(parecido(b)), d = data(a) === data(b), v = valor(a) === valor(b);
      return la.length === 1 && lb.length === 1 ? d || v : d && v && la.join() === lb.join();
    };
    const leva = new Set(), perdidas = [];
    for (const n of mexidas) {
      const a = original.get(n), b = nova.get(n);
      if (a && b && mesmo(corrigida.get(n), b, jaCorrigidos)) continue;
      if (a && b && mesmo(a, b, antes)) leva.add(n);
      else perdidas.push(n);
    }
    return {
      perdidas: perdidas.sort((x, y) => x - y),
      edicoes: validaEdicoes(edicoes.map(e => (e.campos ? { ...e, linhas: e.linhas.filter(n => leva.has(n)) } : e)))
    };
  }

  /** Correções vindas do navegador: aceita só o que conhece e numera de novo. */
  function validaEdicoes(lista) {
    const boas = [];
    for (const e of Array.isArray(lista) ? lista : []) {
      if (!e) continue;
      if (typeof e.certo === "string") { boas.push({ id: boas.length + 1, certo: e.certo }); continue; }
      if (!Array.isArray(e.linhas) || !e.linhas.length || !e.linhas.every(Number.isInteger) || !e.campos) continue;
      const campos = {};
      for (const c of EDITAVEIS) if (typeof e.campos[c] === "string" && e.campos[c]) campos[c] = e.campos[c];
      if (Object.keys(campos).length) boas.push({ id: boas.length + 1, linhas: [...e.linhas], campos, motivo: typeof e.motivo === "string" ? e.motivo : "" });
    }
    return boas;
  }

  function aplica(linhas, mapa, edicoes) {
    const novas = linhas.map(l => ({ n: l.n, c: [...l.c] }));
    const porLinha = new Map(novas.map(l => [l.n, l]));
    const mudancas = [];
    for (const e of edicoes) {
      if (!e.campos) continue;
      for (const n of e.linhas) {
        const l = porLinha.get(n);
        if (!l) continue;
        for (const campo of EDITAVEIS) {
          const i = mapa[campo], depois = e.campos[campo];
          if (depois === undefined || !(i >= 0)) continue;
          const antes = inteiro(l.c[i]);
          if (antes === depois) continue;
          while (l.c.length < i) l.c.push("");
          l.c[i] = depois;
          mudancas.push({ id: e.id, linha: n, campo, antes, depois, motivo: e.motivo || "" });
        }
      }
    }
    return { linhas: novas, mudancas };
  }

  /** Confere já com as correções. Devolve também o que mudou, os avisos aceitos e as correções que ainda valem. */
  function confereCorrigida(linhas, mapa, contas, edicoes, opcoes) {
    const feito = aplica(linhas, mapa, edicoes);
    const res = confere(feito.linhas, mapa, contas, opcoes);
    const certos = new Map(edicoes.filter(e => e.certo).map(e => [e.certo, e.id]));
    const ficam = [];
    res.aceitos = [];
    for (const p of res.problemas) {
      const id = p.nivel === "aviso" ? certos.get(chaveAviso(p)) : undefined;
      if (id === undefined) ficam.push(p);
      else { res.aceitos.push({ id, problema: p }); res.avisos -= p.quantidade; }
    }
    res.problemas = ficam;
    const { achaConta, nomeConta } = indicePlano(contas), porLinha = new Map(res.registros.map(r => [r.linha, r]));
    res.mudancas = feito.mudancas.map(m => {
      const r = porLinha.get(m.linha), nome = c => (m.campo === "historico" ? "" : nomeConta(achaConta(c)));
      return { ...m, antesNome: nome(m.antes), depoisNome: nome(m.depois), numero: r ? r.numero : "", fornecedor: r ? r.fornecedor : "",
        data: !r ? "" : r.data ? texto(r.data) : r.dataTexto, valor: !r ? "" : r.centavos === null ? r.valorTexto : formataReais(r.centavos) };
    });
    const valem = new Set([...res.mudancas.map(m => m.id), ...res.aceitos.map(a => a.id)]);
    const guardado = e => e.certo && e.certo.startsWith(DE_CNPJ) && !(mapa.cnpjCpf >= 0);
    res.edicoes = edicoes.filter(e => valem.has(e.id) || guardado(e));
    return res;
  }

  /** Contas que recebem lançamento, por código, classificação ou palavras do nome. */
  function buscaContas(contas, termo, limite) {
    const palavras = normal(termo).split(" ").filter(Boolean), numero = termo.trim();
    if (!palavras.length) return { achadas: [], total: 0 };
    const grupos = new Map(contas.map(c => [c.classificacao, c.nome]));
    const nota = c => {
      if (/^[\d.]+$/.test(numero)) {
        return c.codigo === numero ? 0 : c.codigo.startsWith(numero) ? 1 : c.classificacao.startsWith(numero) ? 2 : -1;
      }
      const nome = normal(c.nome);
      if (!palavras.every(p => nome.includes(p))) return -1;
      return nome.startsWith(palavras[0]) ? 0 : 1;
    };
    const achadas = contas.filter(c => !c.totalizadora).map(c => ({ c, n: nota(c) })).filter(x => x.n >= 0).sort((a, b) => a.n - b.n);
    return {
      total: achadas.length,
      achadas: achadas.slice(0, limite).map(({ c }) => ({ ...c, grupo: grupos.get(c.classificacao.replace(/\.[^.]*$/, "")) || "" }))
    };
  }

  /**
   * Arquivo novo com as correções. Relê o que gerou e só devolve se tudo, fora as correções, continuar igual.
   * aba: índice em abas. Devolve { bytes, extensao }.
   */
  function planilhaCorrigida(bytes, nomeArquivo, abas, aba, mapa, mudancas, XLSX) {
    const finais = new Map(mudancas.map(m => [`${m.linha} ${m.campo}`, m])); // vale a última de cada célula
    const csv = abas[aba].original === "CSV" && /\.csv$/i.test(nomeArquivo) && !(bytes[0] === 0x50 && bytes[1] === 0x4b) && bytes[0] !== 0xd0;
    let saida;
    if (csv) {
      const conteudo = decodifica(bytes), sep = separadorCsv(conteudo), linhas = leCsv(conteudo);
      for (const m of finais.values()) {
        const l = linhas[m.linha - 1];
        while (l.length < mapa[m.campo]) l.push("");
        l[mapa[m.campo]] = m.depois;
      }
      // Sem a proteção de celulaCsv: aqui o conteúdo tem de sair igual ao que entrou, inclusive "-10,00"
      const celula = v => (v.includes(sep) || /["\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
      saida = new TextEncoder().encode("\ufeff" + linhas.map(l => l.map(celula).join(sep)).join("\r\n") + "\r\n");
    } else {
      const livro = XLSX.read(bytes, { type: "array", cellNF: true, cellStyles: true, cellDates: false, cellHTML: false, cellFormula: true });
      const folha = livro.Sheets[abas[aba].original];
      const area = XLSX.utils.decode_range(folha["!ref"]);
      for (const m of finais.values()) {
        const c = mapa[m.campo], endereco = XLSX.utils.encode_cell({ r: m.linha - 1, c }), antes = folha[endereco];
        const temNumero = antes && antes.t === "n" ||
          (!m.antes || erroExcel(m.antes)) && abas[aba].linhas.some(l => typeof l.c[c] === "number");
        // Código com zero à esquerda continua texto; os outros seguem o tipo que a coluna já usa
        folha[endereco] = m.campo !== "historico" && temNumero && /^[1-9]\d{0,14}$/.test(m.depois)
          ? { t: "n", v: Number(m.depois) } : { t: "s", v: m.depois };
        area.e.c = Math.max(area.e.c, c);
      }
      folha["!ref"] = XLSX.utils.encode_range(area);
      saida = new Uint8Array(XLSX.write(livro, { type: "array", bookType: "xlsx", compression: true }));
    }
    const extensao = csv ? "csv" : "xlsx";
    const relida = leArquivo(saida, "x." + extensao, XLSX);
    const valor = v => (erroExcel(v) ? "#ERRO!" : texto(v));
    const igual = (a, b) => a.length === b.length && a.every((l, k) => l.n === b[k].n &&
      Array.from({ length: Math.max(l.c.length, b[k].c.length) }).every((_, i) => valor(l.c[i]) === valor(b[k].c[i])));
    const esperada = abas[aba].linhas.map(l => ({ n: l.n, c: [...l.c] }));
    for (const m of finais.values()) {
      const l = esperada.find(x => x.n === m.linha);
      while (l.c.length < mapa[m.campo]) l.c.push("");
      l.c[mapa[m.campo]] = m.depois;
    }
    if (relida.length !== abas.length || !relida.every((a, i) => igual(a.linhas, i === aba ? esperada : abas[i].linhas))) {
      throw new Error("Não foi possível gerar a planilha corrigida sem mudar outros dados. Baixe a lista de mudanças e corrija no Excel.");
    }
    return { bytes: saida, extensao };
  }

  // ---------- Memória da empresa ----------

  /** Guarda a conta de cada fornecedor + histórico. Deixa de fora o que ainda é duvidoso, para não aprender erro. */
  function aprende(res, memoria) {
    const aberta = p => ["sequencia", "historico-contas", "memoria", "data-futura"].includes(p.tipo);
    const sempre = p => ["sequencia", "data-futura"].includes(p.tipo); // nem marcadas como certas
    const fora = new Set([...res.problemas.filter(aberta), ...(res.aceitos || []).map(a => a.problema).filter(sempre)]
      .flatMap(p => p.itens.map(i => i.linha)));
    const vistos = new Map();
    let candidatos = 0;
    for (const r of res.registros) {
      const k = chaveMemoria(r);
      if (!k || !r.data || !r.debito || fora.has(r.linha)) continue;
      candidatos++;
      const v = vistos.get(k) || { contas: [], mes: "", linhas: 0 }, m = chaveMes(r.data);
      v.linhas++;
      if (!v.contas.includes(r.debito)) v.contas.push(r.debito);
      if (m > v.mes) v.mes = m;
      vistos.set(k, v);
    }
    const nova = new Map(memoria);
    // Conferir de novo um mês antigo não apaga o que veio depois
    let aprendidos = 0;
    for (const [k, { contas, mes, linhas }] of vistos) {
      if (nova.has(k) && mes < nova.get(k).mes) continue;
      nova.set(k, { contas, mes });
      aprendidos += linhas;
    }
    return { memoria: nova, aprendidos, antigos: candidatos - aprendidos, fora: res.registros.length - candidatos };
  }

  /** Junta duas memórias da mesma empresa; em cada item vale o mês mais novo e, no empate, a atual. */
  function juntaMemoria(atual, outra) {
    const m = new Map(atual);
    for (const [k, v] of outra) if (!m.has(k) || v.mes > m.get(k).mes) m.set(k, v);
    return m;
  }

  const memoriaParaJson = m => Object.fromEntries([...m].map(([k, v]) => [k, [v.mes, ...v.contas]]));
  function memoriaDeJson(o) {
    const m = new Map();
    for (const [k, v] of Object.entries(o && typeof o === "object" ? o : {})) {
      if (k.startsWith(VERSAO_MEMORIA) && Array.isArray(v) && v.length > 1 && v.every(x => typeof x === "string" && x) && /^\d{4}-\d{2}$/.test(v[0])) m.set(k, { mes: v[0], contas: v.slice(1) });
    }
    return m;
  }

  // ---------- Saídas ----------

  function mudancasCsv(res, empresa, arquivo, dia) {
    const linhas = [["Linha da planilha", "Número", "Data", "Fornecedor", "Valor", "O que mudou", "Antes", "Nome da conta antes", "Depois", "Nome da conta depois", "Motivo"]];
    linhas.push(["", "", "", "", "", `Empresa: ${empresa}. Planilha: ${arquivo}. Lista gerada em ${dia}.`, "", "", "", "", ""]);
    const nomes = { debito: "Conta débito", credito: "Conta crédito", historico: "Histórico" };
    for (const m of res.mudancas) {
      linhas.push([m.linha, m.numero, m.data, m.fornecedor, m.valor, nomes[m.campo], m.antes, m.antesNome, m.depois, m.depoisNome, m.motivo]);
    }
    for (const { problema: p } of res.aceitos) {
      for (const i of p.itens) linhas.push([i.linha, i.numero, i.data, i.fornecedor, i.valor, `Nada. Aviso marcado como certo: ${p.titulo}`, i.conta, i.contaNome, "", "", ""]);
    }
    return "\ufeff" + linhas.map(l => l.map(celulaCsv).join(";")).join("\r\n") + "\r\n";
  }

  function celulaCsv(v) {
    let s = String(v === null || v === undefined ? "" : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // o Excel executaria como fórmula
    return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function relatorioCsv(res, empresa, arquivo) {
    const linhas = [["Tipo", "Problema", "Linha da planilha", "Número", "Data", "Fornecedor", "Valor", "Conta", "Nome da conta", "Histórico", "Detalhe", "O que fazer"]];
    const resumo = t => linhas.push(["Resumo", t, "", "", "", "", "", "", "", "", "", ""]);
    resumo(`Empresa: ${empresa}. Planilha: ${arquivo}.`);
    resumo(`Lançamentos: ${res.quantidade}. Total: R$ ${formataReais(res.total)}. Erros: ${res.erros}. Avisos: ${res.avisos}.`);
    if (res.mes) resumo(`Mês do fechamento: ${res.mes}.`);
    if (res.foraDoTotal) resumo(`Total incompleto: ${plural(res.foraDoTotal, "linha ficou", "linhas ficaram")} de fora por data ou valor ilegível.`);
    if (res.mudancas && res.mudancas.length) resumo(`Conferida já com ${plural(res.mudancas.length, "correção feita", "correções feitas")} na página. Veja a lista de mudanças.`);
    if (res.aceitos && res.aceitos.length) resumo(`${plural(res.aceitos.length, "aviso marcado", "avisos marcados")} como certo por quem conferiu: ${res.aceitos.map(a => a.problema.titulo).join("; ")}.`);
    res.ressalvas.forEach(resumo);
    for (const p of res.problemas) {
      const tipo = p.nivel === "erro" ? "Erro" : "Aviso";
      if (!p.itens.length) linhas.push([tipo, p.titulo, "", "", "", "", "", "", "", "", p.explica, p.fazer]);
      for (const i of p.itens) {
        linhas.push([tipo, p.titulo, i.linha, i.numero, i.data, i.fornecedor, i.valor, i.conta, i.contaNome, i.historico, i.detalhe || p.explica, p.fazer]);
      }
    }
    return "\ufeff" + linhas.map(l => l.map(celulaCsv).join(";")).join("\r\n") + "\r\n";
  }

  function valorTxt(centavos) {
    const n = Math.abs(centavos);
    return (centavos < 0 ? "-" : "") + `${Math.floor(n / 100)}.${dois(n % 100)}`.replace(/0+$/, "").replace(/\.$/, "");
  }

  /** forcar só ignora erro de conferência; nunca gera arquivo sem alguma linha. A tela não usa forcar. */
  function geraTxt(res, forcar) {
    const motivos = [];
    if (res.faltaParaTxt.length) motivos.push("Falta indicar a coluna: " + res.faltaParaTxt.join(", ") + ".");
    if (!res.quantidade) motivos.push("Nenhum lançamento encontrado.");
    if (res.soltas) motivos.push("Há linha sem data, conta e fornecedor. Apague ou complete a linha e confira de novo.");
    if (res.foraDoTotal) motivos.push("Há linha com data ou valor que não dá para ler. Corrija e confira de novo.");
    if (!motivos.length && res.erros && !forcar) motivos.push(`Corrija ${res.erros === 1 ? "o erro apontado" : `os ${res.erros} erros apontados`} e confira de novo.`);
    if (motivos.length) return { motivos, conteudo: null };
    const linhas = res.registros.map(r =>
      `${r.numero},${chaveData(r.data)},${r.debito},${r.credito},${valorTxt(r.centavos)},${r.codHistorico},${complemento(r)}`);
    return { motivos, conteudo: linhas.join("\r\n") + "\r\n\r\n" };
  }

  /**
   * Contas que podem estar erradas no TXT sem dar erro, porque existem no plano. A sequência aparece mesmo marcada
   * como certa; o mesmo histórico em contas diferentes e a conta diferente da última vez, só enquanto ninguém confirmou.
   */
  function sequenciasNoTxt(res) {
    const marcadas = (res.aceitos || []).map(a => a.problema);
    return [...res.problemas, ...marcadas].filter(p => p.tipo === "sequencia" || (["historico-contas", "memoria"].includes(p.tipo) && !marcadas.includes(p))).map(p => {
      const porConta = new Map();
      for (const i of p.itens) porConta.set(i.conta, [...(porConta.get(i.conta) || []), i]);
      return {
        titulo: p.titulo, marcada: marcadas.includes(p),
        contas: [...porConta].map(([conta, itens]) => `${conta ? `${conta} ${itens[0].contaNome}`.trim() : "sem conta"}: ${plural(itens.length, "lançamento", "lançamentos")}`)
      };
    });
  }

  /** Linhas que vão para o TXT sem histórico, mesmo com o aviso marcado como certo. */
  const semHistoricoNoTxt = res => res.registros.filter(r => !temTexto(r.histLimpo)).map(r => r.linha);

  // ---------- Cópia dos planos (JSON) ----------

  /** Aceita só o que conhece; devolve lista de empresas limpa ou lança erro em português. */
  function validaEmpresas(lista) {
    if (!Array.isArray(lista)) throw new Error("O arquivo não é uma cópia de planos desta página.");
    return lista.map(validaEmpresa);
  }

  /** Para dados salvos danificados: separa o que dá para usar. boas: [{ nome, contas, original }] */
  function aproveitaEmpresas(lista) {
    const boas = [];
    let perdidas = Array.isArray(lista) ? 0 : 1;
    for (const original of Array.isArray(lista) ? lista : []) {
      try { boas.push({ ...validaEmpresa(original), original }); } catch (e) { perdidas++; }
    }
    return { boas, perdidas };
  }

  function validaEmpresa(e) {
    const nome = e && typeof e.nome === "string" ? e.nome.trim().slice(0, 80) : "";
    if (!nome || !Array.isArray(e.contas) || !e.contas.length) throw new Error("A cópia tem uma empresa sem nome ou sem contas.");
    const contas = e.contas.map(c => {
      if (!Array.isArray(c) || typeof c[0] !== "string" || !c[0] || typeof c[1] !== "string" || typeof c[2] !== "string") {
        throw new Error(`A cópia tem uma conta inválida na empresa ${nome}.`);
      }
      return [c[0], c[1], c[2], c[3] ? 1 : 0];
    });
    return { nome, contas };
  }
  const compacta = contas => contas.map(c => [c.codigo, c.classificacao, c.nome, c.totalizadora ? 1 : 0]);
  const expande = contas => contas.map(c => ({ codigo: c[0], classificacao: c[1], nome: c[2], totalizadora: Boolean(c[3]) }));

  return {
    CAMPOS, MODELO_DA_CASA, texto, inteiro, normal, dataDoExcel, leData, leValor, formataReais, decodifica, leCsv, leArquivo,
    lePlano, achaCabecalho, sugereColunas, comCnpjCpf, leCnpjCpf, assinatura, letraColuna, validaMapa, limpa, confere, plural,
    celulaCsv, relatorioCsv, geraTxt, validaEmpresas, aproveitaEmpresas, naoConferidos, SEM_TOTALIZADORAS, compacta, expande,
    chaveAviso, confereCorrigida, buscaContas, planilhaCorrigida, mudancasCsv, sequenciasNoTxt, semHistoricoNoTxt,
    chaveMes, mostraMes, idTrabalho, validaEdicoes, idFolha, aplica, levaEdicoes, aprende, juntaMemoria, memoriaParaJson, memoriaDeJson
  };
});
