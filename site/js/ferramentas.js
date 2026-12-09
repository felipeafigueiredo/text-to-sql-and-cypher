// Do erro medido à ferramenta: cada padrão de erro, as execuções em que aparece e a ferramenta MCP proposta.
import { acerto } from "./logica.js";
import { mudar } from "./estado.js";
import { el, CLASSE_SISTEMA, SIMBOLO } from "./util.js";

const PADROES = [
  { erro: "A vizinhança entre bairros", perguntas: ["P09", "P10", "P13", "P14"],
    porque: "O modelo erra a direção e o uso da relação BORDERS ao escrever Cypher, ou desiste no primeiro resultado vazio.",
    ferramenta: "vizinhos_bairro(nome)", tipo: "nova",
    faz: "Devolve os distritos vizinhos, com ou sem acento no nome. O modelo não escreve Cypher para o caso mais comum." },
  { erro: "Perguntas que precisam dos dois bancos", perguntas: ["P15", "P16", "P17"],
    porque: "Os vizinhos vêm do grafo e os números do SQL. O modelo perde a lista no caminho ou calcula sobre o conjunto errado.",
    ferramenta: "estatisticas_bairros(nomes)", tipo: "nova",
    faz: "Recebe a lista de distritos e devolve anúncios, preço mediano, nota média e o agregado do conjunto: a conta é feita no servidor." },
  { erro: "Contadores que não medem o que a pergunta pede", perguntas: ["P18"],
    porque: "A Seazone tem 3.435 anúncios no Airbnb inteiro e 209 em São Paulo. A resposta certa traz os dois; o modelo traz um.",
    ferramenta: "buscar_entidade", tipo: "ajuste",
    faz: "Para anfitriões, a resposta passa a trazer um campo de atenção que nomeia os dois contadores e diz qual responde a quê." },
];

export function montar(conteiner, { execucoes }) {
  const abrir = (e) => {
    mudar({ rodada: e.rodada, pergunta: e.pergunta_id, sistema: e.sistema, t: 0, tocando: false });
    document.getElementById("replay").scrollIntoView({ behavior: "smooth" });
    setTimeout(() => mudar({ tocando: true }), 600);
  };
  conteiner.replaceChildren(el("div.padroes", {}, PADROES.map((p) => {
    const doPadrao = execucoes.filter((e) => p.perguntas.includes(e.pergunta_id));
    const erradas = doPadrao.filter((e) => acerto(e) !== "certa");
    return el("article.cartao.padrao", {},
      el("div.lado-erro", {},
        el("p.rotulo-passo", {}, "Erro medido"), el("h3", {}, p.erro), el("p", {}, p.porque),
        el("p.contagem", {}, el("strong", {}, `${erradas.length} de ${doPadrao.length}`),
          ` execuções sem acerto (${p.perguntas.join(", ")}, 3 sistemas, 2 rodadas)`),
        el("div.fichas", { "aria-label": "Execuções sem acerto; abrir o replay" }, erradas.map((e) =>
          el(`button.ficha.${CLASSE_SISTEMA[e.sistema]}.${acerto(e)}`, { type: "button", onclick: () => abrir(e),
            title: `${e.pergunta_id} · ${e.sistema} · rodada ${e.rodada}: ${acerto(e)}. Abrir o replay.` },
            SIMBOLO[acerto(e)], ` ${e.pergunta_id}`)))),
      el("div.seta-padrao", { "aria-hidden": "true" }, "→"),
      el("div.lado-ferramenta", {},
        el("p.rotulo-passo", {}, p.tipo === "nova" ? "Ferramenta nova" : "Ajuste em ferramenta existente"),
        el("h3", {}, el("code", {}, p.ferramenta)), el("p", {}, p.faz),
        el("p.hipotese", {}, "Hipótese ainda não medida")));
  })));
}
