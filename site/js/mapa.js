// Mapa ⇄ grafo: os 96 distritos como polígonos (PostgreSQL: atributos por distrito) ou como nós ligados pelas
// vizinhanças BORDERS (Neo4j). Durante o replay, acende os distritos citados nas consultas e nos resultados.
import { estado, mudar, assinar } from "./estado.js";
import { SISTEMAS } from "./logica.js";
import { el, inteiro, decimal, movimentoReduzido, mostrarDica, esconderDica, CLASSE_SISTEMA } from "./util.js";

const d3 = globalThis.d3;
const W = 400, H = 580, MARGEM = 14;
const METRICAS = {
  preco_mediano: { nome: "Preço mediano", fmt: (v) => `R$ ${inteiro(v)}` },
  anuncios: { nome: "Anúncios", fmt: (v) => inteiro(v) },
  nota_media: { nome: "Nota média", fmt: (v) => decimal(v) },
};
const N_CLASSES = 5;

/** Projeção plana simples: a cidade é pequena o bastante para longitude × cos(latitude) bastar. */
function projecao(distritos) {
  const pts = distritos.flatMap((d) => d.poligonos.flat());
  const lat0 = d3.mean(pts, (p) => p[1]) * Math.PI / 180;
  const bruto = ([lon, lat]) => [lon * Math.cos(lat0), -lat];
  const xs = d3.extent(pts, (p) => bruto(p)[0]), ys = d3.extent(pts, (p) => bruto(p)[1]);
  const k = Math.min((W - 2 * MARGEM) / (xs[1] - xs[0]), (H - 2 * MARGEM) / (ys[1] - ys[0]));
  const dx = (W - k * (xs[1] - xs[0])) / 2, dy = (H - k * (ys[1] - ys[0])) / 2;
  return (p) => { const [x, y] = bruto(p); return [dx + (x - xs[0]) * k, dy + (y - ys[0]) * k]; };
}

const caminho = (pts) => `M${pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("L")}Z`;

/** Para cada vértice do anel, o ponto correspondente num círculo: mesma ordem e mesmo sentido, para o polígono
 *  virar nó sem se cruzar. */
function emCirculo(anel, centro, raio) {
  let area = 0;
  const comp = [0];
  for (let i = 0; i < anel.length; i++) {
    const a = anel[i], b = anel[(i + 1) % anel.length];
    area += a[0] * b[1] - b[0] * a[1];
    comp.push(comp[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const sentido = area >= 0 ? 1 : -1, totalComp = comp[anel.length] || 1;
  const cg = [d3.mean(anel, (p) => p[0]), d3.mean(anel, (p) => p[1])];
  const t0 = Math.atan2(anel[0][1] - cg[1], anel[0][0] - cg[0]);
  return anel.map((_, i) => {
    const ang = t0 + sentido * 2 * Math.PI * (comp[i] / totalComp);
    return [centro[0] + raio * Math.cos(ang), centro[1] + raio * Math.sin(ang)];
  });
}

export function montar(conteiner, { mapa }) {
  const proj = projecao(mapa.distritos);
  const raio = d3.scaleSqrt().domain([0, d3.max(mapa.distritos, (d) => d.anuncios)]).range([3.5, 15]);
  const nos = mapa.distritos.map((d) => {
    const aneis = d.poligonos.map((p) => p.slice(0, -1).map(proj));
    const c = proj(d.centroide);
    return { ...d, anel: aneis[0], extras: aneis.slice(1), c, x: c[0], y: c[1], r: raio(d.anuncios), vizinhos: [] };
  });
  const porNome = new Map(nos.map((n) => [n.nome, n]));
  const arestas = mapa.borders.map(([a, b]) => ({ a: porNome.get(a), b: porNome.get(b) }));
  for (const { a, b } of arestas) { a.vizinhos.push(b.nome); b.vizinhos.push(a.nome); }

  // posições do grafo: perto do centroide, sem sobreposição
  const sim = d3.forceSimulation(nos)
    .force("x", d3.forceX((n) => n.c[0]).strength(0.25)).force("y", d3.forceY((n) => n.c[1]).strength(0.25))
    .force("colisao", d3.forceCollide((n) => n.r + 2.5)).stop();
  for (let i = 0; i < 260; i++) sim.tick();
  for (const n of nos) { n.g = [n.x, n.y]; n.circulo = emCirculo(n.anel, n.g, n.r); }

  const svg = d3.create("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("role", "img")
    .attr("aria-label", "Distritos de São Paulo. Os distritos citados no replay ficam destacados.");
  const gArestas = svg.append("g").attr("class", "arestas");
  const gExtras = svg.append("g").attr("class", "extras");
  const gDistritos = svg.append("g").attr("class", "distritos");
  const gPontos = svg.append("g").attr("class", "pontos-sistema");
  const gRotulos = svg.append("g").attr("class", "rotulos");

  const linhas = gArestas.selectAll("line").data(arestas).join("line");
  const extras = gExtras.selectAll("path").data(nos.flatMap((n) => n.extras.map((e) => ({ n, e })))).join("path")
    .attr("d", (d) => caminho(d.e));
  const formas = gDistritos.selectAll("path").data(nos).join("path")
    .attr("tabindex", -1)
    .on("mousemove", (ev, n) => {
      mostrarDica(ev, `<strong>${n.nome}</strong><br>${inteiro(n.anuncios)} anúncios · ` +
        `${n.preco_mediano == null ? "sem preço" : `R$ ${inteiro(n.preco_mediano)} (mediana)`}` +
        `${n.nota_media == null ? "" : ` · nota ${decimal(n.nota_media)}`}<br>` +
        `<span class="fraco">${n.vizinhos.length} vizinhos (BORDERS): ${n.vizinhos.join(", ")}</span>`);
      linhas.classed("vizinha", (a) => a.a === n || a.b === n);
      formas.classed("vizinho", (m) => n.vizinhos.includes(m.nome));
    })
    .on("mouseleave", () => { esconderDica(); linhas.classed("vizinha", false); formas.classed("vizinho", false); });

  let k = 0;                                      // 0 = mapa, 1 = grafo
  function desenhar() {
    formas.attr("d", (n) => caminho(n.anel.map((p, i) => [p[0] + (n.circulo[i][0] - p[0]) * k, p[1] + (n.circulo[i][1] - p[1]) * k])));
    const pos = (n) => [n.c[0] + (n.g[0] - n.c[0]) * k, n.c[1] + (n.g[1] - n.c[1]) * k];
    linhas.each(function (a) {
      const p = pos(a.a), q = pos(a.b);
      this.setAttribute("x1", p[0]); this.setAttribute("y1", p[1]); this.setAttribute("x2", q[0]); this.setAttribute("y2", q[1]);
    });
    extras.attr("opacity", 1 - k);
    svg.attr("data-k", k > 0.5 ? "grafo" : "mapa");
    for (const n of nos) n.pos = pos(n);
    marcar();
  }

  let animacao = null;
  function irPara(alvo) {
    cancelAnimationFrame(animacao);
    if (movimentoReduzido()) { k = alvo; return desenhar(); }
    const de = k, inicio = performance.now(), ms = 900;
    const passo = (agora) => {
      const u = Math.min((agora - inicio) / ms, 1);
      k = de + (alvo - de) * d3.easeCubicInOut(u);
      desenhar();
      if (u < 1) animacao = requestAnimationFrame(passo);
    };
    animacao = requestAnimationFrame(passo);
  }

  const legenda = el("div.legenda-mapa");
  function colorir() {
    const m = estado.metrica, valores = nos.map((n) => n[m]).filter((v) => v != null);
    const estilo = getComputedStyle(document.documentElement);
    const rampa = d3.interpolateRgb(estilo.getPropertyValue("--mapa-baixo").trim(), estilo.getPropertyValue("--mapa-alto").trim());
    const cores = d3.range(N_CLASSES).map((i) => rampa(i / (N_CLASSES - 1)));
    const escala = d3.scaleQuantile().domain(valores).range(cores);
    formas.attr("fill", (n) => (n[m] == null ? "var(--mapa-vazio)" : escala(n[m])));
    extras.attr("fill", (d) => (d.n[m] == null ? "var(--mapa-vazio)" : escala(d.n[m])));
    const cortes = [d3.min(valores), ...escala.quantiles(), d3.max(valores)];
    legenda.replaceChildren(el("span.fraco", {}, METRICAS[m].nome),
      el("div.faixas", {}, cores.map((c, i) => el("span", { style: `background:${c}`,
        title: `${METRICAS[m].fmt(cortes[i])} a ${METRICAS[m].fmt(cortes[i + 1])}` }))),
      el("div.limites", {}, el("span", {}, METRICAS[m].fmt(cortes[0])), el("span", {}, METRICAS[m].fmt(cortes[N_CLASSES]))));
  }

  // janela do mapa: inteira, ou em volta dos distritos citados (com os vizinhos deles, para o contexto)
  let janela = [0, 0, W, H], animJanela = null;
  function enquadrar(lit) {
    let alvo = [0, 0, W, H];
    if (lit.length) {
      const em = new Set(lit.flatMap((n) => [n.nome, ...n.vizinhos]));
      const pts = nos.filter((n) => em.has(n.nome)).flatMap((n) => [[n.pos[0] - n.r, n.pos[1] - n.r], [n.pos[0] + n.r, n.pos[1] + n.r]]);
      const [x0, x1] = d3.extent(pts, (p) => p[0]), [y0, y1] = d3.extent(pts, (p) => p[1]);
      const h = Math.min(Math.max((y1 - y0) * 1.25, ((x1 - x0) * 1.25 * H) / W, H * 0.3), H), w = (h * W) / H;
      alvo = [Math.min(Math.max((x0 + x1) / 2 - w / 2, 0), W - w), Math.min(Math.max((y0 + y1) / 2 - h / 2, 0), H - h), w, h];
    }
    const z = alvo[2] / W;
    if (alvo.some((v, i) => Math.abs(v - janela[i]) > 0.5)) {
      cancelAnimationFrame(animJanela);
      const de = janela.slice(), inicio = performance.now();
      const passo = (agora) => {
        const u = movimentoReduzido() ? 1 : Math.min((agora - inicio) / 700, 1), e = d3.easeCubicInOut(u);
        janela = de.map((v, i) => v + (alvo[i] - v) * e);
        svg.attr("viewBox", janela.map((v) => v.toFixed(1)).join(" "));
        if (u < 1) animJanela = requestAnimationFrame(passo);
      };
      animJanela = requestAnimationFrame(passo);
    }
    return z;
  }

  const estadoAcesos = el("p.estado-mapa", { "aria-live": "polite" });
  function marcar() {
    const acesos = estado.acesos;
    svg.classed("com-acesos", acesos.size > 0);
    formas.classed("aceso", (n) => acesos.has(n.nome));
    extras.classed("aceso", (d) => acesos.has(d.n.nome));
    linhas.classed("acesa", (a) => acesos.has(a.a.nome) && acesos.has(a.b.nome));
    const lit = nos.filter((n) => acesos.has(n.nome));
    const z = enquadrar(lit);                      // aproxima o mapa dos distritos citados
    gPontos.selectAll("g").data(lit, (n) => n.nome).join("g")
      .attr("transform", (n) => `translate(${n.pos[0]},${n.pos[1]})`)
      .each(function (n) {
        const quem = SISTEMAS.filter((s) => acesos.get(n.nome).has(s));
        d3.select(this).selectAll("circle").data(quem, (s) => s).join("circle")
          .attr("class", (s) => CLASSE_SISTEMA[s]).attr("r", 3.4 * z).attr("stroke-width", 1.2 * z)
          .attr("cx", (_, i) => (i - (quem.length - 1) / 2) * 7.5 * z).attr("cy", 0);
      });
    gRotulos.selectAll("text").data(lit.length <= 16 ? lit : [], (n) => n.nome).join("text")
      .attr("x", (n) => n.pos[0]).attr("y", (n) => n.pos[1] - 8 * z).attr("font-size", 10.5 * z).attr("stroke-width", 3 * z)
      .text((n) => n.nome);
    estadoAcesos.textContent = acesos.size
      ? `${acesos.size} ${acesos.size === 1 ? "distrito citado" : "distritos citados"} até aqui. Os pontos mostram quais sistemas passaram por cada um.`
      : "Nenhum distrito citado ainda. Toque um replay de pergunta sobre bairros (P06, P08 a P10, P13 a P17).";
  }

  const seletorMetrica = el("div.segmentado.pequeno", { role: "group", "aria-label": "Métrica do mapa" },
    Object.entries(METRICAS).map(([chave, m]) => el("button", { type: "button", "data-metrica": chave, "aria-pressed": "false",
      onclick: () => mudar({ metrica: chave }) }, m.nome)));
  const botaoModo = el("button.modo-mapa", { type: "button", "aria-pressed": "false",
    onclick: () => mudar({ modoMapa: estado.modoMapa === "mapa" ? "grafo" : "mapa" }) });
  const explicacao = el("p.explica-modo");

  function modo() {
    const grafo = estado.modoMapa === "grafo";
    botaoModo.textContent = grafo ? "⬡ Voltar ao mapa" : "◉ Ver como grafo";
    botaoModo.setAttribute("aria-pressed", String(grafo));
    explicacao.textContent = grafo
      ? "Neo4j: cada distrito é um nó e cada linha é uma relação BORDERS (235 no total). O tamanho do nó é a oferta de anúncios."
      : "PostgreSQL: cada distrito tem seus números (preço, nota, oferta). A vizinhança entre eles só existe no grafo.";
    for (const b of seletorMetrica.children) b.setAttribute("aria-pressed", String(b.dataset.metrica === estado.metrica));
  }

  conteiner.replaceChildren(
    el("div.topo-mapa", {}, el("h3", {}, "São Paulo, 96 distritos"), botaoModo),
    explicacao, seletorMetrica,
    el("div.area-mapa", { "data-gestalt": "figura-fundo" }, svg.node()),
    legenda, estadoAcesos);

  assinar((_, mudou) => {
    if (mudou.includes("metrica")) { colorir(); modo(); }
    if (mudou.includes("modoMapa")) { modo(); irPara(estado.modoMapa === "grafo" ? 1 : 0); }
    if (mudou.includes("acesos")) marcar();
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", colorir);
  colorir(); modo(); desenhar();
}
