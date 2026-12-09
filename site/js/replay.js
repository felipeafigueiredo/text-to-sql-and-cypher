// Replay: as três execuções de uma pergunta, uma raia por sistema, no mesmo relógio.
import { pintar } from "./realce.js";
import { daPergunta, perguntas } from "./dados.js";
import { duracao, passoAtivo, progresso } from "./linha_tempo.js";
import { acerto, vereditoComoAcerto, SISTEMAS, RODADAS } from "./logica.js";
import { estado, mudar, assinar } from "./estado.js";
import { el, segundos, inteiro, celula, textoDaChamada, movimentoReduzido,
  SIMBOLO, CLASSE_SISTEMA, NOME_BANCO, NOME_RODADA } from "./util.js";

const VELOCIDADES = [1, 4, 16];
const NOME_AGENTE = { agente: "agente", roteador: "roteador", verificador: "verificador", sql: "especialista SQL", grafo: "especialista do grafo" };
const NOME_ROTA = { sql: "SQL", cypher: "Cypher (grafo)", ambos: "os dois bancos", fora_do_escopo: "fora do escopo" };
const NOME_FERRAMENTA = { consultar_sql: "SQL", consultar_grafo: "Cypher" };

/** Acrescenta a cada passo quando o cartão aparece e, se o texto é digitado, entre que instantes. */
function preparar(execucao) {
  const ps = execucao.passos;
  return ps.map((p, i) => {
    const extra = { aparece: p.inicio, digita: null, fazendo: null };
    if (p.tipo === "consulta" || p.tipo === "resposta") {
      let j = i - 1;
      while (j >= 0 && ["consulta", "resultado"].includes(ps[j].tipo)) j--;
      const antes = ps[j];
      if (antes?.tipo === "modelo" && antes.agente !== "verificador" && antes.agente !== "roteador") {
        extra.aparece = antes.inicio;                 // o modelo escreve a consulta (ou a resposta) durante a chamada
        extra.digita = [antes.inicio, antes.fim];
      }
    }
    if (p.tipo === "modelo") {
      const prox = ps[i + 1]?.tipo;
      extra.fazendo = p.agente === "roteador" ? "escolhendo o banco"
        : p.agente === "verificador" ? "conferindo a resposta"
        : prox === "consulta" ? "escrevendo a consulta" : "escrevendo a resposta";
    }
    return { ...p, ...extra };
  });
}

function tabelaResultado(p) {
  if (p.texto != null) return el("pre.saida", {}, p.texto);
  if (!p.linhas.length) return el("p.vazio", {}, "Nenhuma linha.");
  return el("div.rolagem-tabela", {},
    el("table.resultado", {},
      el("thead", {}, el("tr", {}, p.colunas.map((c) => el("th", {}, c)))),
      el("tbody", {}, p.linhas.map((l) => el("tr", {}, l.map((v) => el("td", {}, celula(v))))))),
    p.cortado ? el("p.corte", {}, `${p.linhas.length} de ${inteiro(p.total)} linhas`) : null);
}

function selo(rotulo, veredito, detalhe) {
  const a = vereditoComoAcerto(veredito);
  return el(`div.selo.${a}`, {}, el("span.quem", {}, rotulo),
    el("strong", {}, el("span", { "aria-hidden": "true" }, SIMBOLO[a]), ` ${veredito}`),
    detalhe ? el("p", {}, detalhe) : null);
}

function cartao(p, execucao) {
  const agente = NOME_AGENTE[p.agente] ?? p.agente;
  switch (p.tipo) {
    case "modelo":
      return el("div.passo.modelo", {},
        el("span.girando", { "aria-hidden": "true" }),
        el("span.texto-modelo", {}, el("strong", {}, agente), ` ${p.fazendo}`),
        el("span.meta", {}, `${segundos(p.fim - p.inicio)} · ${inteiro(p.tokens_entrada)}→${inteiro(p.tokens_saida)} tokens`),
        el("span.barra", {}, el("i")));
    case "rota": {
      const certa = execucao.rota_esperada ? p.rota === execucao.rota_esperada : null;
      return el(`div.passo.rota${certa === false ? ".errada" : ""}`, {},
        el("span.rotulo-passo", {}, "Roteador"),
        el("p", {}, "Mandou para ", el("strong", {}, NOME_ROTA[p.rota] ?? p.rota),
          certa == null ? "" : certa ? " ✓" : ` ✕ (o esperado era ${NOME_ROTA[execucao.rota_esperada]})`));
    }
    case "consulta":
      return el("div.passo.consulta", { "data-ferramenta": p.ferramenta },
        el("span.rotulo-passo", {}, NOME_FERRAMENTA[p.ferramenta] ?? p.ferramenta,
          NOME_FERRAMENTA[p.ferramenta] ? "" : " (ferramenta)"),
        el("pre.codigo", {}, el("code")));
    case "resultado":
      return el(`div.passo.resultado${p.erro ? ".erro" : ""}`, {},
        el("span.rotulo-passo", {}, p.erro ? "Erro devolvido ao modelo" : "Resultado"),
        tabelaResultado(p));
    case "verificacao":
      return el(`div.passo.verificacao.${p.devolvida ? "devolvida" : "aprovada"}`, {},
        el("span.rotulo-passo", {}, "Verificador"),
        p.devolvida
          ? [el("p", {}, el("strong", {}, "Devolveu a resposta. "), p.objecao),
             p.evidencia ? el("p.evidencia", {}, `Evidência: ${p.evidencia}`) : null,
             el("details", {}, el("summary", {}, "Resposta devolvida"), el("p", {}, p.resposta))]
          : el("p", {}, el("strong", {}, p.falhou ? "Não conseguiu avaliar; a resposta seguiu." : "Aprovou a resposta.")));
    case "resposta":
      return el("div.passo.resposta", {},
        el("span.rotulo-passo", {}, "Resposta final"),
        el("p.texto-resposta"),
        el("div.selos", {},
          selo("Juiz (LLM)", execucao.juiz.veredito, execucao.juiz.justificativa),
          selo("Revisão humana", execucao.humano.veredito, execucao.humano.observacao)));
  }
}

function raia(execucao, total) {
  const ps = preparar(execucao);
  const textos = ps.map((p) => (p.tipo === "consulta" ? textoDaChamada(p) : p.tipo === "resposta" ? p.texto : null));
  const cartoes = ps.map((p) => cartao(p, execucao));
  const espera = el("p.espera", {}, "Aperte Tocar para ver os passos.");
  const lista = el("div.passos", { tabindex: "0", "aria-label": `Passos do ${execucao.sistema}` }, espera, cartoes);
  const cabeca = el("span.cabeca");
  const trilha = el("div.trilha", { "aria-hidden": "true" },
    ps.filter((p) => p.fim > p.inicio).map((p) => el(`i.seg.${p.tipo}${p.erro ? ".erro" : ""}.ag-${p.agente}`, {
      style: `left:${(p.inicio / total) * 100}%;width:${((p.fim - p.inicio) / total) * 100}%`,
      title: `${NOME_AGENTE[p.agente] ?? p.agente}: ${segundos(p.fim - p.inicio)}`,
    })),
    ps.filter((p) => p.tipo === "verificacao" && p.devolvida).map((p) =>
      el("i.marca", { style: `left:${(p.inicio / total) * 100}%`, title: "devolução do verificador" })),
    cabeca);
  const veredito = el("span.veredito-raia", { hidden: true }, SIMBOLO[acerto(execucao)], ` ${acerto(execucao)}`);
  const no = el(`article.raia.${CLASSE_SISTEMA[execucao.sistema]}`, { "data-sistema": execucao.sistema, "data-gestalt-raia": "" },
    el("header", {},
      el("h3", {}, el("span.ponto"), execucao.sistema, veredito),
      el("p.metricas", {}, `${segundos(execucao.segundos)} · ${inteiro(execucao.tokens_total)} tokens · ` +
        `${execucao.chamadas_modelo} chamadas ao modelo`,
        execucao.estourou_limite ? el("span.alerta", {}, " · parou no limite de passos") : null)),
    trilha, lista);
  const digitado = ps.map(() => -1);
  let visiveisAntes = 0;
  const fim = duracao(ps);

  function quadro(t) {
    const ativo = passoAtivo(ps, t);
    let visiveis = 0;
    ps.forEach((p, i) => {
      const c = cartoes[i];
      const aparece = t >= p.aparece && (t > 0 || estado.tocando);
      c.hidden = !aparece;
      if (!aparece) return;
      visiveis++;
      c.classList.toggle("ativo", i === ativo || (p.digita && t < p.digita[1]));
      c.classList.toggle("feito", t >= p.fim && !(p.digita && t < p.digita[1]));
      if (p.tipo === "modelo") c.querySelector(".barra i").style.width = `${progresso(p, t) * 100}%`;
      if (textos[i] != null) {
        const f = p.digita ? Math.min(Math.max((t - p.digita[0]) / Math.max(p.digita[1] - p.digita[0], 1e-6), 0), 1) : 1;
        const n = Math.round(textos[i].length * f);
        if (n !== digitado[i]) {
          digitado[i] = n;
          const alvo = p.tipo === "consulta" ? c.querySelector("code") : c.querySelector(".texto-resposta");
          if (p.tipo === "consulta") pintar(alvo, textos[i].slice(0, n));
          else alvo.textContent = textos[i].slice(0, n);
          c.classList.toggle("digitando", f < 1);
        }
        if (p.tipo === "resposta") c.querySelector(".selos").hidden = t < p.fim;
      }
    });
    espera.hidden = visiveis > 0;
    cabeca.style.left = `${Math.min(t / total, 1) * 100}%`;
    veredito.hidden = t < fim;
    no.classList.toggle("terminou", t >= fim);
    if (visiveis !== visiveisAntes) {
      visiveisAntes = visiveis;
      lista.scrollTop = lista.scrollHeight;          // o passo novo fica à vista
    }
  }

  function acesos(t, mapa) {
    for (const p of ps) {
      if (!p.bairros?.length || t < p.inicio || t <= 0) continue;
      for (const b of p.bairros) (mapa.get(b) ?? mapa.set(b, new Set()).get(b)).add(execucao.sistema);
    }
  }
  return { no, quadro, acesos, fim };
}

export function montar(conteiner, { execucoes }) {
  const todas = perguntas(execucoes);
  const seletor = el("select", { "aria-label": "Pergunta", onchange: (e) => trocar(e.target.value) },
    todas.map((p) => el("option", { value: p.id }, `${p.id} · ${p.texto}`)));
  const passo = (d) => {
    const i = todas.findIndex((p) => p.id === estado.pergunta);
    trocar(todas[(i + d + todas.length) % todas.length].id);
  };
  const rodadas = el("div.segmentado", { role: "group", "aria-label": "Rodada" },
    RODADAS.map((r) => el("button", { type: "button", "data-rodada": r, "aria-pressed": "false",
      onclick: () => mudar({ rodada: r, t: 0, tocando: false }) }, NOME_RODADA[r])));
  const enunciado = el("div.enunciado", { "data-gestalt": "regiao" });
  const botaoTocar = el("button.tocar", { type: "button", onclick: alternar });
  const barra = el("input", { type: "range", min: "0", max: "1000", value: "0", step: "1", "aria-label": "Instante do replay",
    oninput: (e) => mudar({ t: (e.target.value / 1000) * total, tocando: false }) });
  const relogio = el("span.relogio", { "aria-live": "off" });
  const velocidades = el("div.segmentado.pequeno", { role: "group", "aria-label": "Velocidade" },
    VELOCIDADES.map((v) => el("button", { type: "button", "data-v": v, "aria-pressed": "false",
      onclick: () => mudar({ velocidade: v }) }, `${v}×`)));
  const controles = el("div.controles", { "data-gestalt": "continuidade" },
    botaoTocar,
    el("button.icone", { type: "button", title: "Voltar ao início", "aria-label": "Voltar ao início",
      onclick: () => mudar({ t: 0, tocando: false }) }, "⏮"),
    barra, relogio, velocidades);
  const raias = el("div.raias", { "data-gestalt": "proximidade" });
  conteiner.replaceChildren(
    el("div.escolha", {},
      el("button.icone", { type: "button", "aria-label": "Pergunta anterior", onclick: () => passo(-1) }, "←"),
      seletor,
      el("button.icone", { type: "button", "aria-label": "Próxima pergunta", onclick: () => passo(1) }, "→"),
      rodadas),
    enunciado, controles, raias);

  let atuais = [], total = 1, anterior = null, assinatura = "";

  function trocar(id) {
    mudar({ pergunta: id, sistema: null, t: 0, tocando: false });
  }

  function alternar() {
    if (estado.t >= total) return mudar({ t: 0, tocando: true });
    if (!estado.tocando && movimentoReduzido()) return mudar({ t: total });      // sem animação: direto ao fim
    mudar({ tocando: !estado.tocando });
  }

  function reconstruir() {
    const xs = daPergunta(execucoes, estado.pergunta, estado.rodada);
    const p = todas.find((q) => q.id === estado.pergunta);
    total = Math.max(...xs.map((e) => duracao(e.passos)), 0.1);
    atuais = SISTEMAS.map((s) => raia(xs.find((e) => e.sistema === s), total));
    raias.replaceChildren(...atuais.map((r) => r.no));
    seletor.value = estado.pergunta;
    enunciado.replaceChildren(
      el("p.pergunta", {}, el(`span.forma.${p.banco}`, { title: NOME_BANCO[p.banco] }), p.texto),
      el("p.gabarito", {}, el("span.rotulo-passo", {}, "Gabarito"), p.gabarito),
      el("p.etiquetas", {}, el("span.etiqueta", {}, NOME_BANCO[p.banco]), el("span.etiqueta", {}, p.categoria)));
    for (const b of rodadas.children) b.setAttribute("aria-pressed", String(b.dataset.rodada === estado.rodada));
    quadro();
  }

  function quadro() {
    const t = estado.t;
    for (const r of atuais) {
      r.quadro(t);
      r.no.classList.toggle("destaque", r.no.dataset.sistema === estado.sistema);
    }
    barra.value = String(Math.round((Math.min(t, total) / total) * 1000));
    relogio.textContent = `${segundos(Math.min(t, total))} / ${segundos(total)}`;
    botaoTocar.textContent = t >= total ? "↻ Rever" : estado.tocando ? "❚❚ Pausar" : "▶ Tocar";
    botaoTocar.classList.toggle("tocando", estado.tocando);
    for (const b of velocidades.children) b.setAttribute("aria-pressed", String(Number(b.dataset.v) === estado.velocidade));
    const acesos = new Map();
    for (const r of atuais) r.acesos(t, acesos);
    const nova = [...acesos].map(([b, s]) => `${b}:${[...s].join()}`).join("|");
    if (nova !== assinatura) {
      assinatura = nova;
      mudar({ acesos });
    }
  }

  function tique(agora) {
    if (!estado.tocando) return (anterior = null);
    const dt = anterior == null ? 0 : Math.min((agora - anterior) / 1000, 0.1);
    anterior = agora;
    const t = estado.t + dt * estado.velocidade;
    if (t >= total) mudar({ t: total, tocando: false });
    else mudar({ t });
    requestAnimationFrame(tique);
  }

  assinar((_, mudou) => {
    if (mudou.includes("pergunta") || mudou.includes("rodada")) reconstruir();
    else if (mudou.some((k) => ["t", "tocando", "velocidade", "sistema"].includes(k))) quadro();
    if (mudou.includes("tocando") && estado.tocando) requestAnimationFrame(tique);
  });
  document.getElementById("replay").addEventListener("keydown", (e) => {
    if (e.key !== " " || e.target.closest("button, select, input, summary, a")) return;
    e.preventDefault();
    alternar();
  });
  reconstruir();
}
