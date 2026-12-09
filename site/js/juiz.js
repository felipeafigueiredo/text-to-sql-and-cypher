// Seja o juiz: o visitante julga uma resposta antes de ver o veredito do juiz (LLM) e o da revisão humana.
import { concordancia, vereditoComoAcerto } from "./logica.js";
import { mudar } from "./estado.js";
import { el, SIMBOLO, CLASSE_SISTEMA, NOME_RODADA } from "./util.js";

const CHAVE = "t2sc-palpites";
const OPCOES = [["certa", "Certa"], ["parcial", "Parcial"], ["errada", "Errada"]];

function guardados() {
  try { return JSON.parse(localStorage.getItem(CHAVE)) ?? []; } catch { return []; }
}
function guardar(palpites) {
  try { localStorage.setItem(CHAVE, JSON.stringify(palpites)); } catch { /* sem armazenamento: vale só nesta visita */ }
}

export function montar(conteiner, { execucoes }) {
  // fora do escopo não tem o que julgar; o resto entra no sorteio, com mais peso para onde juiz e humano divergem
  const candidatas = execucoes.filter((e) => e.banco !== "nenhum");
  const divergentes = candidatas.filter((e) => e.juiz.veredito !== e.humano.veredito);
  let palpites = guardados(), atual = null, vistos = new Set(palpites.map((p) => p.id));

  const placar = el("div.placar", { "aria-live": "polite", "data-gestalt": "destino" });
  const cartao = el("div.cartao.jogo");
  conteiner.replaceChildren(el("div.grade-juiz", {}, cartao, placar));

  function sortear() {
    const livres = (xs) => xs.filter((e) => !vistos.has(`${e.rodada}/${e.execucao}`));
    const fonte = palpites.length % 3 === 2 && livres(divergentes).length ? livres(divergentes)
      : livres(candidatas).length ? livres(candidatas) : candidatas;
    atual = fonte[Math.floor(Math.random() * fonte.length)];
    desenhar(null);
  }

  function barra(rotulo, c) {
    const f = c.n ? c.iguais / c.n : 0;
    return el("div.linha-placar", {}, el("span", {}, rotulo),
      el("span.trilho-placar", {}, el("i", { style: `width:${f * 100}%` })),
      el("strong", {}, c.n ? `${c.iguais} de ${c.n}` : "—"));
  }

  function desenharPlacar() {
    const c = concordancia(palpites);
    placar.replaceChildren(
      el("h3", {}, "Sua concordância"),
      barra("com o juiz (LLM)", c.juiz), barra("com a revisão humana", c.humano),
      el("p.fraco", {}, "No projeto, juiz e revisão humana concordaram sobre o acerto em 98% das execuções da rodada base e em 100% da rodada de melhorias."),
      palpites.length ? el("button.link", { type: "button", onclick: () => { palpites = []; vistos = new Set(); guardar(palpites); desenharPlacar(); } }, "Zerar o placar") : null);
  }

  function revelacao(palpite) {
    const linha = (quem, v, texto) => {
      const a = vereditoComoAcerto(v);
      return el(`div.selo.${a}${a === palpite ? ".igual" : ""}`, {}, el("span.quem", {}, quem),
        el("strong", {}, `${SIMBOLO[a]} ${v}`, a === palpite ? el("em", {}, " · igual a você") : null),
        texto ? el("p", {}, texto) : null);
    };
    return el("div.revelacao", {},
      linha("Juiz (LLM)", atual.juiz.veredito, atual.juiz.justificativa),
      linha("Revisão humana", atual.humano.veredito, atual.humano.observacao),
      el("p.origem", {}, el(`span.ponto.${CLASSE_SISTEMA[atual.sistema]}`), `Resposta do ${atual.sistema} · ${NOME_RODADA[atual.rodada].toLowerCase()}`),
      el("div.acoes", {},
        el("button.primario", { type: "button", onclick: sortear }, "Próxima resposta"),
        el("button", { type: "button", onclick: () => {
          mudar({ rodada: atual.rodada, pergunta: atual.pergunta_id, sistema: atual.sistema, t: 0, tocando: false });
          document.getElementById("replay").scrollIntoView({ behavior: "smooth" });
          setTimeout(() => mudar({ tocando: true }), 600);
        } }, "Ver como ele chegou nisso")));
  }

  function desenhar(palpite) {
    cartao.replaceChildren(
      el("p.rotulo-passo", {}, `${atual.pergunta_id} · pergunta`), el("p.pergunta", {}, atual.pergunta),
      el("p.rotulo-passo", {}, "Gabarito (calculado direto nos bancos)"), el("p.gabarito-jogo", {}, atual.gabarito),
      el("p.rotulo-passo", {}, "Resposta de um dos sistemas"), el("blockquote", {}, atual.resposta),
      palpite
        ? revelacao(palpite)
        : el("div.opcoes", { role: "group", "aria-label": "Seu veredito" },
            OPCOES.map(([valor, nome]) => el(`button.opcao.${valor}`, { type: "button", onclick: () => escolher(valor) },
              el("span", { "aria-hidden": "true" }, SIMBOLO[valor]), ` ${nome}`))));
  }

  function escolher(palpite) {
    const id = `${atual.rodada}/${atual.execucao}`;
    vistos.add(id);
    palpites = [...palpites, { id, palpite, juiz: vereditoComoAcerto(atual.juiz.veredito), humano: vereditoComoAcerto(atual.humano.veredito) }];
    guardar(palpites);
    desenhar(palpite);
    desenharPlacar();
  }

  desenharPlacar();
  sortear();
}
