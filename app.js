/* Tela. Todo texto vindo de arquivo entra por textContent; nunca por innerHTML. */
(function () {
  "use strict";
  const R = window.Regras, X = window.Extrato, F = window.Fechamento;
  const $ = id => document.getElementById(id);
  const CHAVE = "conferencia-contabil:v1";
  const LIMITE_MB = 20;
  const POR_VEZ = 200;

  const estado = {
    empresas: [], ativa: "", exemplo: false, planoLido: null,
    arquivo: "", abas: null, aba: 0, cabecalho: -1, mapa: {}, lembrado: false, resultado: null, nomeEmpresa: "", filtro: "tudo",
    bytes: null, contas: [], edicoes: [], docs: new Map(), filtroDocs: "tudo", mes: "", idTrabalho: "", salvo: true, gravado: "", memoria: new Map(),
    extrato: null, comparacao: null, txtBaixado: null // o extrato só existe na memória da página: nunca é gravado
  };
  let soMemoria = false; // o que está na tela é mais novo que o salvo
  let naoGrava = false;  // gravar apagaria dados danificados sem cópia
  let leituras = 0; // descarta leitura antiga quando a pessoa escolhe outro arquivo no meio

  function el(tag, props, ...filhos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === "class") e.className = v;
      else if (k in e) e[k] = v;
      else e.setAttribute(k, v);
    }
    for (const f of filhos) if (f !== null && f !== undefined) e.append(f);
    return e;
  }

  function recado(msg, tipo) {
    const r = $("recado");
    r.hidden = !msg;
    r.className = "nota" + (tipo ? " nota-" + tipo : "");
    r.textContent = msg || "";
    if (msg && tipo) r.scrollIntoView({ block: "nearest" });
  }

  function confirma(pergunta, acao) {
    return new Promise(resolve => {
      const d = $("dialogo"), antes = document.activeElement;
      $("dialogo-texto").textContent = pergunta;
      $("dialogo-sim").textContent = acao;
      let resposta = false;
      $("dialogo-sim").onclick = () => { resposta = true; d.close(); };
      $("dialogo-nao").onclick = () => d.close();
      d.onclose = () => { if (antes && antes.focus) antes.focus(); resolve(resposta); };
      d.showModal();
      $("dialogo-nao").focus();
    });
  }

  function baixa(nome, conteudo, tipo) {
    const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
    const a = el("a", { href: url, download: nome });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  // ---------- Planos salvos ----------

  function carrega() {
    if (soMemoria) return;
    let bruto;
    try {
      bruto = window.localStorage.getItem(CHAVE);
    } catch (e) {
      avisaGravacao("Este navegador não deixa salvar os planos. Você pode usar a página normalmente, mas o plano some ao fechar. Para guardar, use Exportar cópia.");
      return;
    }
    if (!bruto) { estado.empresas = []; return; }
    let d = null;
    try { d = JSON.parse(bruto); } catch (e) { /* tratado como danificado */ }
    const { boas, perdidas } = R.aproveitaEmpresas(d && d.empresas);
    estado.empresas = boas.map(({ nome, contas, original }) => ({ nome, contas, mapa: mapaSalvo(original.mapa) }));
    if (!estado.ativa && d) estado.ativa = String(d.ativa || "");
    if (perdidas) guardaDanificado(bruto, boas.length);
  }

  /** Antes de qualquer gravação nova, preserva o conteúdo original em outra chave. */
  function guardaDanificado(bruto, aproveitadas) {
    try {
      window.localStorage.setItem(CHAVE + ":danificado", bruto);
    } catch (e) {
      naoGrava = true;
      avisaGravacao("Parte dos planos salvos está danificada e não há espaço para guardar uma cópia. Para não apagar nada, as mudanças de agora valem só até fechar a página. Use Exportar cópia.");
      return;
    }
    recado("Parte dos planos salvos neste navegador está danificada. " +
      (aproveitadas ? `Aproveitamos ${R.plural(aproveitadas, "empresa", "empresas")}. ` : "Nenhuma empresa pôde ser aproveitada. ") +
      "Carregue de novo os planos que faltam ou importe uma cópia. O conteúdo original continua guardado neste navegador; não limpe os dados dele e peça ajuda ao suporte se precisar recuperar.", "erro");
  }

  function mapaSalvo(m) {
    if (!m || typeof m.assinatura !== "string" || !Number.isInteger(m.cabecalho) || m.cabecalho < -1 || !m.colunas) return null;
    const colunas = {};
    for (const c of R.CAMPOS) if (Number.isInteger(m.colunas[c.id]) && m.colunas[c.id] >= 0) colunas[c.id] = m.colunas[c.id];
    if (m.colunas.cnpjCpf === -1) colunas.cnpjCpf = -1; // escolheu não usar: não sugerir de novo
    return { assinatura: m.assinatura, cabecalho: m.cabecalho, colunas };
  }

  /** Fica na tela até uma gravação dar certo; recado() não apaga. */
  function avisaGravacao(msg) {
    soMemoria = Boolean(msg);
    $("aviso-gravacao").textContent = msg;
    $("aviso-gravacao").hidden = !msg;
  }

  /** Relê antes de gravar, para não apagar o que outra aba da página salvou. */
  function altera(muda) {
    carrega();
    muda();
    if (!empresaAtiva()) estado.ativa = estado.empresas.length ? estado.empresas[0].nome : "";
    if (naoGrava) return;
    let antes = null;
    try {
      antes = window.localStorage.getItem(CHAVE);
      window.localStorage.setItem(CHAVE, JSON.stringify({ ativa: estado.ativa, empresas: estado.empresas }));
      avisaGravacao("");
    } catch (e) {
      avisaGravacao(antes
        ? "Não foi possível gravar a última mudança neste navegador; pode ter faltado espaço. O que estava salvo antes continua salvo, sem essa mudança, que vale só até fechar a página. Para guardar tudo, use Exportar cópia."
        : "Este navegador não deixou salvar os planos. Você pode usar a página normalmente, mas o plano some ao fechar. Para guardar, use Exportar cópia.");
    }
  }

  // ---------- Mudanças salvas (só as correções; a planilha nunca é gravada) ----------

  const CHAVE_TRABALHOS = CHAVE + ":mudancas", DIAS_GUARDADOS = 90;
  // Em chave própria: a versão anterior da página, se ainda aberta, regrava a outra e apagaria as marcações
  const CHAVE_DOCS = CHAVE + ":documentos";

  /** Devolve null se não há nada ou se não dá para ler; no início, avisaDanificados conta qual dos dois. */
  function leSalvo(chave) {
    try { return JSON.parse(window.localStorage.getItem(chave)); } catch (e) { return null; }
  }

  /** Devolve true se há algo que não dá para ler. */
  function avisaDanificados() {
    const ruim = chave => {
      let bruto = null;
      try { bruto = window.localStorage.getItem(chave); } catch (e) { return false; }
      const d = leSalvo(chave);
      return Boolean(bruto) && (!d || typeof d !== "object");
    };
    const quais = [ruim(CHAVE_TRABALHOS) ? "as correções salvas" : "", ruim(CHAVE_DOCS) ? "as marcações de documento" : "", ruim(CHAVE_MEMORIA) ? "as contas lembradas" : ""].filter(Boolean);
    if (quais.length) recado(`Não foi possível ler ${quais.join(", ")} neste navegador, porque os dados estão danificados. ` +
      "Confira a planilha desde o começo. Se você tem uma cópia de segurança, ela traz as contas lembradas.", "erro");
    return quais.length > 0;
  }

  function leTrabalhos() {
    const limite = Date.now() - DIAS_GUARDADOS * 86400000, trabalhos = new Map();
    const entradas = chave => { const d = leSalvo(chave); return Object.entries(d && typeof d === "object" ? d : {}); };
    for (const [id, t] of [...entradas(CHAVE_TRABALHOS), ...entradas(CHAVE_DOCS)]) {
      if (!t || typeof t.empresa !== "string" || typeof t.arquivo !== "string" || !(t.quando > limite)) continue;
      const outro = trabalhos.get(id); // as correções já lidas deste mesmo trabalho
      const edicoes = outro ? outro.edicoes : R.validaEdicoes(t.edicoes), docs = F.validaDocs(t.docs);
      if (outro && outro.quando > t.quando) { outro.docs = docs; continue; }
      if (edicoes.length || docs.size) trabalhos.set(id, { empresa: t.empresa, arquivo: t.arquivo, quando: t.quando, mes: typeof t.mes === "string" ? t.mes : "", edicoes, docs,
        folha: typeof t.folha === "string" ? t.folha : "", mapa: mapaSalvo(t.mapa) });
    }
    return trabalhos;
  }

  /** Relê antes de gravar, por causa de outras abas da página. Devolve se gravou. */
  function alteraTrabalhos(muda) {
    const t = leTrabalhos();
    muda(t);
    const grava = (chave, itens) => {
      if (itens.length) window.localStorage.setItem(chave, JSON.stringify(Object.fromEntries(itens)));
      else window.localStorage.removeItem(chave);
    };
    try {
      grava(CHAVE_TRABALHOS, [...t].filter(([, x]) => x.edicoes.length).map(([id, { docs, ...x }]) => [id, x]));
      grava(CHAVE_DOCS, [...t].filter(([, x]) => x.docs.size).map(([id, { edicoes, ...x }]) => [id, { ...x, docs: F.docsParaJson(x.docs) }]));
      return true;
    } catch (e) {
      return false;
    } finally {
      desenhaTrabalhos();
    }
  }

  // ---------- Memória de contas, por empresa ----------

  const CHAVE_MEMORIA = CHAVE + ":contas";

  function leMemorias() {
    const d = leSalvo(CHAVE_MEMORIA);
    return new Map(Object.entries(d && typeof d === "object" ? d : {}).map(([nome, m]) => [nome, R.memoriaDeJson(m)]).filter(([, m]) => m.size));
  }
  const memoriaDe = nome => leMemorias().get(nome) || new Map();

  function alteraMemorias(muda) {
    const ms = leMemorias();
    muda(ms);
    try {
      if (ms.size) window.localStorage.setItem(CHAVE_MEMORIA, JSON.stringify(Object.fromEntries([...ms].map(([nome, m]) => [nome, R.memoriaParaJson(m)]))));
      else window.localStorage.removeItem(CHAVE_MEMORIA);
      return true;
    } catch (e) {
      return false;
    } finally {
      desenhaMemoria();
    }
  }

  function desenhaMemoria() {
    const e = empresaAtiva(), m = e ? memoriaDe(e.nome) : new Map();
    $("memoria").hidden = !m.size;
    if (m.size) $("info-memoria").textContent = `Contas lembradas desta empresa: ${R.plural(m.size, "combinação", "combinações")} de fornecedor e histórico. ` +
      `Último fechamento guardado: ${R.mostraMes([...m.values()].reduce((a, v) => (v.mes > a ? v.mes : a), ""))}.`;
  }

  $("esquecer").addEventListener("click", async () => {
    const nome = estado.ativa;
    if (!(await confirma(`Esquecer as contas lembradas de "${nome}"? A página deixa de comparar com os meses anteriores.`, "Esquecer contas"))) return;
    if (!alteraMemorias(ms => ms.delete(nome))) { recado("Não foi possível apagar. Tente de novo.", "erro"); return; }
    limpaResultado();
    recado("Contas esquecidas.");
  });

  function desenhaLembrar(msg) {
    const { erros, quantidade } = estado.resultado, pode = !erros && quantidade > 0;
    $("bloco-lembrar").hidden = estado.exemplo;
    $("lembrar").disabled = !pode;
    $("texto-lembrar").textContent = msg || (pode
      ? "Guarde a conta de cada fornecedor e histórico. No próximo fechamento, a página avisa se algum for para outra conta. Faça isso só depois de confirmar as contas."
      : "Corrija os erros antes de guardar as contas.");
  }

  $("lembrar").addEventListener("click", () => {
    if (sincroniza()) return;
    let feito = null;
    const gravou = alteraMemorias(ms => {
      feito = R.aprende(estado.resultado, ms.get(estado.nomeEmpresa) || new Map());
      if (feito.memoria.size) ms.set(estado.nomeEmpresa, feito.memoria);
    });
    desenhaLembrar(!gravou ? "Este navegador não deixou guardar as contas."
      : (feito.aprendidos ? `Pronto: guardamos as contas de ${R.plural(feito.aprendidos, "lançamento", "lançamentos")}.` : "Nenhuma conta foi guardada.") +
        (feito.fora ? ` ${feito.fora === 1 ? "1 ficou" : `${feito.fora} ficaram`} de fora por falta de histórico, data futura, sequência suspeita ou aviso de conta ainda aberto.` : "") +
        (feito.antigos ? ` Em ${R.plural(feito.antigos, "lançamento", "lançamentos")}, mantivemos a conta guardada de um mês mais novo.` : ""));
  });

  const idAtual = () => R.idTrabalho(estado.ativa, estado.abas[estado.aba], estado.cabecalho, estado.mapa);

  function guardaTrabalho() {
    if (estado.exemplo) return;
    const { idTrabalho, nomeEmpresa: empresa, arquivo, mes, edicoes, docs, cabecalho, mapa } = estado;
    const folha = R.idFolha(estado.abas[estado.aba]);
    estado.salvo = alteraTrabalhos(t => {
      if (edicoes.length || docs.size) t.set(idTrabalho, { empresa, arquivo, mes, quando: Date.now(), edicoes, docs, folha, mapa: { assinatura: "", cabecalho, colunas: mapa } });
      else t.delete(idTrabalho);
    });
    if (estado.salvo) estado.gravado = foto(estado);
  }

  /** O trabalho em texto, para saber se mudou; t: { edicoes, docs } ou nada. */
  const foto = t => JSON.stringify([R.validaEdicoes(t ? t.edicoes : []), F.docsParaJson(t ? t.docs : new Map())]);

  /**
   * A mesma planilha pode estar aberta em outra aba do navegador. Antes de cada ação, e quando a outra aba grava,
   * traz o que está salvo, para uma não apagar a correção da outra. Devolve true se a tela mudou.
   */
  function sincroniza() {
    if (!estado.resultado || estado.exemplo || !estado.salvo) return false;
    const t = leTrabalhos().get(estado.idTrabalho), salvas = t ? t.edicoes : [];
    if (foto(t) === estado.gravado) return false;
    estado.gravado = foto(t);
    estado.edicoes = salvas;
    estado.docs = t ? t.docs : new Map();
    docsAntes = null;
    $("feito-docs").hidden = true;
    proximaEdicao = Math.max(proximaEdicao, salvas.length + 1);
    recalcula();
    desenhaResultado();
    $("feito").textContent = "Esta planilha foi mudada em outra aba da página. Mostramos aqui a versão mais nova; confira antes de continuar.";
    $("feito").hidden = false;
    $("ultima").hidden = true;
    medeSituacao();
    $("feito").scrollIntoView({ block: "nearest" });
    return true;
  }
  window.addEventListener("storage", ev => {
    if (![CHAVE_TRABALHOS, CHAVE_DOCS, null].includes(ev.key)) return;
    sincroniza();
    desenhaTrabalhos();
  });

  /** Trabalho salvo mais recente desta aba da planilha, com qualquer escolha de colunas. */
  function trabalhoDaAba(aba) {
    const folha = R.idFolha(aba);
    return [...leTrabalhos().values()].filter(t => t.empresa === estado.ativa && t.folha === folha && t.mapa)
      .sort((a, b) => b.quando - a.quando)[0] || null;
  }

  const dia = quando => new Date(quando).toLocaleDateString("pt-BR");
  const naoSalvo = () => estado.edicoes.length + estado.docs.size > 0 && !estado.exemplo && !estado.salvo;

  /** "2 mudanças e 5 documentos marcados" */
  const quantoFez = t => [t.edicoes.length ? R.plural(t.edicoes.length, "mudança", "mudanças") : "", t.docs.size ? R.plural(t.docs.size, "documento marcado", "documentos marcados") : ""].filter(Boolean).join(" e ");

  function desenhaTrabalhos() {
    const todos = [...leTrabalhos()].sort((a, b) => b[1].quando - a[1].quando);
    $("trabalhos").hidden = !todos.length;
    $("t-trabalhos").textContent = `Correções salvas neste navegador (${todos.length})`;
    $("lista-trabalhos").replaceChildren(...todos.map(([id, t]) => {
      const texto = `${t.arquivo}, ${t.empresa}: ${quantoFez(t)}, em ${dia(t.quando)}`;
      return el("li", {}, el("span", { textContent: texto }), botao("Apagar", () => apagaTrabalhos([id], `Apagar as correções e as marcações de ${t.arquivo} (${t.empresa})?`), `Apagar: ${texto}`));
    }));
  }

  async function apagaTrabalhos(ids, pergunta) {
    if (!(await confirma(`${pergunta} Não dá para desfazer. Os arquivos que você já baixou continuam no computador.`, "Apagar"))) return;
    const aberto = estado.resultado && ids.includes(estado.idTrabalho);
    const gravou = alteraTrabalhos(t => ids.forEach(id => t.delete(id)));
    if (!gravou) { recado("Não foi possível apagar. Tente de novo.", "erro"); return; }
    if (aberto) limpaResultado();
    desenhaRetomada();
    recado("Apagado deste navegador.");
  }
  $("apagar-trabalhos").addEventListener("click", () => apagaTrabalhos([...leTrabalhos().keys()], "Apagar todas as correções e marcações salvas neste navegador?"));

  const empresaAtiva = () => estado.empresas.find(e => e.nome === estado.ativa) || null;
  const mesmoNome = (a, b) => a.toLocaleLowerCase("pt-BR") === b.toLocaleLowerCase("pt-BR");

  /** Inclui ou troca o plano; as colunas lembradas da empresa continuam. */
  function guardaEmpresa(nome, contas) {
    const atual = estado.empresas.find(e => mesmoNome(e.nome, nome));
    if (atual) atual.contas = contas;
    else estado.empresas.push({ nome, contas, mapa: null });
    estado.empresas.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    return atual ? atual.nome : nome;
  }

  // ---------- Passo 1: plano ----------

  function desenhaPassos() {
    const ha = estado.empresas.length > 0, e = empresaAtiva();
    $("passo-plano").hidden = $("passo-planilha").hidden = estado.exemplo;
    $("faixa-exemplo").hidden = !estado.exemplo;
    $("sem-plano").hidden = ha;
    $("escolha-empresa").hidden = !ha;
    $("info-plano").hidden = !e;
    $("exportar").disabled = !ha;
    $("rotulo-plano").textContent = ha ? "Carregar outro plano" : "Carregar plano de contas";
    $("rotulo-plano").classList.toggle("principal", !ha);
    $("empresa").replaceChildren(...estado.empresas.map(x => el("option", { value: x.nome, textContent: x.nome })));
    if (e) {
      $("empresa").value = e.nome;
      const tot = e.contas.filter(c => c[3]).length;
      $("info-plano").textContent = `${R.plural(e.contas.length, "conta", "contas")} no plano, sendo ${R.plural(tot, "totalizadora", "totalizadoras")}. ` +
        (soMemoria ? "As últimas mudanças não foram salvas; veja o aviso no alto da página." : "Salvo neste navegador.") +
        (tot ? "" : " " + R.SEM_TOTALIZADORAS);
    }
    desenhaMemoria();
    $("arquivo-planilha").disabled = !e;
    $("planilha-vazia").hidden = Boolean(e && estado.abas);
    $("planilha-vazia").textContent = e ? "Escolha a planilha de contas pagas do mês." : "Carregue primeiro o plano de contas da empresa.";
    $("colunas").hidden = !(e && estado.abas);
    $("rotulo-planilha").textContent = estado.abas ? "Escolher outra planilha" : "Escolher planilha";
    $("rotulo-planilha").classList.toggle("principal", !estado.abas);
  }

  function limpaResultado() {
    estado.resultado = null;
    estado.edicoes = [];
    estado.docs = new Map();
    $("problemas").replaceChildren();
    travaPassos();
    $("conferencia").hidden = true;
    medeSituacao();
  }

  async function lendo(passo, arquivo, trabalho) {
    const vez = ++leituras;
    recado("Lendo " + arquivo.name + "...");
    passo.setAttribute("aria-busy", "true");
    try {
      if (arquivo.size > LIMITE_MB * 1024 * 1024) throw new Error(`O arquivo passa de ${LIMITE_MB} MB. Confira se é o arquivo certo.`);
      const bytes = new Uint8Array(await arquivo.arrayBuffer());
      await new Promise(r => setTimeout(r, 30)); // deixa o "Lendo" aparecer antes do trabalho pesado
      if (vez !== leituras) return;
      recado("");
      await trabalho(bytes, arquivo.name);
    } catch (e) {
      // Error simples é mensagem nossa, em português; o resto é falha do navegador
      if (vez === leituras) recado(e.name === "Error" ? e.message : "Não foi possível ler o arquivo. Escolha o arquivo de novo.", "erro");
    } finally {
      passo.removeAttribute("aria-busy");
    }
  }

  function ligaArquivo(input, trabalho) {
    const trata = arquivo => { if (arquivo) lendo(input.closest(".passo"), arquivo, trabalho); };
    input.addEventListener("change", () => {
      const arquivo = input.files[0];
      trata(arquivo);
      input.value = ""; // permite escolher de novo o mesmo arquivo, já corrigido
    });
    return trata;
  }

  function planoLido(bytes, nome) {
    const p = R.lePlano(R.leArquivo(bytes, nome, window.XLSX));
    estado.planoLido = p;
    $("plano-lido").textContent = `Lemos ${R.plural(p.contas.length, "conta", "contas")}, sendo ${R.plural(p.totalizadoras, "totalizadora", "totalizadoras")}.` +
      (p.repetidos ? ` ${R.plural(p.repetidos, "código repetido", "códigos repetidos")}: valeu a última linha de cada um.` : "") +
      (p.incompletas ? ` ${R.plural(p.incompletas, "linha sem código foi ignorada", "linhas sem código foram ignoradas")}.` : "") +
      (p.totalizadoras ? "" : " " + R.SEM_TOTALIZADORAS) + " Dê um nome para achar este plano depois.";
    $("nome-empresa").value = p.nomeSugerido;
    $("erro-nome").textContent = "";
    $("novo-plano").hidden = false;
    $("nome-empresa").focus();
    $("nome-empresa").select();
  }

  function fechaNovoPlano() {
    estado.planoLido = null;
    $("novo-plano").hidden = true;
  }

  $("novo-plano").addEventListener("submit", async ev => {
    ev.preventDefault();
    const nome = $("nome-empresa").value.trim();
    if (!nome) { $("erro-nome").textContent = "Escreva o nome da empresa."; $("nome-empresa").focus(); return; }
    const lido = estado.planoLido;
    carrega();
    const existe = estado.empresas.find(e => mesmoNome(e.nome, nome));
    if (existe && !(await confirma(`Já existe um plano salvo para "${existe.nome}". Trocar pelo que você acabou de carregar?`, "Trocar plano"))) return;
    altera(() => { estado.ativa = guardaEmpresa(nome, R.compacta(lido.contas)); });
    fechaNovoPlano();
    trocouEmpresa();
    $("arquivo-planilha").focus();
  });
  $("cancelar-plano").addEventListener("click", () => { fechaNovoPlano(); $("arquivo-plano").focus(); });

  /** O resultado depende do plano: trocar de empresa sempre pede nova conferência. */
  function trocouEmpresa() {
    estado.txtBaixado = null;
    estado.extrato = null;
    limpaResultado();
    desenhaPassos();
    if (empresaAtiva() && estado.abas) abreAba(estado.aba);
  }

  $("empresa").addEventListener("change", ev => {
    const nome = ev.target.value;
    altera(() => { estado.ativa = nome; });
    trocouEmpresa();
  });

  $("excluir").addEventListener("click", async () => {
    const nome = estado.ativa;
    if (!(await confirma(`Excluir o plano de contas de "${nome}" deste navegador? Só volta se você carregar de novo ou tiver uma cópia. As correções salvas e as contas lembradas dessa empresa também serão apagadas.`, "Excluir plano"))) return;
    altera(() => { estado.empresas = estado.empresas.filter(e => e.nome !== nome); });
    alteraTrabalhos(ts => { for (const [id, t] of ts) if (t.empresa === nome) ts.delete(id); });
    alteraMemorias(ms => ms.delete(nome));
    trocouEmpresa();
    $(estado.empresas.length ? "empresa" : "arquivo-plano").focus();
  });

  $("exportar").addEventListener("click", () => {
    carrega();
    const dados = { formato: "planos-de-contas", versao: 1, empresas: estado.empresas.map(({ nome, contas }) => ({ nome, contas, memoria: R.memoriaParaJson(memoriaDe(nome)) })) };
    baixa("copia-planos-de-contas.json", JSON.stringify(dados), "application/json");
  });

  async function importaCopia(bytes) {
    let dados;
    try { dados = JSON.parse(R.decodifica(bytes)); } catch (e) { throw new Error("O arquivo não é uma cópia de planos desta página."); }
    const novas = R.validaEmpresas(dados && dados.empresas);
    if (!novas.length) throw new Error("A cópia não tem nenhuma empresa.");
    carrega();
    const trocar = novas.filter(n => estado.empresas.some(e => mesmoNome(e.nome, n.nome))).map(n => n.nome);
    if (trocar.length && !(await confirma(`Já há plano salvo para: ${trocar.join(", ")}. Trocar pelo da cópia? Nas contas lembradas, vale o mês mais novo.`, "Trocar planos"))) return;
    const memorias = novas.map((n, i) => [n.nome, R.memoriaDeJson(dados.empresas[i].memoria)]).filter(([, m]) => m.size);
    let gravou = true;
    altera(() => {
      const nomes = new Map(novas.map(n => [n.nome, guardaEmpresa(n.nome, n.contas)]));
      if (memorias.length) gravou = alteraMemorias(ms => { for (const [nome, m] of memorias) ms.set(nomes.get(nome), R.juntaMemoria(ms.get(nomes.get(nome)) || new Map(), m)); });
    });
    trocouEmpresa();
    recado(`Cópia importada: ${R.plural(novas.length, "empresa", "empresas")}.` + (gravou ? "" : " As contas lembradas não couberam neste navegador."), gravou ? "" : "aviso");
  }

  // ---------- Passo 2: planilha e colunas ----------

  function planilhaLida(bytes, nome) {
    const abas = R.leArquivo(bytes, nome, window.XLSX);
    estado.arquivo = nome;
    estado.extrato = null; // outra planilha pode ser de outro mês ou banco
    estado.bytes = bytes;
    estado.abas = abas;
    desenhaPassos();
    const comTrabalho = abas.map((a, i) => [i, trabalhoDaAba(a)]).filter(([, t]) => t).sort((a, b) => b[1].quando - a[1].quando);
    abreAba(comTrabalho.length ? comTrabalho[0][0] : 0);
    $("planilha-lida").scrollIntoView({ block: "nearest" });
  }

  function abreAba(i) {
    limpaResultado();
    estado.aba = i;
    $("aba").replaceChildren(...estado.abas.map((a, k) => el("option", { value: k, textContent: a.nome })));
    $("aba").value = i;
    $("campo-aba").hidden = estado.abas.length < 2;
    const linhas = estado.abas[i].linhas, e = empresaAtiva(), salvo = e && e.mapa;
    $("planilha-lida").textContent = `${estado.arquivo}: ${R.plural(linhas.length, "linha preenchida", "linhas preenchidas")}` +
      (estado.abas.length > 1 ? `. O arquivo tem ${estado.abas.length} abas; só a escolhida abaixo será conferida.` : ".");
    const achado = R.achaCabecalho(linhas);
    // "Sem títulos" só vale se a planilha nova também não tiver; senão a linha de títulos viraria dado
    estado.lembrado = Boolean(salvo) && salvo.cabecalho < linhas.length && (salvo.cabecalho >= 0 || achado < 0) &&
      R.assinatura(linhas, salvo.cabecalho) === salvo.assinatura;
    const antes = e && trabalhoDaAba(estado.abas[i]);
    if (antes) {
      estado.lembrado = true;
      estado.cabecalho = antes.mapa.cabecalho;
      estado.mapa = { ...antes.mapa.colunas };
      $("origem-colunas").textContent = "Usamos as mesmas colunas da última vez nesta planilha. Confira com a prévia.";
    } else if (estado.lembrado) {
      estado.cabecalho = salvo.cabecalho;
      estado.mapa = { ...salvo.colunas };
      $("origem-colunas").textContent = "Usamos as mesmas colunas da última conferência desta empresa. Confira com a prévia.";
    } else {
      estado.cabecalho = achado;
      sugere();
    }
    if (estado.lembrado) {
      const c = R.comCnpjCpf(linhas, estado.cabecalho, estado.mapa);
      if (c.cnpjCpf >= 0 && estado.mapa.cnpjCpf === undefined) $("origem-colunas").append(` Agora também conferimos CNPJ e CPF: indicamos a coluna ${R.letraColuna(c.cnpjCpf)}, nas opcionais.`);
      estado.mapa = c;
    }
    $("cabecalho").replaceChildren(el("option", { value: -1, textContent: "Não tem linha de títulos" }),
      ...linhas.slice(0, 20).map((l, k) => el("option", { value: k, textContent: `Linha ${l.n}: ${resumoLinha(l)}` })));
    $("cabecalho").value = estado.cabecalho;
    const t = e && leTrabalhos().get(idAtual());
    estado.mes = t ? t.mes : "";
    desenhaColunas();
  }

  function desenhaMes() {
    const meses = new Set(), hoje = new Date(), col = estado.mapa.data;
    for (let i = 0; i < 24; i++) {
      const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
      meses.add(R.chaveMes({ ano: d.getFullYear(), mes: d.getMonth() + 1 }));
    }
    if (col >= 0) for (const l of estado.abas[estado.aba].linhas.slice(estado.cabecalho + 1)) {
      const d = R.leData(l.c[col]);
      if (d) meses.add(R.chaveMes(d));
    }
    if (estado.mes && estado.mes !== "varios") meses.add(estado.mes);
    $("mes").replaceChildren(el("option", { value: "", textContent: "Escolha o mês" }), el("option", { value: "varios", textContent: "Vários meses" }),
      ...[...meses].sort().reverse().map(m => el("option", { value: m, textContent: R.mostraMes(m) })));
    $("mes").value = estado.mes;
  }
  $("mes").addEventListener("change", ev => {
    estado.mes = ev.target.value;
    limpaResultado();
    $("erro-colunas").textContent = "";
  });

  function desenhaRetomada() {
    const t = !estado.exemplo && empresaAtiva() && estado.abas && leTrabalhos().get(idAtual());
    $("ha-trabalho").hidden = !t;
    if (t) $("ha-trabalho").textContent = `Você já trabalhou nesta planilha em ${dia(t.quando)}. Ao conferir, volta o que você fez: ${quantoFez(t)}.`;
  }

  function sugere() {
    estado.mapa = R.sugereColunas(estado.abas[estado.aba].linhas, estado.cabecalho);
    $("origem-colunas").textContent = R.validaMapa(estado.mapa).length
      ? "Não reconhecemos todas as colunas. Indique as que faltam, olhando a prévia."
      : "Sugerimos as colunas abaixo. Confira com a prévia e troque se precisar.";
  }

  function resumoLinha(l) {
    const s = l.c.map(R.inteiro).filter(Boolean).join(", ");
    return s.length > 60 ? s.slice(0, 57) + "..." : s;
  }

  function desenhaColunas() {
    const linhas = estado.abas[estado.aba].linhas, cab = estado.cabecalho;
    const colunas = Array.from({ length: linhas.reduce((m, l) => Math.max(m, l.c.length), 1) }, (_, i) => i);
    const titulo = i => (cab >= 0 ? R.inteiro(linhas[cab].c[i]) : "");
    $("obrigatorias").replaceChildren();
    $("opcionais").replaceChildren();
    for (const campo of R.CAMPOS) {
      const id = "col-" + campo.id;
      const s = el("select", { id }, el("option", { value: -1, textContent: campo.obrigatorio ? "Escolha a coluna" : "Não usar" }),
        ...colunas.map(i => el("option", { value: i, textContent: `Coluna ${R.letraColuna(i)}` + (titulo(i) ? `: ${titulo(i).slice(0, 40)}` : "") })));
      s.value = estado.mapa[campo.id] >= 0 ? estado.mapa[campo.id] : -1;
      s.addEventListener("change", () => {
        estado.mapa[campo.id] = Number(s.value);
        limpaResultado();
        $("erro-colunas").textContent = "";
        desenhaPrevia(colunas);
      });
      $(campo.obrigatorio ? "obrigatorias" : "opcionais").append(el("div", { class: "campo" }, el("label", { htmlFor: id, textContent: campo.nome }), s));
    }
    $("erro-colunas").textContent = "";
    desenhaPrevia(colunas);
  }

  function desenhaPrevia(colunas) {
    const linhas = estado.abas[estado.aba].linhas, cab = estado.cabecalho;
    desenhaMes();
    desenhaRetomada();
    const falta = R.naoConferidos(estado.mapa);
    $("nao-conferimos").textContent = falta;
    $("nao-conferimos").hidden = !falta;
    const papel = i => { const c = R.CAMPOS.find(x => estado.mapa[x.id] === i); return c ? c.nome : ""; };
    const mostra = cab >= 0 ? linhas.slice(cab, cab + 6) : linhas.slice(0, 5);
    $("previa").replaceChildren(el("table", {},
      el("thead", {}, el("tr", {}, el("th", { scope: "col", textContent: "Linha" }),
        ...colunas.map(i => el("th", { scope: "col", class: papel(i) ? "usada" : "" }, R.letraColuna(i), el("span", { textContent: papel(i) || "não usada" }))))),
      el("tbody", {}, ...mostra.map((l, k) => el("tr", { class: cab >= 0 && k === 0 ? "titulos" : "" },
        el("td", { textContent: l.n }), ...colunas.map(i => el("td", { textContent: typeof l.c[i] === "number" ? String(l.c[i]).replace(".", ",") : R.inteiro(l.c[i]) })))))));
  }

  $("aba").addEventListener("change", ev => abreAba(Number(ev.target.value)));
  $("cabecalho").addEventListener("change", ev => {
    estado.cabecalho = Number(ev.target.value);
    limpaResultado();
    sugere();
    desenhaColunas();
  });

  $("colunas").addEventListener("submit", ev => { ev.preventDefault(); confereComAtiva(); });

  /** Planilha corrigida: mesma aba e mesmas colunas de antes, confere direto. */
  function planilhaCorrigida(bytes, nome) {
    const abaAntes = estado.abas[estado.aba].nome, { mes, edicoes, docs, mapa, cabecalho, idTrabalho, extrato, txtBaixado } = estado;
    const antigas = estado.abas[estado.aba].linhas.slice(cabecalho + 1), baixadoDesta = txtBaixado && deQual(txtBaixado) === "desta";
    planilhaLida(bytes, nome);
    estado.extrato = extrato; // é a mesma planilha, corrigida
    const i = estado.abas.findIndex(a => a.nome === abaAntes);
    if (i >= 0 && i !== estado.aba) abreAba(i);
    if (baixadoDesta) Object.assign(txtBaixado, { arquivo: nome, aba: estado.abas[estado.aba].nome }); // a mesma conferência, em outro arquivo
    if (!estado.mes) { estado.mes = mes; desenhaMes(); }
    if (estado.lembrado && i >= 0 && estado.mes) {
      const novas = estado.abas[estado.aba].linhas.slice(estado.cabecalho + 1);
      confereComAtiva({ ...R.levaEdicoes(edicoes, antigas, novas, mapa), ...F.levaDocs(docs, edicoes, antigas, novas, mapa), de: idTrabalho });
      return;
    }
    recado("As abas ou os títulos mudaram. Confira as colunas no passo 2 e clique em Conferir planilha." +
      (edicoes.length || docs.size ? " As mudanças e marcações que você fez não foram levadas para este arquivo; continuam salvas para o anterior." : ""), "aviso");
    $("arquivo-planilha").focus();
  }

  /** levadas: o que veio da versão anterior do arquivo, { edicoes, perdidas, docs, docsPerdidos, de }. */
  function confereComAtiva(levadas) {
    const problemas = R.validaMapa(estado.mapa);
    if (!estado.mes) problemas.push("Escolha o mês do fechamento.");
    if (problemas.length) { $("erro-colunas").textContent = problemas.join(" "); return; }
    const linhas = estado.abas[estado.aba].linhas, colunas = {}, nome = estado.ativa;
    for (const [k, v] of Object.entries(estado.mapa)) if (v >= 0 || k === "cnpjCpf") colunas[k] = v;
    altera(() => {
      const e = empresaAtiva();
      if (e) e.mapa = { assinatura: R.assinatura(linhas, estado.cabecalho), cabecalho: estado.cabecalho, colunas };
    });
    if (estado.ativa !== nome) {
      trocouEmpresa();
      recado(`O plano de "${nome}" foi excluído em outra janela. Carregue de novo ou escolha outra empresa.`, "erro");
      return;
    }
    recado("");
    desenhaPassos();
    confere(R.expande(empresaAtiva().contas), nome, levadas);
  }

  // ---------- Passo 3: resultado ----------

  function confere(contas, empresa, levadas) {
    const { linhas, nome } = estado.abas[estado.aba];
    estado.contas = contas;
    estado.nomeEmpresa = empresa;
    estado.idTrabalho = estado.exemplo ? "" : idAtual();
    estado.salvo = true;
    estado.memoria = estado.exemplo ? new Map() : memoriaDe(empresa); // a mesma até a próxima conferência
    const antes = estado.exemplo ? null : leTrabalhos().get(estado.idTrabalho);
    estado.edicoes = antes ? antes.edicoes : levadas ? levadas.edicoes : [];
    estado.docs = antes ? antes.docs : levadas ? levadas.docs : new Map();
    estado.filtroDocs = "tudo";
    docsAntes = null;
    $("feito-docs").hidden = true;
    estado.gravado = foto(antes); // o que está salvo, não o que veio do arquivo anterior
    proximaEdicao = Math.max(proximaEdicao, estado.edicoes.length + 1);
    recalcula();
    const n = estado.edicoes.length, m = estado.docs.size;
    // A coluna de CNPJ não muda o trabalho salvo, mas a escolha precisa ficar nele: é ele que vale ao reabrir
    const trocouCnpj = antes && antes.mapa && antes.mapa.colunas.cnpjCpf !== estado.mapa.cnpjCpf;
    if ((n || m) && (!antes || antes.mes !== estado.mes || trocouCnpj)) { guardaTrabalho(); travaPassos(); }
    const frases = [];
    if (n) frases.push(antes
      ? `Retomamos ${R.plural(n, "mudança que você fez", "mudanças que você fez")} nesta planilha, em ${dia(antes.quando)}. Para começar do zero, use Descartar tudo.`
      : `${R.plural(n, "mudança que você fez continua valendo", "mudanças que você fez continuam valendo")} neste arquivo.`);
    if (m) frases.push(antes ? `Voltaram as marcações de documento de ${R.plural(m, "lançamento", "lançamentos")}, no passo 6.` : `As marcações de documento de ${R.plural(m, "lançamento", "lançamentos")} continuam valendo.`);
    if (levadas && antes && levadas.de !== estado.idTrabalho && levadas.edicoes.length + levadas.perdidas.length + levadas.docs.size + levadas.docsPerdidos.length) frases.push("As mudanças e marcações feitas no arquivo anterior não foram somadas a estas.");
    else if (levadas && !antes && levadas.perdidas.length) frases.push(`Atenção: não levamos a correção de conta ou histórico ${levadas.perdidas.length === 1 ? "da linha" : "das linhas"} ${resume(levadas.perdidas)} do arquivo anterior, porque o lançamento mudou ou há outros parecidos. Confira se ela já está no arquivo novo; se não estiver, corrija de novo.`);
    if (levadas && !antes && levadas.docsPerdidos.length) frases.push(`Marque de novo, no passo 6, o documento ${levadas.docsPerdidos.length === 1 ? "da linha" : "das linhas"} ${resume(levadas.docsPerdidos)} do arquivo anterior: o lançamento mudou, saiu ou há outro igual.`);
    $("feito").hidden = !frases.length;
    $("feito").textContent = frases.join(" ");
    estado.filtro = "tudo";
    const primeira = linhas[estado.cabecalho + 1];
    $("contexto").textContent = `${empresa}. Planilha ${estado.arquivo}` + (estado.abas.length > 1 ? `, aba ${nome}` : "") +
      (primeira ? `, a partir da linha ${primeira.n}` : "") + (estado.resultado.mes ? `. Fechamento de ${estado.resultado.mes}` : "") + `. Conferida em ${new Date().toLocaleDateString("pt-BR")}.` +
      (estado.memoria.size ? ` Comparamos ${R.plural(estado.resultado.reconhecidos, "lançamento", "lançamentos")} com os meses anteriores.` : "");
    $("conferencia").hidden = false;
    $("ultima").hidden = true;
    desenhaResultado();
    $("t-resultado").focus({ preventScroll: true });
    $(estado.exemplo ? "faixa-exemplo" : "passo-resultado").scrollIntoView({ block: "start" });
  }

  function recalcula() {
    const d = new Date();
    estado.resultado = R.confereCorrigida(estado.abas[estado.aba].linhas.slice(estado.cabecalho + 1), estado.mapa, estado.contas, estado.edicoes, {
      mes: estado.mes === "varios" ? "" : estado.mes,
      memoria: estado.memoria,
      hoje: estado.exemplo ? null : { ano: d.getFullYear(), mes: d.getMonth() + 1, dia: d.getDate() }
    });
    estado.edicoes = estado.resultado.edicoes;
    travaPassos();
  }

  function desenhaResultado() {
    const r = estado.resultado;
    const caixa = (nome, valor, classe) => el("div", {}, el("dt", { textContent: nome }), el("dd", { class: classe || "", textContent: valor }));
    $("resumo").replaceChildren(
      caixa("Lançamentos", r.quantidade),
      caixa(r.foraDoTotal ? "Total incompleto" : "Valor total", "R$ " + R.formataReais(r.total)),
      caixa("Erros", r.erros, r.erros ? "tem-erro" : ""), caixa("Avisos", r.avisos, r.avisos ? "tem-aviso" : ""));

    const alertas = [];
    if (r.planoSuspeito) alertas.push("Mais da metade das contas não existe neste plano. Confira se a empresa escolhida no passo 1 é a certa.");
    for (const c of r.colunaSuspeita) alertas.push(`Em mais da metade das linhas não deu para ler ${c === "data" ? "a data" : "o valor"}. Confira no passo 2 se a coluna escolhida é a certa.`);
    if (r.foraDoTotal) alertas.push(`O total está incompleto: ${R.plural(r.foraDoTotal, "linha ficou", "linhas ficaram")} de fora porque a data ou o valor não dá para ler.`);
    alertas.push(...r.ressalvas);
    $("alertas").replaceChildren(...alertas.map(t => el("p", { class: "nota nota-aviso", textContent: t })));

    const opcoes = [["tudo", `Tudo (${r.erros + r.avisos})`], ["erro", `Erros (${r.erros})`], ["aviso", `Avisos (${r.avisos})`]];
    $("filtro").replaceChildren(el("legend", { textContent: "Mostrar" }), ...opcoes.map(([v, t]) => {
      const i = el("input", { type: "radio", name: "filtro", value: v, checked: estado.filtro === v });
      i.addEventListener("change", () => { estado.filtro = v; desenhaProblemas(); });
      return el("label", {}, i, t);
    }));
    $("texto-corrigida").textContent = r.mudancas.length
      ? "Falta corrigir data, valor, fornecedor ou CNPJ? Baixe a planilha corrigida, ajuste nela no Excel, salve e escolha esse arquivo aqui."
      : "Conta e histórico você corrige aqui mesmo. O resto, como data e valor, corrija no Excel, salve e escolha o arquivo de novo.";
    desenhaOndeSalva();
    desenhaMudancas();
    desenhaProblemas();
    desenhaExtrato();
    desenhaTxt();
    desenhaLembrar();
    desenhaDocs();
  }

  /** O que muda na tela quando gravar deixa de funcionar ou volta. */
  function desenhaOndeSalva() {
    $("corrigida").hidden = estado.exemplo || !estado.resultado.problemas.length || naoSalvo();
    $("onde-salva").textContent = estado.exemplo ? "No exemplo, nada fica salvo."
      : estado.salvo ? `Suas mudanças ficam salvas só neste navegador, por ${DIAS_GUARDADOS} dias. Para continuar depois, escolha o mesmo arquivo.`
      : "Este navegador não deixou salvar as mudanças: baixe os arquivos antes de fechar a página.";
  }

  // ---------- Faixa de situação: o que falta para o TXT, sempre à vista ----------

  function desenhaSituacao(liberado) {
    const { erros, avisos, faltaParaTxt } = estado.resultado, coluna = faltaParaTxt.length;
    $("situacao").className = "nota" + (liberado ? avisos || perguntasDoTxt().length ? " nota-aviso" : "" : " nota-erro");
    $("situacao-texto").replaceChildren(el("strong", { textContent: liberado ? "O TXT está liberado." : erros ? `Corrija ${R.plural(erros, "erro", "erros")} para liberar o TXT.` : "O TXT ainda não está liberado." }),
      liberado ? (avisos ? ` Há ${R.plural(avisos, "aviso", "avisos")} para conferir.` : perguntasDoTxt().length ? " Há pontos para confirmar no passo 5." : " Isso não garante que as contas escolhidas sejam as certas.")
        : `${coluna ? ` Falta ${erros ? "também " : ""}indicar ${coluna === 1 ? "uma coluna" : `${coluna} colunas`} no passo 2; o passo 5 diz ${coluna === 1 ? "qual" : "quais"}.` : ""}${avisos ? ` Há também ${R.plural(avisos, "aviso", "avisos")}.` : ""}`);
    $("proximo").hidden = !erros && !avisos;
    $("proximo").textContent = erros ? "Próximo erro" : "Próximo aviso";
    $("ir-txt").hidden = erros > 0 && !coluna; // com coluna faltando, a lista está no passo 5
    $("baixar-corrigida").classList.toggle("principal", !liberado); // o verde fica só no próximo passo
    medeSituacao();
  }

  /** A faixa cobre o alto da tela; a rolagem precisa parar abaixo dela. */
  function medeSituacao() {
    const alto = $("conferencia").hidden || getComputedStyle($("situacao")).position !== "sticky" ? 0 : $("situacao").offsetHeight;
    document.documentElement.style.setProperty("scroll-padding-top", `${alto ? alto + 16 : 0}px`);
    return alto;
  }
  window.addEventListener("resize", medeSituacao);

  const chaveProblema = p => `${p.tipo}|${p.titulo}`;
  const artigos = () => [...$("problemas").querySelectorAll(".problema")];

  function mostraProblema(artigo) {
    const titulo = artigo.querySelector("h3");
    titulo.focus({ preventScroll: true });
    titulo.scrollIntoView({ block: "start" });
    ultimoVisto = artigo;
  }
  function mostraTudo() {
    if (estado.filtro === "tudo") return;
    estado.filtro = "tudo";
    $("filtro").querySelector("input[value=tudo]").checked = true;
    desenhaProblemas();
  }

  let ultimoVisto = null; // último problema a que a página levou a pessoa
  $("proximo").addEventListener("click", () => {
    $("ultima").hidden = true;
    const alto = medeSituacao(), nivel = estado.resultado.erros ? "erro" : "aviso";
    if (estado.filtro !== nivel) mostraTudo();
    const lista = artigos().filter(a => a.classList.contains(nivel)), i = lista.indexOf(ultimoVisto);
    const r = i >= 0 ? ultimoVisto.getBoundingClientRect() : null;
    // Se a pessoa rolou para outro lugar, vale onde ela está agora
    const alvo = r && (!alto || (r.top < innerHeight && r.bottom > alto)) ? lista[i + 1] : lista.find(a => a.getBoundingClientRect().top > alto);
    mostraProblema(alvo || lista[0]);
  });
  $("ir-txt").addEventListener("click", () => {
    $("t-txt").focus({ preventScroll: true });
    $("passo-txt").scrollIntoView({ block: "start" });
  });

  /**
   * Onde a pessoa está na lista, para a página não sair do lugar depois de uma mudança.
   * p: o problema em que ela clicou; linha: a linha corrigida; sai: o problema vai sumir da lista.
   */
  function guardaLugar(p, linha, sai) {
    const lista = artigos(), alto = medeSituacao();
    const i = p ? lista.findIndex(a => a.dataset.id === R.chaveAviso(p)) : lista.findIndex(a => a.getBoundingClientRect().bottom > alto);
    if (i < 0) return null;
    const trs = [...lista[i].querySelectorAll("tbody tr")];
    const k = p ? trs.findIndex(t => t.dataset.linha === String(linha)) : trs.findIndex(t => t.getBoundingClientRect().bottom > alto);
    const topoDe = e => e.getBoundingClientRect().top, titulo = topoDe(lista[i]);
    // Sem botão clicado, a linha só serve de referência se o título já saiu da tela
    const usaLinha = k >= 0 && (p || titulo < alto);
    return { i, id: lista[i].dataset.id, chave: lista[i].dataset.chave, sai, topo: titulo, k: usaLinha ? k : -1, linha: usaLinha ? trs[k].dataset.linha : "", topoLinha: usaLinha ? topoDe(trs[k]) : 0 };
  }

  function voltaAoLugar(lugar) {
    const lista = artigos(), alto = medeSituacao();
    ultimoVisto = null;
    // Títulos podem se repetir: vale o mesmo problema ou, se ele mudou, o de mesmo título mais perto
    const parecidos = lista.filter(a => a.dataset.chave === lugar.chave).sort((a, b) => Math.abs(lista.indexOf(a) - lugar.i) - Math.abs(lista.indexOf(b) - lugar.i));
    const mesmo = lugar.sai ? null : lista.find(a => a.dataset.id === lugar.id) || parecidos[0];
    const artigo = mesmo || lista[Math.min(lugar.i, lista.length - 1)];
    if (!artigo) {
      $("problemas").scrollIntoView({ block: "center" });
      $($("ir-txt").hidden ? "t-resultado" : "ir-txt").focus({ preventScroll: true });
      return;
    }
    ultimoVisto = artigo;
    const trs = [...artigo.querySelectorAll("tbody tr")];
    const tr = mesmo && lugar.k >= 0 ? trs.find(t => t.dataset.linha === lugar.linha) || trs[Math.min(lugar.k, trs.length - 1)] : null;
    const alvo = tr || artigo.querySelector("h3");
    const topo = tr ? lugar.topoLinha : Math.min(Math.max(lugar.topo, alto + 16), innerHeight / 2);
    window.scrollBy(0, alvo.getBoundingClientRect().top - topo);
    ((tr && tr.querySelector("button")) || artigo.querySelector("h3")).focus({ preventScroll: true });
    // Nada focado fica atrás da faixa nem fora da tela
    const r = alvo.getBoundingClientRect();
    if (r.top < alto + 8) alvo.scrollIntoView({ block: "start" });
    else if (r.bottom > innerHeight) alvo.scrollIntoView({ block: "end" });
  }

  function desenhaProblemas() {
    const r = estado.resultado;
    telaAntesDeImprimir = null;
    const lista = r.problemas.filter(p => estado.filtro === "tudo" || p.nivel === estado.filtro);
    // Lista que a pessoa abriu com "Mostrar mais" continua aberta
    const abertas = new Map(artigos().map(a => [a.dataset.chave, a.querySelectorAll("tbody tr").length]));
    if (lista.length) { $("problemas").replaceChildren(...lista.map(p => desenhaProblema(p, Math.max(POR_VEZ, abertas.get(chaveProblema(p)) || 0)))); return; }
    const texto = !r.problemas.length && estado.edicoes.length ? "Nenhum problema restante, contando o que você mudou. Isso não garante que as contas escolhidas sejam as certas."
      : r.problemas.length ? (estado.filtro === "erro" ? "Nenhum erro nesta planilha." : "Nenhum aviso nesta planilha.")
      : r.ressalvas.length ? "Nenhum problema no que conferimos. " + r.ressalvas.join(" ") + " Isso também não garante que as contas escolhidas sejam as certas."
      : "Nenhum problema apontado. Isso não garante que as contas escolhidas sejam as certas; passe o olho antes de importar.";
    $("problemas").replaceChildren(el("p", { class: "nota", textContent: texto }));
  }

  // O papel leva sempre tudo, sem depender do filtro nem de "Mostrar mais"
  let telaAntesDeImprimir = null;
  window.addEventListener("beforeprint", () => {
    if (!estado.resultado || !estado.resultado.problemas.length || telaAntesDeImprimir) return;
    telaAntesDeImprimir = [...$("problemas").childNodes];
    $("problemas").replaceChildren(...estado.resultado.problemas.map(p => desenhaProblema(p, Infinity)));
  });
  window.addEventListener("afterprint", () => {
    if (telaAntesDeImprimir) $("problemas").replaceChildren(...telaAntesDeImprimir);
    telaAntesDeImprimir = null;
  });

  function desenhaProblema(p, primeiras) {
    const comDetalhe = p.itens.some(i => i.detalhe), credito = p.tipo.startsWith("credito");
    const corpo = el("tbody"), troca = TROCA_CONTA.test(p.tipo), corrige = troca || MUDA_HISTORICO.includes(p.tipo);
    const linha = i => el("tr", { "data-linha": i.linha },
      el("td", { class: "num", textContent: i.linha }), el("td", { textContent: i.numero || "sem número" }), el("td", { textContent: i.data }),
      el("td", { class: "texto", textContent: i.fornecedor || "sem fornecedor" }), el("td", { class: "num", textContent: i.valor }),
      el("td", { class: "texto", "data-rotulo": credito ? "Conta crédito: " : "Conta débito: ", textContent: i.conta ? `${i.conta} ${i.contaNome}` : "sem conta" }),
      el("td", { class: "texto", textContent: i.historico || "sem histórico" }),
      comDetalhe ? el("td", { class: "texto", textContent: i.detalhe }) : null,
      corrige ? el("td", { class: "acao" }, botao("Corrigir", () => abreEdicao(p, [i]), `Corrigir linha ${i.linha}`)) : null);
    const mais = el("button", { type: "button", class: "botao" });
    const mostra = ate => {
      corpo.append(...p.itens.slice(corpo.children.length, ate).map(linha));
      papeis(corpo);
      const faltam = p.itens.length - corpo.children.length;
      mais.hidden = !faltam;
      mais.textContent = `Mostrar mais ${Math.min(faltam, POR_VEZ)} de ${faltam}`;
    };
    mais.addEventListener("click", () => mostra(corpo.children.length + POR_VEZ));
    mostra(primeiras);
    const titulos = ["Linha", "Número", "Data", "Fornecedor", "Valor (R$)", credito ? "Conta crédito" : "Conta débito", "Histórico"].concat(comDetalhe ? ["Detalhe"] : []);
    const acoes = [];
    if (p.sugestao && p.sugestao.linhas.length) {
      acoes.push(botao(`Usar a conta ${p.sugestao.conta} em ${R.plural(p.sugestao.linhas.length, "lançamento", "lançamentos")}`, () => abreEdicao(p, p.itens, p.sugestao)));
    } else if (troca && p.itens.length > 1) acoes.push(botao("Trocar a conta de vários", () => abreEdicao(p, p.itens)));
    if (p.nivel === "aviso") {
      acoes.push(botao("Marcar como certo", () => muda({ certo: R.chaveAviso(p) }, "Aviso marcado como certo.", p), `Marcar como certo: ${p.titulo}`));
    }
    return papeis(el("article", { class: "problema " + p.nivel, "data-chave": chaveProblema(p), "data-id": R.chaveAviso(p) },
      el("h3", { tabindex: "-1" }, el("span", { class: "selo", textContent: p.nivel === "erro" ? "Erro" : "Aviso" }), p.titulo + (p.quantidade > 1 ? ` (${p.quantidade})` : "")),
      p.explica ? el("p", { textContent: p.explica }) : null,
      el("p", {}, el("strong", { textContent: "O que fazer: " }), p.fazer),
      p.itens.length ? el("div", { class: "rolagem", role: "region", tabindex: "0", "aria-label": "Lançamentos: " + p.titulo },
        el("table", {}, el("thead", {}, el("tr", {}, ...titulos.map((t, k) => el("th", { scope: "col", class: k === 0 || k === 4 ? "num" : "", textContent: t })),
          corrige ? el("th", { scope: "col", class: "acao", textContent: "Corrigir" }) : null)), corpo)) : null,
      mais, acoes.length ? el("div", { class: "acoes" }, ...acoes) : null));
  }

  /** No celular a tabela vira blocos, e o navegador deixaria de anunciá-la como tabela. */
  function papeis(raiz) {
    for (const [tag, papel] of [["table", "table"], ["thead, tbody", "rowgroup"], ["tr", "row"], ["th", "columnheader"], ["td", "cell"]]) {
      for (const e of raiz.querySelectorAll(tag)) e.setAttribute("role", papel);
    }
    return raiz;
  }

  // ---------- Correções ----------

  const TROCA_CONTA = /^(debito|credito)-|^sequencia$|^historico-contas$|^memoria$/;
  const MUDA_HISTORICO = ["historico-vazio", "texto-longo"];
  let proximaEdicao = 1;

  function botao(texto, acao, rotulo) {
    const b = el("button", { type: "button", class: "botao", textContent: texto });
    if (rotulo) b.setAttribute("aria-label", rotulo);
    b.addEventListener("click", acao);
    return b;
  }

  /** Se não deu para salvar, trocar de plano, planilha ou colunas perderia as correções; por isso os passos param. */
  function travaPassos() {
    const trava = naoSalvo();
    $("passo-plano").inert = $("passo-planilha").inert = trava;
    $("em-correcao").hidden = !trava;
  }
  window.addEventListener("beforeunload", ev => { if (naoSalvo()) ev.preventDefault(); });

  /** lugar: de guardaLugar, para continuar de onde estava; id: a mudança que o botão Desfazer da faixa desfaz. */
  function redesenha(msg, antes, lugar, id) {
    recalcula();
    guardaTrabalho();
    travaPassos();
    desenhaRetomada();
    const r = estado.resultado;
    $("feito").hidden = true;
    $("ultima-texto").replaceChildren(msg, el("span", { class: "contagem", textContent: ` Erros: ${antes.erros} antes, ${r.erros} agora. Avisos: ${antes.avisos} antes, ${r.avisos} agora.` }));
    $("ultima").hidden = false;
    $("desfaz-ultima").hidden = !id;
    $("desfaz-ultima").onclick = () => desfaz(id, true);
    desenhaResultado();
    if (lugar) { voltaAoLugar(lugar); return; }
    const titulo = $(estado.edicoes.length ? "t-mudancas" : "t-resultado");
    titulo.focus({ preventScroll: true });
    titulo.scrollIntoView({ block: "nearest" });
  }

  function muda(edicao, msg, p) {
    sincroniza();
    const antes = estado.resultado, lugar = guardaLugar(p, edicao.linhas && edicao.linhas.length === 1 ? edicao.linhas[0] : 0, Boolean(edicao.certo)), id = proximaEdicao++;
    estado.edicoes = [...estado.edicoes, { id, ...edicao }];
    redesenha(msg, antes, lugar, id);
  }

  function desfaz(id, naLista) {
    if (sincroniza()) return;
    const antes = estado.resultado, lugar = naLista ? guardaLugar() : null;
    estado.edicoes = estado.edicoes.filter(x => x.id !== id);
    redesenha("Mudança desfeita.", antes, lugar);
  }

  function desenhaMudancas() {
    const { mudancas, aceitos } = estado.resultado, itens = [];
    for (const e of estado.edicoes) {
      const partes = [];
      const aceito = aceitos.find(a => a.id === e.id);
      if (aceito) partes.push(`Marcado como certo: ${aceito.problema.titulo}`);
      for (const [campo, nome] of [["debito", "Conta débito"], ["credito", "Conta crédito"], ["historico", "Histórico"]]) {
        const ms = mudancas.filter(m => m.id === e.id && m.campo === campo);
        if (!ms.length) continue;
        const de = [...new Set(ms.map(m => m.antes || "vazio"))];
        partes.push(`${nome}: de ${resume(de)} para ${`${ms[0].depois} ${ms[0].depoisNome}`.trim()} (${ms.length === 1 ? "linha" : "linhas"} ${resume(ms.map(m => m.linha))})`);
      }
      if (!partes.length) partes.push("Marcado como certo: CNPJ ou CPF que não confere, com essa coluna desligada");
      const texto = partes.join(". ") + "." + (e.motivo ? ` Motivo: ${e.motivo}` : "");
      itens.push(el("li", {}, el("span", { textContent: texto }), botao("Desfazer", () => desfaz(e.id), `Desfazer: ${texto}`)));
    }
    $("mudancas").hidden = !itens.length;
    $("t-mudancas").textContent = `O que você mudou (${itens.length})`;
    $("lista-mudancas").replaceChildren(...itens);
    $("baixar-corrigida").disabled = !mudancas.length;
  }
  const resume = l => (l.length > 12 ? `${l.slice(0, 12).join(", ")} e mais ${l.length - 12}` : l.join(", "));

  let edicao = null; // { itens, qual, conta } enquanto o diálogo está aberto

  function abreEdicao(p, itens, sugestao) {
    const qual = p.tipo.startsWith("credito") ? "credito" : "debito", um = itens.length === 1, i = itens[0];
    const nomeQual = qual === "credito" ? "conta crédito" : "conta débito";
    edicao = { p, itens, qual, conta: sugestao ? sugestao.conta : "", marcadas: new Set(um ? [i.linha] : sugestao ? sugestao.linhas : []) };
    $("edicao-titulo").textContent = um ? `Corrigir a linha ${i.linha}` : `Trocar a ${nomeQual}`;
    $("edicao-lancamento").textContent = um
      ? `${i.data}, ${i.fornecedor || "sem fornecedor"}, R$ ${i.valor}. Conta atual: ${i.conta ? `${i.conta} ${i.contaNome}` : "vazia"}.` : p.titulo;
    $("rotulo-busca").textContent = um ? `Nova ${nomeQual} (deixe em branco para não mudar)` : `Nova ${nomeQual}`;
    $("busca-conta").value = edicao.conta;
    $("campo-historico").hidden = !um;
    $("novo-historico").value = um ? i.historico : "";
    $("motivo").value = "";
    $("edicao-lista").hidden = um;
    $("edicao-linhas").replaceChildren(...(um ? [] : itens.map(x => {
      const c = el("input", { type: "checkbox", value: x.linha, checked: edicao.marcadas.has(x.linha) });
      c.addEventListener("change", () => { edicao.marcadas[c.checked ? "add" : "delete"](x.linha); situacaoEdicao(); });
      return el("label", {}, c, el("span", {}, `Linha ${x.linha}: ${x.data}, ${x.fornecedor || "sem fornecedor"}, R$ ${x.valor}`,
        el("small", { textContent: `Conta ${x.conta ? `${x.conta} ${x.contaNome}` : "vazia"}. ${x.historico || "Sem histórico"}` })));
    })));
    desenhaBusca();
    $("edicao").showModal();
    $(MUDA_HISTORICO.includes(p.tipo) ? "novo-historico" : "busca-conta").focus();
  }

  function desenhaBusca() {
    const termo = $("busca-conta").value;
    const { achadas, total } = R.buscaContas(estado.contas, termo, 30);
    $("contas-achadas").replaceChildren(...achadas.map(c => {
      const r = el("input", { type: "radio", name: "conta-nova", value: c.codigo, checked: c.codigo === edicao.conta });
      r.addEventListener("change", () => { edicao.conta = c.codigo; situacaoEdicao(); });
      return el("label", {}, r, el("span", {}, `${c.codigo} ${c.nome}`,
        el("small", { textContent: c.classificacao + (c.grupo ? `, em ${c.grupo}` : "") })));
    }));
    $("busca-situacao").textContent = !termo.trim() ? ""
      : !total ? "Nenhuma conta que recebe lançamento com esse código ou nome."
      : total > achadas.length ? `Mostrando ${achadas.length} de ${total} contas. Escreva mais para achar a certa.` : `${R.plural(total, "conta encontrada", "contas encontradas")}. Escolha uma.`;
    situacaoEdicao();
  }
  $("busca-conta").addEventListener("input", () => { edicao.conta = ""; desenhaBusca(); });
  $("novo-historico").addEventListener("input", situacaoEdicao);
  $("marca-todos").addEventListener("change", ev => {
    edicao.marcadas = new Set(ev.target.checked ? edicao.itens.map(i => i.linha) : []);
    for (const c of $("edicao-linhas").querySelectorAll("input")) c.checked = ev.target.checked;
    situacaoEdicao();
  });

  /** O que o botão vai fazer de verdade: só linhas marcadas cujo dado muda. */
  function mudancasPedidas() {
    const um = edicao.itens.length === 1, campos = {}, h = $("novo-historico").value.trim();
    let itens = edicao.itens.filter(i => edicao.marcadas.has(i.linha));
    if (edicao.conta && (!um || itens[0].conta !== edicao.conta)) campos[edicao.qual] = edicao.conta;
    if (um && h && h !== itens[0].historico) campos.historico = h;
    if (!um) itens = itens.filter(i => i.conta !== edicao.conta);
    return { campos, linhas: itens.map(i => i.linha) };
  }

  function situacaoEdicao() {
    const { campos, linhas } = mudancasPedidas(), um = edicao.itens.length === 1;
    $("marca-todos").checked = edicao.marcadas.size === edicao.itens.length;
    $("marca-todos").indeterminate = edicao.marcadas.size > 0 && edicao.marcadas.size < edicao.itens.length;
    $("edicao-aplicar").textContent = um ? "Aplicar correção"
      : campos[edicao.qual] && linhas.length ? `Usar a conta ${edicao.conta} em ${R.plural(linhas.length, "lançamento", "lançamentos")}` : "Trocar conta";
    $("erro-edicao").textContent = "";
  }

  $("form-edicao").addEventListener("submit", ev => {
    ev.preventDefault();
    const { campos, linhas } = mudancasPedidas(), um = edicao.itens.length === 1;
    const erro = $("busca-conta").value.trim() && !edicao.conta ? "Escolha uma conta da lista ou apague a busca."
      : um && !$("novo-historico").value.trim() && edicao.itens[0].historico ? "O histórico não pode ficar vazio."
      : !um && !edicao.conta ? "Escolha a conta nova."
      : !um && !edicao.marcadas.size ? "Marque pelo menos um lançamento."
      : !Object.keys(campos).length || !linhas.length ? (um ? "Nada mudou. Escolha outra conta ou mude o histórico." : "Os lançamentos marcados já usam essa conta.") : "";
    if (erro) { $("erro-edicao").textContent = erro; return; }
    const motivo = $("motivo").value.trim(), { p } = edicao;
    $("edicao").close();
    muda({ linhas, campos, motivo }, um ? `Linha ${linhas[0]} corrigida.` : `Conta trocada em ${R.plural(linhas.length, "lançamento", "lançamentos")}.`, p);
  });
  $("edicao-cancelar").addEventListener("click", () => $("edicao").close());

  $("baixar-corrigida").addEventListener("click", () => {
    try {
      const bytes = estado.exemplo ? window.Exemplo.bytes(window.XLSX) : estado.bytes;
      const p = R.planilhaCorrigida(bytes, estado.arquivo, estado.abas, estado.aba, estado.mapa, estado.resultado.mudancas, window.XLSX);
      baixa(`${semExtensao(estado.arquivo)}-corrigida.${p.extensao}`, p.bytes, "application/octet-stream");
      recado("");
    } catch (e) {
      recado(e.name === "Error" ? e.message : "Não foi possível gerar a planilha corrigida. Baixe a lista de mudanças e corrija no Excel.", "erro");
    }
  });
  $("baixar-mudancas").addEventListener("click", () =>
    baixa(`${prefixo}-mudancas-${semExtensao(estado.arquivo)}.csv`, R.mudancasCsv(estado.resultado, estado.nomeEmpresa, estado.arquivo, new Date().toLocaleDateString("pt-BR")), "text/csv;charset=utf-8"));

  const confirmaDescarte = comDocs => confirma(`Descartar tudo o que você mudou nesta planilha? As mudanças salvas no navegador também serão apagadas. ${!estado.docs.size ? "" : comDocs ? "As marcações de documento também se perdem. " : "As marcações de documento continuam. "}O que você já baixou continua no computador.`, "Descartar tudo");
  $("descartar").addEventListener("click", async () => {
    const antes = estado.resultado;
    if (!(await confirmaDescarte()) || sincroniza() || estado.resultado !== antes) return;
    estado.edicoes = [];
    redesenha("Mudanças descartadas.", antes);
  });

  const semExtensao = nome => nome.replace(/\.[^.]+$/, "");
  const prefixo = R.normal(document.title).replace(/ /g, "-"); // "lancou-certo"
  $("baixar").addEventListener("click", () =>
    baixa(`${prefixo}-relatorio-${semExtensao(estado.arquivo)}.csv`, R.relatorioCsv(estado.resultado, estado.nomeEmpresa, estado.arquivo), "text/csv;charset=utf-8"));
  $("imprimir").addEventListener("click", () => window.print());
  $("outra").addEventListener("click", async () => {
    if (estado.exemplo) saiDoExemplo();
    else if (naoSalvo()) {
      if (!(await confirmaDescarte(true))) return;
      limpaResultado();
    }
    const temPlano = Boolean(empresaAtiva());
    $(temPlano ? "passo-planilha" : "passo-plano").scrollIntoView({ block: "start" });
    $(temPlano ? "arquivo-planilha" : "arquivo-plano").focus({ preventScroll: true });
  });

  // ---------- Extrato do banco ----------

  function extratoLido(bytes, nome) {
    const lido = X.leOfx(bytes);
    if (!estado.resultado) return;
    estado.extrato = { arquivo: nome, contas: lido.contas, cartoes: lido.cartoes, qual: lido.contas.length === 1 ? 0 : -1, credito: "" };
    desenhaExtrato();
    desenhaTxt();
    $("extrato-lido").scrollIntoView({ block: "nearest" });
  }

  function desenhaExtrato() {
    const x = estado.extrato, r = estado.resultado;
    estado.comparacao = null;
    $("escolhe-extrato").hidden = estado.exemplo;
    $("extrato-exemplo").hidden = !estado.exemplo || Boolean(x);
    $("rotulo-extrato").textContent = x ? "Escolher outro extrato" : "Escolher extrato";
    $("tirar-extrato").hidden = $("extrato-lido").hidden = !x;
    if (!x) return;
    const bancos = X.contasDoBanco(r.registros), semCredito = !bancos.length;
    // Com uma conta só não há o que escolher; com mais de uma, adivinhar esconderia diferença
    if (!bancos.some(b => b.conta === x.credito)) x.credito = bancos.length === 1 ? bancos[0].conta : "";
    const nomeConta = c => { const achada = estado.contas.find(k => k.codigo === c); return achada ? `${c} ${achada.nome}` : c; };
    const opcoes = (id, itens, valor, vazio) => {
      $(id).replaceChildren(el("option", { value: vazio, textContent: "Escolha a conta" }), ...itens.map(([v, t]) => el("option", { value: v, textContent: t })));
      $(id).value = valor;
    };
    opcoes("conta-ofx", x.contas.map((c, i) => [i, `${c.nome}, ${R.plural(c.saidas.length, "saída", "saídas")}` + (c.inicio && c.fim ? `, de ${R.texto(c.inicio)} a ${R.texto(c.fim)}` : "")]), x.qual, -1);
    opcoes("conta-banco", bancos.map(b => [b.conta, `${nomeConta(b.conta)} (${R.plural(b.quantidade, "lançamento", "lançamentos")})`]), x.credito, "");
    $("campo-conta-ofx").hidden = x.contas.length === 1;
    $("campo-conta-banco").hidden = semCredito;
    const c = x.contas[x.qual];
    $("info-extrato").textContent = `${x.arquivo}` + (c ? `: ${c.nome}, ${R.plural(c.saidas.length, "saída", "saídas")}` + (c.inicio && c.fim ? `, de ${R.texto(c.inicio)} a ${R.texto(c.fim)}` : "") : "") + "." +
      (x.cartoes ? " A parte de cartão ou investimento deste arquivo não foi lida." : "") +
      (semCredito ? " A planilha não tem coluna de conta crédito, então comparamos todos os lançamentos." : "");
    const falta = !c ? "Este arquivo tem mais de uma conta. Escolha qual comparar." : !semCredito && !x.credito ? "Escolha a conta crédito que é deste banco, para não misturar pagamentos feitos por outra conta." : "";
    $("falta-conta").textContent = falta;
    $("falta-conta").hidden = !falta;
    $("comparacao").hidden = Boolean(falta);
    if (falta) return;

    const f = estado.comparacao = X.compara(r.registros, c, { credito: x.credito, mes: estado.mes === "varios" ? "" : estado.mes });
    const caixa = (nome, valor, classe) => el("div", {}, el("dt", { textContent: nome }), el("dd", { class: classe || "", textContent: valor }));
    $("resumo-extrato").replaceChildren(caixa("Pagamentos comparados", f.pagamentos), caixa("Conferem", f.conferem), caixa("Pontos para ver", f.pontos, f.pontos ? "tem-aviso" : ""));
    $("alertas-extrato").replaceChildren(...f.alertas.map(t => el("p", { class: "nota nota-aviso", textContent: t })));
    $("grupos-extrato").replaceChildren(...(f.grupos.length ? f.grupos.map(g => el("article", { class: "problema aviso" },
      el("h3", {}, el("span", { class: "selo", textContent: "Aviso" }), g.titulo), el("p", { textContent: g.explica }),
      el("p", {}, el("strong", { textContent: "O que fazer: " }), g.fazer), ...tabelaExtrato(g.itens, g.titulo)))
      : f.conferem ? [el("p", { class: "nota nota-feito", textContent: "Todos os pagamentos comparados conferem com o extrato, em valor e data." })] : []));
    $("pares-extrato").hidden = !f.pares.length;
    $("t-pares").textContent = `Ver os que conferem (${f.conferem})`;
    $("lista-pares").replaceChildren(...tabelaExtrato(f.pares, "Conferem"));
    $("notas-extrato").textContent = f.notas.join(" ");
  }

  function tabelaExtrato(itens, nome) {
    const comDetalhe = itens.some(i => i.detalhe), corpo = el("tbody"), mais = botao("", () => mostra());
    const mostra = () => {
      corpo.append(...itens.slice(corpo.children.length, corpo.children.length + POR_VEZ).map(i => el("tr", {},
        el("td", { textContent: i.linha ? `Linha ${i.linha}` : i.onde }), el("td", { class: "texto", textContent: i.descricao }),
        el("td", { class: "num", textContent: i.valor }), el("td", { textContent: i.data }), comDetalhe ? el("td", { class: "texto", textContent: i.detalhe }) : null)));
      papeis(corpo);
      const faltam = itens.length - corpo.children.length;
      mais.hidden = !faltam;
      mais.textContent = `Mostrar mais ${Math.min(faltam, POR_VEZ)} de ${faltam}`;
    };
    mostra();
    const titulos = ["Onde", "Descrição", "Valor (R$)", "Data"].concat(comDetalhe ? ["Detalhe"] : []);
    return [papeis(el("div", { class: "rolagem", role: "region", tabindex: "0", "aria-label": nome }, el("table", {},
      el("thead", {}, el("tr", {}, ...titulos.map((t, k) => el("th", { scope: "col", class: k === 2 ? "num" : "", textContent: t })))), corpo))), mais];
  }

  /** O que perguntar antes do TXT; vazio se não há extrato ou se tudo confere. */
  function pendenciasDoExtrato() {
    const f = estado.comparacao;
    if (!estado.extrato) return "";
    if (!f) return "Você escolheu um extrato, mas falta indicar a conta para comparar.";
    return [f.grupos.length ? `Comparação com o extrato: ${f.grupos.map(g => g.titulo).join("; ")}.` : "", ...f.alertas].filter(Boolean).join(" ");
  }

  const mudaExtrato = campo => ev => {
    estado.extrato[campo] = campo === "qual" ? Number(ev.target.value) : ev.target.value;
    desenhaExtrato();
    desenhaTxt();
  };
  $("conta-ofx").addEventListener("change", mudaExtrato("qual"));
  $("conta-banco").addEventListener("change", mudaExtrato("credito"));
  $("tirar-extrato").addEventListener("click", () => {
    estado.extrato = null;
    desenhaExtrato();
    desenhaTxt();
    $(estado.exemplo ? "extrato-exemplo" : "arquivo-extrato").focus();
  });
  $("extrato-exemplo").addEventListener("click", () => extratoLido(new TextEncoder().encode(window.Exemplo.extrato), "extrato-inventado.ofx"));
  $("baixar-comparacao").addEventListener("click", () =>
    baixa(`${prefixo}-extrato-${semExtensao(estado.arquivo)}.csv`, X.comparacaoCsv(estado.comparacao, estado.nomeEmpresa, estado.arquivo, estado.extrato.arquivo), "text/csv;charset=utf-8"));

  // ---------- TXT (formato em teste) ----------

  function desenhaTxt() {
    const { avisos, mudancas, erros, problemas, faltaParaTxt } = estado.resultado;
    const { motivos, conteudo } = R.geraTxt(estado.resultado);
    $("txt-situacao").replaceChildren(...(motivos.length
      ? [el("p", { textContent: erros ? `O TXT libera quando não houver mais erros. Falta corrigir ${R.plural(erros, "erro", "erros")}:` : "O TXT libera quando isto for resolvido:" }),
        el("ul", {}, ...(erros ? motivos.slice(0, faltaParaTxt.length ? 1 : 0) : motivos).map(m => el("li", { textContent: m })),
          ...problemas.filter(p => p.nivel === "erro").map(p => el("li", {}, ligacaoProblema(p))))]
      : [el("p", { textContent: `Pronto: ${R.plural(estado.resultado.quantidade, "lançamento", "lançamentos")}, R$ ${R.formataReais(estado.resultado.total)}.` +
        (mudancas.length ? " O arquivo já sai com o que você corrigiu aqui." : "") +
        (avisos ? ` Há ${R.plural(avisos, "aviso não resolvido", "avisos não resolvidos")}.` : "") })]));
    $("baixar-txt").disabled = conteudo === null;
    desenhaBaixado(conteudo);
    desenhaSituacao(conteudo !== null);
    if (conteudo === null) return;
    const vazios = R.semHistoricoNoTxt(estado.resultado);
    const { foraDoMes, mes } = estado.resultado;
    if (foraDoMes.length) $("txt-situacao").append(el("div", { class: "nota nota-aviso" },
      el("p", {}, el("strong", { textContent: `${fraseForaDoMes(foraDoMes, mes)}.` }), " Alguns sistemas recusam data fora do mês do fechamento.")));
    const doExtrato = pendenciasDoExtrato();
    if (doExtrato) $("txt-situacao").append(el("div", { class: "nota nota-aviso" }, el("p", { textContent: doExtrato })));
    if (vazios.length) $("txt-situacao").append(el("div", { class: "nota nota-aviso" },
      el("p", {}, el("strong", { textContent: `${fraseSemHistorico(vazios)}.` }), " Alguns sistemas recusam o arquivo inteiro por isso. " + (problemas.some(p => p.tipo === "historico-vazio")
        ? "Escreva do que se trata cada pagamento, no aviso Histórico vazio do resultado."
        : "Você marcou esse aviso como certo. Para escrever o histórico, use Desfazer em \"O que você mudou\" e corrija a linha."))));
    $("txt-situacao").append(...R.sequenciasNoTxt(estado.resultado).map(s => el("div", { class: "nota nota-aviso" },
      el("p", {}, el("strong", { textContent: `${s.titulo}${s.marcada ? " (você marcou como certo)" : ""}.` }), " No TXT, vai assim:"),
      el("ul", {}, ...s.contas.map(c => el("li", { textContent: c }))),
      el("p", { textContent: s.marcada ? "Se não for isso, use Desfazer em O que você mudou e corrija a conta." : "No aviso do resultado, corrija a conta ou, se estiver certa, marque como certo." }))));
  }
  function ligacaoProblema(p) {
    const linhas = p.itens.map(i => i.linha);
    const b = botao(p.titulo + (linhas.length ? `: ${linhas.length === 1 ? "linha" : "linhas"} ${resume(linhas)}` : ""), () => {
      if (estado.filtro !== "erro") mostraTudo();
      const a = artigos().find(x => x.dataset.chave === chaveProblema(p));
      if (a) mostraProblema(a);
    });
    b.className = "ligacao";
    return b;
  }

  /** De que conferência é o TXT baixado: "desta", "mes" (mesma aba da planilha, com outro mês escolhido) ou "outra". */
  const deQual = b => (b.arquivo !== estado.arquivo || b.aba !== estado.abas[estado.aba].nome ? "outra" : b.mes !== estado.mes ? "mes" : "desta");

  /** Depois de baixar: o que fazer com o arquivo, ou que ele ficou velho. */
  function desenhaBaixado(conteudo) {
    const b = estado.txtBaixado, igual = b && b.conteudo === conteudo;
    const qual = b && !igual ? deQual(b) : "";
    $("txt-baixado").hidden = !b;
    $("txt-baixado").className = "nota " + (igual ? "nota-feito" : qual === "outra" ? "" : "nota-aviso");
    $("txt-baixado").replaceChildren(...(!b ? [] : igual ? [
      el("p", {}, el("strong", { textContent: `O TXT foi gerado: ${b.nome}` }), ` (${b.resumo}). Procure na pasta de downloads do navegador. Ainda falta:`),
      el("ol", {}, el("li", { textContent: "Enviar à contabilidade e pedir para importar primeiro em uma empresa de teste." }),
        el("li", { textContent: `Confirmar com ela se entraram ${b.resumo}.` }),
        el("li", { textContent: "Se quiser, mandar junto o resumo do passo 6." }))]
      : qual === "mes" ? [el("p", {}, el("strong", { textContent: `${b.nome} foi baixado antes de você mudar o mês.` }), " Se era para este fechamento, está desatualizado: não use e baixe de novo.")]
      : qual === "outra" ? [el("p", { textContent: `O TXT que você baixou antes, ${b.nome}, é de outra conferência. Para esta, use Baixar TXT.` })]
      : [el("p", {}, el("strong", { textContent: "Você mudou algo depois de baixar o TXT." }), ` O arquivo baixado antes, ${b.nome}, está desatualizado: não use. `, conteudo === null ? "Resolva o que falta e baixe de novo." : "Baixe de novo.")]));
    desenhaResumo(); // depende do TXT e do extrato, que passam sempre por aqui
  }

  /** O que confirmar antes de baixar o TXT. */
  function perguntasDoTxt() {
    const { foraDoMes, mes } = estado.resultado, vazios = R.semHistoricoNoTxt(estado.resultado), doExtrato = pendenciasDoExtrato();
    const perguntas = R.sequenciasNoTxt(estado.resultado).map(s => `${s.titulo}. ${s.contas.join("; ")}.`);
    if (foraDoMes.length) perguntas.push(`${fraseForaDoMes(foraDoMes, mes)}.`);
    if (vazios.length) perguntas.push(`${fraseSemHistorico(vazios)}.`);
    if (doExtrato) perguntas.push(doExtrato);
    return perguntas;
  }
  const fraseSemHistorico = ls => `${R.plural(ls.length, "lançamento", "lançamentos")} sem histórico (${ls.length === 1 ? "linha" : "linhas"} ${resume(ls)})`;
  const fraseForaDoMes = (ls, mes) => `${R.plural(ls.length, "lançamento", "lançamentos")} fora do fechamento de ${mes} (${ls.length === 1 ? "linha" : "linhas"} ${resume(ls)})`;
  $("baixar-txt").addEventListener("click", async () => {
    if (sincroniza()) return;
    const visto = estado.resultado;
    const perguntas = perguntasDoTxt();
    if (perguntas.length && !(await confirma(`${perguntas.join(" ")} Confirmou com a contabilidade?`, "Baixar mesmo assim"))) return;
    if (sincroniza() || estado.resultado !== visto) return; // mudou em outra aba com a pergunta aberta; a tela já avisou
    const { conteudo } = R.geraTxt(estado.resultado);
    if (conteudo === null) return;
    const nome = semExtensao(estado.arquivo) + ".txt", { quantidade, total } = estado.resultado;
    baixa(nome, conteudo, "text/plain");
    estado.txtBaixado = { nome, conteudo, arquivo: estado.arquivo, aba: estado.abas[estado.aba].nome, mes: estado.mes, resumo: `${R.plural(quantidade, "lançamento", "lançamentos")}, somando R$ ${R.formataReais(total)}` };
    desenhaBaixado(conteudo);
    $("txt-baixado").scrollIntoView({ block: "nearest" });
  });

  // ---------- Documentos e resumo do fechamento ----------

  let docsAntes = null; // para desfazer a última marcação em grupo
  const doFiltro = r => { const t = estado.docs.get(r.linha), f = estado.filtroDocs; return f === "tudo" || (f === "falta" ? t === "falta" : !t); };
  const opcoesDeDoc = vazio => [el("option", { value: "", textContent: vazio }), ...F.TIPOS.map(([v, t]) => el("option", { value: v, textContent: t }))];

  function desenhaDocs() {
    const antes = $("lista-docs").querySelectorAll("tbody tr").length, corpo = el("tbody"), mais = botao("", () => mostra(corpo.children.length + POR_VEZ));
    const lista = estado.resultado.registros.filter(doFiltro), emFoco = document.activeElement.closest("#lista-docs [data-doc]");
    const linha = r => {
      const escolha = el("select", { "aria-label": `Documento da linha ${r.linha}, ${r.fornecedor || "sem fornecedor"}` }, ...opcoesDeDoc(F.nomeDoc("")));
      const tr = el("tr", { "data-doc": r.linha }, el("td", { class: "num", textContent: r.linha }), el("td", { textContent: r.data ? R.texto(r.data) : r.dataTexto }),
        el("td", { class: "texto", textContent: r.fornecedor || "sem fornecedor" }), el("td", { class: "num", textContent: r.centavos === null ? r.valorTexto : R.formataReais(r.centavos) }),
        el("td", { class: "texto", textContent: r.historico || "sem histórico" }), el("td", {}, escolha));
      escolha.value = estado.docs.get(r.linha) || "";
      tr.classList.toggle("falta", escolha.value === "falta");
      escolha.addEventListener("change", () => {
        const tipo = escolha.value;
        // A linha continua na lista mesmo que saia do filtro, para não fugir de quem está marcando
        if (!marcaDocs([r.linha], tipo)) tr.classList.toggle("falta", tipo === "falta");
      });
      return tr;
    };
    const mostra = ate => {
      corpo.append(...lista.slice(corpo.children.length, ate).map(linha));
      papeis(corpo);
      const faltam = lista.length - corpo.children.length;
      mais.hidden = !faltam;
      mais.textContent = `Mostrar mais ${Math.min(faltam, POR_VEZ)} de ${faltam}`;
    };
    mostra(Math.max(POR_VEZ, antes));
    $("lista-docs").replaceChildren(...(lista.length ? [papeis(el("div", { class: "rolagem", role: "region", tabindex: "0", "aria-label": "Documento de cada pagamento" }, el("table", {},
      el("thead", {}, el("tr", {}, ...["Linha", "Data", "Fornecedor", "Valor (R$)", "Histórico", "Documento"].map((t, k) => el("th", { scope: "col", class: k === 0 || k === 3 ? "num" : "", textContent: t })))), corpo))), mais]
      : [el("p", { class: "nota", textContent: estado.filtroDocs === "falta" ? "Nenhum lançamento marcado como falta." : estado.filtroDocs === "sem" ? "Todos os lançamentos foram marcados." : "Nenhum lançamento nesta planilha." })]));
    const volta = emFoco && document.querySelector(`[data-doc="${emFoco.dataset.doc}"] select`);
    if (volta) volta.focus({ preventScroll: true });
    contaDocsNaTela();
  }

  /** Números, filtro e botões; não mexe na lista. */
  function contaDocsNaTela() {
    const { registros } = estado.resultado, quantos = t => registros.filter(r => (estado.docs.get(r.linha) || "") === t).length;
    const falta = quantos("falta"), sem = quantos(""), nao = quantos("nao");
    const caixa = (nome, valor, classe) => el("div", {}, el("dt", { textContent: nome }), el("dd", { class: classe || "", textContent: valor }));
    $("resumo-docs").replaceChildren(caixa("Com documento", registros.length - falta - sem - nao), caixa("Falta documento", falta, falta ? "tem-aviso" : ""), caixa("Não se aplica", nao), caixa("Não marcados", sem));
    const filtros = [["tudo", `Todos (${registros.length})`], ["sem", `Sem marca (${sem})`], ["falta", `Falta (${falta})`]];
    if (!$("filtro-docs").querySelector("input")) $("filtro-docs").append(...filtros.map(([v]) => {
      const i = el("input", { type: "radio", name: "filtro-docs", value: v });
      i.addEventListener("change", () => { estado.filtroDocs = v; desenhaDocs(); });
      return el("label", {}, i, el("span"));
    }));
    $("filtro-docs").querySelectorAll("label").forEach((l, k) => {
      l.firstChild.checked = filtros[k][0] === estado.filtroDocs;
      l.lastChild.textContent = filtros[k][1];
    });
    $("baixar-falta").disabled = !falta;
    $("em-grupo").hidden = !sem;
    $("erro-grupo").textContent = "";
    $("rotulo-grupo").textContent = `Marcar ${sem === 1 ? "o que não foi marcado" : `os ${sem} não marcados`} como`;
    if (!$("doc-grupo").options.length) $("doc-grupo").append(...opcoesDeDoc("Escolha"));
    $("onde-docs").textContent = estado.exemplo ? "No exemplo, nada fica salvo."
      : estado.salvo ? `As marcações ficam salvas só neste navegador, por ${DIAS_GUARDADOS} dias. Para continuar depois, escolha o mesmo arquivo.`
      : "Este navegador não deixou salvar as marcações: baixe o resumo antes de fechar a página.";
    desenhaResumo();
  }

  /** Devolve true se a lista foi refeita, porque outra aba da página tinha mudado o trabalho. */
  function marcaDocs(linhas, tipo) {
    const refez = sincroniza();
    const docs = new Map(estado.docs);
    for (const n of linhas) if (tipo) docs.set(n, tipo); else docs.delete(n);
    gravaDocs(docs);
    docsAntes = null;
    $("feito-docs").hidden = true;
    if (refez) desenhaDocs(); else contaDocsNaTela();
    return refez;
  }
  function gravaDocs(docs) {
    estado.docs = docs;
    guardaTrabalho();
    travaPassos();
    desenhaRetomada();
    desenhaOndeSalva();
  }

  $("aplicar-grupo").addEventListener("click", async () => {
    const tipo = $("doc-grupo").value;
    $("erro-grupo").textContent = tipo ? "" : "Escolha o documento.";
    if (!tipo) { $("doc-grupo").focus(); return; }
    if (sincroniza()) return;
    const visto = estado.resultado, docs = estado.docs, linhas = visto.registros.map(r => r.linha).filter(n => !docs.has(n));
    if (!(await confirma(`Marcar ${R.plural(linhas.length, "lançamento", "lançamentos")} como "${F.nomeDoc(tipo)}"? Confira antes se é assim em todos.`, "Marcar")) ||
      sincroniza() || estado.resultado !== visto || estado.docs !== docs) return;
    marcaDocs(linhas, tipo);
    docsAntes = docs;
    $("doc-grupo").value = "";
    $("texto-docs").textContent = `${R.plural(linhas.length, "lançamento marcado", "lançamentos marcados")} como "${F.nomeDoc(tipo)}".`;
    $("feito-docs").hidden = false;
    desenhaDocs();
    $("desfaz-docs").focus();
  });
  $("doc-grupo").addEventListener("change", () => { $("erro-grupo").textContent = ""; });
  $("desfaz-docs").addEventListener("click", () => {
    if (sincroniza() || !docsAntes) return;
    gravaDocs(docsAntes);
    docsAntes = null;
    $("feito-docs").hidden = true;
    desenhaDocs();
    $("doc-grupo").focus();
  });

  function dadosDoFechamento() {
    const { resultado: res, docs, contas, nomeEmpresa: empresa, arquivo, abas, aba, extrato, comparacao, txtBaixado } = estado;
    return { res, docs, contas, empresa, arquivo, aba: abas.length > 1 ? abas[aba].nome : "", dia: new Date().toLocaleDateString("pt-BR"),
      txt: txtBaixado && txtBaixado.conteudo === R.geraTxt(res).conteudo ? txtBaixado.nome : "", extrato: extrato && { arquivo: extrato.arquivo, cartoes: extrato.cartoes, comparacao } };
  }
  function desenhaResumo() {
    $("previa-resumo").replaceChildren(...F.resumo(dadosDoFechamento()).flatMap(([r, t]) => [el("dt", { textContent: r }), el("dd", { textContent: t })]));
  }
  $("baixar-falta").addEventListener("click", () => {
    if (sincroniza()) return;
    baixa(`${prefixo}-falta-documento-${semExtensao(estado.arquivo)}.csv`, F.faltaCsv(dadosDoFechamento()), "text/csv;charset=utf-8");
  });
  $("baixar-resumo").addEventListener("click", () => {
    if (sincroniza()) return;
    try {
      baixa(`${prefixo}-resumo-${semExtensao(estado.arquivo)}.xlsx`, F.planilha(dadosDoFechamento(), window.XLSX), "application/octet-stream");
    } catch (e) {
      recado("Não foi possível gerar o resumo. Baixe o relatório, no Resultado.", "erro");
    }
  });

  // ---------- Exemplo ----------

  let antesDoExemplo = null;
  $("ver-exemplo").addEventListener("click", () => {
    leituras++; // uma leitura em andamento não pode cair em cima do exemplo
    fechaNovoPlano();
    recado("");
    const { arquivo, abas, aba, cabecalho, mapa, mes } = estado;
    antesDoExemplo = { arquivo, abas, aba, cabecalho, mapa, mes, extrato: null };
    const x = window.Exemplo;
    Object.assign(estado, { exemplo: true, extrato: null, txtBaixado: null, arquivo: x.arquivo, abas: x.abas, aba: 0, cabecalho: 0, mapa: R.sugereColunas(x.abas[0].linhas, 0), mes: x.mes });
    desenhaPassos();
    confere(R.expande(x.contas), x.empresa);
  });
  function saiDoExemplo() {
    Object.assign(estado, antesDoExemplo, { exemplo: false });
    limpaResultado();
    desenhaPassos();
  }
  $("sair-exemplo").addEventListener("click", () => { saiDoExemplo(); $("ver-exemplo").focus(); });

  // ---------- Início ----------

  $("nome-produto").textContent = document.title;
  const soltaPlano = ligaArquivo($("arquivo-plano"), planoLido);
  const soltaPlanilha = ligaArquivo($("arquivo-planilha"), planilhaLida);
  ligaArquivo($("arquivo-corrigido"), planilhaCorrigida);
  ligaArquivo($("arquivo-copia"), importaCopia);
  const soltaExtrato = ligaArquivo($("arquivo-extrato"), extratoLido);

  // Arquivo solto fora do lugar abriria no navegador e apagaria a conferência da tela
  document.addEventListener("dragover", ev => ev.preventDefault());
  document.addEventListener("drop", ev => {
    ev.preventDefault();
    const arquivo = ev.dataTransfer && ev.dataTransfer.files[0];
    if (!(ev.target instanceof Element) || ev.target.closest("[inert]") || naoSalvo()) return;
    if (ev.target.closest("#passo-plano")) soltaPlano(arquivo);
    else if (ev.target.closest("#passo-extrato") && !estado.exemplo) soltaExtrato(arquivo);
    else if (ev.target.closest("#passo-planilha") && !$("arquivo-planilha").disabled) soltaPlanilha(arquivo);
  });

  carrega();
  if (!empresaAtiva() && estado.empresas.length) estado.ativa = estado.empresas[0].nome;
  desenhaPassos();
  // Apaga de vez o que passou do prazo; com dados danificados não mexe, para o aviso não sumir na próxima abertura
  if (!avisaDanificados() && (leSalvo(CHAVE_TRABALHOS) || leSalvo(CHAVE_DOCS))) alteraTrabalhos(() => {});

  // Atalhos da página inicial: abrem o exemplo já no passo certo
  const atalho = /^#exemplo(?:-(extrato|txt|documentos|resumo))?$/.exec(window.location.hash);
  if (atalho) {
    window.history.replaceState(null, "", window.location.pathname); // recarregar não prende a pessoa no exemplo
    $("ver-exemplo").click();
    const alvo = { extrato: "passo-extrato", txt: "passo-txt", documentos: "passo-fechar", resumo: "bloco-resumo" }[atalho[1]];
    if (atalho[1] === "extrato") $("extrato-exemplo").click();
    if (alvo) {
      const titulo = $(alvo).querySelector("h2, h3");
      titulo.tabIndex = -1;
      titulo.focus({ preventScroll: true });
      $(alvo).scrollIntoView({ block: "start" });
    }
  }
})();
