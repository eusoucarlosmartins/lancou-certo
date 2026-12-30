// Apoio dos testes de tela: abre as páginas em um navegador de verdade. Só dados inventados.
"use strict";
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
let chromium;
try { ({ chromium } = require("playwright")); } catch { throw new Error("Os testes de tela precisam do Playwright com Chromium. Sem ele, nada foi testado."); }

const RAIZ = path.join(__dirname, "..", "..");
const pagina = nome => pathToFileURL(path.join(RAIZ, nome)).href;
const CAB = ";Vencimento;;;Pago;;Fornecedor;;Histórico\n";
const arquivo = (name, conteudo) => ({ name, mimeType: "application/octet-stream", buffer: Buffer.from(conteudo) });
const PLANO = arquivo("plano.csv", "Código;Classificação;Nome;T\n1;1;ATIVO;T\n10;1.1;Banco A;\n11;1.2;Banco B;\n720;1.3;Luz;\n730;1.4;Tel;\n");
// Uma linha da planilha. A do lançamento 1 é a linha 2 do Excel, por causa do cabeçalho.
const linha = (i, { conta = 720, dia = "02", valor = `${i * 10},00`, historico = `Papel ${i}`, credito = 10, mais = "" } = {}) =>
  `${String(i).padStart(4, "0")};${dia}/09/2026;${conta};${credito};${valor};25;Fornecedor ${i};de;${historico}${mais}\n`;
const planilha = (nome, ...linhas) => arquivo(nome, CAB + linhas.join(""));
const varias = (n, f) => Array.from({ length: n }, (_, k) => f(k + 1));

let navegador;
before(async () => { navegador = await chromium.launch(); });
after(() => navegador && navegador.close());

function prepara(p, falhas) {
  p.setDefaultTimeout(8000);
  p.on("pageerror", e => falhas.push("erro na página: " + e.message));
  p.on("console", m => m.type() === "error" && falhas.push("erro no console: " + m.text()));
  p.on("request", r => { if (!/^(file|data|blob):/.test(r.url())) falhas.push("acessou a rede: " + r.url()); });
  return Object.assign(p, {
    texto: async s => (await p.innerText(s)).replace(/\s+/g, " ").trim(),
    async plano(nome = "Empresa Teste") {
      await p.setInputFiles("#arquivo-plano", PLANO);
      await p.fill("#nome-empresa", nome);
      await p.click("#novo-plano [type=submit]");
      await p.waitForSelector("#novo-plano", { state: "hidden" });
    },
    async abre(a) {
      await p.evaluate(() => { document.getElementById("planilha-lida").textContent = ""; });
      await p.setInputFiles("#arquivo-planilha", a);
      await p.waitForFunction(() => document.getElementById("planilha-lida").textContent && !document.getElementById("colunas").hidden);
    },
    async confere(a, mes = "2026-09") {
      if (a) await p.abre(a);
      if (mes) await p.selectOption("#mes", mes);
      await p.click("#colunas [type=submit]");
      await p.waitForSelector("#conferencia:not([hidden])");
    },
    async troca(a) { await p.setInputFiles("#arquivo-corrigido", a); await p.waitForTimeout(400); },
    async corrige(n, conta) {
      await p.getByRole("button", { name: `Corrigir linha ${n}`, exact: true }).first().click();
      await p.fill("#busca-conta", String(conta));
      await p.locator("#contas-achadas input").first().check();
      await p.click("#edicao-aplicar");
      await p.waitForTimeout(80);
    },
    async baixa(botao) { // responde sim se a página pedir confirmação
      const [d] = await Promise.all([p.waitForEvent("download"), (async () => {
        await p.click(botao);
        if (await p.isVisible("#dialogo")) await p.click("#dialogo-sim");
      })()]);
      const bytes = fs.readFileSync(await d.path());
      return { nome: d.suggestedFilename(), bytes, texto: bytes.toString("latin1") };
    },
    doc: (n, tipo) => p.selectOption(`[data-doc="${n}"] select`, tipo),
    docDe: n => p.locator(`[data-doc="${n}"] select`).inputValue(),
    cabeNaTela: () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    topo: s => p.locator(s).evaluate(e => e.getBoundingClientRect().top),
    salvo: () => p.evaluate(() => JSON.stringify(localStorage))
  });
}

// Um teste com navegador limpo. Falha também se a página der erro ou tentar usar a rede.
function tela(nome, opcoes, roda) {
  const { largura = 1280, altura = 860, tema = "light", antes, abre = "conferir.html" } = opcoes;
  test(nome, async () => {
    const falhas = [], c = await navegador.newContext({ viewport: { width: largura, height: altura }, colorScheme: tema });
    try {
      if (antes) await c.addInitScript(antes);
      const p = prepara(await c.newPage(), falhas);
      p.outraAba = async () => { const q = prepara(await c.newPage(), falhas); await q.goto(pagina("conferir.html")); return q; };
      await p.goto(pagina(abre));
      await roda(p);
      assert.deepEqual(falhas, []);
    } finally { await c.close(); }
  });
}

module.exports = { tela, assert, pagina, arquivo, planilha, linha, varias, PLANO, CAB };
