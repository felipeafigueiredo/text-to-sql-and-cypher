// Painel comparativo: a matriz de acerto (20 perguntas × 3 sistemas × 2 rodadas) e o gráfico de acerto × custo.
import { acerto, filtrar, matriz, resumo, SISTEMAS, RODADAS } from "./logica.js";
import { perguntas } from "./dados.js";
import { estado, mudar, assinar } from "./estado.js";
import { el, pct, inteiro, SIMBOLO, CLASSE_SISTEMA, NOME_BANCO, NOME_RODADA, mostrarDica, esconderDica } from "./util.js";

const d3 = globalThis.d3;
const BANCOS = ["sql", "cypher", "ambos", "nenhum"];

function filtros(categorias) {
  const chip = (rotulo, chave, valor, extra = null) =>
    el("button.chip", { type: "button", "data-chave": chave, "data-valor": valor ?? "", "aria-pressed": "false",
      onclick: () => mudar({ [chave]: estado[chave] === valor ? null : valor }) }, extra, rotulo);
  return el("div.filtros", { role: "group", "aria-label": "Filtros do painel" },
    el("span.rotulo-filtro", {}, "Banco"),
    ...BANCOS.map((b) => chip(NOME_BANCO[b], "banco", b, el(`span.forma.${b}`, { "aria-hidden": "true" }))),
    el("span.rotulo-filtro", {}, "Tipo"),
    ...categorias.map((c) => chip(c, "categoria", c)));
}

function meia(e, rodada) {
  const a = acerto(e);
  return el(`span.meia.${a}`, { "data-rodada": rodada }, el("span", { "aria-hidden": "true" }, SIMBOLO[a]));
}

function tabela(execucoes) {
  const m = matriz(execucoes);
  const linhas = perguntas(execucoes).map((p) => {
    const celulas = SISTEMAS.map((s) => {
      const c = m.get(p.id).get(s);
      const descricao = `${p.id}, ${s}: base ${acerto(c.base)}, melhorias ${acerto(c.melhorias)}. Abrir o replay.`;
      return el("td", {}, el(`button.celula.${CLASSE_SISTEMA[s]}`, {
        type: "button", "data-pergunta": p.id, "data-sistema": s, "aria-label": descricao,
        onclick: () => {
          mudar({ pergunta: p.id, sistema: s, t: 0, tocando: false });
          document.getElementById("replay").scrollIntoView({ behavior: "smooth", block: "start" });
          setTimeout(() => mudar({ tocando: true }), 600);
        },
        onmousemove: (ev) => mostrarDica(ev,
          `<strong>${p.id} · ${s}</strong><br>base: ${acerto(c.base)} · melhorias: ${acerto(c.melhorias)}<br>` +
          `<span class="fraco">${inteiro(c.base.tokens_total)} → ${inteiro(c.melhorias.tokens_total)} tokens</span>`),
        onmouseleave: esconderDica,
      }, meia(c.base, "base"), meia(c.melhorias, "melhorias")));
    });
    return el("tr", { "data-pergunta": p.id, "data-banco": p.banco, "data-categoria": p.categoria },
      el("th.id-pergunta", { scope: "row" },
        el(`span.forma.${p.banco}`, { title: NOME_BANCO[p.banco], "aria-label": NOME_BANCO[p.banco] }), p.id),
      el("td.texto-pergunta", { title: p.texto }, p.texto),
      ...celulas);
  });
  return el("div.cartao.matriz", { "data-gestalt": "similaridade" },
    el("table", {},
      el("thead", {}, el("tr", {},
        el("th", { scope: "col", colspan: "2" }, "Pergunta"),
        ...SISTEMAS.map((s) => el(`th.col-sistema.${CLASSE_SISTEMA[s]}`, { scope: "col" }, el("span.ponto"), s)))),
      el("tbody", {}, linhas)),
    el("p.legenda-matriz", {},
      el("span.meia.certa", {}, SIMBOLO.certa), " certa ",
      el("span.meia.parcial", {}, SIMBOLO.parcial), " parcial ",
      el("span.meia.errada", {}, SIMBOLO.errada), " errada · esquerda: base · direita: melhorias"));
}

function grafico(conteiner, execucoes) {
  const W = 420, H = 300, m = { t: 18, r: 18, b: 42, l: 46 };
  const dadosPorRodada = Object.fromEntries(RODADAS.map((r) => [r, resumo(execucoes, r)]));
  const pontos = SISTEMAS.flatMap((s) => RODADAS.map((r) => ({ s, r, ...dadosPorRodada[r][s] }))).filter((p) => p.n);
  const x = d3.scaleLinear().domain([0, Math.max(16000, d3.max(pontos, (p) => p.tokens) * 1.12 || 1)]).range([m.l, W - m.r]);
  const y = d3.scaleLinear().domain([0, 1]).range([H - m.b, m.t]);
  const svg = d3.create("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("role", "img")
    .attr("aria-label", "Acerto por tokens médios por pergunta, por sistema, nas duas rodadas");
  svg.append("g").attr("class", "eixo").attr("transform", `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).ticks(4).tickFormat((v) => `${v / 1000}k`).tickSizeOuter(0));
  svg.append("g").attr("class", "eixo").attr("transform", `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(5).tickFormat((v) => `${v * 100}%`).tickSize(-(W - m.l - m.r)).tickSizeOuter(0));
  svg.append("text").attr("class", "titulo-eixo").attr("x", W - m.r).attr("y", H - 8).attr("text-anchor", "end")
    .text("tokens por pergunta (média)");
  svg.append("text").attr("class", "titulo-eixo").attr("x", m.l).attr("y", 10).text("acerto");
  for (const s of SISTEMAS) {
    const [a, b] = RODADAS.map((r) => pontos.find((p) => p.s === s && p.r === r));
    if (!a || !b) continue;
    const g = svg.append("g").attr("class", `serie ${CLASSE_SISTEMA[s]}`);
    g.append("line").attr("x1", x(a.tokens)).attr("y1", y(a.acerto)).attr("x2", x(b.tokens)).attr("y2", y(b.acerto));
    g.append("circle").attr("class", "vazio").attr("cx", x(a.tokens)).attr("cy", y(a.acerto)).attr("r", 6);
    g.append("circle").attr("cx", x(b.tokens)).attr("cy", y(b.acerto)).attr("r", 7);
    for (const p of [a, b]) {
      g.append("circle").attr("class", "alvo").attr("cx", x(p.tokens)).attr("cy", y(p.acerto)).attr("r", 14)
        .on("mousemove", (ev) => mostrarDica(ev, `<strong>${s}</strong> · ${NOME_RODADA[p.r]}<br>` +
          `${p.certas} de ${p.n} certas (${pct(p.acerto)})<br>${inteiro(p.tokens)} tokens por pergunta`))
        .on("mouseleave", esconderDica);
    }
  }
  const legenda = el("ul.legenda-custo", {}, SISTEMAS.map((s) => {
    const [a, b] = RODADAS.map((r) => pontos.find((p) => p.s === s && p.r === r));
    return a && b ? el(`li.${CLASSE_SISTEMA[s]}`, {}, el("span.ponto"), el("span.nome", {}, s),
      el("span.valores", {}, `${pct(a.acerto)} → ${pct(b.acerto)} · ${inteiro(a.tokens)} → ${inteiro(b.tokens)} tokens`)) : null;
  }));
  conteiner.replaceChildren(svg.node(), legenda);
}

export function montar(conteiner, { execucoes }) {
  const categorias = [...new Set(perguntas(execucoes).map((p) => p.categoria))];
  const areaGrafico = el("div.area-grafico");
  const contagem = el("p.contagem-filtro", { "aria-live": "polite" });
  const lateral = el("div.cartao.custo", { "data-gestalt": "conexao" },
    el("h3", {}, "Acerto × custo"),
    el("p.fraco", {}, "Círculo vazio: rodada base. Círculo cheio: depois das melhorias. A linha liga os dois."),
    areaGrafico, contagem);
  conteiner.replaceChildren(filtros(categorias), tabela(execucoes), lateral);

  function atualizar() {
    const filtradas = filtrar(execucoes, estado);
    const ids = new Set(filtradas.map((e) => e.pergunta_id));
    for (const tr of conteiner.querySelectorAll("tbody tr")) {
      tr.classList.toggle("fora", !ids.has(tr.dataset.pergunta));
      tr.classList.toggle("atual", tr.dataset.pergunta === estado.pergunta);
    }
    for (const b of conteiner.querySelectorAll(".celula")) {
      b.classList.toggle("selecionada", b.dataset.pergunta === estado.pergunta && b.dataset.sistema === estado.sistema);
    }
    for (const c of conteiner.querySelectorAll(".chip")) {
      c.setAttribute("aria-pressed", String(estado[c.dataset.chave] === c.dataset.valor));
    }
    conteiner.querySelector(".matriz").dataset.rodada = estado.rodada;
    grafico(areaGrafico, filtradas);
    contagem.textContent = ids.size === 20 ? "As 20 perguntas."
      : `${ids.size} ${ids.size === 1 ? "pergunta" : "perguntas"} no filtro: o gráfico considera só elas.`;
  }
  assinar((_, mudou) => {
    if (mudou.some((k) => ["banco", "categoria", "pergunta", "sistema", "rodada"].includes(k))) atualizar();
  });
  atualizar();
}
