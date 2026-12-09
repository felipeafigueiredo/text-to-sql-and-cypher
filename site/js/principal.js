// Liga tudo: carrega os dados e monta cada seção no seu contêiner. Uma seção que falha não derruba as outras.
import { carregar } from "./dados.js";
import { el, inteiro } from "./util.js";
import * as abertura from "./abertura.js";
import * as painel from "./painel.js";
import * as replay from "./replay.js";
import * as mapa from "./mapa.js";
import * as juiz from "./juiz.js";
import * as ferramentas from "./ferramentas.js";
import * as gestalt from "./gestalt.js";
import * as tema from "./tema.js";
import * as ceu from "./ceu.js";

tema.montar(document.getElementById("botao-tema"));

/** As seções aparecem quando entram na tela (uma vez). */
function revelar() {
  const alvos = document.querySelectorAll("main > section:not(.abertura) > *, .anel");
  if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const obs = new IntersectionObserver((entradas) => {
    for (const e of entradas) if (e.isIntersecting) { e.target.classList.add("visivel"); obs.unobserve(e.target); }
  }, { rootMargin: "0px 0px -8% 0px" });
  alvos.forEach((a, i) => { a.classList.add("revelar"); a.style.setProperty("--atraso", `${(i % 3) * 70}ms`); obs.observe(a); });
}

const secoes = [
  ["aneis", abertura], ["conteudo-painel", painel], ["conteudo-replay", replay], ["mapa", mapa],
  ["conteudo-juiz", juiz], ["conteudo-ferramentas", ferramentas],
];

function aviso(conteiner, mensagem) {
  conteiner.replaceChildren(el("p.erro-secao", { role: "alert" }, mensagem));
}

function custo(c) {
  if (!c) return;
  const tokens = Object.values(c.modelos).reduce((a, m) => a + m.entrada + m.saida + m.cache_leitura + m.cache_5m + m.cache_1h, 0);
  document.getElementById("custo-dev").textContent =
    `Desenvolvimento desta página com o Claude Code: ${inteiro(c.chamadas_ao_modelo)} chamadas ao modelo, ` +
    `${inteiro(c.chamadas_de_ferramenta)} chamadas de ferramenta, ${inteiro(c.subagentes)} subagentes e ` +
    `${inteiro(tokens)} tokens (com cache). Pela API, a preço de tabela, custaria cerca de US$ ${c.custo_usd.toFixed(2)}.`;
}

try {
  const dados = await carregar();
  for (const [id, modulo] of secoes) {
    const conteiner = document.getElementById(id);
    try {
      if (id === "mapa" && dados.mapa.erro) throw new Error(dados.mapa.erro);
      modulo.montar(conteiner, dados);
    } catch (e) {
      console.error(e);
      aviso(conteiner, `Esta parte não pôde ser desenhada: ${e.message}`);
    }
  }
  gestalt.montar(document.getElementById("painel-lente"));
  try { if (!dados.mapa.erro) ceu.montar(document.getElementById("ceu"), dados.mapa); } catch (e) { console.error(e); }
  revelar();
  custo(dados.custo);
} catch (e) {
  console.error(e);
  for (const [id] of secoes) aviso(document.getElementById(id), e.message);
}
