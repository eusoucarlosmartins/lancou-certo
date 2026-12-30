/* Documentos de cada pagamento e resumo do fechamento para a contabilidade. Lógica pura: não toca na tela,
   na rede nem no armazenamento. Só relata o que a pessoa marcou e o que a conferência achou; nunca aprova. */
(function (raiz, fabrica) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = fabrica(require("./regras.js"));
  else raiz.Fechamento = fabrica(raiz.Regras);
})(typeof globalThis !== "undefined" ? globalThis : this, function (R) {
  "use strict";

  const TIPOS = [["nota", "Nota fiscal"], ["boleto", "Boleto"], ["recibo", "Recibo"], ["outro", "Outro documento"],
    ["falta", "Falta documento"], ["nao", "Não se aplica"]];
  const NOMES = new Map(TIPOS);
  const SEM_MARCA = "Não marcado";
  const nomeDoc = tipo => NOMES.get(tipo) || SEM_MARCA;

  // ---------- Marcações: Map de linha da planilha -> tipo ----------

  /** Marcações vindas do navegador: aceita só linha e tipo que conhece. */
  function validaDocs(o) {
    const docs = new Map();
    for (const [n, tipo] of Object.entries(o && typeof o === "object" && !Array.isArray(o) ? o : {})) {
      if (/^[1-9]\d{0,6}$/.test(n) && NOMES.has(tipo)) docs.set(Number(n), tipo);
    }
    return docs;
  }
  const docsParaJson = docs => Object.fromEntries([...docs].sort((a, b) => a[0] - b[0]));

  /**
   * Leva as marcações para uma versão nova do arquivo. A linha pode ter mudado de lugar, então procura o lançamento
   * pelo conteúdo (como está no original ou já com as correções) e só leva quando não há outro igual. Se só a data ou
   * só o valor mudou, leva apenas na mesma linha e sem outro parecido.
   * perdidos: linhas do arquivo anterior cuja marcação não foi levada.
   */
  function levaDocs(docs, edicoes, antigas, novas, mapa) {
    const cel = (c, campo) => (mapa[campo] >= 0 ? c[mapa[campo]] : "");
    const data = c => { const d = R.leData(cel(c, "data")); return d ? R.texto(d) : R.inteiro(cel(c, "data")); };
    const valor = c => { const v = R.leValor(cel(c, "valor")); return v === null ? R.inteiro(cel(c, "valor")) : v; };
    const base = c => JSON.stringify(["numero", "fornecedor", "debito", "credito", "historico"].map(x => R.inteiro(cel(c, x))));
    const tudo = c => JSON.stringify([base(c), data(c), valor(c)]);
    const versao = linhas => {
      const conta = chave => { const m = new Map(); for (const l of linhas) m.set(chave(l.c), [...(m.get(chave(l.c)) || []), l.n]); return m; };
      return { porN: new Map(linhas.map(l => [l.n, l.c])), iguais: conta(tudo), parecidos: conta(base) };
    };
    const nova = versao(novas);
    const destino = (v, n) => {
      const c = v.porN.get(n);
      if (!c) return 0;
      const la = v.iguais.get(tudo(c)), lb = nova.iguais.get(tudo(c)) || [];
      if (la.length === 1 && lb.length === 1) return lb[0];
      if (lb.length) return la.join() === lb.join() ? n : 0; // repetidos, só se todos continuam nas mesmas linhas
      const b = nova.porN.get(n);
      return b && base(b) === base(c) && (data(b) === data(c) || valor(b) === valor(c)) &&
        v.parecidos.get(base(c)).length === 1 && nova.parecidos.get(base(b)).length === 1 ? n : 0;
    };
    // Uma correção pode deixar um lançamento igual ao que outro era. Por isso o destino precisa ser um só nas duas
    // versões, e nenhum outro lançamento, marcado ou não, pode apontar para a mesma linha
    const versoes = [versao(antigas), versao(R.aplica(antigas, mapa, edicoes).linhas)], destinos = new Map(), donos = new Map();
    for (const { n } of antigas) {
      const ds = new Set(versoes.map(v => destino(v, n)).filter(Boolean));
      destinos.set(n, ds);
      for (const d of ds) donos.set(d, (donos.get(d) || 0) + 1);
    }
    const levados = new Map(), perdidos = [];
    for (const [n, tipo] of docs) {
      const [d, outro] = destinos.get(n) || [];
      if (d && !outro && donos.get(d) === 1) levados.set(d, tipo);
      else perdidos.push(n);
    }
    return { docs: levados, docsPerdidos: perdidos.sort((a, b) => a - b) };
  }

  /** Um grupo por tipo e, por último, os não marcados; só os que têm lançamento. Soma como a conferência: data ou valor ilegível fica fora. */
  function contaDocs(registros, docs) {
    return [...TIPOS, ["", SEM_MARCA]].map(([tipo, nome]) => {
      const rs = registros.filter(r => (docs.get(r.linha) || "") === tipo);
      const somam = rs.filter(r => r.data && r.centavos !== null);
      return { tipo, nome, quantidade: rs.length, total: somam.reduce((s, r) => s + r.centavos, 0), fora: rs.length - somam.length };
    }).filter(g => g.quantidade);
  }

  // ---------- Resumo ----------

  const lancamentos = n => R.plural(n, "lançamento", "lançamentos");
  const reais = centavos => `R$ ${R.formataReais(centavos)}`;
  const linhasDe = p => {
    const ls = [...new Set(p.itens.map(i => i.linha))];
    return ls.length ? ` (${ls.length === 1 ? "linha" : "linhas"} ${ls.slice(0, 12).join(", ")}${ls.length > 12 ? ` e mais ${ls.length - 12}` : ""})` : "";
  };
  const lista = ps => ps.map(p => p.titulo + linhasDe(p)).join("; ") + ".";

  /**
   * d: { res, docs, contas, empresa, arquivo, aba, dia, txt: nome do TXT igual ao atual ou "", extrato: { arquivo, cartoes, comparacao } ou null }.
   * Devolve [rótulo, texto]: é o que aparece na tela e na primeira aba do arquivo.
   */
  function resumo(d) {
    const { res } = d, linhas = [], poe = (r, t) => linhas.push([r, t]);
    const erros = res.problemas.filter(p => p.nivel === "erro"), avisos = res.problemas.filter(p => p.nivel === "aviso");
    poe("Empresa", d.empresa);
    poe("Planilha", d.arquivo + (d.aba ? `, aba ${d.aba}` : ""));
    poe("Fechamento", res.mes || "Vários meses");
    poe("Resumo gerado em", d.dia);
    poe("Situação", (res.erros ? `Há ${R.plural(res.erros, "erro", "erros")} em aberto.` : "Nenhum erro em aberto.") +
      (res.avisos ? ` Há ${R.plural(res.avisos, "aviso", "avisos")} em aberto.` : "") + " Este resumo não é uma aprovação.");
    poe("Lançamentos", String(res.quantidade));
    poe(res.foraDoTotal ? "Total incompleto" : "Valor total", reais(res.total) +
      (res.foraDoTotal ? `, sem ${lancamentos(res.foraDoTotal)} com data ou valor que não dá para ler` : ""));
    for (const g of contaDocs(res.registros, d.docs)) {
      poe(g.tipo ? `Documento: ${g.nome}` : "Documento não marcado", `${lancamentos(g.quantidade)}, ${reais(g.total)}` + (g.fora ? `, sem ${lancamentos(g.fora)} com data ou valor que não dá para ler` : ""));
    }
    if (erros.length) poe("Erros em aberto", lista(erros));
    if (avisos.length) poe("Avisos em aberto", lista(avisos));
    if (res.aceitos.length) poe("Avisos marcados como certos", lista(res.aceitos.map(a => a.problema)));
    if (res.mudancas.length) poe("Mudanças feitas na página", `${R.plural(res.mudancas.length, "célula mudada", "células mudadas")}. A lista está na aba Mudanças.`);
    if (res.ressalvas.length) poe("O que não foi conferido", res.ressalvas.join(" "));
    const f = d.extrato && d.extrato.comparacao;
    poe("Extrato do banco", !d.extrato ? "Não foi comparado." : !f ? `${d.extrato.arquivo}: escolhido, mas não comparado, porque falta indicar a conta.`
      : [`${d.extrato.arquivo}: ${f.conferem} de ${R.plural(f.pagamentos, "pagamento comparado confere", "pagamentos comparados conferem")} em valor e data.`,
        f.grupos.length ? `Para ver: ${f.grupos.map(g => g.titulo).join("; ")}.` : "", ...f.alertas, ...f.notas,
        d.extrato.cartoes ? "A parte de cartão ou investimento do arquivo não foi lida." : ""].filter(Boolean).join(" "));
    poe("Arquivo TXT", d.txt ? `${d.txt}, com ${lancamentos(res.quantidade)}, somando ${reais(res.total)}.`
      : res.erros || res.faltaParaTxt.length || !res.quantidade ? "Ainda não liberado: há pendências para resolver." : "A página não tem registro de TXT baixado desta versão.");
    return linhas;
  }

  /** Para cobrar: só o que a pessoa marcou como falta. */
  function faltaCsv(d) {
    const rs = d.res.registros.filter(r => d.docs.get(r.linha) === "falta");
    const soltos = d.res.registros.filter(r => !d.docs.has(r.linha)).length;
    const linhas = [["Linha da planilha", "Número", "Data", "Fornecedor", "Valor", "Histórico"],
      ["", "", "", `Empresa: ${d.empresa}. Planilha: ${d.arquivo}. ${lancamentos(rs.length)} sem documento, em ${d.dia}.`, "", ""]];
    if (soltos) linhas.push(["", "", "", `Atenção: ${lancamentos(soltos)} sem marcação ${soltos === 1 ? "não está" : "não estão"} nesta lista.`, "", ""]);
    for (const r of rs) linhas.push([r.linha, r.numero, r.data ? R.texto(r.data) : r.dataTexto, r.fornecedor, valorDe(r), r.historico]);
    return "\ufeff" + linhas.map(l => l.map(R.celulaCsv).join(";")).join("\r\n") + "\r\n";
  }
  const valorDe = r => (r.centavos === null ? r.valorTexto : R.formataReais(r.centavos));

  /** Arquivo .xlsx com o resumo, os pagamentos com o documento de cada um, os pontos e as mudanças. */
  function planilha(d, XLSX) {
    const { res } = d, livro = XLSX.utils.book_new();
    // Texto sempre como texto: nada vindo da planilha vira fórmula. Controle invisível estragaria o arquivo
    const cel = v => (typeof v === "number" ? { t: "n", v } : { t: "s", v: String(v === null || v === undefined ? "" : v).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, " ").slice(0, 32000) });
    const dinheiro = r => (r.centavos === null ? r.valorTexto : { t: "n", v: r.centavos / 100, z: "#,##0.00" });
    const poe = (nome, linhas, larguras) => {
      const aba = XLSX.utils.aoa_to_sheet(linhas.map(l => l.map(v => (v && typeof v === "object" ? v : cel(v)))));
      aba["!cols"] = larguras.map(wch => ({ wch }));
      XLSX.utils.book_append_sheet(livro, aba, nome);
    };
    const nomes = new Map(d.contas.map(c => [c.codigo, c.nome]));
    const conta = c => `${c} ${nomes.get(c) || ""}`.trim();
    poe("Resumo", resumo(d), [30, 110]);
    poe("Pagamentos", [["Linha da planilha", "Número", "Data", "Fornecedor", "Valor", "Conta débito", "Conta crédito", "Histórico", "Documento"],
      ...res.registros.map(r => [r.linha, r.numero, r.data ? R.texto(r.data) : r.dataTexto, r.fornecedor, dinheiro(r), conta(r.debito), conta(r.credito), r.historico, nomeDoc(d.docs.get(r.linha))])],
    [16, 10, 12, 36, 14, 34, 34, 44, 18]);

    const pontos = [["Situação", "O que é", "Linha da planilha", "Data", "Fornecedor ou descrição", "Valor", "Conta", "Histórico", "Detalhe"]];
    const problema = (situacao, p) => {
      if (!p.itens.length) pontos.push([situacao, p.titulo, "", "", "", "", "", "", p.explica]);
      for (const i of p.itens) pontos.push([situacao, p.titulo, i.linha, i.data, i.fornecedor, i.valor, `${i.conta} ${i.contaNome}`.trim(), i.historico, i.detalhe || p.explica]);
    };
    for (const p of res.problemas) problema(p.nivel === "erro" ? "Erro em aberto" : "Aviso em aberto", p);
    for (const a of res.aceitos) problema("Aviso marcado como certo", a.problema);
    const f = d.extrato && d.extrato.comparacao;
    for (const g of f ? f.grupos : []) for (const i of g.itens) pontos.push(["Extrato do banco", g.titulo, i.linha || i.onde, i.data, i.descricao, i.valor, "", "", i.detalhe]);
    if (pontos.length > 1) poe("Pontos", pontos, [24, 44, 16, 12, 36, 14, 34, 44, 50]);

    if (res.mudancas.length) {
      const campos = { debito: "Conta débito", credito: "Conta crédito", historico: "Histórico" };
      poe("Mudanças", [["Linha da planilha", "Data", "Fornecedor", "Valor", "O que mudou", "Antes", "Depois", "Motivo"],
        ...res.mudancas.map(m => [m.linha, m.data, m.fornecedor, m.valor, campos[m.campo], `${m.antes} ${m.antesNome}`.trim(), `${m.depois} ${m.depoisNome}`.trim(), m.motivo])],
      [16, 12, 36, 14, 16, 36, 36, 40]);
    }
    return new Uint8Array(XLSX.write(livro, { type: "array", bookType: "xlsx" }));
  }

  return { TIPOS, nomeDoc, validaDocs, docsParaJson, levaDocs, contaDocs, resumo, faltaCsv, planilha };
});
