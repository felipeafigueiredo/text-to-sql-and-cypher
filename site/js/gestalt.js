// Lente Gestalt: anota na própria página onde cada princípio foi usado.
import { el } from "./util.js";

const PRINCIPIOS = [
  ["fechamento", "Fechamento", "Os anéis de acerto são arcos abertos: o olho completa o círculo e lê a parte que falta como erro.", "#aneis"],
  ["similaridade", "Similaridade", "Cada sistema tem uma cor só, na página inteira; cada banco tem uma forma (círculo, losango, quadrado).", "#conteudo-painel .matriz"],
  ["conexao", "Conexão", "Uma linha liga a rodada base à de melhorias de cada sistema: os dois pontos são lidos como um só percurso.", "#conteudo-painel .custo"],
  ["regiao", "Região comum", "Pergunta e gabarito dividem um fundo; cada raia e cada cartão delimita o que pertence a ele.", "#conteudo-replay .enunciado"],
  ["continuidade", "Continuidade", "A barra de tempo e as trilhas das raias correm na mesma direção e na mesma escala: o olho segue a linha.", "#conteudo-replay .controles"],
  ["proximidade", "Proximidade", "Os passos de um sistema ficam colados; o espaço entre as raias é maior que o espaço dentro delas.", "#conteudo-replay .raias"],
  ["figura-fundo", "Figura e fundo", "Os distritos citados ganham contraste e o resto do mapa recua. O passo ativo de cada raia faz o mesmo.", "#mapa .area-mapa"],
  ["destino", "Destino comum", "O que se move junto é lido junto: a cabeça de leitura avança igual nas três raias, e as barras do placar crescem juntas.", "#conteudo-juiz .placar"],
];

export function montar(painel) {
  const botao = document.getElementById("botao-lente");
  let marcas = [];

  function ligar() {
    marcas = PRINCIPIOS.map(([, nome, texto, seletor], i) => {
      const alvo = document.querySelector(seletor);
      if (!alvo) return null;
      alvo.classList.add("alvo-gestalt");
      const marca = el("button.marca-gestalt", { type: "button", "aria-label": `${i + 1}. ${nome}: ${texto}`,
        onclick: () => focar(i) }, String(i + 1));
      alvo.append(marca);
      return { alvo, marca };
    });
    painel.replaceChildren(
      el("header", {}, el("h2", {}, "Princípios de Gestalt"),
        el("button.icone", { type: "button", "aria-label": "Fechar a lente", onclick: desligar }, "✕")),
      el("ol", {}, PRINCIPIOS.map(([, nome, texto], i) =>
        el("li", {}, el("button", { type: "button", "data-i": i, onclick: () => focar(i) },
          el("span.numero", {}, String(i + 1)), el("span", {}, el("strong", {}, nome), el("br"), texto))))));
    painel.hidden = false;
    document.body.classList.add("lente");
    botao.setAttribute("aria-pressed", "true");
  }

  function desligar() {
    for (const m of marcas) { m?.marca.remove(); m?.alvo.classList.remove("alvo-gestalt", "foco-gestalt"); }
    marcas = [];
    painel.hidden = true;
    document.body.classList.remove("lente");
    botao.setAttribute("aria-pressed", "false");
  }

  function focar(i) {
    for (const [j, m] of marcas.entries()) m?.alvo.classList.toggle("foco-gestalt", j === i);
    for (const b of painel.querySelectorAll("li button")) b.classList.toggle("atual", Number(b.dataset.i) === i);
    marcas[i]?.alvo.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  botao.addEventListener("click", () => (document.body.classList.contains("lente") ? desligar() : ligar()));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && document.body.classList.contains("lente")) desligar(); });
}
