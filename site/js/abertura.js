// Abertura: um anel por sistema com o acerto da rodada base e o da rodada de melhorias.
import { resumo, SISTEMAS } from "./logica.js";
import { el, pct, CLASSE_SISTEMA, inteiro, movimentoReduzido } from "./util.js";
import { pintar } from "./realce.js";

/** Conta de zero até o valor quando o número entra na tela. */
function contar(no, valor) {
  if (movimentoReduzido()) { no.textContent = inteiro(valor); return; }
  const t0 = performance.now(), dur = 1400;
  const quadro = (agora) => {
    const f = Math.min(1, (agora - t0) / dur);
    no.textContent = inteiro(Math.round(valor * (1 - Math.pow(1 - f, 4))));
    if (f < 1) requestAnimationFrame(quadro);
  };
  requestAnimationFrame(quadro);
}

/** A fita da abertura digita consultas reais das execuções, uma depois da outra. */
function fita(execucoes) {
  const alvo = document.getElementById("fita-codigo"), rotulo = document.getElementById("fita-rotulo");
  if (!alvo) return;
  const consultas = [];
  for (const e of execucoes) for (const p of e.passos) {
    const q = p.tipo === "consulta" && p.argumentos && p.argumentos.consulta;
    if (q && q.length > 40 && q.length < 150 && !q.includes("\n")) consultas.push({ q, banco: p.ferramenta === "consultar_grafo" ? "Cypher" : "SQL" });
  }
  if (!consultas.length) { alvo.closest(".fita").hidden = true; return; }
  let i = Math.floor(consultas.length / 3), n = 0, espera = 0;
  const mostrar = () => { rotulo.textContent = consultas[i].banco; rotulo.dataset.banco = consultas[i].banco; };
  mostrar();
  if (movimentoReduzido()) { pintar(alvo, consultas[i].q); return; }
  setInterval(() => {
    if (document.hidden) return;
    const { q } = consultas[i];
    if (n < q.length) { n = Math.min(q.length, n + 2); pintar(alvo, q.slice(0, n)); }
    else if (++espera > 55) { espera = 0; n = 0; i = (i + 7) % consultas.length; mostrar(); pintar(alvo, ""); }
  }, 32);
}

const R = 54, C = 2 * Math.PI * R;
const DESCRICAO = {
  "agente único": "Um modelo, os dois esquemas e as cinco ferramentas.",
  roteamento: "Um roteador escolhe o banco; um especialista responde.",
  verificador: "O agente responde; um segundo olhar aprova ou devolve.",
};

function anel(fracaoBase, fracaoMelhorias) {
  const arco = (fracao, classe, raio) =>
    `<circle class="${classe}" cx="70" cy="70" r="${raio}" stroke-dasharray="${fracao * 2 * Math.PI * raio} ${2 * Math.PI * raio}" transform="rotate(-90 70 70)"/>`;
  return `<svg viewBox="0 0 140 140" aria-hidden="true">
    <circle class="trilho" cx="70" cy="70" r="${R}"/>
    ${arco(fracaoMelhorias, "arco melhorias", R)}
    <circle class="trilho fino" cx="70" cy="70" r="${R - 13}"/>
    ${arco(fracaoBase, "arco base", R - 13)}
  </svg>`;
}

export function montar(conteiner, { execucoes, mapa }) {
  const numeros = document.getElementById("numeros-abertura");
  if (numeros) {
    const itens = [[execucoes.length, "execuções gravadas"], [new Set(execucoes.map((e) => e.pergunta_id)).size, "perguntas"],
      [mapa.distritos ? mapa.distritos.length : 96, "distritos"], [mapa.borders ? mapa.borders.length : 235, "vizinhanças no grafo"],
      [mapa.distritos ? mapa.distritos.reduce((a, d) => a + (d.anuncios || 0), 0) : 44080, "anúncios"]];
    numeros.replaceChildren(...itens.map(([v, nome]) => {
      const dd = el("dd", {}, "0");
      contar(dd, v);
      return el("div", {}, dd, el("dt", {}, nome));
    }));
  }
  fita(execucoes);
  const base = resumo(execucoes, "base"), melhorias = resumo(execucoes, "melhorias");
  conteiner.replaceChildren(...SISTEMAS.map((s) =>
    el(`article.anel.${CLASSE_SISTEMA[s]}`, {},
      el("div.figura", { html: anel(base[s].acerto, melhorias[s].acerto) },
      ),
      el("div.numeros", {},
        el("h3", {}, s),
        el("p.grande", {}, el("span.de", {}, pct(base[s].acerto)), el("span.seta", { "aria-hidden": "true" }, "→"),
          el("strong", {}, pct(melhorias[s].acerto))),
        el("p.legenda-anel", {}, `acerto: base → melhorias · ${inteiro(melhorias[s].tokens)} tokens por pergunta`),
        el("p.descricao", {}, DESCRICAO[s]),
      ))));
  document.getElementById("nota-abertura").textContent =
    "Acerto pela revisão humana das 60 execuções de cada rodada. Anel de dentro: rodada base. Anel de fora: depois " +
    "das melhorias (regra do resultado vazio e exemplos de Cypher no prompt).";
}
